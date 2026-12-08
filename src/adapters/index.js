/**
 * 适配器注册表 & 每类文档支持的导出格式清单
 */

import { DOC_TYPES } from '../core/detector.js';
import { extractDoc } from './doc.js';
import { extractSmartCanvas } from './smartcanvas.js';
import { extractSheet } from './sheet.js';
import { extractSmartSheet } from './smartsheet.js';
import { extractSlide } from './slide.js';
import { extractBoard } from './board.js';
import { extractForm } from './form.js';
import { extractPdf } from './pdf.js';
import { extractMarkdown } from './markdown.js';
import { extractResume } from './resume.js';

/** 每种文档类型对应的推荐导出格式（第 0 项为默认一键导出格式） */
export const FORMAT_OPTIONS_BY_TYPE = {
  [DOC_TYPES.DOC]: [
    { id: 'docx', label: 'Word 文档 (.docx)', desc: '原生 Word 格式，完整保留标题、列表、表格与内嵌图片', badge: '原生' },
    { id: 'md', label: 'Markdown (.md)', desc: '保留标题、表格、代码块与图片链接', badge: '常用' },
    { id: 'zip', label: '离线图文包 (.zip)', desc: 'Markdown + 本地图片文件夹，离线可用' },
    { id: 'html', label: '网页文件 (.html)', desc: '内置清爽排版样式，可直接打印为 PDF' },
    { id: 'txt', label: '纯文本 (.txt)', desc: '去除格式符号的纯净正文' },
  ],
  [DOC_TYPES.SMARTCANVAS]: [
    { id: 'md', label: 'Markdown (.md)', desc: '保留块结构、列表与图片链接', badge: '推荐' },
    { id: 'docx', label: 'Word 文档 (.docx)', desc: '转换为原生 Word 文档，保留标题与表格' },
    { id: 'zip', label: '离线图文包 (.zip)', desc: 'Markdown + 本地图片打包' },
    { id: 'html', label: '网页文件 (.html)', desc: '内置排版样式，方便归档与打印' },
    { id: 'txt', label: '纯文本 (.txt)', desc: '纯净文字内容' },
  ],
  [DOC_TYPES.SHEET]: [
    { id: 'xlsx', label: 'Excel 工作簿 (.xlsx)', desc: '原生多工作表 + 合并单元格 + 列宽', badge: '推荐' },
    { id: 'csv', label: 'CSV 表格 (.csv / .zip)', desc: '单表直出 UTF-8 CSV，多表自动打包 ZIP' },
    { id: 'md', label: 'Markdown 表格 (.md)', desc: '将所有工作表转为 Markdown 表格' },
    { id: 'json', label: 'JSON 数据 (.json)', desc: '结构化工作表二维数组与元数据' },
  ],
  [DOC_TYPES.SMARTSHEET]: [
    { id: 'xlsx', label: 'Excel 工作簿 (.xlsx)', desc: '还原所有多维表子表与字段值', badge: '推荐' },
    { id: 'csv', label: 'CSV 表格 (.csv / .zip)', desc: '通用 CSV 格式，支持 Excel 直接打开' },
    { id: 'md', label: 'Markdown 表格 (.md)', desc: '将多维表转为 Markdown 表格' },
    { id: 'json', label: 'JSON 记录 (.json)', desc: '结构化字段名-值对象数组，便于程序处理' },
  ],
  [DOC_TYPES.SLIDE]: [
    { id: 'pptx', label: 'PowerPoint (.pptx)', desc: '原生 PPTX 演示文稿，按页还原标题与正文要点', badge: '原生' },
    { id: 'md', label: 'Markdown 大纲 (.md)', desc: '按页整理每页标题、要点、表格与配图', badge: '常用' },
    { id: 'html', label: 'HTML 演示讲义 (.html)', desc: '分页卡片排版，支持浏览器打印 PDF' },
    { id: 'txt', label: '纯文本 (.txt)', desc: '逐页纯文字提纲' },
    { id: 'json', label: 'JSON 结构 (.json)', desc: '完整分页文本与图片清单' },
  ],
  [DOC_TYPES.BOARD]: [
    { id: 'md', label: 'Markdown 大纲 (.md)', desc: '提取画布节点与层级结构', badge: '推荐' },
    { id: 'opml', label: 'OPML 导图 (.opml)', desc: '可导入 XMind / MindNode / 幕布等' },
    { id: 'svg', label: 'SVG 矢量图 (.svg)', desc: '导出当前画布矢量图形（如有）' },
    { id: 'json', label: 'JSON 节点 (.json)', desc: '完整节点、坐标与连线数据' },
  ],
  [DOC_TYPES.MIND]: [
    { id: 'md', label: 'Markdown 大纲 (.md)', desc: '标准层级缩进大纲', badge: '推荐' },
    { id: 'opml', label: 'OPML 导图 (.opml)', desc: '通用思维导图交换格式' },
    { id: 'svg', label: 'SVG 矢量图 (.svg)', desc: '导出当前导图矢量图形（如有）' },
    { id: 'json', label: 'JSON 树 (.json)', desc: '完整节点层级数据' },
  ],
  [DOC_TYPES.FLOWCHART]: [
    { id: 'md', label: 'Markdown + Mermaid (.md)', desc: '自动生成 Mermaid 流程图代码与节点清单', badge: '推荐' },
    { id: 'svg', label: 'SVG 矢量图 (.svg)', desc: '导出当前流程图矢量图形（如有）' },
    { id: 'json', label: 'JSON 图数据 (.json)', desc: '完整节点与有向连线关系' },
  ],
  [DOC_TYPES.FORM]: [
    { id: 'md', label: 'Markdown 问卷 (.md)', desc: '整理标题、说明与每道题及选项', badge: '推荐' },
    { id: 'docx', label: 'Word 问卷 (.docx)', desc: '导出原生 Word 问卷，方便打印分发' },
    { id: 'html', label: '网页问卷 (.html)', desc: '清爽排版，便于打印存档' },
    { id: 'json', label: 'JSON 配置 (.json)', desc: '收集表原始结构数据' },
  ],
  [DOC_TYPES.PDF]: [
    { id: 'pdf', label: '原始 PDF (.pdf)', desc: '无损提取原始 PDF 文件，绕过禁止下载', badge: '推荐' },
    { id: 'md', label: 'Markdown 文本 (.md)', desc: '逐页提取 PDF 内嵌文字' },
    { id: 'txt', label: '纯文本 (.txt)', desc: '逐页纯文字内容' },
  ],
  [DOC_TYPES.MARKDOWN]: [
    { id: 'md', label: '原始 Markdown (.md)', desc: '无损直出原始 Markdown 源码', badge: '推荐' },
    { id: 'docx', label: 'Word 文档 (.docx)', desc: '转换为原生 Word 文档' },
    { id: 'zip', label: '离线图文包 (.zip)', desc: 'Markdown + 本地图片打包' },
    { id: 'html', label: '网页文件 (.html)', desc: '渲染为可阅读 HTML 文档' },
  ],
  [DOC_TYPES.RESUME]: [
    { id: 'docx', label: 'Word 简历 (.docx)', desc: '原生 Word 文档，方便二次编辑与打印', badge: '原生' },
    { id: 'md', label: 'Markdown (.md)', desc: '结构化简历文本' },
    { id: 'html', label: '网页简历 (.html)', desc: '内置排版样式，可直接打印 PDF' },
    { id: 'json', label: 'JSON 数据 (.json)', desc: '原始简历数据' },
  ],
  [DOC_TYPES.UNKNOWN]: [
    { id: 'md', label: 'Markdown (.md)', desc: '通用页面文本提取' },
    { id: 'txt', label: '纯文本 (.txt)', desc: '通用纯文本提取' },
  ],
};

export function getFormatOptions(docType) {
  return FORMAT_OPTIONS_BY_TYPE[docType] || FORMAT_OPTIONS_BY_TYPE[DOC_TYPES.UNKNOWN];
}

export async function extractByDocType(docType, context = {}) {
  switch (docType) {
    case DOC_TYPES.DOC:
      return extractDoc(context);
    case DOC_TYPES.SMARTCANVAS:
      return extractSmartCanvas(context);
    case DOC_TYPES.SHEET:
      return extractSheet(context);
    case DOC_TYPES.SMARTSHEET:
      return extractSmartSheet(context);
    case DOC_TYPES.SLIDE:
      return extractSlide(context);
    case DOC_TYPES.BOARD:
    case DOC_TYPES.MIND:
    case DOC_TYPES.FLOWCHART:
      return extractBoard({ ...context, docType });
    case DOC_TYPES.FORM:
      return extractForm(context);
    case DOC_TYPES.PDF:
      return extractPdf(context);
    case DOC_TYPES.MARKDOWN:
      return extractMarkdown(context);
    case DOC_TYPES.RESUME:
      return extractResume(context);
    default:
      return extractDoc(context);
  }
}
