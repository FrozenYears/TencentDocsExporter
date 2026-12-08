/**
 * 白板 / 思维导图 / 流程图 IR 导出引擎 (Markdown 大纲 & Mermaid / OPML 2.0 / SVG / JSON)
 */

import { escapeXml } from '../core/env.js';

function renderTreeToMd(node, depth = 0, lines = []) {
  const indent = '  '.repeat(depth);
  lines.push(`${indent}- ${String(node.text || '').replace(/\r?\n/g, ' ')}`);
  for (const child of node.children || []) {
    renderTreeToMd(child, depth + 1, lines);
  }
  return lines;
}

function renderTreeToOpml(node, depth = 2) {
  const indent = '  '.repeat(depth);
  const textAttr = escapeXml(node.text || '');
  if (!node.children || node.children.length === 0) {
    return `${indent}<outline text="${textAttr}"/>`;
  }
  const inner = node.children.map((c) => renderTreeToOpml(c, depth + 1)).join('\n');
  return `${indent}<outline text="${textAttr}">\n${inner}\n${indent}</outline>`;
}

export function renderMindBoardToMarkdown(ir, config = {}) {
  const parts = [];
  if (config.includeFrontMeta !== false) {
    parts.push(
      `# ${ir.title || '未命名导图'}`,
      '',
      `> 导出自腾讯文档 | 作者: ${ir.creator || '未知'} | 导出时间: ${new Date().toLocaleString('zh-CN')}`,
      '',
      '---',
      ''
    );
  }

  for (const page of ir.pages || []) {
    if ((ir.pages || []).length > 1) {
      parts.push(`## ${page.name || '画布'}`, '');
    }

    // 流程图若包含连线，额外自动输出标准 Mermaid 流程图
    if (page.edges && page.edges.length > 0) {
      const nodeLabelMap = new Map((page.nodes || []).map((n) => [n.id, n.text || n.id]));
      const sanitizeId = (id) => 'N_' + String(id).replace(/[^a-zA-Z0-9_]/g, '_');
      const mermaidLines = ['```mermaid', 'flowchart TD'];
      for (const e of page.edges) {
        if (!e.from || !e.to) continue;
        const fromLabel = String(nodeLabelMap.get(e.from) || e.from).replace(/"/g, "'");
        const toLabel = String(nodeLabelMap.get(e.to) || e.to).replace(/"/g, "'");
        const arrow = e.label ? `-->|"${String(e.label).replace(/"/g, "'")}"|` : '-->';
        mermaidLines.push(`  ${sanitizeId(e.from)}["${fromLabel}"] ${arrow} ${sanitizeId(e.to)}["${toLabel}"]`);
      }
      mermaidLines.push('```', '');
      parts.push(...mermaidLines);
    }

    if (page.trees && page.trees.length > 0) {
      for (const root of page.trees) {
        parts.push(...renderTreeToMd(root, 0, []));
      }
      parts.push('');
    } else if (page.nodes && page.nodes.length > 0) {
      for (const n of page.nodes) {
        if (n.text) parts.push(`- ${n.text}`);
      }
      parts.push('');
    } else {
      parts.push('_（当前画布暂无可提取的文本节点）_', '');
    }

    for (const img of page.images || []) {
      parts.push(`![${img.alt || 'image'}](${img.url})`, '');
    }
  }

  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function renderMindBoardToOpml(ir) {
  const outlines = [];
  for (const page of ir.pages || []) {
    if (page.trees && page.trees.length > 0) {
      for (const root of page.trees) {
        outlines.push(renderTreeToOpml(root, 2));
      }
    } else {
      for (const n of page.nodes || []) {
        if (n.text) outlines.push(`    <outline text="${escapeXml(n.text)}"/>`);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${escapeXml(ir.title || '未命名导图')}</title>
    <dateCreated>${escapeXml(new Date().toUTCString())}</dateCreated>
  </head>
  <body>
${outlines.join('\n')}
  </body>
</opml>
`;
}
