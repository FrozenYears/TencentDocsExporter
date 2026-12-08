/**
 * 下载、剪贴板与防盗链二进制资产抓取
 */

import { log, warn } from './env.js';

/** 触发浏览器下载 Blob */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
  log(`下载完成: ${filename} (${(blob.size / 1024).toFixed(1)} KB)`);
}

/** 触发文本文件下载 */
export function downloadText(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  downloadBlob(blob, filename);
}

/** 复制文本到剪贴板（内置 1.5s 超时防浏览器权限挂起 + execCommand 降级） */
export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, reject) => setTimeout(() => reject(new Error('clipboard timeout')), 1500)),
      ]);
      return true;
    } catch (_) {
      // 超时或无权限时降级到 execCommand
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  try {
    return document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
}

/** 根据 Content-Type 或 URL 猜测图片扩展名 */
export function guessImageExt(url, contentType = '') {
  const ct = String(contentType).toLowerCase();
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('svg')) return 'svg';
  if (ct.includes('bmp')) return 'bmp';
  if (ct.includes('png')) return 'png';

  const mType = String(url).match(/type=image\/([a-z0-9]+)/i);
  if (mType) return mType[1].toLowerCase() === 'jpeg' ? 'jpg' : mType[1].toLowerCase();

  const mExt = String(url).match(/\.(png|jpe?g|gif|webp|svg|bmp)(?:\?|#|$)/i);
  if (mExt) return mExt[1].toLowerCase() === 'jpeg' ? 'jpg' : mExt[1].toLowerCase();

  return 'png';
}

/**
 * 抓取远程图片/二进制资源（自动处理防盗链与跨域）
 * 优先 fetch，跨域失败时自动降级 GM_xmlhttpRequest
 * @returns {Promise<{ bytes: Uint8Array, contentType: string } | null>}
 */
export async function fetchBinaryAsset(url) {
  if (!url) return null;

  // Data URL 直接解码
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;,]+)?(;base64)?,(.*)$/);
    if (!match) return null;
    const contentType = match[1] || 'application/octet-stream';
    if (match[2]) {
      const bin = atob(match[3]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, contentType };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(match[3])), contentType };
  }

  // 1. 优先尝试 GM_xmlhttpRequest（不受 CORS 限制，且可自定义 Referer）
  try {
    // eslint-disable-next-line no-undef
    if (typeof GM_xmlhttpRequest === 'function') {
      const gmRes = await new Promise((resolve, reject) => {
        // eslint-disable-next-line no-undef
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          responseType: 'arraybuffer',
          headers: {
            Referer: `${window.location.origin}/`,
          },
          timeout: 15000,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300 && res.response) {
              const ctMatch = (res.responseHeaders || '').match(/content-type:\s*([^\r\n;]+)/i);
              resolve({
                bytes: new Uint8Array(res.response),
                contentType: ctMatch ? ctMatch[1].trim() : '',
              });
            } else {
              reject(new Error(`HTTP ${res.status}`));
            }
          },
          onerror: () => reject(new Error('GM_xmlhttpRequest network error')),
          ontimeout: () => reject(new Error('GM_xmlhttpRequest timeout')),
        });
      });
      if (gmRes && gmRes.bytes.length > 0) return gmRes;
    }
  } catch (e) {
    warn(`GM_xmlhttpRequest 获取资源失败，尝试 fetch 降级: ${url}`, e.message);
  }

  // 2. 降级 fetch
  try {
    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      contentType: resp.headers.get('content-type') || '',
    };
  } catch (e) {
    warn(`fetch 获取资源失败: ${url}`, e.message);
    return null;
  }
}
