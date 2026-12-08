/**
 * 在线表格 (Sheet) 适配器
 * 同时兼容：
 *  1) 腾讯文档主站新版引擎 (SpreadsheetApp.workbook.worksheetManager)
 *  2) 企业微信文档引擎 (SpreadsheetApp.spreadsheet.getSheets())
 *  3) 自动按需加载多工作表 (dataCenterService.loadSheetData / dataCenter.loadSheetData)
 *  4) /dop-api/opendoc 兜底（彻底修复 v1.3.0 Bug #345446）
 */

import { extractDocParams, getPageWindow, log, sleep, warn } from '../core/env.js';

/** 将任意单元格对象规范化为 { value, text, formula, hyperlink, bold } */
function normalizeCell(cell) {
  if (cell === null || cell === undefined) return null;
  if (typeof cell !== 'object') {
    return { value: cell, text: String(cell) };
  }

  // 兼容企业微信表格 (SpreadsheetApp.spreadsheet) & 腾讯文档新版 (SpreadsheetApp.workbook)
  let rawVal = null;
  let displayText = '';
  let formula = null;
  let hyperlink = null;
  let bold = false;

  // 1) 公式
  if (typeof cell.formula === 'string' && cell.formula) {
    formula = cell.formula;
  } else if (cell.f && typeof cell.f === 'string') {
    formula = cell.f;
  } else if (typeof cell.getFormula === 'function') {
    try { formula = cell.getFormula() || null; } catch (_) {}
  }

  // 2) 有效值 / 原始值
  if (cell.effectiveValue && typeof cell.effectiveValue === 'object') {
    const ev = cell.effectiveValue;
    if (ev.value !== undefined && ev.value !== null) rawVal = ev.value;
    else if (ev.numberValue !== undefined) rawVal = ev.numberValue;
    else if (ev.stringValue !== undefined) rawVal = ev.stringValue;
    else if (ev.boolValue !== undefined) rawVal = ev.boolValue;
  } else if (cell.v !== undefined && cell.v !== null) {
    rawVal = typeof cell.v === 'object' ? (cell.v.value ?? cell.v.text ?? null) : cell.v;
  } else if (cell.value !== undefined && cell.value !== null) {
    rawVal = typeof cell.value === 'object' ? (cell.value.value ?? cell.value.text ?? null) : cell.value;
  } else if (typeof cell.getValue === 'function') {
    try { rawVal = cell.getValue(); } catch (_) {}
  }

  // 3) 格式化显示文本
  if (cell.formattedValue && typeof cell.formattedValue === 'object') {
    displayText = cell.formattedValue.value ?? '';
  } else if (typeof cell.formattedValue === 'string') {
    displayText = cell.formattedValue;
  } else if (typeof cell.m === 'string') {
    displayText = cell.m;
  } else if (typeof cell.text === 'string') {
    displayText = cell.text;
  } else if (typeof cell.displayText === 'string') {
    displayText = cell.displayText;
  } else if (typeof cell.getFormattedValue === 'function') {
    try {
      const fv = cell.getFormattedValue();
      displayText = typeof fv === 'object' && fv ? (fv.value ?? '') : (fv ?? '');
    } catch (_) {}
  } else if (typeof cell.editValue === 'string') {
    displayText = cell.editValue;
  }

  if (displayText === '' && rawVal !== null && rawVal !== undefined) {
    displayText = String(rawVal);
  }
  if (rawVal === null || rawVal === undefined) {
    rawVal = displayText !== '' ? displayText : null;
  }

  // 数字规范化：当 rawVal 是数字字符串且与 displayText 一致（无前导零）时保留数字类型
  if (typeof rawVal === 'string' && rawVal !== '' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rawVal) && rawVal.length <= 15) {
    const num = Number(rawVal);
    if (Number.isFinite(num)) rawVal = num;
  }

  // 4) 超链接
  if (typeof cell.hyperlink === 'string' && cell.hyperlink) {
    hyperlink = cell.hyperlink;
  } else if (cell.hyperlink && typeof cell.hyperlink === 'object') {
    hyperlink = cell.hyperlink.url || cell.hyperlink.href || cell.hyperlink.link || null;
  } else if (cell.link) {
    hyperlink = typeof cell.link === 'string' ? cell.link : (cell.link.url || null);
  }

  // 5) 粗体
  bold = Boolean(
    cell.userEnteredFormat?.textFormat?.bold ||
    cell.effectiveFormat?.textFormat?.bold ||
    cell.style?.font?.bold ||
    cell.s?.b
  );

  if ((rawVal === null || rawVal === undefined || rawVal === '') && !displayText && !formula) {
    return null;
  }

  return {
    value: rawVal,
    text: String(displayText ?? ''),
    formula,
    hyperlink,
    bold,
  };
}

/** 裁剪末尾全空行与全空列，避免导出成千上万个空网格 */
export function trimGrid(rows) {
  let maxRow = -1;
  let maxCol = -1;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    for (let c = row.length - 1; c >= 0; c--) {
      if (row[c] !== null && row[c] !== undefined) {
        if (r > maxRow) maxRow = r;
        if (c > maxCol) maxCol = c;
        break;
      }
    }
  }
  if (maxRow < 0 || maxCol < 0) return [];
  const trimmed = [];
  for (let r = 0; r <= maxRow; r++) {
    const src = rows[r] || [];
    const out = new Array(maxCol + 1).fill(null);
    for (let c = 0; c <= maxCol; c++) {
      out[c] = src[c] ?? null;
    }
    trimmed.push(out);
  }
  return trimmed;
}

/** 提取企业微信引擎 (SpreadsheetApp.spreadsheet) 单张工作表 */
function readWeComSheet(sheet) {
  const id = sheet.getSheetId?.() || sheet.id || 'sheet';
  const name = sheet.getName?.() || sheet.getTitle?.() || sheet.name || '工作表';
  const data = sheet.getData?.() || sheet.data;
  const rows = [];

  if (data && Array.isArray(data.rowData)) {
    const startRow = data.startRow || 0;
    const startCol = data.startColumn || 0;
    for (let r = 0; r < data.rowData.length; r++) {
      const rd = data.rowData[r];
      if (!rd || !Array.isArray(rd.values)) continue;
      const targetRow = startRow + r;
      if (!rows[targetRow]) rows[targetRow] = [];
      for (let c = 0; c < rd.values.length; c++) {
        const norm = normalizeCell(rd.values[c]);
        if (norm) rows[targetRow][startCol + c] = norm;
      }
    }
  }

  const rawMerges = sheet.getMerges?.() || sheet.merges || [];
  const merges = rawMerges
    .map((m) => ({
      startRow: m.startRowIndex ?? m.startRow ?? 0,
      endRow: m.endRowIndex ?? m.endRow ?? 0,
      startCol: m.startColIndex ?? m.startColumnIndex ?? m.startCol ?? 0,
      endCol: m.endColIndex ?? m.endColumnIndex ?? m.endCol ?? 0,
    }))
    .filter((m) => m.endRow > m.startRow || m.endCol > m.startCol);

  const images = [];
  try {
    const rawImgs = sheet.getImages?.() || sheet.images || [];
    const list = Array.isArray(rawImgs) ? rawImgs : Object.values(rawImgs || {});
    for (const img of list) {
      const url = img?.url || img?.src || img?.imageUrl || '';
      if (url && String(url).startsWith('http')) {
        images.push({ url, alt: img?.name || img?.alt || 'sheet-image' });
      }
    }
  } catch (_) {}

  const trimmedRows = trimGrid(rows);
  return { id, name, rows: trimmedRows, merges, images, headerRowIndex: trimmedRows.length > 0 ? 0 : -1 };
}

/** 提取腾讯文档新版引擎 (SpreadsheetApp.workbook) 单张工作表 */
function readQQDocsWorkbookSheet(sheet) {
  const id = sheet.getSheetId?.() || sheet.id || 'sheet';
  const name = sheet.getSheetName?.() || sheet.getName?.() || sheet.name || '工作表';
  const rows = [];

  // 路径 A：通过 getRowCount / getColCount + getCellDataAtPosition 遍历
  const rowCount = Math.min(sheet.getRowCount?.() || 0, 50000);
  const colCount = Math.min(sheet.getColCount?.() || 0, 500);
  const hasPosGetter = typeof sheet.getCellDataAtPosition === 'function';

  // 先尝试直接扫描 cellDataGrid 内部稀疏存储，大表格时性能高几个数量级
  let extractedFromGrid = false;
  try {
    const grid = sheet.cellDataGrid;
    if (grid) {
      // 探测常见稀疏行映射结构（Map / Array / Object）
      const rowMap = grid.rowMap || grid._rowMap || grid.rows || grid.data || grid._data;
      if (rowMap instanceof Map) {
        for (const [rIdx, rObj] of rowMap.entries()) {
          const rNum = Number(rIdx);
          if (!Number.isInteger(rNum) || rNum < 0) continue;
          const cells = rObj?.cells || rObj?.cellMap || rObj?.values || rObj;
          if (cells instanceof Map) {
            for (const [cIdx, cell] of cells.entries()) {
              const norm = normalizeCell(cell);
              if (norm) {
                if (!rows[rNum]) rows[rNum] = [];
                rows[rNum][Number(cIdx)] = norm;
              }
            }
            extractedFromGrid = true;
          } else if (Array.isArray(cells)) {
            for (let c = 0; c < cells.length; c++) {
              const norm = normalizeCell(cells[c]);
              if (norm) {
                if (!rows[rNum]) rows[rNum] = [];
                rows[rNum][c] = norm;
              }
            }
            extractedFromGrid = true;
          }
        }
      }
    }
  } catch (_) {}

  // 路径 B：标准公开 API getCellDataAtPosition(r, c) + cellDataGrid.usedRange + isRowEmpty(r)
  if (!extractedFromGrid && (hasPosGetter || typeof sheet.cellDataGrid?.get === 'function') && rowCount > 0 && colCount > 0) {
    const used = sheet.cellDataGrid?.usedRange;
    const hwRow = used?.endRow ?? used?.endRowIndex ?? sheet.highWaterMark?.row ?? sheet.highWaterMark?.maxRow;
    const hwCol = used?.endCol ?? used?.endColIndex ?? sheet.highWaterMark?.col ?? sheet.highWaterMark?.maxCol;
    const startR = Math.max(0, used?.startRow ?? used?.startRowIndex ?? 0);
    const startC = Math.max(0, used?.startCol ?? used?.startColIndex ?? 0);
    const maxR = Math.min(rowCount, hwRow != null ? hwRow + 2 : Math.min(rowCount, 5000));
    const maxC = Math.min(colCount, hwCol != null ? hwCol + 2 : Math.min(colCount, 200));

    for (let r = startR; r < maxR; r++) {
      if (typeof sheet.isRowEmpty === 'function') {
        try {
          if (sheet.isRowEmpty(r)) continue;
        } catch (_) {}
      }
      for (let c = startC; c < maxC; c++) {
        let cell = null;
        try {
          cell = hasPosGetter ? sheet.getCellDataAtPosition(r, c) : sheet.cellDataGrid.get(r, c);
        } catch (_) {}
        if (!cell) continue;
        const norm = normalizeCell(cell);
        if (norm) {
          if (!rows[r]) rows[r] = [];
          rows[r][c] = norm;
        }
      }
    }
  }

  // 合并单元格（兼容 mergeList / each / getMerges / mergeMap）
  const merges = [];
  try {
    const mm = sheet.mergeManager;
    const rawList = [];
    if (Array.isArray(mm?.mergeList)) {
      rawList.push(...mm.mergeList);
    } else if (typeof mm?.each === 'function') {
      mm.each((m) => { if (m) rawList.push(m); });
    } else {
      const fallback =
        mm?.getMerges?.() ||
        mm?.getAllMerges?.() ||
        mm?.merges ||
        (mm?.mergeMap instanceof Map ? [...mm.mergeMap.values()] : []);
      if (Array.isArray(fallback)) rawList.push(...fallback);
    }
    for (const m of rawList) {
      const sr = m.startRow ?? m.startRowIndex ?? m.top ?? 0;
      const er = m.endRow ?? m.endRowIndex ?? m.bottom ?? 0;
      const sc = m.startCol ?? m.startColIndex ?? m.startColumnIndex ?? m.left ?? 0;
      const ec = m.endCol ?? m.endColIndex ?? m.endColumnIndex ?? m.right ?? 0;
      if (er > sr || ec > sc) {
        merges.push({ startRow: sr, endRow: er, startCol: sc, endCol: ec });
      }
    }
  } catch (_) {}

  const trimmedRows = trimGrid(rows);
  return { id, name, rows: trimmedRows, merges, images: [], headerRowIndex: trimmedRows.length > 0 ? 0 : -1 };
}

/** 确保尚未加载的工作表已加载到内存 */
async function ensureWeComSheetLoaded(app, sheet, onProgress) {
  if (sheet.isLoaded) return;
  const sid = sheet.getSheetId?.();
  if (!sid) return;
  onProgress?.(`正在加载工作表「${sheet.getName?.() || sid}」...`);
  try {
    if (typeof app.dataCenter?.loadSheetData === 'function') {
      await app.dataCenter.loadSheetData(sid);
      await sleep(300);
      return;
    }
  } catch (e) {
    warn(`loadSheetData(${sid}) 失败，尝试兜底`, e);
  }
  // 兜底：短暂切换激活工作表触发加载
  try {
    if (typeof app.spreadsheet?.setActiveSheetId === 'function') {
      const prevId = app.spreadsheet.getActiveSheetId?.();
      app.spreadsheet.setActiveSheetId(sid);
      for (let i = 0; i < 15; i++) {
        await sleep(250);
        if (sheet.isLoaded) break;
      }
      if (prevId && prevId !== sid) app.spreadsheet.setActiveSheetId(prevId);
    }
  } catch (_) {}
}

async function ensureQQDocsSheetLoaded(app, sheet, onProgress) {
  const isInited = typeof sheet.getIsInitialized === 'function' ? sheet.getIsInitialized() : true;
  if (isInited) return;
  const sid = sheet.getSheetId?.();
  if (!sid) return;
  onProgress?.(`正在加载工作表「${sheet.getSheetName?.() || sid}」...`);
  try {
    if (typeof app.dataCenterService?.loadSheetData === 'function') {
      await app.dataCenterService.loadSheetData(sid);
      await sleep(300);
    }
  } catch (e) {
    warn(`dataCenterService.loadSheetData(${sid}) 失败`, e);
  }
}

export async function extractSheet({ config, onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  const exportAll = config?.exportAllSheets !== false;
  const app = win.SpreadsheetApp;

  if (!app) {
    throw new Error('未检测到表格引擎实例 (SpreadsheetApp)，请等待表格完全渲染后再试');
  }

  const extractedSheets = [];
  let activeSheetId = '';

  // 分支 1：企业微信表格引擎 (SpreadsheetApp.spreadsheet)
  if (app.spreadsheet && typeof app.spreadsheet.getSheets === 'function') {
    const allSheets = app.spreadsheet.getSheets() || [];
    activeSheetId = app.spreadsheet.getActiveSheetId?.() || allSheets[0]?.getSheetId?.() || '';
    const targetSheets = exportAll
      ? allSheets
      : allSheets.filter((s) => s.getSheetId?.() === activeSheetId);

    log(`检测到企业微信表格引擎，共 ${allSheets.length} 张工作表，本次导出 ${targetSheets.length} 张`);

    for (const s of targetSheets) {
      await ensureWeComSheetLoaded(app, s, onProgress);
      extractedSheets.push(readWeComSheet(s));
    }

    const title = app.spreadsheet.getTitle?.() || params.title;
    return {
      kind: 'spreadsheet',
      title,
      creator: params.creator,
      sourceType: 'sheet',
      sheets: extractedSheets,
      activeSheetId,
    };
  }

  // 分支 2：腾讯文档主站新版引擎 (SpreadsheetApp.workbook)
  if (app.workbook) {
    const wb = app.workbook;
    const wm = wb.worksheetManager;
    const allSheets = wm?.getSheetList?.() || wm?.sheetList || (wb.activeSheet ? [wb.activeSheet] : []);
    activeSheetId = wb.activeSheetId || wm?.activeSheetId || wb.activeSheet?.getSheetId?.() || allSheets[0]?.getSheetId?.() || '';
    const targetSheets = exportAll
      ? allSheets
      : allSheets.filter((s) => (s.getSheetId?.() || s.id) === activeSheetId);

    log(`检测到腾讯文档新版表格引擎，共 ${allSheets.length} 张工作表，本次导出 ${targetSheets.length} 张`);

    for (const s of targetSheets) {
      await ensureQQDocsSheetLoaded(app, s, onProgress);
      extractedSheets.push(readQQDocsWorkbookSheet(s));
    }

    return {
      kind: 'spreadsheet',
      title: params.title,
      creator: params.creator,
      sourceType: 'sheet',
      sheets: extractedSheets,
      activeSheetId,
    };
  }

  throw new Error('无法识别当前表格内部模型结构，请刷新页面后重试');
}
