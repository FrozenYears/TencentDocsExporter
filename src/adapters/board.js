/**
 * 白板 (Board) / 思维导图 (Mind) / 流程图 (Flowchart) 适配器
 * 优先使用 window.__board API 与 /api/board/read/* 接口，支持多画布页、节点树、连线与矢量 SVG 抓取
 */

import { extractDocParams, getPageWindow, log, warn } from '../core/env.js';

/** 从腾讯白板 editableDocs.docs 递归提取完整人类可读文本 */
function extractEditableDocsText(editableDocs) {
  if (!editableDocs || typeof editableDocs !== 'object') return '';
  const docs = editableDocs.docs || editableDocs;
  const lines = [];

  const collectPara = (para) => {
    if (!para || typeof para !== 'object') return;
    if (Array.isArray(para)) {
      for (const p of para) collectPara(p);
      return;
    }
    if (Array.isArray(para.nodes)) {
      const joined = para.nodes.map((n) => (typeof n?.text === 'string' ? n.text : '')).join('');
      if (joined.trim()) lines.push(joined.trim());
    } else if (typeof para.text === 'string' && para.text.trim()) {
      lines.push(para.text.trim());
    }
  };

  if (docs.paragraph) collectPara(docs.paragraph);
  if (docs.paragraphs) collectPara(docs.paragraphs);
  if (Array.isArray(docs.nodes)) collectPara(docs);
  return lines.join('\n').trim();
}

/** 提取节点的可读文本 */
function extractNodeText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.editableDocs) {
    const edText = extractEditableDocsText(node.editableDocs);
    if (edText) return edText;
  }
  if (typeof node.text === 'string') return node.text.trim();
  if (typeof node.label === 'string') return node.label.trim();
  if (typeof node.title === 'string') return node.title.trim();
  if (
    typeof node.name === 'string' &&
    !/^(node|shape|rect|group|container|frame|mind|textgraphics|pathtext|sticknote|connectline|artboard|bitmap|pen|\*|图片|画板|页面)_?\d*$/i.test(
      node.name.trim()
    )
  ) {
    return node.name.trim();
  }
  if (node.text && typeof node.text === 'object') {
    if (typeof node.text.plainText === 'string') return node.text.plainText.trim();
    if (typeof node.text.value === 'string') return node.text.value.trim();
    if (Array.isArray(node.text.ops)) {
      return node.text.ops.map((o) => o.insert || '').join('').trim();
    }
  }
  if (node.data) return extractNodeText(node.data);
  if (node.props) return extractNodeText(node.props);
  return '';
}

/** 将扁平节点数组组装为树结构（适用于腾讯白板/思维导图/流程图全类型节点） */
export function buildBoardTrees(rawNodes) {
  const byId = new Map();
  const nodes = [];
  const edges = [];
  const images = [];

  for (const rn of rawNodes || []) {
    if (!rn || typeof rn !== 'object') continue;
    const id = String(rn.id || rn.nodeId || rn.key || `n_${nodes.length}`);
    const type = String(rn.type || rn.nodeType || rn.shape || 'node').toLowerCase();

    // 跳过手绘涂鸦笔画节点
    if (type === 'pen') continue;

    // 连线 / 边（兼容腾讯白板 connectLine/line 的 start.tId -> end.tId 与通用 source/target）
    if (
      type.includes('connector') ||
      type.includes('connectline') ||
      type.includes('edge') ||
      type === 'line' ||
      (rn.source && rn.target) ||
      (rn.start?.tId && rn.end?.tId)
    ) {
      const from = String(rn.start?.tId || rn.source?.id || rn.source || rn.from || rn.startNodeId || '');
      const to = String(rn.end?.tId || rn.target?.id || rn.target || rn.to || rn.endNodeId || '');
      if (from && to && from !== to) {
        edges.push({ from, to, label: extractNodeText(rn) });
      }
      continue;
    }

    // 图片节点
    const imgUrl = rn.url || rn.src || rn.imageUrl || rn.image?.url || '';
    if (typeof imgUrl === 'string' && imgUrl.startsWith('http')) {
      images.push({ url: imgUrl, alt: extractNodeText(rn) || 'board-image' });
    }
    if (type === 'bitmap' && !imgUrl) continue;

    const text = extractNodeText(rn);
    // 思维导图优先采用 parentMindMapId，普通白板节点采用 parentId（忽略画板容器仅在无文字时）
    const rawParent = rn.parentMindMapId || rn.parentId || rn.parent || rn.pid || null;
    const childList = [];
    if (Array.isArray(rn.children)) {
      for (const c of rn.children) {
        const cid = typeof c === 'string' ? c : c?.id;
        if (cid) childList.push(String(cid));
      }
    }
    for (const arrKey of ['frontNodes', 'endNodes']) {
      if (Array.isArray(rn[arrKey])) {
        for (const c of rn[arrKey]) {
          const cid = typeof c === 'string' ? c : c?.id || c?.tId;
          if (cid && !childList.includes(String(cid))) childList.push(String(cid));
        }
      }
    }

    const item = {
      id,
      type,
      text,
      parentId: rawParent ? String(rawParent) : null,
      childrenIds: childList,
      x: Number(rn.frame?.x ?? rn.x ?? rn.position?.x ?? 0),
      y: Number(rn.frame?.y ?? rn.y ?? rn.position?.y ?? 0),
      w: Number(rn.frame?.width ?? rn.width ?? rn.w ?? 0),
      h: Number(rn.frame?.height ?? rn.height ?? rn.h ?? 0),
    };
    byId.set(id, item);
    nodes.push(item);

    if (Array.isArray(rn.children)) {
      for (const ch of rn.children) {
        if (ch && typeof ch === 'object') {
          ch.parentId = ch.parentId || id;
        }
      }
    }
  }

  // 构建父子关系：优先显式 mindMap/父子层级，再用连线补齐无父节点的有向边（如流程图/脑图连线）
  const childrenMap = new Map();
  const hasParent = new Set();
  for (const n of nodes) {
    const parentNode = n.parentId ? byId.get(n.parentId) : null;
    // 仅当父节点本身有文本或为非空容器时建立树挂接
    if (parentNode && n.parentId !== n.id && (parentNode.text || parentNode.type === 'artboard')) {
      if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
      childrenMap.get(n.parentId).push(n.id);
      hasParent.add(n.id);
    }
    for (const cid of n.childrenIds) {
      if (byId.has(cid) && cid !== n.id) {
        if (!childrenMap.has(n.id)) childrenMap.set(n.id, []);
        if (!childrenMap.get(n.id).includes(cid)) childrenMap.get(n.id).push(cid);
        hasParent.add(cid);
      }
    }
  }

  // 补充由 connectLine / line 建立的树挂接（对还没有树父节点的节点）
  for (const e of edges) {
    if (byId.has(e.from) && byId.has(e.to) && e.from !== e.to && !hasParent.has(e.to)) {
      if (!childrenMap.has(e.from)) childrenMap.set(e.from, []);
      if (!childrenMap.get(e.from).includes(e.to)) childrenMap.get(e.from).push(e.to);
      hasParent.add(e.to);
    }
  }

  const visited = new Set();
  const toTree = (id) => {
    if (visited.has(id)) return null;
    visited.add(id);
    const n = byId.get(id);
    if (!n) return null;
    const kids = (childrenMap.get(id) || [])
      .map((cid) => byId.get(cid))
      .filter(Boolean)
      .sort((a, b) => (a.y - b.y) || (a.x - b.x))
      .map((child) => toTree(child.id))
      .filter(Boolean);
    if (!n.text && kids.length === 0) return null;
    if (!n.text && kids.length === 1) return kids[0];
    return { id: n.id, text: n.text || (n.type === 'artboard' ? '画板分区' : `[${n.type}]`), children: kids };
  };

  // 按坐标 y -> x 排序根节点，保证导出阅读顺序贴合视觉从上到下、从左到右
  const roots = nodes
    .filter((n) => !hasParent.has(n.id))
    .sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const trees = roots.map((r) => toTree(r.id)).filter(Boolean);

  // 过滤出两端都存在可读文本节点的有效连线，避免 Mermaid 里出现空 ID 噪点
  const validEdges = edges.filter((e) => byId.get(e.from)?.text && byId.get(e.to)?.text);

  return { trees, nodes: nodes.filter((n) => n.text), edges: validEdges, images };
}

/** 尝试抓取页面中的主画布 SVG */
function capturePageSvg() {
  const svgs = [...document.querySelectorAll('svg')];
  let best = null;
  let bestArea = 0;
  for (const svg of svgs) {
    const r = svg.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea && r.width >= 200 && r.height >= 150) {
      bestArea = area;
      best = svg;
    }
  }
  if (!best) return '';
  try {
    const clone = best.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return new XMLSerializer().serializeToString(clone);
  } catch (_) {
    return '';
  }
}

export async function extractBoard({ docType = 'board', onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  const pages = [];

  onProgress?.('正在提取画布 / 导图节点...');

  // 1. 优先使用 window.__board.getBehaviorAPI().exportModelAsObject() 获取全量多页结构化模型，降级 getNodes()
  if (win.__board) {
    try {
      const b = win.__board;
      const model = b.getBehaviorAPI?.()?.exportModelAsObject?.();
      if (model && Array.isArray(model.pages) && model.pages.length > 0) {
        const allNodes = Array.isArray(model.nodes) ? model.nodes : Object.values(model.nodes || {});
        for (const p of model.pages) {
          const pid = p.id || p.pageId || 'page1';
          const pageNodes =
            model.pages.length === 1
              ? allNodes
              : allNodes.filter((n) => !n.pageId || n.pageId === pid || n.parentPageId === pid);
          const built = buildBoardTrees(pageNodes);
          pages.push({
            id: pid,
            name: p.name || p.title || pid,
            ...built,
            svg: pages.length === 0 ? capturePageSvg() : '',
          });
        }
        log(`从 __board.exportModelAsObject 提取到 ${pages.length} 页, ${allNodes.length} 个节点`);
      } else {
        const rawPages = b.getPages?.() || {};
        const pageList = Array.isArray(rawPages)
          ? rawPages
          : Object.entries(rawPages).map(([id, info]) => ({ id, name: info?.name || info?.title || id }));
        const activeId = b.getActivePageId?.() || pageList[0]?.id || 'page1';

        const rawNodes = b.getNodes?.() || [];
        const built = buildBoardTrees(Array.isArray(rawNodes) ? rawNodes : Object.values(rawNodes || {}));
        const activePageInfo = pageList.find((p) => p.id === activeId);
        pages.push({
          id: activeId,
          name: activePageInfo?.name || params.title || '画布 1',
          ...built,
          svg: capturePageSvg(),
        });
        log(`从 __board 提取到 ${built.nodes.length} 个节点, ${built.edges.length} 条连线`);
      }
    } catch (e) {
      warn('__board 内存提取失败，尝试接口兜底', e);
    }
  }

  // 2. 尝试通过 /api/board/read/pages & /api/board/read/data 拉取全部页面
  if (pages.length === 0 || (pages.length === 1 && pages[0].nodes.length === 0)) {
    try {
      if (params.globalPadId) {
        const qsPages = new URLSearchParams({ file_id: params.globalPadId });
        if (params.xsrf) qsPages.set('xsrf', params.xsrf);
        const rp = await fetch(`/api/board/read/pages?${qsPages.toString()}`, { credentials: 'include' });
        if (rp.ok) {
          const pj = await rp.json();
          const pList = pj?.data?.pages || pj?.pages || [];
          if (Array.isArray(pList) && pList.length > 0) {
            pages.length = 0;
            for (const p of pList) {
              const pid = p.page_id || p.id;
              const qsData = new URLSearchParams({ file_id: params.globalPadId, page_id: pid, version: '0' });
              if (params.xsrf) qsData.set('xsrf', params.xsrf);
              const rd = await fetch(`/api/board/read/data?${qsData.toString()}`, { credentials: 'include' });
              if (!rd.ok) continue;
              const dj = await rd.json();
              const rawNodes = dj?.data?.nodes || dj?.nodes || Object.values(dj?.data?.elements || {});
              const built = buildBoardTrees(Array.isArray(rawNodes) ? rawNodes : Object.values(rawNodes || {}));
              pages.push({
                id: pid,
                name: p.name || p.title || pid,
                ...built,
                svg: pages.length === 0 ? capturePageSvg() : '',
              });
            }
          }
        }
      }
    } catch (e) {
      warn('board API 拉取失败', e);
    }
  }

  // 3. 兜底：从思维导图/流程图 DOM / SVG <text> 节点提取
  if (pages.length === 0 || pages.every((p) => p.nodes.length === 0)) {
    const svg = capturePageSvg();
    const textEls = [...document.querySelectorAll('svg text, [class*="mind-node"], [class*="node-text"], [class*="flow-node"]')];
    const domNodes = [];
    const seen = new Set();
    textEls.forEach((el, idx) => {
      const t = (el.textContent || '').trim();
      if (t && !seen.has(t) && !el.closest('#tde-root-host')) {
        seen.add(t);
        domNodes.push({ id: `dom_${idx}`, type: 'text', text: t, x: 0, y: idx * 20, w: 0, h: 0 });
      }
    });
    const built = buildBoardTrees(domNodes);
    pages.length = 0;
    pages.push({ id: 'page1', name: params.title, ...built, svg });
  }

  return {
    kind: 'mindboard',
    title: params.title,
    creator: params.creator,
    sourceType: docType,
    pages,
  };
}
