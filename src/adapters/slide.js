/**
 * 幻灯片 (Slide / txdoc/ppt) 适配器
 * 解析 window.renderData.slideRenderData 渲染树（文本、标题、表格、图片），兜底提取页面 DOM
 */

import { extractDocParams, getPageWindow, log } from '../core/env.js';

/** 递归遍历单页幻灯片的 renderData 节点树，提取文本块与图片 */
function collectSlideElements(node, acc) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectSlideElements(item, acc);
    return;
  }

  // 文本节点提取
  const directText =
    (typeof node.text === 'string' && node.text) ||
    (typeof node.content === 'string' && node.content) ||
    (typeof node.str === 'string' && node.str) ||
    (typeof node.value === 'string' && node.type && /text|run|span|char/i.test(String(node.type)) ? node.value : '');

  if (directText && directText.trim()) {
    const fontSize = Number(node.fontSize || node.style?.fontSize || node.size || 0);
    acc.textNodes.push({ text: directText.trim(), fontSize });
  }

  // 段落数组 / 富文本 runs
  if (Array.isArray(node.paragraphs)) {
    for (const p of node.paragraphs) {
      const line = [];
      const runs = p.runs || p.children || p.spans || [];
      for (const r of runs) {
        const t = r?.text || r?.content || r?.value || '';
        if (t) line.push(t);
      }
      const joined = line.join('').trim();
      if (joined) {
        const fs = Number(runs[0]?.fontSize || p.fontSize || 0);
        acc.textNodes.push({ text: joined, fontSize: fs });
      }
    }
  }

  // 图片节点
  const imgUrl = node.imageUrl || node.src || node.url || node.image?.url || node.fillStyle?.blipFill?.url || '';
  if (typeof imgUrl === 'string' && imgUrl.startsWith('http') && !acc.seenImgs.has(imgUrl)) {
    acc.seenImgs.add(imgUrl);
    acc.images.push({ url: imgUrl, alt: node.name || node.alt || `slide-img-${acc.images.length + 1}` });
  }

  // 表格节点
  if (Array.isArray(node.rows) && node.rows.length > 0 && node.type && /table/i.test(String(node.type))) {
    const tbl = [];
    for (const r of node.rows) {
      const cells = (r.cells || r || []).map((c) => {
        const sub = { textNodes: [], images: [], seenImgs: new Set(), tables: [] };
        collectSlideElements(c, sub);
        return sub.textNodes.map((x) => x.text).join(' ').trim();
      });
      if (cells.some(Boolean)) tbl.push(cells);
    }
    if (tbl.length > 0) {
      acc.tables.push(tbl);
      return;
    }
  }

  // 递归子节点
  for (const key of ['children', 'items', 'elements', 'shapes', 'layers', 'body', 'textBody']) {
    if (node[key]) collectSlideElements(node[key], acc);
  }
}

export async function extractSlide({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();

  onProgress?.('正在解析幻灯片结构...');
  const rd = win.renderData || {};
  const slideInfo = rd.slideInfo || {};
  const renderList = Array.isArray(rd.slideRenderData) ? rd.slideRenderData : [];
  const slides = [];

  if (renderList.length > 0) {
    log(`从 renderData 读取到 ${renderList.length} 页幻灯片`);
    renderList.forEach((pageData, idx) => {
      const acc = { textNodes: [], images: [], seenImgs: new Set(), tables: [] };
      collectSlideElements(pageData, acc);

      // 去重相邻完全一致文本，并挑出字号最大/首段作为页标题
      const uniqueTexts = [];
      for (const tn of acc.textNodes) {
        if (!uniqueTexts.includes(tn.text)) uniqueTexts.push(tn.text);
      }

      let slideTitle = '';
      if (acc.textNodes.length > 0) {
        const sortedBySize = [...acc.textNodes].sort((a, b) => b.fontSize - a.fontSize);
        slideTitle = sortedBySize[0].fontSize > 0 ? sortedBySize[0].text : uniqueTexts[0];
      }

      const bodyTexts = uniqueTexts.filter((t) => t !== slideTitle);
      slides.push({
        index: idx + 1,
        title: slideTitle || `第 ${idx + 1} 页`,
        texts: bodyTexts,
        notes: pageData.notes || pageData.noteText || '',
        images: acc.images,
        tables: acc.tables,
      });
    });
  }

  // 兜底：若 renderData 为空或无文本，尝试扫描幻灯片缩略图/主画布 DOM
  if (slides.length === 0 || slides.every((s) => s.texts.length === 0 && s.images.length === 0 && s.title.startsWith('第 '))) {
    const domSlides = [];
    const slideEls = document.querySelectorAll('[class*="slide-item"], [class*="slide-page"], [class*="canvas-slide"], .slide-container');
    slideEls.forEach((el, idx) => {
      const lines = (el.innerText || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const imgs = [...el.querySelectorAll('img')]
        .map((img) => ({ url: img.currentSrc || img.src, alt: img.alt || 'slide-image' }))
        .filter((img) => img.url && img.url.startsWith('http'));
      if (lines.length > 0 || imgs.length > 0) {
        domSlides.push({
          index: idx + 1,
          title: lines[0] || `第 ${idx + 1} 页`,
          texts: lines.slice(1),
          notes: '',
          images: imgs,
          tables: [],
        });
      }
    });
    if (domSlides.length > 0) {
      return {
        kind: 'slide',
        title: params.title,
        creator: params.creator,
        sourceType: 'slide',
        width: slideInfo.slideWidth || 1920,
        height: slideInfo.slideHeight || 1080,
        slides: domSlides,
      };
    }
  }

  return {
    kind: 'slide',
    title: params.title,
    creator: params.creator,
    sourceType: 'slide',
    width: slideInfo.slideWidth || 1920,
    height: slideInfo.slideHeight || 1080,
    slides: slides.length > 0 ? slides : [{ index: 1, title: params.title, texts: [], notes: '', images: [], tables: [] }],
  };
}
