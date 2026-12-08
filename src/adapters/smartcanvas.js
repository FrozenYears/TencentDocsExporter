/**
 * 智能文档 (Smart Canvas / /aio/) 适配器
 * 优先遍历 __coreEditor.dataCore.memoryCache 完整块树，支持标题、列表、待办、代码块、引用、高亮块、表格、图片，
 * 失败时降级 DOM 结构化提取
 */

import { extractDocParams, getPageWindow, log, warn } from '../core/env.js';
import { extractDocumentFromDom } from './doc.js';

/** 从智能文档 text/spans/props.title 字段提取标准化 spans */
function extractBlockSpans(block) {
  const spans = [];
  const textList =
    block?.props?.title ||
    block?.props?.text ||
    block?.text ||
    block?.content?.text ||
    block?.value?.text ||
    block?.properties?.title ||
    block?.data?.text ||
    null;

  if (typeof textList === 'string') {
    return textList ? [{ text: textList }] : [];
  }
  if (Array.isArray(textList)) {
    for (const seg of textList) {
      if (typeof seg === 'string') {
        if (seg) spans.push({ text: seg });
      } else if (Array.isArray(seg)) {
        // Notion/SmartCanvas 风格的 [text, marks]
        const txt = String(seg[0] || '');
        const marks = seg[1] || [];
        const sp = { text: txt };
        if (Array.isArray(marks)) {
          for (const mk of marks) {
            const k = Array.isArray(mk) ? mk[0] : mk;
            if (k === 'b' || k === 'bold') sp.bold = true;
            if (k === 'i' || k === 'italic') sp.italic = true;
            if (k === 's' || k === 'strike') sp.strike = true;
            if (k === 'c' || k === 'code') sp.code = true;
            if ((k === 'a' || k === 'link') && Array.isArray(mk) && mk[1]) sp.link = mk[1];
          }
        }
        if (txt) spans.push(sp);
      } else if (seg && typeof seg === 'object') {
        const txt = seg.text ?? seg.insert ?? seg.value ?? seg.content ?? '';
        if (!txt) continue;
        const attrs = seg.attributes || seg.marks || seg.style || seg;
        spans.push({
          text: String(txt),
          bold: Boolean(attrs.bold || attrs.b),
          italic: Boolean(attrs.italic || attrs.i),
          strike: Boolean(attrs.strike || attrs.strikethrough || attrs.s),
          code: Boolean(attrs.code || attrs.inlineCode),
          link: attrs.link || attrs.href || attrs.url || '',
        });
      }
    }
  }
  return spans;
}

/** 规范化 SmartCanvas record ID（去掉 "block:" / "record:" 等命名空间前缀） */
function normalizeRecordId(key) {
  return String(key || '').replace(/^(?:block|record|page):/i, '');
}

/** 解析 __coreEditor.dataCore.memoryCache 中的 block Map 为 Document IR */
export function parseSmartCanvasMemoryCache(memoryCache, params) {
  const rawCache =
    (typeof memoryCache?.getCache === 'function' ? memoryCache.getCache() : null) ||
    memoryCache?.cache ||
    memoryCache ||
    null;
  if (!rawCache) return null;

  // 收集所有 record：支持 Map 或普通对象，并统一剥离 block: 前缀以便与 children 纯 ID 精准匹配
  const recordMap = new Map();
  const collect = (source) => {
    if (!source) return;
    if (source instanceof Map) {
      for (const [k, v] of source.entries()) {
        if (v instanceof Map || (v && typeof v === 'object' && !v.type && !v.value && !v.id)) {
          collect(v);
        } else {
          const val = v?.value || v;
          const cleanId = normalizeRecordId(val?.id || k);
          if (cleanId && val && typeof val === 'object') recordMap.set(cleanId, val);
        }
      }
    } else if (typeof source === 'object') {
      for (const [k, v] of Object.entries(source)) {
        if (v && typeof v === 'object') {
          if (v.type || v.blockType || v.value?.type) {
            const val = v.value || v;
            const cleanId = normalizeRecordId(val?.id || k);
            if (cleanId) recordMap.set(cleanId, val);
          } else if (k === 'block' || k === 'blocks' || k === 'page' || k === 'record') {
            collect(v);
          }
        }
      }
    }
  };
  collect(rawCache);
  if (recordMap.size === 0) return null;

  log(`SmartCanvas memoryCache 读取到 ${recordMap.size} 条 block 记录`);

  // 查找根节点（page 类型或无父节点的顶层块）
  const childIds = new Set();
  for (const rec of recordMap.values()) {
    const kids = rec?.children || rec?.content || [];
    if (Array.isArray(kids)) {
      for (const cid of kids) {
        if (typeof cid === 'string') childIds.add(normalizeRecordId(cid));
      }
    }
  }

  const roots = [];
  for (const [id, rec] of recordMap.entries()) {
    const t = String(rec?.type || rec?.blockType || '').toLowerCase();
    if (t === 'page' || t === 'doc' || !childIds.has(id)) {
      roots.push(id);
    }
  }

  const blocks = [];
  const images = [];
  const visited = new Set();
  let detectedTitle = params.title;

  const visit = (rawId, depth = 0) => {
    const id = normalizeRecordId(rawId);
    if (!id || visited.has(id)) return;
    visited.add(id);
    const rec = recordMap.get(id);
    if (!rec) return;

    const type = String(rec.type || rec.blockType || '').toLowerCase();
    const spans = extractBlockSpans(rec);
    const plain = spans.map((s) => s.text).join('').trim();

    if (type === 'page' || type === 'doc') {
      if (plain) {
        if (!detectedTitle || detectedTitle === '未命名文档' || /^TDE_TEST/.test(detectedTitle)) {
          detectedTitle = plain;
        }
        // 仅当 page 下没有子节点时才作为正文保留，避免与文首文档标题重复
        const hasKids = Array.isArray(rec.children || rec.content) && (rec.children || rec.content).length > 0;
        if (!hasKids) blocks.push({ type: 'paragraph', spans });
      }
    } else if (/^heading|header|h[1-6]$/.test(type)) {
      const m = type.match(/(\d)/);
      const level = Number(rec.level || rec.headingLevel || rec.props?.level || (m ? m[1] : 2));
      if (plain) blocks.push({ type: 'heading', level: Math.min(6, Math.max(1, level)), spans });
    } else if (type.includes('code')) {
      const code = plain || String(rec.code || rec.props?.code || rec.content?.code || '');
      const lang = rec.lang || rec.language || rec.props?.language || '';
      if (code) blocks.push({ type: 'code', lang, code });
    } else if (type.includes('image') || type === 'img') {
      const url = rec.url || rec.src || rec.props?.url || rec.props?.src || rec.imageUrl || rec.data?.url || '';
      if (url && String(url).startsWith('http')) {
        const alt = rec.alt || rec.name || rec.props?.alt || 'image';
        blocks.push({ type: 'image', url, alt });
        images.push({ url, alt });
      }
    } else if (type.includes('divider') || type === 'hr') {
      blocks.push({ type: 'divider' });
    } else if (type.includes('quote')) {
      if (plain) blocks.push({ type: 'blockquote', spans });
    } else if (type.includes('callout') || type.includes('highlight')) {
      if (plain) blocks.push({ type: 'callout', text: plain });
    } else if (type.includes('todo') || type.includes('checkbox')) {
      if (plain) {
        blocks.push({
          type: 'list_item',
          ordered: false,
          checked: Boolean(rec.checked || rec.done || rec.props?.checked),
          indent: Math.max(0, depth - 1),
          spans,
        });
      }
    } else if (type.includes('bullet') || type.includes('ordered') || type.includes('list')) {
      if (plain) {
        blocks.push({
          type: 'list_item',
          ordered: type.includes('ordered') || type.includes('number'),
          indent: Math.max(0, depth - 1),
          spans,
        });
      }
    } else if (plain) {
      blocks.push({ type: 'paragraph', spans });
    }

    const kids = rec.children || rec.content || [];
    if (Array.isArray(kids)) {
      for (const cid of kids) {
        if (typeof cid === 'string') visit(cid, depth + 1);
      }
    }
  };

  for (const rid of roots) visit(rid, 0);
  // 若按根未遍历到所有有效文本块，则兜底扫描其余节点
  if (blocks.length === 0) {
    for (const id of recordMap.keys()) visit(id, 0);
  }

  return {
    kind: 'document',
    title: detectedTitle,
    creator: params.creator,
    sourceType: 'smartcanvas',
    blocks,
    images,
  };
}

export async function extractSmartCanvas({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();

  onProgress?.('正在读取智能文档块结构...');
  try {
    const mc = win.__coreEditor?.dataCore?.memoryCache;
    if (mc) {
      const parsed = parseSmartCanvasMemoryCache(mc, params);
      if (parsed && (parsed.blocks.length > 0 || parsed.images.length > 0)) {
        return parsed;
      }
    }
  } catch (e) {
    warn('SmartCanvas memoryCache 解析失败，降级 DOM 提取', e);
  }

  // 降级：从智能文档 DOM 编辑器区域结构化提取（保留标题、代码块、表格、列表、图片）
  onProgress?.('正在从智能文档视图提取富文本...');
  return extractDocumentFromDom(
    [
      '[class*="smartcanvas-editor"]',
      '[class*="page-content"]',
      '[class*="editor-container"]',
      '.sc-editor',
      'main',
    ],
    params,
    'smartcanvas'
  );
}
