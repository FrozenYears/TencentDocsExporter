/**
 * Tencent Docs Exporter v2.0.0 主入口
 * 兼容 docs.qq.com 与 doc.weixin.qq.com 全类型文档
 */

import { detectCurrentDocType, isDocumentPage } from './core/detector.js';
import { getConfig } from './core/config.js';
import { SCRIPT_VERSION, getPageWindow, log } from './core/env.js';
import { getFormatOptions } from './adapters/index.js';
import { runExport } from './exporters/index.js';
import { ExporterUI } from './ui/panel.js';

let uiInstance = null;

function registerMenuCommands() {
  try {
    // eslint-disable-next-line no-undef
    if (typeof GM_registerMenuCommand !== 'function') return;
    // eslint-disable-next-line no-undef
    GM_registerMenuCommand('一键导出当前文档 (推荐格式)', () => {
      if (!uiInstance) return;
      const fmt = getFormatOptions(detectCurrentDocType())[0]?.id || 'md';
      uiInstance.triggerExport(fmt);
    });
    // eslint-disable-next-line no-undef
    GM_registerMenuCommand('打开导出面板 / 设置', () => {
      uiInstance?.openPanel(false);
    });
  } catch (_) {}
}

function exposeConsoleApi() {
  const win = getPageWindow();
  /**
   * 控制台快捷 API，向后兼容 v1.x 的 exportTencentDoc()
   * @param {string} [format] 可选指定格式，如 'md' | 'xlsx' | 'csv' | 'html' | 'zip' | 'pdf' | 'json' | 'opml'
   */
  const fn = async (format) => {
    const docType = detectCurrentDocType();
    const targetFmt = format || getFormatOptions(docType)[0]?.id || 'md';
    if (uiInstance) {
      return uiInstance.triggerExport(targetFmt);
    }
    return runExport({
      docType,
      format: targetFmt,
      config: getConfig(),
    });
  };
  win.exportTencentDoc = fn;
  if (win !== window) window.exportTencentDoc = fn;
}

function watchSpaNavigation() {
  let lastUrl = window.location.href;
  const check = () => {
    if (window.location.href === lastUrl) return;
    lastUrl = window.location.href;
    if (isDocumentPage(lastUrl)) {
      if (!uiInstance) {
        uiInstance = new ExporterUI();
        uiInstance.mount();
      } else {
        uiInstance.setVisible(true);
        setTimeout(() => uiInstance.refreshDocType(), 800);
      }
    } else if (uiInstance) {
      uiInstance.setVisible(false);
    }
  };
  window.addEventListener('popstate', check);
  window.addEventListener('hashchange', check);
  setInterval(check, 2000);
}

function bootstrap() {
  if (!isDocumentPage()) {
    log('当前非文档编辑/浏览页，跳过挂载');
    return;
  }

  const mountNow = () => {
    if (!document.body) {
      setTimeout(mountNow, 300);
      return;
    }
    uiInstance = new ExporterUI();
    uiInstance.mount();
    registerMenuCommands();
    exposeConsoleApi();
    watchSpaNavigation();

    // 某些文档页面异步注入 clientVars，加载完成后自动刷新一次类型识别
    setTimeout(() => uiInstance?.refreshDocType(), 2500);
    setTimeout(() => uiInstance?.refreshDocType(), 6000);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountNow, { once: true });
  } else {
    mountNow();
  }

  log(`Tencent Docs Exporter v${SCRIPT_VERSION} 初始化完成 | 控制台可执行 exportTencentDoc()`);
}

bootstrap();
