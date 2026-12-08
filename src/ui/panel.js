/**
 * 产品级悬浮导出 UI（Shadow DOM 强隔离 + 原生 Popover / 键盘导航 + 可视化设置抽屉 + 非阻塞 Toast）
 */

import { DOC_TYPE_META, detectCurrentDocType } from '../core/detector.js';
import { getConfig, onConfigChange, resetConfig, updateConfig } from '../core/config.js';
import { SCRIPT_VERSION, errorLog, log } from '../core/env.js';
import { getFormatOptions } from '../adapters/index.js';
import { runExport } from '../exporters/index.js';
import { PANEL_STYLES } from './styles.js';

const HOST_ID = 'tde-root-host';

export class ExporterUI {
  constructor() {
    this.host = null;
    this.shadow = null;
    this.docType = detectCurrentDocType();
    this.activeTab = 'export'; // 'export' | 'settings'
    this.busy = false;
    this.toastTimer = null;
    this.supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    this.panelOpen = false;
  }

  mount() {
    if (document.getElementById(HOST_ID)) return;

    const cfg = getConfig();
    this.host = document.createElement('div');
    this.host.id = HOST_ID;
    this.applyHostAttributes(cfg);

    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = PANEL_STYLES;
    this.shadow.appendChild(style);

    this.wrap = document.createElement('div');
    this.wrap.className = 'tde-wrap';
    this.shadow.appendChild(this.wrap);

    // Toast 容器
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'tde-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.wrap.appendChild(this.toastEl);

    // 悬浮组合胶囊
    this.fabEl = document.createElement('div');
    this.fabEl.className = 'tde-fab';

    this.quickBtn = document.createElement('button');
    this.quickBtn.type = 'button';
    this.quickBtn.className = 'tde-quick-btn';
    this.quickBtn.addEventListener('click', () => {
      const formats = getFormatOptions(this.docType);
      this.triggerExport(formats[0]?.id || 'md');
    });

    this.menuBtn = document.createElement('button');
    this.menuBtn.type = 'button';
    this.menuBtn.className = 'tde-menu-btn';
    this.menuBtn.id = 'tde-menu-trigger';
    this.menuBtn.setAttribute('aria-haspopup', 'menu');
    this.menuBtn.setAttribute('aria-expanded', 'false');
    this.menuBtn.setAttribute('aria-label', '选择导出格式与设置');
    this.menuBtn.title = '选择导出格式 / 设置';
    this.menuBtn.textContent = '▾';

    this.fabEl.appendChild(this.quickBtn);
    this.fabEl.appendChild(this.menuBtn);
    this.wrap.appendChild(this.fabEl);

    // 紧跟触发器之后的 Popover 面板
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'tde-panel';
    this.panelEl.id = 'tde-export-panel';
    if (this.supportsPopover) {
      this.panelEl.setAttribute('popover', 'auto');
    }
    this.wrap.appendChild(this.panelEl);

    this.bindMenuInteractions();
    this.renderQuickButton();
    this.renderPanel();

    onConfigChange((newCfg) => {
      this.applyHostAttributes(newCfg);
      if (this.activeTab === 'settings') this.renderPanel();
    });

    document.body.appendChild(this.host);
    log(`UI 已挂载 (文档类型: ${this.docType}, v${SCRIPT_VERSION})`);
  }

  applyHostAttributes(cfg) {
    if (!this.host) return;
    this.host.setAttribute('data-pos', cfg.buttonPosition || 'bottom-right');
    if (cfg.theme === 'light' || cfg.theme === 'dark') {
      this.host.setAttribute('data-theme', cfg.theme);
    } else {
      this.host.removeAttribute('data-theme');
    }
  }

  refreshDocType() {
    const next = detectCurrentDocType();
    if (next !== this.docType) {
      this.docType = next;
      this.renderQuickButton();
      this.renderPanel();
      log(`文档类型已更新为: ${this.docType}`);
    }
  }

  positionPopoverNearTrigger() {
    if (!this.supportsPopover) return;
    const rect = this.fabEl.getBoundingClientRect();
    // 优先使用面板实际渲染尺寸，使菜单严格贴合悬浮胶囊 10px
    const measuredW = this.panelEl.offsetWidth || 304;
    const measuredH = this.panelEl.offsetHeight || 360;
    const panelW = Math.min(measuredW, window.innerWidth - 24);
    const panelH = Math.min(measuredH, window.innerHeight - 90);
    const pos = getConfig().buttonPosition || 'bottom-right';

    let left = pos.includes('left') ? rect.left : rect.right - panelW;
    left = Math.max(12, Math.min(window.innerWidth - panelW - 12, left));

    let top;
    if (pos.startsWith('top')) {
      top = rect.bottom + 10;
      if (top + panelH > window.innerHeight - 12) top = Math.max(12, rect.top - panelH - 10);
    } else {
      top = rect.top - panelH - 10;
      if (top < 12) top = Math.min(window.innerHeight - panelH - 12, rect.bottom + 10);
    }

    this.panelEl.style.left = `${Math.round(left)}px`;
    this.panelEl.style.top = `${Math.round(Math.max(12, top))}px`;
  }

  openPanel(focusFirst = false) {
    this.refreshDocType();
    if (this.supportsPopover) {
      try {
        this.panelEl.showPopover();
      } catch (_) {}
      this.positionPopoverNearTrigger();
    } else {
      this.panelEl.classList.add('is-open');
      this.panelOpen = true;
      this.menuBtn.setAttribute('aria-expanded', 'true');
    }
    if (focusFirst) {
      const firstItem = this.panelEl.querySelector('.tde-item:not(:disabled)');
      firstItem?.focus({ preventScroll: true });
    }
  }

  closePanel(restoreFocus = false) {
    if (this.supportsPopover) {
      try {
        if (this.panelEl.matches(':popover-open')) this.panelEl.hidePopover();
      } catch (_) {}
    } else {
      this.panelEl.classList.remove('is-open');
      this.panelOpen = false;
      this.menuBtn.setAttribute('aria-expanded', 'false');
    }
    if (restoreFocus) {
      this.menuBtn.focus({ preventScroll: true });
    }
  }

  isPanelOpen() {
    if (this.supportsPopover) {
      try { return this.panelEl.matches(':popover-open'); } catch (_) { return false; }
    }
    return this.panelOpen;
  }

  bindMenuInteractions() {
    this.menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.isPanelOpen()) this.closePanel();
      else this.openPanel(false);
    });

    this.menuBtn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.openPanel(true);
      }
    });

    if (this.supportsPopover) {
      this.panelEl.addEventListener('toggle', (e) => {
        const opened = e.newState === 'open';
        this.menuBtn.setAttribute('aria-expanded', opened ? 'true' : 'false');
        if (opened) this.positionPopoverNearTrigger();
      });
    } else {
      // 无原生 popover 时点击外部关闭
      document.addEventListener('click', (e) => {
        if (this.panelOpen && !e.composedPath().includes(this.host)) {
          this.closePanel();
        }
      });
    }

    // 键盘导航（Esc 关闭并恢复焦点，Up/Down/Home/End 在菜单项间移动）
    this.panelEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closePanel(true);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [...this.panelEl.querySelectorAll('.tde-item:not(:disabled)')];
      if (items.length === 0) return;
      const cur = items.indexOf(this.shadow.activeElement);
      if (cur < 0) return;
      e.preventDefault();
      let next = 0;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      else next = (cur + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      items[next].focus({ preventScroll: true });
    });
  }

  renderQuickButton() {
    const meta = DOC_TYPE_META[this.docType] || DOC_TYPE_META.unknown;
    const defaultFmt = getFormatOptions(this.docType)[0];
    const fmtUpper = (defaultFmt?.id || 'MD').toUpperCase();

    if (this.busy) {
      this.quickBtn.disabled = true;
      this.quickBtn.innerHTML = `<span>⏳</span><span>导出中...</span>`;
      return;
    }

    this.quickBtn.disabled = false;
    this.quickBtn.title = `一键导出当前${meta.label}为 ${defaultFmt?.label || fmtUpper}`;
    this.quickBtn.innerHTML = `<span>${meta.icon}</span><span>导出 ${fmtUpper}</span><span class="tde-badge">${meta.badge}</span>`;
  }

  renderPanel() {
    const meta = DOC_TYPE_META[this.docType] || DOC_TYPE_META.unknown;
    const formats = getFormatOptions(this.docType);
    const cfg = getConfig();
    const supportsFocusGroup = 'focusGroup' in HTMLElement.prototype;

    this.panelEl.innerHTML = '';

    // 顶部栏
    const header = document.createElement('div');
    header.className = 'tde-header';
    header.innerHTML = `
      <div>
        <div class="tde-header-title">${meta.icon} ${meta.label}导出</div>
        <div class="tde-header-sub">Tencent Docs Exporter v${SCRIPT_VERSION}</div>
      </div>
      <div class="tde-tabs" role="tablist">
        <button type="button" class="tde-tab ${this.activeTab === 'export' ? 'is-active' : ''}" data-tab="export">导出</button>
        <button type="button" class="tde-tab ${this.activeTab === 'settings' ? 'is-active' : ''}" data-tab="settings">设置</button>
      </div>
    `;
    header.querySelectorAll('.tde-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.renderPanel();
        if (this.isPanelOpen()) this.positionPopoverNearTrigger();
      });
    });
    this.panelEl.appendChild(header);

    if (this.activeTab === 'export') {
      const sec = document.createElement('div');
      sec.className = 'tde-section';

      const list = document.createElement('div');
      list.className = 'tde-menu-list';
      list.setAttribute('focusgroup', 'menu nomemory');
      list.setAttribute('aria-labelledby', 'tde-menu-trigger');
      if (!supportsFocusGroup) list.setAttribute('role', 'menu');

      for (const fmt of formats) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'tde-item';
        if (!supportsFocusGroup) item.setAttribute('role', 'menuitem');
        item.disabled = this.busy;
        item.innerHTML = `
          <div class="tde-item-top">
            <span>${fmt.label}</span>
            ${fmt.badge ? `<span class="tde-pill">${fmt.badge}</span>` : ''}
          </div>
          <div class="tde-item-desc">${fmt.desc}</div>
        `;
        item.addEventListener('click', () => {
          this.closePanel();
          this.triggerExport(fmt.id);
        });
        list.appendChild(item);
      }

      // 分隔线 + 快速切换表格全表/当前表
      if (this.docType === 'sheet' || this.docType === 'smartsheet') {
        const hr = document.createElement('hr');
        hr.className = 'tde-sep';
        list.appendChild(hr);

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'tde-item';
        toggleBtn.setAttribute('role', 'menuitemcheckbox');
        toggleBtn.setAttribute('aria-checked', cfg.exportAllSheets ? 'true' : 'false');
        toggleBtn.innerHTML = `
          <div class="tde-item-top">
            <span>${cfg.exportAllSheets ? '☑' : '☐'} 导出全部工作表</span>
          </div>
          <div class="tde-item-desc">${cfg.exportAllSheets ? '当前：自动拉取并导出所有工作表 Tab' : '当前：仅导出正在查看的单个工作表'}</div>
        `;
        toggleBtn.addEventListener('click', () => {
          updateConfig({ exportAllSheets: !cfg.exportAllSheets });
          this.renderPanel();
        });
        list.appendChild(toggleBtn);
      }

      sec.appendChild(list);
      this.panelEl.appendChild(sec);
    } else {
      const box = document.createElement('div');
      box.className = 'tde-settings';

      const addSelect = (label, hint, key, options) => {
        const row = document.createElement('div');
        row.className = 'tde-setting-row';
        const lbl = document.createElement('label');
        lbl.innerHTML = `<span>${label}</span><span class="tde-setting-hint">${hint}</span>`;
        const sel = document.createElement('select');
        for (const [val, txt] of options) {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = txt;
          if (cfg[key] === val) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener('change', () => updateConfig({ [key]: sel.value }));
        row.appendChild(lbl);
        row.appendChild(sel);
        box.appendChild(row);
      };

      const addCheck = (label, hint, key) => {
        const row = document.createElement('div');
        row.className = 'tde-setting-row';
        const id = `tde-chk-${key}`;
        const lbl = document.createElement('label');
        lbl.setAttribute('for', id);
        lbl.innerHTML = `<span>${label}</span><span class="tde-setting-hint">${hint}</span>`;
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = id;
        chk.checked = Boolean(cfg[key]);
        chk.addEventListener('change', () => updateConfig({ [key]: chk.checked }));
        row.appendChild(lbl);
        row.appendChild(chk);
        box.appendChild(row);
      };

      addSelect('悬浮按钮位置', '自定义停靠角落', 'buttonPosition', [
        ['bottom-right', '右下角'],
        ['bottom-left', '左下角'],
        ['top-right', '右上角'],
        ['top-left', '左上角'],
      ]);

      addSelect('面板外观主题', '自动跟随系统或手动固定', 'theme', [
        ['auto', '跟随系统'],
        ['light', '浅色'],
        ['dark', '深色'],
      ]);

      addCheck('导出后复制到剪贴板', '文本类格式自动同步复制', 'autoCopyText');
      addCheck('包含文档头元信息', 'Markdown/HTML 顶部附带来源与时间', 'includeFrontMeta');
      addCheck('导出全部工作表', '关闭则仅导出当前激活表格 Tab', 'exportAllSheets');
      addCheck('XLSX 保留公式', '关闭则优先写入计算结果值', 'preserveFormulas');
      addCheck('使用 <img> 标签', 'Markdown 图片输出 HTML img 标签', 'useImageTag');

      const resetRow = document.createElement('div');
      resetRow.style.cssText = 'display:flex;justify-content:flex-end;padding-top:4px;';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'tde-tab';
      resetBtn.textContent = '恢复默认设置';
      resetBtn.addEventListener('click', () => {
        resetConfig();
        this.showToast('已恢复默认设置', 'info', 2000);
      });
      resetRow.appendChild(resetBtn);
      box.appendChild(resetRow);

      this.panelEl.appendChild(box);
    }

    // 底部信息
    const footer = document.createElement('div');
    footer.className = 'tde-footer';
    footer.innerHTML = `
      <span>控制台: exportTencentDoc()</span>
      <a class="tde-link" href="https://github.com/FrozenYears/TencentDocsExporter" target="_blank" rel="noopener">GitHub</a>
    `;
    this.panelEl.appendChild(footer);
  }

  showToast(message, level = 'info', duration = 3500) {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    const icons = { success: '✅', error: '❌', info: '⏳' };
    this.toastEl.setAttribute('data-level', level);
    this.toastEl.textContent = `${icons[level] || 'ℹ️'} ${message}`;
    this.toastEl.classList.add('is-show');

    if (duration > 0) {
      this.toastTimer = setTimeout(() => {
        this.toastEl.classList.remove('is-show');
      }, duration);
    }
  }

  async triggerExport(format) {
    if (this.busy) return;
    this.refreshDocType();
    this.busy = true;
    this.renderQuickButton();
    this.showToast('正在准备导出...', 'info', 0);

    try {
      const cfg = getConfig();
      const result = await runExport({
        docType: this.docType,
        format,
        config: cfg,
        onProgress: (msg) => this.showToast(msg, 'info', 0),
      });
      const copyNote = result.copied ? '（已复制剪贴板）' : '';
      this.showToast(`${result.summary}${copyNote}`, 'success', 4200);
      return result;
    } catch (err) {
      errorLog('导出失败:', err);
      this.showToast(`导出失败：${err?.message || String(err)}`, 'error', 6000);
      throw err;
    } finally {
      this.busy = false;
      this.renderQuickButton();
      if (this.isPanelOpen()) this.renderPanel();
    }
  }
}
