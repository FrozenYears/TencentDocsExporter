/**
 * 富文本文档 IR 导出引擎 (Markdown / HTML / TXT / 含本地图片 ZIP / JSON)
 */

import { escapeHtml, sanitizeFileName } from '../core/env.js';
import { fetchBinaryAsset, guessImageExt } from '../core/download.js';
import { buildZip } from '../core/zip.js';
import { buildDocx } from '../core/docx.js';

function escapeMdCell(text) {
  return String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function renderSpansToMarkdown(spans) {
  let out = '';
  for (const sp of spans || []) {
    const raw = String(sp?.text ?? '');
    if (!raw) continue;
    if (!raw.trim()) {
      out += raw;
      continue;
    }
    let seg = raw;
    if (sp.code) seg = `\`${seg.replace(/`/g, '\\`')}\``;
    if (sp.bold) seg = `**${seg}**`;
    if (sp.italic) seg = `*${seg}*`;
    if (sp.strike) seg = `~~${seg}~~`;
    if (sp.link) seg = `[${seg}](${sp.link})`;
    out += seg;
  }
  return out.trim();
}

function renderSpansToPlainText(spans) {
  return (spans || []).map((s) => s?.text ?? '').join('').trim();
}

function renderSpansToHtml(spans) {
  let out = '';
  for (const sp of spans || []) {
    const raw = String(sp?.text ?? '');
    if (!raw) continue;
    let seg = escapeHtml(raw);
    if (sp.code) seg = `<code>${seg}</code>`;
    if (sp.bold) seg = `<strong>${seg}</strong>`;
    if (sp.italic) seg = `<em>${seg}</em>`;
    if (sp.strike) seg = `<del>${seg}</del>`;
    if (sp.link) seg = `<a href="${escapeHtml(sp.link)}" target="_blank" rel="noopener">${seg}</a>`;
    out += seg;
  }
  return out;
}

/** 文档 IR -> Markdown */
export function renderDocumentToMarkdown(ir, config = {}, imageUrlOverride = null) {
  // 原生 Markdown 文档直接输出源码（若做了本地图片替换则替换链接）
  if (typeof ir.rawMarkdown === 'string') {
    let md = ir.rawMarkdown;
    if (imageUrlOverride && imageUrlOverride.size > 0) {
      for (const [remote, local] of imageUrlOverride.entries()) {
        md = md.split(remote).join(local);
      }
    }
    return md.endsWith('\n') ? md : `${md}\n`;
  }

  const parts = [];
  if (config.includeFrontMeta !== false) {
    const imgCount = ir.images?.length || 0;
    const headerLines = [
      `# ${ir.title || '未命名文档'}`,
      '',
      `> 导出自腾讯文档 | 作者: ${ir.creator || '未知'} | 导出时间: ${new Date().toLocaleString('zh-CN')}`,
    ];
    if (imgCount > 0) headerLines.push(`> 包含 ${imgCount} 张图片`);
    headerLines.push('', '---', '');
    parts.push(headerLines.join('\n'));
  }

  let orderedCounter = 0;

  for (const blk of ir.blocks || []) {
    if (blk.type !== 'list_item' || !blk.ordered) orderedCounter = 0;

    switch (blk.type) {
      case 'heading': {
        const lvl = Math.min(6, Math.max(1, blk.level || 2));
        parts.push(`\n${'#'.repeat(lvl)} ${renderSpansToMarkdown(blk.spans)}\n`);
        break;
      }
      case 'paragraph': {
        const line = renderSpansToMarkdown(blk.spans);
        if (line) parts.push(`${line}\n`);
        break;
      }
      case 'list_item': {
        const indent = '  '.repeat(Math.max(0, blk.indent || 0));
        const text = renderSpansToMarkdown(blk.spans);
        if (typeof blk.checked === 'boolean') {
          parts.push(`${indent}- [${blk.checked ? 'x' : ' '}] ${text}`);
        } else if (blk.ordered) {
          orderedCounter = blk.index || orderedCounter + 1;
          parts.push(`${indent}${orderedCounter}. ${text}`);
        } else {
          parts.push(`${indent}- ${text}`);
        }
        break;
      }
      case 'blockquote': {
        const text = renderSpansToMarkdown(blk.spans);
        parts.push(`> ${text.replace(/\n/g, '\n> ')}\n`);
        break;
      }
      case 'callout': {
        const lines = String(blk.text || '').split('\n').map((l) => `> ${l}`).join('\n');
        parts.push(`> [!NOTE]\n${lines}\n`);
        break;
      }
      case 'code': {
        const lang = blk.lang || '';
        const fence = String(blk.code || '').includes('```') ? '````' : '```';
        parts.push(`${fence}${lang}\n${blk.code || ''}\n${fence}\n`);
        break;
      }
      case 'table': {
        const rows = blk.rows || [];
        if (rows.length === 0) break;
        const maxCols = Math.max(...rows.map((r) => r.length));
        const padRow = (r) => {
          const out = [...r];
          while (out.length < maxCols) out.push('');
          return out.map(escapeMdCell);
        };
        const header = padRow(rows[0]);
        const sep = header.map(() => '---');
        const lines = [`| ${header.join(' | ')} |`, `| ${sep.join(' | ')} |`];
        for (let i = 1; i < rows.length; i++) {
          lines.push(`| ${padRow(rows[i]).join(' | ')} |`);
        }
        parts.push(`\n${lines.join('\n')}\n`);
        break;
      }
      case 'image': {
        const src = imageUrlOverride?.get(blk.url) || blk.url;
        const alt = String(blk.alt || 'image').replace(/[\[\]]/g, '');
        if (config.useImageTag) {
          parts.push(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />\n`);
        } else {
          parts.push(`![${alt}](${src})\n`);
        }
        break;
      }
      case 'divider': {
        parts.push('\n---\n');
        break;
      }
      default:
        break;
    }
  }

  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** 文档 IR -> 纯文本 */
export function renderDocumentToText(ir) {
  if (typeof ir.rawMarkdown === 'string') return ir.rawMarkdown;
  const lines = [ir.title || '未命名文档', ''];
  for (const blk of ir.blocks || []) {
    if (blk.type === 'code') {
      lines.push(blk.code || '', '');
    } else if (blk.type === 'table') {
      for (const r of blk.rows || []) lines.push(r.join('\t'));
      lines.push('');
    } else if (blk.type === 'image') {
      lines.push(`[图片: ${blk.alt || blk.url}]`);
    } else if (blk.type === 'divider') {
      lines.push('----------------------------------------');
    } else if (blk.type === 'callout') {
      lines.push(blk.text || '');
    } else if (blk.spans) {
      const t = renderSpansToPlainText(blk.spans);
      if (t) lines.push(t);
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** 文档 IR -> 独立美化 HTML（可直接浏览器打开或 Ctrl+P 打印 PDF） */
export function renderDocumentToHtml(ir, config = {}) {
  const bodyParts = [];
  for (const blk of ir.blocks || []) {
    switch (blk.type) {
      case 'heading': {
        const lvl = Math.min(6, Math.max(1, blk.level || 2));
        bodyParts.push(`<h${lvl}>${renderSpansToHtml(blk.spans)}</h${lvl}>`);
        break;
      }
      case 'paragraph':
        bodyParts.push(`<p>${renderSpansToHtml(blk.spans)}</p>`);
        break;
      case 'list_item': {
        const prefix = typeof blk.checked === 'boolean' ? (blk.checked ? '☑ ' : '☐ ') : '• ';
        const pad = (blk.indent || 0) * 20;
        bodyParts.push(`<p style="margin-left:${pad}px">${prefix}${renderSpansToHtml(blk.spans)}</p>`);
        break;
      }
      case 'blockquote':
        bodyParts.push(`<blockquote>${renderSpansToHtml(blk.spans)}</blockquote>`);
        break;
      case 'callout':
        bodyParts.push(`<div class="callout">${escapeHtml(blk.text || '').replace(/\n/g, '<br>')}</div>`);
        break;
      case 'code':
        bodyParts.push(`<pre><code>${escapeHtml(blk.code || '')}</code></pre>`);
        break;
      case 'table': {
        const rows = blk.rows || [];
        if (rows.length === 0) break;
        const ths = rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join('');
        const trs = rows
          .slice(1)
          .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
          .join('');
        bodyParts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
        break;
      }
      case 'image':
        bodyParts.push(`<figure><img src="${escapeHtml(blk.url)}" alt="${escapeHtml(blk.alt || 'image')}" loading="lazy"/></figure>`);
        break;
      case 'divider':
        bodyParts.push('<hr/>');
        break;
      default:
        break;
    }
  }

  const metaHtml =
    config.includeFrontMeta !== false
      ? `<div class="meta">导出自腾讯文档 · 作者：${escapeHtml(ir.creator || '未知')} · 导出时间：${escapeHtml(new Date().toLocaleString('zh-CN'))}</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(ir.title || '未命名文档')}</title>
<style>
  :root { color-scheme: light dark; }
  body { max-width: 860px; margin: 32px auto; padding: 0 24px 64px; font: 15px/1.75 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1f2329; background: #fff; }
  @media (prefers-color-scheme: dark) {
    body { color: #e6edf3; background: #0d1117; }
    blockquote, .callout, pre, th { background: #161b22 !important; border-color: #30363d !important; }
    td, th { border-color: #30363d !important; }
  }
  h1, h2, h3, h4 { line-height: 1.35; margin-top: 1.5em; }
  .meta { font-size: 13px; color: #646a73; padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid #e5e6eb; }
  blockquote, .callout { margin: 16px 0; padding: 12px 16px; border-left: 4px solid #07c160; background: #f6f8fa; border-radius: 4px; }
  pre { background: #f6f8fa; padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-size: 13.5px; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; background: rgba(127,127,127,0.12); padding: 1px 5px; border-radius: 4px; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 14px; }
  th, td { border: 1px solid #d0d7de; padding: 8px 12px; text-align: left; }
  th { background: #f6f8fa; font-weight: 600; }
  img { max-width: 100%; height: auto; border-radius: 6px; display: block; margin: 12px 0; }
  figure { margin: 16px 0; }
  hr { border: none; border-top: 1px solid #d0d7de; margin: 24px 0; }
  @media print { body { margin: 0; max-width: none; } }
</style>
</head>
<body>
<h1>${escapeHtml(ir.title || '未命名文档')}</h1>
${metaHtml}
${bodyParts.join('\n')}
</body>
</html>`;
}

/** 文档 IR -> 含本地图片离线 ZIP 包 */
export async function buildDocumentZipBundle(ir, config = {}, onProgress) {
  const safeName = sanitizeFileName(ir.title);
  const uniqueUrls = [...new Set((ir.images || []).map((i) => i.url).filter(Boolean))];
  const overrideMap = new Map();
  const zipEntries = [];

  if (uniqueUrls.length > 0 && config.zipIncludeAssets !== false) {
    let okCount = 0;
    for (let i = 0; i < uniqueUrls.length; i++) {
      const url = uniqueUrls[i];
      onProgress?.(`正在打包图片 (${i + 1}/${uniqueUrls.length})...`);
      const asset = await fetchBinaryAsset(url);
      if (asset && asset.bytes.length > 0) {
        const ext = guessImageExt(url, asset.contentType);
        const relPath = `assets/img_${String(i + 1).padStart(3, '0')}.${ext}`;
        zipEntries.push({ name: relPath, data: asset.bytes });
        overrideMap.set(url, relPath);
        okCount++;
      }
    }
    onProgress?.(`图片打包完成 (${okCount}/${uniqueUrls.length})，正在生成 ZIP...`);
  }

  const mdContent = renderDocumentToMarkdown(ir, config, overrideMap);
  zipEntries.unshift({ name: `${safeName}.md`, data: mdContent });

  return {
    bytes: buildZip(zipEntries),
    filename: `${safeName}.zip`,
    localizedImages: overrideMap.size,
    totalImages: uniqueUrls.length,
  };
}

/** 文档 IR -> 原生 Word (.docx)，自动下载并内嵌文档中的图片 */
export async function buildDocumentDocxBundle(ir, config = {}, onProgress) {
  const safeName = sanitizeFileName(ir.title);
  const uniqueUrls = [...new Set((ir.images || []).map((i) => i.url).filter(Boolean))];
  const embeddedImages = new Map();

  if (uniqueUrls.length > 0) {
    for (let i = 0; i < uniqueUrls.length; i++) {
      const url = uniqueUrls[i];
      onProgress?.(`正在嵌入 Word 图片 (${i + 1}/${uniqueUrls.length})...`);
      const asset = await fetchBinaryAsset(url);
      if (asset && asset.bytes.length > 0) {
        const ext = guessImageExt(url, asset.contentType);
        const imgMeta = (ir.images || []).find((x) => x.url === url);
        embeddedImages.set(url, {
          bytes: asset.bytes,
          ext,
          width: imgMeta?.width,
          height: imgMeta?.height,
        });
      }
    }
  }

  onProgress?.('正在生成 Word (.docx) 文档...');
  const bytes = buildDocx(ir, {
    includeFrontMeta: config.includeFrontMeta !== false,
    embeddedImages,
  });

  return {
    bytes,
    filename: `${safeName}.docx`,
    embeddedCount: embeddedImages.size,
    totalImages: uniqueUrls.length,
  };
}
