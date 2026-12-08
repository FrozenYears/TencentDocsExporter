/**
 * 轻量零依赖标准 OOXML (.xlsx) 工作簿生成器
 * 支持多工作表、合并单元格、SharedStrings 池、数值/布尔/公式、自适应列宽与表头样式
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

/** 清洗并去重工作表名称（Excel 限制 <=31 字符且不含 : \ / ? * [ ]） */
function makeUniqueSheetNames(sheets) {
  const used = new Set();
  return sheets.map((s, idx) => {
    let base = String(s.name || `Sheet${idx + 1}`)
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

/**
 * 构建标准 .xlsx 二进制数据
 * @param {Array<{
 *   name: string,
 *   rows: Array<Array<string | number | boolean | null | { value?: any, text?: string, formula?: string, bold?: boolean }>>,
 *   merges?: Array<{ startRow: number, endRow: number, startCol: number, endCol: number }>,
 *   headerRowIndex?: number
 * }>} sheets
 * @param {{ preserveFormulas?: boolean }} options
 * @returns {Uint8Array}
 */
export function buildXlsx(sheets, options = {}) {
  const safeSheets = sheets && sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [[]] }];
  const sheetNames = makeUniqueSheetNames(safeSheets);
  const preserveFormulas = Boolean(options.preserveFormulas);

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
    const headerRowIdx = typeof sheet.headerRowIndex === 'number' ? sheet.headerRowIndex : -1;

    // 统计列宽
    const colWidths = [];
    const rowXmlParts = [];

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;
      const cellXmlParts = [];

      for (let c = 0; c < row.length; c++) {
        const rawCell = row[c];
        if (rawCell === null || rawCell === undefined) continue;

        const isObj = typeof rawCell === 'object';
        const formula = isObj ? rawCell.formula : null;
        const val = isObj ? (rawCell.value !== undefined ? rawCell.value : rawCell.text) : rawCell;
        const displayText = isObj && rawCell.text !== undefined ? rawCell.text : (val ?? '');
        const isBold = (isObj && rawCell.bold) || (r === headerRowIdx);

        if ((val === null || val === undefined || val === '') && !formula) continue;

        const ref = `${colIndexToLetter(c)}${r + 1}`;
        const styleAttr = r === headerRowIdx ? ' s="2"' : (isBold ? ' s="1"' : '');

        const w = estimateDisplayWidth(displayText);
        if (!colWidths[c] || w > colWidths[c]) colWidths[c] = w;

        if (preserveFormulas && formula) {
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

      if (cellXmlParts.length > 0) {
        rowXmlParts.push(`<row r="${r + 1}">${cellXmlParts.join('')}</row>`);
      }
    }

    // 列宽定义
    let colsXml = '';
    if (colWidths.length > 0) {
      const colDefs = [];
      for (let c = 0; c < colWidths.length; c++) {
        const width = Math.min(60, Math.max(10, (colWidths[c] || 8) + 3));
        colDefs.push(`<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"/>`);
      }
      colsXml = `<cols>${colDefs.join('')}</cols>`;
    }

    // 合并单元格定义
    let mergesXml = '';
    const merges = (sheet.merges || []).filter(
      (m) => m && m.endRow >= m.startRow && m.endCol >= m.startCol && (m.endRow > m.startRow || m.endCol > m.startCol)
    );
    if (merges.length > 0) {
      const refs = merges.map(
        (m) => `<mergeCell ref="${colIndexToLetter(m.startCol)}${m.startRow + 1}:${colIndexToLetter(m.endCol)}${m.endRow + 1}"/>`
      );
      mergesXml = `<mergeCells count="${refs.length}">${refs.join('')}</mergeCells>`;
    }

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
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

  // 样式表：s=0 正文，s=1 加粗，s=2 表头(加粗+淡绿灰背景)
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Microsoft YaHei"/></font>' +
    '<font><b/><sz val="11"/><name val="Microsoft YaHei"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF7F0"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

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
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml }
  );

  return buildZip(zipEntries);
}
