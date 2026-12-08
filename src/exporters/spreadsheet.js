/**
 * 电子表格 / 智能表格 IR 导出引擎 (XLSX / CSV / Markdown / JSON)
 */

import { sanitizeFileName } from '../core/env.js';
import { buildXlsx } from '../core/xlsx.js';
import { buildZip } from '../core/zip.js';

function cellToText(cell) {
  if (cell === null || cell === undefined) return '';
  if (typeof cell !== 'object') return String(cell);
  if (cell.text !== undefined && cell.text !== null) return String(cell.text);
  if (cell.value !== undefined && cell.value !== null) return String(cell.value);
  return '';
}

function escapeCsvField(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 单张工作表 -> UTF-8 CSV (带 BOM 确保 Windows Excel 直接打开中文不乱码) */
export function renderSheetToCsv(sheet) {
  const lines = (sheet.rows || []).map((row) =>
    (row || []).map((cell) => escapeCsvField(cellToText(cell))).join(',')
  );
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

/** 表格 IR -> CSV（单表直接 .csv，多表自动打 .zip） */
export function exportSpreadsheetToCsv(ir) {
  const safeName = sanitizeFileName(ir.title);
  const sheets = ir.sheets || [];
  if (sheets.length <= 1) {
    const csv = renderSheetToCsv(sheets[0] || { rows: [] });
    return {
      isZip: false,
      text: csv,
      filename: `${safeName}.csv`,
      mime: 'text/csv;charset=utf-8',
    };
  }

  const entries = sheets.map((s, idx) => ({
    name: `${sanitizeFileName(s.name, `Sheet${idx + 1}`)}.csv`,
    data: renderSheetToCsv(s),
  }));
  return {
    isZip: true,
    bytes: buildZip(entries),
    filename: `${safeName}_csv.zip`,
    mime: 'application/zip',
  };
}

/** 表格 IR -> 标准多工作表 .xlsx */
export function exportSpreadsheetToXlsx(ir, config = {}) {
  const safeName = sanitizeFileName(ir.title);
  const bytes = buildXlsx(ir.sheets || [], {
    preserveFormulas: Boolean(config.preserveFormulas),
  });
  return {
    bytes,
    filename: `${safeName}.xlsx`,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

/** 表格 IR -> Markdown 表格 */
export function renderSpreadsheetToMarkdown(ir, config = {}) {
  const parts = [];
  if (config.includeFrontMeta !== false) {
    parts.push(
      `# ${ir.title || '未命名表格'}`,
      '',
      `> 导出自腾讯文档 | 作者: ${ir.creator || '未知'} | 工作表数: ${(ir.sheets || []).length} | 导出时间: ${new Date().toLocaleString('zh-CN')}`,
      '',
      '---',
      ''
    );
  }

  for (const sheet of ir.sheets || []) {
    parts.push(`## ${sheet.name || '工作表'}`, '');
    const rawRows = sheet.rows || [];
    // Markdown 表格跳过前导全空行，避免出现空表头 | | | |
    const firstNonEmptyIdx = rawRows.findIndex((r) => Array.isArray(r) && r.some((c) => cellToText(c).trim() !== ''));
    const rows = firstNonEmptyIdx >= 0 ? rawRows.slice(firstNonEmptyIdx) : [];
    if (rows.length === 0) {
      parts.push('_（此工作表为空）_', '');
      continue;
    }

    const maxCols = Math.max(...rows.map((r) => (r ? r.length : 0)));
    if (maxCols === 0) {
      parts.push('_（此工作表为空）_', '');
      continue;
    }

    const formatRow = (r) => {
      const cells = [];
      for (let c = 0; c < maxCols; c++) {
        const cell = r?.[c];
        let txt = cellToText(cell).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
        if (cell?.hyperlink && txt && !txt.includes('](')) {
          txt = `[${txt}](${cell.hyperlink})`;
        }
        cells.push(txt);
      }
      return `| ${cells.join(' | ')} |`;
    };

    parts.push(formatRow(rows[0]));
    parts.push(`| ${new Array(maxCols).fill('---').join(' | ')} |`);
    for (let i = 1; i < rows.length; i++) {
      parts.push(formatRow(rows[i]));
    }
    parts.push('');
  }

  return parts.join('\n').trim() + '\n';
}

/** 表格 IR -> JSON */
export function renderSpreadsheetToJson(ir) {
  const isSmart = ir.sourceType === 'smartsheet';
  const payload = {
    title: ir.title,
    creator: ir.creator,
    sourceType: ir.sourceType,
    exportedAt: new Date().toISOString(),
    sheets: (ir.sheets || []).map((s) => {
      const rows = s.rows || [];
      if (isSmart && rows.length > 0) {
        const headers = rows[0].map((c, idx) => cellToText(c) || `col_${idx + 1}`);
        const records = rows.slice(1).map((r) => {
          const obj = {};
          headers.forEach((h, idx) => {
            const cell = r?.[idx];
            obj[h] = cell && typeof cell === 'object' ? (cell.value ?? cell.text ?? null) : (cell ?? null);
          });
          return obj;
        });
        return { id: s.id, name: s.name, columns: headers, records };
      }
      return {
        id: s.id,
        name: s.name,
        merges: s.merges || [],
        rows: rows.map((r) => (r || []).map((c) => (c && typeof c === 'object' ? (c.value ?? c.text ?? '') : (c ?? '')))),
      };
    }),
  };
  return JSON.stringify(payload, null, 2) + '\n';
}
