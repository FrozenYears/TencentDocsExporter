/**
 * 云端 PDF 文档 (/pdf/) 适配器
 * 通过页面 PDFViewerApplication.pdfDocument 直接提取原始无损 PDF 二进制（绕过禁止下载限制），
 * 同时支持逐页提取文本导出为 Markdown / TXT
 */

import { extractDocParams, getPageWindow, log, warn } from '../core/env.js';

export async function extractPdf({ format = 'pdf', onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  const viewerApp = win.PDFViewerApplication;
  const pdfDoc = viewerApp?.pdfDocument;

  if (!pdfDoc) {
    throw new Error('PDF 文档尚未加载完成，请等待页面渲染出 PDF 内容后再试');
  }

  let pdfBytes = null;
  const pages = [];

  // 导出原文件 PDF 时提取完整字节流
  if (format === 'pdf') {
    onProgress?.('正在提取原始 PDF 文件数据...');
    try {
      if (typeof pdfDoc.getData === 'function') {
        const raw = await pdfDoc.getData();
        pdfBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        log(`成功提取原始 PDF (${(pdfBytes.length / 1024).toFixed(1)} KB)`);
      } else if (typeof pdfDoc.saveDocument === 'function') {
        const raw = await pdfDoc.saveDocument();
        pdfBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      }
    } catch (e) {
      warn('pdfDocument.getData 失败', e);
      throw new Error(`无法读取 PDF 二进制流: ${e.message}`);
    }
  } else {
    // 提取每页文本用于 Markdown / TXT 导出
    const total = pdfDoc.numPages || 0;
    log(`开始提取 PDF 文本，共 ${total} 页`);
    for (let i = 1; i <= total; i++) {
      onProgress?.(`正在提取 PDF 文本 (${i}/${total})...`);
      try {
        const page = await pdfDoc.getPage(i);
        const tc = await page.getTextContent();
        let lastY = null;
        let pageText = '';
        for (const item of tc.items || []) {
          const str = item.str || '';
          const y = item.transform ? Math.round(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            pageText += '\n';
          }
          pageText += str;
          if (item.hasEOL) pageText += '\n';
          lastY = y;
        }
        pages.push({ pageNumber: i, text: pageText.trim() });
      } catch (e) {
        warn(`第 ${i} 页文本提取失败`, e);
        pages.push({ pageNumber: i, text: '' });
      }
    }
  }

  return {
    kind: 'pdf',
    title: params.title,
    creator: params.creator,
    sourceType: 'pdf',
    pdfBytes,
    pages,
  };
}
