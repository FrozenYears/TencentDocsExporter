/**
 * 幻灯片 IR 导出引擎 (Markdown / HTML 演示讲义 / TXT / JSON)
 */

import { escapeHtml } from '../core/env.js';

export function renderSlideToMarkdown(ir, config = {}) {
  const parts = [];
  if (config.includeFrontMeta !== false) {
    parts.push(
      `# ${ir.title || '未命名幻灯片'}`,
      '',
      `> 导出自腾讯文档幻灯片 | 作者: ${ir.creator || '未知'} | 共 ${(ir.slides || []).length} 页 | 导出时间: ${new Date().toLocaleString('zh-CN')}`,
      '',
      '---',
      ''
    );
  }

  for (const s of ir.slides || []) {
    const defaultHeading = `第 ${s.index} 页`;
    const headingText = s.title && s.title !== defaultHeading ? `${defaultHeading}：${s.title}` : defaultHeading;
    parts.push(`## ${headingText}`, '');
    for (const line of s.texts || []) {
      parts.push(`- ${line}`);
    }
    if (s.texts?.length) parts.push('');

    for (const tbl of s.tables || []) {
      if (tbl.length === 0) continue;
      const maxCols = Math.max(...tbl.map((r) => r.length));
      const pad = (r) => [...r, ...new Array(Math.max(0, maxCols - r.length)).fill('')].map((c) => String(c).replace(/\|/g, '\\|'));
      parts.push(`| ${pad(tbl[0]).join(' | ')} |`);
      parts.push(`| ${new Array(maxCols).fill('---').join(' | ')} |`);
      for (let i = 1; i < tbl.length; i++) parts.push(`| ${pad(tbl[i]).join(' | ')} |`);
      parts.push('');
    }

    for (const img of s.images || []) {
      parts.push(`![${img.alt || 'slide-image'}](${img.url})`, '');
    }

    if (s.notes) {
      parts.push(`> 演讲者备注：${s.notes}`, '');
    }
    parts.push('---', '');
  }

  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function renderSlideToText(ir) {
  const lines = [ir.title || '未命名幻灯片', ''];
  for (const s of ir.slides || []) {
    lines.push(`=== 第 ${s.index} 页：${s.title || ''} ===`);
    for (const t of s.texts || []) lines.push(t);
    if (s.notes) lines.push(`[备注] ${s.notes}`);
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

export function renderSlideToHtml(ir) {
  const cards = (ir.slides || [])
    .map((s) => {
      const items = (s.texts || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');
      const imgs = (s.images || []).map((i) => `<img src="${escapeHtml(i.url)}" alt="${escapeHtml(i.alt || '')}"/>`).join('');
      const notes = s.notes ? `<div class="notes">备注：${escapeHtml(s.notes)}</div>` : '';
      return `<section class="slide">
        <div class="slide-num">Slide ${s.index}</div>
        <h2>${escapeHtml(s.title || `第 ${s.index} 页`)}</h2>
        ${items ? `<ul>${items}</ul>` : ''}
        ${imgs}
        ${notes}
      </section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(ir.title || '幻灯片讲义')}</title>
<style>
  body { max-width: 960px; margin: 24px auto; padding: 0 20px 60px; font: 15px/1.7 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; background: #f5f7fa; color: #1f2329; }
  h1 { text-align: center; margin-bottom: 24px; }
  .slide { background: #fff; border-radius: 12px; padding: 28px 32px; margin-bottom: 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.06); page-break-after: always; }
  .slide-num { font-size: 12px; font-weight: 600; color: #07c160; text-transform: uppercase; letter-spacing: 0.05em; }
  .slide h2 { margin: 8px 0 14px; font-size: 22px; }
  .slide img { max-width: 100%; border-radius: 8px; margin-top: 12px; }
  .notes { margin-top: 16px; padding: 10px 14px; background: #f6f8fa; border-left: 3px solid #07c160; font-size: 13px; color: #555; }
  @media print { body { background: #fff; } .slide { box-shadow: none; border: 1px solid #ddd; } }
</style>
</head>
<body>
<h1>${escapeHtml(ir.title || '未命名幻灯片')}</h1>
${cards}
</body>
</html>`;
}
