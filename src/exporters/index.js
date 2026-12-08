/**
 * 统一导出调度中心
 * 串联：提取 IR -> 渲染目标格式 -> 下载文件 -> 可选剪贴板复制 -> 返回摘要
 */

import { sanitizeFileName } from '../core/env.js';
import { copyToClipboard, downloadBlob, downloadText } from '../core/download.js';
import { extractByDocType } from '../adapters/index.js';
import {
  buildDocumentDocxBundle,
  buildDocumentZipBundle,
  renderDocumentToHtml,
  renderDocumentToMarkdown,
  renderDocumentToText,
} from './document.js';
import {
  exportSpreadsheetToCsv,
  exportSpreadsheetToXlsx,
  renderSpreadsheetToJson,
  renderSpreadsheetToMarkdown,
} from './spreadsheet.js';
import {
  renderSlideToHtml,
  renderSlideToMarkdown,
  renderSlideToText,
} from './slide.js';
import { buildPptx } from '../core/pptx.js';
import {
  renderMindBoardToMarkdown,
  renderMindBoardToOpml,
} from './mindboard.js';

export async function runExport({ docType, format, config, onProgress }) {
  const ir = await extractByDocType(docType, { format, config, onProgress });
  const safeName = sanitizeFileName(ir.title);
  let copied = false;
  let summary = '';
  let filename = '';

  const maybeCopy = async (text) => {
    if (config?.autoCopyText && text) {
      copied = await copyToClipboard(text);
    }
  };

  if (ir.kind === 'spreadsheet') {
    if (format === 'xlsx') {
      const res = exportSpreadsheetToXlsx(ir, config);
      filename = res.filename;
      downloadBlob(new Blob([res.bytes], { type: res.mime }), res.filename);
      summary = `已导出 ${ir.sheets.length} 张工作表为 Excel`;
    } else if (format === 'csv') {
      const res = exportSpreadsheetToCsv(ir);
      filename = res.filename;
      if (res.isZip) {
        downloadBlob(new Blob([res.bytes], { type: res.mime }), res.filename);
        summary = `已将 ${ir.sheets.length} 张工作表打包为 CSV ZIP`;
      } else {
        downloadText(res.text, res.filename, res.mime);
        await maybeCopy(res.text);
        summary = `已导出 CSV (${res.rowCount ?? 0} 行)`;
      }
    } else if (format === 'md') {
      const md = renderSpreadsheetToMarkdown(ir, config);
      filename = `${safeName}.md`;
      downloadText(md, filename, 'text/markdown;charset=utf-8');
      await maybeCopy(md);
      summary = `已导出 ${ir.sheets.length} 张工作表为 Markdown`;
    } else if (format === 'json') {
      const json = renderSpreadsheetToJson(ir);
      filename = `${safeName}.json`;
      downloadText(json, filename, 'application/json;charset=utf-8');
      await maybeCopy(json);
      summary = `已导出 ${ir.sheets.length} 张工作表为 JSON`;
    } else {
      throw new Error(`表格不支持导出为 "${format}"，可选格式：xlsx / csv / md / json`);
    }
  } else if (ir.kind === 'pdf') {
    if (format === 'pdf') {
      if (!ir.pdfBytes) throw new Error('未能提取到原始 PDF 字节流');
      filename = `${safeName}.pdf`;
      downloadBlob(new Blob([ir.pdfBytes], { type: 'application/pdf' }), filename);
      summary = `已提取原始 PDF (${(ir.pdfBytes.length / 1024).toFixed(1)} KB)`;
    } else if (format === 'md' || format === 'txt') {
      const hasAnyText = ir.pages.some((p) => p.text && p.text.trim().length > 0);
      const text =
        format === 'md'
          ? `# ${ir.title}\n\n` + ir.pages.map((p) => `## 第 ${p.pageNumber} 页\n\n${p.text || '_（该页无可选文字，可能为扫描图片）_'}`).join('\n\n') + '\n'
          : ir.pages.map((p) => `--- 第 ${p.pageNumber} 页 ---\n${p.text || '（无可选文字）'}`).join('\n\n') + '\n';
      filename = `${safeName}.${format === 'md' ? 'md' : 'txt'}`;
      downloadText(text, filename, format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8');
      await maybeCopy(text);
      summary = hasAnyText
        ? `已提取 ${ir.pages.length} 页 PDF 文本`
        : `PDF 未检测到内嵌文字（可能为扫描件），建议直接导出原始 PDF`;
    } else {
      throw new Error(`PDF 不支持导出为 "${format}"，可选格式：pdf / md / txt`);
    }
  } else if (ir.kind === 'slide') {
    if (format === 'pptx') {
      const bytes = buildPptx(ir);
      filename = `${safeName}.pptx`;
      downloadBlob(
        new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        }),
        filename
      );
      summary = `已导出 ${ir.slides.length} 页 PowerPoint (.pptx)`;
    } else if (format === 'html') {
      const html = renderSlideToHtml(ir);
      filename = `${safeName}.html`;
      downloadText(html, filename, 'text/html;charset=utf-8');
      summary = `已导出 ${ir.slides.length} 页幻灯片讲义 HTML`;
    } else if (format === 'txt') {
      const txt = renderSlideToText(ir);
      filename = `${safeName}.txt`;
      downloadText(txt, filename, 'text/plain;charset=utf-8');
      await maybeCopy(txt);
      summary = `已导出 ${ir.slides.length} 页纯文本提纲`;
    } else if (format === 'json') {
      const json = JSON.stringify(ir, null, 2) + '\n';
      filename = `${safeName}.json`;
      downloadText(json, filename, 'application/json;charset=utf-8');
      await maybeCopy(json);
      summary = `已导出 ${ir.slides.length} 页幻灯片 JSON`;
    } else {
      const md = renderSlideToMarkdown(ir, config);
      filename = `${safeName}.md`;
      downloadText(md, filename, 'text/markdown;charset=utf-8');
      await maybeCopy(md);
      summary = `已导出 ${ir.slides.length} 页幻灯片为 Markdown`;
    }
  } else if (ir.kind === 'mindboard') {
    if (format === 'opml') {
      const opml = renderMindBoardToOpml(ir);
      filename = `${safeName}.opml`;
      downloadText(opml, filename, 'application/xml;charset=utf-8');
      await maybeCopy(opml);
      summary = `已导出 OPML 思维导图`;
    } else if (format === 'svg') {
      const svg = ir.pages?.find((p) => p.svg)?.svg;
      if (!svg) throw new Error('当前画布使用 Canvas/WebGL 渲染，暂不支持直接导出 SVG，请改用 Markdown / OPML / JSON');
      filename = `${safeName}.svg`;
      downloadText(svg, filename, 'image/svg+xml;charset=utf-8');
      summary = '已导出 SVG 矢量图';
    } else if (format === 'json') {
      const json = JSON.stringify(ir, null, 2) + '\n';
      filename = `${safeName}.json`;
      downloadText(json, filename, 'application/json;charset=utf-8');
      await maybeCopy(json);
      summary = '已导出节点与连线 JSON';
    } else {
      const md = renderMindBoardToMarkdown(ir, config);
      filename = `${safeName}.md`;
      downloadText(md, filename, 'text/markdown;charset=utf-8');
      await maybeCopy(md);
      summary = '已导出大纲 Markdown';
    }
  } else {
    // kind === 'document' (doc / smartcanvas / markdown / form / resume)
    if (format === 'docx') {
      const bundle = await buildDocumentDocxBundle(ir, config, onProgress);
      filename = bundle.filename;
      downloadBlob(
        new Blob([bundle.bytes], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        bundle.filename
      );
      summary = `已导出 Word 文档${bundle.totalImages ? `（嵌入图片 ${bundle.embeddedCount}/${bundle.totalImages} 张）` : ''}`;
    } else if (format === 'zip') {
      const bundle = await buildDocumentZipBundle(ir, config, onProgress);
      filename = bundle.filename;
      downloadBlob(new Blob([bundle.bytes], { type: 'application/zip' }), bundle.filename);
      summary = `已打包离线 ZIP（本地化图片 ${bundle.localizedImages}/${bundle.totalImages} 张）`;
    } else if (format === 'html') {
      const html = renderDocumentToHtml(ir, config);
      filename = `${safeName}.html`;
      downloadText(html, filename, 'text/html;charset=utf-8');
      summary = '已导出排版 HTML';
    } else if (format === 'txt') {
      const txt = renderDocumentToText(ir);
      filename = `${safeName}.txt`;
      downloadText(txt, filename, 'text/plain;charset=utf-8');
      await maybeCopy(txt);
      summary = `已导出纯文本 (${txt.length} 字)`;
    } else if (format === 'json') {
      const json = JSON.stringify(ir.rawData || ir, null, 2) + '\n';
      filename = `${safeName}.json`;
      downloadText(json, filename, 'application/json;charset=utf-8');
      await maybeCopy(json);
      summary = '已导出 JSON 数据';
    } else {
      const md = renderDocumentToMarkdown(ir, config);
      filename = `${safeName}.md`;
      downloadText(md, filename, 'text/markdown;charset=utf-8');
      await maybeCopy(md);
      summary = `已导出 Markdown (${md.length} 字符${ir.images?.length ? `，含 ${ir.images.length} 张图` : ''})`;
    }
  }

  return { filename, summary, copied, ir };
}
