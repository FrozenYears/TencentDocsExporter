/**
 * 轻量零依赖标准 OOXML (.docx) Word 文档生成器
 * 支持：文档标题、1~6 级标题、段落、粗体/斜体/删除线/下划线/行内代码/文字颜色、
 * 有序/无序/待办列表、引用块、代码块、原生边框与表头底纹表格、超链接、嵌入图片（可选本地化）
 */

import { escapeXml } from './env.js';
import { buildZip } from './zip.js';

function cleanHexColor(color) {
  if (!color) return '';
  const m = String(color).trim().match(/^#?([0-9a-fA-F]{6})$/);
  if (m) return m[1].toUpperCase();
  const m8 = String(color).trim().match(/^#?[0-9a-fA-F]{2}([0-9a-fA-F]{6})$/);
  return m8 ? m8[1].toUpperCase() : '';
}

function buildRunXml(span, rels) {
  const text = String(span?.text ?? '');
  if (!text) return '';

  const rPr = [];
  if (span.bold) rPr.push('<w:b/>');
  if (span.italic) rPr.push('<w:i/>');
  if (span.underline) rPr.push('<w:u w:val="single"/>');
  if (span.strike) rPr.push('<w:strike/>');
  if (span.code) {
    rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>');
    rPr.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
  }
  const colorHex = cleanHexColor(span.color);
  if (colorHex) {
    rPr.push(`<w:color w:val="${colorHex}"/>`);
  } else if (span.link) {
    rPr.push('<w:color w:val="0563C1"/><w:u w:val="single"/>');
  }
  if (span.size && Number(span.size) > 0) {
    const halfPts = Math.round(Number(span.size) * 2);
    rPr.push(`<w:sz w:val="${halfPts}"/><w:szCs w:val="${halfPts}"/>`);
  }

  const rPrXml = rPr.length > 0 ? `<w:rPr>${rPr.join('')}</w:rPr>` : '';
  // 处理多行文本中的 \n 为 <w:br/>
  const lines = text.split(/\r?\n/);
  const inner = lines
    .map((ln, idx) => `${idx > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${escapeXml(ln)}</w:t>`)
    .join('');

  const runXml = `<w:r>${rPrXml}${inner}</w:r>`;

  if (span.link && /^https?:\/\//i.test(span.link)) {
    const rId = `rIdLink${rels.length + 1}`;
    rels.push({
      id: rId,
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
      target: span.link,
      external: true,
    });
    return `<w:hyperlink r:id="${rId}">${runXml}</w:hyperlink>`;
  }

  return runXml;
}

function buildParagraphXml(spans, rels, pPrInner = '') {
  const runs = (spans || []).map((s) => buildRunXml(s, rels)).join('');
  const pPr = pPrInner ? `<w:pPr>${pPrInner}</w:pPr>` : '';
  return `<w:p>${pPr}${runs}</w:p>`;
}

function buildTableXml(rows, rels) {
  if (!rows || rows.length === 0) return '';
  const maxCols = Math.max(...rows.map((r) => (Array.isArray(r) ? r.length : 0)));
  if (maxCols === 0) return '';

  const colWidthTwips = Math.max(900, Math.floor(9000 / maxCols));
  const tblGrid = `<w:tblGrid>${new Array(maxCols).fill(`<w:gridCol w:w="${colWidthTwips}"/>`).join('')}</w:tblGrid>`;
  const tblPr =
    '<w:tblPr>' +
    '<w:tblW w:w="9000" w:type="dxa"/>' +
    '<w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '</w:tblBorders>' +
    '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr>';

  const trParts = rows.map((row, rIdx) => {
    const isHeader = rIdx === 0;
    const cells = [];
    for (let c = 0; c < maxCols; c++) {
      const val = String(row?.[c] ?? '');
      const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : '';
      const tcPr = `<w:tcPr><w:tcW w:w="${colWidthTwips}" w:type="dxa"/>${shd}</w:tcPr>`;
      const pXml = buildParagraphXml([{ text: val, bold: isHeader }], rels, '<w:spacing w:before="40" w:after="40"/>');
      cells.push(`<w:tc>${tcPr}${pXml}</w:tc>`);
    }
    return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.join('')}</w:tr>`;
  });

  return `<w:tbl>${tblPr}${tblGrid}${trParts.join('')}</w:tbl><w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>`;
}

function buildImageParagraphXml(imgId, widthPx, heightPx, altText) {
  const maxWidthEmu = 5600000; // ~15.5cm 页宽
  const rawW = (widthPx || 600) * 9525;
  const rawH = (heightPx || 360) * 9525;
  const scale = rawW > maxWidthEmu ? maxWidthEmu / rawW : 1;
  const cx = Math.round(rawW * scale);
  const cy = Math.round(rawH * scale);
  const name = escapeXml(altText || 'image');

  return (
    '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr><w:r><w:drawing>' +
    '<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${imgId.num}" name="${name}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:nvPicPr><pic:cNvPr id="${imgId.num}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${imgId.rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  );
}

/**
 * 构建标准 Word .docx 二进制数据
 * @param {object} ir 富文本文档 IR
 * @param {{ includeFrontMeta?: boolean, embeddedImages?: Map<string, { bytes: Uint8Array, ext: string, width?: number, height?: number }> }} options
 */
export function buildDocx(ir, options = {}) {
  const rels = [
    {
      id: 'rIdStyles',
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
      target: 'styles.xml',
      external: false,
    },
  ];
  const mediaEntries = [];
  const mediaExts = new Set();
  const bodyParts = [];

  // 文档标题
  bodyParts.push(
    buildParagraphXml(
      [{ text: ir.title || '未命名文档', bold: true, size: 22, color: '1F2329' }],
      rels,
      '<w:spacing w:before="0" w:after="160"/>'
    )
  );

  // 元信息行
  if (options.includeFrontMeta !== false) {
    const metaText = `导出自腾讯文档 · 作者：${ir.creator || '未知'} · 导出时间：${new Date().toLocaleString('zh-CN')}`;
    bodyParts.push(
      buildParagraphXml(
        [{ text: metaText, size: 9, color: '646A73' }],
        rels,
        '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="6" w:color="E5E6EB"/></w:pBdr><w:spacing w:after="240"/>'
      )
    );
  }

  let orderedCounter = 0;
  let imgCounter = 0;

  for (const blk of ir.blocks || []) {
    if (blk.type !== 'list_item' || !blk.ordered) orderedCounter = 0;

    switch (blk.type) {
      case 'heading': {
        const lvl = Math.min(6, Math.max(1, blk.level || 2));
        const sizes = { 1: 18, 2: 15, 3: 13, 4: 12, 5: 11, 6: 10.5 };
        const spans = (blk.spans || []).map((s) => ({ ...s, bold: true, size: sizes[lvl] }));
        bodyParts.push(
          buildParagraphXml(
            spans,
            rels,
            `<w:pStyle w:val="Heading${lvl}"/><w:spacing w:before="220" w:after="100"/>`
          )
        );
        break;
      }
      case 'paragraph': {
        bodyParts.push(buildParagraphXml(blk.spans, rels, '<w:spacing w:before="40" w:after="120" w:line="320" w:lineRule="auto"/>'));
        break;
      }
      case 'list_item': {
        const indentTwips = 360 + Math.max(0, blk.indent || 0) * 360;
        let prefix = '• ';
        if (typeof blk.checked === 'boolean') prefix = blk.checked ? '☑ ' : '☐ ';
        else if (blk.ordered) {
          orderedCounter = blk.index || orderedCounter + 1;
          prefix = `${orderedCounter}. `;
        }
        const spans = [{ text: prefix }, ...(blk.spans || [])];
        bodyParts.push(
          buildParagraphXml(
            spans,
            rels,
            `<w:ind w:left="${indentTwips}" w:hanging="240"/><w:spacing w:before="30" w:after="70" w:line="300" w:lineRule="auto"/>`
          )
        );
        break;
      }
      case 'blockquote':
      case 'callout': {
        const spans = blk.spans || [{ text: blk.text || '' }];
        bodyParts.push(
          buildParagraphXml(
            spans,
            rels,
            '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="07C160"/></w:pBdr>' +
            '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>' +
            '<w:ind w:left="240" w:right="160"/><w:spacing w:before="100" w:after="120"/>'
          )
        );
        break;
      }
      case 'code': {
        bodyParts.push(
          buildParagraphXml(
            [{ text: blk.code || '', code: true, size: 9.5 }],
            rels,
            '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>' +
            '<w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="E2E8F0"/>' +
            '<w:bottom w:val="single" w:sz="4" w:space="6" w:color="E2E8F0"/>' +
            '<w:left w:val="single" w:sz="4" w:space="8" w:color="E2E8F0"/>' +
            '<w:right w:val="single" w:sz="4" w:space="8" w:color="E2E8F0"/></w:pBdr>' +
            '<w:spacing w:before="100" w:after="140" w:line="260" w:lineRule="auto"/>'
          )
        );
        break;
      }
      case 'table': {
        bodyParts.push(buildTableXml(blk.rows, rels));
        break;
      }
      case 'divider': {
        bodyParts.push(
          '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D0D7DE"/></w:pBdr><w:spacing w:before="120" w:after="120"/></w:pPr></w:p>'
        );
        break;
      }
      case 'image': {
        const embedded = options.embeddedImages?.get(blk.url);
        if (embedded && embedded.bytes?.length > 0 && ['png', 'jpg', 'jpeg', 'gif', 'bmp'].includes(embedded.ext)) {
          imgCounter++;
          const ext = embedded.ext === 'jpg' ? 'jpeg' : embedded.ext;
          const fileName = `image${imgCounter}.${ext}`;
          const rId = `rIdImg${imgCounter}`;
          mediaExts.add(ext);
          mediaEntries.push({ name: `word/media/${fileName}`, data: embedded.bytes });
          rels.push({
            id: rId,
            type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
            target: `media/${fileName}`,
            external: false,
          });
          bodyParts.push(
            buildImageParagraphXml({ num: imgCounter, rId }, blk.width || embedded.width, blk.height || embedded.height, blk.alt)
          );
        } else if (blk.url) {
          bodyParts.push(
            buildParagraphXml([{ text: `[图片: ${blk.alt || '点击查看'}]`, link: blk.url }], rels, '<w:spacing w:after="100"/>')
          );
        }
        break;
      }
      default:
        break;
    }
  }

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' +
    bodyParts.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
    '</w:body></w:document>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Calibri" w:eastAsia="Microsoft YaHei" w:hAnsi="Calibri" w:cs="Calibri"/>' +
    '<w:sz w:val="21"/><w:szCs w:val="21"/><w:color w:val="1F2329"/>' +
    '</w:rPr></w:rPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    [1, 2, 3, 4, 5, 6]
      .map(
        (lvl) =>
          `<w:style w:type="paragraph" w:styleId="Heading${lvl}"><w:name w:val="heading ${lvl}"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="${lvl - 1}"/></w:pPr></w:style>`
      )
      .join('') +
    '</w:styles>';

  const docRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rels
      .map(
        (r) =>
          `<Relationship Id="${r.id}" Type="${r.type}" Target="${escapeXml(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`
      )
      .join('') +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const mimeByExt = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp' };
  const extraDefaults = [...mediaExts]
    .map((ext) => `<Default Extension="${ext}" ContentType="${mimeByExt[ext] || 'application/octet-stream'}"/>`)
    .join('');

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    extraDefaults +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    ...mediaEntries,
  ]);
}
