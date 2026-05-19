// ==UserScript==
// @name         腾讯文档导出 - Tencent Docs Exporter
// @name:zh-CN   腾讯文档导出 - 绕过禁止复制/打印限制
// @namespace    https://github.com/openclaw
// @version      1.3.0
// @description  Export Tencent Docs to Markdown, bypassing copy/print restrictions.
// @description:zh-CN 导出腾讯文档为 Markdown，绕过禁止复制/打印/导出的权限限制。
// @author       OpenClaw
// @icon         data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📄</text></svg>
// @match        https://doc.weixin.qq.com/doc/*
// @match        https://doc.weixin.qq.com/sheet/*
// @match        https://doc.weixin.qq.com/slide/*
// @grant        GM_download
// @license      MIT
// @charset      UTF-8
// @homepageURL  https://github.com/FrozenYears/TencentDocsExporter
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ========== 配置 ==========
  const CONFIG = {
    addButton: true,
    buttonPosition: 'bottom-right',   // 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
    autoDownload: true,
    downloadImages: false,            // true = 同时下载图片到本地（需要 GM_download）
    imagesDir: 'images',              // 图片保存子目录名
    useImageTag: false,               // true = 用 <img> 标签，false = 用 ![alt](url)
  };

  // ========== 工具函数 ==========
  function log(msg) {
    console.log(`%c[腾讯文档导出]%c ${msg}`, 'color: #07c160; font-weight: bold', 'color: inherit');
  }
  function warn(msg) { console.warn(`[腾讯文档导出] ${msg}`); }

  function sanitizeFileName(name) {
    return (name || '未命名文档').replace(/[<>:"/\\|?*]/g, '_').trim().substring(0, 100) || '未命名文档';
  }

  function escapeMarkdownText(text) {
    return String(text || '').replace(/[\\`*_[\]{}()#+\-.!|]/g, '\\$&');
  }

  function escapeHtmlAttr(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    try {
      const copied = document.execCommand('copy');
      if (!copied) throw new Error('execCommand 返回 false');
      return true;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  // ========== 获取 API 数据 ==========
  async function fetchDocData() {
    const urlParams = new URLSearchParams(window.location.search);
    const scode = urlParams.get('scode');
    const pathParts = window.location.pathname.split('/');
    const docId = urlParams.get('id') || pathParts[pathParts.length - 1];
    if (!scode) throw new Error('无法识别文档参数 (scode)');
    if (!docId) throw new Error('无法识别文档 ID');
    log(`文档 ID: ${docId}`);

    const apiUrl = `/dop-api/opendoc?scode=${scode}&id=${docId}&doc_chunk_flag=1&normal=1&noEscape=1&outformat=1&t=${Date.now()}`;
    const resp = await fetch(apiUrl, { credentials: 'include' });
    if (!resp.ok) throw new Error(`API 请求失败: HTTP ${resp.status}`);
    const data = await resp.json();
    log('API 数据获取成功');
    return data;
  }

  // ========== 解析 mutations ==========
  function parseMutations(apiData) {
    try {
      const textData = apiData.clientVars.collab_client_vars.initialAttributedText.text[0];
      const mutations = textData.commands[0].mutations;
      const rawText = mutations[0].s;
      log(`提取到 ${rawText.length} 个字符，${mutations.length} 条 mutation`);

      // 格式映射
      const formatMap = {};
      // 图片映射：{ textPosition: { url, width, height, descr } }
      const imageMap = {};

      for (const m of mutations) {
        if (m.ty !== 'mp' || !m.pr) continue;
        const bi = m.bi || 0;
        const ei = m.ei || 0;

        // ---- 文字格式 ----
        if (m.pr.run) {
          const run = m.pr.run;
          if (run.sz && run.sz.val) {
            const sz = run.sz.val;
            let heading = 0;
            if (sz >= 480) heading = 1;
            else if (sz >= 360) heading = 2;
            else if (sz >= 300) heading = 3;
            else if (sz >= 260) heading = 4;
            if (heading > 0) {
              for (let i = bi; i < ei; i++) {
                if (!formatMap[i]) formatMap[i] = {};
                formatMap[i].heading = heading;
              }
            }
          }
          if (run.b && run.b.val === true) {
            for (let i = bi; i < ei; i++) {
              if (!formatMap[i]) formatMap[i] = {};
              formatMap[i].bold = true;
            }
          }
          if (run.i && run.i.val === true) {
            for (let i = bi; i < ei; i++) {
              if (!formatMap[i]) formatMap[i] = {};
              formatMap[i].italic = true;
            }
          }
          if (run.strike && run.strike.val === true) {
            for (let i = bi; i < ei; i++) {
              if (!formatMap[i]) formatMap[i] = {};
              formatMap[i].strike = true;
            }
          }
          if (run.bgclr && run.bgclr.val) {
            for (let i = bi; i < ei; i++) {
              if (!formatMap[i]) formatMap[i] = {};
              formatMap[i].code = true;
            }
          }
        }

        // ---- 图片 ----
        if (m.pr.drawing) {
          try {
            const drawing = m.pr.drawing;
            const pic = (drawing.inlineKeyword || {}).graphic?.graphicData?.pic;
            if (pic) {
              const blip = pic.blipFill?.blip;
              const url = blip?.embed || '';
              if (url && url.startsWith('http')) {
                // 从 URL 解析宽高
                const wMatch = url.match(/[?&]w=(\d+)/);
                const hMatch = url.match(/[?&]h=(\d+)/);
                const width = wMatch ? parseInt(wMatch[1]) : null;
                const height = hMatch ? parseInt(hMatch[1]) : null;
                const descr = pic.nvPicPr?.cNvPr?.descr || '';

                imageMap[bi] = { url, width, height, descr };
              }
            }
          } catch (e) { /* 忽略解析错误 */ }
        }
      }

      return { rawText, formatMap, imageMap };
    } catch (e) {
      throw new Error('解析文档结构失败: ' + e.message);
    }
  }

  // ========== 转换为 Markdown ==========
  function convertToMarkdown(rawText, formatMap, imageMap, title, creator) {
    const lines = rawText.split('\r');
    const markdownParts = [];

    // ---- 状态 ----
    let inCodeBlock = false;
    let codeLines = [];
    let inTable = false;
    let tableRows = [];
    let prevWasEmpty = false;

    // ---- 控制字符 ----
    const TABLE_HEADER_START = '\x1a';
    const TABLE_CELL_SEP = '\x07';
    const TABLE_ROW_START = '\x06';
    const CODE_BLOCK_MARK = '\x1d';
    const CODE_INLINE_MARK = '\x1c';
    const HEADING_MARK = '\x08';
    const FORMAT_BOLD = '\x1b';

    // ---- 工具 ----
    function cleanCell(text) {
      return text.replace(/[\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim();
    }
    function cleanText(text) {
      return text.replace(/[\x00-\x08\x0e-\x1f]/g, '').replace(/\t/g, ' ').replace(/\s+/g, ' ').trim();
    }
    function appendBlock(text) {
      markdownParts.push(text);
    }
    function normalizeFormat(fmt) {
      return {
        heading: fmt.heading || 0,
        bold: fmt.bold === true,
        italic: fmt.italic === true,
        strike: fmt.strike === true,
        code: fmt.code === true,
      };
    }
    function getCharFormat(pos) {
      return normalizeFormat(formatMap[pos] || {});
    }
    function getLineStats(line, lineStartPos) {
      const stats = {
        visibleChars: 0,
        codeChars: 0,
        boldChars: 0,
        italicChars: 0,
        strikeChars: 0,
        heading: 0,
        unknownPrefix: false,
      };

      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        const code = ch.charCodeAt(0);
        if (i === 0 && code < 32 && ![TABLE_HEADER_START, TABLE_CELL_SEP, TABLE_ROW_START, CODE_BLOCK_MARK, CODE_INLINE_MARK, HEADING_MARK].includes(ch)) {
          stats.unknownPrefix = true;
        }
        if (code < 32) continue;

        stats.visibleChars++;
        const fmt = getCharFormat(lineStartPos + i);
        if (fmt.code) stats.codeChars++;
        if (fmt.bold) stats.boldChars++;
        if (fmt.italic) stats.italicChars++;
        if (fmt.strike) stats.strikeChars++;
        if (fmt.heading > stats.heading) stats.heading = fmt.heading;
      }

      return stats;
    }
    function extractPlainText(line, options = {}) {
      const { preserveSpacing = false } = options;
      let text = '';
      for (const ch of line) {
        const code = ch.charCodeAt(0);
        if (code < 32) {
          if (ch === '\t') text += ' ';
          continue;
        }
        text += ch;
      }
      return preserveSpacing ? text.trimEnd() : text.replace(/\s+/g, ' ').trim();
    }
    function formatInlineSegment(text, fmt) {
      if (!text) return '';
      if (!text.trim()) return text;

      let output = text;
      if (fmt.code) output = `\`${output.replace(/`/g, '\\`')}\``;
      if (fmt.bold) output = `**${output}**`;
      if (fmt.italic) output = `*${output}*`;
      if (fmt.strike) output = `~~${output}~~`;
      return output;
    }
    function renderInlineLine(line, lineStartPos) {
      const plainLine = extractPlainText(line);
      if (!plainLine) return '';
      if (plainLine.includes('HYPERLINK ')) return processLinks(plainLine);

      let result = '';
      let buffer = '';
      let currentFormat = null;
      let currentKey = '';

      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        const code = ch.charCodeAt(0);
        if (code < 32) {
          if (ch === '\t') buffer += ' ';
          continue;
        }

        const fmt = getCharFormat(lineStartPos + i);
        const formatKey = `${fmt.bold ? 1 : 0}${fmt.italic ? 1 : 0}${fmt.strike ? 1 : 0}${fmt.code ? 1 : 0}`;
        if (formatKey !== currentKey) {
          result += formatInlineSegment(buffer, currentFormat || normalizeFormat({}));
          buffer = '';
          currentFormat = fmt;
          currentKey = formatKey;
        }
        buffer += ch;
      }

      result += formatInlineSegment(buffer, currentFormat || normalizeFormat({}));
      return result.replace(/ {2,}/g, ' ').trim();
    }
    function normalizeListSpacing(text) {
      return text.replace(/^(\d+|[a-zA-Z])\.(\S)/, '$1. $2');
    }
    function isSectionTitle(text) {
      return text.length <= 60 && /^[A-Z][A-Za-z0-9/&(),\- ]+:$/.test(text);
    }

    // 超链接处理
    function processLinks(text) {
      let result = text.replace(/HYPERLINK\s+(\S+)\s+(\S+)([^\[]*)/g, (match, url, display, tail) => {
        const urls = [url, ...(tail.match(/https?:\/\/\S+/g) || [])];
        let linkUrl = urls[urls.length - 1] || url;
        try { linkUrl = decodeURIComponent(linkUrl); } catch (e) {}
        const displayText = display === 'normalLink' ? linkUrl : display;
        return `[${displayText}](${linkUrl})`;
      });

      if (!result.includes('](')) {
        result = result.replace(/(https?:\/\/[^\s\)]+)/g, '[$1]($1)');
      }

      return result;
    }

    // 代码行检测
    const codePatterns = [
      /^\$\{/, /^(import |from )\w/, /^#!\//, /^(conda |pip3? |pip )/,
      /^os\.environ/, /^\w+\s*=\s*[\d"'\[]/, /^(def |class |if |for |while |return |print\()/,
      /^(const |let |var |function |import )/, /^\s*(\/\/|#|\/\*)/,
      /^\{$/, /^\}$/, /^\s+\{$/, /^\s+\}$/,
      /^"[^"]+":/, /^[A-Za-z0-9_.+-]+\s+\d[\w.+-]*$/, /^-+\s+-+$/,
      /^Package\s+Version$/,
    ];
    function isCodeLine(line) {
      const t = line.trim();
      return t && codePatterns.some(p => p.test(t));
    }

    // 表格刷新
    function flushTable() {
      if (tableRows.length === 0) {
        inTable = false;
        return;
      }
      tableRows = tableRows.filter(row => row.some(cell => cell.length > 0));
      if (tableRows.length === 0) {
        inTable = false;
        return;
      }
      const maxCols = Math.max(...tableRows.map(r => r.length));
      tableRows = tableRows.map(row => {
        while (row.length < maxCols) row.push('');
        return row.map(cell => cell.replace(/\|/g, '\\|'));
      });
      let tableMarkdown = '\n| ' + tableRows[0].join(' | ') + ' |\n';
      tableMarkdown += '| ' + tableRows[0].map(() => '---').join(' | ') + ' |\n';
      for (let i = 1; i < tableRows.length; i++) {
        tableMarkdown += '| ' + tableRows[i].join(' | ') + ' |\n';
      }
      tableRows = [];
      inTable = false;
      appendBlock(tableMarkdown + '\n');
    }

    // 代码块刷新
    function flushCodeBlock() {
      if (!inCodeBlock) return;
      appendBlock(`\n\`\`\`\n${codeLines.join('\n')}\n\`\`\`\n\n`);
      codeLines = [];
      inCodeBlock = false;
    }

    const imageEntries = Object.entries(imageMap)
      .map(([pos, img]) => [parseInt(pos, 10), img])
      .sort((a, b) => a[0] - b[0]);

    function appendImage(img) {
      const altText = escapeMarkdownText(img.descr || 'image');
      const imgTag = CONFIG.useImageTag
        ? `<img src="${escapeHtmlAttr(img.url)}" alt="${escapeHtmlAttr(img.descr || 'image')}" />`
        : `![${altText}](${img.url})`;
      appendBlock('\n' + imgTag + '\n\n');
    }
    function isLikelyCodeLine(text, lineStats, options = {}) {
      const { hasCodeMark = false, inCodeBlock = false } = options;
      const normalized = text.trim();
      if (!normalized) return false;
      if (hasCodeMark) return true;

      const codeRatio = lineStats.visibleChars ? lineStats.codeChars / lineStats.visibleChars : 0;
      if (codeRatio >= 0.45) return true;
      if (isCodeLine(normalized)) return true;

      if (inCodeBlock) {
        if (codeRatio >= 0.2) return true;
        if (/^(Attention:|ATTENTION:|Example of |For instance:|To include additional )/.test(normalized)) return false;
        if (/^(#|\{|\}|\]|\)|\[|\()/.test(normalized)) return true;
      }

      return false;
    }

    // 跟踪文本位置以插入图片
    let charPos = 0;
    let imageIndex = 0;
    let skippedLeadingTitle = false;

    // ==== 主循环 ====
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineStartPos = charPos;
      charPos += line.length + 1; // +1 for \r

      // ---- 检查此行之前是否有图片需要插入 ----
      while (imageIndex < imageEntries.length) {
        const [pos, img] = imageEntries[imageIndex];
        if (pos < lineStartPos) {
          imageIndex++;
          continue;
        }
        if (pos >= charPos) break;

        if (inTable) flushTable();
        if (inCodeBlock) flushCodeBlock();
        appendImage(img);
        imageIndex++;
      }

      const plainLine = extractPlainText(line, { preserveSpacing: true });
      const normalizedLine = plainLine.trim();
      const inlineLine = renderInlineLine(line, lineStartPos);
      const lineStats = getLineStats(line, lineStartPos);

      // ---- 空行 ----
      if (normalizedLine.length === 0 || line.trim() === HEADING_MARK) {
        if (inTable) flushTable();
        if (inCodeBlock) codeLines.push('');
        else if (!prevWasEmpty) {
          appendBlock('\n');
          prevWasEmpty = true;
        }
        continue;
      }
      prevWasEmpty = false;

      // ---- 表格：表头起始 ----
      if (line.startsWith(TABLE_HEADER_START)) {
        if (inCodeBlock) flushCodeBlock();
        if (inTable) flushTable();
        inTable = true;
        tableRows.push([processLinks(cleanCell(line.replace(TABLE_HEADER_START, '')))]);
        continue;
      }

      // ---- 表格：数据行 ----
      if (line.startsWith(TABLE_CELL_SEP + TABLE_ROW_START)) {
        if (!inTable) inTable = true;
        tableRows.push([processLinks(cleanCell(line.replace(TABLE_CELL_SEP + TABLE_ROW_START, '')))]);
        continue;
      }

      // ---- 表格：续列 ----
      if (line.startsWith(TABLE_CELL_SEP)) {
        if (!inTable) {
          inTable = true;
          tableRows.push([]);
        }
        if (tableRows.length > 0) {
          tableRows[tableRows.length - 1].push(processLinks(cleanCell(line.replace(TABLE_CELL_SEP, ''))));
        }
        continue;
      }

      // ---- 非表格行：结束表格 ----
      if (inTable) flushTable();

      // ---- 代码块 ----
      const hasCodeMark = line.includes(CODE_BLOCK_MARK);
      const hasInlineCodeMark = line.includes(CODE_INLINE_MARK);
      const likelyCodeLine = isLikelyCodeLine(plainLine, lineStats, { hasCodeMark, inCodeBlock });

      if (likelyCodeLine) {
        if (!inCodeBlock) {
          inCodeBlock = true;
          codeLines = [];
        }
        codeLines.push(plainLine.trimEnd());
        continue;
      }
      if (inCodeBlock) flushCodeBlock();

      // ---- 普通行 ----
      let outputLine = inlineLine || processLinks(normalizedLine);
      if (!outputLine) continue;

      if (!skippedLeadingTitle && outputLine === cleanText(title)) {
        skippedLeadingTitle = true;
        continue;
      }

      if (lineStats.heading) {
        appendBlock('\n' + '#'.repeat(lineStats.heading) + ' ' + outputLine + '\n\n');
        continue;
      }

      if (isSectionTitle(normalizedLine)) {
        appendBlock('\n## ' + outputLine.replace(/:$/, '') + '\n\n');
        continue;
      }

      if (/^[•·▪◦●]\s*/.test(normalizedLine)) {
        appendBlock('- ' + outputLine.replace(/^[•·▪◦●]\s*/, '') + '\n');
        continue;
      }

      if (/^(\d+|[a-zA-Z])\./.test(normalizedLine)) {
        appendBlock(normalizeListSpacing(outputLine) + '\n');
        continue;
      }

      if (hasInlineCodeMark && !/[`]/.test(outputLine)) {
        outputLine = `\`${outputLine}\``;
      }

      appendBlock(outputLine + '\n\n');
    }

    // 结尾
    if (inTable) flushTable();
    if (inCodeBlock) flushCodeBlock();

    // 检查是否有图片在文本末尾之后
    const textLen = rawText.length;
    while (imageIndex < imageEntries.length) {
      const [pos, img] = imageEntries[imageIndex];
      if (pos >= textLen) appendImage(img);
      imageIndex++;
    }

    // 文档头
    const imgCount = Object.keys(imageMap).length;
    const normalizedTitle = cleanText(title) || '未命名文档';
    const header = [
      `# ${normalizedTitle}`,
      '',
      `> 📄 导出自腾讯文档 | 作者: ${creator} | 导出时间: ${new Date().toLocaleString('zh-CN')}`,
      imgCount > 0 ? `> 🖼️ 包含 ${imgCount} 张图片` : '',
      '',
      '---',
      '',
    ].filter(Boolean).join('\n');

    return (header + markdownParts.join('')).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  // ========== 下载图片 ==========
  async function downloadImages(imageMap, title) {
    const safeName = sanitizeFileName(title);
    const dirName = `${safeName}_${CONFIG.imagesDir}`;
    const entries = Object.entries(imageMap);

    if (entries.length === 0) {
      log('没有图片需要下载');
      return;
    }

    log(`开始下载 ${entries.length} 张图片...`);

    // 使用 GM_download（Tampermonkey 环境）
    if (typeof GM_download !== 'undefined') {
      let downloaded = 0;
      for (const [pos, img] of entries) {
        const ext = (img.url.match(/type=image\/(\w+)/) || [, 'png'])[1];
        const filename = `${dirName}/img_${pos}.${ext}`;
        try {
          GM_download({
            url: img.url,
            name: filename,
            onload: () => {
              downloaded++;
              log(`  ✅ [${downloaded}/${entries.length}] ${filename}`);
            },
            onerror: (err) => {
              warn(`  ❌ 下载失败: ${filename} - ${err.error || 'unknown'}`);
            }
          });
          // 避免并发过多
          await new Promise(r => setTimeout(r, 200));
        } catch (e) {
          warn(`  ❌ 下载异常: ${filename}`);
        }
      }
    } else {
      // 降级：打开图片链接让用户手动保存
      warn('GM_download 不可用，将打开图片链接。如需自动下载，请确保脚本有 GM_download 权限。');
      for (let i = 0; i < Math.min(entries.length, 5); i++) {
        const [, img] = entries[i];
        window.open(img.url, '_blank');
      }
      if (entries.length > 5) {
        log('（已打开前 5 张图片，其余请手动访问链接）');
      }
    }
  }

  // ========== 下载文件 ==========
  function downloadFile(content, filename) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    log(`✅ 下载完成: ${filename}`);
  }

  // ========== 主流程 ==========
  async function exportDoc() {
    try {
      log('🚀 开始导出...');
      const apiData = await fetchDocData();
      const { rawText, formatMap, imageMap } = parseMutations(apiData);
      const title = apiData.clientVars?.title || document.title || '未命名文档';
      const creator = apiData.clientVars?.userName || '未知';

      const imgCount = Object.keys(imageMap).length;
      log(`📊 格式: ${Object.keys(formatMap).length} 段格式 | 🖼️ 图片: ${imgCount} 张`);

      const markdown = convertToMarkdown(rawText, formatMap, imageMap, title, creator);
      log(`📝 Markdown 生成完成 (${markdown.length} 字符)`);

      // 下载 Markdown
      if (CONFIG.autoDownload) {
        const safeName = sanitizeFileName(title);
        downloadFile(markdown, `${safeName}.md`);
      }

      // 复制到剪贴板
      try {
        await copyToClipboard(markdown);
        log('📋 已复制到剪贴板');
      } catch (e) {
        warn('剪贴板复制失败，文件已下载');
      }

      // 下载图片
      if (CONFIG.downloadImages && imgCount > 0) {
        await downloadImages(imageMap, title);
      }

      // 打印图片链接列表
      if (imgCount > 0) {
        log(`\n🖼️ 图片链接列表（共 ${imgCount} 张）：`);
        for (const [pos, img] of Object.entries(imageMap)) {
          log(`  [pos=${pos}] ${img.url}`);
        }
      }

      return markdown;
    } catch (e) {
      log(`❌ 导出失败: ${e.message}`);
      alert(`导出失败: ${e.message}`);
      throw e;
    }
  }

  // ========== 注入 UI ==========
  function injectButton() {
    if (!CONFIG.addButton) return;
    if (document.getElementById('wxd-export-btn')) return;

    const positions = {
      'bottom-right': 'bottom: 20px; right: 20px;',
      'bottom-left': 'bottom: 20px; left: 20px;',
      'top-right': 'top: 20px; right: 20px;',
      'top-left': 'top: 20px; left: 20px;',
    };

    const btn = document.createElement('button');
    btn.id = 'wxd-export-btn';
    btn.textContent = '📄 导出 MD';
    btn.title = '导出为 Markdown（含图片链接）';
    btn.style.cssText = `
      position: fixed; ${positions[CONFIG.buttonPosition] || positions['bottom-right']}
      z-index: 99999; padding: 10px 18px; background: #07c160; color: white;
      border: none; border-radius: 8px; font-size: 14px; font-weight: bold;
      cursor: pointer; box-shadow: 0 2px 12px rgba(0,0,0,0.15);
      transition: all 0.2s; user-select: none;
    `;
    btn.onmouseenter = () => { btn.style.background = '#06ad56'; btn.style.transform = 'scale(1.05)'; };
    btn.onmouseleave = () => { btn.style.background = '#07c160'; btn.style.transform = 'scale(1)'; };
    btn.onclick = async () => {
      btn.textContent = '⏳ 导出中...';
      btn.disabled = true; btn.style.opacity = '0.7';
      try {
        await exportDoc();
        btn.textContent = '✅ 导出成功';
        btn.style.background = '#52c41a';
      } catch (e) {
        btn.textContent = '❌ 导出失败';
        btn.style.background = '#ff4d4f';
      }
      setTimeout(() => {
        btn.textContent = '📄 导出 MD';
        btn.disabled = false; btn.style.opacity = '1'; btn.style.background = '#07c160';
      }, 3000);
    };
    document.body.appendChild(btn);
    log('✅ 按钮已注入');
  }

  // ========== 启动 ==========
  log('脚本已加载 v1.3.0');
  if (document.readyState === 'complete') injectButton();
  else window.addEventListener('load', injectButton);

  window.exportTencentDoc = exportDoc;
  log('💡 控制台输入 exportTencentDoc() 手动触发');
})();

console.log(
  '%c[腾讯文档导出]%c v1.3.0 加载完成 📄🖼️ | 含图片提取 | exportTencentDoc()',
  'color: #07c160; font-weight: bold', 'color: inherit'
);
