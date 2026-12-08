/**
 * 腾讯文档 & 企业微信文档全类型识别器
 * 综合 URL 路由、clientVars.padType 与页面运行态全局实例进行高精度判断
 */

import { getPageWindow } from './env.js';

export const DOC_TYPES = {
  DOC: 'doc',
  SMARTCANVAS: 'smartcanvas',
  SHEET: 'sheet',
  SMARTSHEET: 'smartsheet',
  SLIDE: 'slide',
  BOARD: 'board',
  MIND: 'mind',
  FLOWCHART: 'flowchart',
  FORM: 'form',
  PDF: 'pdf',
  MARKDOWN: 'markdown',
  RESUME: 'resume',
  UNKNOWN: 'unknown',
};

export const DOC_TYPE_META = {
  [DOC_TYPES.DOC]: { label: '在线文档', icon: '📄', badge: 'DOC' },
  [DOC_TYPES.SMARTCANVAS]: { label: '智能文档', icon: '✨', badge: 'AIO' },
  [DOC_TYPES.SHEET]: { label: '在线表格', icon: '📊', badge: 'SHEET' },
  [DOC_TYPES.SMARTSHEET]: { label: '智能表格', icon: '🗂️', badge: 'SMART' },
  [DOC_TYPES.SLIDE]: { label: '幻灯片', icon: '📽️', badge: 'SLIDE' },
  [DOC_TYPES.BOARD]: { label: '白板', icon: '🎨', badge: 'BOARD' },
  [DOC_TYPES.MIND]: { label: '思维导图', icon: '🧠', badge: 'MIND' },
  [DOC_TYPES.FLOWCHART]: { label: '流程图', icon: '🔀', badge: 'FLOW' },
  [DOC_TYPES.FORM]: { label: '收集表', icon: '📋', badge: 'FORM' },
  [DOC_TYPES.PDF]: { label: 'PDF 文档', icon: '📕', badge: 'PDF' },
  [DOC_TYPES.MARKDOWN]: { label: 'Markdown', icon: '📝', badge: 'MD' },
  [DOC_TYPES.RESUME]: { label: '在线简历', icon: '👤', badge: 'RESUME' },
  [DOC_TYPES.UNKNOWN]: { label: '未知文档', icon: '📁', badge: 'DOC' },
};

/** 排除非文档的首页/后台路径 */
export function isDocumentPage(urlStr = window.location.href) {
  try {
    const u = new URL(urlStr);
    const p = u.pathname.toLowerCase();
    // 排除企业微信首页 /doc/wedoc/index 等
    if (p === '/doc/wedoc/index' || p.startsWith('/doc/wedoc/') || p.startsWith('/desktop') || p.startsWith('/scenario/')) {
      return false;
    }
    return /^\/(doc|sheet|slide|aio|smartcanvas|smartsheet|board|mind|flowchart|form|forms|formcol|pdf|markdown|resume|txdoc)\b/.test(p);
  } catch (_) {
    return false;
  }
}

/** 识别平台来源 */
export function detectPlatform(host = window.location.host) {
  if (host.includes('doc.weixin.qq.com')) return 'wecom';
  if (host.includes('docs.qq.com')) return 'qqdocs';
  return 'unknown';
}

/**
 * 识别当前文档类型（纯函数部分便于单元测试）
 */
export function detectDocTypeFromSignals({ pathname = '', padType = '', globals = {} }) {
  const p = String(pathname).toLowerCase();
  const pt = String(padType).toLowerCase();

  // 1. 强信号：明确路径前缀优先
  if (p.startsWith('/smartsheet')) return DOC_TYPES.SMARTSHEET;
  if (p.startsWith('/aio') || p.startsWith('/smartcanvas')) return DOC_TYPES.SMARTCANVAS;
  if (p.startsWith('/sheet') || p.startsWith('/txdoc/excel')) return DOC_TYPES.SHEET;
  if (p.startsWith('/slide') || p.startsWith('/txdoc/ppt')) return DOC_TYPES.SLIDE;
  if (p.startsWith('/mind')) return DOC_TYPES.MIND;
  if (p.startsWith('/flowchart')) return DOC_TYPES.FLOWCHART;
  if (p.startsWith('/board')) return DOC_TYPES.BOARD;
  if (p.startsWith('/form') || p.startsWith('/forms') || p.startsWith('/formcol')) return DOC_TYPES.FORM;
  if (p.startsWith('/pdf')) return DOC_TYPES.PDF;
  if (p.startsWith('/markdown')) return DOC_TYPES.MARKDOWN;
  if (p.startsWith('/resume')) return DOC_TYPES.RESUME;
  if (p.startsWith('/txdoc/word')) return DOC_TYPES.DOC;

  // 2. 结合 clientVars.padType（注意部分新版 /doc/ 实际可能是 smartcanvas 或 doc）
  if (pt === 'smartsheet') return DOC_TYPES.SMARTSHEET;
  if (pt === 'smartcanvas' || pt === 'aio') return DOC_TYPES.SMARTCANVAS;
  if (pt === 'sheet') return DOC_TYPES.SHEET;
  if (pt === 'slide' || pt === 'ppt') return DOC_TYPES.SLIDE;
  if (pt === 'mind') return DOC_TYPES.MIND;
  if (pt === 'flowchart') return DOC_TYPES.FLOWCHART;
  if (pt === 'board' || pt === 'smartwhiteboard') return DOC_TYPES.BOARD;
  if (pt === 'form') return DOC_TYPES.FORM;
  if (pt === 'pdf') return DOC_TYPES.PDF;
  if (pt === 'markdown') return DOC_TYPES.MARKDOWN;
  if (pt === 'resume') return DOC_TYPES.RESUME;

  // 3. 页面运行态全局对象兜底
  if (globals.hasCoreEditor || globals.hasSmartCanvasApp) return DOC_TYPES.SMARTCANVAS;
  if (globals.hasSmartSheet) return DOC_TYPES.SMARTSHEET;
  if (globals.hasSpreadsheetApp) return DOC_TYPES.SHEET;
  if (globals.hasPdfViewer) return DOC_TYPES.PDF;
  if (globals.hasMarkdownDB) return DOC_TYPES.MARKDOWN;
  if (globals.hasBoard) return DOC_TYPES.BOARD;
  if (globals.hasSlideRenderData) return DOC_TYPES.SLIDE;

  if (p.startsWith('/doc') || pt === 'doc') return DOC_TYPES.DOC;
  return DOC_TYPES.UNKNOWN;
}

/** 识别当前页面的文档类型 */
export function detectCurrentDocType() {
  const win = getPageWindow();
  const cv = win.clientVars || {};
  const bcv = win.basicClientVars || {};
  const padType = cv.padType || cv.collab_client_vars?.padType || bcv.docInfo?.padInfo?.padType || bcv.padType || '';

  return detectDocTypeFromSignals({
    pathname: window.location.pathname,
    padType,
    globals: {
      hasCoreEditor: Boolean(win.__coreEditor),
      hasSmartCanvasApp: Boolean(win.SmartCanvasApp),
      hasSmartSheet: Boolean(win.ContainerApp?.containerSdk?.smartSheetSdk),
      hasSpreadsheetApp: Boolean(win.SpreadsheetApp),
      hasPdfViewer: Boolean(win.PDFViewerApplication),
      hasMarkdownDB: Boolean(win.MarkdownDB),
      hasBoard: Boolean(win.__board),
      hasSlideRenderData: Boolean(win.renderData?.slideRenderData),
    },
  });
}
