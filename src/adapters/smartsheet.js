/**
 * 智能表格 / 多维表格 (SmartSheet) 适配器
 * 解析 Base64 + zlib 压缩的智能表格数据包，支持自动拉取多子表并还原所有字段类型
 */

import { extractDocParams, getPageWindow, inflateBase64Zlib, log, warn } from '../core/env.js';

/** 格式化毫秒时间戳为本地日期字符串 */
function formatSmartDate(tsVal, fmtStr = '') {
  const num = Number(tsVal);
  if (!Number.isFinite(num) || num <= 0) return null;
  const d = new Date(num);
  if (Number.isNaN(d.getTime())) return null;
  const pad2 = (n) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  // 仅当格式串包含小时或冒号时才追加时分（避免把 yyyy-mm-dd 的月份 mm 误判为分钟）
  if (/[Hh:]/.test(String(fmtStr || ''))) {
    return `${datePart} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  return datePart;
}

/** 收集单选 / 多选字段的选项 ID -> 文本映射 */
function buildOptionMap(fieldDef) {
  const options = new Map();
  const candidates = [
    fieldDef?.k17?.k3, // 单选 (type 17)
    fieldDef?.k9?.k3, // 多选 (type 9)
    fieldDef?.k18?.k3, // 兼容旧版结构
    fieldDef?.options,
  ];
  for (const list of candidates) {
    if (!Array.isArray(list)) continue;
    for (const opt of list) {
      if (opt && (opt.k1 || opt.id)) {
        options.set(String(opt.k1 || opt.id), opt.k2 || opt.text || opt.name || String(opt.k1 || opt.id));
      }
    }
  }
  return options;
}

/** 解析计算字段缓存 k36.k1（关联 k18、公式 k19、查找引用 k20 等服务端渲染值） */
function parseComputedCacheK36(k36) {
  if (!k36 || typeof k36.k1 !== 'string' || !k36.k1.trim()) return null;
  try {
    const parsed = JSON.parse(k36.k1);
    const items = Array.isArray(parsed?.data) ? parsed.data : [];
    const texts = [];
    let singleLink = '';
    for (const item of items) {
      if (item === null || item === undefined) continue;
      if (typeof item === 'string' || typeof item === 'number') {
        texts.push(String(item));
      } else if (typeof item === 'object') {
        const t = item.text ?? item.name ?? item.title ?? item.value ?? '';
        if (t !== '' && t !== null && t !== undefined) {
          texts.push(String(t));
          if (items.length === 1 && (item.link || item.url)) {
            singleLink = String(item.link || item.url);
          }
        }
      }
    }
    const joined = texts.join(', ').trim();
    if (!joined) return null;
    return singleLink ? { value: joined, text: joined, hyperlink: singleLink } : { value: joined, text: joined };
  } catch {
    return null;
  }
}

/** 格式化富文本 / 选项 / 人员 / 附件 / 超链接数组 */
function formatSmartArray(arr, typeId, options, userMap) {
  if (!Array.isArray(arr) || arr.length === 0) return null;

  // 文本富文本段 (type 1): 各 run 连续拼接，不插入逗号
  if (typeId === 1) {
    const text = arr
      .map((item) => {
        if (item === null || item === undefined) return '';
        if (typeof item === 'string' || typeof item === 'number') return String(item);
        return String(item.k2 ?? item.text ?? item.name ?? item.title ?? '');
      })
      .join('');
    return text ? { value: text, text } : null;
  }

  // 超链接字段 (type 8): [{ k1: 'url', k2: 显示名, k3: 链接地址 }]
  if (typeId === 8) {
    const links = [];
    for (const item of arr) {
      if (!item) continue;
      if (typeof item === 'string') {
        links.push({ label: item, url: item });
      } else if (typeof item === 'object') {
        const url = String(item.k3 || item.url || item.link || '').trim();
        const label = String(item.k2 || item.text || item.name || url).trim();
        if (label || url) links.push({ label: label || url, url });
      }
    }
    if (links.length === 0) return null;
    if (links.length === 1) {
      const { label, url } = links[0];
      return url
        ? { value: label, text: label, hyperlink: url }
        : { value: label, text: label };
    }
    const joined = links.map((l) => (l.url && l.label !== l.url ? `${l.label} (${l.url})` : l.label)).join(', ');
    return { value: joined, text: joined };
  }

  // 单选/多选/人员/图片/附件/关联等数组字段
  const parts = [];
  for (const item of arr) {
    if (item === null || item === undefined) continue;
    if (typeof item === 'string' || typeof item === 'number') {
      const s = String(item);
      parts.push(options.get(s) || userMap.get(s) || s);
    } else if (typeof item === 'object') {
      const idKey = item.k1 ? String(item.k1) : '';
      const txt =
        item.text ||
        item.k2 ||
        item.name ||
        item.title ||
        item.url ||
        item.k3 ||
        item.link ||
        (idKey ? options.get(idKey) || userMap.get(idKey) || idKey : '');
      if (txt) parts.push(String(txt));
    }
  }
  const joined = parts.join(', ');
  return joined ? { value: joined, text: joined } : null;
}

/** 解析单条记录中某个字段的值，还原为人类可读字符串与原始值 */
function formatSmartFieldValue(rawVal, fieldDef, userMap) {
  if (rawVal === null || rawVal === undefined) return null;

  const options = buildOptionMap(fieldDef);

  // 基础标量值
  if (typeof rawVal === 'string' || typeof rawVal === 'number' || typeof rawVal === 'boolean') {
    if (typeof rawVal === 'boolean') return { value: rawVal, text: rawVal ? '是' : '否' };
    const mapped = options.get(String(rawVal)) || userMap.get(String(rawVal));
    if (mapped !== undefined) return { value: mapped, text: mapped };
    return { value: rawVal, text: String(rawVal) };
  }

  if (Array.isArray(rawVal)) {
    return formatSmartArray(rawVal, fieldDef?.k31, options, userMap);
  }

  if (typeof rawVal === 'object') {
    // 腾讯智能表格标准单元格信封：{ k<typeId>: 实际值, k30: 字段类型, k31: 编辑者UID, k32: 编辑时间, k36?: 计算缓存 }
    const isTypedEnvelope = 'k30' in rawVal || 'k31' in rawVal || 'k32' in rawVal || 'k36' in rawVal;

    // 1) 优先读取计算字段缓存 k36（关联 k18、公式 k19、查找引用 k20 等）
    if (rawVal.k36) {
      const cached = parseComputedCacheK36(rawVal.k36);
      if (cached) return cached;
    }

    if (isTypedEnvelope) {
      const typeId = rawVal.k30 ?? fieldDef?.k31;
      const payload = typeId !== undefined ? rawVal[`k${typeId}`] : undefined;
      if (payload === null || payload === undefined || payload === '') return null;

      // 自动编号 (type 25): { k1: "1", k2: "REQ-20260410-0001", k3: "hash" }
      if (typeId === 25 && typeof payload === 'object') {
        const code = payload.k2 || payload.k1 || '';
        return code ? { value: String(code), text: String(code) } : null;
      }

      // 进度字段 (type 14): 数值百分比（如 10 -> 10%，XLSX 保留真实百分比格式）
      if (typeId === 14 && (typeof payload === 'number' || (typeof payload === 'string' && payload.trim() !== ''))) {
        const n = Number(payload);
        if (Number.isFinite(n)) {
          const isPercent = fieldDef?.k14?.k1 === 0 || fieldDef?.k14?.k1 === undefined;
          if (isPercent) {
            return { value: n / 100, text: `${n}%`, style: { numFmt: '0%' } };
          }
          return { value: n, text: String(n) };
        }
      }

      // 日期 / 创建时间 / 修改时间 (type 4 / 21 / 22)
      if (typeId === 4 || typeId === 21 || typeId === 22) {
        const fmt = fieldDef?.[`k${typeId}`]?.k1 || fieldDef?.k4?.k1 || '';
        const formatted = formatSmartDate(payload, fmt);
        if (formatted) return { value: formatted, text: formatted };
      }

      // 数字 / 货币 / 评分 (type 2 / 13)
      if ((typeId === 2 || typeId === 13) && (typeof payload === 'number' || typeof payload === 'string')) {
        const n = Number(payload);
        if (Number.isFinite(n)) return { value: n, text: String(payload) };
      }

      // 电话 / 邮箱 (type 15 / 16): 保持字符串，避免 Excel 转成科学计数法
      if (typeId === 15 || typeId === 16) {
        const s = String(payload).trim();
        return s ? { value: s, text: s } : null;
      }

      // 复选框 (type 3 / boolean)
      if (typeof payload === 'boolean') {
        return { value: payload, text: payload ? '是' : '否' };
      }

      if (Array.isArray(payload)) {
        return formatSmartArray(payload, typeId, options, userMap);
      }

      if (typeof payload === 'string' || typeof payload === 'number') {
        const s = String(payload);
        const mapped = options.get(s) || userMap.get(s);
        if (mapped !== undefined) return { value: mapped, text: mapped };
        return { value: payload, text: s };
      }

      if (typeof payload === 'object') {
        const txt = payload.k2 || payload.text || payload.name || payload.title || payload.k1 || '';
        return txt ? { value: String(txt), text: String(txt) } : null;
      }

      return null;
    }

    // 2) 兼容非信封精简对象（旧版数据结构或单元测试 fixture）
    if (typeof rawVal.k1 === 'boolean') {
      return { value: rawVal.k1, text: rawVal.k1 ? '是' : '否' };
    }
    if (rawVal.k1 !== undefined && typeof rawVal.k1 === 'number' && fieldDef?.k31 === 4) {
      const formatted = formatSmartDate(rawVal.k1, fieldDef?.k4?.k1);
      if (formatted) return { value: formatted, text: formatted };
    }
    if (Array.isArray(rawVal.k1)) {
      return formatSmartArray(rawVal.k1, fieldDef?.k31, options, userMap);
    }
    if (typeof rawVal.k1 === 'string' || typeof rawVal.k1 === 'number') {
      const s = String(rawVal.k1);
      if (fieldDef?.k31 === 4 && /^\d{12,13}$/.test(s)) {
        const formatted = formatSmartDate(s, fieldDef?.k4?.k1);
        if (formatted) return { value: formatted, text: formatted };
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
  }

  return null;
}

/** 过滤出真正的智能表格数据子表（排除 dashboard 仪表盘、收集表、隐藏标签页） */
export function filterSmartSheetHeaders(headerList) {
  if (!Array.isArray(headerList)) return [];
  return headerList.filter((h) => h && !h.hidden && (!h.type || h.type === 'smartsheet'));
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
  const dataHeaders = filterSmartSheetHeaders(headerList);
  const activeTabId = params.tab || dataHeaders[0]?.id || headerList[0]?.id || '';

  const sheets = [];

  if (dataHeaders.length > 0) {
    const targets = exportAll
      ? dataHeaders
      : dataHeaders.filter((h) => h.id === activeTabId);
    const listToExport = targets.length > 0 ? targets : [dataHeaders[0]];

    log(`检测到智能表格，共 ${dataHeaders.length} 张数据子表（总标签 ${headerList.length}），本次导出 ${listToExport.length} 张`);

    for (const tabInfo of listToExport) {
      const tabId = tabInfo.id;
      const tabName = tabInfo.name || tabInfo.title || tabId;
      onProgress?.(`正在解析子表「${tabName}」...`);

      let parsedSheet = null;
      // 当前已激活子表优先尝试复用内存中的 clientVars，并核对子表 ID 防止 SPA 切页错位
      if (tabId === activeTabId && Array.isArray(ccv.initialAttributedText?.text)) {
        const inlineB64 = ccv.initialAttributedText.text[0]?.smartsheet || '';
        if (inlineB64) {
          try {
            const jsonText = await inflateBase64Zlib(inlineB64);
            const candidate = parseSmartSheetPayload(jsonText, tabName);
            if (!candidate.id || candidate.id === 'smartsheet' || candidate.id === tabId) {
              parsedSheet = candidate;
            }
          } catch (e) {
            warn(`解析内联智能表子表 ${tabName} 失败，改走接口拉取`, e);
          }
        }
      }
      if (!parsedSheet) {
        try {
          const b64 = await fetchSmartSheetTabBase64(params, tabId);
          if (b64) {
            const jsonText = await inflateBase64Zlib(b64);
            parsedSheet = parseSmartSheetPayload(jsonText, tabName);
          }
        } catch (e) {
          warn(`拉取智能表子表 ${tabName} 失败`, e);
        }
      }
      if (parsedSheet) {
        sheets.push(parsedSheet);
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
