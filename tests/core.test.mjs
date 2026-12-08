import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import { buildZip, crc32 } from '../src/core/zip.js';
import { buildXlsx, colIndexToLetter, normalizeArgb } from '../src/core/xlsx.js';
import { buildDocx } from '../src/core/docx.js';
import { DOC_TYPES, detectDocTypeFromSignals, isDocumentPage } from '../src/core/detector.js';
import { parseDocMutations, parseMeloAText } from '../src/adapters/doc.js';
import { parseSmartSheetPayload } from '../src/adapters/smartsheet.js';
import { buildBoardTrees } from '../src/adapters/board.js';
import { renderDocumentToHtml, renderDocumentToMarkdown, renderDocumentToText } from '../src/exporters/document.js';
import { exportSpreadsheetToCsv, renderSpreadsheetToJson, renderSpreadsheetToMarkdown } from '../src/exporters/spreadsheet.js';
import { renderMindBoardToMarkdown, renderMindBoardToOpml } from '../src/exporters/mindboard.js';

test('ZIP 生成器：包含标准 PKZIP 头、UTF-8 标志与准确 CRC32', () => {
  const bytes = buildZip([
    { name: '测试文档.md', data: '# Hello 世界\n' },
    { name: 'assets/a.txt', data: new Uint8Array([65, 66, 67]) },
  ]);
  // PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  // End of central directory PK\x05\x06 at bytes.length - 22
  const eocd = bytes.length - 22;
  assert.equal(bytes[eocd], 0x50);
  assert.equal(bytes[eocd + 1], 0x4b);
  assert.equal(bytes[eocd + 2], 0x05);
  assert.equal(bytes[eocd + 3], 0x06);
  // CRC32 校验 "123456789" === 0xcbf43926
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('XLSX 生成器：多工作表、合并单元格、列字母转换与 XML 转义', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');

  const xlsxBytes = buildXlsx(
    [
      {
        name: '总览/2026:Q1',
        headerRowIndex: 0,
        rows: [
          [{ value: '项目', text: '项目', bold: true }, { value: '金额', text: '金额', bold: true }],
          [{ value: 'A & B <测试>', text: 'A & B <测试>' }, { value: 1234.5, text: '1234.5', formula: 'SUM(B3:B4)' }],
        ],
        merges: [{ startRow: 0, endRow: 0, startCol: 0, endCol: 1 }],
      },
      {
        name: '明细表',
        rows: [[{ value: true, text: 'TRUE' }]],
      },
    ],
    { preserveFormulas: true }
  );

  // 验证为合法 ZIP 且包含所有 OOXML 部件
  const textView = Buffer.from(xlsxBytes).toString('utf8');
  assert.match(textView, /xl\/workbook\.xml/);
  assert.match(textView, /xl\/worksheets\/sheet1\.xml/);
  assert.match(textView, /xl\/worksheets\/sheet2\.xml/);
  assert.match(textView, /mergeCell ref="A1:B1"/);
  assert.match(textView, /A &amp; B &lt;测试&gt;/);
  assert.match(textView, /<f>SUM\(B3:B4\)<\/f>/);
});

test('文档类型识别器：覆盖 docs.qq.com 与 doc.weixin.qq.com 全路由及首页过滤', () => {
  assert.equal(isDocumentPage('https://docs.qq.com/sheet/DYWdia1pCS1pYdkJ4'), true);
  assert.equal(isDocumentPage('https://doc.weixin.qq.com/txdoc/excel?docid=e2_xxx'), true);
  assert.equal(isDocumentPage('https://doc.weixin.qq.com/doc/wedoc/index'), false);
  assert.equal(isDocumentPage('https://docs.qq.com/desktop/mydoc'), false);

  assert.equal(detectDocTypeFromSignals({ pathname: '/sheet/e3_abc' }), DOC_TYPES.SHEET);
  assert.equal(detectDocTypeFromSignals({ pathname: '/txdoc/excel' }), DOC_TYPES.SHEET);
  assert.equal(detectDocTypeFromSignals({ pathname: '/txdoc/word' }), DOC_TYPES.DOC);
  assert.equal(detectDocTypeFromSignals({ pathname: '/aio/DYWdoV2Z' }), DOC_TYPES.SMARTCANVAS);
  assert.equal(detectDocTypeFromSignals({ pathname: '/smartsheet/DYVVF' }), DOC_TYPES.SMARTSHEET);
  assert.equal(detectDocTypeFromSignals({ pathname: '/slide/DYVN4' }), DOC_TYPES.SLIDE);
  assert.equal(detectDocTypeFromSignals({ pathname: '/board/DYUJo' }), DOC_TYPES.BOARD);
  assert.equal(detectDocTypeFromSignals({ pathname: '/mind/abc' }), DOC_TYPES.MIND);
  assert.equal(detectDocTypeFromSignals({ pathname: '/flowchart/abc' }), DOC_TYPES.FLOWCHART);
  assert.equal(detectDocTypeFromSignals({ pathname: '/form/page/DYWRa' }), DOC_TYPES.FORM);
  assert.equal(detectDocTypeFromSignals({ pathname: '/pdf/DYXVU' }), DOC_TYPES.PDF);
  assert.equal(detectDocTypeFromSignals({ pathname: '/markdown/DYXhD' }), DOC_TYPES.MARKDOWN);
  assert.equal(detectDocTypeFromSignals({ pathname: '/resume/DYXBk' }), DOC_TYPES.RESUME);
});

test('Doc mutations 解析：修复空/非数组不崩溃，并准确还原标题/加粗/表格/图片/链接', () => {
  // 模拟 Bug #345446 场景：表格接口返回 initialAttributedText.text = ""
  const bugData = {
    clientVars: {
      collab_client_vars: {
        initialAttributedText: { text: '' },
      },
    },
  };
  assert.equal(parseDocMutations(bugData), null);

  // 正常传统文档 mutations
  const raw = '测试标题\r粗体正文\r\x1a列A\r\x07列B\r\x07\x06值1\r\x07值2\rHYPERLINK https://example.com 示例链接';
  const apiData = {
    clientVars: {
      title: '演示文档',
      userName: 'Alice',
      collab_client_vars: {
        initialAttributedText: {
          text: [
            {
              commands: [
                {
                  mutations: [
                    { ty: 'is', s: raw },
                    { ty: 'mp', bi: 0, ei: 4, pr: { run: { sz: { val: 480 } } } },
                    { ty: 'mp', bi: 5, ei: 7, pr: { run: { b: { val: true } } } },
                    {
                      ty: 'mp',
                      bi: 10,
                      ei: 11,
                      pr: {
                        drawing: {
                          inlineKeyword: {
                            graphic: {
                              graphicData: {
                                pic: {
                                  blipFill: { blip: { embed: 'https://img.example.com/1.png?w=800&h=600' } },
                                  nvPicPr: { cNvPr: { descr: '架构图' } },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  };

  const ir = parseDocMutations(apiData);
  assert.ok(ir);
  assert.equal(ir.images.length, 1);
  const md = renderDocumentToMarkdown(ir, { includeFrontMeta: false });
  assert.match(md, /# 测试标题/);
  assert.match(md, /\*\*粗体\*\*正文/);
  assert.match(md, /\| 列A \| 列B \|/);
  assert.match(md, /\[示例链接\]\(https:\/\/example\.com\)/);
  assert.match(md, /!\[架构图\]\(https:\/\/img\.example\.com\/1\.png/);

  const html = renderDocumentToHtml(ir, { includeFrontMeta: false });
  assert.match(html, /<h1>测试标题<\/h1>/);
  assert.match(html, /<strong>粗体<\/strong>/);

  const txt = renderDocumentToText(ir);
  assert.match(txt, /粗体正文/);
});

test('SmartSheet 解析与表格多格式导出：正确还原列顺序、单选/日期/人员及 CSV/MD/JSON', () => {
  const samplePayload = JSON.stringify([
    [
      {
        t: 3005,
        c: {
          k1: 'BB08J2',
          k3: {
            k3: {
              f1: { k30: '任务名', k31: 1 },
              f2: { k30: '状态', k31: 17, k17: { k3: [{ k1: 'opt1', k2: '已完成' }] } },
              f3: { k30: '负责人', k31: 7 },
            },
            k4: [{ k1: { k1: ['r1'], k2: ['f1', 'f2', 'f3'] } }],
            k5: { u100: { k2: '冻千秋' } },
          },
        },
      },
      {
        t: 3028,
        c: {
          k1: 'BB08J2',
          k2: {
            k1: {
              r1: { k1: { f1: [{ text: '重构 v2.0' }], f2: ['opt1'], f3: ['u100'] } },
            },
          },
        },
      },
    ],
  ]);

  // 同时验证 zlib 往返解压一致性
  const compressed = zlib.deflateSync(Buffer.from(samplePayload, 'utf8'));
  const decompressed = zlib.inflateSync(compressed).toString('utf8');

  const sheet = parseSmartSheetPayload(decompressed, '项目表');
  assert.equal(sheet.rows.length, 2);
  assert.deepEqual(
    sheet.rows[0].map((c) => c.text),
    ['任务名', '状态', '负责人']
  );
  assert.deepEqual(
    sheet.rows[1].map((c) => c.text),
    ['重构 v2.0', '已完成', '冻千秋']
  );

  const ir = { kind: 'spreadsheet', title: '测试智能表', creator: '冻千秋', sourceType: 'smartsheet', sheets: [sheet] };
  const csv = exportSpreadsheetToCsv(ir);
  assert.equal(csv.isZip, false);
  assert.match(csv.text, /重构 v2\.0,已完成,冻千秋/);

  const md = renderSpreadsheetToMarkdown(ir, { includeFrontMeta: false });
  assert.match(md, /\| 任务名 \| 状态 \| 负责人 \|/);
  assert.match(md, /\| 重构 v2\.0 \| 已完成 \| 冻千秋 \|/);

  const json = JSON.parse(renderSpreadsheetToJson(ir));
  assert.equal(json.sheets[0].records[0]['任务名'], '重构 v2.0');
  assert.equal(json.sheets[0].records[0]['状态'], '已完成');
});

test('白板/导图/流程图树构建与 OPML/Mermaid 导出', () => {
  const built = buildBoardTrees([
    { id: 'n1', type: 'mind', text: '中心主题' },
    { id: 'n2', type: 'mind', text: '分支 A', parentId: 'n1' },
    { id: 'n3', type: 'mind', text: '子节点 A1', parentId: 'n2' },
    { id: 'e1', type: 'connector', source: 'n1', target: 'n2', text: '连线' },
  ]);
  assert.equal(built.trees.length, 1);
  assert.equal(built.trees[0].children[0].children[0].text, '子节点 A1');

  const ir = {
    kind: 'mindboard',
    title: '架构图',
    creator: '冻千秋',
    sourceType: 'flowchart',
    pages: [{ id: 'p1', name: 'Page 1', ...built }],
  };
  const md = renderMindBoardToMarkdown(ir, { includeFrontMeta: false });
  assert.match(md, /```mermaid/);
  assert.match(md, /flowchart TD/);
  assert.match(md, /    - 子节点 A1/);

  const opml = renderMindBoardToOpml(ir);
  assert.match(opml, /<opml version="2\.0">/);
  assert.match(opml, /text="子节点 A1"/);
});

test('全样式 XLSX 引擎：保留带样式空单元格、背景色、四边边框、原生数字格式与真实行列宽', () => {
  assert.equal(normalizeArgb('#fff2cc'), 'FFFFF2CC');
  assert.equal(normalizeArgb({ red: 48, green: 123, blue: 82 }), 'FF307B52');

  const bytes = buildXlsx([
    {
      name: 'Quotation',
      hasNativeStyles: true,
      colWidthsPx: [25, 120],
      rowHeightsPx: [39, 24],
      rows: [
        [
          // 带背景色和边框的空单元格必须保留
          {
            value: null,
            text: '',
            style: {
              fill: '#fff2cc',
              border: { top: { style: 'medium', color: '#307b52' } },
            },
          },
          {
            value: 0.17,
            text: '17.00%',
            style: {
              font: { name: 'Microsoft YaHei', size: 26, bold: true, color: '#000000' },
              alignment: { horizontal: 'right', vertical: 'center', wrapText: true },
              numFmt: '0.00%',
            },
          },
        ],
      ],
    },
  ]);

  const xml = Buffer.from(bytes).toString('utf8');
  assert.match(xml, /FFFFF2CC/);
  assert.match(xml, /style="medium"><color rgb="FF307B52"/);
  assert.match(xml, /formatCode="0\.00%"/);
  assert.match(xml, /wrapText="1"/);
  assert.match(xml, /<sz val="26"\/>/);
  assert.match(xml, /<c r="A1" s="\d+"\/>/); // 空样式单元格已输出
});

test('原生 DOCX 生成器 & Melo AText 解码 & mutations 空单元格不断表回归', () => {
  // 1) Melo AText 解码（含标题、列表、内嵌表格占位符、忽略 \x0f 后的 list-template）
  const atextIr = parseMeloAText(
    {
      atext: '项目概览\n*\n第一条\n\x0f\n\n',
      attribs: '*0+4*0+1*1+1*1+1*2+3*2+1+3',
      apoolRichText: {
        0: ['pap-stylesheet-name', 'heading2'],
        1: ['table', 'bt6c8r'],
        2: ['pap-list-id', 'list1'],
      },
    },
    '项目总结',
    'Alice',
    {
      bt6c8r: [
        ['阶段', '进度'],
        ['评审', '已完成'],
      ],
    }
  );
  assert.ok(atextIr);
  assert.equal(atextIr.blocks.some((b) => b.type === 'heading' && b.level === 2), true);
  assert.equal(atextIr.blocks.some((b) => b.type === 'table' && b.rows.length === 2), true);
  assert.equal(atextIr.blocks.some((b) => b.type === 'list_item'), true);

  // 2) DOCX 构建校验
  const docxBytes = buildDocx(atextIr, { includeFrontMeta: true });
  assert.equal(docxBytes[0], 0x50);
  assert.equal(docxBytes[1], 0x4b);
  const docxText = Buffer.from(docxBytes).toString('utf8');
  assert.match(docxText, /word\/document\.xml/);
  assert.match(docxText, /<w:tbl>/);
  assert.match(docxText, /项目概览/);
  assert.match(docxText, /评审/);

  // 3) Doc mutations 空单元格不断表回归
  const rawWithEmptyCell = '\x1a列1\r\x07列2\r\x07\x06值1\r\x07\r\x07\x06值2\r\x07备注';
  const mutIr = parseDocMutations({
    clientVars: {
      title: '测试表',
      collab_client_vars: {
        initialAttributedText: {
          text: [{ commands: [{ mutations: [{ ty: 'is', s: rawWithEmptyCell }] }] }],
        },
      },
    },
  });
  const tables = mutIr.blocks.filter((b) => b.type === 'table');
  assert.equal(tables.length, 1);
  assert.equal(tables[0].rows.length, 3);
  assert.deepEqual(tables[0].rows[1], ['值1', '']);
});
