import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import { escapeHtml, escapeXml, inflateBase64Zlib, sanitizeFileName } from '../src/core/env.js';
import { buildXlsx } from '../src/core/xlsx.js';
import { buildDocx } from '../src/core/docx.js';
import { buildPptx } from '../src/core/pptx.js';
import { DOC_TYPES, detectDocTypeFromSignals, detectPlatform, isDocumentPage } from '../src/core/detector.js';
import { filterSmartSheetHeaders, parseSmartSheetPayload } from '../src/adapters/smartsheet.js';
import { parseSmartCanvasMemoryCache } from '../src/adapters/smartcanvas.js';
import { mergeRunsIntoLines, parseSlidePageData } from '../src/adapters/slide.js';
import { buildBoardTrees } from '../src/adapters/board.js';
import {
  exportSpreadsheetToCsv,
  renderSheetToCsv,
  renderSpreadsheetToJson,
  renderSpreadsheetToMarkdown,
  trimTextRows,
} from '../src/exporters/spreadsheet.js';
import { renderSlideToHtml, renderSlideToMarkdown, renderSlideToText } from '../src/exporters/slide.js';
import { renderMindBoardToMarkdown, renderMindBoardToOpml } from '../src/exporters/mindboard.js';

test('env 工具：文件名清洗、HTML/XML 转义与 URL-safe Base64 zlib 解压', async () => {
  assert.equal(sanitizeFileName('a/b:c*d?e"f<g>h|i'), 'a_b_c_d_e_f_g_h_i');
  assert.equal(sanitizeFileName('   '), '未命名文档');
  assert.equal(sanitizeFileName('x'.repeat(150)).length, 100);

  assert.equal(escapeHtml('<script>"a"&\'b\'</script>'), '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;');
  assert.equal(escapeXml('ok\x00\x07<&>'), 'ok&lt;&amp;&gt;');

  const sample = JSON.stringify({ hello: '世界', n: 42 });
  const deflated = zlib.deflateSync(Buffer.from(sample, 'utf8'));
  // 故意去掉末尾 padding 并转 url-safe 形式测试鲁棒性
  const urlSafeB64 = deflated.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const restored = await inflateBase64Zlib(urlSafeB64);
  assert.equal(restored, sample);

  await assert.rejects(() => inflateBase64Zlib('not_valid_zlib_data!!!'));
});

test('detector 平台与运行态兜底识别', () => {
  assert.equal(detectPlatform('docs.qq.com'), 'qqdocs');
  assert.equal(detectPlatform('doc.weixin.qq.com'), 'wecom');
  assert.equal(detectPlatform('example.com'), 'unknown');

  assert.equal(isDocumentPage('https://doc.weixin.qq.com/scenario/login.html'), false);
  assert.equal(isDocumentPage('https://docs.qq.com/desktop'), false);
  assert.equal(isDocumentPage('https://docs.qq.com/aio/DYWdoV2Z0U2psQVJp'), true);

  // /doc/ 路径下通过 padType 或全局对象精确区分 SmartCanvas 与传统 Doc
  assert.equal(detectDocTypeFromSignals({ pathname: '/doc/abc', padType: 'smartcanvas' }), DOC_TYPES.SMARTCANVAS);
  assert.equal(detectDocTypeFromSignals({ pathname: '/doc/abc', globals: { hasCoreEditor: true } }), DOC_TYPES.SMARTCANVAS);
  assert.equal(detectDocTypeFromSignals({ pathname: '/doc/abc', padType: 'doc' }), DOC_TYPES.DOC);
});

test('spreadsheet 裁剪与多格式导出：去除四周纯样式空行列、CSV 转义、多表 ZIP 去重', () => {
  // 模拟四周带有背景色但无文字的装饰边框（如 Quotation 报价单）
  const borderedEmpty = { value: null, text: '', style: { fill: '#fff2cc' } };
  const rows = [
    [borderedEmpty, borderedEmpty, borderedEmpty, borderedEmpty],
    [borderedEmpty, { value: '名称', text: '名称' }, { value: '备注', text: '备注' }, borderedEmpty],
    [borderedEmpty, { value: 'A, "B"\nC', text: 'A, "B"\nC' }, { value: 'ok|1', text: 'ok|1', hyperlink: 'https://a.com' }, borderedEmpty],
    [borderedEmpty, borderedEmpty, borderedEmpty, borderedEmpty],
  ];

  const trimmed = trimTextRows(rows);
  assert.equal(trimmed.length, 2);
  assert.equal(trimmed[0].length, 2);

  const csv = renderSheetToCsv({ rows });
  // 带 UTF-8 BOM，且四周无多余空逗号，包含 RFC4180 引号转义
  assert.equal(csv.startsWith('\ufeff'), true);
  assert.match(csv, /^\ufeff名称,备注\r\n"A, ""B""\nC",ok\|1\r\n$/);

  const md = renderSpreadsheetToMarkdown(
    { title: '报价', creator: 'Tester', sourceType: 'sheet', sheets: [{ id: '1', name: 'S1', rows }] },
    { includeFrontMeta: false }
  );
  assert.match(md, /\| 名称 \| 备注 \|/);
  assert.match(md, /\[ok\\\|1\]\(https:\/\/a\.com\)/);

  // 多工作表同名去重自动打 ZIP
  const multiCsv = exportSpreadsheetToCsv({
    title: '多表测试',
    sheets: [
      { name: '汇总', rows: [[{ text: 'a' }]] },
      { name: '汇总', rows: [[{ text: 'b' }]] },
    ],
  });
  assert.equal(multiCsv.isZip, true);
  const zipStr = Buffer.from(multiCsv.bytes).toString('utf8');
  assert.match(zipStr, /汇总\.csv/);
  assert.match(zipStr, /汇总_1\.csv/);

  // JSON 也裁剪掉四周空装饰行列
  const jsonObj = JSON.parse(
    renderSpreadsheetToJson({ title: '报价', creator: 'T', sourceType: 'sheet', sheets: [{ id: '1', name: 'S1', rows }] })
  );
  assert.equal(jsonObj.sheets[0].rows.length, 2);
});

test('XLSX 进阶边界：重名超长 Sheet 名清洗、冻结窗格、隐藏行列与合并单元格列宽保护', () => {
  const longTextInMerged = '这是一段非常非常长用于测试合并单元格不会把单一列撑爆的说明文字'.repeat(3);
  const bytes = buildXlsx(
    [
      {
        name: '超长工作表名:非法/字符?测试*超过三十一个字符会被安全截断并去重',
        frozenRows: 1,
        frozenCols: 2,
        showGridLines: false,
        hiddenRows: new Set([2]),
        hiddenCols: new Set([1]),
        rows: [
          [{ value: longTextInMerged, text: longTextInMerged }, null, null],
          [{ value: '短', text: '短' }, { value: 99, text: '99', formula: '=SUM(B1:B1)' }, null],
          [{ value: '隐藏行', text: '隐藏行' }, null, null],
        ],
        merges: [{ startRow: 0, endRow: 0, startCol: 0, endCol: 2 }],
      },
      {
        name: '超长工作表名:非法/字符?测试*超过三十一个字符会被安全截断并去重',
        rows: [[{ value: 'sheet2', text: 'sheet2' }]],
      },
    ],
    { preserveFormulas: false }
  );

  const xml = Buffer.from(bytes).toString('utf8');
  assert.match(xml, /showGridLines="0"/);
  assert.match(xml, /xSplit="2" ySplit="1" topLeftCell="C2"/);
  assert.match(xml, /<row r="3" hidden="1">/);
  assert.match(xml, /customWidth="1" hidden="1"/);
  // preserveFormulas=false 时不输出 <f> 而输出数值 99
  assert.doesNotMatch(xml, /<f>SUM/);
  assert.match(xml, /<v>99<\/v>/);
  // 重名工作表应存在去重后缀 _1
  assert.match(xml, /_1"/);
});

test('DOCX 进阶边界：待办列表、超链接关系、代码块与内嵌图片二进制打包', () => {
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const embeddedImages = new Map([
    ['https://img.example.com/ok.png', { bytes: fakePng, ext: 'png', width: 400, height: 200 }],
  ]);
  const ir = {
    title: '综合测试文档',
    creator: 'FrozenYears',
    blocks: [
      { type: 'list_item', ordered: false, checked: true, indent: 0, spans: [{ text: '已完成任务' }] },
      { type: 'list_item', ordered: false, checked: false, indent: 1, spans: [{ text: '待办子任务', link: 'https://github.com' }] },
      { type: 'code', lang: 'js', code: 'const a = 1 < 2 && 3 > 2;' },
      { type: 'blockquote', spans: [{ text: '引用说明' }] },
      { type: 'image', url: 'https://img.example.com/ok.png', alt: '示意图' },
      { type: 'image', url: 'https://img.example.com/missing.png', alt: '外链降级图' },
      { type: 'divider' },
    ],
  };

  const bytes = buildDocx(ir, { includeFrontMeta: true, embeddedImages });
  const text = Buffer.from(bytes).toString('utf8');
  assert.match(text, /word\/media\/image1\.png/);
  assert.match(text, /<w:hyperlink r:id="rIdLink/);
  assert.match(text, /Target="https:\/\/github\.com"/);
  assert.match(text, /☑ /);
  assert.match(text, /☐ /);
  assert.match(text, /\[图片: 外链降级图\]/);
});

test('Slide 导出器：去重默认页标题并完整输出表格、图片与备注', () => {
  const ir = {
    kind: 'slide',
    title: '季度汇报',
    creator: 'Alice',
    slides: [
      { index: 1, title: '第 1 页', texts: ['要点 A'], notes: '开场白', images: [], tables: [] },
      {
        index: 2,
        title: '核心指标',
        texts: ['DAU +30%'],
        notes: '',
        images: [{ url: 'https://img.test/chart.png', alt: '图表' }],
        tables: [[['指标', '数值'], ['留存', '65%']]],
      },
    ],
  };
  const md = renderSlideToMarkdown(ir, { includeFrontMeta: false });
  assert.match(md, /## 第 1 页\n/);
  assert.doesNotMatch(md, /第 1 页：第 1 页/);
  assert.match(md, /## 第 2 页：核心指标/);
  assert.match(md, /\| 留存 \| 65% \|/);
  assert.match(md, /演讲者备注：开场白/);

  const html = renderSlideToHtml(ir);
  assert.match(html, /<h2>核心指标<\/h2>/);
  const txt = renderSlideToText(ir);
  assert.match(txt, /\[备注\] 开场白/);
});

test('Board/Flowchart 防环保护与 Mermaid 特殊引号转义', () => {
  const built = buildBoardTrees([
    { id: 'n1', type: 'rect', text: '节点 "A"' },
    { id: 'n2', type: 'rect', text: '节点 B' },
    { id: 'e1', type: 'connector', source: 'n1', target: 'n2', text: '步骤 "1"' },
    { id: 'e2', type: 'connector', source: 'n2', target: 'n1', text: '回环' },
  ]);
  // 即使存在 A <-> B 环路也不会栈溢出，且仍能建树或保留完整节点与边
  assert.equal(built.nodes.length, 2);
  assert.equal(built.edges.length, 2);

  const md = renderMindBoardToMarkdown(
    { title: '环路流程', creator: 'T', pages: [{ id: 'p1', name: 'P1', ...built }] },
    { includeFrontMeta: false }
  );
  assert.match(md, /N_n1\["节点 'A'"\] -->\|"步骤 '1'"\| N_n2\["节点 B"\]/);

  const opml = renderMindBoardToOpml({ title: '导图 & 测试', pages: [{ id: 'p1', name: 'P1', ...built }] });
  assert.match(opml, /<title>导图 &amp; 测试<\/title>/);
});

test('SmartSheet 全字段类型解析：日期时间戳、复选框、数字、多选与补齐缺失列', () => {
  const payload = JSON.stringify([
    [
      {
        t: 3005,
        c: {
          k1: 'S1',
          k3: {
            k3: {
              f_date: { k30: '截止日期', k31: 4 },
              f_bool: { k30: '是否完成', k31: 8 },
              f_num: { k30: '工时', k31: 2 },
              f_extra: { k30: '隐藏补齐列', k31: 1 },
            },
            k4: [{ k1: { k1: ['r1'], k2: ['f_date', 'f_bool', 'f_num'] } }],
            k5: {},
          },
        },
      },
      {
        t: 3028,
        c: {
          k1: 'S1',
          k2: {
            k1: {
              r1: {
                k1: {
                  f_date: { k1: 1767225600000 }, // 2026-01-01
                  f_bool: { k1: true },
                  f_num: { k1: '12.5' },
                  f_extra: '补齐值',
                },
              },
            },
          },
        },
      },
    ],
  ]);

  const sheet = parseSmartSheetPayload(payload, '任务表');
  assert.deepEqual(
    sheet.rows[0].map((c) => c.text),
    ['截止日期', '是否完成', '工时', '隐藏补齐列']
  );
  assert.equal(sheet.rows[1][0].text, '2026-01-01');
  assert.equal(sheet.rows[1][1].text, '是');
  assert.equal(sheet.rows[1][2].value, 12.5);
  assert.equal(sheet.rows[1][3].text, '补齐值');
});

test('SmartCanvas memoryCache 解析：剥离 block: 前缀并还原 props.title 与嵌套子节点', () => {
  const fakeCache = new Map([
    [
      'block:page1',
      {
        value: {
          id: 'page1',
          type: 'page',
          props: { title: [['产品设计文档']] },
          children: ['blk_h2', 'blk_p1', 'blk_todo'],
        },
      },
    ],
    [
      'block:blk_h2',
      {
        value: {
          id: 'blk_h2',
          type: 'heading2',
          props: { title: [['一、背景']] },
        },
      },
    ],
    [
      'block:blk_p1',
      {
        value: {
          id: 'blk_p1',
          type: 'text',
          props: { title: [['支持 ', []], ['加粗', [['b']]], [' 样式']] },
        },
      },
    ],
    [
      'block:blk_todo',
      {
        value: {
          id: 'blk_todo',
          type: 'todo',
          props: { title: [['完成测试']], checked: true },
        },
      },
    ],
  ]);

  const ir = parseSmartCanvasMemoryCache({ getCache: () => fakeCache }, { title: '未命名文档', creator: 'Tester' });
  assert.ok(ir);
  assert.equal(ir.title, '产品设计文档');
  assert.equal(ir.blocks.length, 3);
  assert.equal(ir.blocks[0].type, 'heading');
  assert.equal(ir.blocks[1].spans[1].bold, true);
  assert.equal(ir.blocks[2].checked, true);
});

test('Slide 渲染树同行拼接、折行标题合并与原生 PPTX Schema 校验', () => {
  const pageData = {
    width: 1920,
    height: 1080,
    items: {
      children: [
        { type: 'Text', content: '第一页：腾讯文档导出', font: 'normal 400 120px "Microsoft YaHei"', transform: { tx: 360, ty: 387 } },
        { type: 'Text', content: 'v2.0 ', font: 'normal 400 120px "Calibri"', transform: { tx: 703, ty: 516 } },
        { type: 'Text', content: '汇报', font: 'normal 400 120px "Microsoft YaHei"', transform: { tx: 977, ty: 516 } },
        { type: 'Text', content: '核心亮点：高保真还原', font: 'normal 400 48px "Microsoft YaHei"', transform: { tx: 576, ty: 614 } },
      ],
    },
  };

  const merged = mergeRunsIntoLines([
    { text: 'v2.0 ', fontSize: 120, tx: 703, ty: 516 },
    { text: '汇报', fontSize: 120, tx: 977, ty: 516 },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].text, 'v2.0 汇报');

  const slide = parseSlidePageData(pageData, 1);
  assert.equal(slide.title, '第一页：腾讯文档导出 v2.0 汇报');
  assert.deepEqual(slide.texts, ['核心亮点：高保真还原']);

  // 验证 buildPptx 满足 Office DrawingML fmtScheme 3-item 校验且无空 buChar
  const pptxBytes = buildPptx({ title: '测试PPT', slides: [slide, { index: 2, title: '空要点页', texts: [] }] });
  assert.equal(pptxBytes[0], 0x50);
  assert.equal(pptxBytes[1], 0x4b);
  const xml = Buffer.from(pptxBytes).toString('utf8');
  assert.match(xml, /ppt\/slides\/slide1\.xml/);
  assert.match(xml, /ppt\/slides\/slide2\.xml/);
  assert.doesNotMatch(xml, /<a:buChar char=""\/>/);
  assert.equal((xml.match(/<a:effectStyle>/g) || []).length, 3);
});

test('SmartSheet 真实单元格信封回归：过滤仪表盘标签、全字段解包且零 UID 泄漏', () => {
  const filtered = filterSmartSheetHeaders([
    { id: 't1', name: '需求表', type: 'smartsheet', hidden: false },
    { id: 'db1', name: '数据总览', type: 'dashboard', hidden: false },
    { id: 'fm1', name: '收集表', type: 'form', hidden: false },
    { id: 't2', name: '隐藏表', type: 'smartsheet', hidden: true },
  ]);
  assert.deepEqual(
    filtered.map((h) => h.id),
    ['t1']
  );

  const payload = JSON.stringify([
    [
      {
        t: 3005,
        c: {
          k1: 'tixEDK',
          k3: {
            k3: {
              f_auto: { k30: '需求编号', k31: 25 },
              f_text: { k30: '需求名称', k31: 1 },
              f_date: { k30: '提交时间', k31: 4, k4: { k1: 'yyyy-mm-dd' } },
              f_img: { k30: '参考图片', k31: 5 },
              f_url: { k30: '参考案例', k31: 8 },
              f_multi: { k30: '目标受众', k31: 9, k9: { k3: [{ k1: 'o1', k2: '新用户' }, { k1: 'o2', k2: '老用户' }] } },
              f_prog: { k30: '实际进度', k31: 14, k14: { k1: 0 } },
              f_phone: { k30: '联系电话', k31: 15 },
              f_email: { k30: '邮箱', k31: 16 },
              f_single: { k30: '所属部门', k31: 17, k17: { k3: [{ k1: 'd1', k2: '运营部' }] } },
              f_rel: { k30: '关联需求', k31: 18 },
              f_formula: { k30: '是否延期', k31: 19 },
              f_lookup: { k30: '需求查找', k31: 20 },
            },
            k4: [
              {
                k1: {
                  k1: ['r1'],
                  k2: [
                    'f_auto', 'f_text', 'f_date', 'f_img', 'f_url', 'f_multi',
                    'f_prog', 'f_phone', 'f_email', 'f_single', 'f_rel', 'f_formula', 'f_lookup',
                  ],
                },
              },
            ],
            k5: {},
          },
        },
      },
      {
        t: 3028,
        c: {
          k1: 'tixEDK',
          k2: {
            k1: {
              r1: {
                k1: {
                  f_auto: { k25: { k1: '1', k2: 'REQ-20260410-0001', k3: 'DA01' }, k30: 25, k31: '144115355578352218', k32: '1796727939643' },
                  f_text: { k1: [{ k1: 'text', k2: 'APP' }, { k1: 'text', k2: '改版' }], k30: 1, k31: '144115355578352218', k32: '1796727939643' },
                  f_date: { k4: '1767225600000', k30: 4, k31: '144115355578352218', k32: '1796727939643' },
                  f_img: { k30: 5, k31: '144115355578352218', k32: '1796727939643' },
                  f_url: { k8: [{ k1: 'url', k2: '参考海报', k3: 'https://behance.net/1' }], k30: 8, k31: '144115355578352218', k32: '1796727939643' },
                  f_multi: { k9: ['o1', 'o2'], k30: 9, k31: '144115355578352218', k32: '1796727939643' },
                  f_prog: { k14: 45, k30: 14, k31: '144115355578352218', k32: '1796727939643' },
                  f_phone: { k15: '13911223344', k30: 15, k31: '144115355578352218', k32: '1796727939643' },
                  f_email: { k16: 'a@b.com', k30: 16, k31: '144115355578352218', k32: '1796727939643' },
                  f_single: { k17: ['d1'], k30: 17, k31: '144115355578352218', k32: '1796727939643' },
                  f_rel: {
                    k18: ['r0'],
                    k30: 18,
                    k31: '144115355578352218',
                    k32: '1796727939643',
                    k36: { k1: JSON.stringify({ sourceType: 18, data: [{ text: 'REQ-0001' }] }), k2: false },
                  },
                  f_formula: {
                    k19: '',
                    k30: 19,
                    k31: '144115355578352218',
                    k32: '1796727939643',
                    k36: { k1: JSON.stringify({ sourceType: 19, data: [{ text: '正常' }] }), k2: false },
                  },
                  f_lookup: {
                    k20: null,
                    k30: 20,
                    k31: '144115355578352218',
                    k32: '1796727939643',
                    k36: { k1: JSON.stringify({ sourceType: 20, data: [{ text: '618海报' }] }), k2: false },
                  },
                },
              },
            },
          },
        },
      },
    ],
  ]);

  const sheet = parseSmartSheetPayload(payload, '设计需求');
  const row = sheet.rows[1];
  assert.equal(row[0].text, 'REQ-20260410-0001');
  assert.equal(row[1].text, 'APP改版');
  assert.equal(row[2].text, '2026-01-01');
  assert.equal(row[3], null); // 空图片单元格绝不泄漏 UID/时间戳
  assert.equal(row[4].text, '参考海报');
  assert.equal(row[4].hyperlink, 'https://behance.net/1');
  assert.equal(row[5].text, '新用户, 老用户');
  assert.equal(row[6].text, '45%');
  assert.equal(row[6].value, 0.45);
  assert.equal(row[6].style.numFmt, '0%');
  assert.equal(row[7].text, '13911223344');
  assert.equal(row[8].text, 'a@b.com');
  assert.equal(row[9].text, '运营部');
  assert.equal(row[10].text, 'REQ-0001');
  assert.equal(row[11].text, '正常');
  assert.equal(row[12].text, '618海报');

  const md = renderSpreadsheetToMarkdown({ title: '测试', creator: 'T', sourceType: 'smartsheet', sheets: [sheet] }, { includeFrontMeta: false });
  assert.doesNotMatch(md, /144115355578352218/);
  assert.doesNotMatch(md, /1796727939643/);
  assert.match(md, /\[参考海报\]\(https:\/\/behance\.net\/1\)/);
});
