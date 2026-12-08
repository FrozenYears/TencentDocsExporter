/**
 * 产品级悬浮导出 UI（v2 精修版）
 * 特性：Shadow DOM 强隔离 + 纯矢量 SVG 图标 + 自由拖拽记住位置 + 一键折叠微圆标 + 智能视口翻转 Popover + 可视化设置抽屉
 */

import { DOC_TYPE_META, detectCurrentDocType } from '../core/detector.js';
import { getConfig, onConfigChange, resetConfig, updateConfig } from '../core/config.js';
import { SCRIPT_VERSION, errorLog, log } from '../core/env.js';
import { getFormatOptions } from '../adapters/index.js';
import { runExport } from '../exporters/index.js';
import { PANEL_STYLES } from './styles.js';

const HOST_ID = 'tde-root-host';

const ICONS = {
  grip: `<svg class="tde-ico" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.1"/><circle cx="10.5" cy="4" r="1.1"/><circle cx="5.5" cy="8" r="1.1"/><circle cx="10.5" cy="8" r="1.1"/><circle cx="5.5" cy="12" r="1.1"/><circle cx="10.5" cy="12" r="1.1"/></svg>`,
  download: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5m0 0-3-3m3 3 3-3"/><path d="M2.5 11.5v1.2A1.3 1.3 0 0 0 3.8 14h8.4a1.3 1.3 0 0 0 1.3-1.3v-1.2"/></svg>`,
  chevron: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 6.2 3.5 3.6 3.5-3.6"/></svg>`,
  minus: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>`,
  spinner: `<svg class="tde-ico tde-spin" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 2a6 6 0 1 0 6 6"/></svg>`,
  check: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#07c160" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8"/></svg>`,
  error: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>`,
  info: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7v4m0-6.2v.2"/></svg>`,
};

export class ExporterUI {
  constructor() {
    this.host = null;
    this.shadow = null;
    this.docType = detectCurrentDocType();
    this.activeTab = 'export';
    this.busy = false;
    this.toastTimer = null;
    this.supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    this.panelOpen = false;
    this.wasDragged = false;
  }

  mount() {
    if (document.getElementById(HOST_ID)) return;

    const cfg = getConfig();
    this.host = document.createElement('div');
    this.host.id = HOST_ID;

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

    // 展开态悬浮胶囊
    this.fabEl = document.createElement('div');
    this.fabEl.className = 'tde-fab';

    this.dragHandle = document.createElement('div');
    this.dragHandle.className = 'tde-drag-handle';
    this.dragHandle.title = '按住拖动悬浮窗位置';
    this.dragHandle.innerHTML = ICONS.grip;

    this.quickBtn = document.createElement('button');
    this.quickBtn.type = 'button';
    this.quickBtn.className = 'tde-quick-btn';
    this.quickBtn.addEventListener('click', () => {
      if (this.wasDragged) return;
      const formats = getFormatOptions(this.docType);
      this.triggerExport(formats[0]?.id || 'md');
    });

    this.menuBtn = document.createElement('button');
    this.menuBtn.type = 'button';
    this.menuBtn.className = 'tde-icon-btn';
    this.menuBtn.id = 'tde-menu-trigger';
    this.menuBtn.setAttribute('aria-haspopup', 'menu');
    this.menuBtn.setAttribute('aria-expanded', 'false');
    this.menuBtn.setAttribute('aria-label', '选择导出格式与设置');
    this.menuBtn.title = '选择导出格式 / 设置';
    this.menuBtn.innerHTML = ICONS.chevron;

    this.collapseBtn = document.createElement('button');
    this.collapseBtn.type = 'button';
    this.collapseBtn.className = 'tde-icon-btn';
    this.collapseBtn.setAttribute('aria-label', '收起悬浮窗');
    this.collapseBtn.title = '收起为极简圆标';
    this.collapseBtn.innerHTML = ICONS.minus;
    this.collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closePanel();
      updateConfig({ collapsed: true });
    });

    this.fabEl.appendChild(this.dragHandle);
    this.fabEl.appendChild(this.quickBtn);
    this.fabEl.appendChild(this.menuBtn);
    this.fabEl.appendChild(this.collapseBtn);
    this.wrap.appendChild(this.fabEl);

    // 收起态极简圆标
    this.miniOrb = document.createElement('button');
    this.miniOrb.type = 'button';
    this.miniOrb.className = 'tde-mini-orb';
    this.miniOrb.title = '腾讯文档导出（点击展开 / 按住拖动）';
    this.miniOrb.setAttribute('aria-label', '展开腾讯文档导出面板');
    this.miniOrb.innerHTML = ICONS.download;
    this.miniOrb.addEventListener('click', () => {
      if (this.wasDragged) return;
      updateConfig({ collapsed: false });
    });
    this.wrap.appendChild(this.miniOrb);

    // 弹出菜单
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'tde-panel';
    this.panelEl.id = 'tde-export-panel';
    if (this.supportsPopover) {
      this.panelEl.setAttribute('popover', 'auto');
    }
    this.wrap.appendChild(this.panelEl);

    this.bindDrag(this.dragHandle);
    this.bindDrag(this.miniOrb);
    this.bindMenuInteractions();
    this.applyHostLayout(cfg);
    this.renderQuickButton();
    this.renderPanel();

    window.addEventListener('resize', () => {
      const c = getConfig();
      if (c.customPos) this.applyHostLayout(c);
      if (this.isPanelOpen()) this.positionPopoverNearTrigger();
    });

    onConfigChange((newCfg) => {
      this.applyHostLayout(newCfg);
      if (this.activeTab === 'settings') this.renderPanel();
    });

    document.body.appendChild(this.host);
    log(`UI 已挂载 (文档类型: ${this.docType}, v${SCRIPT_VERSION})`);
  }

  /** 应用停靠位置 / 拖拽坐标 / 收起态 / 主题 */
  applyHostLayout(cfg) {
    if (!this.host) return;
    const collapsed = Boolean(cfg.collapsed);
    this.fabEl.classList.toggle('tde-hidden', collapsed);
    this.miniOrb.classList.toggle('tde-hidden', !collapsed);

    if (cfg.theme === 'light' || cfg.theme === 'dark') {
      this.host.setAttribute('data-theme', cfg.theme);
    } else {
      this.host.removeAttribute('data-theme');
    }

    if (cfg.customPos && typeof cfg.customPos.x === 'number' && typeof cfg.customPos.y === 'number') {
      this.host.removeAttribute('data-pos');
      const maxX = Math.max(12, window.innerWidth - (collapsed ? 50 : 220));
      const maxY = Math.max(12, window.innerHeight - 52);
      const clampedX = Math.max(12, Math.min(maxX, cfg.customPos.x));
      const clampedY = Math.max(12, Math.min(maxY, cfg.customPos.y));
      this.host.style.left = `${Math.round(clampedX)}px`;
      this.host.style.top = `${Math.round(clampedY)}px`;
      this.host.style.right = 'auto';
      this.host.style.bottom = 'auto';
    } else {
      this.host.style.left = '';
      this.host.style.top = '';
      this.host.style.right = '';
      this.host.style.bottom = '';
      this.host.setAttribute('data-pos', cfg.buttonPosition || 'bottom-right');
    }
  }

  /** 绑定指针拖拽（位移 > 5px 判定为拖动，松手后自动夹紧视口并持久化） */
  bindDrag(handleEl) {
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let dragging = false;

    const onMove = (e) => {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 5) {
        dragging = true;
        this.wasDragged = true;
        this.fabEl.classList.add('is-dragging');
        this.closePanel();
      }
      if (!dragging) return;

      const hostRect = this.host.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - hostRect.width - 8);
      const maxY = Math.max(8, window.innerHeight - hostRect.height - 8);
      const nextX = Math.max(8, Math.min(maxX, originLeft + dx));
      const nextY = Math.max(8, Math.min(maxY, originTop + dy));

      this.host.removeAttribute('data-pos');
      this.host.style.left = `${Math.round(nextX)}px`;
      this.host.style.top = `${Math.round(nextY)}px`;
      this.host.style.right = 'auto';
      this.host.style.bottom = 'auto';
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      this.fabEl.classList.remove('is-dragging');
      if (dragging) {
        const rect = this.host.getBoundingClientRect();
        updateConfig({ customPos: { x: Math.round(rect.left), y: Math.round(rect.top) } });
        setTimeout(() => { this.wasDragged = false; }, 60);
      }
      dragging = false;
    };

    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.wasDragged = false;
      const rect = this.host.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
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

  /** 智能视口翻转定位：根据当前悬浮窗在屏幕的实际坐标自动向上/向下、向左/向右展开 */
  positionPopoverNearTrigger() {
    const anchor = this.fabEl.classList.contains('tde-hidden') ? this.miniOrb : this.fabEl;
    const rect = anchor.getBoundingClientRect();
    const measuredW = this.panelEl.offsetWidth || 312;
    const measuredH = this.panelEl.offsetHeight || 360;
    const panelW = Math.min(measuredW, window.innerWidth - 24);
    const panelH = Math.min(measuredH, window.innerHeight - 80);

    // 水平方向：若右侧空间不足则与胶囊右缘对齐
    let left = rect.right - panelW;
    if (left < 12) left = rect.left;
    left = Math.max(12, Math.min(window.innerWidth - panelW - 12, left));

    // 垂直方向：空间大的一侧优先展开
    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    let top;
    if (spaceAbove >= panelH + 10 || spaceAbove >= spaceBelow) {
      top = Math.max(12, rect.top - panelH - 10);
    } else {
      top = Math.min(window.innerHeight - panelH - 12, rect.bottom + 10);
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
      this.positionPopoverNearTrigger();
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
      document.addEventListener('click', (e) => {
        if (this.panelOpen && !e.composedPath().includes(this.host)) {
          this.closePanel();
        }
      });
    }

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
    if (!this.quickBtn) return;
    const meta = DOC_TYPE_META[this.docType] || DOC_TYPE_META.unknown;
    const defaultFmt = getFormatOptions(this.docType)[0];
    const fmtUpper = (defaultFmt?.id || 'MD').toUpperCase();

    if (this.busy) {
      this.quickBtn.disabled = true;
      this.quickBtn.innerHTML = `<span class="tde-accent-dot">${ICONS.spinner}</span><span>导出中...</span>`;
      return;
    }

    this.quickBtn.disabled = false;
    this.quickBtn.title = `一键导出当前${meta.label}为 ${defaultFmt?.label || fmtUpper}`;
    this.quickBtn.innerHTML = `<span class="tde-accent-dot">${ICONS.download}</span><span>导出 ${fmtUpper}</span><span class="tde-badge">${meta.badge}</span>`;
  }

  renderPanel() {
    if (!this.panelEl) return;
    const meta = DOC_TYPE_META[this.docType] || DOC_TYPE_META.unknown;
    const formats = getFormatOptions(this.docType);
    const cfg = getConfig();
    const supportsFocusGroup = 'focusGroup' in HTMLElement.prototype;

    this.panelEl.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'tde-header';
    header.innerHTML = `
      <div>
        <div class="tde-header-title"><span style="color:var(--tde-brand);display:inline-flex">${ICONS.download}</span><span>${meta.label}导出</span></div>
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
          <div class="tde-item-desc">${cfg.exportAllSheets ? '自动拉取并导出所有工作表 Tab' : '仅导出当前正在查看的工作表'}</div>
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

      const addSelect = (label, hint, key, options, onAfterChange) => {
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
        sel.addEventListener('change', () => {
          updateConfig({ [key]: sel.value });
          onAfterChange?.();
        });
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

      addSelect(
        '预设停靠角落',
        '也可直接按住左侧圆点自由拖动',
        'buttonPosition',
        [
          ['bottom-right', '右下角'],
          ['bottom-left', '左下角'],
          ['top-right', '右上角'],
          ['top-left', '左上角'],
        ],
        () => updateConfig({ customPos: null })
      );

      addSelect('面板外观主题', '跟随系统或手动锁定', 'theme', [
        ['auto', '跟随系统'],
        ['light', '浅色'],
        ['dark', '深色'],
      ]);

      addCheck('导出后复制到剪贴板', '文本类格式自动同步复制', 'autoCopyText');
      addCheck('包含文档头元信息', 'MD / HTML / DOCX 附带来源与时间', 'includeFrontMeta');
      addCheck('导出全部工作表', '关闭则仅导出当前激活表格 Tab', 'exportAllSheets');
      addCheck('XLSX 保留公式', '关闭则优先写入计算结果值', 'preserveFormulas');
      addCheck('使用 <img> 标签', 'Markdown 图片输出 HTML img 标签', 'useImageTag');

      const actionsRow = document.createElement('div');
      actionsRow.className = 'tde-actions-row';

      if (cfg.customPos) {
        const resetPosBtn = document.createElement('button');
        resetPosBtn.type = 'button';
        resetPosBtn.className = 'tde-tab';
        resetPosBtn.textContent = '重置拖拽位置';
        resetPosBtn.addEventListener('click', () => {
          updateConfig({ customPos: null });
          this.showToast('已复位至预设停靠角落', 'info', 2000);
        });
        actionsRow.appendChild(resetPosBtn);
      }

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'tde-tab';
      resetBtn.textContent = '恢复默认设置';
      resetBtn.addEventListener('click', () => {
        resetConfig();
        this.showToast('已恢复默认设置', 'info', 2000);
      });
      actionsRow.appendChild(resetBtn);
      box.appendChild(actionsRow);

      this.panelEl.appendChild(box);
    }

    const footer = document.createElement('div');
    footer.className = 'tde-footer';
    footer.innerHTML = `
      <span>按住左侧圆点可任意拖动</span>
      <a class="tde-link" href="https://github.com/FrozenYears/TencentDocsExporter" target="_blank" rel="noopener">GitHub</a>
    `;
    this.panelEl.appendChild(footer);
  }

  setVisible(visible) {
    if (!this.host) return;
    if (!visible) this.closePanel();
    this.host.style.display = visible ? '' : 'none';
  }

  showToast(message, level = 'info', duration = 3500) {
    if (!this.toastEl) return;
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    const icon = level === 'success' ? ICONS.check : level === 'error' ? ICONS.error : ICONS.info;
    this.toastEl.setAttribute('data-level', level);
    this.toastEl.innerHTML = icon;
    const span = document.createElement('span');
    span.textContent = String(message ?? '');
    this.toastEl.appendChild(span);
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
