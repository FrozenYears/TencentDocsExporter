/**
 * 智能表格 / 多维表格 (SmartSheet) 适配器
 * 解析 Base64 + zlib 压缩的智能表格数据包，支持自动拉取多子表并还原所有字段类型
 */

import { extractDocParams, getPageWindow, inflateBase64Zlib, log, warn } from '../core/env.js';

/** 解析单条记录中某个字段的值，还原为人类可读字符串与原始值 */
function formatSmartFieldValue(rawVal, fieldDef, userMap) {
  if (rawVal === null || rawVal === undefined) return null;

  // 选项字典（单选/多选字段的选项定义在 k17.k3 或 k18.k3 等位置）
  const options = new Map();
  const optList = fieldDef?.k17?.k3 || fieldDef?.k18?.k3 || fieldDef?.options || [];
  if (Array.isArray(optList)) {
    for (const opt of optList) {
      if (opt && (opt.k1 || opt.id)) {
        options.set(opt.k1 || opt.id, opt.k2 || opt.text || opt.name || String(opt.k1 || opt.id));
      }
    }
  }

  // 递归提取段/数组值
  if (typeof rawVal === 'string' || typeof rawVal === 'number' || typeof rawVal === 'boolean') {
    const mapped = options.get(String(rawVal));
    if (mapped !== undefined) return { value: mapped, text: mapped };
    return { value: rawVal, text: String(rawVal) };
  }

  if (Array.isArray(rawVal)) {
    const parts = [];
    for (const item of rawVal) {
      if (item === null || item === undefined) continue;
      if (typeof item === 'string' || typeof item === 'number') {
        const s = String(item);
        parts.push(options.get(s) || userMap.get(s) || s);
      } else if (typeof item === 'object') {
        // 富文本片段 / 附件 / 链接 / 选项 / 人员
        const txt =
          item.text ||
          item.k2 ||
          item.name ||
          item.title ||
          item.url ||
          item.link ||
          (item.k1 ? (options.get(item.k1) || userMap.get(item.k1) || item.k1) : '');
        if (txt) parts.push(String(txt));
      }
    }
    const joined = parts.join(', ');
    return joined ? { value: joined, text: joined } : null;
  }

  if (typeof rawVal === 'object') {
    // 复选框 / 日期时间戳 / 富文本对象 / 链接对象
    if (typeof rawVal.k1 === 'boolean') {
      return { value: rawVal.k1, text: rawVal.k1 ? '是' : '否' };
    }
    if (rawVal.k1 !== undefined && typeof rawVal.k1 === 'number' && fieldDef?.k31 === 4) {
      // 日期字段（毫秒时间戳）
      const d = new Date(rawVal.k1);
      if (!Number.isNaN(d.getTime())) {
        const str = d.toISOString().slice(0, 10);
        return { value: str, text: str };
      }
    }
    if (Array.isArray(rawVal.k1)) {
      return formatSmartFieldValue(rawVal.k1, fieldDef, userMap);
    }
    if (typeof rawVal.k1 === 'string' || typeof rawVal.k1 === 'number') {
      const s = String(rawVal.k1);
      // 可能是时间戳字符串
      if (fieldDef?.k31 === 4 && /^\d{12,13}$/.test(s)) {
        const d = new Date(Number(s));
        if (!Number.isNaN(d.getTime())) {
          const str = d.toISOString().slice(0, 10);
          return { value: str, text: str };
        }
      }
      const mapped = options.get(s) || userMap.get(s);
      if (mapped !== undefined) return { value: mapped, text: mapped };
      if (fieldDef?.k31 === 2 && !Number.isNaN(Number(s))) {
        return { value: Number(s), text: s };
      }
      return { value: rawVal.k1, text: s };
    }
    if (rawVal.text !== undefined) {
      return { value: rawVal.text, text: String(rawVal.text) };
    }
    if (rawVal.value !== undefined) {
      return formatSmartFieldValue(rawVal.value, fieldDef, userMap);
    }
    // 兜底序列化
    const values = Object.values(rawVal).filter((v) => typeof v === 'string' || typeof v === 'number');
    if (values.length > 0) {
      const joined = values.join(' ');
      return { value: joined, text: joined };
    }
  }

  return null;
}

/**
 * 纯函数：解析已解压的 SmartSheet JSON 指令包为标准 Sheet 对象（便于单元测试）
 */
export function parseSmartSheetPayload(jsonText, fallbackName = '智能表') {
  const packets = JSON.parse(jsonText);
  const flatCommands = [];
  if (Array.isArray(packets)) {
    for (const item of packets) {
      if (Array.isArray(item)) flatCommands.push(...item);
      else if (item && typeof item === 'object') flatCommands.push(item);
    }
  }

  let sheetId = '';
  let fieldDefs = {};
  let colOrder = [];
  let rowOrder = [];
  const userMap = new Map();
  const recordsMap = {};

  for (const cmd of flatCommands) {
    if (!cmd || !cmd.c) continue;
    const c = cmd.c;
    if (c.k1 && typeof c.k1 === 'string' && !sheetId) sheetId = c.k1;

    // t=3005: 表结构定义（字段字典、视图顺序、用户映射）
    if (cmd.t === 3005 || (c.k3 && c.k3.k3)) {
      const schema = c.k3 || {};
      if (schema.k3 && typeof schema.k3 === 'object') {
        fieldDefs = { ...fieldDefs, ...schema.k3 };
      }
      if (Array.isArray(schema.k4) && schema.k4[0]?.k1) {
        const view = schema.k4[0].k1;
        if (Array.isArray(view.k1) && view.k1.length > 0) rowOrder = view.k1;
        if (Array.isArray(view.k2) && view.k2.length > 0) colOrder = view.k2;
      }
      if (schema.k5 && typeof schema.k5 === 'object') {
        for (const [uid, uObj] of Object.entries(schema.k5)) {
          if (uObj?.k2) userMap.set(uid, uObj.k2);
        }
      }
    }

    // t=3028: 记录集合
    if (cmd.t === 3028 || (c.k2 && c.k2.k1 && typeof c.k2.k1 === 'object')) {
      const recObj = c.k2?.k1 || {};
      for (const [rid, rec] of Object.entries(recObj)) {
        recordsMap[rid] = rec?.k1 || rec || {};
      }
    }
  }

  // 补齐未在视图顺序中出现的列和行
  const allColIds = [...colOrder];
  for (const fid of Object.keys(fieldDefs)) {
    if (!allColIds.includes(fid)) allColIds.push(fid);
  }
  const allRowIds = [...rowOrder];
  for (const rid of Object.keys(recordsMap)) {
    if (!allRowIds.includes(rid)) allRowIds.push(rid);
  }

  // 构建表头行
  const headerRow = allColIds.map((fid) => {
    const title = fieldDefs[fid]?.k30 || fieldDefs[fid]?.title || fid;
    return { value: title, text: String(title), bold: true };
  });

  const rows = [headerRow];
  for (const rid of allRowIds) {
    const rec = recordsMap[rid] || {};
    const row = allColIds.map((fid) => formatSmartFieldValue(rec[fid], fieldDefs[fid], userMap));
    rows.push(row);
  }

  return {
    id: sheetId || 'smartsheet',
    name: fallbackName,
    rows,
    merges: [],
    images: [],
    headerRowIndex: 0,
  };
}

/** 通过 /dop-api/opendoc 拉取指定子表的 SmartSheet 压缩数据 */
async function fetchSmartSheetTabBase64(params, tabId) {
  const qs = new URLSearchParams({
    noEscape: '1',
    enableSmartsheetSplit: '1',
    supportOptimizedVer: '4',
    chunkCellSize: '15000',
    enableChunkRank: '1',
    startrow: '0',
    endrow: '2000',
    id: params.urlDocId || params.docId,
    normal: '1',
    outformat: '1',
    wb: '1',
    nowb: '0',
    t: String(Date.now()),
  });
  if (tabId) qs.set('tab', tabId);
  if (params.scode) qs.set('scode', params.scode);
  if (params.xsrf) qs.set('xsrf', params.xsrf);

  const resp = await fetch(`/dop-api/opendoc?${qs.toString()}`, { credentials: 'include' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  const textArr = data?.clientVars?.collab_client_vars?.initialAttributedText?.text;
  if (Array.isArray(textArr) && textArr[0]?.smartsheet) {
    return textArr[0].smartsheet;
  }
  return '';
}

export async function extractSmartSheet({ config, onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  const exportAll = config?.exportAllSheets !== false;

  const cv = win.clientVars || {};
  const ccv = cv.collab_client_vars || {};
  const headerList = ccv.header?.[0]?.d || [];
  const activeTabId = params.tab || headerList[0]?.id || '';

  const sheets = [];

  if (headerList.length > 0) {
    const targets = exportAll
      ? headerList.filter((h) => !h.hidden)
      : headerList.filter((h) => h.id === activeTabId);
    const listToExport = targets.length > 0 ? targets : [headerList[0]];

    log(`检测到智能表格，共 ${headerList.length} 张子表，本次导出 ${listToExport.length} 张`);

    for (const tabInfo of listToExport) {
      const tabId = tabInfo.id;
      const tabName = tabInfo.name || tabId;
      onProgress?.(`正在解析子表「${tabName}」...`);

      let b64 = '';
      // 当前已激活子表优先直接复用内存中的 clientVars
      if (tabId === activeTabId && Array.isArray(ccv.initialAttributedText?.text)) {
        b64 = ccv.initialAttributedText.text[0]?.smartsheet || '';
      }
      if (!b64) {
        try {
          b64 = await fetchSmartSheetTabBase64(params, tabId);
        } catch (e) {
          warn(`拉取智能表子表 ${tabName} 失败`, e);
        }
      }
      if (b64) {
        const jsonText = await inflateBase64Zlib(b64);
        sheets.push(parseSmartSheetPayload(jsonText, tabName));
      }
    }
  } else {
    // 无 header 列表时直接解析当前数据
    let b64 = ccv.initialAttributedText?.text?.[0]?.smartsheet || '';
    if (!b64) {
      b64 = await fetchSmartSheetTabBase64(params, activeTabId);
    }
    if (b64) {
      const jsonText = await inflateBase64Zlib(b64);
      sheets.push(parseSmartSheetPayload(jsonText, params.title));
    }
  }

  if (sheets.length === 0) {
    throw new Error('未能获取到智能表格数据，请刷新页面后重试');
  }

  return {
    kind: 'spreadsheet',
    title: params.title,
    creator: params.creator,
    sourceType: 'smartsheet',
    sheets,
    activeSheetId: activeTabId,
  };
}
