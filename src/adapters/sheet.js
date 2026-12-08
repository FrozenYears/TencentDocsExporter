/**
 * 在线表格 (Sheet) 适配器（全样式高保真版）
 * 同时兼容：
 *  1) 企业微信文档引擎 (SpreadsheetApp.spreadsheet.getSheets())
 *  2) 腾讯文档主站新版引擎 (SpreadsheetApp.workbook.worksheetManager)
 *  3) 提取完整字体/字号/颜色/填充色/四边边框/对齐/自动换行/数字格式/真实行列宽高/隐藏与冻结
 *  4) 自动按需加载多工作表，彻底修复 v1.3.0 Bug #345446
 */

import { extractDocParams, getPageWindow, log, sleep, warn } from '../core/env.js';
import { normalizeArgb } from '../core/xlsx.js';

/** 映射边框线型到 OOXML 标准值（区分 wecom 与 qqdocs 新版枚举） */
function mapBorderStyle(borderEdge, engine = 'wecom') {
  if (!borderEdge) return null;
  const st = borderEdge.style ?? borderEdge.lineStyle ?? borderEdge.type;
  const w = Number(borderEdge.width || 1);
  if (st === null || st === undefined || st === 0 || st === 'none') return null;

  let styleName = 'thin';
  if (typeof st === 'string') {
    const low = st.toLowerCase();
    if (['thin', 'medium', 'thick', 'dashed', 'dotted', 'double', 'hair', 'dashDot'].includes(low)) {
      styleName = low;
    } else if (low === 'solid') {
      styleName = w >= 3 ? 'thick' : w >= 2 ? 'medium' : 'thin';
    }
  } else if (typeof st === 'number') {
    if (engine === 'qqdocs') {
      // docs.qq.com 新版 SpreadsheetApp.workbook 实测枚举：1=none, 2=thin, 3=medium, 4=dashed, 5=dotted, 6=thick, 7=double
      if (st === 1) return null;
      if (st === 2) styleName = 'thin';
      else if (st === 3) styleName = 'medium';
      else if (st === 4) styleName = 'dashed';
      else if (st === 5) styleName = 'dotted';
      else if (st === 6) styleName = 'thick';
      else if (st === 7) styleName = 'double';
      else styleName = 'thin';
    } else {
      // 企业微信 SpreadsheetApp.spreadsheet 实测枚举：1=thick, 2=medium, 3=thin, 4=dashed, 5=dotted, 6=double
      if (st === 1) styleName = 'thick';
      else if (st === 2) styleName = 'medium';
      else if (st === 3) styleName = w >= 3 ? 'thick' : w >= 2 ? 'medium' : 'thin';
      else if (st === 4) styleName = 'dashed';
      else if (st === 5) styleName = 'dotted';
      else if (st === 6) styleName = 'double';
      else styleName = 'thin';
    }
  }

  const color = normalizeArgb(borderEdge.color) || 'FF000000';
  return { style: styleName, color };
}

const BUILTIN_NUMFMTS = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  14: 'yyyy-mm-dd',
  22: 'yyyy-mm-dd hh:mm',
};

function mapHorizontalAlign(val, engine = 'wecom') {
  if (!val) return '';
  if (typeof val === 'number') {
    if (engine === 'qqdocs') {
      // docs.qq.com 新版枚举：1=general, 2=left, 3=center, 4=right
      return val === 2 ? 'left' : val === 3 ? 'center' : val === 4 ? 'right' : '';
    }
    return val === 1 ? 'left' : val === 2 ? 'center' : val === 3 ? 'right' : '';
  }
  const s = String(val).toLowerCase();
  if (['left', 'center', 'right', 'justify', 'fill'].includes(s)) return s;
  return '';
}

function mapVerticalAlign(val) {
  if (!val) return '';
  if (typeof val === 'number') {
    return val === 1 ? 'top' : val === 2 ? 'center' : val === 3 ? 'bottom' : '';
  }
  const s = String(val).toLowerCase();
  if (s === 'middle' || s === 'center') return 'center';
  if (s === 'top' || s === 'bottom') return s;
  return '';
}

/** 合并两份格式对象，优先保留主对象（userEnteredFormat）中的非空定义 */
function pickNonNull(...vals) {
  for (const v of vals) {
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return null;
}

/** 从单元格格式对象提取统一高保真样式 IR */
function extractCellStyle(cell, engine = 'wecom') {
  const uf = cell.userEnteredFormat && typeof cell.userEnteredFormat === 'object' ? cell.userEnteredFormat : null;
  const ef = cell.effectiveFormat && typeof cell.effectiveFormat === 'object' ? cell.effectiveFormat : null;
  const sf = cell.style && typeof cell.style === 'object' ? cell.style : (cell.s && typeof cell.s === 'object' ? cell.s : null);
  if (!uf && !ef && !sf) return null;

  // 1. 字体（兼容 textFormat.fontSize 与新版 style.font.sz）
  const tf1 = uf?.textFormat || sf?.font || null;
  const tf2 = ef?.textFormat || null;
  let font = null;
  if (tf1 || tf2) {
    const fObj = {
      name: pickNonNull(tf1?.fontFamily, tf1?.name, tf2?.fontFamily, tf2?.name) || undefined,
      size: Number(pickNonNull(tf1?.fontSize, tf1?.sz, tf1?.size, tf2?.fontSize, tf2?.sz, tf2?.size) || 0) || undefined,
      bold: Boolean(tf1?.bold ?? tf1?.b ?? tf2?.bold),
      italic: Boolean(tf1?.italic ?? tf1?.i ?? tf2?.italic),
      underline: Boolean(tf1?.underline ?? tf1?.u ?? tf2?.underline),
      strike: Boolean(tf1?.strikethrough ?? tf1?.strike ?? tf2?.strikethrough),
      color: normalizeArgb(pickNonNull(tf1?.color, tf1?.foregroundColor, tf2?.color)) || undefined,
    };
    if (fObj.name || fObj.size || fObj.bold || fObj.italic || fObj.underline || fObj.strike || fObj.color) {
      font = fObj;
    }
  }

  // 2. 背景填充（兼容企业微信 backgroundColor 与新版 style.fill.patternFill，patternType===1 表示无填充）
  let sfFillColor = null;
  if (sf?.fill) {
    const pf = sf.fill.patternFill;
    if (pf) {
      if (pf.patternType !== 1 && pf.patternType !== 'none') {
        sfFillColor = pf.fgColor || pf.color || null;
      }
    } else {
      sfFillColor = sf.fill.fgColor || sf.fill.color || null;
    }
  }
  const fill = normalizeArgb(pickNonNull(uf?.backgroundColor, sfFillColor, sf?.bgColor, ef?.backgroundColor));

  // 3. 四边边框
  const b1 = uf?.borders || sf?.border || null;
  const b2 = ef?.borders || null;
  let border = null;
  if (b1 || b2) {
    const top = mapBorderStyle(b1?.top || b2?.top, engine);
    const bottom = mapBorderStyle(b1?.bottom || b2?.bottom, engine);
    const left = mapBorderStyle(b1?.left || b2?.left, engine);
    const right = mapBorderStyle(b1?.right || b2?.right, engine);
    if (top || bottom || left || right) {
      border = { top, bottom, left, right };
    }
  }

  // 4. 对齐与自动换行
  const h = mapHorizontalAlign(
    pickNonNull(uf?.horizontalAlign, uf?.horizontalAlignment, sf?.alignment?.horizontal, ef?.horizontalAlign),
    engine
  );
  const v = mapVerticalAlign(
    pickNonNull(uf?.verticalAlign, uf?.verticalAlignment, sf?.alignment?.vertical, ef?.verticalAlign)
  );
  const wrapRaw = pickNonNull(uf?.wrapStrategy, sf?.wrapText, sf?.alignment?.wrapText, ef?.wrapStrategy);
  const wrapText =
    wrapRaw === true ||
    wrapRaw === 'normal' ||
    wrapRaw === 'wrap' ||
    wrapRaw === 'WRAP' ||
    wrapRaw === 2;
  const alignment = h || v || wrapText ? { horizontal: h, vertical: v, wrapText } : null;

  // 5. 数字格式（兼容 _pattern / formatCode / numFmtId）
  const resolveNumFmt = (nf) => {
    if (!nf) return '';
    if (typeof nf === 'string') return nf.toLowerCase() === 'general' ? '' : nf;
    if (typeof nf === 'object') {
      const pat = nf._pattern || nf.pattern || nf.formatCode || nf.code || '';
      if (pat && pat.toLowerCase() !== 'general') return pat;
      const nid = nf._id ?? nf.numFmtId;
      if (nid != null && BUILTIN_NUMFMTS[nid]) return BUILTIN_NUMFMTS[nid];
    }
    return '';
  };
  const numFmt =
    resolveNumFmt(uf?.numberFormat) ||
    resolveNumFmt(sf?.numberFormat) ||
    resolveNumFmt(sf?.numFmt) ||
    resolveNumFmt(ef?.numberFormat) ||
    '';

  if (!font && !fill && !border && !alignment && !numFmt) return null;
  return { font, fill, border, alignment, numFmt };
}

/** 将任意单元格对象规范化为 { value, text, formula, hyperlink, bold, style }，保留有样式的空单元格 */
function normalizeCell(cell, engine = 'wecom') {
  if (cell === null || cell === undefined) return null;
  if (typeof cell !== 'object') {
    return { value: cell, text: String(cell) };
  }

  let rawVal = null;
  let displayText = '';
  let formula = null;
  let hyperlink = null;

  // 1) 公式（兼容字符串 formula 与企业微信 editValue="=..."）
  if (typeof cell.formula === 'string' && cell.formula) {
    formula = cell.formula;
  } else if (cell.f && typeof cell.f === 'string') {
    formula = cell.f;
  } else if (typeof cell.editValue === 'string' && cell.editValue.startsWith('=')) {
    formula = cell.editValue;
  } else if (typeof cell.getFormula === 'function') {
    try { formula = cell.getFormula() || null; } catch (_) {}
  }

  // 2) 有效值 / 原始值
  let effectiveType = null;
  if (cell.effectiveValue && typeof cell.effectiveValue === 'object') {
    const ev = cell.effectiveValue;
    effectiveType = ev.type;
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

  // 数字规范化：若 effectiveType===0(number) 或标准数值字符串，转为真实 Number（让 numFmt 货币/百分比生效！）
  if (
    typeof rawVal === 'string' &&
    rawVal !== '' &&
    (effectiveType === 0 || /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rawVal)) &&
    rawVal.length <= 16
  ) {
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

  // 5) 完整视觉样式
  const style = extractCellStyle(cell, engine);
  const bold = Boolean(style?.font?.bold);

  const hasValue = (rawVal !== null && rawVal !== undefined && rawVal !== '') || Boolean(displayText) || Boolean(formula);
  const hasVisual = Boolean(style && (style.fill || style.border));

  if (!hasValue && !hasVisual) {
    return null;
  }

  return {
    value: hasValue ? rawVal : null,
    text: hasValue ? String(displayText ?? '') : '',
    formula,
    hyperlink,
    bold,
    style,
  };
}

/** 裁剪末尾完全无内容且无视觉样式的空行与空列 */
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

/** 提取企业微信引擎 (SpreadsheetApp.spreadsheet) 单张工作表（含完整样式与精确行列宽） */
function readWeComSheet(sheet) {
  const id = sheet.getSheetId?.() || sheet.id || 'sheet';
  const name = sheet.getName?.() || sheet.getTitle?.() || sheet.name || '工作表';
  const data = sheet.getData?.() || sheet.data;
  const props = sheet.getProperties?.() || sheet.properties || {};
  const gp = props.gridProperties || {};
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

  // 行高与隐藏行
  const rowHeightsPx = [];
  const hiddenRows = new Set();
  if (Array.isArray(data?.rowMetadata)) {
    data.rowMetadata.forEach((rm, idx) => {
      if (!rm) return;
      if (rm.pixelSize > 0) rowHeightsPx[idx] = rm.pixelSize;
      if (rm.hiddenByUser || rm.hiddenByFilter) hiddenRows.add(idx);
    });
  }

  // 列宽与隐藏列
  const colWidthsPx = [];
  const hiddenCols = new Set();
  if (Array.isArray(data?.columnMetadata)) {
    data.columnMetadata.forEach((cm, idx) => {
      if (!cm) return;
      if (cm.pixelSize > 0) colWidthsPx[idx] = cm.pixelSize;
      if (cm.hiddenByUser || cm.hiddenByFilter) hiddenCols.add(idx);
    });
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
  return {
    id,
    name,
    rows: trimmedRows,
    merges,
    images,
    hasNativeStyles: true,
    headerRowIndex: -1,
    colWidthsPx,
    rowHeightsPx,
    defaultColWidthPx: sheet._standardWidth || 107,
    defaultRowHeightPx: sheet._standardHeight || 24,
    hiddenRows,
    hiddenCols,
    frozenRows: gp.frozenRowCount || 0,
    frozenCols: gp.frozenColCount || 0,
    showGridLines: gp.hideGridlines !== true,
  };
}

/** 提取腾讯文档新版引擎 (SpreadsheetApp.workbook) 单张工作表 */
function readQQDocsWorkbookSheet(sheet, wb) {
  const id = sheet.getSheetId?.() || sheet.id || 'sheet';
  const name = sheet.getSheetName?.() || sheet.getName?.() || sheet.name || '工作表';
  const rows = [];

  const rowCount = Math.min(sheet.getRowCount?.() || 0, 50000);
  const colCount = Math.min(sheet.getColCount?.() || 0, 500);
  const hasPosGetter = typeof sheet.getCellDataAtPosition === 'function';
  const hasGridGet = typeof sheet.cellDataGrid?.get === 'function';

  // 获取样式查询器（腾讯文档新版 workbook 可能通过 cell.s / xfIndex 引用样式表）
  const defaultXfs = wb?.getDefaultXfs?.() || null;

  const used = sheet.cellDataGrid?.usedRange;
  const hwRow = used?.endRow ?? used?.endRowIndex ?? sheet.highWaterMark?.row ?? sheet.highWaterMark?.maxRow;
  const hwCol = used?.endCol ?? used?.endColIndex ?? sheet.highWaterMark?.col ?? sheet.highWaterMark?.maxCol;
  const startR = Math.max(0, used?.startRow ?? used?.startRowIndex ?? 0);
  const startC = Math.max(0, used?.startCol ?? used?.startColIndex ?? 0);
  const maxR = Math.min(rowCount, hwRow != null ? hwRow + 2 : Math.min(rowCount, 5000));
  const maxC = Math.min(colCount, hwCol != null ? hwCol + 2 : Math.min(colCount, 200));

  let hasAnyStyle = false;
  if ((hasPosGetter || hasGridGet) && rowCount > 0 && colCount > 0) {
    for (let r = startR; r < maxR; r++) {
      // 有精确 usedRange 时不跳过仅含背景色/边框的空行，确保装饰外框完整还原
      if (!used && typeof sheet.isRowEmpty === 'function') {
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
        const norm = normalizeCell(cell, 'qqdocs');
        if (norm) {
          if (norm.style) hasAnyStyle = true;
          if (!rows[r]) rows[r] = [];
          rows[r][c] = norm;
        }
      }
    }
  }

  // 行高列宽提取
  const rowHeightsPx = [];
  const colWidthsPx = [];
  const hiddenRows = new Set();
  const hiddenCols = new Set();

  const defaultRowPx = sheet.getDefaultRowHeight?.() || 24;
  const defaultColPx = sheet.getDefaultColWidth?.() || 100;

  for (let r = 0; r < rows.length; r++) {
    try {
      const h = sheet.getRowHeight?.(r);
      if (h > 0 && h !== defaultRowPx) rowHeightsPx[r] = h;
      if (sheet.isRowHidden?.(r)) hiddenRows.add(r);
    } catch (_) {}
  }

  const maxColFound = rows.reduce((acc, r) => Math.max(acc, r ? r.length : 0), 0);
  for (let c = 0; c < maxColFound; c++) {
    try {
      const w = sheet.getColWidth?.(c);
      if (w > 0) colWidthsPx[c] = w;
      if (sheet.isColHidden?.(c)) hiddenCols.add(c);
    } catch (_) {}
  }

  // 合并单元格（兼容 mergeList / each / getMerges）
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
  return {
    id,
    name,
    rows: trimmedRows,
    merges,
    images: [],
    hasNativeStyles: hasAnyStyle || Boolean(defaultXfs),
    headerRowIndex: !hasAnyStyle && trimmedRows.length > 0 ? 0 : -1,
    colWidthsPx,
    rowHeightsPx,
    defaultColWidthPx: defaultColPx,
    defaultRowHeightPx: defaultRowPx,
    hiddenRows,
    hiddenCols,
    frozenRows: sheet.getFrozenRowCount?.() || 0,
    frozenCols: sheet.getFrozenColCount?.() || 0,
    showGridLines: sheet.getShowGridLines ? sheet.getShowGridLines() !== false : true,
  };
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
      extractedSheets.push(readQQDocsWorkbookSheet(s, wb));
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
