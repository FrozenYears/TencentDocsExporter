/**
 * Shadow DOM 隔离样式
 * 遵循 modern-web-guidance: color-scheme + light-dark() + prefers-color-scheme 回退、
 * reduced-motion 动效控制、紧凑无打扰设计
 */

export const PANEL_STYLES = `
:host {
  all: initial;
  position: fixed;
  z-index: 2147483640;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.45;
  color-scheme: light dark;

  --tde-brand-light: #07c160;
  --tde-brand-dark: #1fd173;
  --tde-brand-hover-light: #06ad56;
  --tde-brand-hover-dark: #19b864;

  --tde-surface-light: #ffffff;
  --tde-surface-dark: #1c1f24;
  --tde-surface-2-light: #f5f7fa;
  --tde-surface-2-dark: #262a31;
  --tde-border-light: rgba(15, 23, 42, 0.12);
  --tde-border-dark: rgba(255, 255, 255, 0.14);
  --tde-text-light: #1f2329;
  --tde-text-dark: #eef2f6;
  --tde-muted-light: #646a73;
  --tde-muted-dark: #9aa3af;
  --tde-shadow-light: 0 8px 28px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08);
  --tde-shadow-dark: 0 10px 32px rgba(0, 0, 0, 0.55), 0 2px 8px rgba(0, 0, 0, 0.35);

  --tde-brand: var(--tde-brand-light);
  --tde-brand-hover: var(--tde-brand-hover-light);
  --tde-surface: var(--tde-surface-light);
  --tde-surface-2: var(--tde-surface-2-light);
  --tde-border: var(--tde-border-light);
  --tde-text: var(--tde-text-light);
  --tde-muted: var(--tde-muted-light);
  --tde-shadow: var(--tde-shadow-light);
  --tde-danger: #ef4444;
  --tde-warn: #f59e0b;
}

@media (prefers-color-scheme: dark) {
  :host {
    --tde-brand: var(--tde-brand-dark);
    --tde-brand-hover: var(--tde-brand-hover-dark);
    --tde-surface: var(--tde-surface-dark);
    --tde-surface-2: var(--tde-surface-2-dark);
    --tde-border: var(--tde-border-dark);
    --tde-text: var(--tde-text-dark);
    --tde-muted: var(--tde-muted-dark);
    --tde-shadow: var(--tde-shadow-dark);
  }
}

@supports (color: light-dark(white, black)) {
  :host {
    --tde-brand: light-dark(var(--tde-brand-light), var(--tde-brand-dark));
    --tde-brand-hover: light-dark(var(--tde-brand-hover-light), var(--tde-brand-hover-dark));
    --tde-surface: light-dark(var(--tde-surface-light), var(--tde-surface-dark));
    --tde-surface-2: light-dark(var(--tde-surface-2-light), var(--tde-surface-2-dark));
    --tde-border: light-dark(var(--tde-border-light), var(--tde-border-dark));
    --tde-text: light-dark(var(--tde-text-light), var(--tde-text-dark));
    --tde-muted: light-dark(var(--tde-muted-light), var(--tde-muted-dark));
  }
}

:host([data-theme="light"]) {
  color-scheme: only light;
  --tde-brand: var(--tde-brand-light);
  --tde-brand-hover: var(--tde-brand-hover-light);
  --tde-surface: var(--tde-surface-light);
  --tde-surface-2: var(--tde-surface-2-light);
  --tde-border: var(--tde-border-light);
  --tde-text: var(--tde-text-light);
  --tde-muted: var(--tde-muted-light);
  --tde-shadow: var(--tde-shadow-light);
}

:host([data-theme="dark"]) {
  color-scheme: only dark;
  --tde-brand: var(--tde-brand-dark);
  --tde-brand-hover: var(--tde-brand-hover-dark);
  --tde-surface: var(--tde-surface-dark);
  --tde-surface-2: var(--tde-surface-2-dark);
  --tde-border: var(--tde-border-dark);
  --tde-text: var(--tde-text-dark);
  --tde-muted: var(--tde-muted-dark);
  --tde-shadow: var(--tde-shadow-dark);
}

/* 锚定位置（底部留出 46px 避开腾讯文档工作表 Tab 栏与缩放状态栏） */
:host([data-pos="bottom-right"]) { right: 20px; bottom: 46px; left: auto; top: auto; }
:host([data-pos="bottom-left"])  { left: 20px; bottom: 46px; right: auto; top: auto; }
:host([data-pos="top-right"])    { right: 20px; top: 68px; left: auto; bottom: auto; }
:host([data-pos="top-left"])     { left: 20px; top: 68px; right: auto; bottom: auto; }

* {
  box-sizing: border-box;
}

.tde-wrap {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

:host([data-pos="bottom-left"]) .tde-wrap,
:host([data-pos="top-left"]) .tde-wrap {
  align-items: flex-start;
}

/* 悬浮组合胶囊 */
.tde-fab {
  display: inline-flex;
  align-items: stretch;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: var(--tde-shadow);
  background: var(--tde-brand);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.tde-fab button {
  appearance: none;
  border: none;
  margin: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  user-select: none;
}

.tde-fab button:hover:not(:disabled) {
  background: rgba(0, 0, 0, 0.1);
}

.tde-fab button:focus-visible {
  outline: 2px solid #ffffff;
  outline-offset: -3px;
}

.tde-fab button:disabled {
  opacity: 0.72;
  cursor: wait;
}

.tde-quick-btn {
  padding: 9px 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.tde-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.22);
  letter-spacing: 0.03em;
}

.tde-menu-btn {
  padding: 0 10px;
  border-left: 1px solid rgba(255, 255, 255, 0.24) !important;
  font-size: 12px;
}

.tde-menu-btn[aria-expanded="true"] {
  background: rgba(0, 0, 0, 0.16);
}

/* 弹出面板（兼容原生 popover="auto" 与手动显示） */
.tde-panel {
  margin: 0;
  padding: 0;
  width: 304px;
  max-width: calc(100vw - 32px);
  max-height: min(540px, calc(100vh - 110px));
  overflow-y: auto;
  background: var(--tde-surface);
  color: var(--tde-text);
  accent-color: var(--tde-brand);
  border: 1px solid var(--tde-border);
  border-radius: 12px;
  box-shadow: var(--tde-shadow);
  inset: auto;
}

/* 非原生 popover 降级显隐 */
.tde-panel:not([popover]) {
  position: absolute;
  bottom: calc(100% + 10px);
  right: 0;
  display: none;
}

.tde-panel:not([popover]).is-open {
  display: block;
}

:host([data-pos="bottom-left"]) .tde-panel:not([popover]) { right: auto; left: 0; }
:host([data-pos="top-right"]) .tde-panel:not([popover])   { bottom: auto; top: calc(100% + 10px); right: 0; }
:host([data-pos="top-left"]) .tde-panel:not([popover])    { bottom: auto; top: calc(100% + 10px); left: 0; right: auto; }

/* 原生 popover 定位 */
.tde-panel[popover] {
  position: fixed;
  z-index: 2147483645;
}

@media (prefers-reduced-motion: no-preference) {
  .tde-panel[popover] {
    opacity: 0;
    translate: 0 6px;
    transition: opacity 0.13s ease, translate 0.13s ease, display 0.13s ease, overlay 0.13s ease;
    transition-behavior: allow-discrete;
  }
  .tde-panel[popover]:popover-open {
    opacity: 1;
    translate: 0 0;
    @starting-style {
      opacity: 0;
      translate: 0 6px;
    }
  }
}

.tde-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--tde-border);
}

.tde-header-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 13.5px;
}

.tde-header-sub {
  font-size: 11px;
  color: var(--tde-muted);
  font-weight: 500;
}

.tde-tabs {
  display: flex;
  gap: 4px;
  background: var(--tde-surface-2);
  padding: 2px;
  border-radius: 7px;
}

.tde-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--tde-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 5px;
  cursor: pointer;
}

.tde-tab.is-active {
  background: var(--tde-surface);
  color: var(--tde-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.tde-section {
  padding: 8px;
}

.tde-menu-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tde-item {
  appearance: none;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: var(--tde-text);
  font: inherit;
  padding: 9px 10px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tde-item:hover:not(:disabled) {
  background: var(--tde-surface-2);
}

.tde-item:focus-visible {
  outline: 2px solid var(--tde-brand);
  outline-offset: -2px;
}

.tde-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-weight: 600;
  font-size: 13px;
}

.tde-item-desc {
  font-size: 11.5px;
  color: var(--tde-muted);
}

.tde-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tde-brand) 16%, transparent);
  color: var(--tde-brand);
}

hr.tde-sep {
  border: none;
  border-top: 1px solid var(--tde-border);
  margin: 6px 2px;
}

/* 设置区 */
.tde-settings {
  padding: 10px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tde-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
}

.tde-setting-row label {
  display: flex;
  flex-direction: column;
  gap: 1px;
  cursor: pointer;
}

.tde-setting-hint {
  font-size: 11px;
  color: var(--tde-muted);
}

.tde-setting-row select {
  font: inherit;
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--tde-border);
  background: var(--tde-surface-2);
  color: var(--tde-text);
}

.tde-setting-row input[type="checkbox"] {
  width: 16px;
  height: 16px;
  accent-color: var(--tde-brand);
  cursor: pointer;
}

.tde-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px 10px;
  border-top: 1px solid var(--tde-border);
  font-size: 11px;
  color: var(--tde-muted);
}

.tde-link {
  color: var(--tde-brand);
  text-decoration: none;
  font-weight: 500;
}

.tde-link:hover {
  text-decoration: underline;
}

/* 非阻塞 Toast */
.tde-toast {
  max-width: 320px;
  padding: 9px 13px;
  border-radius: 9px;
  background: var(--tde-surface);
  color: var(--tde-text);
  border: 1px solid var(--tde-border);
  box-shadow: var(--tde-shadow);
  font-size: 12.5px;
  display: none;
  align-items: center;
  gap: 8px;
  word-break: break-word;
}

.tde-toast.is-show {
  display: flex;
}

.tde-toast[data-level="success"] { border-left: 3px solid var(--tde-brand); }
.tde-toast[data-level="error"]   { border-left: 3px solid var(--tde-danger); }
.tde-toast[data-level="info"]    { border-left: 3px solid var(--tde-warn); }

.tde-hidden {
  display: none !important;
}
`;
