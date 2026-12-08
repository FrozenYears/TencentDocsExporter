/**
 * 幻灯片 (Slide / txdoc/ppt) 适配器
 * 解析 window.renderData.slideRenderData 渲染树：
 *  1) 从 node.font 解析精确字号（如 "normal 400 120px ..."）
 *  2) 按 transform.ty 聚合同行中英混排 Text Run 并按 transform.tx 从左到右拼接
 *  3) 自动合并相邻同字号大标题折行，完整还原每页标题、正文、表格与图片
 */

import { extractDocParams, getPageWindow, log } from '../core/env.js';

/** 从 CSS font 字符串解析字号 px（如 "normal 400 120px ..." -> 120） */
function parseFontSizePx(node) {
  if (Number(node?.fontSize) > 0) return Number(node.fontSize);
  if (Number(node?.style?.fontSize) > 0) return Number(node.style.fontSize);
  if (typeof node?.font === 'string') {
    const m = node.font.match(/(\d+(?:\.\d+)?)px/i);
    if (m) return Number(m[1]);
  }
  return 0;
}

/** 递归遍历单页幻灯片 renderData 节点树，提取带坐标/字号的文本 Run、图片与表格 */
function collectSlideElements(node, acc, offsetX = 0, offsetY = 0) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectSlideElements(item, acc, offsetX, offsetY);
    return;
  }

  const tx = offsetX + Number(node.transform?.tx || 0);
  const ty = offsetY + Number(node.transform?.ty || 0);

  // 文本节点提取（保留原始前后空格以便同行拼接中英混排）
  const directText =
    (typeof node.content === 'string' && node.content) ||
    (typeof node.text === 'string' && node.text) ||
    (typeof node.str === 'string' && node.str) ||
    '';

  if (directText && directText.length > 0) {
    const fontSize = parseFontSizePx(node);
    acc.runs.push({ text: directText, fontSize, tx, ty });
  }

  // 段落数组 / 富文本 runs
  if (Array.isArray(node.paragraphs)) {
    for (const p of node.paragraphs) {
      const runs = p.runs || p.children || p.spans || [];
      const line = runs.map((r) => r?.text || r?.content || r?.value || '').join('').trim();
      if (line) {
        acc.runs.push({ text: line, fontSize: parseFontSizePx(runs[0] || p), tx, ty });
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
        const sub = { runs: [], images: [], seenImgs: new Set(), tables: [] };
        collectSlideElements(c, sub);
        return mergeRunsIntoLines(sub.runs).map((l) => l.text).join(' ').trim();
      });
      if (cells.some(Boolean)) tbl.push(cells);
    }
    if (tbl.length > 0) {
      acc.tables.push(tbl);
      return;
    }
  }

  for (const key of ['children', 'items', 'elements', 'shapes', 'layers', 'body', 'textBody']) {
    if (node[key]) collectSlideElements(node[key], acc, tx, ty);
  }
}

/**
 * 纯函数：将散落的 Text Run 按 y 坐标聚合成逻辑行，同行内按 x 坐标排序拼接（解决中英混排被拆段问题）
 */
export function mergeRunsIntoLines(runs) {
  if (!Array.isArray(runs) || runs.length === 0) return [];
  const sorted = [...runs].sort((a, b) => (a.ty - b.ty) || (a.tx - b.tx));
  const grouped = [];

  for (const r of sorted) {
    const tol = Math.max(8, (r.fontSize || 24) * 0.35);
    const last = grouped[grouped.length - 1];
    if (last && Math.abs(r.ty - last.ty) <= tol) {
      last.runs.push(r);
      if (r.fontSize > last.fontSize) last.fontSize = r.fontSize;
    } else {
      grouped.push({ ty: r.ty, fontSize: r.fontSize || 0, runs: [r] });
    }
  }

  return grouped
    .map((g) => {
      g.runs.sort((a, b) => a.tx - b.tx);
      const text = g.runs.map((x) => x.text).join('').replace(/\s+/g, ' ').trim();
      return { text, fontSize: g.fontSize, ty: g.ty };
    })
    .filter((l) => l.text.length > 0);
}

/** 纯函数：将单页幻灯片渲染树解析为标准 Slide 页面对象（便于单元测试） */
export function parseSlidePageData(pageData, index) {
  const acc = { runs: [], images: [], seenImgs: new Set(), tables: [] };
  collectSlideElements(pageData, acc);
  const lines = mergeRunsIntoLines(acc.runs);

  let slideTitle = '';
  let bodyLines = [];

  if (lines.length > 0) {
    const maxFont = Math.max(...lines.map((l) => l.fontSize));
    if (maxFont > 0) {
      // 合并字号达到最大字号 90% 且连续相邻的折行标题
      const titleParts = [];
      let titleFinished = false;
      for (const ln of lines) {
        if (!titleFinished && ln.fontSize >= maxFont * 0.9) {
          titleParts.push(ln.text);
        } else {
          if (titleParts.length > 0) titleFinished = true;
          bodyLines.push(ln.text);
        }
      }
      slideTitle = titleParts.join(' ').replace(/\s+/g, ' ').trim();
    } else {
      slideTitle = lines[0].text;
      bodyLines = lines.slice(1).map((l) => l.text);
    }
  }

  return {
    index,
    title: slideTitle || `第 ${index} 页`,
    texts: bodyLines,
    notes: pageData?.notes || pageData?.noteText || '',
    images: acc.images,
    tables: acc.tables,
  };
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
      slides.push(parseSlidePageData(pageData, idx + 1));
    });
  }

  if (slides.length === 0 || slides.every((s) => s.texts.length === 0 && s.images.length === 0 && s.title === `第 ${s.index} 页`)) {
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
