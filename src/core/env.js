/**
 * 运行环境与通用工具模块
 * 兼容 Tampermonkey 沙箱 (unsafeWindow) 与普通页面上下文
 */

export const SCRIPT_VERSION = '2.0.0';
export const LOG_PREFIX = '[腾讯文档导出]';

/** 获取真实页面 window 对象，确保能访问 SpreadsheetApp / clientVars 等全局实例 */
export function getPageWindow() {
  try {
    // eslint-disable-next-line no-undef
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow) return unsafeWindow;
  } catch (_) {}
  return window;
}

export function log(msg, ...args) {
  console.log(`%c${LOG_PREFIX}%c ${msg}`, 'color:#07c160;font-weight:bold', 'color:inherit', ...args);
}

export function warn(msg, ...args) {
  console.warn(`${LOG_PREFIX} ${msg}`, ...args);
}

export function errorLog(msg, ...args) {
  console.error(`${LOG_PREFIX} ${msg}`, ...args);
}

/** 清理文件名中的非法字符 */
export function sanitizeFileName(name, fallback = '未命名文档') {
  const cleaned = String(name || '')
    .replace(/[\x00-\x1f<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return cleaned || fallback;
}

/** 从 Cookie 读取 XSRF Token (TOK) */
export function getXsrfToken() {
  try {
    const match = document.cookie.match(/(?:^|;\s*)TOK=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  } catch (_) {
    return '';
  }
}

/** 提取当前文档的核心标识参数（兼容 docs.qq.com 与 doc.weixin.qq.com，不强依赖 scode） */
export function extractDocParams() {
  const win = getPageWindow();
  const url = new URL(window.location.href);
  const params = url.searchParams;
  const pathParts = url.pathname.split('/').filter(Boolean);

  const cv = win.clientVars || {};
  const bcv = win.basicClientVars || {};
  const padInfo = bcv.docInfo?.padInfo || bcv.padData || {};

  // 路径末尾的短 ID（如 DYUFFSVJ3QXp0RVJp 或 e3_xxx），过滤掉 page/edit 等非 ID 段
  let pathId = '';
  for (let i = pathParts.length - 1; i >= 0; i--) {
    const seg = pathParts[i];
    if (!['page', 'edit', 'view', 'index', 'word', 'excel', 'ppt', 'wedoc'].includes(seg)) {
      pathId = seg;
      break;
    }
  }

  const scode = params.get('scode') || cv.scode || '';
  const urlDocId = params.get('docid') || params.get('id') || pathId || '';
  const localPadId = cv.localPadId || cv.padId || padInfo.padId || padInfo.localPadId || '';
  const domainId = cv.domainId || padInfo.domainId || '';
  const globalPadId =
    cv.globalPadId ||
    cv.collab_client_vars?.globalPadId ||
    (domainId && localPadId ? `${domainId}$${localPadId}` : '') ||
    '';

  const rawTitle =
    cv.padTitle ||
    cv.title ||
    padInfo.padTitle ||
    padInfo.title ||
    document.title.replace(/\s*[-–—]\s*(腾讯文档|企业微信文档|Tencent Docs).*$/i, '').replace(/^🐴\s*/, '') ||
    '未命名文档';

  const creator =
    cv.creatorNick ||
    cv.userName ||
    bcv.docInfo?.ownerInfo?.nickName ||
    bcv.userInfo?.nickName ||
    '未知';

  return {
    origin: url.origin,
    host: url.host,
    pathname: url.pathname,
    scode,
    urlDocId,
    docId: urlDocId || localPadId,
    localPadId,
    domainId,
    globalPadId,
    tab: params.get('tab') || params.get('pageId') || '',
    xsrf: getXsrfToken(),
    title: String(rawTitle).trim() || '未命名文档',
    creator: String(creator).trim() || '未知',
  };
}

/** 解压 Base64 编码的 zlib (deflate) 字符串，优先使用浏览器原生 DecompressionStream */
export async function inflateBase64Zlib(b64) {
  if (!b64) return '';
  let normalized = String(b64).replace(/-/g, '+').replace(/_/g, '/').trim();
  while (normalized.length % 4 !== 0) normalized += '=';
  const binStr = atob(normalized);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持 DecompressionStream，请升级浏览器');
  }

  // 依次尝试 deflate (含 zlib 头 78 9c) 与 deflate-raw
  for (const format of ['deflate', 'deflate-raw']) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const resp = new Response(ds.readable);
      return await resp.text();
    } catch (_) {
      // 尝试下一种格式
    }
  }
  throw new Error('zlib 数据解压失败');
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(text) {
  return String(text ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
