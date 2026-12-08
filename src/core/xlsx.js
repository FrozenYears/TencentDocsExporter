/**
 * 全样式高保真 OOXML (.xlsx) 工作簿生成器（零外部依赖）
 * 支持：多工作表、合并单元格、完整样式池（字体/字号/颜色/背景填充/四边边框/对齐/自动换行/原生数字格式）、
 * 真实行高与列宽、隐藏行列、冻结窗格、网格线显示控制、带样式空单元格保留
 */

import { escapeXml } from './env.js';
import { buildZip } from './zip.js';

/** 0-based 列号转 Excel 列字母 (0 -> A, 25 -> Z, 26 -> AA) */
export function colIndexToLetter(colIndex) {
  let n = colIndex + 1;
  let s = '';
  while (n > 0) {
    const mod = (n - 1) % 26;
    s = String.fromCharCode(65 + mod) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 颜色值统一转为 8 位 ARGB (如 #fff2cc -> FFFFF2CC) */
export function normalizeArgb(color) {
  if (!color) return null;
  if (typeof color === 'object') {
    if (color.hex) return normalizeArgb(color.hex);
    if (typeof color.red === 'number' && typeof color.green === 'number' && typeof color.blue === 'number') {
      const r = Math.max(0, Math.min(255, Math.round(color.red)));
      const g = Math.max(0, Math.min(255, Math.round(color.green)));
      const b = Math.max(0, Math.min(255, Math.round(color.blue)));
      const toHex = (n) => n.toString(16).padStart(2, '0').toUpperCase();
      return `FF${toHex(r)}${toHex(g)}${toHex(b)}`;
    }
    if (color.argb) return normalizeArgb(color.argb);
    if (color.rgb) return normalizeArgb(color.rgb);
    return null;
  }
  const s = String(color).trim();
  if (!s || s === 'transparent' || s === 'none') return null;
  const hexMatch = s.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (hexMatch) {
    let h = hexMatch[1].toUpperCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length === 6) return `FF${h}`;
    return h;
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0').toUpperCase();
    return `FF${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return null;
}

/** 清洗并去重工作表名称（Excel 限制 <=31 字符且不含 : \ / ? * [ ]） */
function makeUniqueSheetNames(sheets) {
  const used = new Set();
  return sheets.map((s, idx) => {
    const base =
      String(s.name || `Sheet${idx + 1}`)
        .replace(/[:\\/?*[\]]/g, '_')
        .trim()
        .slice(0, 31) || `Sheet${idx + 1}`;
    let name = base;
    let counter = 1;
    while (used.has(name.toLowerCase())) {
      const suffix = `_${counter++}`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

function estimateDisplayWidth(text) {
  const str = String(text ?? '');
  let maxLine = 0;
  for (const line of str.split(/\r?\n/)) {
    let w = 0;
    for (const ch of line) {
      w += ch.charCodeAt(0) > 255 ? 2 : 1;
    }
    if (w > maxLine) maxLine = w;
  }
  return maxLine;
}

/** 像素宽度 -> Excel 列宽字符单位 */
function pxToExcelColWidth(px) {
  if (!px || px <= 0) return 10;
  // 贴近 Microsoft YaHei 10pt 在 Excel 中的真实列宽比例
  return Math.max(1.8, Math.min(120, Number(((px + 6) / 7).toFixed(2))));
}

/** 像素高度 -> Excel 行高磅值 (pt) */
function pxToPt(px) {
  if (!px || px <= 0) return 19.5;
  return Math.max(6, Math.min(409, Number((px * 0.78).toFixed(2))));
}

/** OOXML 样式注册池（自动去重 fonts / fills / borders / numFmts / cellXfs） */
class StyleRegistry {
  constructor() {
    this.numFmtMap = new Map(); // formatCode -> numFmtId (>= 164)
    this.numFmts = [];

    // Font 0: 默认正文字体
    this.fontMap = new Map();
    this.fonts = [];
    this.registerFont({ name: 'Microsoft YaHei', size: 10, color: 'FF000000' });

    // Fill 0 & 1 必须为 none 和 gray125（OOXML 硬性规范）
    this.fillMap = new Map();
    this.fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
    ];
    this.fillMap.set('__none__', 0);

    // Border 0: 无边框
    this.borderMap = new Map();
    this.borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
    this.borderMap.set('__none__', 0);

    // XF 0: 默认样式
    this.xfMap = new Map();
    this.xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    this.xfMap.set('__default__', 0);
  }

  registerNumFmt(code) {
    if (!code || typeof code !== 'string') return 0;
    const trimmed = code.trim();
    if (!trimmed || trimmed.toLowerCase() === 'general') return 0;
    let id = this.numFmtMap.get(trimmed);
    if (id === undefined) {
      id = 164 + this.numFmts.length;
      this.numFmts.push({ id, code: trimmed });
      this.numFmtMap.set(trimmed, id);
    }
    return id;
  }

  registerFont(font) {
    if (!font) return 0;
    const name = font.name || 'Microsoft YaHei';
    const size = Number(font.size) > 0 ? Number(font.size) : 10;
    const bold = Boolean(font.bold);
    const italic = Boolean(font.italic);
    const underline = Boolean(font.underline);
    const strike = Boolean(font.strike);
    const color = normalizeArgb(font.color) || 'FF000000';

    const key = `${name}|${size}|${bold ? 1 : 0}|${italic ? 1 : 0}|${underline ? 1 : 0}|${strike ? 1 : 0}|${color}`;
    let id = this.fontMap.get(key);
    if (id === undefined) {
      const parts = [];
      if (bold) parts.push('<b/>');
      if (italic) parts.push('<i/>');
      if (underline) parts.push('<u/>');
      if (strike) parts.push('<strike/>');
      parts.push(`<sz val="${size}"/>`);
      parts.push(`<color rgb="${color}"/>`);
      parts.push(`<name val="${escapeXml(name)}"/>`);
      id = this.fonts.length;
      this.fonts.push(`<font>${parts.join('')}</font>`);
      this.fontMap.set(key, id);
    }
    return id;
  }

  registerFill(colorInput) {
    const argb = normalizeArgb(colorInput);
    if (!argb) return 0;
    let id = this.fillMap.get(argb);
    if (id === undefined) {
      id = this.fills.length;
      this.fills.push(
        `<fill><patternFill patternType="solid"><fgColor rgb="${argb}"/><bgColor indexed="64"/></patternFill></fill>`
      );
      this.fillMap.set(argb, id);
    }
    return id;
  }

  registerBorder(border) {
    if (!border) return 0;
    const sides = ['left', 'right', 'top', 'bottom'];
    const parts = [];
    const keyParts = [];
    let hasAny = false;

    for (const side of sides) {
      const b = border[side];
      if (!b || !b.style || b.style === 'none') {
        parts.push(`<${side}/>`);
        keyParts.push('');
        continue;
      }
      hasAny = true;
      const st = b.style;
      const argb = normalizeArgb(b.color) || 'FF000000';
      parts.push(`<${side} style="${st}"><color rgb="${argb}"/></${side}>`);
      keyParts.push(`${st}:${argb}`);
    }

    if (!hasAny) return 0;
    const key = keyParts.join('|');
    let id = this.borderMap.get(key);
    if (id === undefined) {
      id = this.borders.length;
      this.borders.push(`<border>${parts.join('')}<diagonal/></border>`);
      this.borderMap.set(key, id);
    }
    return id;
  }

  registerCellStyle(style, fallbackBold = false, isDefaultHeader = false) {
    if (!style && !fallbackBold && !isDefaultHeader) return 0;

    const fontObj = style?.font ? { ...style.font } : null;
    if (fallbackBold || isDefaultHeader) {
      if (fontObj) fontObj.bold = true;
    }
    const fontId = fontObj
      ? this.registerFont(fontObj)
      : fallbackBold || isDefaultHeader
        ? this.registerFont({ name: 'Microsoft YaHei', size: 10, bold: true, color: 'FF000000' })
        : 0;

    const fillId = style?.fill
      ? this.registerFill(style.fill)
      : isDefaultHeader
        ? this.registerFill('#EAF7F0')
        : 0;

    const borderId = style?.border ? this.registerBorder(style.border) : 0;
    const numFmtId = style?.numFmt ? this.registerNumFmt(style.numFmt) : 0;

    const align = style?.alignment || null;
    const h = align?.horizontal || '';
    const v = align?.vertical || '';
    const wrap = Boolean(align?.wrapText);

    const key = `${numFmtId}|${fontId}|${fillId}|${borderId}|${h}|${v}|${wrap ? 1 : 0}`;
    let id = this.xfMap.get(key);
    if (id === undefined) {
      const attrs = [
        `numFmtId="${numFmtId}"`,
        `fontId="${fontId}"`,
        `fillId="${fillId}"`,
        `borderId="${borderId}"`,
        'xfId="0"',
      ];
      if (numFmtId > 0) attrs.push('applyNumberFormat="1"');
      if (fontId > 0) attrs.push('applyFont="1"');
      if (fillId > 0) attrs.push('applyFill="1"');
      if (borderId > 0) attrs.push('applyBorder="1"');

      let alignXml = '';
      if (h || v || wrap) {
        attrs.push('applyAlignment="1"');
        const aAttrs = [];
        if (h) aAttrs.push(`horizontal="${h}"`);
        if (v) aAttrs.push(`vertical="${v}"`);
        if (wrap) aAttrs.push('wrapText="1"');
        alignXml = `<alignment ${aAttrs.join(' ')}/>`;
      }

      id = this.xfs.length;
      this.xfs.push(alignXml ? `<xf ${attrs.join(' ')}>${alignXml}</xf>` : `<xf ${attrs.join(' ')}/>`);
      this.xfMap.set(key, id);
    }
    return id;
  }

  toXml() {
    const numFmtsXml =
      this.numFmts.length > 0
        ? `<numFmts count="${this.numFmts.length}">${this.numFmts
            .map((nf) => `<numFmt numFmtId="${nf.id}" formatCode="${escapeXml(nf.code)}"/>`)
            .join('')}</numFmts>`
        : '';

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmtsXml +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '</styleSheet>'
    );
  }
}

/**
 * 构建高保真标准 .xlsx 二进制数据
 */
export function buildXlsx(sheets, options = {}) {
  const safeSheets = sheets && sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [[]] }];
  const sheetNames = makeUniqueSheetNames(safeSheets);
  const preserveFormulas = Boolean(options.preserveFormulas);
  const styleRegistry = new StyleRegistry();

  // SharedStrings 池
  const sharedStrings = [];
  const sharedStringIndex = new Map();
  function addSharedString(str) {
    const key = String(str);
    let idx = sharedStringIndex.get(key);
    if (idx === undefined) {
      idx = sharedStrings.length;
      sharedStrings.push(key);
      sharedStringIndex.set(key, idx);
    }
    return idx;
  }

  const zipEntries = [];
  const contentTypeOverrides = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>',
  ];
  const workbookSheetsXml = [];
  const workbookRelsXml = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdSharedStrings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>',
  ];

  safeSheets.forEach((sheet, sIdx) => {
    const sheetNum = sIdx + 1;
    const sheetName = sheetNames[sIdx];
    const rows = sheet.rows || [];
    const merges = (sheet.merges || []).filter(
      (m) => m && m.endRow >= m.startRow && m.endCol >= m.startCol && (m.endRow > m.startRow || m.endCol > m.startCol)
    );
    const hasNativeStyles = Boolean(sheet.hasNativeStyles);
    const headerRowIdx = !hasNativeStyles && typeof sheet.headerRowIndex === 'number' ? sheet.headerRowIndex : -1;

    // 标记所有处于跨列合并范围内的单元格，避免估算列宽时撑爆单列
    const inHorizontalMerge = new Set();
    for (const m of merges) {
      if (m.endCol > m.startCol) {
        for (let r = m.startRow; r <= m.endRow; r++) {
          for (let c = m.startCol; c <= m.endCol; c++) {
            inHorizontalMerge.add(`${r}:${c}`);
          }
        }
      }
    }

    const colWidthsPx = sheet.colWidthsPx || null;
    const rowHeightsPx = sheet.rowHeightsPx || null;
    const defaultColWidthPx = sheet.defaultColWidthPx || 0;
    const defaultRowHeightPx = sheet.defaultRowHeightPx || 0;
    const hiddenRows = sheet.hiddenRows instanceof Set ? sheet.hiddenRows : new Set(sheet.hiddenRows || []);
    const hiddenCols = sheet.hiddenCols instanceof Set ? sheet.hiddenCols : new Set(sheet.hiddenCols || []);

    const autoColWidths = [];
    let maxColIndex = -1;
    const rowXmlParts = [];

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const rowPx = rowHeightsPx?.[r];
      const isRowHidden = hiddenRows.has(r);
      const cellXmlParts = [];

      if (row && row.length > 0) {
        for (let c = 0; c < row.length; c++) {
          const rawCell = row[c];
          if (rawCell === null || rawCell === undefined) continue;

          const isObj = typeof rawCell === 'object';
          const formula = isObj ? rawCell.formula : null;
          const val = isObj ? (rawCell.value !== undefined ? rawCell.value : rawCell.text) : rawCell;
          const displayText = isObj && rawCell.text !== undefined ? rawCell.text : (val ?? '');
          const cellStyle = isObj ? rawCell.style || null : null;
          const isBold = isObj && Boolean(rawCell.bold);
          const hasValue = (val !== null && val !== undefined && val !== '') || Boolean(formula);
          const hasVisualStyle = Boolean(cellStyle && (cellStyle.fill || cellStyle.border));

          if (!hasValue && !hasVisualStyle) continue;
          if (c > maxColIndex) maxColIndex = c;

          // 如果文本包含换行符，确保自动换行启用
          let effectiveStyle = cellStyle;
          if (typeof displayText === 'string' && displayText.includes('\n')) {
            effectiveStyle = {
              ...(cellStyle || {}),
              alignment: { ...(cellStyle?.alignment || {}), wrapText: true },
            };
          }

          const styleIdx = styleRegistry.registerCellStyle(
            effectiveStyle,
            isBold,
            r === headerRowIdx && !effectiveStyle
          );
          const ref = `${colIndexToLetter(c)}${r + 1}`;
          const styleAttr = styleIdx > 0 ? ` s="${styleIdx}"` : '';

          // 估算兜底列宽（跳过跨列合并单元格，防止把单列撑成 60 宽）
          if (hasValue && !inHorizontalMerge.has(`${r}:${c}`)) {
            const w = estimateDisplayWidth(displayText);
            if (!autoColWidths[c] || w > autoColWidths[c]) autoColWidths[c] = w;
          }

          if (!hasValue) {
            // 带背景色或边框的空单元格
            cellXmlParts.push(`<c r="${ref}"${styleAttr}/>`);
          } else if (preserveFormulas && formula) {
            const cleanFormula = String(formula).replace(/^=/, '');
            const cachedVal = typeof val === 'number' && Number.isFinite(val) ? `<v>${val}</v>` : '';
            cellXmlParts.push(`<c r="${ref}"${styleAttr}><f>${escapeXml(cleanFormula)}</f>${cachedVal}</c>`);
          } else if (typeof val === 'number' && Number.isFinite(val)) {
            cellXmlParts.push(`<c r="${ref}"${styleAttr}><v>${val}</v></c>`);
          } else if (typeof val === 'boolean') {
            cellXmlParts.push(`<c r="${ref}" t="b"${styleAttr}><v>${val ? 1 : 0}</v></c>`);
          } else {
            const ssi = addSharedString(displayText !== '' ? displayText : val);
            cellXmlParts.push(`<c r="${ref}" t="s"${styleAttr}><v>${ssi}</v></c>`);
          }
        }
      }

      if (cellXmlParts.length > 0 || rowPx || isRowHidden) {
        const rowAttrs = [`r="${r + 1}"`];
        if (rowPx && rowPx > 0) {
          rowAttrs.push(`ht="${pxToPt(rowPx)}"`, 'customHeight="1"');
        }
        if (isRowHidden) rowAttrs.push('hidden="1"');
        rowXmlParts.push(`<row ${rowAttrs.join(' ')}>${cellXmlParts.join('')}</row>`);
      }
    }

    // 列宽计算：优先使用真实像素列宽 colWidthsPx，缺失列用默认列宽或自适应估算
    const totalCols = Math.max(
      maxColIndex + 1,
      Array.isArray(colWidthsPx) ? colWidthsPx.length : 0,
      autoColWidths.length
    );
    let colsXml = '';
    if (totalCols > 0) {
      const colDefs = [];
      for (let c = 0; c < totalCols; c++) {
        const nativePx = colWidthsPx?.[c];
        let width;
        if (nativePx && nativePx > 0) {
          width = pxToExcelColWidth(nativePx);
        } else if (defaultColWidthPx > 0 && hasNativeStyles) {
          width = pxToExcelColWidth(defaultColWidthPx);
        } else {
          width = Math.min(48, Math.max(10, (autoColWidths[c] || 8) + 3));
        }
        const hiddenAttr = hiddenCols.has(c) ? ' hidden="1"' : '';
        colDefs.push(`<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"${hiddenAttr}/>`);
      }
      colsXml = `<cols>${colDefs.join('')}</cols>`;
    }

    // 视图属性（网格线 & 冻结窗格）
    const showGridAttr = sheet.showGridLines === false ? ' showGridLines="0"' : '';
    const tabSelAttr = sIdx === 0 ? ' tabSelected="1"' : '';
    let paneXml = '';
    const fr = Number(sheet.frozenRows || 0);
    const fc = Number(sheet.frozenCols || 0);
    if (fr > 0 || fc > 0) {
      const topLeft = `${colIndexToLetter(fc)}${fr + 1}`;
      const activePane = fr > 0 && fc > 0 ? 'bottomRight' : fr > 0 ? 'bottomLeft' : 'topRight';
      const xAttr = fc > 0 ? ` xSplit="${fc}"` : '';
      const yAttr = fr > 0 ? ` ySplit="${fr}"` : '';
      paneXml = `<pane${xAttr}${yAttr} topLeftCell="${topLeft}" activePane="${activePane}" state="frozen"/>`;
    }
    const sheetViewsXml = `<sheetViews><sheetView${tabSelAttr}${showGridAttr} workbookViewId="0">${paneXml}</sheetView></sheetViews>`;

    // 默认行高
    const defaultRowPt = defaultRowHeightPx > 0 ? pxToPt(defaultRowHeightPx) : 18;
    const sheetFormatPrXml = `<sheetFormatPr defaultRowHeight="${defaultRowPt}"/>`;

    // 合并单元格
    let mergesXml = '';
    if (merges.length > 0) {
      const refs = merges.map(
        (m) => `<mergeCell ref="${colIndexToLetter(m.startCol)}${m.startRow + 1}:${colIndexToLetter(m.endCol)}${m.endRow + 1}"/>`
      );
      mergesXml = `<mergeCells count="${refs.length}">${refs.join('')}</mergeCells>`;
    }

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      sheetViewsXml +
      sheetFormatPrXml +
      colsXml +
      `<sheetData>${rowXmlParts.join('')}</sheetData>` +
      mergesXml +
      '</worksheet>';

    zipEntries.push({ name: `xl/worksheets/sheet${sheetNum}.xml`, data: sheetXml });
    contentTypeOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );
    workbookSheetsXml.push(
      `<sheet name="${escapeXml(sheetName)}" sheetId="${sheetNum}" r:id="rIdSheet${sheetNum}"/>`
    );
    workbookRelsXml.push(
      `<Relationship Id="rIdSheet${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
    );
  });

  const sharedStringsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">` +
    sharedStrings.map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('') +
    '</sst>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${workbookSheetsXml.join('')}</sheets>` +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    workbookRelsXml.join('') +
    '</Relationships>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    contentTypeOverrides.join('') +
    '</Types>';

  zipEntries.push(
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: styleRegistry.toXml() },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml }
  );

  return buildZip(zipEntries);
}
