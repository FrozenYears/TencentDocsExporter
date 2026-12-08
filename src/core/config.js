/**
 * 持久化配置管理
 * 优先使用 GM_getValue / GM_setValue，降级到 localStorage
 */

const STORAGE_KEY = 'tde_config_v2';

export const DEFAULT_CONFIG = {
  buttonPosition: 'bottom-right', // 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  customPos: null,                // 用户拖拽后的自定义坐标 { x: number, y: number }，为 null 时走预设角落
  collapsed: false,               // 是否收起为极简圆标
  includeFrontMeta: true,         // Markdown/HTML/DOCX 顶部是否包含来源/作者/导出时间元信息
  autoCopyText: true,             // 导出文本类格式（MD/TXT/CSV）时是否顺带复制到剪贴板
  useImageTag: false,             // Markdown 图片使用 <img> 还是 ![](url)
  exportAllSheets: true,          // 表格/智能表格是否导出全部工作表（false 则仅导出当前工作表）
  preserveFormulas: false,        // XLSX 导出时是否保留原始公式（false 则优先写计算后的值以防跨软件兼容问题）
  zipIncludeAssets: true,         // ZIP 离线包是否自动下载并本地化图片
  theme: 'auto',                  // 'auto' | 'light' | 'dark'
};

function readRaw() {
  try {
    // eslint-disable-next-line no-undef
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue(STORAGE_KEY, null);
      if (val && typeof val === 'string') return JSON.parse(val);
      if (val && typeof val === 'object') return val;
    }
  } catch (_) {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {};
}

function writeRaw(obj) {
  const serialized = JSON.stringify(obj);
  try {
    // eslint-disable-next-line no-undef
    if (typeof GM_setValue === 'function') {
      GM_setValue(STORAGE_KEY, serialized);
      return;
    }
  } catch (_) {}
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch (_) {}
}

let cachedConfig = null;
const listeners = new Set();

export function getConfig() {
  if (!cachedConfig) {
    cachedConfig = { ...DEFAULT_CONFIG, ...readRaw() };
  }
  return cachedConfig;
}

export function updateConfig(patch) {
  cachedConfig = { ...getConfig(), ...patch };
  writeRaw(cachedConfig);
  for (const fn of listeners) {
    try {
      fn(cachedConfig);
    } catch (_) {}
  }
  return cachedConfig;
}

export function resetConfig() {
  cachedConfig = { ...DEFAULT_CONFIG };
  writeRaw(cachedConfig);
  for (const fn of listeners) {
    try {
      fn(cachedConfig);
    } catch (_) {}
  }
  return cachedConfig;
}

export function onConfigChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
