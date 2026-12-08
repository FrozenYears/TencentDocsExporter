/**
 * Shadow DOM 隔离样式（v2 精修版：毛玻璃轻质感 + 可拖拽胶囊 + 极简收起圆标 + 明暗自适应）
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
  --tde-brand-soft-light: rgba(7, 193, 96, 0.12);
  --tde-brand-soft-dark: rgba(31, 209, 115, 0.16);

  --tde-surface-light: rgba(255, 255, 255, 0.96);
  --tde-surface-dark: rgba(26, 29, 35, 0.96);
  --tde-surface-2-light: #f3f5f8;
  --tde-surface-2-dark: #252932;
  --tde-border-light: rgba(15, 23, 42, 0.10);
  --tde-border-dark: rgba(255, 255, 255, 0.12);
  --tde-text-light: #1e2329;
  --tde-text-dark: #edf1f7;
  --tde-muted-light: #646a73;
  --tde-muted-dark: #97a1b0;
  --tde-shadow-light: 0 10px 30px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.06);
  --tde-shadow-dark: 0 12px 34px rgba(0, 0, 0, 0.55), 0 2px 8px rgba(0, 0, 0, 0.35);

  --tde-brand: var(--tde-brand-light);
  --tde-brand-soft: var(--tde-brand-soft-light);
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
    --tde-brand-soft: var(--tde-brand-soft-dark);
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
    --tde-brand-soft: light-dark(var(--tde-brand-soft-light), var(--tde-brand-soft-dark));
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
  --tde-brand-soft: var(--tde-brand-soft-light);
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
  --tde-brand-soft: var(--tde-brand-soft-dark);
  --tde-surface: var(--tde-surface-dark);
  --tde-surface-2: var(--tde-surface-2-dark);
  --tde-border: var(--tde-border-dark);
  --tde-text: var(--tde-text-dark);
  --tde-muted: var(--tde-muted-dark);
  --tde-shadow: var(--tde-shadow-dark);
}

/* 预设停靠位置（顶部 112px 完美避开标题栏+格式工具栏；底部 48px 完美避开工作表栏+缩放条） */
:host([data-pos="bottom-right"]) { right: 18px; bottom: 48px; left: auto; top: auto; }
:host([data-pos="bottom-left"])  { left: 18px; bottom: 48px; right: auto; top: auto; }
:host([data-pos="top-right"])    { right: 18px; top: 112px; left: auto; bottom: auto; }
:host([data-pos="top-left"])     { left: 18px; top: 112px; right: auto; bottom: auto; }

* {
  box-sizing: border-box;
}

svg.tde-ico {
  width: 15px;
  height: 15px;
  flex: none;
  display: block;
}

@keyframes tde-spin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}

.tde-spin {
  animation: tde-spin 0.9s linear infinite;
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

/* 精致克制的悬浮工具胶囊 */
.tde-fab {
  display: inline-flex;
  align-items: center;
  height: 36px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--tde-surface);
  color: var(--tde-text);
  border: 1px solid var(--tde-border);
  box-shadow: var(--tde-shadow);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  transition: box-shadow 0.15s ease, opacity 0.15s ease;
}

.tde-fab.is-dragging {
  opacity: 0.88;
  cursor: grabbing;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.22);
}

.tde-drag-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 100%;
  color: var(--tde-muted);
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.tde-drag-handle:hover {
  color: var(--tde-text);
  background: var(--tde-surface-2);
}

.tde-drag-handle:active {
  cursor: grabbing;
}

.tde-fab button {
  appearance: none;
  border: none;
  margin: 0;
  height: 100%;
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
  background: var(--tde-surface-2);
}

.tde-fab button:focus-visible {
  outline: 2px solid var(--tde-brand);
  outline-offset: -2px;
}

.tde-fab button:disabled {
  opacity: 0.65;
  cursor: wait;
}

.tde-quick-btn {
  padding: 0 11px 0 6px;
  font-weight: 600;
  font-size: 12.5px;
}

.tde-quick-btn .tde-accent-dot {
  color: var(--tde-brand);
  display: inline-flex;
  align-items: center;
}

.tde-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--tde-brand-soft);
  color: var(--tde-brand);
  letter-spacing: 0.03em;
}

.tde-icon-btn {
  width: 30px;
  padding: 0;
  justify-content: center;
  color: var(--tde-muted) !important;
  border-left: 1px solid var(--tde-border) !important;
}

.tde-icon-btn:hover:not(:disabled) {
  color: var(--tde-text) !important;
}

.tde-icon-btn[aria-expanded="true"] {
  background: var(--tde-surface-2);
  color: var(--tde-brand) !important;
}

/* 极简收起圆标态 */
.tde-mini-orb {
  appearance: none;
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: 1px solid var(--tde-border);
  background: var(--tde-surface);
  color: var(--tde-brand);
  box-shadow: var(--tde-shadow);
  backdrop-filter: blur(10px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.72;
  transition: opacity 0.15s ease, transform 0.15s ease;
  touch-action: none;
  user-select: none;
}

.tde-mini-orb:hover {
  opacity: 1;
  transform: scale(1.06);
}

.tde-mini-orb:focus-visible {
  opacity: 1;
  outline: 2px solid var(--tde-brand);
  outline-offset: 2px;
}

/* 弹出面板（支持原生 popover="auto" 与手动回退） */
.tde-panel {
  margin: 0;
  padding: 0;
  width: 312px;
  max-width: calc(100vw - 24px);
  max-height: min(540px, calc(100vh - 96px));
  overflow-y: auto;
  background: var(--tde-surface);
  color: var(--tde-text);
  accent-color: var(--tde-brand);
  border: 1px solid var(--tde-border);
  border-radius: 12px;
  box-shadow: var(--tde-shadow);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  inset: auto;
}

.tde-panel:not([popover]) {
  position: fixed;
  z-index: 2147483645;
  display: none;
}

.tde-panel:not([popover]).is-open {
  display: block;
}

.tde-panel[popover] {
  position: fixed;
  z-index: 2147483645;
}

@media (prefers-reduced-motion: no-preference) {
  .tde-panel[popover] {
    opacity: 0;
    translate: 0 5px;
    transition: opacity 0.12s ease, translate 0.12s ease, display 0.12s ease, overlay 0.12s ease;
    transition-behavior: allow-discrete;
  }
  .tde-panel[popover]:popover-open {
    opacity: 1;
    translate: 0 0;
    @starting-style {
      opacity: 0;
      translate: 0 5px;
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
  gap: 7px;
  font-weight: 700;
  font-size: 13.5px;
}

.tde-header-sub {
  font-size: 11px;
  color: var(--tde-muted);
  font-weight: 500;
  margin-top: 1px;
}

.tde-tabs {
  display: flex;
  gap: 3px;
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

.tde-tab:hover {
  color: var(--tde-text);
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
  gap: 2px;
}

.tde-item {
  appearance: none;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: var(--tde-text);
  font: inherit;
  padding: 8px 10px;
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
  font-size: 12.5px;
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
  background: var(--tde-brand-soft);
  color: var(--tde-brand);
}

hr.tde-sep {
  border: none;
  border-top: 1px solid var(--tde-border);
  margin: 5px 2px;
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
  width: 15px;
  height: 15px;
  accent-color: var(--tde-brand);
  cursor: pointer;
}

.tde-actions-row {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding-top: 4px;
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
  font-weight: 600;
}

.tde-link:hover {
  text-decoration: underline;
}

/* 非阻塞 Toast */
.tde-toast {
  max-width: 312px;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--tde-surface);
  color: var(--tde-text);
  border: 1px solid var(--tde-border);
  box-shadow: var(--tde-shadow);
  backdrop-filter: blur(12px);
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
