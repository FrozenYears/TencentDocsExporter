/**
 * Markdown 文档 (/markdown/) 适配器
 * 优先直接读取 window.MarkdownDB.clientMarkdownText 与 /api/markdown/read/data 源码
 */

import { extractDocParams, getPageWindow, log, warn } from '../core/env.js';

export async function extractMarkdown({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  onProgress?.('正在提取 Markdown 源码...');

  let mdText = '';

  // 1. 直接读取内存 MarkdownDB
  if (typeof win.MarkdownDB?.clientMarkdownText === 'string' && win.MarkdownDB.clientMarkdownText.length > 0) {
    mdText = win.MarkdownDB.clientMarkdownText;
    log(`从 MarkdownDB 直接读取到 ${mdText.length} 字符`);
  }

  // 2. 尝试接口拉取 /api/markdown/read/data
  if (!mdText) {
    try {
      const qs = new URLSearchParams();
      if (params.xsrf) qs.set('xsrf', params.xsrf);
      if (params.globalPadId) qs.set('file_id', params.globalPadId);
      else if (params.localPadId) qs.set('pad_id', params.localPadId);
      const r = await fetch(`/api/markdown/read/data?${qs.toString()}`, { credentials: 'include' });
      if (r.ok) {
        const j = await r.json();
        mdText = j?.data?.content || j?.data?.markdown || j?.content || '';
      }
    } catch (e) {
      warn('/api/markdown/read/data 拉取失败', e);
    }
  }

  // 3. 兜底读取 CodeMirror / 预览区文本
  if (!mdText) {
    const editorEl = document.querySelector('.cm-content, .CodeMirror-code, textarea, [class*="markdown-preview"], main');
    if (editorEl) {
      mdText = editorEl.value !== undefined ? editorEl.value : (editorEl.innerText || '');
    }
  }

  // 提取其中的图片链接
  const images = [];
  const imgRegex = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
  let m;
  while ((m = imgRegex.exec(mdText)) !== null) {
    images.push({ alt: m[1] || 'image', url: m[2] });
  }

  return {
    kind: 'document',
    title: params.title,
    creator: params.creator,
    sourceType: 'markdown',
    rawMarkdown: mdText,
    blocks: mdText
      .split(/\r?\n\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => ({ type: 'paragraph', spans: [{ text: p }] })),
    images,
  };
}
