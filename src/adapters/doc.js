/**
 * 传统在线文档 (Doc / txdoc/word) 适配器
 * 彻底重构 v1.3.0 的 mutations 解析器：
 *  1) 优先复用页面已加载的 openDocResponseText / clientVars（无需强依赖 scode）
 *  2) 自动兜底调用 /dop-api/opendoc（兼容有/无 scode）
 *  3) 通用解析标题/段落/粗体/斜体/删除线/行内代码/代码块/列表/表格/超链接/图片，去除针对单一文档的硬编码
 *  4) 若接口无 mutations（如新版渲染内核），自动降级提取页面 DOM 结构化富文本
 */

import { extractDocParams, getPageWindow, log, warn } from '../core/env.js';

const CTRL = {
  TABLE_HEADER_START: '\x1a',
  TABLE_CELL_SEP: '\x07',
  TABLE_ROW_START: '\x06',
  CODE_BLOCK_MARK: '\x1d',
  CODE_INLINE_MARK: '\x1c',
  HEADING_MARK: '\x08',
};

function cleanControlChars(text, preserveLeadingSpace = false) {
  let out = '';
  for (const ch of String(text || '')) {
    const code = ch.charCodeAt(0);
    if (code < 32) {
      if (ch === '\t') out += '  ';
      continue;
    }
    out += ch;
  }
  return preserveLeadingSpace ? out.replace(/\s+$/, '') : out.replace(/\s+/g, ' ').trim();
}

/** 处理腾讯文档内部 HYPERLINK 控制语法与裸 URL */
function parseHyperlinkText(text) {
  const spans = [];
  const regex = /HYPERLINK\s+(\S+)\s+(\S+)/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      spans.push({ text: text.slice(lastIdx, match.index) });
    }
    let url = match[1];
    try { url = decodeURIComponent(url); } catch (_) {}
    const display = match[2] === 'normalLink' ? url : match[2];
    spans.push({ text: display, link: url });
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < text.length) {
    spans.push({ text: text.slice(lastIdx) });
  }
  return spans;
}

/**
 * 纯函数：解析腾讯文档 opendoc mutations 数据为统一 Document IR（便于单元测试）
 */
export function parseDocMutations(apiData, fallbackTitle = '未命名文档', fallbackCreator = '未知') {
  const cv = apiData?.clientVars || apiData || {};
  const textList = cv?.collab_client_vars?.initialAttributedText?.text;
  const textData = Array.isArray(textList) ? textList[0] : null;
  const mutations = textData?.commands?.[0]?.mutations;

  if (!Array.isArray(mutations) || mutations.length === 0 || typeof mutations[0]?.s !== 'string') {
    return null;
  }

  const rawText = mutations[0].s;
  log(`Doc mutations 解析: ${rawText.length} 字符, ${mutations.length} 条指令`);

  // 字符级格式 & 段落级格式 & 图片位置映射
  const charFormats = new Map();
  const paraMeta = new Map(); // lineStartPos -> { heading, listType, listLevel, quote, codeBlock }
  const imageEntries = [];
  const linkRanges = [];

  for (const m of mutations) {
    if (m.ty !== 'mp' || !m.pr) continue;
    const bi = m.bi || 0;
    const ei = m.ei || 0;

    // 1. 字符样式 (run)
    if (m.pr.run) {
      const run = m.pr.run;
      let heading = 0;
      if (run.sz?.val) {
        const sz = Number(run.sz.val);
        if (sz >= 440) heading = 1;
        else if (sz >= 340) heading = 2;
        else if (sz >= 280) heading = 3;
        else if (sz >= 240) heading = 4;
      }
      const bold = run.b?.val === true;
      const italic = run.i?.val === true;
      const strike = run.strike?.val === true;
      const code = Boolean(run.bgclr?.val) || /mono|consolas|courier|menlo/i.test(run.rFonts?.ascii || '');
      const linkUrl = run.hyperlink?.url || run.link?.url || '';

      if (heading || bold || italic || strike || code || linkUrl) {
        for (let i = bi; i < ei; i++) {
          let fmt = charFormats.get(i);
          if (!fmt) {
            fmt = {};
            charFormats.set(i, fmt);
          }
          if (heading && (!fmt.heading || heading < fmt.heading)) fmt.heading = heading;
          if (bold) fmt.bold = true;
          if (italic) fmt.italic = true;
          if (strike) fmt.strike = true;
          if (code) fmt.code = true;
          if (linkUrl) fmt.link = linkUrl;
        }
      }
    }

    // 2. 段落样式 (paragraph / p)
    const p = m.pr.p || m.pr.paragraph || m.pr.para;
    if (p) {
      const meta = paraMeta.get(bi) || {};
      if (p.outlineLvl?.val !== undefined) {
        const lvl = Number(p.outlineLvl.val) + 1;
        if (lvl >= 1 && lvl <= 6) meta.heading = lvl;
      }
      if (p.pStyle?.val) {
        const hm = String(p.pStyle.val).match(/heading\s*(\d)|title/i);
        if (hm) meta.heading = hm[1] ? Math.min(6, Number(hm[1])) : 1;
      }
      if (p.numPr) {
        meta.list = true;
        meta.listLevel = Number(p.numPr.ilvl?.val || 0);
        meta.ordered = Boolean(p.numPr.numId?.val && String(p.numPr.fmt || '').includes('decimal'));
      }
      if (p.quote || p.blockquote) meta.quote = true;
      if (p.codeBlock || p.code) meta.codeBlock = true;
      paraMeta.set(bi, meta);
    }

    // 3. 超链接节点
    if (m.pr.hyperlink?.url || m.pr.field?.url) {
      linkRanges.push({ bi, ei, url: m.pr.hyperlink?.url || m.pr.field?.url });
    }

    // 4. 图片节点
    if (m.pr.drawing) {
      try {
        const pic = m.pr.drawing.inlineKeyword?.graphic?.graphicData?.pic || m.pr.drawing.pic;
        const url = pic?.blipFill?.blip?.embed || m.pr.drawing.url || '';
        if (url && String(url).startsWith('http')) {
          const wMatch = url.match(/[?&]w=(\d+)/);
          const hMatch = url.match(/[?&]h=(\d+)/);
          imageEntries.push({
            pos: bi,
            url,
            alt: pic?.nvPicPr?.cNvPr?.descr || pic?.nvPicPr?.cNvPr?.name || 'image',
            width: wMatch ? parseInt(wMatch[1], 10) : undefined,
            height: hMatch ? parseInt(hMatch[1], 10) : undefined,
          });
        }
      } catch (_) {}
    }
  }

  for (const lr of linkRanges) {
    for (let i = lr.bi; i < lr.ei; i++) {
      let fmt = charFormats.get(i);
      if (!fmt) { fmt = {}; charFormats.set(i, fmt); }
      if (!fmt.link) fmt.link = lr.url;
    }
  }

  imageEntries.sort((a, b) => a.pos - b.pos);

  // 构建文档块
  const lines = rawText.split('\r');
  const blocks = [];
  const images = [];

  let inTable = false;
  let tableRows = [];
  let inCode = false;
  let codeLines = [];
  let charPos = 0;
  let imgCursor = 0;

  const flushTable = () => {
    if (!inTable) return;
    const valid = tableRows.filter((r) => r.some((c) => c.length > 0));
    if (valid.length > 0) {
      const maxCols = Math.max(...valid.map((r) => r.length));
      const normalized = valid.map((r) => {
        const copy = [...r];
        while (copy.length < maxCols) copy.push('');
        return copy;
      });
      blocks.push({ type: 'table', rows: normalized });
    }
    tableRows = [];
    inTable = false;
  };

  const flushCode = () => {
    if (!inCode) return;
    // 去掉首尾多余空行
    while (codeLines.length > 0 && codeLines[0].trim() === '') codeLines.shift();
    while (codeLines.length > 0 && codeLines[codeLines.length - 1].trim() === '') codeLines.pop();
    if (codeLines.length > 0) {
      blocks.push({ type: 'code', lang: '', code: codeLines.join('\n') });
    }
    codeLines = [];
    inCode = false;
  };

  const buildSpansForLine = (line, lineStart) => {
    const plain = cleanControlChars(line);
    if (!plain) return [];
    if (plain.includes('HYPERLINK ')) return parseHyperlinkText(plain);

    const spans = [];
    let buf = '';
    let curKey = '';
    let curFmt = null;

    const pushBuf = () => {
      if (!buf) return;
      spans.push({
        text: buf,
        bold: Boolean(curFmt?.bold),
        italic: Boolean(curFmt?.italic),
        strike: Boolean(curFmt?.strike),
        code: Boolean(curFmt?.code),
        link: curFmt?.link || '',
      });
      buf = '';
    };

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const code = ch.charCodeAt(0);
      if (code < 32) {
        if (ch === '\t') buf += ' ';
        continue;
      }
      const fmt = charFormats.get(lineStart + i) || {};
      const key = `${fmt.bold ? 1 : 0}${fmt.italic ? 1 : 0}${fmt.strike ? 1 : 0}${fmt.code ? 1 : 0}|${fmt.link || ''}`;
      if (key !== curKey) {
        pushBuf();
        curKey = key;
        curFmt = fmt;
      }
      buf += ch;
    }
    pushBuf();
    return spans;
  };

  const docTitle = cleanControlChars(cv.padTitle || cv.title || fallbackTitle) || '未命名文档';
  const docCreator = cv.creatorNick || cv.userName || fallbackCreator;
  let skippedDupTitle = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineStart = charPos;
    charPos += line.length + 1; // +1 for \r

    // 插入位于该行范围内的图片
    while (imgCursor < imageEntries.length && imageEntries[imgCursor].pos < charPos) {
      const img = imageEntries[imgCursor++];
      if (img.pos < lineStart) continue;
      flushTable();
      flushCode();
      blocks.push({ type: 'image', url: img.url, alt: img.alt, width: img.width, height: img.height });
      images.push({ url: img.url, alt: img.alt, width: img.width, height: img.height });
    }

    const plainPreserve = cleanControlChars(line, true);
    const plain = plainPreserve.trim();

    // 表格控制符必须在空行判断之前处理，避免空单元格 (\x07 后无文本) 误触发 flushTable() 导致表格断裂！
    if (line.startsWith(CTRL.TABLE_HEADER_START)) {
      flushCode();
      flushTable();
      inTable = true;
      tableRows.push([cleanControlChars(line.slice(1))]);
      continue;
    }
    if (line.startsWith(CTRL.TABLE_CELL_SEP + CTRL.TABLE_ROW_START)) {
      flushCode();
      if (!inTable) inTable = true;
      tableRows.push([cleanControlChars(line.slice(2))]);
      continue;
    }
    if (line.startsWith(CTRL.TABLE_CELL_SEP)) {
      flushCode();
      if (!inTable) {
        inTable = true;
        tableRows.push([]);
      }
      if (tableRows.length === 0) tableRows.push([]);
      tableRows[tableRows.length - 1].push(cleanControlChars(line.slice(1)));
      continue;
    }

    if (!plain || line.trim() === CTRL.HEADING_MARK) {
      flushTable();
      if (inCode) codeLines.push('');
      continue;
    }
    flushTable();

    // 统计行级样式
    const pMeta = paraMeta.get(lineStart) || {};
    let visibleCount = 0;
    let codeCount = 0;
    let maxHeading = pMeta.heading || 0;
    for (let j = 0; j < line.length; j++) {
      if (line.charCodeAt(j) < 32) continue;
      visibleCount++;
      const fmt = charFormats.get(lineStart + j);
      if (fmt?.code) codeCount++;
      if (fmt?.heading && (!maxHeading || fmt.heading < maxHeading)) maxHeading = fmt.heading;
    }

    // 代码块检测（依据真实控制符、段落属性或整行代码样式占比）
    const isCodeBlockLine =
      line.includes(CTRL.CODE_BLOCK_MARK) ||
      pMeta.codeBlock ||
      (visibleCount > 0 && codeCount / visibleCount >= 0.85 && !maxHeading);

    if (isCodeBlockLine) {
      inCode = true;
      codeLines.push(plainPreserve);
      continue;
    }
    flushCode();

    // 跳过首行与文档标题完全重复的标题行
    if (!skippedDupTitle && blocks.length === 0 && plain === docTitle) {
      skippedDupTitle = true;
      continue;
    }

    const spans = buildSpansForLine(line, lineStart);
    if (spans.length === 0) continue;

    // 标题
    if (maxHeading > 0) {
      blocks.push({ type: 'heading', level: Math.min(6, maxHeading), spans });
      continue;
    }

    // 引用
    if (pMeta.quote) {
      blocks.push({ type: 'blockquote', spans });
      continue;
    }

    // 列表
    if (pMeta.list || /^[•·▪◦●]\s+/.test(plain)) {
      const cleanedSpans = spans.map((sp, idx) =>
        idx === 0 ? { ...sp, text: sp.text.replace(/^[•·▪◦●]\s*/, '') } : sp
      );
      blocks.push({
        type: 'list_item',
        ordered: Boolean(pMeta.ordered),
        indent: pMeta.listLevel || 0,
        spans: cleanedSpans,
      });
      continue;
    }
    const olMatch = plain.match(/^(\d+)[.)]\s+/);
    if (olMatch) {
      const cleanedSpans = spans.map((sp, idx) =>
        idx === 0 ? { ...sp, text: sp.text.replace(/^\d+[.)]\s+/, '') } : sp
      );
      blocks.push({
        type: 'list_item',
        ordered: true,
        index: Number(olMatch[1]),
        indent: 0,
        spans: cleanedSpans,
      });
      continue;
    }

    // 行内代码标记兜底
    if (line.includes(CTRL.CODE_INLINE_MARK) && spans.every((s) => !s.code)) {
      blocks.push({ type: 'paragraph', spans: spans.map((s) => ({ ...s, code: true })) });
      continue;
    }

    blocks.push({ type: 'paragraph', spans });
  }

  flushTable();
  flushCode();

  while (imgCursor < imageEntries.length) {
    const img = imageEntries[imgCursor++];
    blocks.push({ type: 'image', url: img.url, alt: img.alt, width: img.width, height: img.height });
    images.push({ url: img.url, alt: img.alt, width: img.width, height: img.height });
  }

  return {
    kind: 'document',
    title: docTitle,
    creator: docCreator,
    sourceType: 'doc',
    blocks,
    images,
  };
}

/** 通用 DOM 富文本提取兜底（当文档使用新版渲染器且未下发 mutations 时启用） */
export function extractDocumentFromDom(rootSelectors, params, sourceType = 'doc') {
  let root = null;
  for (const sel of rootSelectors) {
    const el = document.querySelector(sel);
    if (el && (el.innerText || '').trim().length > 0) {
      root = el;
      break;
    }
  }
  if (!root) root = document.body;

  const blocks = [];
  const images = [];
  const seenText = new Set();

  const walk = (node) => {
    if (!node || node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    // 跳过工具栏、按钮、导航栏、弹窗、隐藏区及导出插件自身
    const role = (node.getAttribute('role') || '').toLowerCase();
    if (
      node.id === 'tde-root-host' ||
      node.getAttribute('aria-hidden') === 'true' ||
      ['button', 'nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript'].includes(tag) ||
      ['toolbar', 'menubar', 'menu', 'dialog', 'navigation', 'status', 'alert'].includes(role) ||
      /toolbar|titlebar|header|sidebar|comment|modal|menu|tooltip|nav|footer|topbar|save-tip|btn|action-bar|privilege/i.test(String(node.className || ''))
    ) {
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const txt = node.innerText.trim();
      if (txt) blocks.push({ type: 'heading', level: Number(tag[1]), spans: [{ text: txt }] });
      return;
    }
    if (tag === 'pre') {
      const code = node.innerText.replace(/\n$/, '');
      if (code.trim()) blocks.push({ type: 'code', lang: '', code });
      return;
    }
    if (tag === 'table') {
      const rows = [];
      for (const tr of node.querySelectorAll('tr')) {
        const cells = [...tr.querySelectorAll('th,td')].map((td) => td.innerText.replace(/\s+/g, ' ').trim());
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) blocks.push({ type: 'table', rows });
      return;
    }
    if (tag === 'img') {
      const src = node.currentSrc || node.src || '';
      if (src && src.startsWith('http') && !src.includes('avatar') && (node.naturalWidth || 100) >= 32) {
        const alt = node.alt || 'image';
        blocks.push({ type: 'image', url: src, alt });
        images.push({ url: src, alt });
      }
      return;
    }
    if (tag === 'li') {
      const txt = node.innerText.trim();
      if (txt) {
        const ordered = node.parentElement?.tagName.toLowerCase() === 'ol';
        blocks.push({ type: 'list_item', ordered, indent: 0, spans: [{ text: txt }] });
      }
      return;
    }
    if (tag === 'blockquote') {
      const txt = node.innerText.trim();
      if (txt) blocks.push({ type: 'blockquote', spans: [{ text: txt }] });
      return;
    }
    if (tag === 'hr') {
      blocks.push({ type: 'divider' });
      return;
    }
    if (tag === 'p' || (tag === 'div' && node.children.length === 0)) {
      const txt = node.innerText.trim();
      if (txt && !seenText.has(txt + blocks.length)) {
        seenText.add(txt + blocks.length);
        blocks.push({ type: 'paragraph', spans: [{ text: txt }] });
      }
      return;
    }

    for (const child of node.children) {
      walk(child);
    }
  };

  walk(root);

  return {
    kind: 'document',
    title: params.title,
    creator: params.creator,
    sourceType,
    blocks,
    images,
  };
}

/**
 * 纯函数：解析 Melo / Etherpad AText ({ atext, attribs, apoolRichText }) 为统一 Document IR
 * 兼容企业微信文档 (/txdoc/word) 与经典腾讯文档 (/doc/)
 */
export function parseMeloAText(backup, fallbackTitle = '未命名文档', fallbackCreator = '未知', domTables = []) {
  const atext = backup?.atext;
  const attribs = backup?.attribs;
  const apool = backup?.apoolRichText || backup?.apool?.numToAttrib || null;

  if (typeof atext !== 'string' || !atext || typeof attribs !== 'string' || !apool) {
    return null;
  }

  // 解析 attribs 操作序列为字符段 [{ text, attrs }]
  const segments = [];
  const tokenRe = /\*([0-9a-z]+)|(?:\|[0-9a-z]+)?\+([0-9a-z]+)/g;
  let activeAttrIds = [];
  let cursor = 0;
  let match;

  while ((match = tokenRe.exec(attribs)) !== null) {
    if (match[1] !== undefined) {
      activeAttrIds.push(parseInt(match[1], 36));
    } else if (match[2] !== undefined) {
      const len = parseInt(match[2], 36);
      const chunk = atext.slice(cursor, cursor + len);
      cursor += len;
      const attrs = {};
      for (const id of activeAttrIds) {
        const pair = apool[String(id)];
        if (Array.isArray(pair) && pair.length >= 2) {
          attrs[pair[0]] = pair[1];
        }
      }
      segments.push({ text: chunk, attrs });
      activeAttrIds = [];
    }
  }
  if (cursor < atext.length) {
    segments.push({ text: atext.slice(cursor), attrs: {} });
  }

  // 第一遍：从 list-template story 收集列表模板类型（有序/无序）
  const listTemplateFormat = new Map();
  let inTemplateStory = false;
  for (const seg of segments) {
    if (seg.attrs['story-type'] === 'list-template') inTemplateStory = true;
    if (inTemplateStory && seg.attrs['pap-list-template-id'] && seg.attrs['list-format']) {
      listTemplateFormat.set(seg.attrs['pap-list-template-id'], seg.attrs['list-format']);
    }
  }

  // 第二遍：提取正文（遇到 \u000f 控制符或 list-template story 即止）并按 \n 切行
  const lines = [{ parts: [], paraAttrs: {} }];
  let stopped = false;

  for (const seg of segments) {
    if (stopped) break;
    if (seg.attrs['story-type'] === 'list-template' || seg.attrs.flowid === 'LSTTMP') {
      stopped = true;
      break;
    }

    let text = seg.text;
    const ctrlIdx = text.indexOf('\x0f');
    if (ctrlIdx !== -1) {
      text = text.slice(0, ctrlIdx);
      stopped = true;
    }
    if (!text) continue;

    // 按换行切分，每段换行处携带当前段的段落属性
    const pieces = text.split('\n');
    for (let i = 0; i < pieces.length; i++) {
      const curLine = lines[lines.length - 1];
      const partText = pieces[i];

      // 合并段落级属性
      for (const [k, v] of Object.entries(seg.attrs)) {
        if (
          k.startsWith('pap-') ||
          k === 'table' ||
          k === 'blockquote' ||
          k === 'codeblock' ||
          k === 'list' ||
          k === 'heading'
        ) {
          curLine.paraAttrs[k] = v;
        }
      }

      if (partText.length > 0) {
        curLine.parts.push({ text: partText, attrs: seg.attrs });
      }

      if (i < pieces.length - 1) {
        lines.push({ parts: [], paraAttrs: {} });
      }
    }
  }

  const blocks = [];
  const images = [];
  let tableIdx = 0;
  const docTitle = cleanControlChars(fallbackTitle) || '未命名文档';

  for (const ln of lines) {
    const pa = ln.paraAttrs || {};

    // 检查是否包含内嵌表格占位符（支持按 tableId 精确匹配或按顺序匹配）
    if (pa.table) {
      const matchedTable =
        (domTables && !Array.isArray(domTables) ? domTables[pa.table] : null) ||
        (Array.isArray(domTables) ? domTables[tableIdx] : null);
      if (matchedTable && matchedTable.length > 0) {
        blocks.push({ type: 'table', rows: matchedTable });
        tableIdx++;
      }
      // 去掉行首占位符 * 后继续处理同行剩余正文（若有）
    }

    // 合并行内 spans
    const spans = [];
    let hasImageInLine = false;

    for (const part of ln.parts) {
      const a = part.attrs || {};
      // 图片属性
      const imgUrl = a.image || a.img || a['image-url'] || '';
      if (typeof imgUrl === 'string' && imgUrl.startsWith('http')) {
        blocks.push({ type: 'image', url: imgUrl, alt: a['image-alt'] || 'image' });
        images.push({ url: imgUrl, alt: a['image-alt'] || 'image' });
        hasImageInLine = true;
        continue;
      }

      // 跳过表格占位星号
      let txt = part.text.replace(/[\x00-\x08\x0b-\x1f]/g, '');
      if (a.table && txt.trim() === '*') continue;
      if (!txt) continue;

      const sp = {
        text: txt,
        bold: a.bold === 'true' || a.bold === true,
        italic: a.italic === 'true' || a.italic === true,
        underline: a.underline === 'true' || a.underline === true,
        strike: a.strikethrough === 'true' || a.strike === 'true' || a.strike === true,
        code: Boolean(a.code || a['inline-code']),
        color: typeof a.color === 'string' && a.color.startsWith('#') ? a.color : '',
        link: typeof a.link === 'string' && a.link.startsWith('http') ? a.link : (typeof a.hyperlink === 'string' ? a.hyperlink : ''),
      };

      const prev = spans[spans.length - 1];
      if (
        prev &&
        prev.bold === sp.bold &&
        prev.italic === sp.italic &&
        prev.underline === sp.underline &&
        prev.strike === sp.strike &&
        prev.code === sp.code &&
        prev.color === sp.color &&
        prev.link === sp.link
      ) {
        prev.text += sp.text;
      } else {
        spans.push(sp);
      }
    }

    // 清理首尾装饰性前导空格（如企业微信模板里标题前的 "   " 绿块占位空格）
    while (spans.length > 0 && spans[0].text.trim() === '') spans.shift();
    if (spans.length > 0) spans[0].text = spans[0].text.replace(/^\s+/, '');
    if (spans.length === 0) continue;

    const plain = spans.map((s) => s.text).join('').trim();
    if (!plain && !hasImageInLine) continue;

    // 识别标题（pap-stylesheet-name: heading1..6）
    const styleName = String(pa['pap-stylesheet-name'] || pa.heading || '').toLowerCase();
    const hm = styleName.match(/heading\s*(\d)|title/);
    if (hm) {
      const level = hm[1] ? Math.min(6, Math.max(1, Number(hm[1]))) : 1;
      blocks.push({ type: 'heading', level, spans });
      continue;
    }

    // 识别列表（pap-list-id / pap-list-level）
    if (pa['pap-list-id'] || pa.list) {
      const tplId = pa['pap-list-template-id'];
      const fmt = String(listTemplateFormat.get(tplId) || pa.list || '').toLowerCase();
      const ordered = /number|decimal|letter|roman|ordered/.test(fmt);
      const indent = Number(pa['pap-list-level'] || 0);
      blocks.push({ type: 'list_item', ordered, indent, spans });
      continue;
    }

    if (pa.blockquote) {
      blocks.push({ type: 'blockquote', spans });
      continue;
    }

    if (pa.codeblock) {
      blocks.push({ type: 'code', lang: '', code: plain });
      continue;
    }

    blocks.push({ type: 'paragraph', spans });
  }

  log(`Melo AText 解析完成: ${blocks.length} 个块, ${images.length} 张图片`);
  return {
    kind: 'document',
    title: docTitle,
    creator: fallbackCreator,
    sourceType: 'doc',
    blocks,
    images,
  };
}

/** 请求 /dop-api/opendoc（兼容有/无 scode，若 noEscape=1 返回非标准 JSON 则自动去掉该参数重试） */
async function fetchOpenDocApi(params) {
  for (const useNoEscape of [true, false]) {
    const qs = new URLSearchParams({
      id: params.urlDocId || params.docId,
      doc_chunk_flag: '1',
      normal: '1',
      outformat: '1',
      t: String(Date.now()),
    });
    if (useNoEscape) qs.set('noEscape', '1');
    if (params.scode) qs.set('scode', params.scode);
    if (params.xsrf) qs.set('xsrf', params.xsrf);

    const resp = await fetch(`/dop-api/opendoc?${qs.toString()}`, { credentials: 'include' });
    if (!resp.ok) throw new Error(`API 请求失败: HTTP ${resp.status}`);
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      if (!useNoEscape) throw e;
    }
  }
  throw new Error('opendoc 响应无法解析为 JSON');
}

/** 从 Melo 编辑器内存 tableStream 提取全部内嵌表格（按 tableId 索引，100% 精准还原 Canvas 渲染表格） */
function collectMeloTables(win) {
  const tableMap = {};
  try {
    const ts = win.pad?.editor?.getDataEngine?.()?.getTextStream?.();
    const tbls = ts?.tableStream;
    if (!ts || !tbls || typeof tbls.createTableIter !== 'function') return tableMap;

    const tIter = tbls.createTableIter();
    do {
      const tRng = tIter.getRange?.();
      const tProp = tIter.getProperty?.();
      if (!tProp || !tRng || tRng.isEmpty?.()) continue;

      const expectedCols = Array.isArray(tProp.colWidths) ? tProp.colWidths.length : 0;
      const rows = [];
      const rIter = tbls.createTableRowIter(tRng);
      do {
        const rRng = rIter.getRange?.();
        if (!rRng || rRng.isEmpty?.()) continue;
        const cells = [];
        const cIter = tbls.createTableCellIter(rRng);
        do {
          const cRng = cIter.getRange?.();
          if (!cRng || cRng.isEmpty?.()) continue;
          const raw = ts.readText(cRng.begin(), cRng.length()) || '';
          const cleaned = raw.replace(/[\x00-\x08\x0b-\x1f]/g, '').replace(/\r?\n/g, ' ').trim();
          cells.push(cleaned);
        } while (cIter.next?.());

        // 去掉 Melo 行末哨兵空单元格（常见为 colWidths.length + 1）
        if (expectedCols > 0 && cells.length > expectedCols) {
          cells.length = expectedCols;
        } else if (cells.length > 1 && cells[cells.length - 1] === '' && expectedCols === 0) {
          // 保持完整列数，由外层对齐
        }
        if (cells.length > 0) rows.push(cells);
      } while (rIter.next?.());

      if (rows.length > 0 && tProp.tableId) {
        tableMap[tProp.tableId] = rows;
      }
    } while (tIter.next?.());
  } catch (e) {
    warn('Melo tableStream 提取失败', e);
  }
  return tableMap;
}

/** 从当前文档编辑区收集内嵌表格（DOM 兜底） */
function collectDomTables() {
  const tables = [];
  for (const tbl of document.querySelectorAll('table')) {
    if (tbl.closest('#tde-root-host')) continue;
    const rows = [];
    for (const tr of tbl.querySelectorAll('tr')) {
      const cells = [...tr.querySelectorAll('th,td')].map((td) => td.innerText.replace(/\s+/g, ' ').trim());
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }
  return tables;
}

export async function extractDoc({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();

  // 1. 优先通过 Melo 编辑器内存接口 getCurrentDataBackup() 解析 AText（企业微信 & 经典腾讯文档零网络请求、最高保真！）
  onProgress?.('正在读取编辑器文档模型...');
  try {
    const meloBackup = win.pad?.meloApi?.getCurrentDataBackup?.();
    if (meloBackup && meloBackup.atext && meloBackup.attribs) {
      const meloTables = collectMeloTables(win);
      const tableSource = Object.keys(meloTables).length > 0 ? meloTables : collectDomTables();
      const parsedAtext = parseMeloAText(meloBackup, params.title, params.creator, tableSource);
      if (parsedAtext && (parsedAtext.blocks.length > 0 || parsedAtext.images.length > 0)) {
        // 补充 meloApi.getAllImageUrl() 中可能漏掉的浮动图片
        try {
          const allImgs = win.pad.meloApi.getAllImageUrl?.() || [];
          const seen = new Set(parsedAtext.images.map((i) => i.url));
          for (const u of allImgs) {
            const url = typeof u === 'string' ? u : u?.url || u?.src;
            if (url && url.startsWith('http') && !seen.has(url)) {
              seen.add(url);
              parsedAtext.images.push({ url, alt: 'image' });
              parsedAtext.blocks.push({ type: 'image', url, alt: 'image' });
            }
          }
        } catch (_) {}
        return parsedAtext;
      }
    }
  } catch (e) {
    warn('Melo AText 解析失败，尝试 mutations 通道', e);
  }

  // 2. 复用页面已缓存的 openDocResponseText / clientVars (OOXML mutations)
  onProgress?.('正在解析文档数据结构...');
  const cachedCandidates = [win.openDocResponseText, win.clientVars];
  for (const cand of cachedCandidates) {
    if (!cand) continue;
    const parsed = parseDocMutations(cand, params.title, params.creator);
    if (parsed && (parsed.blocks.length > 0 || parsed.images.length > 0)) {
      return parsed;
    }
  }

  // 3. 主动请求 /dop-api/opendoc 获取完整 mutations
  try {
    onProgress?.('正在拉取文档接口数据...');
    const apiData = await fetchOpenDocApi(params);
    const parsed = parseDocMutations(apiData, params.title, params.creator);
    if (parsed) return parsed;
  } catch (e) {
    warn('opendoc 接口拉取失败，尝试 DOM 兜底', e);
  }

  // 4. 兜底：从编辑器 DOM 结构化提取
  onProgress?.('正在通过页面视图提取文档内容...');
  const domDoc = extractDocumentFromDom(
    ['.doc-editor-container', '.melo-page-container', '#main-container', '[class*="editor-content"]', 'main'],
    params,
    'doc'
  );
  if (domDoc.blocks.length === 0) {
    log('当前文档内容为空');
  }
  return domDoc;
}
