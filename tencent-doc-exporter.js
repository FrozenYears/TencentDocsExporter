// ==UserScript==
// @name         腾讯文档导出 - Tencent Docs Exporter
// @name:zh-CN   腾讯文档导出 - 全格式支持 & 绕过复制打印限制
// @namespace    https://greasyfork.org/users/1548809
// @version      2.0.0
// @description  Export Tencent Docs (docs.qq.com & doc.weixin.qq.com) including Docs, Smart Canvas, Sheets, Smart Sheets, Slides, Mind Maps, Boards, Forms, PDFs, Markdown, and Resumes to MD/XLSX/CSV/HTML/PDF/ZIP.
// @description:zh-CN 腾讯文档 & 企业微信文档全格式增强导出：支持文档、智能文档、表格、智能表格、幻灯片、脑图/流程图/白板、收集表、PDF、Markdown、简历，绕过禁止复制/打印/导出限制，支持导出 Markdown / XLSX / CSV / HTML / PDF / 含图 ZIP。
// @author       FrozenYears
// @icon         data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='22' fill='%2307c160'/><path d='M30 22h28l16 16v40a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V28a6 6 0 0 1 6-6z' fill='%23fff'/><path d='M58 22v16h16' fill='%23c8f2dc'/><path d='M36 52h28M36 63h20' stroke='%2307c160' stroke-width='5' stroke-linecap='round'/></svg>
// @match        https://docs.qq.com/doc/*
// @match        https://docs.qq.com/sheet/*
// @match        https://docs.qq.com/slide/*
// @match        https://docs.qq.com/aio/*
// @match        https://docs.qq.com/smartcanvas/*
// @match        https://docs.qq.com/smartsheet/*
// @match        https://docs.qq.com/board/*
// @match        https://docs.qq.com/mind/*
// @match        https://docs.qq.com/flowchart/*
// @match        https://docs.qq.com/form/*
// @match        https://docs.qq.com/pdf/*
// @match        https://docs.qq.com/markdown/*
// @match        https://docs.qq.com/resume/*
// @match        https://doc.weixin.qq.com/doc/*
// @match        https://doc.weixin.qq.com/sheet/*
// @match        https://doc.weixin.qq.com/slide/*
// @match        https://doc.weixin.qq.com/aio/*
// @match        https://doc.weixin.qq.com/smartcanvas/*
// @match        https://doc.weixin.qq.com/smartsheet/*
// @match        https://doc.weixin.qq.com/board/*
// @match        https://doc.weixin.qq.com/mind/*
// @match        https://doc.weixin.qq.com/flowchart/*
// @match        https://doc.weixin.qq.com/form/*
// @match        https://doc.weixin.qq.com/forms/*
// @match        https://doc.weixin.qq.com/formcol/*
// @match        https://doc.weixin.qq.com/pdf/*
// @match        https://doc.weixin.qq.com/markdown/*
// @match        https://doc.weixin.qq.com/txdoc/*
// @grant        unsafeWindow
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      *
// @license      MIT
// @charset      UTF-8
// @homepageURL  https://github.com/FrozenYears/TencentDocsExporter
// @supportURL   https://github.com/FrozenYears/TencentDocsExporter/issues
// @run-at       document-idle
// ==/UserScript==

(() => {
  // src/core/env.js
  var SCRIPT_VERSION = "2.0.0";
  var LOG_PREFIX = "[腾讯文档导出]";
  function getPageWindow() {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) return unsafeWindow;
    } catch (_) {
    }
    return window;
  }
  function log(msg, ...args) {
    console.log(`%c${LOG_PREFIX}%c ${msg}`, "color:#07c160;font-weight:bold", "color:inherit", ...args);
  }
  function warn(msg, ...args) {
    console.warn(`${LOG_PREFIX} ${msg}`, ...args);
  }
  function errorLog(msg, ...args) {
    console.error(`${LOG_PREFIX} ${msg}`, ...args);
  }
  function sanitizeFileName(name, fallback = "未命名文档") {
    const cleaned = String(name || "").replace(/[\x00-\x1f<>:"/\\|?*]/g, "_").replace(/\s+/g, " ").trim().slice(0, 100);
    return cleaned || fallback;
  }
  function getXsrfToken() {
    try {
      const match = document.cookie.match(/(?:^|;\s*)TOK=([^;]+)/);
      return match ? decodeURIComponent(match[1]) : "";
    } catch (_) {
      return "";
    }
  }
  function extractDocParams() {
    const win = getPageWindow();
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const pathParts = url.pathname.split("/").filter(Boolean);
    const cv = win.clientVars || {};
    const bcv = win.basicClientVars || {};
    const padInfo = bcv.docInfo?.padInfo || bcv.padData || {};
    let pathId = "";
    for (let i = pathParts.length - 1; i >= 0; i--) {
      const seg = pathParts[i];
      if (!["page", "edit", "view", "index", "word", "excel", "ppt", "wedoc"].includes(seg)) {
        pathId = seg;
        break;
      }
    }
    const scode = params.get("scode") || cv.scode || "";
    const urlDocId = params.get("docid") || params.get("id") || pathId || "";
    const localPadId = cv.localPadId || cv.padId || padInfo.padId || padInfo.localPadId || "";
    const domainId = cv.domainId || padInfo.domainId || "";
    const globalPadId = cv.globalPadId || cv.collab_client_vars?.globalPadId || (domainId && localPadId ? `${domainId}$${localPadId}` : "") || "";
    const rawTitle = cv.padTitle || cv.title || padInfo.padTitle || padInfo.title || document.title.replace(/\s*[-–—]\s*(腾讯文档|企业微信文档|Tencent Docs).*$/i, "").replace(/^🐴\s*/, "") || "未命名文档";
    const creator = cv.creatorNick || cv.userName || bcv.docInfo?.ownerInfo?.nickName || bcv.userInfo?.nickName || "未知";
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
      tab: params.get("tab") || params.get("pageId") || "",
      xsrf: getXsrfToken(),
      title: String(rawTitle).trim() || "未命名文档",
      creator: String(creator).trim() || "未知"
    };
  }
  async function inflateBase64Zlib(b64) {
    if (!b64) return "";
    let normalized = String(b64).replace(/-/g, "+").replace(/_/g, "/").trim();
    while (normalized.length % 4 !== 0) normalized += "=";
    const binStr = atob(normalized);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    if (typeof DecompressionStream === "undefined") {
      throw new Error("当前浏览器不支持 DecompressionStream，请升级浏览器");
    }
    for (const format of ["deflate", "deflate-raw"]) {
      try {
        const ds = new DecompressionStream(format);
        const writer = ds.writable.getWriter();
        writer.write(bytes);
        writer.close();
        const resp = new Response(ds.readable);
        return await resp.text();
      } catch (_) {
      }
    }
    throw new Error("zlib 数据解压失败");
  }
  function escapeHtml(text) {
    return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function escapeXml(text) {
    return String(text ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // src/core/detector.js
  var DOC_TYPES = {
    DOC: "doc",
    SMARTCANVAS: "smartcanvas",
    SHEET: "sheet",
    SMARTSHEET: "smartsheet",
    SLIDE: "slide",
    BOARD: "board",
    MIND: "mind",
    FLOWCHART: "flowchart",
    FORM: "form",
    PDF: "pdf",
    MARKDOWN: "markdown",
    RESUME: "resume",
    UNKNOWN: "unknown"
  };
  var DOC_TYPE_META = {
    [DOC_TYPES.DOC]: { label: "在线文档", icon: "📄", badge: "DOC" },
    [DOC_TYPES.SMARTCANVAS]: { label: "智能文档", icon: "✨", badge: "AIO" },
    [DOC_TYPES.SHEET]: { label: "在线表格", icon: "📊", badge: "SHEET" },
    [DOC_TYPES.SMARTSHEET]: { label: "智能表格", icon: "🗂️", badge: "SMART" },
    [DOC_TYPES.SLIDE]: { label: "幻灯片", icon: "📽️", badge: "SLIDE" },
    [DOC_TYPES.BOARD]: { label: "白板", icon: "🎨", badge: "BOARD" },
    [DOC_TYPES.MIND]: { label: "思维导图", icon: "🧠", badge: "MIND" },
    [DOC_TYPES.FLOWCHART]: { label: "流程图", icon: "🔀", badge: "FLOW" },
    [DOC_TYPES.FORM]: { label: "收集表", icon: "📋", badge: "FORM" },
    [DOC_TYPES.PDF]: { label: "PDF 文档", icon: "📕", badge: "PDF" },
    [DOC_TYPES.MARKDOWN]: { label: "Markdown", icon: "📝", badge: "MD" },
    [DOC_TYPES.RESUME]: { label: "在线简历", icon: "👤", badge: "RESUME" },
    [DOC_TYPES.UNKNOWN]: { label: "未知文档", icon: "📁", badge: "DOC" }
  };
  function isDocumentPage(urlStr = window.location.href) {
    try {
      const u = new URL(urlStr);
      const p = u.pathname.toLowerCase();
      if (p === "/doc/wedoc/index" || p.startsWith("/doc/wedoc/") || p.startsWith("/desktop") || p.startsWith("/scenario/")) {
        return false;
      }
      return /^\/(doc|sheet|slide|aio|smartcanvas|smartsheet|board|mind|flowchart|form|forms|formcol|pdf|markdown|resume|txdoc)\b/.test(p);
    } catch (_) {
      return false;
    }
  }
  function detectDocTypeFromSignals({ pathname = "", padType = "", globals = {} }) {
    const p = String(pathname).toLowerCase();
    const pt = String(padType).toLowerCase();
    if (p.startsWith("/smartsheet")) return DOC_TYPES.SMARTSHEET;
    if (p.startsWith("/aio") || p.startsWith("/smartcanvas")) return DOC_TYPES.SMARTCANVAS;
    if (p.startsWith("/sheet") || p.startsWith("/txdoc/excel")) return DOC_TYPES.SHEET;
    if (p.startsWith("/slide") || p.startsWith("/txdoc/ppt")) return DOC_TYPES.SLIDE;
    if (p.startsWith("/mind")) return DOC_TYPES.MIND;
    if (p.startsWith("/flowchart")) return DOC_TYPES.FLOWCHART;
    if (p.startsWith("/board")) return DOC_TYPES.BOARD;
    if (p.startsWith("/form") || p.startsWith("/forms") || p.startsWith("/formcol")) return DOC_TYPES.FORM;
    if (p.startsWith("/pdf")) return DOC_TYPES.PDF;
    if (p.startsWith("/markdown")) return DOC_TYPES.MARKDOWN;
    if (p.startsWith("/resume")) return DOC_TYPES.RESUME;
    if (p.startsWith("/txdoc/word")) return DOC_TYPES.DOC;
    if (pt === "smartsheet") return DOC_TYPES.SMARTSHEET;
    if (pt === "smartcanvas" || pt === "aio") return DOC_TYPES.SMARTCANVAS;
    if (pt === "sheet") return DOC_TYPES.SHEET;
    if (pt === "slide" || pt === "ppt") return DOC_TYPES.SLIDE;
    if (pt === "mind") return DOC_TYPES.MIND;
    if (pt === "flowchart") return DOC_TYPES.FLOWCHART;
    if (pt === "board" || pt === "smartwhiteboard") return DOC_TYPES.BOARD;
    if (pt === "form") return DOC_TYPES.FORM;
    if (pt === "pdf") return DOC_TYPES.PDF;
    if (pt === "markdown") return DOC_TYPES.MARKDOWN;
    if (pt === "resume") return DOC_TYPES.RESUME;
    if (globals.hasCoreEditor || globals.hasSmartCanvasApp) return DOC_TYPES.SMARTCANVAS;
    if (globals.hasSmartSheet) return DOC_TYPES.SMARTSHEET;
    if (globals.hasSpreadsheetApp) return DOC_TYPES.SHEET;
    if (globals.hasPdfViewer) return DOC_TYPES.PDF;
    if (globals.hasMarkdownDB) return DOC_TYPES.MARKDOWN;
    if (globals.hasBoard) return DOC_TYPES.BOARD;
    if (globals.hasSlideRenderData) return DOC_TYPES.SLIDE;
    if (p.startsWith("/doc") || pt === "doc") return DOC_TYPES.DOC;
    return DOC_TYPES.UNKNOWN;
  }
  function detectCurrentDocType() {
    const win = getPageWindow();
    const cv = win.clientVars || {};
    const bcv = win.basicClientVars || {};
    const padType = cv.padType || cv.collab_client_vars?.padType || bcv.docInfo?.padInfo?.padType || bcv.padType || "";
    return detectDocTypeFromSignals({
      pathname: window.location.pathname,
      padType,
      globals: {
        hasCoreEditor: Boolean(win.__coreEditor),
        hasSmartCanvasApp: Boolean(win.SmartCanvasApp),
        hasSmartSheet: Boolean(win.ContainerApp?.containerSdk?.smartSheetSdk),
        hasSpreadsheetApp: Boolean(win.SpreadsheetApp),
        hasPdfViewer: Boolean(win.PDFViewerApplication),
        hasMarkdownDB: Boolean(win.MarkdownDB),
        hasBoard: Boolean(win.__board),
        hasSlideRenderData: Boolean(win.renderData?.slideRenderData)
      }
    });
  }

  // src/core/config.js
  var STORAGE_KEY = "tde_config_v2";
  var DEFAULT_CONFIG = {
    buttonPosition: "bottom-right",
    // 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
    customPos: null,
    // 用户拖拽后的自定义坐标 { x: number, y: number }，为 null 时走预设角落
    collapsed: false,
    // 是否收起为极简圆标
    includeFrontMeta: true,
    // Markdown/HTML/DOCX 顶部是否包含来源/作者/导出时间元信息
    autoCopyText: true,
    // 导出文本类格式（MD/TXT/CSV）时是否顺带复制到剪贴板
    useImageTag: false,
    // Markdown 图片使用 <img> 还是 ![](url)
    exportAllSheets: true,
    // 表格/智能表格是否导出全部工作表（false 则仅导出当前工作表）
    preserveFormulas: false,
    // XLSX 导出时是否保留原始公式（false 则优先写计算后的值以防跨软件兼容问题）
    zipIncludeAssets: true,
    // ZIP 离线包是否自动下载并本地化图片
    theme: "auto"
    // 'auto' | 'light' | 'dark'
  };
  function readRaw() {
    try {
      if (typeof GM_getValue === "function") {
        const val = GM_getValue(STORAGE_KEY, null);
        if (val && typeof val === "string") return JSON.parse(val);
        if (val && typeof val === "object") return val;
      }
    } catch (_) {
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
    }
    return {};
  }
  function writeRaw(obj) {
    const serialized = JSON.stringify(obj);
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(STORAGE_KEY, serialized);
        return;
      }
    } catch (_) {
    }
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (_) {
    }
  }
  var cachedConfig = null;
  var listeners = /* @__PURE__ */ new Set();
  function getConfig() {
    if (!cachedConfig) {
      cachedConfig = { ...DEFAULT_CONFIG, ...readRaw() };
    }
    return cachedConfig;
  }
  function updateConfig(patch) {
    cachedConfig = { ...getConfig(), ...patch };
    writeRaw(cachedConfig);
    for (const fn of listeners) {
      try {
        fn(cachedConfig);
      } catch (_) {
      }
    }
    return cachedConfig;
  }
  function resetConfig() {
    cachedConfig = { ...DEFAULT_CONFIG };
    writeRaw(cachedConfig);
    for (const fn of listeners) {
      try {
        fn(cachedConfig);
      } catch (_) {
      }
    }
    return cachedConfig;
  }
  function onConfigChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // src/adapters/doc.js
  var CTRL = {
    TABLE_HEADER_START: "",
    TABLE_CELL_SEP: "\x07",
    TABLE_ROW_START: "",
    CODE_BLOCK_MARK: "",
    CODE_INLINE_MARK: "",
    HEADING_MARK: "\b"
  };
  function cleanControlChars(text, preserveLeadingSpace = false) {
    let out = "";
    for (const ch of String(text || "")) {
      const code = ch.charCodeAt(0);
      if (code < 32) {
        if (ch === "	") out += "  ";
        continue;
      }
      out += ch;
    }
    return preserveLeadingSpace ? out.replace(/\s+$/, "") : out.replace(/\s+/g, " ").trim();
  }
  function parseHyperlinkText(text) {
    const spans = [];
    const regex = /HYPERLINK\s+(\S+)\s+(\S+)/g;
    let lastIdx = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIdx) {
        spans.push({ text: text.slice(lastIdx, match.index) });
      }
      let url = match[1];
      try {
        url = decodeURIComponent(url);
      } catch (_) {
      }
      const display = match[2] === "normalLink" ? url : match[2];
      spans.push({ text: display, link: url });
      lastIdx = regex.lastIndex;
    }
    if (lastIdx < text.length) {
      spans.push({ text: text.slice(lastIdx) });
    }
    return spans;
  }
  function parseDocMutations(apiData, fallbackTitle = "未命名文档", fallbackCreator = "未知") {
    const cv = apiData?.clientVars || apiData || {};
    const textList = cv?.collab_client_vars?.initialAttributedText?.text;
    const textData = Array.isArray(textList) ? textList[0] : null;
    const mutations = textData?.commands?.[0]?.mutations;
    if (!Array.isArray(mutations) || mutations.length === 0 || typeof mutations[0]?.s !== "string") {
      return null;
    }
    const rawText = mutations[0].s;
    log(`Doc mutations 解析: ${rawText.length} 字符, ${mutations.length} 条指令`);
    const charFormats = /* @__PURE__ */ new Map();
    const paraMeta = /* @__PURE__ */ new Map();
    const imageEntries = [];
    const linkRanges = [];
    for (const m of mutations) {
      if (m.ty !== "mp" || !m.pr) continue;
      const bi = m.bi || 0;
      const ei = m.ei || 0;
      if (m.pr.run) {
        const run = m.pr.run;
        let heading = 0;
        if (run.sz?.val) {
          const sz = Number(run.sz.val);
          if (sz >= 440) heading = 1;
          else if (sz >= 340) heading = 2;
          else if (sz >= 280) heading = 3;
          else if (sz >= 240) heading = 4;
        }
        const bold = run.b?.val === true;
        const italic = run.i?.val === true;
        const strike = run.strike?.val === true;
        const code = Boolean(run.bgclr?.val) || /mono|consolas|courier|menlo/i.test(run.rFonts?.ascii || "");
        const linkUrl = run.hyperlink?.url || run.link?.url || "";
        if (heading || bold || italic || strike || code || linkUrl) {
          for (let i = bi; i < ei; i++) {
            let fmt = charFormats.get(i);
            if (!fmt) {
              fmt = {};
              charFormats.set(i, fmt);
            }
            if (heading && (!fmt.heading || heading < fmt.heading)) fmt.heading = heading;
            if (bold) fmt.bold = true;
            if (italic) fmt.italic = true;
            if (strike) fmt.strike = true;
            if (code) fmt.code = true;
            if (linkUrl) fmt.link = linkUrl;
          }
        }
      }
      const p = m.pr.p || m.pr.paragraph || m.pr.para;
      if (p) {
        const meta = paraMeta.get(bi) || {};
        if (p.outlineLvl?.val !== void 0) {
          const lvl = Number(p.outlineLvl.val) + 1;
          if (lvl >= 1 && lvl <= 6) meta.heading = lvl;
        }
        if (p.pStyle?.val) {
          const hm = String(p.pStyle.val).match(/heading\s*(\d)|title/i);
          if (hm) meta.heading = hm[1] ? Math.min(6, Number(hm[1])) : 1;
        }
        if (p.numPr) {
          meta.list = true;
          meta.listLevel = Number(p.numPr.ilvl?.val || 0);
          meta.ordered = Boolean(p.numPr.numId?.val && String(p.numPr.fmt || "").includes("decimal"));
        }
        if (p.quote || p.blockquote) meta.quote = true;
        if (p.codeBlock || p.code) meta.codeBlock = true;
        paraMeta.set(bi, meta);
      }
      if (m.pr.hyperlink?.url || m.pr.field?.url) {
        linkRanges.push({ bi, ei, url: m.pr.hyperlink?.url || m.pr.field?.url });
      }
      if (m.pr.drawing) {
        try {
          const pic = m.pr.drawing.inlineKeyword?.graphic?.graphicData?.pic || m.pr.drawing.pic;
          const url = pic?.blipFill?.blip?.embed || m.pr.drawing.url || "";
          if (url && String(url).startsWith("http")) {
            const wMatch = url.match(/[?&]w=(\d+)/);
            const hMatch = url.match(/[?&]h=(\d+)/);
            imageEntries.push({
              pos: bi,
              url,
              alt: pic?.nvPicPr?.cNvPr?.descr || pic?.nvPicPr?.cNvPr?.name || "image",
              width: wMatch ? parseInt(wMatch[1], 10) : void 0,
              height: hMatch ? parseInt(hMatch[1], 10) : void 0
            });
          }
        } catch (_) {
        }
      }
    }
    for (const lr of linkRanges) {
      for (let i = lr.bi; i < lr.ei; i++) {
        let fmt = charFormats.get(i);
        if (!fmt) {
          fmt = {};
          charFormats.set(i, fmt);
        }
        if (!fmt.link) fmt.link = lr.url;
      }
    }
    imageEntries.sort((a, b) => a.pos - b.pos);
    const lines = rawText.split("\r");
    const blocks = [];
    const images = [];
    let inTable = false;
    let tableRows = [];
    let inCode = false;
    let codeLines = [];
    let charPos = 0;
    let imgCursor = 0;
    const flushTable = () => {
      if (!inTable) return;
      const valid = tableRows.filter((r) => r.some((c) => c.length > 0));
      if (valid.length > 0) {
        const maxCols = Math.max(...valid.map((r) => r.length));
        const normalized = valid.map((r) => {
          const copy = [...r];
          while (copy.length < maxCols) copy.push("");
          return copy;
        });
        blocks.push({ type: "table", rows: normalized });
      }
      tableRows = [];
      inTable = false;
    };
    const flushCode = () => {
      if (!inCode) return;
      while (codeLines.length > 0 && codeLines[0].trim() === "") codeLines.shift();
      while (codeLines.length > 0 && codeLines[codeLines.length - 1].trim() === "") codeLines.pop();
      if (codeLines.length > 0) {
        blocks.push({ type: "code", lang: "", code: codeLines.join("\n") });
      }
      codeLines = [];
      inCode = false;
    };
    const buildSpansForLine = (line, lineStart) => {
      const plain = cleanControlChars(line);
      if (!plain) return [];
      if (plain.includes("HYPERLINK ")) return parseHyperlinkText(plain);
      const spans = [];
      let buf = "";
      let curKey = "";
      let curFmt = null;
      const pushBuf = () => {
        if (!buf) return;
        spans.push({
          text: buf,
          bold: Boolean(curFmt?.bold),
          italic: Boolean(curFmt?.italic),
          strike: Boolean(curFmt?.strike),
          code: Boolean(curFmt?.code),
          link: curFmt?.link || ""
        });
        buf = "";
      };
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        const code = ch.charCodeAt(0);
        if (code < 32) {
          if (ch === "	") buf += " ";
          continue;
        }
        const fmt = charFormats.get(lineStart + i) || {};
        const key = `${fmt.bold ? 1 : 0}${fmt.italic ? 1 : 0}${fmt.strike ? 1 : 0}${fmt.code ? 1 : 0}|${fmt.link || ""}`;
        if (key !== curKey) {
          pushBuf();
          curKey = key;
          curFmt = fmt;
        }
        buf += ch;
      }
      pushBuf();
      return spans;
    };
    const docTitle = cleanControlChars(cv.padTitle || cv.title || fallbackTitle) || "未命名文档";
    const docCreator = cv.creatorNick || cv.userName || fallbackCreator;
    let skippedDupTitle = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineStart = charPos;
      charPos += line.length + 1;
      while (imgCursor < imageEntries.length && imageEntries[imgCursor].pos < charPos) {
        const img = imageEntries[imgCursor++];
        if (img.pos < lineStart) continue;
        flushTable();
        flushCode();
        blocks.push({ type: "image", url: img.url, alt: img.alt, width: img.width, height: img.height });
        images.push({ url: img.url, alt: img.alt, width: img.width, height: img.height });
      }
      const plainPreserve = cleanControlChars(line, true);
      const plain = plainPreserve.trim();
      if (line.startsWith(CTRL.TABLE_HEADER_START)) {
        flushCode();
        flushTable();
        inTable = true;
        tableRows.push([cleanControlChars(line.slice(1))]);
        continue;
      }
      if (line.startsWith(CTRL.TABLE_CELL_SEP + CTRL.TABLE_ROW_START)) {
        flushCode();
        if (!inTable) inTable = true;
        tableRows.push([cleanControlChars(line.slice(2))]);
        continue;
      }
      if (line.startsWith(CTRL.TABLE_CELL_SEP)) {
        flushCode();
        if (!inTable) {
          inTable = true;
          tableRows.push([]);
        }
        if (tableRows.length === 0) tableRows.push([]);
        tableRows[tableRows.length - 1].push(cleanControlChars(line.slice(1)));
        continue;
      }
      if (!plain || line.trim() === CTRL.HEADING_MARK) {
        flushTable();
        if (inCode) codeLines.push("");
        continue;
      }
      flushTable();
      const pMeta = paraMeta.get(lineStart) || {};
      let visibleCount = 0;
      let codeCount = 0;
      let maxHeading = pMeta.heading || 0;
      for (let j = 0; j < line.length; j++) {
        if (line.charCodeAt(j) < 32) continue;
        visibleCount++;
        const fmt = charFormats.get(lineStart + j);
        if (fmt?.code) codeCount++;
        if (fmt?.heading && (!maxHeading || fmt.heading < maxHeading)) maxHeading = fmt.heading;
      }
      const isCodeBlockLine = line.includes(CTRL.CODE_BLOCK_MARK) || pMeta.codeBlock || visibleCount > 0 && codeCount / visibleCount >= 0.85 && !maxHeading;
      if (isCodeBlockLine) {
        inCode = true;
        codeLines.push(plainPreserve);
        continue;
      }
      flushCode();
      if (!skippedDupTitle && blocks.length === 0 && plain === docTitle) {
        skippedDupTitle = true;
        continue;
      }
      const spans = buildSpansForLine(line, lineStart);
      if (spans.length === 0) continue;
      if (maxHeading > 0) {
        blocks.push({ type: "heading", level: Math.min(6, maxHeading), spans });
        continue;
      }
      if (pMeta.quote) {
        blocks.push({ type: "blockquote", spans });
        continue;
      }
      if (pMeta.list || /^[•·▪◦●]\s+/.test(plain)) {
        const cleanedSpans = spans.map(
          (sp, idx) => idx === 0 ? { ...sp, text: sp.text.replace(/^[•·▪◦●]\s*/, "") } : sp
        );
        blocks.push({
          type: "list_item",
          ordered: Boolean(pMeta.ordered),
          indent: pMeta.listLevel || 0,
          spans: cleanedSpans
        });
        continue;
      }
      const olMatch = plain.match(/^(\d+)[.)]\s+/);
      if (olMatch) {
        const cleanedSpans = spans.map(
          (sp, idx) => idx === 0 ? { ...sp, text: sp.text.replace(/^\d+[.)]\s+/, "") } : sp
        );
        blocks.push({
          type: "list_item",
          ordered: true,
          index: Number(olMatch[1]),
          indent: 0,
          spans: cleanedSpans
        });
        continue;
      }
      if (line.includes(CTRL.CODE_INLINE_MARK) && spans.every((s) => !s.code)) {
        blocks.push({ type: "paragraph", spans: spans.map((s) => ({ ...s, code: true })) });
        continue;
      }
      blocks.push({ type: "paragraph", spans });
    }
    flushTable();
    flushCode();
    while (imgCursor < imageEntries.length) {
      const img = imageEntries[imgCursor++];
      blocks.push({ type: "image", url: img.url, alt: img.alt, width: img.width, height: img.height });
      images.push({ url: img.url, alt: img.alt, width: img.width, height: img.height });
    }
    return {
      kind: "document",
      title: docTitle,
      creator: docCreator,
      sourceType: "doc",
      blocks,
      images
    };
  }
  function extractDocumentFromDom(rootSelectors, params, sourceType = "doc") {
    let root = null;
    for (const sel of rootSelectors) {
      const el = document.querySelector(sel);
      if (el && (el.innerText || "").trim().length > 0) {
        root = el;
        break;
      }
    }
    if (!root) root = document.body;
    const blocks = [];
    const images = [];
    const seenText = /* @__PURE__ */ new Set();
    const walk = (node) => {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      const role = (node.getAttribute("role") || "").toLowerCase();
      if (node.id === "tde-root-host" || node.getAttribute("aria-hidden") === "true" || ["button", "nav", "header", "footer", "aside", "script", "style", "noscript"].includes(tag) || ["toolbar", "menubar", "menu", "dialog", "navigation", "status", "alert"].includes(role) || /toolbar|titlebar|header|sidebar|comment|modal|menu|tooltip|nav|footer|topbar|save-tip|btn|action-bar|privilege/i.test(String(node.className || ""))) {
        return;
      }
      if (/^h[1-6]$/.test(tag)) {
        const txt = node.innerText.trim();
        if (txt) blocks.push({ type: "heading", level: Number(tag[1]), spans: [{ text: txt }] });
        return;
      }
      if (tag === "pre") {
        const code = node.innerText.replace(/\n$/, "");
        if (code.trim()) blocks.push({ type: "code", lang: "", code });
        return;
      }
      if (tag === "table") {
        const rows = [];
        for (const tr of node.querySelectorAll("tr")) {
          const cells = [...tr.querySelectorAll("th,td")].map((td) => td.innerText.replace(/\s+/g, " ").trim());
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) blocks.push({ type: "table", rows });
        return;
      }
      if (tag === "img") {
        const src = node.currentSrc || node.src || "";
        if (src && src.startsWith("http") && !src.includes("avatar") && (node.naturalWidth || 100) >= 32) {
          const alt = node.alt || "image";
          blocks.push({ type: "image", url: src, alt });
          images.push({ url: src, alt });
        }
        return;
      }
      if (tag === "li") {
        const txt = node.innerText.trim();
        if (txt) {
          const ordered = node.parentElement?.tagName.toLowerCase() === "ol";
          blocks.push({ type: "list_item", ordered, indent: 0, spans: [{ text: txt }] });
        }
        return;
      }
      if (tag === "blockquote") {
        const txt = node.innerText.trim();
        if (txt) blocks.push({ type: "blockquote", spans: [{ text: txt }] });
        return;
      }
      if (tag === "hr") {
        blocks.push({ type: "divider" });
        return;
      }
      if (tag === "p" || tag === "div" && node.children.length === 0) {
        const txt = node.innerText.trim();
        if (txt && !seenText.has(txt + blocks.length)) {
          seenText.add(txt + blocks.length);
          blocks.push({ type: "paragraph", spans: [{ text: txt }] });
        }
        return;
      }
      for (const child of node.children) {
        walk(child);
      }
    };
    walk(root);
    return {
      kind: "document",
      title: params.title,
      creator: params.creator,
      sourceType,
      blocks,
      images
    };
  }
  function parseMeloAText(backup, fallbackTitle = "未命名文档", fallbackCreator = "未知", domTables = []) {
    const atext = backup?.atext;
    const attribs = backup?.attribs;
    const apool = backup?.apoolRichText || backup?.apool?.numToAttrib || null;
    if (typeof atext !== "string" || !atext || typeof attribs !== "string" || !apool) {
      return null;
    }
    const segments = [];
    const tokenRe = /\*([0-9a-z]+)|(?:\|[0-9a-z]+)?\+([0-9a-z]+)/g;
    let activeAttrIds = [];
    let cursor = 0;
    let match;
    while ((match = tokenRe.exec(attribs)) !== null) {
      if (match[1] !== void 0) {
        activeAttrIds.push(parseInt(match[1], 36));
      } else if (match[2] !== void 0) {
        const len = parseInt(match[2], 36);
        const chunk = atext.slice(cursor, cursor + len);
        cursor += len;
        const attrs = {};
        for (const id of activeAttrIds) {
          const pair = apool[String(id)];
          if (Array.isArray(pair) && pair.length >= 2) {
            attrs[pair[0]] = pair[1];
          }
        }
        segments.push({ text: chunk, attrs });
        activeAttrIds = [];
      }
    }
    if (cursor < atext.length) {
      segments.push({ text: atext.slice(cursor), attrs: {} });
    }
    const listTemplateFormat = /* @__PURE__ */ new Map();
    let inTemplateStory = false;
    for (const seg of segments) {
      if (seg.attrs["story-type"] === "list-template") inTemplateStory = true;
      if (inTemplateStory && seg.attrs["pap-list-template-id"] && seg.attrs["list-format"]) {
        listTemplateFormat.set(seg.attrs["pap-list-template-id"], seg.attrs["list-format"]);
      }
    }
    const lines = [{ parts: [], paraAttrs: {} }];
    let stopped = false;
    for (const seg of segments) {
      if (stopped) break;
      if (seg.attrs["story-type"] === "list-template" || seg.attrs.flowid === "LSTTMP") {
        stopped = true;
        break;
      }
      let text = seg.text;
      const ctrlIdx = text.indexOf("");
      if (ctrlIdx !== -1) {
        text = text.slice(0, ctrlIdx);
        stopped = true;
      }
      if (!text) continue;
      const pieces = text.split("\n");
      for (let i = 0; i < pieces.length; i++) {
        const curLine = lines[lines.length - 1];
        const partText = pieces[i];
        for (const [k, v] of Object.entries(seg.attrs)) {
          if (k.startsWith("pap-") || k === "table" || k === "blockquote" || k === "codeblock" || k === "list" || k === "heading") {
            curLine.paraAttrs[k] = v;
          }
        }
        if (partText.length > 0) {
          curLine.parts.push({ text: partText, attrs: seg.attrs });
        }
        if (i < pieces.length - 1) {
          lines.push({ parts: [], paraAttrs: {} });
        }
      }
    }
    const blocks = [];
    const images = [];
    let tableIdx = 0;
    const docTitle = cleanControlChars(fallbackTitle) || "未命名文档";
    for (const ln of lines) {
      const pa = ln.paraAttrs || {};
      if (pa.table) {
        const matchedTable = (domTables && !Array.isArray(domTables) ? domTables[pa.table] : null) || (Array.isArray(domTables) ? domTables[tableIdx] : null);
        if (matchedTable && matchedTable.length > 0) {
          blocks.push({ type: "table", rows: matchedTable });
          tableIdx++;
        }
      }
      const spans = [];
      let hasImageInLine = false;
      for (const part of ln.parts) {
        const a = part.attrs || {};
        const imgUrl = a.image || a.img || a["image-url"] || "";
        if (typeof imgUrl === "string" && imgUrl.startsWith("http")) {
          blocks.push({ type: "image", url: imgUrl, alt: a["image-alt"] || "image" });
          images.push({ url: imgUrl, alt: a["image-alt"] || "image" });
          hasImageInLine = true;
          continue;
        }
        let txt = part.text.replace(/[\x00-\x08\x0b-\x1f]/g, "");
        if (a.table && txt.trim() === "*") continue;
        if (!txt) continue;
        const sp = {
          text: txt,
          bold: a.bold === "true" || a.bold === true,
          italic: a.italic === "true" || a.italic === true,
          underline: a.underline === "true" || a.underline === true,
          strike: a.strikethrough === "true" || a.strike === "true" || a.strike === true,
          code: Boolean(a.code || a["inline-code"]),
          color: typeof a.color === "string" && a.color.startsWith("#") ? a.color : "",
          link: typeof a.link === "string" && a.link.startsWith("http") ? a.link : typeof a.hyperlink === "string" ? a.hyperlink : ""
        };
        const prev = spans[spans.length - 1];
        if (prev && prev.bold === sp.bold && prev.italic === sp.italic && prev.underline === sp.underline && prev.strike === sp.strike && prev.code === sp.code && prev.color === sp.color && prev.link === sp.link) {
          prev.text += sp.text;
        } else {
          spans.push(sp);
        }
      }
      while (spans.length > 0 && spans[0].text.trim() === "") spans.shift();
      if (spans.length > 0) spans[0].text = spans[0].text.replace(/^\s+/, "");
      if (spans.length === 0) continue;
      const plain = spans.map((s) => s.text).join("").trim();
      if (!plain && !hasImageInLine) continue;
      const styleName = String(pa["pap-stylesheet-name"] || pa.heading || "").toLowerCase();
      const hm = styleName.match(/heading\s*(\d)|title/);
      if (hm) {
        const level = hm[1] ? Math.min(6, Math.max(1, Number(hm[1]))) : 1;
        blocks.push({ type: "heading", level, spans });
        continue;
      }
      if (pa["pap-list-id"] || pa.list) {
        const tplId = pa["pap-list-template-id"];
        const fmt = String(listTemplateFormat.get(tplId) || pa.list || "").toLowerCase();
        const ordered = /number|decimal|letter|roman|ordered/.test(fmt);
        const indent = Number(pa["pap-list-level"] || 0);
        blocks.push({ type: "list_item", ordered, indent, spans });
        continue;
      }
      if (pa.blockquote) {
        blocks.push({ type: "blockquote", spans });
        continue;
      }
      if (pa.codeblock) {
        blocks.push({ type: "code", lang: "", code: plain });
        continue;
      }
      blocks.push({ type: "paragraph", spans });
    }
    log(`Melo AText 解析完成: ${blocks.length} 个块, ${images.length} 张图片`);
    return {
      kind: "document",
      title: docTitle,
      creator: fallbackCreator,
      sourceType: "doc",
      blocks,
      images
    };
  }
  async function fetchOpenDocApi(params) {
    for (const useNoEscape of [true, false]) {
      const qs = new URLSearchParams({
        id: params.urlDocId || params.docId,
        doc_chunk_flag: "1",
        normal: "1",
        outformat: "1",
        t: String(Date.now())
      });
      if (useNoEscape) qs.set("noEscape", "1");
      if (params.scode) qs.set("scode", params.scode);
      if (params.xsrf) qs.set("xsrf", params.xsrf);
      const resp = await fetch(`/dop-api/opendoc?${qs.toString()}`, { credentials: "include" });
      if (!resp.ok) throw new Error(`API 请求失败: HTTP ${resp.status}`);
      const text = await resp.text();
      try {
        return JSON.parse(text);
      } catch (e) {
        if (!useNoEscape) throw e;
      }
    }
    throw new Error("opendoc 响应无法解析为 JSON");
  }
  function collectMeloTables(win) {
    const tableMap = {};
    try {
      const ts = win.pad?.editor?.getDataEngine?.()?.getTextStream?.();
      const tbls = ts?.tableStream;
      if (!ts || !tbls || typeof tbls.createTableIter !== "function") return tableMap;
      const tIter = tbls.createTableIter();
      do {
        const tRng = tIter.getRange?.();
        const tProp = tIter.getProperty?.();
        if (!tProp || !tRng || tRng.isEmpty?.()) continue;
        const expectedCols = Array.isArray(tProp.colWidths) ? tProp.colWidths.length : 0;
        const rows = [];
        const rIter = tbls.createTableRowIter(tRng);
        do {
          const rRng = rIter.getRange?.();
          if (!rRng || rRng.isEmpty?.()) continue;
          const cells = [];
          const cIter = tbls.createTableCellIter(rRng);
          do {
            const cRng = cIter.getRange?.();
            if (!cRng || cRng.isEmpty?.()) continue;
            const raw = ts.readText(cRng.begin(), cRng.length()) || "";
            const cleaned = raw.replace(/[\x00-\x08\x0b-\x1f]/g, "").replace(/\r?\n/g, " ").trim();
            cells.push(cleaned);
          } while (cIter.next?.());
          if (expectedCols > 0 && cells.length > expectedCols) {
            cells.length = expectedCols;
          } else if (cells.length > 1 && cells[cells.length - 1] === "" && expectedCols === 0) {
          }
          if (cells.length > 0) rows.push(cells);
        } while (rIter.next?.());
        if (rows.length > 0 && tProp.tableId) {
          tableMap[tProp.tableId] = rows;
        }
      } while (tIter.next?.());
    } catch (e) {
      warn("Melo tableStream 提取失败", e);
    }
    return tableMap;
  }
  function collectDomTables() {
    const tables = [];
    for (const tbl of document.querySelectorAll("table")) {
      if (tbl.closest("#tde-root-host")) continue;
      const rows = [];
      for (const tr of tbl.querySelectorAll("tr")) {
        const cells = [...tr.querySelectorAll("th,td")].map((td) => td.innerText.replace(/\s+/g, " ").trim());
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) tables.push(rows);
    }
    return tables;
  }
  async function extractDoc({ onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    onProgress?.("正在读取编辑器文档模型...");
    try {
      const meloBackup = win.pad?.meloApi?.getCurrentDataBackup?.();
      if (meloBackup && meloBackup.atext && meloBackup.attribs) {
        const meloTables = collectMeloTables(win);
        const tableSource = Object.keys(meloTables).length > 0 ? meloTables : collectDomTables();
        const parsedAtext = parseMeloAText(meloBackup, params.title, params.creator, tableSource);
        if (parsedAtext && (parsedAtext.blocks.length > 0 || parsedAtext.images.length > 0)) {
          try {
            const allImgs = win.pad.meloApi.getAllImageUrl?.() || [];
            const seen = new Set(parsedAtext.images.map((i) => i.url));
            for (const u of allImgs) {
              const url = typeof u === "string" ? u : u?.url || u?.src;
              if (url && url.startsWith("http") && !seen.has(url)) {
                seen.add(url);
                parsedAtext.images.push({ url, alt: "image" });
                parsedAtext.blocks.push({ type: "image", url, alt: "image" });
              }
            }
          } catch (_) {
          }
          return parsedAtext;
        }
      }
    } catch (e) {
      warn("Melo AText 解析失败，尝试 mutations 通道", e);
    }
    onProgress?.("正在解析文档数据结构...");
    const cachedCandidates = [win.openDocResponseText, win.clientVars];
    for (const cand of cachedCandidates) {
      if (!cand) continue;
      const parsed = parseDocMutations(cand, params.title, params.creator);
      if (parsed && (parsed.blocks.length > 0 || parsed.images.length > 0)) {
        return parsed;
      }
    }
    try {
      onProgress?.("正在拉取文档接口数据...");
      const apiData = await fetchOpenDocApi(params);
      const parsed = parseDocMutations(apiData, params.title, params.creator);
      if (parsed) return parsed;
    } catch (e) {
      warn("opendoc 接口拉取失败，尝试 DOM 兜底", e);
    }
    onProgress?.("正在通过页面视图提取文档内容...");
    const domDoc = extractDocumentFromDom(
      [".doc-editor-container", ".melo-page-container", "#main-container", '[class*="editor-content"]', "main"],
      params,
      "doc"
    );
    if (domDoc.blocks.length === 0) {
      log("当前文档内容为空");
    }
    return domDoc;
  }

  // src/adapters/smartcanvas.js
  function extractBlockSpans(block) {
    const spans = [];
    const textList = block?.props?.title || block?.props?.text || block?.text || block?.content?.text || block?.value?.text || block?.properties?.title || block?.data?.text || null;
    if (typeof textList === "string") {
      return textList ? [{ text: textList }] : [];
    }
    if (Array.isArray(textList)) {
      for (const seg of textList) {
        if (typeof seg === "string") {
          if (seg) spans.push({ text: seg });
        } else if (Array.isArray(seg)) {
          const txt = String(seg[0] || "");
          const marks = seg[1] || [];
          const sp = { text: txt };
          if (Array.isArray(marks)) {
            for (const mk of marks) {
              const k = Array.isArray(mk) ? mk[0] : mk;
              if (k === "b" || k === "bold") sp.bold = true;
              if (k === "i" || k === "italic") sp.italic = true;
              if (k === "s" || k === "strike") sp.strike = true;
              if (k === "c" || k === "code") sp.code = true;
              if ((k === "a" || k === "link") && Array.isArray(mk) && mk[1]) sp.link = mk[1];
            }
          }
          if (txt) spans.push(sp);
        } else if (seg && typeof seg === "object") {
          const txt = seg.text ?? seg.insert ?? seg.value ?? seg.content ?? "";
          if (!txt) continue;
          const attrs = seg.attributes || seg.marks || seg.style || seg;
          spans.push({
            text: String(txt),
            bold: Boolean(attrs.bold || attrs.b),
            italic: Boolean(attrs.italic || attrs.i),
            strike: Boolean(attrs.strike || attrs.strikethrough || attrs.s),
            code: Boolean(attrs.code || attrs.inlineCode),
            link: attrs.link || attrs.href || attrs.url || ""
          });
        }
      }
    }
    return spans;
  }
  function normalizeRecordId(key) {
    return String(key || "").replace(/^(?:block|record|page):/i, "");
  }
  function parseSmartCanvasMemoryCache(memoryCache, params) {
    const rawCache = (typeof memoryCache?.getCache === "function" ? memoryCache.getCache() : null) || memoryCache?.cache || memoryCache || null;
    if (!rawCache) return null;
    const recordMap = /* @__PURE__ */ new Map();
    const collect = (source) => {
      if (!source) return;
      if (source instanceof Map) {
        for (const [k, v] of source.entries()) {
          if (v instanceof Map || v && typeof v === "object" && !v.type && !v.value && !v.id) {
            collect(v);
          } else {
            const val = v?.value || v;
            const cleanId = normalizeRecordId(val?.id || k);
            if (cleanId && val && typeof val === "object") recordMap.set(cleanId, val);
          }
        }
      } else if (typeof source === "object") {
        for (const [k, v] of Object.entries(source)) {
          if (v && typeof v === "object") {
            if (v.type || v.blockType || v.value?.type) {
              const val = v.value || v;
              const cleanId = normalizeRecordId(val?.id || k);
              if (cleanId) recordMap.set(cleanId, val);
            } else if (k === "block" || k === "blocks" || k === "page" || k === "record") {
              collect(v);
            }
          }
        }
      }
    };
    collect(rawCache);
    if (recordMap.size === 0) return null;
    log(`SmartCanvas memoryCache 读取到 ${recordMap.size} 条 block 记录`);
    const childIds = /* @__PURE__ */ new Set();
    for (const rec of recordMap.values()) {
      const kids = rec?.children || rec?.content || [];
      if (Array.isArray(kids)) {
        for (const cid of kids) {
          if (typeof cid === "string") childIds.add(normalizeRecordId(cid));
        }
      }
    }
    const roots = [];
    for (const [id, rec] of recordMap.entries()) {
      const t = String(rec?.type || rec?.blockType || "").toLowerCase();
      if (t === "page" || t === "doc" || !childIds.has(id)) {
        roots.push(id);
      }
    }
    const blocks = [];
    const images = [];
    const visited = /* @__PURE__ */ new Set();
    let detectedTitle = params.title;
    const visit = (rawId, depth = 0) => {
      const id = normalizeRecordId(rawId);
      if (!id || visited.has(id)) return;
      visited.add(id);
      const rec = recordMap.get(id);
      if (!rec) return;
      const type = String(rec.type || rec.blockType || "").toLowerCase();
      const spans = extractBlockSpans(rec);
      const plain = spans.map((s) => s.text).join("").trim();
      if (type === "page" || type === "doc") {
        if (plain) {
          if (!detectedTitle || detectedTitle === "未命名文档" || /^TDE_TEST/.test(detectedTitle)) {
            detectedTitle = plain;
          }
          const hasKids = Array.isArray(rec.children || rec.content) && (rec.children || rec.content).length > 0;
          if (!hasKids) blocks.push({ type: "paragraph", spans });
        }
      } else if (/^heading|header|h[1-6]$/.test(type)) {
        const m = type.match(/(\d)/);
        const level = Number(rec.level || rec.headingLevel || rec.props?.level || (m ? m[1] : 2));
        if (plain) blocks.push({ type: "heading", level: Math.min(6, Math.max(1, level)), spans });
      } else if (type.includes("code")) {
        const code = plain || String(rec.code || rec.props?.code || rec.content?.code || "");
        const lang = rec.lang || rec.language || rec.props?.language || "";
        if (code) blocks.push({ type: "code", lang, code });
      } else if (type.includes("image") || type === "img") {
        const url = rec.url || rec.src || rec.props?.url || rec.props?.src || rec.imageUrl || rec.data?.url || "";
        if (url && String(url).startsWith("http")) {
          const alt = rec.alt || rec.name || rec.props?.alt || "image";
          blocks.push({ type: "image", url, alt });
          images.push({ url, alt });
        }
      } else if (type.includes("divider") || type === "hr") {
        blocks.push({ type: "divider" });
      } else if (type.includes("quote")) {
        if (plain) blocks.push({ type: "blockquote", spans });
      } else if (type.includes("callout") || type.includes("highlight")) {
        if (plain) blocks.push({ type: "callout", text: plain });
      } else if (type.includes("todo") || type.includes("checkbox")) {
        if (plain) {
          blocks.push({
            type: "list_item",
            ordered: false,
            checked: Boolean(rec.checked || rec.done || rec.props?.checked),
            indent: Math.max(0, depth - 1),
            spans
          });
        }
      } else if (type.includes("bullet") || type.includes("ordered") || type.includes("list")) {
        if (plain) {
          blocks.push({
            type: "list_item",
            ordered: type.includes("ordered") || type.includes("number"),
            indent: Math.max(0, depth - 1),
            spans
          });
        }
      } else if (plain) {
        blocks.push({ type: "paragraph", spans });
      }
      const kids = rec.children || rec.content || [];
      if (Array.isArray(kids)) {
        for (const cid of kids) {
          if (typeof cid === "string") visit(cid, depth + 1);
        }
      }
    };
    for (const rid of roots) visit(rid, 0);
    if (blocks.length === 0) {
      for (const id of recordMap.keys()) visit(id, 0);
    }
    return {
      kind: "document",
      title: detectedTitle,
      creator: params.creator,
      sourceType: "smartcanvas",
      blocks,
      images
    };
  }
  async function extractSmartCanvas({ onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    onProgress?.("正在读取智能文档块结构...");
    try {
      const mc = win.__coreEditor?.dataCore?.memoryCache;
      if (mc) {
        const parsed = parseSmartCanvasMemoryCache(mc, params);
        if (parsed && (parsed.blocks.length > 0 || parsed.images.length > 0)) {
          return parsed;
        }
      }
    } catch (e) {
      warn("SmartCanvas memoryCache 解析失败，降级 DOM 提取", e);
    }
    onProgress?.("正在从智能文档视图提取富文本...");
    return extractDocumentFromDom(
      [
        '[class*="smartcanvas-editor"]',
        '[class*="page-content"]',
        '[class*="editor-container"]',
        ".sc-editor",
        "main"
      ],
      params,
      "smartcanvas"
    );
  }

  // src/core/zip.js
  var CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();
  function crc32(bytes) {
    let crc = 4294967295;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
    }
    return (crc ^ 4294967295) >>> 0;
  }
  var textEncoder = new TextEncoder();
  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    return textEncoder.encode(String(data ?? ""));
  }
  function getDosDateTime(date = /* @__PURE__ */ new Date()) {
    const year = Math.max(1980, date.getFullYear()) - 1980;
    const dosTime = (date.getHours() & 31) << 11 | (date.getMinutes() & 63) << 5 | date.getSeconds() >> 1 & 31;
    const dosDate = (year & 127) << 9 | (date.getMonth() + 1 & 15) << 5 | date.getDate() & 31;
    return { dosTime, dosDate };
  }
  function buildZip(entries) {
    const { dosTime, dosDate } = getDosDateTime();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of entries) {
      const cleanName = String(entry.name || "file").replace(/^\/+/, "");
      const nameBytes = textEncoder.encode(cleanName);
      const dataBytes = toUint8Array(entry.data);
      const checksum = crc32(dataBytes);
      const size = dataBytes.length;
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 67324752, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 2048, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);
      localParts.push(localHeader, dataBytes);
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 33639248, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 2048, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);
      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }
    let centralSize = 0;
    for (const part of centralParts) centralSize += part.length;
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 101010256, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    const totalSize = offset + centralSize + eocd.length;
    const output = new Uint8Array(totalSize);
    let cursor = 0;
    for (const part of localParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    for (const part of centralParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    output.set(eocd, cursor);
    return output;
  }

  // src/core/xlsx.js
  function colIndexToLetter(colIndex) {
    let n = colIndex + 1;
    let s = "";
    while (n > 0) {
      const mod = (n - 1) % 26;
      s = String.fromCharCode(65 + mod) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function normalizeArgb(color) {
    if (!color) return null;
    if (typeof color === "object") {
      if (color.hex) return normalizeArgb(color.hex);
      if (typeof color.red === "number" && typeof color.green === "number" && typeof color.blue === "number") {
        const r = Math.max(0, Math.min(255, Math.round(color.red)));
        const g = Math.max(0, Math.min(255, Math.round(color.green)));
        const b = Math.max(0, Math.min(255, Math.round(color.blue)));
        const toHex = (n) => n.toString(16).padStart(2, "0").toUpperCase();
        return `FF${toHex(r)}${toHex(g)}${toHex(b)}`;
      }
      if (color.argb) return normalizeArgb(color.argb);
      if (color.rgb) return normalizeArgb(color.rgb);
      return null;
    }
    const s = String(color).trim();
    if (!s || s === "transparent" || s === "none") return null;
    const hexMatch = s.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
    if (hexMatch) {
      let h = hexMatch[1].toUpperCase();
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length === 6) return `FF${h}`;
      return h;
    }
    const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0").toUpperCase();
      return `FF${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
    }
    return null;
  }
  function makeUniqueSheetNames(sheets) {
    const used = /* @__PURE__ */ new Set();
    return sheets.map((s, idx) => {
      const base = String(s.name || `Sheet${idx + 1}`).replace(/[:\\/?*[\]]/g, "_").trim().slice(0, 31) || `Sheet${idx + 1}`;
      let name = base;
      let counter = 1;
      while (used.has(name.toLowerCase())) {
        const suffix = `_${counter++}`;
        name = base.slice(0, 31 - suffix.length) + suffix;
      }
      used.add(name.toLowerCase());
      return name;
    });
  }
  function estimateDisplayWidth(text) {
    const str = String(text ?? "");
    let maxLine = 0;
    for (const line of str.split(/\r?\n/)) {
      let w = 0;
      for (const ch of line) {
        w += ch.charCodeAt(0) > 255 ? 2 : 1;
      }
      if (w > maxLine) maxLine = w;
    }
    return maxLine;
  }
  function pxToExcelColWidth(px) {
    if (!px || px <= 0) return 10;
    return Math.max(1.8, Math.min(120, Number(((px + 6) / 7).toFixed(2))));
  }
  function pxToPt(px) {
    if (!px || px <= 0) return 19.5;
    return Math.max(6, Math.min(409, Number((px * 0.78).toFixed(2))));
  }
  var StyleRegistry = class {
    constructor() {
      this.numFmtMap = /* @__PURE__ */ new Map();
      this.numFmts = [];
      this.fontMap = /* @__PURE__ */ new Map();
      this.fonts = [];
      this.registerFont({ name: "Microsoft YaHei", size: 10, color: "FF000000" });
      this.fillMap = /* @__PURE__ */ new Map();
      this.fills = [
        '<fill><patternFill patternType="none"/></fill>',
        '<fill><patternFill patternType="gray125"/></fill>'
      ];
      this.fillMap.set("__none__", 0);
      this.borderMap = /* @__PURE__ */ new Map();
      this.borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
      this.borderMap.set("__none__", 0);
      this.xfMap = /* @__PURE__ */ new Map();
      this.xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
      this.xfMap.set("__default__", 0);
    }
    registerNumFmt(code) {
      if (!code || typeof code !== "string") return 0;
      const trimmed = code.trim();
      if (!trimmed || trimmed.toLowerCase() === "general") return 0;
      let id = this.numFmtMap.get(trimmed);
      if (id === void 0) {
        id = 164 + this.numFmts.length;
        this.numFmts.push({ id, code: trimmed });
        this.numFmtMap.set(trimmed, id);
      }
      return id;
    }
    registerFont(font) {
      if (!font) return 0;
      const name = font.name || "Microsoft YaHei";
      const size = Number(font.size) > 0 ? Number(font.size) : 10;
      const bold = Boolean(font.bold);
      const italic = Boolean(font.italic);
      const underline = Boolean(font.underline);
      const strike = Boolean(font.strike);
      const color = normalizeArgb(font.color) || "FF000000";
      const key = `${name}|${size}|${bold ? 1 : 0}|${italic ? 1 : 0}|${underline ? 1 : 0}|${strike ? 1 : 0}|${color}`;
      let id = this.fontMap.get(key);
      if (id === void 0) {
        const parts = [];
        if (bold) parts.push("<b/>");
        if (italic) parts.push("<i/>");
        if (underline) parts.push("<u/>");
        if (strike) parts.push("<strike/>");
        parts.push(`<sz val="${size}"/>`);
        parts.push(`<color rgb="${color}"/>`);
        parts.push(`<name val="${escapeXml(name)}"/>`);
        id = this.fonts.length;
        this.fonts.push(`<font>${parts.join("")}</font>`);
        this.fontMap.set(key, id);
      }
      return id;
    }
    registerFill(colorInput) {
      const argb = normalizeArgb(colorInput);
      if (!argb) return 0;
      let id = this.fillMap.get(argb);
      if (id === void 0) {
        id = this.fills.length;
        this.fills.push(
          `<fill><patternFill patternType="solid"><fgColor rgb="${argb}"/><bgColor indexed="64"/></patternFill></fill>`
        );
        this.fillMap.set(argb, id);
      }
      return id;
    }
    registerBorder(border) {
      if (!border) return 0;
      const sides = ["left", "right", "top", "bottom"];
      const parts = [];
      const keyParts = [];
      let hasAny = false;
      for (const side of sides) {
        const b = border[side];
        if (!b || !b.style || b.style === "none") {
          parts.push(`<${side}/>`);
          keyParts.push("");
          continue;
        }
        hasAny = true;
        const st = b.style;
        const argb = normalizeArgb(b.color) || "FF000000";
        parts.push(`<${side} style="${st}"><color rgb="${argb}"/></${side}>`);
        keyParts.push(`${st}:${argb}`);
      }
      if (!hasAny) return 0;
      const key = keyParts.join("|");
      let id = this.borderMap.get(key);
      if (id === void 0) {
        id = this.borders.length;
        this.borders.push(`<border>${parts.join("")}<diagonal/></border>`);
        this.borderMap.set(key, id);
      }
      return id;
    }
    registerCellStyle(style, fallbackBold = false, isDefaultHeader = false) {
      if (!style && !fallbackBold && !isDefaultHeader) return 0;
      const fontObj = style?.font ? { ...style.font } : null;
      if (fallbackBold || isDefaultHeader) {
        if (fontObj) fontObj.bold = true;
      }
      const fontId = fontObj ? this.registerFont(fontObj) : fallbackBold || isDefaultHeader ? this.registerFont({ name: "Microsoft YaHei", size: 10, bold: true, color: "FF000000" }) : 0;
      const fillId = style?.fill ? this.registerFill(style.fill) : isDefaultHeader ? this.registerFill("#EAF7F0") : 0;
      const borderId = style?.border ? this.registerBorder(style.border) : 0;
      const numFmtId = style?.numFmt ? this.registerNumFmt(style.numFmt) : 0;
      const align = style?.alignment || null;
      const h = align?.horizontal || "";
      const v = align?.vertical || "";
      const wrap = Boolean(align?.wrapText);
      const key = `${numFmtId}|${fontId}|${fillId}|${borderId}|${h}|${v}|${wrap ? 1 : 0}`;
      let id = this.xfMap.get(key);
      if (id === void 0) {
        const attrs = [
          `numFmtId="${numFmtId}"`,
          `fontId="${fontId}"`,
          `fillId="${fillId}"`,
          `borderId="${borderId}"`,
          'xfId="0"'
        ];
        if (numFmtId > 0) attrs.push('applyNumberFormat="1"');
        if (fontId > 0) attrs.push('applyFont="1"');
        if (fillId > 0) attrs.push('applyFill="1"');
        if (borderId > 0) attrs.push('applyBorder="1"');
        let alignXml = "";
        if (h || v || wrap) {
          attrs.push('applyAlignment="1"');
          const aAttrs = [];
          if (h) aAttrs.push(`horizontal="${h}"`);
          if (v) aAttrs.push(`vertical="${v}"`);
          if (wrap) aAttrs.push('wrapText="1"');
          alignXml = `<alignment ${aAttrs.join(" ")}/>`;
        }
        id = this.xfs.length;
        this.xfs.push(alignXml ? `<xf ${attrs.join(" ")}>${alignXml}</xf>` : `<xf ${attrs.join(" ")}/>`);
        this.xfMap.set(key, id);
      }
      return id;
    }
    toXml() {
      const numFmtsXml = this.numFmts.length > 0 ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((nf) => `<numFmt numFmtId="${nf.id}" formatCode="${escapeXml(nf.code)}"/>`).join("")}</numFmts>` : "";
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + numFmtsXml + `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills><borders count="${this.borders.length}">${this.borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs></styleSheet>`;
    }
  };
  function buildXlsx(sheets, options = {}) {
    const safeSheets = sheets && sheets.length > 0 ? sheets : [{ name: "Sheet1", rows: [[]] }];
    const sheetNames = makeUniqueSheetNames(safeSheets);
    const preserveFormulas = Boolean(options.preserveFormulas);
    const styleRegistry = new StyleRegistry();
    const sharedStrings = [];
    const sharedStringIndex = /* @__PURE__ */ new Map();
    function addSharedString(str) {
      const key = String(str);
      let idx = sharedStringIndex.get(key);
      if (idx === void 0) {
        idx = sharedStrings.length;
        sharedStrings.push(key);
        sharedStringIndex.set(key, idx);
      }
      return idx;
    }
    const zipEntries = [];
    const contentTypeOverrides = [
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
    ];
    const workbookSheetsXml = [];
    const workbookRelsXml = [
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
      '<Relationship Id="rIdSharedStrings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
    ];
    safeSheets.forEach((sheet, sIdx) => {
      const sheetNum = sIdx + 1;
      const sheetName = sheetNames[sIdx];
      const rows = sheet.rows || [];
      const merges = (sheet.merges || []).filter(
        (m) => m && m.endRow >= m.startRow && m.endCol >= m.startCol && (m.endRow > m.startRow || m.endCol > m.startCol)
      );
      const hasNativeStyles = Boolean(sheet.hasNativeStyles);
      const headerRowIdx = !hasNativeStyles && typeof sheet.headerRowIndex === "number" ? sheet.headerRowIndex : -1;
      const inHorizontalMerge = /* @__PURE__ */ new Set();
      for (const m of merges) {
        if (m.endCol > m.startCol) {
          for (let r = m.startRow; r <= m.endRow; r++) {
            for (let c = m.startCol; c <= m.endCol; c++) {
              inHorizontalMerge.add(`${r}:${c}`);
            }
          }
        }
      }
      const colWidthsPx = sheet.colWidthsPx || null;
      const rowHeightsPx = sheet.rowHeightsPx || null;
      const defaultColWidthPx = sheet.defaultColWidthPx || 0;
      const defaultRowHeightPx = sheet.defaultRowHeightPx || 0;
      const hiddenRows = sheet.hiddenRows instanceof Set ? sheet.hiddenRows : new Set(sheet.hiddenRows || []);
      const hiddenCols = sheet.hiddenCols instanceof Set ? sheet.hiddenCols : new Set(sheet.hiddenCols || []);
      const autoColWidths = [];
      let maxColIndex = -1;
      const rowXmlParts = [];
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const rowPx = rowHeightsPx?.[r];
        const isRowHidden = hiddenRows.has(r);
        const cellXmlParts = [];
        if (row && row.length > 0) {
          for (let c = 0; c < row.length; c++) {
            const rawCell = row[c];
            if (rawCell === null || rawCell === void 0) continue;
            const isObj = typeof rawCell === "object";
            const formula = isObj ? rawCell.formula : null;
            const val = isObj ? rawCell.value !== void 0 ? rawCell.value : rawCell.text : rawCell;
            const displayText = isObj && rawCell.text !== void 0 ? rawCell.text : val ?? "";
            const cellStyle = isObj ? rawCell.style || null : null;
            const isBold = isObj && Boolean(rawCell.bold);
            const hasValue = val !== null && val !== void 0 && val !== "" || Boolean(formula);
            const hasVisualStyle = Boolean(cellStyle && (cellStyle.fill || cellStyle.border));
            if (!hasValue && !hasVisualStyle) continue;
            if (c > maxColIndex) maxColIndex = c;
            let effectiveStyle = cellStyle;
            if (typeof displayText === "string" && displayText.includes("\n")) {
              effectiveStyle = {
                ...cellStyle || {},
                alignment: { ...cellStyle?.alignment || {}, wrapText: true }
              };
            }
            const styleIdx = styleRegistry.registerCellStyle(
              effectiveStyle,
              isBold,
              r === headerRowIdx && !effectiveStyle
            );
            const ref = `${colIndexToLetter(c)}${r + 1}`;
            const styleAttr = styleIdx > 0 ? ` s="${styleIdx}"` : "";
            if (hasValue && !inHorizontalMerge.has(`${r}:${c}`)) {
              const w = estimateDisplayWidth(displayText);
              if (!autoColWidths[c] || w > autoColWidths[c]) autoColWidths[c] = w;
            }
            if (!hasValue) {
              cellXmlParts.push(`<c r="${ref}"${styleAttr}/>`);
            } else if (preserveFormulas && formula) {
              const cleanFormula = String(formula).replace(/^=/, "");
              const cachedVal = typeof val === "number" && Number.isFinite(val) ? `<v>${val}</v>` : "";
              cellXmlParts.push(`<c r="${ref}"${styleAttr}><f>${escapeXml(cleanFormula)}</f>${cachedVal}</c>`);
            } else if (typeof val === "number" && Number.isFinite(val)) {
              cellXmlParts.push(`<c r="${ref}"${styleAttr}><v>${val}</v></c>`);
            } else if (typeof val === "boolean") {
              cellXmlParts.push(`<c r="${ref}" t="b"${styleAttr}><v>${val ? 1 : 0}</v></c>`);
            } else {
              const ssi = addSharedString(displayText !== "" ? displayText : val);
              cellXmlParts.push(`<c r="${ref}" t="s"${styleAttr}><v>${ssi}</v></c>`);
            }
          }
        }
        if (cellXmlParts.length > 0 || rowPx || isRowHidden) {
          const rowAttrs = [`r="${r + 1}"`];
          if (rowPx && rowPx > 0) {
            rowAttrs.push(`ht="${pxToPt(rowPx)}"`, 'customHeight="1"');
          }
          if (isRowHidden) rowAttrs.push('hidden="1"');
          rowXmlParts.push(`<row ${rowAttrs.join(" ")}>${cellXmlParts.join("")}</row>`);
        }
      }
      const totalCols = Math.max(
        maxColIndex + 1,
        Array.isArray(colWidthsPx) ? colWidthsPx.length : 0,
        autoColWidths.length
      );
      let colsXml = "";
      if (totalCols > 0) {
        const colDefs = [];
        for (let c = 0; c < totalCols; c++) {
          const nativePx = colWidthsPx?.[c];
          let width;
          if (nativePx && nativePx > 0) {
            width = pxToExcelColWidth(nativePx);
          } else if (defaultColWidthPx > 0 && hasNativeStyles) {
            width = pxToExcelColWidth(defaultColWidthPx);
          } else {
            width = Math.min(48, Math.max(10, (autoColWidths[c] || 8) + 3));
          }
          const hiddenAttr = hiddenCols.has(c) ? ' hidden="1"' : "";
          colDefs.push(`<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"${hiddenAttr}/>`);
        }
        colsXml = `<cols>${colDefs.join("")}</cols>`;
      }
      const showGridAttr = sheet.showGridLines === false ? ' showGridLines="0"' : "";
      const tabSelAttr = sIdx === 0 ? ' tabSelected="1"' : "";
      let paneXml = "";
      const fr = Number(sheet.frozenRows || 0);
      const fc = Number(sheet.frozenCols || 0);
      if (fr > 0 || fc > 0) {
        const topLeft = `${colIndexToLetter(fc)}${fr + 1}`;
        const activePane = fr > 0 && fc > 0 ? "bottomRight" : fr > 0 ? "bottomLeft" : "topRight";
        const xAttr = fc > 0 ? ` xSplit="${fc}"` : "";
        const yAttr = fr > 0 ? ` ySplit="${fr}"` : "";
        paneXml = `<pane${xAttr}${yAttr} topLeftCell="${topLeft}" activePane="${activePane}" state="frozen"/>`;
      }
      const sheetViewsXml = `<sheetViews><sheetView${tabSelAttr}${showGridAttr} workbookViewId="0">${paneXml}</sheetView></sheetViews>`;
      const defaultRowPt = defaultRowHeightPx > 0 ? pxToPt(defaultRowHeightPx) : 18;
      const sheetFormatPrXml = `<sheetFormatPr defaultRowHeight="${defaultRowPt}"/>`;
      let mergesXml = "";
      if (merges.length > 0) {
        const refs = merges.map(
          (m) => `<mergeCell ref="${colIndexToLetter(m.startCol)}${m.startRow + 1}:${colIndexToLetter(m.endCol)}${m.endRow + 1}"/>`
        );
        mergesXml = `<mergeCells count="${refs.length}">${refs.join("")}</mergeCells>`;
      }
      const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + sheetViewsXml + sheetFormatPrXml + colsXml + `<sheetData>${rowXmlParts.join("")}</sheetData>` + mergesXml + "</worksheet>";
      zipEntries.push({ name: `xl/worksheets/sheet${sheetNum}.xml`, data: sheetXml });
      contentTypeOverrides.push(
        `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      );
      workbookSheetsXml.push(
        `<sheet name="${escapeXml(sheetName)}" sheetId="${sheetNum}" r:id="rIdSheet${sheetNum}"/>`
      );
      workbookRelsXml.push(
        `<Relationship Id="rIdSheet${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
      );
    });
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">` + sharedStrings.map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join("") + "</sst>";
    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheetsXml.join("")}</sheets></workbook>`;
    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + workbookRelsXml.join("") + "</Relationships>";
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + contentTypeOverrides.join("") + "</Types>";
    zipEntries.push(
      { name: "[Content_Types].xml", data: contentTypes },
      { name: "_rels/.rels", data: rootRels },
      { name: "xl/workbook.xml", data: workbookXml },
      { name: "xl/_rels/workbook.xml.rels", data: workbookRels },
      { name: "xl/styles.xml", data: styleRegistry.toXml() },
      { name: "xl/sharedStrings.xml", data: sharedStringsXml }
    );
    return buildZip(zipEntries);
  }

  // src/adapters/sheet.js
  function mapBorderStyle(borderEdge, engine = "wecom") {
    if (!borderEdge) return null;
    const st = borderEdge.style ?? borderEdge.lineStyle ?? borderEdge.type;
    const w = Number(borderEdge.width || 1);
    if (st === null || st === void 0 || st === 0 || st === "none") return null;
    let styleName = "thin";
    if (typeof st === "string") {
      const low = st.toLowerCase();
      if (["thin", "medium", "thick", "dashed", "dotted", "double", "hair", "dashDot"].includes(low)) {
        styleName = low;
      } else if (low === "solid") {
        styleName = w >= 3 ? "thick" : w >= 2 ? "medium" : "thin";
      }
    } else if (typeof st === "number") {
      if (engine === "qqdocs") {
        if (st === 1) return null;
        if (st === 2) styleName = "thin";
        else if (st === 3) styleName = "medium";
        else if (st === 4) styleName = "dashed";
        else if (st === 5) styleName = "dotted";
        else if (st === 6) styleName = "thick";
        else if (st === 7) styleName = "double";
        else styleName = "thin";
      } else {
        if (st === 1) styleName = "thick";
        else if (st === 2) styleName = "medium";
        else if (st === 3) styleName = w >= 3 ? "thick" : w >= 2 ? "medium" : "thin";
        else if (st === 4) styleName = "dashed";
        else if (st === 5) styleName = "dotted";
        else if (st === 6) styleName = "double";
        else styleName = "thin";
      }
    }
    const color = normalizeArgb(borderEdge.color) || "FF000000";
    return { style: styleName, color };
  }
  var BUILTIN_NUMFMTS = {
    1: "0",
    2: "0.00",
    3: "#,##0",
    4: "#,##0.00",
    9: "0%",
    10: "0.00%",
    11: "0.00E+00",
    14: "yyyy-mm-dd",
    22: "yyyy-mm-dd hh:mm"
  };
  function mapHorizontalAlign(val, engine = "wecom") {
    if (!val) return "";
    if (typeof val === "number") {
      if (engine === "qqdocs") {
        return val === 2 ? "left" : val === 3 ? "center" : val === 4 ? "right" : "";
      }
      return val === 1 ? "left" : val === 2 ? "center" : val === 3 ? "right" : "";
    }
    const s = String(val).toLowerCase();
    if (["left", "center", "right", "justify", "fill"].includes(s)) return s;
    return "";
  }
  function mapVerticalAlign(val) {
    if (!val) return "";
    if (typeof val === "number") {
      return val === 1 ? "top" : val === 2 ? "center" : val === 3 ? "bottom" : "";
    }
    const s = String(val).toLowerCase();
    if (s === "middle" || s === "center") return "center";
    if (s === "top" || s === "bottom") return s;
    return "";
  }
  function pickNonNull(...vals) {
    for (const v of vals) {
      if (v !== null && v !== void 0 && v !== "") return v;
    }
    return null;
  }
  function extractCellStyle(cell, engine = "wecom") {
    const uf = cell.userEnteredFormat && typeof cell.userEnteredFormat === "object" ? cell.userEnteredFormat : null;
    const ef = cell.effectiveFormat && typeof cell.effectiveFormat === "object" ? cell.effectiveFormat : null;
    const sf = cell.style && typeof cell.style === "object" ? cell.style : cell.s && typeof cell.s === "object" ? cell.s : null;
    if (!uf && !ef && !sf) return null;
    const tf1 = uf?.textFormat || sf?.font || null;
    const tf2 = ef?.textFormat || null;
    let font = null;
    if (tf1 || tf2) {
      const fObj = {
        name: pickNonNull(tf1?.fontFamily, tf1?.name, tf2?.fontFamily, tf2?.name) || void 0,
        size: Number(pickNonNull(tf1?.fontSize, tf1?.sz, tf1?.size, tf2?.fontSize, tf2?.sz, tf2?.size) || 0) || void 0,
        bold: Boolean(tf1?.bold ?? tf1?.b ?? tf2?.bold),
        italic: Boolean(tf1?.italic ?? tf1?.i ?? tf2?.italic),
        underline: Boolean(tf1?.underline ?? tf1?.u ?? tf2?.underline),
        strike: Boolean(tf1?.strikethrough ?? tf1?.strike ?? tf2?.strikethrough),
        color: normalizeArgb(pickNonNull(tf1?.color, tf1?.foregroundColor, tf2?.color)) || void 0
      };
      if (fObj.name || fObj.size || fObj.bold || fObj.italic || fObj.underline || fObj.strike || fObj.color) {
        font = fObj;
      }
    }
    let sfFillColor = null;
    if (sf?.fill) {
      const pf = sf.fill.patternFill;
      if (pf) {
        if (pf.patternType !== 1 && pf.patternType !== "none") {
          sfFillColor = pf.fgColor || pf.color || null;
        }
      } else {
        sfFillColor = sf.fill.fgColor || sf.fill.color || null;
      }
    }
    const fill = normalizeArgb(pickNonNull(uf?.backgroundColor, sfFillColor, sf?.bgColor, ef?.backgroundColor));
    const b1 = uf?.borders || sf?.border || null;
    const b2 = ef?.borders || null;
    let border = null;
    if (b1 || b2) {
      const top = mapBorderStyle(b1?.top || b2?.top, engine);
      const bottom = mapBorderStyle(b1?.bottom || b2?.bottom, engine);
      const left = mapBorderStyle(b1?.left || b2?.left, engine);
      const right = mapBorderStyle(b1?.right || b2?.right, engine);
      if (top || bottom || left || right) {
        border = { top, bottom, left, right };
      }
    }
    const h = mapHorizontalAlign(
      pickNonNull(uf?.horizontalAlign, uf?.horizontalAlignment, sf?.alignment?.horizontal, ef?.horizontalAlign),
      engine
    );
    const v = mapVerticalAlign(
      pickNonNull(uf?.verticalAlign, uf?.verticalAlignment, sf?.alignment?.vertical, ef?.verticalAlign)
    );
    const wrapRaw = pickNonNull(uf?.wrapStrategy, sf?.wrapText, sf?.alignment?.wrapText, ef?.wrapStrategy);
    const wrapText = wrapRaw === true || wrapRaw === "normal" || wrapRaw === "wrap" || wrapRaw === "WRAP" || wrapRaw === 2;
    const alignment = h || v || wrapText ? { horizontal: h, vertical: v, wrapText } : null;
    const resolveNumFmt = (nf) => {
      if (!nf) return "";
      if (typeof nf === "string") return nf.toLowerCase() === "general" ? "" : nf;
      if (typeof nf === "object") {
        const pat = nf._pattern || nf.pattern || nf.formatCode || nf.code || "";
        if (pat && pat.toLowerCase() !== "general") return pat;
        const nid = nf._id ?? nf.numFmtId;
        if (nid != null && BUILTIN_NUMFMTS[nid]) return BUILTIN_NUMFMTS[nid];
      }
      return "";
    };
    const numFmt = resolveNumFmt(uf?.numberFormat) || resolveNumFmt(sf?.numberFormat) || resolveNumFmt(sf?.numFmt) || resolveNumFmt(ef?.numberFormat) || "";
    if (!font && !fill && !border && !alignment && !numFmt) return null;
    return { font, fill, border, alignment, numFmt };
  }
  function normalizeCell(cell, engine = "wecom") {
    if (cell === null || cell === void 0) return null;
    if (typeof cell !== "object") {
      return { value: cell, text: String(cell) };
    }
    let rawVal = null;
    let displayText = "";
    let formula = null;
    let hyperlink = null;
    if (typeof cell.formula === "string" && cell.formula) {
      formula = cell.formula;
    } else if (cell.f && typeof cell.f === "string") {
      formula = cell.f;
    } else if (typeof cell.editValue === "string" && cell.editValue.startsWith("=")) {
      formula = cell.editValue;
    } else if (typeof cell.getFormula === "function") {
      try {
        formula = cell.getFormula() || null;
      } catch (_) {
      }
    }
    let effectiveType = null;
    if (cell.effectiveValue && typeof cell.effectiveValue === "object") {
      const ev = cell.effectiveValue;
      effectiveType = ev.type;
      if (ev.value !== void 0 && ev.value !== null) rawVal = ev.value;
      else if (ev.numberValue !== void 0) rawVal = ev.numberValue;
      else if (ev.stringValue !== void 0) rawVal = ev.stringValue;
      else if (ev.boolValue !== void 0) rawVal = ev.boolValue;
    } else if (cell.v !== void 0 && cell.v !== null) {
      rawVal = typeof cell.v === "object" ? cell.v.value ?? cell.v.text ?? null : cell.v;
    } else if (cell.value !== void 0 && cell.value !== null) {
      rawVal = typeof cell.value === "object" ? cell.value.value ?? cell.value.text ?? null : cell.value;
    } else if (typeof cell.getValue === "function") {
      try {
        rawVal = cell.getValue();
      } catch (_) {
      }
    }
    if (cell.formattedValue && typeof cell.formattedValue === "object") {
      displayText = cell.formattedValue.value ?? "";
    } else if (typeof cell.formattedValue === "string") {
      displayText = cell.formattedValue;
    } else if (typeof cell.m === "string") {
      displayText = cell.m;
    } else if (typeof cell.text === "string") {
      displayText = cell.text;
    } else if (typeof cell.displayText === "string") {
      displayText = cell.displayText;
    } else if (typeof cell.getFormattedValue === "function") {
      try {
        const fv = cell.getFormattedValue();
        displayText = typeof fv === "object" && fv ? fv.value ?? "" : fv ?? "";
      } catch (_) {
      }
    } else if (typeof cell.editValue === "string") {
      displayText = cell.editValue;
    }
    if (displayText === "" && rawVal !== null && rawVal !== void 0) {
      displayText = String(rawVal);
    }
    if (rawVal === null || rawVal === void 0) {
      rawVal = displayText !== "" ? displayText : null;
    }
    if (typeof rawVal === "string" && rawVal !== "" && (effectiveType === 0 || /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rawVal)) && rawVal.length <= 16) {
      const num = Number(rawVal);
      if (Number.isFinite(num)) rawVal = num;
    }
    if (typeof cell.hyperlink === "string" && cell.hyperlink) {
      hyperlink = cell.hyperlink;
    } else if (cell.hyperlink && typeof cell.hyperlink === "object") {
      hyperlink = cell.hyperlink.url || cell.hyperlink.href || cell.hyperlink.link || null;
    } else if (cell.link) {
      hyperlink = typeof cell.link === "string" ? cell.link : cell.link.url || null;
    }
    const style = extractCellStyle(cell, engine);
    const bold = Boolean(style?.font?.bold);
    const hasValue = rawVal !== null && rawVal !== void 0 && rawVal !== "" || Boolean(displayText) || Boolean(formula);
    const hasVisual = Boolean(style && (style.fill || style.border));
    if (!hasValue && !hasVisual) {
      return null;
    }
    return {
      value: hasValue ? rawVal : null,
      text: hasValue ? String(displayText ?? "") : "",
      formula,
      hyperlink,
      bold,
      style
    };
  }
  function trimGrid(rows) {
    let maxRow = -1;
    let maxCol = -1;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = row.length - 1; c >= 0; c--) {
        if (row[c] !== null && row[c] !== void 0) {
          if (r > maxRow) maxRow = r;
          if (c > maxCol) maxCol = c;
          break;
        }
      }
    }
    if (maxRow < 0 || maxCol < 0) return [];
    const trimmed = [];
    for (let r = 0; r <= maxRow; r++) {
      const src = rows[r] || [];
      const out = new Array(maxCol + 1).fill(null);
      for (let c = 0; c <= maxCol; c++) {
        out[c] = src[c] ?? null;
      }
      trimmed.push(out);
    }
    return trimmed;
  }
  function readWeComSheet(sheet) {
    const id = sheet.getSheetId?.() || sheet.id || "sheet";
    const name = sheet.getName?.() || sheet.getTitle?.() || sheet.name || "工作表";
    const data = sheet.getData?.() || sheet.data;
    const props = sheet.getProperties?.() || sheet.properties || {};
    const gp = props.gridProperties || {};
    const rows = [];
    if (data && Array.isArray(data.rowData)) {
      const startRow = data.startRow || 0;
      const startCol = data.startColumn || 0;
      for (let r = 0; r < data.rowData.length; r++) {
        const rd = data.rowData[r];
        if (!rd || !Array.isArray(rd.values)) continue;
        const targetRow = startRow + r;
        if (!rows[targetRow]) rows[targetRow] = [];
        for (let c = 0; c < rd.values.length; c++) {
          const norm = normalizeCell(rd.values[c]);
          if (norm) rows[targetRow][startCol + c] = norm;
        }
      }
    }
    const rowHeightsPx = [];
    const hiddenRows = /* @__PURE__ */ new Set();
    if (Array.isArray(data?.rowMetadata)) {
      data.rowMetadata.forEach((rm, idx) => {
        if (!rm) return;
        if (rm.pixelSize > 0) rowHeightsPx[idx] = rm.pixelSize;
        if (rm.hiddenByUser || rm.hiddenByFilter) hiddenRows.add(idx);
      });
    }
    const colWidthsPx = [];
    const hiddenCols = /* @__PURE__ */ new Set();
    if (Array.isArray(data?.columnMetadata)) {
      data.columnMetadata.forEach((cm, idx) => {
        if (!cm) return;
        if (cm.pixelSize > 0) colWidthsPx[idx] = cm.pixelSize;
        if (cm.hiddenByUser || cm.hiddenByFilter) hiddenCols.add(idx);
      });
    }
    const rawMerges = sheet.getMerges?.() || sheet.merges || [];
    const merges = rawMerges.map((m) => ({
      startRow: m.startRowIndex ?? m.startRow ?? 0,
      endRow: m.endRowIndex ?? m.endRow ?? 0,
      startCol: m.startColIndex ?? m.startColumnIndex ?? m.startCol ?? 0,
      endCol: m.endColIndex ?? m.endColumnIndex ?? m.endCol ?? 0
    })).filter((m) => m.endRow > m.startRow || m.endCol > m.startCol);
    const images = [];
    try {
      const rawImgs = sheet.getImages?.() || sheet.images || [];
      const list = Array.isArray(rawImgs) ? rawImgs : Object.values(rawImgs || {});
      for (const img of list) {
        const url = img?.url || img?.src || img?.imageUrl || "";
        if (url && String(url).startsWith("http")) {
          images.push({ url, alt: img?.name || img?.alt || "sheet-image" });
        }
      }
    } catch (_) {
    }
    const trimmedRows = trimGrid(rows);
    return {
      id,
      name,
      rows: trimmedRows,
      merges,
      images,
      hasNativeStyles: true,
      headerRowIndex: -1,
      colWidthsPx,
      rowHeightsPx,
      defaultColWidthPx: sheet._standardWidth || 107,
      defaultRowHeightPx: sheet._standardHeight || 24,
      hiddenRows,
      hiddenCols,
      frozenRows: gp.frozenRowCount || 0,
      frozenCols: gp.frozenColCount || 0,
      showGridLines: gp.hideGridlines !== true
    };
  }
  function readQQDocsWorkbookSheet(sheet, wb) {
    const id = sheet.getSheetId?.() || sheet.id || "sheet";
    const name = sheet.getSheetName?.() || sheet.getName?.() || sheet.name || "工作表";
    const rows = [];
    const rowCount = Math.min(sheet.getRowCount?.() || 0, 5e4);
    const colCount = Math.min(sheet.getColCount?.() || 0, 500);
    const hasPosGetter = typeof sheet.getCellDataAtPosition === "function";
    const hasGridGet = typeof sheet.cellDataGrid?.get === "function";
    const defaultXfs = wb?.getDefaultXfs?.() || null;
    const used = sheet.cellDataGrid?.usedRange;
    const hwRow = used?.endRow ?? used?.endRowIndex ?? sheet.highWaterMark?.row ?? sheet.highWaterMark?.maxRow;
    const hwCol = used?.endCol ?? used?.endColIndex ?? sheet.highWaterMark?.col ?? sheet.highWaterMark?.maxCol;
    const startR = Math.max(0, used?.startRow ?? used?.startRowIndex ?? 0);
    const startC = Math.max(0, used?.startCol ?? used?.startColIndex ?? 0);
    const maxR = Math.min(rowCount, hwRow != null ? hwRow + 2 : Math.min(rowCount, 5e3));
    const maxC = Math.min(colCount, hwCol != null ? hwCol + 2 : Math.min(colCount, 200));
    let hasAnyStyle = false;
    if ((hasPosGetter || hasGridGet) && rowCount > 0 && colCount > 0) {
      for (let r = startR; r < maxR; r++) {
        if (!used && typeof sheet.isRowEmpty === "function") {
          try {
            if (sheet.isRowEmpty(r)) continue;
          } catch (_) {
          }
        }
        for (let c = startC; c < maxC; c++) {
          let cell = null;
          try {
            cell = hasPosGetter ? sheet.getCellDataAtPosition(r, c) : sheet.cellDataGrid.get(r, c);
          } catch (_) {
          }
          if (!cell) continue;
          const norm = normalizeCell(cell, "qqdocs");
          if (norm) {
            if (norm.style) hasAnyStyle = true;
            if (!rows[r]) rows[r] = [];
            rows[r][c] = norm;
          }
        }
      }
    }
    const rowHeightsPx = [];
    const colWidthsPx = [];
    const hiddenRows = /* @__PURE__ */ new Set();
    const hiddenCols = /* @__PURE__ */ new Set();
    const defaultRowPx = sheet.getDefaultRowHeight?.() || 24;
    const defaultColPx = sheet.getDefaultColWidth?.() || 100;
    for (let r = 0; r < rows.length; r++) {
      try {
        const h = sheet.getRowHeight?.(r);
        if (h > 0 && h !== defaultRowPx) rowHeightsPx[r] = h;
        if (sheet.isRowHidden?.(r)) hiddenRows.add(r);
      } catch (_) {
      }
    }
    const maxColFound = rows.reduce((acc, r) => Math.max(acc, r ? r.length : 0), 0);
    for (let c = 0; c < maxColFound; c++) {
      try {
        const w = sheet.getColWidth?.(c);
        if (w > 0) colWidthsPx[c] = w;
        if (sheet.isColHidden?.(c)) hiddenCols.add(c);
      } catch (_) {
      }
    }
    const merges = [];
    try {
      const mm = sheet.mergeManager;
      const rawList = [];
      if (Array.isArray(mm?.mergeList)) {
        rawList.push(...mm.mergeList);
      } else if (typeof mm?.each === "function") {
        mm.each((m) => {
          if (m) rawList.push(m);
        });
      } else {
        const fallback = mm?.getMerges?.() || mm?.getAllMerges?.() || mm?.merges || (mm?.mergeMap instanceof Map ? [...mm.mergeMap.values()] : []);
        if (Array.isArray(fallback)) rawList.push(...fallback);
      }
      for (const m of rawList) {
        const sr = m.startRow ?? m.startRowIndex ?? m.top ?? 0;
        const er = m.endRow ?? m.endRowIndex ?? m.bottom ?? 0;
        const sc = m.startCol ?? m.startColIndex ?? m.startColumnIndex ?? m.left ?? 0;
        const ec = m.endCol ?? m.endColIndex ?? m.endColumnIndex ?? m.right ?? 0;
        if (er > sr || ec > sc) {
          merges.push({ startRow: sr, endRow: er, startCol: sc, endCol: ec });
        }
      }
    } catch (_) {
    }
    const trimmedRows = trimGrid(rows);
    return {
      id,
      name,
      rows: trimmedRows,
      merges,
      images: [],
      hasNativeStyles: hasAnyStyle || Boolean(defaultXfs),
      headerRowIndex: !hasAnyStyle && trimmedRows.length > 0 ? 0 : -1,
      colWidthsPx,
      rowHeightsPx,
      defaultColWidthPx: defaultColPx,
      defaultRowHeightPx: defaultRowPx,
      hiddenRows,
      hiddenCols,
      frozenRows: sheet.getFrozenRowCount?.() || 0,
      frozenCols: sheet.getFrozenColCount?.() || 0,
      showGridLines: sheet.getShowGridLines ? sheet.getShowGridLines() !== false : true
    };
  }
  async function ensureWeComSheetLoaded(app, sheet, onProgress) {
    if (sheet.isLoaded) return;
    const sid = sheet.getSheetId?.();
    if (!sid) return;
    onProgress?.(`正在加载工作表「${sheet.getName?.() || sid}」...`);
    try {
      if (typeof app.dataCenter?.loadSheetData === "function") {
        await app.dataCenter.loadSheetData(sid);
        await sleep(300);
        return;
      }
    } catch (e) {
      warn(`loadSheetData(${sid}) 失败，尝试兜底`, e);
    }
    try {
      if (typeof app.spreadsheet?.setActiveSheetId === "function") {
        const prevId = app.spreadsheet.getActiveSheetId?.();
        app.spreadsheet.setActiveSheetId(sid);
        for (let i = 0; i < 15; i++) {
          await sleep(250);
          if (sheet.isLoaded) break;
        }
        if (prevId && prevId !== sid) app.spreadsheet.setActiveSheetId(prevId);
      }
    } catch (_) {
    }
  }
  async function ensureQQDocsSheetLoaded(app, sheet, onProgress) {
    const isInited = typeof sheet.getIsInitialized === "function" ? sheet.getIsInitialized() : true;
    if (isInited) return;
    const sid = sheet.getSheetId?.();
    if (!sid) return;
    onProgress?.(`正在加载工作表「${sheet.getSheetName?.() || sid}」...`);
    try {
      if (typeof app.dataCenterService?.loadSheetData === "function") {
        await app.dataCenterService.loadSheetData(sid);
        await sleep(300);
      }
    } catch (e) {
      warn(`dataCenterService.loadSheetData(${sid}) 失败`, e);
    }
  }
  async function extractSheet({ config, onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    const exportAll = config?.exportAllSheets !== false;
    const app = win.SpreadsheetApp;
    if (!app) {
      throw new Error("未检测到表格引擎实例 (SpreadsheetApp)，请等待表格完全渲染后再试");
    }
    const extractedSheets = [];
    let activeSheetId = "";
    if (app.spreadsheet && typeof app.spreadsheet.getSheets === "function") {
      const allSheets = app.spreadsheet.getSheets() || [];
      activeSheetId = app.spreadsheet.getActiveSheetId?.() || allSheets[0]?.getSheetId?.() || "";
      const targetSheets = exportAll ? allSheets : allSheets.filter((s) => s.getSheetId?.() === activeSheetId);
      log(`检测到企业微信表格引擎，共 ${allSheets.length} 张工作表，本次导出 ${targetSheets.length} 张`);
      for (const s of targetSheets) {
        await ensureWeComSheetLoaded(app, s, onProgress);
        extractedSheets.push(readWeComSheet(s));
      }
      const title = app.spreadsheet.getTitle?.() || params.title;
      return {
        kind: "spreadsheet",
        title,
        creator: params.creator,
        sourceType: "sheet",
        sheets: extractedSheets,
        activeSheetId
      };
    }
    if (app.workbook) {
      const wb = app.workbook;
      const wm = wb.worksheetManager;
      const allSheets = wm?.getSheetList?.() || wm?.sheetList || (wb.activeSheet ? [wb.activeSheet] : []);
      activeSheetId = wb.activeSheetId || wm?.activeSheetId || wb.activeSheet?.getSheetId?.() || allSheets[0]?.getSheetId?.() || "";
      const targetSheets = exportAll ? allSheets : allSheets.filter((s) => (s.getSheetId?.() || s.id) === activeSheetId);
      log(`检测到腾讯文档新版表格引擎，共 ${allSheets.length} 张工作表，本次导出 ${targetSheets.length} 张`);
      for (const s of targetSheets) {
        await ensureQQDocsSheetLoaded(app, s, onProgress);
        extractedSheets.push(readQQDocsWorkbookSheet(s, wb));
      }
      return {
        kind: "spreadsheet",
        title: params.title,
        creator: params.creator,
        sourceType: "sheet",
        sheets: extractedSheets,
        activeSheetId
      };
    }
    throw new Error("无法识别当前表格内部模型结构，请刷新页面后重试");
  }

  // src/adapters/smartsheet.js
  function formatSmartDate(tsVal, fmtStr = "") {
    const num = Number(tsVal);
    if (!Number.isFinite(num) || num <= 0) return null;
    const d = new Date(num);
    if (Number.isNaN(d.getTime())) return null;
    const pad2 = (n) => String(n).padStart(2, "0");
    const datePart = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    if (/[Hh:]/.test(String(fmtStr || ""))) {
      return `${datePart} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
    return datePart;
  }
  function buildOptionMap(fieldDef) {
    const options = /* @__PURE__ */ new Map();
    const candidates = [
      fieldDef?.k17?.k3,
      // 单选 (type 17)
      fieldDef?.k9?.k3,
      // 多选 (type 9)
      fieldDef?.k18?.k3,
      // 兼容旧版结构
      fieldDef?.options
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
  function parseComputedCacheK36(k36) {
    if (!k36 || typeof k36.k1 !== "string" || !k36.k1.trim()) return null;
    try {
      const parsed = JSON.parse(k36.k1);
      const items = Array.isArray(parsed?.data) ? parsed.data : [];
      const texts = [];
      let singleLink = "";
      for (const item of items) {
        if (item === null || item === void 0) continue;
        if (typeof item === "string" || typeof item === "number") {
          texts.push(String(item));
        } else if (typeof item === "object") {
          const t = item.text ?? item.name ?? item.title ?? item.value ?? "";
          if (t !== "" && t !== null && t !== void 0) {
            texts.push(String(t));
            if (items.length === 1 && (item.link || item.url)) {
              singleLink = String(item.link || item.url);
            }
          }
        }
      }
      const joined = texts.join(", ").trim();
      if (!joined) return null;
      return singleLink ? { value: joined, text: joined, hyperlink: singleLink } : { value: joined, text: joined };
    } catch {
      return null;
    }
  }
  function formatSmartArray(arr, typeId, options, userMap) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    if (typeId === 1) {
      const text = arr.map((item) => {
        if (item === null || item === void 0) return "";
        if (typeof item === "string" || typeof item === "number") return String(item);
        return String(item.k2 ?? item.text ?? item.name ?? item.title ?? "");
      }).join("");
      return text ? { value: text, text } : null;
    }
    if (typeId === 8) {
      const links = [];
      for (const item of arr) {
        if (!item) continue;
        if (typeof item === "string") {
          links.push({ label: item, url: item });
        } else if (typeof item === "object") {
          const url = String(item.k3 || item.url || item.link || "").trim();
          const label = String(item.k2 || item.text || item.name || url).trim();
          if (label || url) links.push({ label: label || url, url });
        }
      }
      if (links.length === 0) return null;
      if (links.length === 1) {
        const { label, url } = links[0];
        return url ? { value: label, text: label, hyperlink: url } : { value: label, text: label };
      }
      const joined2 = links.map((l) => l.url && l.label !== l.url ? `${l.label} (${l.url})` : l.label).join(", ");
      return { value: joined2, text: joined2 };
    }
    const parts = [];
    for (const item of arr) {
      if (item === null || item === void 0) continue;
      if (typeof item === "string" || typeof item === "number") {
        const s = String(item);
        parts.push(options.get(s) || userMap.get(s) || s);
      } else if (typeof item === "object") {
        const idKey = item.k1 ? String(item.k1) : "";
        const txt = item.text || item.k2 || item.name || item.title || item.url || item.k3 || item.link || (idKey ? options.get(idKey) || userMap.get(idKey) || idKey : "");
        if (txt) parts.push(String(txt));
      }
    }
    const joined = parts.join(", ");
    return joined ? { value: joined, text: joined } : null;
  }
  function formatSmartFieldValue(rawVal, fieldDef, userMap) {
    if (rawVal === null || rawVal === void 0) return null;
    const options = buildOptionMap(fieldDef);
    if (typeof rawVal === "string" || typeof rawVal === "number" || typeof rawVal === "boolean") {
      if (typeof rawVal === "boolean") return { value: rawVal, text: rawVal ? "是" : "否" };
      const mapped = options.get(String(rawVal)) || userMap.get(String(rawVal));
      if (mapped !== void 0) return { value: mapped, text: mapped };
      return { value: rawVal, text: String(rawVal) };
    }
    if (Array.isArray(rawVal)) {
      return formatSmartArray(rawVal, fieldDef?.k31, options, userMap);
    }
    if (typeof rawVal === "object") {
      const isTypedEnvelope = "k30" in rawVal || "k31" in rawVal || "k32" in rawVal || "k36" in rawVal;
      if (rawVal.k36) {
        const cached = parseComputedCacheK36(rawVal.k36);
        if (cached) return cached;
      }
      if (isTypedEnvelope) {
        const typeId = rawVal.k30 ?? fieldDef?.k31;
        const payload = typeId !== void 0 ? rawVal[`k${typeId}`] : void 0;
        if (payload === null || payload === void 0 || payload === "") return null;
        if (typeId === 25 && typeof payload === "object") {
          const code = payload.k2 || payload.k1 || "";
          return code ? { value: String(code), text: String(code) } : null;
        }
        if (typeId === 14 && (typeof payload === "number" || typeof payload === "string" && payload.trim() !== "")) {
          const n = Number(payload);
          if (Number.isFinite(n)) {
            const isPercent = fieldDef?.k14?.k1 === 0 || fieldDef?.k14?.k1 === void 0;
            if (isPercent) {
              return { value: n / 100, text: `${n}%`, style: { numFmt: "0%" } };
            }
            return { value: n, text: String(n) };
          }
        }
        if (typeId === 4 || typeId === 21 || typeId === 22) {
          const fmt = fieldDef?.[`k${typeId}`]?.k1 || fieldDef?.k4?.k1 || "";
          const formatted = formatSmartDate(payload, fmt);
          if (formatted) return { value: formatted, text: formatted };
        }
        if ((typeId === 2 || typeId === 13) && (typeof payload === "number" || typeof payload === "string")) {
          const n = Number(payload);
          if (Number.isFinite(n)) return { value: n, text: String(payload) };
        }
        if (typeId === 15 || typeId === 16) {
          const s = String(payload).trim();
          return s ? { value: s, text: s } : null;
        }
        if (typeof payload === "boolean") {
          return { value: payload, text: payload ? "是" : "否" };
        }
        if (Array.isArray(payload)) {
          return formatSmartArray(payload, typeId, options, userMap);
        }
        if (typeof payload === "string" || typeof payload === "number") {
          const s = String(payload);
          const mapped = options.get(s) || userMap.get(s);
          if (mapped !== void 0) return { value: mapped, text: mapped };
          return { value: payload, text: s };
        }
        if (typeof payload === "object") {
          const txt = payload.k2 || payload.text || payload.name || payload.title || payload.k1 || "";
          return txt ? { value: String(txt), text: String(txt) } : null;
        }
        return null;
      }
      if (typeof rawVal.k1 === "boolean") {
        return { value: rawVal.k1, text: rawVal.k1 ? "是" : "否" };
      }
      if (rawVal.k1 !== void 0 && typeof rawVal.k1 === "number" && fieldDef?.k31 === 4) {
        const formatted = formatSmartDate(rawVal.k1, fieldDef?.k4?.k1);
        if (formatted) return { value: formatted, text: formatted };
      }
      if (Array.isArray(rawVal.k1)) {
        return formatSmartArray(rawVal.k1, fieldDef?.k31, options, userMap);
      }
      if (typeof rawVal.k1 === "string" || typeof rawVal.k1 === "number") {
        const s = String(rawVal.k1);
        if (fieldDef?.k31 === 4 && /^\d{12,13}$/.test(s)) {
          const formatted = formatSmartDate(s, fieldDef?.k4?.k1);
          if (formatted) return { value: formatted, text: formatted };
        }
        const mapped = options.get(s) || userMap.get(s);
        if (mapped !== void 0) return { value: mapped, text: mapped };
        if (fieldDef?.k31 === 2 && !Number.isNaN(Number(s))) {
          return { value: Number(s), text: s };
        }
        return { value: rawVal.k1, text: s };
      }
      if (rawVal.text !== void 0) {
        return { value: rawVal.text, text: String(rawVal.text) };
      }
      if (rawVal.value !== void 0) {
        return formatSmartFieldValue(rawVal.value, fieldDef, userMap);
      }
    }
    return null;
  }
  function filterSmartSheetHeaders(headerList) {
    if (!Array.isArray(headerList)) return [];
    return headerList.filter((h) => h && !h.hidden && (!h.type || h.type === "smartsheet"));
  }
  function parseSmartSheetPayload(jsonText, fallbackName = "智能表") {
    const packets = JSON.parse(jsonText);
    const flatCommands = [];
    if (Array.isArray(packets)) {
      for (const item of packets) {
        if (Array.isArray(item)) flatCommands.push(...item);
        else if (item && typeof item === "object") flatCommands.push(item);
      }
    }
    let sheetId = "";
    let fieldDefs = {};
    let colOrder = [];
    let rowOrder = [];
    const userMap = /* @__PURE__ */ new Map();
    const recordsMap = {};
    for (const cmd of flatCommands) {
      if (!cmd || !cmd.c) continue;
      const c = cmd.c;
      if (c.k1 && typeof c.k1 === "string" && !sheetId) sheetId = c.k1;
      if (cmd.t === 3005 || c.k3 && c.k3.k3) {
        const schema = c.k3 || {};
        if (schema.k3 && typeof schema.k3 === "object") {
          fieldDefs = { ...fieldDefs, ...schema.k3 };
        }
        if (Array.isArray(schema.k4) && schema.k4[0]?.k1) {
          const view = schema.k4[0].k1;
          if (Array.isArray(view.k1) && view.k1.length > 0) rowOrder = view.k1;
          if (Array.isArray(view.k2) && view.k2.length > 0) colOrder = view.k2;
        }
        if (schema.k5 && typeof schema.k5 === "object") {
          for (const [uid, uObj] of Object.entries(schema.k5)) {
            if (uObj?.k2) userMap.set(uid, uObj.k2);
          }
        }
      }
      if (cmd.t === 3028 || c.k2 && c.k2.k1 && typeof c.k2.k1 === "object") {
        const recObj = c.k2?.k1 || {};
        for (const [rid, rec] of Object.entries(recObj)) {
          recordsMap[rid] = rec?.k1 || rec || {};
        }
      }
    }
    const allColIds = [...colOrder];
    for (const fid of Object.keys(fieldDefs)) {
      if (!allColIds.includes(fid)) allColIds.push(fid);
    }
    const allRowIds = [...rowOrder];
    for (const rid of Object.keys(recordsMap)) {
      if (!allRowIds.includes(rid)) allRowIds.push(rid);
    }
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
      id: sheetId || "smartsheet",
      name: fallbackName,
      rows,
      merges: [],
      images: [],
      headerRowIndex: 0
    };
  }
  async function fetchSmartSheetTabBase64(params, tabId) {
    const qs = new URLSearchParams({
      noEscape: "1",
      enableSmartsheetSplit: "1",
      supportOptimizedVer: "4",
      chunkCellSize: "15000",
      enableChunkRank: "1",
      startrow: "0",
      endrow: "2000",
      id: params.urlDocId || params.docId,
      normal: "1",
      outformat: "1",
      wb: "1",
      nowb: "0",
      t: String(Date.now())
    });
    if (tabId) qs.set("tab", tabId);
    if (params.scode) qs.set("scode", params.scode);
    if (params.xsrf) qs.set("xsrf", params.xsrf);
    const resp = await fetch(`/dop-api/opendoc?${qs.toString()}`, { credentials: "include" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const textArr = data?.clientVars?.collab_client_vars?.initialAttributedText?.text;
    if (Array.isArray(textArr) && textArr[0]?.smartsheet) {
      return textArr[0].smartsheet;
    }
    return "";
  }
  async function extractSmartSheet({ config, onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    const exportAll = config?.exportAllSheets !== false;
    const cv = win.clientVars || {};
    const ccv = cv.collab_client_vars || {};
    const headerList = ccv.header?.[0]?.d || [];
    const dataHeaders = filterSmartSheetHeaders(headerList);
    const activeTabId = params.tab || dataHeaders[0]?.id || headerList[0]?.id || "";
    const sheets = [];
    if (dataHeaders.length > 0) {
      const targets = exportAll ? dataHeaders : dataHeaders.filter((h) => h.id === activeTabId);
      const listToExport = targets.length > 0 ? targets : [dataHeaders[0]];
      log(`检测到智能表格，共 ${dataHeaders.length} 张数据子表（总标签 ${headerList.length}），本次导出 ${listToExport.length} 张`);
      for (const tabInfo of listToExport) {
        const tabId = tabInfo.id;
        const tabName = tabInfo.name || tabInfo.title || tabId;
        onProgress?.(`正在解析子表「${tabName}」...`);
        let parsedSheet = null;
        if (tabId === activeTabId && Array.isArray(ccv.initialAttributedText?.text)) {
          const inlineB64 = ccv.initialAttributedText.text[0]?.smartsheet || "";
          if (inlineB64) {
            try {
              const jsonText = await inflateBase64Zlib(inlineB64);
              const candidate = parseSmartSheetPayload(jsonText, tabName);
              if (!candidate.id || candidate.id === "smartsheet" || candidate.id === tabId) {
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
      let b64 = ccv.initialAttributedText?.text?.[0]?.smartsheet || "";
      if (!b64) {
        b64 = await fetchSmartSheetTabBase64(params, activeTabId);
      }
      if (b64) {
        const jsonText = await inflateBase64Zlib(b64);
        sheets.push(parseSmartSheetPayload(jsonText, params.title));
      }
    }
    if (sheets.length === 0) {
      throw new Error("未能获取到智能表格数据，请刷新页面后重试");
    }
    return {
      kind: "spreadsheet",
      title: params.title,
      creator: params.creator,
      sourceType: "smartsheet",
      sheets,
      activeSheetId: activeTabId
    };
  }

  // src/adapters/slide.js
  function parseFontSizePx(node) {
    if (Number(node?.fontSize) > 0) return Number(node.fontSize);
    if (Number(node?.style?.fontSize) > 0) return Number(node.style.fontSize);
    if (typeof node?.font === "string") {
      const m = node.font.match(/(\d+(?:\.\d+)?)px/i);
      if (m) return Number(m[1]);
    }
    return 0;
  }
  function collectSlideElements(node, acc, offsetX = 0, offsetY = 0) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) collectSlideElements(item, acc, offsetX, offsetY);
      return;
    }
    const tx = offsetX + Number(node.transform?.tx || 0);
    const ty = offsetY + Number(node.transform?.ty || 0);
    const directText = typeof node.content === "string" && node.content || typeof node.text === "string" && node.text || typeof node.str === "string" && node.str || "";
    if (directText && directText.length > 0) {
      const fontSize = parseFontSizePx(node);
      acc.runs.push({ text: directText, fontSize, tx, ty });
    }
    if (Array.isArray(node.paragraphs)) {
      for (const p of node.paragraphs) {
        const runs = p.runs || p.children || p.spans || [];
        const line = runs.map((r) => r?.text || r?.content || r?.value || "").join("").trim();
        if (line) {
          acc.runs.push({ text: line, fontSize: parseFontSizePx(runs[0] || p), tx, ty });
        }
      }
    }
    const imgUrl = node.imageUrl || node.src || node.url || node.image?.url || node.fillStyle?.blipFill?.url || "";
    if (typeof imgUrl === "string" && imgUrl.startsWith("http") && !acc.seenImgs.has(imgUrl)) {
      acc.seenImgs.add(imgUrl);
      acc.images.push({ url: imgUrl, alt: node.name || node.alt || `slide-img-${acc.images.length + 1}` });
    }
    if (Array.isArray(node.rows) && node.rows.length > 0 && node.type && /table/i.test(String(node.type))) {
      const tbl = [];
      for (const r of node.rows) {
        const cells = (r.cells || r || []).map((c) => {
          const sub = { runs: [], images: [], seenImgs: /* @__PURE__ */ new Set(), tables: [] };
          collectSlideElements(c, sub);
          return mergeRunsIntoLines(sub.runs).map((l) => l.text).join(" ").trim();
        });
        if (cells.some(Boolean)) tbl.push(cells);
      }
      if (tbl.length > 0) {
        acc.tables.push(tbl);
        return;
      }
    }
    for (const key of ["children", "items", "elements", "shapes", "layers", "body", "textBody"]) {
      if (node[key]) collectSlideElements(node[key], acc, tx, ty);
    }
  }
  function mergeRunsIntoLines(runs) {
    if (!Array.isArray(runs) || runs.length === 0) return [];
    const sorted = [...runs].sort((a, b) => a.ty - b.ty || a.tx - b.tx);
    const grouped = [];
    for (const r of sorted) {
      const tol = Math.max(8, (r.fontSize || 24) * 0.35);
      const last = grouped[grouped.length - 1];
      if (last && Math.abs(r.ty - last.ty) <= tol) {
        last.runs.push(r);
        if (r.fontSize > last.fontSize) last.fontSize = r.fontSize;
      } else {
        grouped.push({ ty: r.ty, fontSize: r.fontSize || 0, runs: [r] });
      }
    }
    return grouped.map((g) => {
      g.runs.sort((a, b) => a.tx - b.tx);
      const text = g.runs.map((x) => x.text).join("").replace(/\s+/g, " ").trim();
      return { text, fontSize: g.fontSize, ty: g.ty };
    }).filter((l) => l.text.length > 0);
  }
  function parseSlidePageData(pageData, index) {
    const acc = { runs: [], images: [], seenImgs: /* @__PURE__ */ new Set(), tables: [] };
    collectSlideElements(pageData, acc);
    const lines = mergeRunsIntoLines(acc.runs);
    let slideTitle = "";
    let bodyLines = [];
    if (lines.length > 0) {
      const maxFont = Math.max(...lines.map((l) => l.fontSize));
      if (maxFont > 0) {
        const titleParts = [];
        let titleFinished = false;
        for (const ln of lines) {
          if (!titleFinished && ln.fontSize >= maxFont * 0.9) {
            titleParts.push(ln.text);
          } else {
            if (titleParts.length > 0) titleFinished = true;
            bodyLines.push(ln.text);
          }
        }
        slideTitle = titleParts.join(" ").replace(/\s+/g, " ").trim();
      } else {
        slideTitle = lines[0].text;
        bodyLines = lines.slice(1).map((l) => l.text);
      }
    }
    return {
      index,
      title: slideTitle || `第 ${index} 页`,
      texts: bodyLines,
      notes: pageData?.notes || pageData?.noteText || "",
      images: acc.images,
      tables: acc.tables
    };
  }
  async function extractSlide({ onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    onProgress?.("正在解析幻灯片结构...");
    const rd = win.renderData || {};
    const slideInfo = rd.slideInfo || {};
    const renderList = Array.isArray(rd.slideRenderData) ? rd.slideRenderData : [];
    const slides = [];
    if (renderList.length > 0) {
      log(`从 renderData 读取到 ${renderList.length} 页幻灯片`);
      renderList.forEach((pageData, idx) => {
        slides.push(parseSlidePageData(pageData, idx + 1));
      });
    }
    if (slides.length === 0 || slides.every((s) => s.texts.length === 0 && s.images.length === 0 && s.title === `第 ${s.index} 页`)) {
      const domSlides = [];
      const slideEls = document.querySelectorAll('[class*="slide-item"], [class*="slide-page"], [class*="canvas-slide"], .slide-container');
      slideEls.forEach((el, idx) => {
        const lines = (el.innerText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const imgs = [...el.querySelectorAll("img")].map((img) => ({ url: img.currentSrc || img.src, alt: img.alt || "slide-image" })).filter((img) => img.url && img.url.startsWith("http"));
        if (lines.length > 0 || imgs.length > 0) {
          domSlides.push({
            index: idx + 1,
            title: lines[0] || `第 ${idx + 1} 页`,
            texts: lines.slice(1),
            notes: "",
            images: imgs,
            tables: []
          });
        }
      });
      if (domSlides.length > 0) {
        return {
          kind: "slide",
          title: params.title,
          creator: params.creator,
          sourceType: "slide",
          width: slideInfo.slideWidth || 1920,
          height: slideInfo.slideHeight || 1080,
          slides: domSlides
        };
      }
    }
    return {
      kind: "slide",
      title: params.title,
      creator: params.creator,
      sourceType: "slide",
      width: slideInfo.slideWidth || 1920,
      height: slideInfo.slideHeight || 1080,
      slides: slides.length > 0 ? slides : [{ index: 1, title: params.title, texts: [], notes: "", images: [], tables: [] }]
    };
  }

  // src/adapters/board.js
  function extractEditableDocsText(editableDocs) {
    if (!editableDocs || typeof editableDocs !== "object") return "";
    const docs = editableDocs.docs || editableDocs;
    const lines = [];
    const collectPara = (para) => {
      if (!para || typeof para !== "object") return;
      if (Array.isArray(para)) {
        for (const p of para) collectPara(p);
        return;
      }
      if (Array.isArray(para.nodes)) {
        const joined = para.nodes.map((n) => typeof n?.text === "string" ? n.text : "").join("");
        if (joined.trim()) lines.push(joined.trim());
      } else if (typeof para.text === "string" && para.text.trim()) {
        lines.push(para.text.trim());
      }
    };
    if (docs.paragraph) collectPara(docs.paragraph);
    if (docs.paragraphs) collectPara(docs.paragraphs);
    if (Array.isArray(docs.nodes)) collectPara(docs);
    return lines.join("\n").trim();
  }
  function extractNodeText(node) {
    if (!node || typeof node !== "object") return "";
    if (node.editableDocs) {
      const edText = extractEditableDocsText(node.editableDocs);
      if (edText) return edText;
    }
    if (typeof node.text === "string") return node.text.trim();
    if (typeof node.label === "string") return node.label.trim();
    if (typeof node.title === "string") return node.title.trim();
    if (typeof node.name === "string" && !/^(node|shape|rect|group|container|frame|mind|textgraphics|pathtext|sticknote|connectline|artboard|bitmap|pen|\*|图片|画板|页面)_?\d*$/i.test(
      node.name.trim()
    )) {
      return node.name.trim();
    }
    if (node.text && typeof node.text === "object") {
      if (typeof node.text.plainText === "string") return node.text.plainText.trim();
      if (typeof node.text.value === "string") return node.text.value.trim();
      if (Array.isArray(node.text.ops)) {
        return node.text.ops.map((o) => o.insert || "").join("").trim();
      }
    }
    if (node.data) return extractNodeText(node.data);
    if (node.props) return extractNodeText(node.props);
    return "";
  }
  function buildBoardTrees(rawNodes) {
    const byId = /* @__PURE__ */ new Map();
    const nodes = [];
    const edges = [];
    const images = [];
    for (const rn of rawNodes || []) {
      if (!rn || typeof rn !== "object") continue;
      const id = String(rn.id || rn.nodeId || rn.key || `n_${nodes.length}`);
      const type = String(rn.type || rn.nodeType || rn.shape || "node").toLowerCase();
      if (type === "pen") continue;
      if (type.includes("connector") || type.includes("connectline") || type.includes("edge") || type === "line" || rn.source && rn.target || rn.start?.tId && rn.end?.tId) {
        const from = String(rn.start?.tId || rn.source?.id || rn.source || rn.from || rn.startNodeId || "");
        const to = String(rn.end?.tId || rn.target?.id || rn.target || rn.to || rn.endNodeId || "");
        if (from && to && from !== to) {
          edges.push({ from, to, label: extractNodeText(rn) });
        }
        continue;
      }
      const imgUrl = rn.url || rn.src || rn.imageUrl || rn.image?.url || "";
      if (typeof imgUrl === "string" && imgUrl.startsWith("http")) {
        images.push({ url: imgUrl, alt: extractNodeText(rn) || "board-image" });
      }
      if (type === "bitmap" && !imgUrl) continue;
      const text = extractNodeText(rn);
      const rawParent = rn.parentMindMapId || rn.parentId || rn.parent || rn.pid || null;
      const childList = [];
      if (Array.isArray(rn.children)) {
        for (const c of rn.children) {
          const cid = typeof c === "string" ? c : c?.id;
          if (cid) childList.push(String(cid));
        }
      }
      for (const arrKey of ["frontNodes", "endNodes"]) {
        if (Array.isArray(rn[arrKey])) {
          for (const c of rn[arrKey]) {
            const cid = typeof c === "string" ? c : c?.id || c?.tId;
            if (cid && !childList.includes(String(cid))) childList.push(String(cid));
          }
        }
      }
      const item = {
        id,
        type,
        text,
        parentId: rawParent ? String(rawParent) : null,
        childrenIds: childList,
        x: Number(rn.frame?.x ?? rn.x ?? rn.position?.x ?? 0),
        y: Number(rn.frame?.y ?? rn.y ?? rn.position?.y ?? 0),
        w: Number(rn.frame?.width ?? rn.width ?? rn.w ?? 0),
        h: Number(rn.frame?.height ?? rn.height ?? rn.h ?? 0)
      };
      byId.set(id, item);
      nodes.push(item);
      if (Array.isArray(rn.children)) {
        for (const ch of rn.children) {
          if (ch && typeof ch === "object") {
            ch.parentId = ch.parentId || id;
          }
        }
      }
    }
    const childrenMap = /* @__PURE__ */ new Map();
    const hasParent = /* @__PURE__ */ new Set();
    for (const n of nodes) {
      const parentNode = n.parentId ? byId.get(n.parentId) : null;
      if (parentNode && n.parentId !== n.id && (parentNode.text || parentNode.type === "artboard")) {
        if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
        childrenMap.get(n.parentId).push(n.id);
        hasParent.add(n.id);
      }
      for (const cid of n.childrenIds) {
        if (byId.has(cid) && cid !== n.id) {
          if (!childrenMap.has(n.id)) childrenMap.set(n.id, []);
          if (!childrenMap.get(n.id).includes(cid)) childrenMap.get(n.id).push(cid);
          hasParent.add(cid);
        }
      }
    }
    for (const e of edges) {
      if (byId.has(e.from) && byId.has(e.to) && e.from !== e.to && !hasParent.has(e.to)) {
        if (!childrenMap.has(e.from)) childrenMap.set(e.from, []);
        if (!childrenMap.get(e.from).includes(e.to)) childrenMap.get(e.from).push(e.to);
        hasParent.add(e.to);
      }
    }
    const visited = /* @__PURE__ */ new Set();
    const toTree = (id) => {
      if (visited.has(id)) return null;
      visited.add(id);
      const n = byId.get(id);
      if (!n) return null;
      const kids = (childrenMap.get(id) || []).map((cid) => byId.get(cid)).filter(Boolean).sort((a, b) => a.y - b.y || a.x - b.x).map((child) => toTree(child.id)).filter(Boolean);
      if (!n.text && kids.length === 0) return null;
      if (!n.text && kids.length === 1) return kids[0];
      return { id: n.id, text: n.text || (n.type === "artboard" ? "画板分区" : `[${n.type}]`), children: kids };
    };
    const roots = nodes.filter((n) => !hasParent.has(n.id)).sort((a, b) => a.y - b.y || a.x - b.x);
    const trees = roots.map((r) => toTree(r.id)).filter(Boolean);
    const validEdges = edges.filter((e) => byId.get(e.from)?.text && byId.get(e.to)?.text);
    return { trees, nodes: nodes.filter((n) => n.text), edges: validEdges, images };
  }
  function capturePageSvg() {
    const svgs = [...document.querySelectorAll("svg")];
    let best = null;
    let bestArea = 0;
    for (const svg of svgs) {
      const r = svg.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea && r.width >= 200 && r.height >= 150) {
        bestArea = area;
        best = svg;
      }
    }
    if (!best) return "";
    try {
      const clone = best.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return new XMLSerializer().serializeToString(clone);
    } catch (_) {
      return "";
    }
  }
  async function extractBoard({ docType = "board", onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    const pages = [];
    onProgress?.("正在提取画布 / 导图节点...");
    if (win.__board) {
      try {
        const b = win.__board;
        const model = b.getBehaviorAPI?.()?.exportModelAsObject?.();
        if (model && Array.isArray(model.pages) && model.pages.length > 0) {
          const allNodes = Array.isArray(model.nodes) ? model.nodes : Object.values(model.nodes || {});
          for (const p of model.pages) {
            const pid = p.id || p.pageId || "page1";
            const pageNodes = model.pages.length === 1 ? allNodes : allNodes.filter((n) => !n.pageId || n.pageId === pid || n.parentPageId === pid);
            const built = buildBoardTrees(pageNodes);
            pages.push({
              id: pid,
              name: p.name || p.title || pid,
              ...built,
              svg: pages.length === 0 ? capturePageSvg() : ""
            });
          }
          log(`从 __board.exportModelAsObject 提取到 ${pages.length} 页, ${allNodes.length} 个节点`);
        } else {
          const rawPages = b.getPages?.() || {};
          const pageList = Array.isArray(rawPages) ? rawPages : Object.entries(rawPages).map(([id, info]) => ({ id, name: info?.name || info?.title || id }));
          const activeId = b.getActivePageId?.() || pageList[0]?.id || "page1";
          const rawNodes = b.getNodes?.() || [];
          const built = buildBoardTrees(Array.isArray(rawNodes) ? rawNodes : Object.values(rawNodes || {}));
          const activePageInfo = pageList.find((p) => p.id === activeId);
          pages.push({
            id: activeId,
            name: activePageInfo?.name || params.title || "画布 1",
            ...built,
            svg: capturePageSvg()
          });
          log(`从 __board 提取到 ${built.nodes.length} 个节点, ${built.edges.length} 条连线`);
        }
      } catch (e) {
        warn("__board 内存提取失败，尝试接口兜底", e);
      }
    }
    if (pages.length === 0 || pages.length === 1 && pages[0].nodes.length === 0) {
      try {
        if (params.globalPadId) {
          const qsPages = new URLSearchParams({ file_id: params.globalPadId });
          if (params.xsrf) qsPages.set("xsrf", params.xsrf);
          const rp = await fetch(`/api/board/read/pages?${qsPages.toString()}`, { credentials: "include" });
          if (rp.ok) {
            const pj = await rp.json();
            const pList = pj?.data?.pages || pj?.pages || [];
            if (Array.isArray(pList) && pList.length > 0) {
              pages.length = 0;
              for (const p of pList) {
                const pid = p.page_id || p.id;
                const qsData = new URLSearchParams({ file_id: params.globalPadId, page_id: pid, version: "0" });
                if (params.xsrf) qsData.set("xsrf", params.xsrf);
                const rd = await fetch(`/api/board/read/data?${qsData.toString()}`, { credentials: "include" });
                if (!rd.ok) continue;
                const dj = await rd.json();
                const rawNodes = dj?.data?.nodes || dj?.nodes || Object.values(dj?.data?.elements || {});
                const built = buildBoardTrees(Array.isArray(rawNodes) ? rawNodes : Object.values(rawNodes || {}));
                pages.push({
                  id: pid,
                  name: p.name || p.title || pid,
                  ...built,
                  svg: pages.length === 0 ? capturePageSvg() : ""
                });
              }
            }
          }
        }
      } catch (e) {
        warn("board API 拉取失败", e);
      }
    }
    if (pages.length === 0 || pages.every((p) => p.nodes.length === 0)) {
      const svg = capturePageSvg();
      const textEls = [...document.querySelectorAll('svg text, [class*="mind-node"], [class*="node-text"], [class*="flow-node"]')];
      const domNodes = [];
      const seen = /* @__PURE__ */ new Set();
      textEls.forEach((el, idx) => {
        const t = (el.textContent || "").trim();
        if (t && !seen.has(t) && !el.closest("#tde-root-host")) {
          seen.add(t);
          domNodes.push({ id: `dom_${idx}`, type: "text", text: t, x: 0, y: idx * 20, w: 0, h: 0 });
        }
      });
      const built = buildBoardTrees(domNodes);
      pages.length = 0;
      pages.push({ id: "page1", name: params.title, ...built, svg });
    }
    return {
      kind: "mindboard",
      title: params.title,
      creator: params.creator,
      sourceType: docType,
      pages
    };
  }

  // src/adapters/form.js
  var QUESTION_TYPE_MAP = {
    simple: "单行文本",
    text: "单行文本",
    textarea: "多行文本",
    radio: "单选题",
    checkbox: "多选题",
    select: "下拉选择",
    dropdown: "下拉选择",
    date: "日期",
    datetime: "日期时间",
    time: "时间",
    number: "数字",
    phone: "手机号",
    email: "邮箱",
    image: "图片上传",
    file: "文件上传",
    location: "地理位置",
    matrix: "矩阵题",
    score: "评分",
    rating: "评分",
    scale: "量表"
  };
  function parseQQFormPayload(formInfo) {
    const textCandidates = [
      formInfo?.data?.initialAttributedText?.text,
      formInfo?.initialAttributedText?.text,
      formInfo?.data?.formData
    ];
    for (const raw of textCandidates) {
      if (typeof raw === "string" && raw.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.questions)) return parsed;
        } catch (_) {
        }
      }
    }
    return null;
  }
  function findQuestionsArray(obj, depth = 0) {
    if (!obj || typeof obj !== "object" || depth > 5) return null;
    if (Array.isArray(obj)) {
      if (obj.length > 0 && obj.some((x) => x && typeof x === "object" && (x.title !== void 0 || x.questionTitle || x.label || x.question_title))) {
        return obj;
      }
      return null;
    }
    for (const key of ["questions", "questionList", "items", "fields", "components", "formItems", "schema"]) {
      if (Array.isArray(obj[key]) && obj[key].length > 0) return obj[key];
    }
    for (const val of Object.values(obj)) {
      if (typeof val === "string" && val.includes('"questions"') && val.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed?.questions) && parsed.questions.length > 0) return parsed.questions;
        } catch (_) {
        }
      } else if (val && typeof val === "object") {
        const found = findQuestionsArray(val, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }
  var WECOM_REPLY_TYPE_MAP = {
    1: "文本题",
    2: "单选题",
    3: "多选题",
    4: "地理位置",
    5: "图片上传",
    6: "文件上传",
    9: "日期",
    10: "时间",
    11: "下拉选择",
    14: "数字",
    15: "手机号",
    16: "邮箱"
  };
  function extractWeComFormFromDva(win) {
    const st = win.dvaApp?._store?.getState?.();
    if (!st || typeof st !== "object") return null;
    const candidates = [st.create?.form, st.fill?.form, st.create?.form?.sourceForm];
    for (const form of candidates) {
      const items = form?.question?.items;
      if (Array.isArray(items) && items.length > 0) {
        return {
          title: form.title || "",
          desc: form.note || "",
          raw: form,
          questions: items.map((it) => ({
            title: it.title || "",
            type: WECOM_REPLY_TYPE_MAP[it.reply_type] || `题型${it.reply_type || ""}`,
            required: Boolean(it.must_reply),
            note: it.note || "",
            options: (it.option_item || []).map((o) => o?.value || o?.text || "").filter(Boolean)
          }))
        };
      }
    }
    return null;
  }
  async function extractForm({ onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    onProgress?.("正在解析收集表结构...");
    const wecomForm = extractWeComFormFromDva(win);
    if (wecomForm) {
      log(`从企业微信 dvaApp 提取到 ${wecomForm.questions.length} 道收集表题目`);
      const blocks2 = [];
      if (wecomForm.desc) blocks2.push({ type: "blockquote", spans: [{ text: wecomForm.desc }] });
      wecomForm.questions.forEach((q, idx) => {
        const req = q.required ? "（必填）" : "";
        blocks2.push({
          type: "heading",
          level: 3,
          spans: [{ text: `${idx + 1}. ${q.title} [${q.type}]${req}` }]
        });
        if (q.note) blocks2.push({ type: "paragraph", spans: [{ text: q.note }] });
        for (const opt of q.options) {
          blocks2.push({ type: "list_item", ordered: false, indent: 0, spans: [{ text: opt }] });
        }
      });
      return {
        kind: "document",
        title: wecomForm.title || params.title,
        creator: params.creator,
        sourceType: "form",
        blocks: blocks2,
        images: [],
        rawData: wecomForm.raw
      };
    }
    const formInfo = win.preData?.formInfo || win.preData?.editFormInfo || win.tempData?.formInfo || null;
    const parsedQQForm = parseQQFormPayload(formInfo);
    const blocks = [];
    const rawQuestions = parsedQQForm?.questions || findQuestionsArray(formInfo) || [];
    const formTitle = parsedQQForm?.title || parsedQQForm?.formName || formInfo?.data?.title || formInfo?.title || document.querySelector('[class*="form-title"], h1, input[placeholder*="标题"]')?.textContent?.trim() || params.title;
    const formDesc = parsedQQForm?.subtitle || formInfo?.data?.description || formInfo?.description || document.querySelector('[class*="form-desc"], [class*="form-subtitle"]')?.textContent?.trim() || "";
    if (formDesc) {
      blocks.push({ type: "blockquote", spans: [{ text: formDesc }] });
    }
    if (rawQuestions.length > 0) {
      log(`从 formInfo 提取到 ${rawQuestions.length} 道收集表题目`);
      rawQuestions.forEach((q, idx) => {
        const qTitle = (q.title || q.questionTitle || q.question_title || q.label || "").trim() || `未命名题目 ${idx + 1}`;
        const qTypeRaw = String(q.type || q.questionType || "").toLowerCase();
        const qType = QUESTION_TYPE_MAP[qTypeRaw] || qTypeRaw || "题目";
        const required = Boolean(q.required || q.isRequired || q.toggle?.required) ? "（必填）" : "";
        blocks.push({
          type: "heading",
          level: 3,
          spans: [{ text: `${idx + 1}. ${qTitle} [${qType}]${required}` }]
        });
        const sub = q.subtitle || q.description || q.remark || q.tip || "";
        if (sub) {
          blocks.push({ type: "paragraph", spans: [{ text: String(sub) }] });
        }
        const opts = q.qdata?.options || q.options || q.choices || q.optionList || [];
        if (Array.isArray(opts)) {
          opts.forEach((opt, optIdx) => {
            const text = typeof opt === "string" ? opt : (opt?.label || opt?.text || opt?.title || opt?.value || "").trim() || `选项 ${optIdx + 1}`;
            if (text) {
              blocks.push({ type: "list_item", ordered: false, indent: 0, spans: [{ text: String(text) }] });
            }
          });
        }
      });
    } else {
      const qEls = document.querySelectorAll('[class*="question-item"], [class*="form-item"], [class*="field-item"]');
      qEls.forEach((el, idx) => {
        const txt = (el.innerText || "").trim();
        if (!txt) return;
        const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length === 0) return;
        blocks.push({ type: "heading", level: 3, spans: [{ text: `${idx + 1}. ${lines[0]}` }] });
        for (const line of lines.slice(1)) {
          blocks.push({ type: "list_item", ordered: false, indent: 0, spans: [{ text: line }] });
        }
      });
    }
    return {
      kind: "document",
      title: formTitle || params.title,
      creator: params.creator,
      sourceType: "form",
      blocks,
      images: [],
      rawData: formInfo || { title: formTitle, blocks }
    };
  }

  // src/adapters/pdf.js
  async function extractPdf({ format = "pdf", onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    const viewerApp = win.PDFViewerApplication;
    const pdfDoc = viewerApp?.pdfDocument;
    if (!pdfDoc) {
      throw new Error("PDF 文档尚未加载完成，请等待页面渲染出 PDF 内容后再试");
    }
    let pdfBytes = null;
    const pages = [];
    if (format === "pdf") {
      onProgress?.("正在提取原始 PDF 文件数据...");
      try {
        if (typeof pdfDoc.getData === "function") {
          const raw = await pdfDoc.getData();
          pdfBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
          log(`成功提取原始 PDF (${(pdfBytes.length / 1024).toFixed(1)} KB)`);
        } else if (typeof pdfDoc.saveDocument === "function") {
          const raw = await pdfDoc.saveDocument();
          pdfBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        }
      } catch (e) {
        warn("pdfDocument.getData 失败", e);
        throw new Error(`无法读取 PDF 二进制流: ${e.message}`);
      }
    } else {
      const total = pdfDoc.numPages || 0;
      log(`开始提取 PDF 文本，共 ${total} 页`);
      for (let i = 1; i <= total; i++) {
        onProgress?.(`正在提取 PDF 文本 (${i}/${total})...`);
        try {
          const page = await pdfDoc.getPage(i);
          const tc = await page.getTextContent();
          let lastY = null;
          let pageText = "";
          for (const item of tc.items || []) {
            const str = item.str || "";
            const y = item.transform ? Math.round(item.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
              pageText += "\n";
            }
            pageText += str;
            if (item.hasEOL) pageText += "\n";
            lastY = y;
          }
          pages.push({ pageNumber: i, text: pageText.trim() });
        } catch (e) {
          warn(`第 ${i} 页文本提取失败`, e);
          pages.push({ pageNumber: i, text: "" });
        }
      }
    }
    return {
      kind: "pdf",
      title: params.title,
      creator: params.creator,
      sourceType: "pdf",
      pdfBytes,
      pages
    };
  }

  // src/adapters/markdown.js
  async function extractMarkdown({ onProgress } = {}) {
    const win = getPageWindow();
    const params = extractDocParams();
    onProgress?.("正在提取 Markdown 源码...");
    let mdText = "";
    try {
      const cm5El = document.querySelector(".CodeMirror");
      if (cm5El && cm5El.CodeMirror && typeof cm5El.CodeMirror.getValue === "function") {
        const val = cm5El.CodeMirror.getValue();
        if (typeof val === "string" && val.length > 0) {
          mdText = val;
          log(`从 CodeMirror 5 实例直接读取到 ${mdText.length} 字符`);
        }
      }
      if (!mdText) {
        const cm6El = document.querySelector(".cm-content");
        const docStr = cm6El?.cmView?.view?.state?.doc?.toString?.();
        if (typeof docStr === "string" && docStr.length > 0) {
          mdText = docStr;
          log(`从 CodeMirror 6 实例直接读取到 ${mdText.length} 字符`);
        }
      }
    } catch (e) {
      warn("CodeMirror 实例读取失败", e);
    }
    if (!mdText && typeof win.MarkdownDB?.clientMarkdownText === "string" && win.MarkdownDB.clientMarkdownText.length > 0) {
      mdText = win.MarkdownDB.clientMarkdownText;
      log(`从 MarkdownDB 直接读取到 ${mdText.length} 字符`);
    }
    if (!mdText) {
      try {
        const qs = new URLSearchParams();
        if (params.xsrf) qs.set("xsrf", params.xsrf);
        if (params.globalPadId) qs.set("file_id", params.globalPadId);
        else if (params.localPadId) qs.set("pad_id", params.localPadId);
        const r = await fetch(`/api/markdown/read/data?${qs.toString()}`, { credentials: "include" });
        if (r.ok) {
          const j = await r.json();
          mdText = j?.data?.content || j?.data?.markdown || j?.content || "";
        }
      } catch (e) {
        warn("/api/markdown/read/data 拉取失败", e);
      }
    }
    if (!mdText) {
      const textareas = [...document.querySelectorAll("textarea")].filter((t) => (t.value || "").trim().length > 0);
      if (textareas.length > 0) {
        mdText = textareas[0].value;
      } else {
        const editorEl = document.querySelector('.cm-content, .CodeMirror-code, [class*="markdown-preview"], main');
        if (editorEl) mdText = editorEl.innerText || "";
      }
    }
    const images = [];
    const imgRegex = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
    let m;
    while ((m = imgRegex.exec(mdText)) !== null) {
      images.push({ alt: m[1] || "image", url: m[2] });
    }
    return {
      kind: "document",
      title: params.title,
      creator: params.creator,
      sourceType: "markdown",
      rawMarkdown: mdText,
      blocks: mdText.split(/\r?\n\r?\n/).map((p) => p.trim()).filter(Boolean).map((p) => ({ type: "paragraph", spans: [{ text: p }] })),
      images
    };
  }

  // src/adapters/resume.js
  async function extractResume({ onProgress } = {}) {
    const params = extractDocParams();
    onProgress?.("正在提取简历内容...");
    let rawData = null;
    if (params.localPadId) {
      try {
        const qs = new URLSearchParams({ withTheme: "1" });
        if (params.xsrf) qs.set("xsrf", params.xsrf);
        const r = await fetch(`/api/resume/files/${encodeURIComponent(params.localPadId)}?${qs.toString()}`, {
          credentials: "include"
        });
        if (r.ok) {
          const j = await r.json();
          if (j && j.code === 0 && j.data) {
            rawData = j.data;
            log("成功拉取简历 JSON 数据");
          }
        }
      } catch (e) {
        warn("拉取简历接口失败，降级 DOM 提取", e);
      }
    }
    const domDoc = extractDocumentFromDom(
      ['[class*="resume-page"]', '[class*="resume-container"]', '[class*="resume-preview"]', "main"],
      params,
      "resume"
    );
    domDoc.rawData = rawData || { title: domDoc.title, blocks: domDoc.blocks };
    return domDoc;
  }

  // src/adapters/index.js
  var FORMAT_OPTIONS_BY_TYPE = {
    [DOC_TYPES.DOC]: [
      { id: "docx", label: "Word 文档 (.docx)", desc: "原生 Word 格式，完整保留标题、列表、表格与内嵌图片", badge: "原生" },
      { id: "md", label: "Markdown (.md)", desc: "保留标题、表格、代码块与图片链接", badge: "常用" },
      { id: "zip", label: "离线图文包 (.zip)", desc: "Markdown + 本地图片文件夹，离线可用" },
      { id: "html", label: "网页文件 (.html)", desc: "内置清爽排版样式，可直接打印为 PDF" },
      { id: "txt", label: "纯文本 (.txt)", desc: "去除格式符号的纯净正文" }
    ],
    [DOC_TYPES.SMARTCANVAS]: [
      { id: "md", label: "Markdown (.md)", desc: "保留块结构、列表与图片链接", badge: "推荐" },
      { id: "docx", label: "Word 文档 (.docx)", desc: "转换为原生 Word 文档，保留标题与表格" },
      { id: "zip", label: "离线图文包 (.zip)", desc: "Markdown + 本地图片打包" },
      { id: "html", label: "网页文件 (.html)", desc: "内置排版样式，方便归档与打印" },
      { id: "txt", label: "纯文本 (.txt)", desc: "纯净文字内容" }
    ],
    [DOC_TYPES.SHEET]: [
      { id: "xlsx", label: "Excel 工作簿 (.xlsx)", desc: "原生多工作表 + 合并单元格 + 列宽", badge: "推荐" },
      { id: "csv", label: "CSV 表格 (.csv / .zip)", desc: "单表直出 UTF-8 CSV，多表自动打包 ZIP" },
      { id: "md", label: "Markdown 表格 (.md)", desc: "将所有工作表转为 Markdown 表格" },
      { id: "json", label: "JSON 数据 (.json)", desc: "结构化工作表二维数组与元数据" }
    ],
    [DOC_TYPES.SMARTSHEET]: [
      { id: "xlsx", label: "Excel 工作簿 (.xlsx)", desc: "还原所有多维表子表与字段值", badge: "推荐" },
      { id: "csv", label: "CSV 表格 (.csv / .zip)", desc: "通用 CSV 格式，支持 Excel 直接打开" },
      { id: "md", label: "Markdown 表格 (.md)", desc: "将多维表转为 Markdown 表格" },
      { id: "json", label: "JSON 记录 (.json)", desc: "结构化字段名-值对象数组，便于程序处理" }
    ],
    [DOC_TYPES.SLIDE]: [
      { id: "pptx", label: "PowerPoint (.pptx)", desc: "原生 PPTX 演示文稿，按页还原标题与正文要点", badge: "原生" },
      { id: "md", label: "Markdown 大纲 (.md)", desc: "按页整理每页标题、要点、表格与配图", badge: "常用" },
      { id: "html", label: "HTML 演示讲义 (.html)", desc: "分页卡片排版，支持浏览器打印 PDF" },
      { id: "txt", label: "纯文本 (.txt)", desc: "逐页纯文字提纲" },
      { id: "json", label: "JSON 结构 (.json)", desc: "完整分页文本与图片清单" }
    ],
    [DOC_TYPES.BOARD]: [
      { id: "md", label: "Markdown 大纲 (.md)", desc: "提取画布节点与层级结构", badge: "推荐" },
      { id: "opml", label: "OPML 导图 (.opml)", desc: "可导入 XMind / MindNode / 幕布等" },
      { id: "svg", label: "SVG 矢量图 (.svg)", desc: "导出当前画布矢量图形（如有）" },
      { id: "json", label: "JSON 节点 (.json)", desc: "完整节点、坐标与连线数据" }
    ],
    [DOC_TYPES.MIND]: [
      { id: "md", label: "Markdown 大纲 (.md)", desc: "标准层级缩进大纲", badge: "推荐" },
      { id: "opml", label: "OPML 导图 (.opml)", desc: "通用思维导图交换格式" },
      { id: "svg", label: "SVG 矢量图 (.svg)", desc: "导出当前导图矢量图形（如有）" },
      { id: "json", label: "JSON 树 (.json)", desc: "完整节点层级数据" }
    ],
    [DOC_TYPES.FLOWCHART]: [
      { id: "md", label: "Markdown + Mermaid (.md)", desc: "自动生成 Mermaid 流程图代码与节点清单", badge: "推荐" },
      { id: "svg", label: "SVG 矢量图 (.svg)", desc: "导出当前流程图矢量图形（如有）" },
      { id: "json", label: "JSON 图数据 (.json)", desc: "完整节点与有向连线关系" }
    ],
    [DOC_TYPES.FORM]: [
      { id: "md", label: "Markdown 问卷 (.md)", desc: "整理标题、说明与每道题及选项", badge: "推荐" },
      { id: "docx", label: "Word 问卷 (.docx)", desc: "导出原生 Word 问卷，方便打印分发" },
      { id: "html", label: "网页问卷 (.html)", desc: "清爽排版，便于打印存档" },
      { id: "json", label: "JSON 配置 (.json)", desc: "收集表原始结构数据" }
    ],
    [DOC_TYPES.PDF]: [
      { id: "pdf", label: "原始 PDF (.pdf)", desc: "无损提取原始 PDF 文件，绕过禁止下载", badge: "推荐" },
      { id: "md", label: "Markdown 文本 (.md)", desc: "逐页提取 PDF 内嵌文字" },
      { id: "txt", label: "纯文本 (.txt)", desc: "逐页纯文字内容" }
    ],
    [DOC_TYPES.MARKDOWN]: [
      { id: "md", label: "原始 Markdown (.md)", desc: "无损直出原始 Markdown 源码", badge: "推荐" },
      { id: "docx", label: "Word 文档 (.docx)", desc: "转换为原生 Word 文档" },
      { id: "zip", label: "离线图文包 (.zip)", desc: "Markdown + 本地图片打包" },
      { id: "html", label: "网页文件 (.html)", desc: "渲染为可阅读 HTML 文档" }
    ],
    [DOC_TYPES.RESUME]: [
      { id: "docx", label: "Word 简历 (.docx)", desc: "原生 Word 文档，方便二次编辑与打印", badge: "原生" },
      { id: "md", label: "Markdown (.md)", desc: "结构化简历文本" },
      { id: "html", label: "网页简历 (.html)", desc: "内置排版样式，可直接打印 PDF" },
      { id: "json", label: "JSON 数据 (.json)", desc: "原始简历数据" }
    ],
    [DOC_TYPES.UNKNOWN]: [
      { id: "md", label: "Markdown (.md)", desc: "通用页面文本提取" },
      { id: "txt", label: "纯文本 (.txt)", desc: "通用纯文本提取" }
    ]
  };
  function getFormatOptions(docType) {
    return FORMAT_OPTIONS_BY_TYPE[docType] || FORMAT_OPTIONS_BY_TYPE[DOC_TYPES.UNKNOWN];
  }
  async function extractByDocType(docType, context = {}) {
    switch (docType) {
      case DOC_TYPES.DOC:
        return extractDoc(context);
      case DOC_TYPES.SMARTCANVAS:
        return extractSmartCanvas(context);
      case DOC_TYPES.SHEET:
        return extractSheet(context);
      case DOC_TYPES.SMARTSHEET:
        return extractSmartSheet(context);
      case DOC_TYPES.SLIDE:
        return extractSlide(context);
      case DOC_TYPES.BOARD:
      case DOC_TYPES.MIND:
      case DOC_TYPES.FLOWCHART:
        return extractBoard({ ...context, docType });
      case DOC_TYPES.FORM:
        return extractForm(context);
      case DOC_TYPES.PDF:
        return extractPdf(context);
      case DOC_TYPES.MARKDOWN:
        return extractMarkdown(context);
      case DOC_TYPES.RESUME:
        return extractResume(context);
      default:
        return extractDoc(context);
    }
  }

  // src/core/download.js
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
    log(`下载完成: ${filename} (${(blob.size / 1024).toFixed(1)} KB)`);
  }
  function downloadText(content, filename, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    downloadBlob(blob, filename);
  }
  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await Promise.race([
          navigator.clipboard.writeText(text),
          new Promise((_, reject) => setTimeout(() => reject(new Error("clipboard timeout")), 1500))
        ]);
        return true;
      } catch (_) {
      }
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    try {
      return document.execCommand("copy");
    } finally {
      document.body.removeChild(textarea);
    }
  }
  function guessImageExt(url, contentType = "") {
    const ct = String(contentType).toLowerCase();
    if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
    if (ct.includes("webp")) return "webp";
    if (ct.includes("gif")) return "gif";
    if (ct.includes("svg")) return "svg";
    if (ct.includes("bmp")) return "bmp";
    if (ct.includes("png")) return "png";
    const mType = String(url).match(/type=image\/([a-z0-9]+)/i);
    if (mType) return mType[1].toLowerCase() === "jpeg" ? "jpg" : mType[1].toLowerCase();
    const mExt = String(url).match(/\.(png|jpe?g|gif|webp|svg|bmp)(?:\?|#|$)/i);
    if (mExt) return mExt[1].toLowerCase() === "jpeg" ? "jpg" : mExt[1].toLowerCase();
    return "png";
  }
  async function fetchBinaryAsset(url) {
    if (!url) return null;
    if (url.startsWith("data:")) {
      const match = url.match(/^data:([^;,]+)?(;base64)?,(.*)$/);
      if (!match) return null;
      const contentType = match[1] || "application/octet-stream";
      if (match[2]) {
        const bin = atob(match[3]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { bytes, contentType };
      }
      return { bytes: new TextEncoder().encode(decodeURIComponent(match[3])), contentType };
    }
    try {
      if (typeof GM_xmlhttpRequest === "function") {
        const gmRes = await new Promise((resolve, reject) => {
          GM_xmlhttpRequest({
            method: "GET",
            url,
            responseType: "arraybuffer",
            headers: {
              Referer: `${window.location.origin}/`
            },
            timeout: 15e3,
            onload: (res) => {
              if (res.status >= 200 && res.status < 300 && res.response) {
                const ctMatch = (res.responseHeaders || "").match(/content-type:\s*([^\r\n;]+)/i);
                resolve({
                  bytes: new Uint8Array(res.response),
                  contentType: ctMatch ? ctMatch[1].trim() : ""
                });
              } else {
                reject(new Error(`HTTP ${res.status}`));
              }
            },
            onerror: () => reject(new Error("GM_xmlhttpRequest network error")),
            ontimeout: () => reject(new Error("GM_xmlhttpRequest timeout"))
          });
        });
        if (gmRes && gmRes.bytes.length > 0) return gmRes;
      }
    } catch (e) {
      warn(`GM_xmlhttpRequest 获取资源失败，尝试 fetch 降级: ${url}`, e.message);
    }
    try {
      const resp = await fetch(url, { credentials: "include" });
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      return {
        bytes: new Uint8Array(buf),
        contentType: resp.headers.get("content-type") || ""
      };
    } catch (e) {
      warn(`fetch 获取资源失败: ${url}`, e.message);
      return null;
    }
  }

  // src/core/docx.js
  function cleanHexColor(color) {
    if (!color) return "";
    const m = String(color).trim().match(/^#?([0-9a-fA-F]{6})$/);
    if (m) return m[1].toUpperCase();
    const m8 = String(color).trim().match(/^#?[0-9a-fA-F]{2}([0-9a-fA-F]{6})$/);
    return m8 ? m8[1].toUpperCase() : "";
  }
  function buildRunXml(span, rels) {
    const text = String(span?.text ?? "");
    if (!text) return "";
    const rPr = [];
    if (span.bold) rPr.push("<w:b/>");
    if (span.italic) rPr.push("<w:i/>");
    if (span.underline) rPr.push('<w:u w:val="single"/>');
    if (span.strike) rPr.push("<w:strike/>");
    if (span.code) {
      rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>');
      rPr.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
    }
    const colorHex = cleanHexColor(span.color);
    if (colorHex) {
      rPr.push(`<w:color w:val="${colorHex}"/>`);
    } else if (span.link) {
      rPr.push('<w:color w:val="0563C1"/><w:u w:val="single"/>');
    }
    if (span.size && Number(span.size) > 0) {
      const halfPts = Math.round(Number(span.size) * 2);
      rPr.push(`<w:sz w:val="${halfPts}"/><w:szCs w:val="${halfPts}"/>`);
    }
    const rPrXml = rPr.length > 0 ? `<w:rPr>${rPr.join("")}</w:rPr>` : "";
    const lines = text.split(/\r?\n/);
    const inner = lines.map((ln, idx) => `${idx > 0 ? "<w:br/>" : ""}<w:t xml:space="preserve">${escapeXml(ln)}</w:t>`).join("");
    const runXml = `<w:r>${rPrXml}${inner}</w:r>`;
    if (span.link && /^https?:\/\//i.test(span.link)) {
      const rId = `rIdLink${rels.length + 1}`;
      rels.push({
        id: rId,
        type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        target: span.link,
        external: true
      });
      return `<w:hyperlink r:id="${rId}">${runXml}</w:hyperlink>`;
    }
    return runXml;
  }
  function buildParagraphXml(spans, rels, pPrInner = "") {
    const runs = (spans || []).map((s) => buildRunXml(s, rels)).join("");
    const pPr = pPrInner ? `<w:pPr>${pPrInner}</w:pPr>` : "";
    return `<w:p>${pPr}${runs}</w:p>`;
  }
  function buildTableXml(rows, rels) {
    if (!rows || rows.length === 0) return "";
    const maxCols = Math.max(...rows.map((r) => Array.isArray(r) ? r.length : 0));
    if (maxCols === 0) return "";
    const colWidthTwips = Math.max(900, Math.floor(9e3 / maxCols));
    const tblGrid = `<w:tblGrid>${new Array(maxCols).fill(`<w:gridCol w:w="${colWidthTwips}"/>`).join("")}</w:tblGrid>`;
    const tblPr = '<w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>';
    const trParts = rows.map((row, rIdx) => {
      const isHeader = rIdx === 0;
      const cells = [];
      for (let c = 0; c < maxCols; c++) {
        const val = String(row?.[c] ?? "");
        const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : "";
        const tcPr = `<w:tcPr><w:tcW w:w="${colWidthTwips}" w:type="dxa"/>${shd}</w:tcPr>`;
        const pXml = buildParagraphXml([{ text: val, bold: isHeader }], rels, '<w:spacing w:before="40" w:after="40"/>');
        cells.push(`<w:tc>${tcPr}${pXml}</w:tc>`);
      }
      return `<w:tr>${isHeader ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells.join("")}</w:tr>`;
    });
    return `<w:tbl>${tblPr}${tblGrid}${trParts.join("")}</w:tbl><w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>`;
  }
  function buildImageParagraphXml(imgId, widthPx, heightPx, altText) {
    const maxWidthEmu = 56e5;
    const rawW = (widthPx || 600) * 9525;
    const rawH = (heightPx || 360) * 9525;
    const scale = rawW > maxWidthEmu ? maxWidthEmu / rawW : 1;
    const cx = Math.round(rawW * scale);
    const cy = Math.round(rawH * scale);
    const name = escapeXml(altText || "image");
    return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${imgId.num}" name="${name}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${imgId.num}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${imgId.rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  function buildDocx(ir, options = {}) {
    const rels = [
      {
        id: "rIdStyles",
        type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles",
        target: "styles.xml",
        external: false
      }
    ];
    const mediaEntries = [];
    const mediaExts = /* @__PURE__ */ new Set();
    const bodyParts = [];
    bodyParts.push(
      buildParagraphXml(
        [{ text: ir.title || "未命名文档", bold: true, size: 22, color: "1F2329" }],
        rels,
        '<w:spacing w:before="0" w:after="160"/>'
      )
    );
    if (options.includeFrontMeta !== false) {
      const metaText = `导出自腾讯文档 · 作者：${ir.creator || "未知"} · 导出时间：${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}`;
      bodyParts.push(
        buildParagraphXml(
          [{ text: metaText, size: 9, color: "646A73" }],
          rels,
          '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="6" w:color="E5E6EB"/></w:pBdr><w:spacing w:after="240"/>'
        )
      );
    }
    let orderedCounter = 0;
    let imgCounter = 0;
    for (const blk of ir.blocks || []) {
      if (blk.type !== "list_item" || !blk.ordered) orderedCounter = 0;
      switch (blk.type) {
        case "heading": {
          const lvl = Math.min(6, Math.max(1, blk.level || 2));
          const sizes = { 1: 18, 2: 15, 3: 13, 4: 12, 5: 11, 6: 10.5 };
          const spans = (blk.spans || []).map((s) => ({ ...s, bold: true, size: sizes[lvl] }));
          bodyParts.push(
            buildParagraphXml(
              spans,
              rels,
              `<w:pStyle w:val="Heading${lvl}"/><w:spacing w:before="220" w:after="100"/>`
            )
          );
          break;
        }
        case "paragraph": {
          bodyParts.push(buildParagraphXml(blk.spans, rels, '<w:spacing w:before="40" w:after="120" w:line="320" w:lineRule="auto"/>'));
          break;
        }
        case "list_item": {
          const indentTwips = 360 + Math.max(0, blk.indent || 0) * 360;
          let prefix = "• ";
          if (typeof blk.checked === "boolean") prefix = blk.checked ? "☑ " : "☐ ";
          else if (blk.ordered) {
            orderedCounter = blk.index || orderedCounter + 1;
            prefix = `${orderedCounter}. `;
          }
          const spans = [{ text: prefix }, ...blk.spans || []];
          bodyParts.push(
            buildParagraphXml(
              spans,
              rels,
              `<w:ind w:left="${indentTwips}" w:hanging="240"/><w:spacing w:before="30" w:after="70" w:line="300" w:lineRule="auto"/>`
            )
          );
          break;
        }
        case "blockquote":
        case "callout": {
          const spans = blk.spans || [{ text: blk.text || "" }];
          bodyParts.push(
            buildParagraphXml(
              spans,
              rels,
              '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="07C160"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/><w:ind w:left="240" w:right="160"/><w:spacing w:before="100" w:after="120"/>'
            )
          );
          break;
        }
        case "code": {
          bodyParts.push(
            buildParagraphXml(
              [{ text: blk.code || "", code: true, size: 9.5 }],
              rels,
              '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="E2E8F0"/><w:bottom w:val="single" w:sz="4" w:space="6" w:color="E2E8F0"/><w:left w:val="single" w:sz="4" w:space="8" w:color="E2E8F0"/><w:right w:val="single" w:sz="4" w:space="8" w:color="E2E8F0"/></w:pBdr><w:spacing w:before="100" w:after="140" w:line="260" w:lineRule="auto"/>'
            )
          );
          break;
        }
        case "table": {
          bodyParts.push(buildTableXml(blk.rows, rels));
          break;
        }
        case "divider": {
          bodyParts.push(
            '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D0D7DE"/></w:pBdr><w:spacing w:before="120" w:after="120"/></w:pPr></w:p>'
          );
          break;
        }
        case "image": {
          const embedded = options.embeddedImages?.get(blk.url);
          if (embedded && embedded.bytes?.length > 0 && ["png", "jpg", "jpeg", "gif", "bmp"].includes(embedded.ext)) {
            imgCounter++;
            const ext = embedded.ext === "jpg" ? "jpeg" : embedded.ext;
            const fileName = `image${imgCounter}.${ext}`;
            const rId = `rIdImg${imgCounter}`;
            mediaExts.add(ext);
            mediaEntries.push({ name: `word/media/${fileName}`, data: embedded.bytes });
            rels.push({
              id: rId,
              type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
              target: `media/${fileName}`,
              external: false
            });
            bodyParts.push(
              buildImageParagraphXml({ num: imgCounter, rId }, blk.width || embedded.width, blk.height || embedded.height, blk.alt)
            );
          } else if (blk.url) {
            bodyParts.push(
              buildParagraphXml([{ text: `[图片: ${blk.alt || "点击查看"}]`, link: blk.url }], rels, '<w:spacing w:after="100"/>')
            );
          }
          break;
        }
        default:
          break;
      }
    }
    const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + bodyParts.join("") + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>';
    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Microsoft YaHei" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:color w:val="1F2329"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' + [1, 2, 3, 4, 5, 6].map(
      (lvl) => `<w:style w:type="paragraph" w:styleId="Heading${lvl}"><w:name w:val="heading ${lvl}"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="${lvl - 1}"/></w:pPr></w:style>`
    ).join("") + "</w:styles>";
    const docRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels.map(
      (r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${escapeXml(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`
    ).join("") + "</Relationships>";
    const rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const mimeByExt = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };
    const extraDefaults = [...mediaExts].map((ext) => `<Default Extension="${ext}" ContentType="${mimeByExt[ext] || "application/octet-stream"}"/>`).join("");
    const contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + extraDefaults + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    return buildZip([
      { name: "[Content_Types].xml", data: contentTypesXml },
      { name: "_rels/.rels", data: rootRelsXml },
      { name: "word/document.xml", data: documentXml },
      { name: "word/styles.xml", data: stylesXml },
      { name: "word/_rels/document.xml.rels", data: docRelsXml },
      ...mediaEntries
    ]);
  }

  // src/exporters/document.js
  function escapeMdCell(text) {
    return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  }
  function renderSpansToMarkdown(spans) {
    let out = "";
    for (const sp of spans || []) {
      const raw = String(sp?.text ?? "");
      if (!raw) continue;
      if (!raw.trim()) {
        out += raw;
        continue;
      }
      let seg = raw;
      if (sp.code) seg = `\`${seg.replace(/`/g, "\\`")}\``;
      if (sp.bold) seg = `**${seg}**`;
      if (sp.italic) seg = `*${seg}*`;
      if (sp.strike) seg = `~~${seg}~~`;
      if (sp.link) seg = `[${seg}](${sp.link})`;
      out += seg;
    }
    return out.trim();
  }
  function renderSpansToPlainText(spans) {
    return (spans || []).map((s) => s?.text ?? "").join("").trim();
  }
  function renderSpansToHtml(spans) {
    let out = "";
    for (const sp of spans || []) {
      const raw = String(sp?.text ?? "");
      if (!raw) continue;
      let seg = escapeHtml(raw);
      if (sp.code) seg = `<code>${seg}</code>`;
      if (sp.bold) seg = `<strong>${seg}</strong>`;
      if (sp.italic) seg = `<em>${seg}</em>`;
      if (sp.strike) seg = `<del>${seg}</del>`;
      if (sp.link) seg = `<a href="${escapeHtml(sp.link)}" target="_blank" rel="noopener">${seg}</a>`;
      out += seg;
    }
    return out;
  }
  function renderDocumentToMarkdown(ir, config = {}, imageUrlOverride = null) {
    if (typeof ir.rawMarkdown === "string") {
      let md = ir.rawMarkdown;
      if (imageUrlOverride && imageUrlOverride.size > 0) {
        for (const [remote, local] of imageUrlOverride.entries()) {
          md = md.split(remote).join(local);
        }
      }
      return md.endsWith("\n") ? md : `${md}
`;
    }
    const parts = [];
    if (config.includeFrontMeta !== false) {
      const imgCount = ir.images?.length || 0;
      const headerLines = [
        `# ${ir.title || "未命名文档"}`,
        "",
        `> 导出自腾讯文档 | 作者: ${ir.creator || "未知"} | 导出时间: ${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}`
      ];
      if (imgCount > 0) headerLines.push(`> 包含 ${imgCount} 张图片`);
      headerLines.push("", "---", "");
      parts.push(headerLines.join("\n"));
    }
    let orderedCounter = 0;
    for (const blk of ir.blocks || []) {
      if (blk.type !== "list_item" || !blk.ordered) orderedCounter = 0;
      switch (blk.type) {
        case "heading": {
          const lvl = Math.min(6, Math.max(1, blk.level || 2));
          parts.push(`
${"#".repeat(lvl)} ${renderSpansToMarkdown(blk.spans)}
`);
          break;
        }
        case "paragraph": {
          const line = renderSpansToMarkdown(blk.spans);
          if (line) parts.push(`${line}
`);
          break;
        }
        case "list_item": {
          const indent = "  ".repeat(Math.max(0, blk.indent || 0));
          const text = renderSpansToMarkdown(blk.spans);
          if (typeof blk.checked === "boolean") {
            parts.push(`${indent}- [${blk.checked ? "x" : " "}] ${text}`);
          } else if (blk.ordered) {
            orderedCounter = blk.index || orderedCounter + 1;
            parts.push(`${indent}${orderedCounter}. ${text}`);
          } else {
            parts.push(`${indent}- ${text}`);
          }
          break;
        }
        case "blockquote": {
          const text = renderSpansToMarkdown(blk.spans);
          parts.push(`> ${text.replace(/\n/g, "\n> ")}
`);
          break;
        }
        case "callout": {
          const lines = String(blk.text || "").split("\n").map((l) => `> ${l}`).join("\n");
          parts.push(`> [!NOTE]
${lines}
`);
          break;
        }
        case "code": {
          const lang = blk.lang || "";
          const fence = String(blk.code || "").includes("```") ? "````" : "```";
          parts.push(`${fence}${lang}
${blk.code || ""}
${fence}
`);
          break;
        }
        case "table": {
          const rows = blk.rows || [];
          if (rows.length === 0) break;
          const maxCols = Math.max(...rows.map((r) => r.length));
          const padRow = (r) => {
            const out = [...r];
            while (out.length < maxCols) out.push("");
            return out.map(escapeMdCell);
          };
          const header = padRow(rows[0]);
          const sep = header.map(() => "---");
          const lines = [`| ${header.join(" | ")} |`, `| ${sep.join(" | ")} |`];
          for (let i = 1; i < rows.length; i++) {
            lines.push(`| ${padRow(rows[i]).join(" | ")} |`);
          }
          parts.push(`
${lines.join("\n")}
`);
          break;
        }
        case "image": {
          const src = imageUrlOverride?.get(blk.url) || blk.url;
          const alt = String(blk.alt || "image").replace(/[\[\]]/g, "");
          if (config.useImageTag) {
            parts.push(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />
`);
          } else {
            parts.push(`![${alt}](${src})
`);
          }
          break;
        }
        case "divider": {
          parts.push("\n---\n");
          break;
        }
        default:
          break;
      }
    }
    return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }
  function renderDocumentToText(ir) {
    if (typeof ir.rawMarkdown === "string") return ir.rawMarkdown;
    const lines = [ir.title || "未命名文档", ""];
    for (const blk of ir.blocks || []) {
      if (blk.type === "code") {
        lines.push(blk.code || "", "");
      } else if (blk.type === "table") {
        for (const r of blk.rows || []) lines.push(r.join("	"));
        lines.push("");
      } else if (blk.type === "image") {
        lines.push(`[图片: ${blk.alt || blk.url}]`);
      } else if (blk.type === "divider") {
        lines.push("----------------------------------------");
      } else if (blk.type === "callout") {
        lines.push(blk.text || "");
      } else if (blk.spans) {
        const t = renderSpansToPlainText(blk.spans);
        if (t) lines.push(t);
      }
    }
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }
  function renderDocumentToHtml(ir, config = {}) {
    const bodyParts = [];
    for (const blk of ir.blocks || []) {
      switch (blk.type) {
        case "heading": {
          const lvl = Math.min(6, Math.max(1, blk.level || 2));
          bodyParts.push(`<h${lvl}>${renderSpansToHtml(blk.spans)}</h${lvl}>`);
          break;
        }
        case "paragraph":
          bodyParts.push(`<p>${renderSpansToHtml(blk.spans)}</p>`);
          break;
        case "list_item": {
          const prefix = typeof blk.checked === "boolean" ? blk.checked ? "☑ " : "☐ " : "• ";
          const pad = (blk.indent || 0) * 20;
          bodyParts.push(`<p style="margin-left:${pad}px">${prefix}${renderSpansToHtml(blk.spans)}</p>`);
          break;
        }
        case "blockquote":
          bodyParts.push(`<blockquote>${renderSpansToHtml(blk.spans)}</blockquote>`);
          break;
        case "callout":
          bodyParts.push(`<div class="callout">${escapeHtml(blk.text || "").replace(/\n/g, "<br>")}</div>`);
          break;
        case "code":
          bodyParts.push(`<pre><code>${escapeHtml(blk.code || "")}</code></pre>`);
          break;
        case "table": {
          const rows = blk.rows || [];
          if (rows.length === 0) break;
          const ths = rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join("");
          const trs = rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("");
          bodyParts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
          break;
        }
        case "image":
          bodyParts.push(`<figure><img src="${escapeHtml(blk.url)}" alt="${escapeHtml(blk.alt || "image")}" loading="lazy"/></figure>`);
          break;
        case "divider":
          bodyParts.push("<hr/>");
          break;
        default:
          break;
      }
    }
    const metaHtml = config.includeFrontMeta !== false ? `<div class="meta">导出自腾讯文档 · 作者：${escapeHtml(ir.creator || "未知")} · 导出时间：${escapeHtml((/* @__PURE__ */ new Date()).toLocaleString("zh-CN"))}</div>` : "";
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(ir.title || "未命名文档")}</title>
<style>
  :root { color-scheme: light dark; }
  body { max-width: 860px; margin: 32px auto; padding: 0 24px 64px; font: 15px/1.75 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1f2329; background: #fff; }
  @media (prefers-color-scheme: dark) {
    body { color: #e6edf3; background: #0d1117; }
    blockquote, .callout, pre, th { background: #161b22 !important; border-color: #30363d !important; }
    td, th { border-color: #30363d !important; }
  }
  h1, h2, h3, h4 { line-height: 1.35; margin-top: 1.5em; }
  .meta { font-size: 13px; color: #646a73; padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid #e5e6eb; }
  blockquote, .callout { margin: 16px 0; padding: 12px 16px; border-left: 4px solid #07c160; background: #f6f8fa; border-radius: 4px; }
  pre { background: #f6f8fa; padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-size: 13.5px; }
  code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; background: rgba(127,127,127,0.12); padding: 1px 5px; border-radius: 4px; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 14px; }
  th, td { border: 1px solid #d0d7de; padding: 8px 12px; text-align: left; }
  th { background: #f6f8fa; font-weight: 600; }
  img { max-width: 100%; height: auto; border-radius: 6px; display: block; margin: 12px 0; }
  figure { margin: 16px 0; }
  hr { border: none; border-top: 1px solid #d0d7de; margin: 24px 0; }
  @media print { body { margin: 0; max-width: none; } }
</style>
</head>
<body>
<h1>${escapeHtml(ir.title || "未命名文档")}</h1>
${metaHtml}
${bodyParts.join("\n")}
</body>
</html>`;
  }
  async function buildDocumentZipBundle(ir, config = {}, onProgress) {
    const safeName = sanitizeFileName(ir.title);
    const uniqueUrls = [...new Set((ir.images || []).map((i) => i.url).filter(Boolean))];
    const overrideMap = /* @__PURE__ */ new Map();
    const zipEntries = [];
    if (uniqueUrls.length > 0 && config.zipIncludeAssets !== false) {
      let okCount = 0;
      for (let i = 0; i < uniqueUrls.length; i++) {
        const url = uniqueUrls[i];
        onProgress?.(`正在打包图片 (${i + 1}/${uniqueUrls.length})...`);
        const asset = await fetchBinaryAsset(url);
        if (asset && asset.bytes.length > 0) {
          const ext = guessImageExt(url, asset.contentType);
          const relPath = `assets/img_${String(i + 1).padStart(3, "0")}.${ext}`;
          zipEntries.push({ name: relPath, data: asset.bytes });
          overrideMap.set(url, relPath);
          okCount++;
        }
      }
      onProgress?.(`图片打包完成 (${okCount}/${uniqueUrls.length})，正在生成 ZIP...`);
    }
    const mdContent = renderDocumentToMarkdown(ir, config, overrideMap);
    zipEntries.unshift({ name: `${safeName}.md`, data: mdContent });
    return {
      bytes: buildZip(zipEntries),
      filename: `${safeName}.zip`,
      localizedImages: overrideMap.size,
      totalImages: uniqueUrls.length
    };
  }
  async function buildDocumentDocxBundle(ir, config = {}, onProgress) {
    const safeName = sanitizeFileName(ir.title);
    const uniqueUrls = [...new Set((ir.images || []).map((i) => i.url).filter(Boolean))];
    const embeddedImages = /* @__PURE__ */ new Map();
    if (uniqueUrls.length > 0) {
      for (let i = 0; i < uniqueUrls.length; i++) {
        const url = uniqueUrls[i];
        onProgress?.(`正在嵌入 Word 图片 (${i + 1}/${uniqueUrls.length})...`);
        const asset = await fetchBinaryAsset(url);
        if (asset && asset.bytes.length > 0) {
          const ext = guessImageExt(url, asset.contentType);
          const imgMeta = (ir.images || []).find((x) => x.url === url);
          embeddedImages.set(url, {
            bytes: asset.bytes,
            ext,
            width: imgMeta?.width,
            height: imgMeta?.height
          });
        }
      }
    }
    onProgress?.("正在生成 Word (.docx) 文档...");
    const bytes = buildDocx(ir, {
      includeFrontMeta: config.includeFrontMeta !== false,
      embeddedImages
    });
    return {
      bytes,
      filename: `${safeName}.docx`,
      embeddedCount: embeddedImages.size,
      totalImages: uniqueUrls.length
    };
  }

  // src/exporters/spreadsheet.js
  function cellToText(cell) {
    if (cell === null || cell === void 0) return "";
    if (typeof cell !== "object") return String(cell);
    if (cell.text !== void 0 && cell.text !== null) return String(cell.text);
    if (cell.value !== void 0 && cell.value !== null) return String(cell.value);
    return "";
  }
  function escapeCsvField(val) {
    const s = String(val ?? "");
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }
  function trimTextRows(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    let minRow = Infinity;
    let maxRow = -1;
    let minCol = Infinity;
    let maxCol = -1;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        if (cellToText(row[c]).trim() !== "") {
          if (r < minRow) minRow = r;
          if (r > maxRow) maxRow = r;
          if (c < minCol) minCol = c;
          if (c > maxCol) maxCol = c;
        }
      }
    }
    if (maxRow < 0 || maxCol < 0) return [];
    const out = [];
    for (let r = minRow; r <= maxRow; r++) {
      const src = rows[r] || [];
      const line = [];
      for (let c = minCol; c <= maxCol; c++) {
        line.push(src[c] ?? null);
      }
      out.push(line);
    }
    return out;
  }
  function renderSheetToCsv(sheet) {
    const rows = trimTextRows(sheet.rows || []);
    const lines = rows.map(
      (row) => (row || []).map((cell) => escapeCsvField(cellToText(cell))).join(",")
    );
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }
  function exportSpreadsheetToCsv(ir) {
    const safeName = sanitizeFileName(ir.title);
    const sheets = ir.sheets || [];
    if (sheets.length <= 1) {
      const firstSheet = sheets[0] || { rows: [] };
      const trimmedRows = trimTextRows(firstSheet.rows || []);
      const csv = renderSheetToCsv(firstSheet);
      return {
        isZip: false,
        text: csv,
        rowCount: trimmedRows.length,
        filename: `${safeName}.csv`,
        mime: "text/csv;charset=utf-8"
      };
    }
    const usedNames = /* @__PURE__ */ new Set();
    const entries = sheets.map((s, idx) => {
      const base = sanitizeFileName(s.name, `Sheet${idx + 1}`);
      let name = base;
      let n = 1;
      while (usedNames.has(name.toLowerCase())) {
        name = `${base}_${n++}`;
      }
      usedNames.add(name.toLowerCase());
      return {
        name: `${name}.csv`,
        data: renderSheetToCsv(s)
      };
    });
    return {
      isZip: true,
      bytes: buildZip(entries),
      filename: `${safeName}_csv.zip`,
      mime: "application/zip"
    };
  }
  function exportSpreadsheetToXlsx(ir, config = {}) {
    const safeName = sanitizeFileName(ir.title);
    const bytes = buildXlsx(ir.sheets || [], {
      preserveFormulas: Boolean(config.preserveFormulas)
    });
    return {
      bytes,
      filename: `${safeName}.xlsx`,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    };
  }
  function renderSpreadsheetToMarkdown(ir, config = {}) {
    const parts = [];
    if (config.includeFrontMeta !== false) {
      parts.push(
        `# ${ir.title || "未命名表格"}`,
        "",
        `> 导出自腾讯文档 | 作者: ${ir.creator || "未知"} | 工作表数: ${(ir.sheets || []).length} | 导出时间: ${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}`,
        "",
        "---",
        ""
      );
    }
    for (const sheet of ir.sheets || []) {
      parts.push(`## ${sheet.name || "工作表"}`, "");
      const rows = trimTextRows(sheet.rows || []);
      if (rows.length === 0) {
        parts.push("_（此工作表为空）_", "");
        continue;
      }
      const maxCols = Math.max(...rows.map((r) => r ? r.length : 0));
      if (maxCols === 0) {
        parts.push("_（此工作表为空）_", "");
        continue;
      }
      const formatRow = (r) => {
        const cells = [];
        for (let c = 0; c < maxCols; c++) {
          const cell = r?.[c];
          let txt = cellToText(cell).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
          if (cell?.hyperlink && txt && !txt.includes("](")) {
            txt = `[${txt}](${cell.hyperlink})`;
          }
          cells.push(txt);
        }
        return `| ${cells.join(" | ")} |`;
      };
      parts.push(formatRow(rows[0]));
      parts.push(`| ${new Array(maxCols).fill("---").join(" | ")} |`);
      for (let i = 1; i < rows.length; i++) {
        parts.push(formatRow(rows[i]));
      }
      parts.push("");
    }
    return parts.join("\n").trim() + "\n";
  }
  function renderSpreadsheetToJson(ir) {
    const isSmart = ir.sourceType === "smartsheet";
    const payload = {
      title: ir.title,
      creator: ir.creator,
      sourceType: ir.sourceType,
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      sheets: (ir.sheets || []).map((s) => {
        const rows = s.rows || [];
        if (isSmart && rows.length > 0) {
          const headers = rows[0].map((c, idx) => cellToText(c) || `col_${idx + 1}`);
          const records = rows.slice(1).map((r) => {
            const obj = {};
            headers.forEach((h, idx) => {
              const cell = r?.[idx];
              obj[h] = cell && typeof cell === "object" ? cell.value ?? cell.text ?? null : cell ?? null;
            });
            return obj;
          });
          return { id: s.id, name: s.name, columns: headers, records };
        }
        const trimmed = trimTextRows(rows);
        return {
          id: s.id,
          name: s.name,
          merges: s.merges || [],
          rows: trimmed.map((r) => (r || []).map((c) => c && typeof c === "object" ? c.value ?? c.text ?? "" : c ?? ""))
        };
      })
    };
    return JSON.stringify(payload, null, 2) + "\n";
  }

  // src/exporters/slide.js
  function renderSlideToMarkdown(ir, config = {}) {
    const parts = [];
    if (config.includeFrontMeta !== false) {
      parts.push(
        `# ${ir.title || "未命名幻灯片"}`,
        "",
        `> 导出自腾讯文档幻灯片 | 作者: ${ir.creator || "未知"} | 共 ${(ir.slides || []).length} 页 | 导出时间: ${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}`,
        "",
        "---",
        ""
      );
    }
    for (const s of ir.slides || []) {
      const defaultHeading = `第 ${s.index} 页`;
      const headingText = s.title && s.title !== defaultHeading ? `${defaultHeading}：${s.title}` : defaultHeading;
      parts.push(`## ${headingText}`, "");
      for (const line of s.texts || []) {
        parts.push(`- ${line}`);
      }
      if (s.texts?.length) parts.push("");
      for (const tbl of s.tables || []) {
        if (tbl.length === 0) continue;
        const maxCols = Math.max(...tbl.map((r) => r.length));
        const pad = (r) => [...r, ...new Array(Math.max(0, maxCols - r.length)).fill("")].map((c) => String(c).replace(/\|/g, "\\|"));
        parts.push(`| ${pad(tbl[0]).join(" | ")} |`);
        parts.push(`| ${new Array(maxCols).fill("---").join(" | ")} |`);
        for (let i = 1; i < tbl.length; i++) parts.push(`| ${pad(tbl[i]).join(" | ")} |`);
        parts.push("");
      }
      for (const img of s.images || []) {
        parts.push(`![${img.alt || "slide-image"}](${img.url})`, "");
      }
      if (s.notes) {
        parts.push(`> 演讲者备注：${s.notes}`, "");
      }
      parts.push("---", "");
    }
    return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }
  function renderSlideToText(ir) {
    const lines = [ir.title || "未命名幻灯片", ""];
    for (const s of ir.slides || []) {
      lines.push(`=== 第 ${s.index} 页：${s.title || ""} ===`);
      for (const t of s.texts || []) lines.push(t);
      if (s.notes) lines.push(`[备注] ${s.notes}`);
      lines.push("");
    }
    return lines.join("\n").trim() + "\n";
  }
  function renderSlideToHtml(ir) {
    const cards = (ir.slides || []).map((s) => {
      const items = (s.texts || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("");
      const imgs = (s.images || []).map((i) => `<img src="${escapeHtml(i.url)}" alt="${escapeHtml(i.alt || "")}"/>`).join("");
      const notes = s.notes ? `<div class="notes">备注：${escapeHtml(s.notes)}</div>` : "";
      return `<section class="slide">
        <div class="slide-num">Slide ${s.index}</div>
        <h2>${escapeHtml(s.title || `第 ${s.index} 页`)}</h2>
        ${items ? `<ul>${items}</ul>` : ""}
        ${imgs}
        ${notes}
      </section>`;
    }).join("\n");
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(ir.title || "幻灯片讲义")}</title>
<style>
  body { max-width: 960px; margin: 24px auto; padding: 0 20px 60px; font: 15px/1.7 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; background: #f5f7fa; color: #1f2329; }
  h1 { text-align: center; margin-bottom: 24px; }
  .slide { background: #fff; border-radius: 12px; padding: 28px 32px; margin-bottom: 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.06); page-break-after: always; }
  .slide-num { font-size: 12px; font-weight: 600; color: #07c160; text-transform: uppercase; letter-spacing: 0.05em; }
  .slide h2 { margin: 8px 0 14px; font-size: 22px; }
  .slide img { max-width: 100%; border-radius: 8px; margin-top: 12px; }
  .notes { margin-top: 16px; padding: 10px 14px; background: #f6f8fa; border-left: 3px solid #07c160; font-size: 13px; color: #555; }
  @media print { body { background: #fff; } .slide { box-shadow: none; border: 1px solid #ddd; } }
</style>
</head>
<body>
<h1>${escapeHtml(ir.title || "未命名幻灯片")}</h1>
${cards}
</body>
</html>`;
  }

  // src/core/pptx.js
  function buildSlideXml(slide) {
    const titleText = String(slide.title || `第 ${slide.index || 1} 页`);
    const bodyLines = [...slide.texts || []];
    for (const tbl of slide.tables || []) {
      for (const row of tbl) {
        const line = row.filter(Boolean).join(" | ");
        if (line) bodyLines.push(line);
      }
    }
    const bodyParas = (bodyLines.length > 0 ? bodyLines : [""]).map((line) => {
      const pPr = line ? '<a:pPr marL="228600" indent="-228600"><a:buChar char="•"/></a:pPr>' : "<a:pPr><a:buNone/></a:pPr>";
      return `<a:p>${pPr}<a:r><a:rPr lang="zh-CN" sz="2000" dirty="0"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>${escapeXml(line)}</a:t></a:r></a:p>`;
    }).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="457200"/><a:ext cx="10820400" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"/>
          <a:lstStyle/>
          <a:p><a:r><a:rPr lang="zh-CN" sz="3200" b="1" dirty="0"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>${escapeXml(titleText)}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1752600"/><a:ext cx="10820400" cy="4572000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"/>
          <a:lstStyle/>
          ${bodyParas}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;
  }
  function buildPptx(ir) {
    const slides = ir.slides && ir.slides.length > 0 ? ir.slides : [{ index: 1, title: ir.title || "幻灯片", texts: [] }];
    const zipEntries = [];
    const slideOverrides = [];
    const sldIdLst = [];
    const presRels = [
      '<Relationship Id="rIdMaster" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
      '<Relationship Id="rIdTheme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>'
    ];
    slides.forEach((s, i) => {
      const num = i + 1;
      zipEntries.push({ name: `ppt/slides/slide${num}.xml`, data: buildSlideXml(s) });
      zipEntries.push({
        name: `ppt/slides/_rels/slide${num}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
      });
      slideOverrides.push(
        `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
      );
      sldIdLst.push(`<p:sldId id="${256 + i}" r:id="rIdSlide${num}"/>`);
      presRels.push(
        `<Relationship Id="rIdSlide${num}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`
      );
    });
    const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`;
    const slideLayoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;
    const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout1"/></p:sldLayoutIdLst>
</p:sldMaster>`;
    const slideMasterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdTheme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;
    const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">
  <a:themeElements>
    <a:clrScheme name="Office">
      <a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
      <a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1F2937"/></a:dk2>
      <a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="07C160"/></a:accent1>
      <a:accent2><a:srgbClr val="2563EB"/></a:accent2>
      <a:accent3><a:srgbClr val="F59E0B"/></a:accent3>
      <a:accent4><a:srgbClr val="EF4444"/></a:accent4>
      <a:accent5><a:srgbClr val="8B5CF6"/></a:accent5>
      <a:accent6><a:srgbClr val="06B6D4"/></a:accent6>
      <a:hlink><a:srgbClr val="0563C1"/></a:hlink>
      <a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Office">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Office">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;
    const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst.join("")}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;
    const presentationRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join("")}</Relationships>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides.join("")}
</Types>`;
    zipEntries.push(
      { name: "[Content_Types].xml", data: contentTypes },
      { name: "_rels/.rels", data: rootRels },
      { name: "ppt/presentation.xml", data: presentationXml },
      { name: "ppt/_rels/presentation.xml.rels", data: presentationRels },
      { name: "ppt/slideMasters/slideMaster1.xml", data: slideMasterXml },
      { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: slideMasterRels },
      { name: "ppt/slideLayouts/slideLayout1.xml", data: slideLayoutXml },
      { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: slideLayoutRels },
      { name: "ppt/theme/theme1.xml", data: themeXml }
    );
    return buildZip(zipEntries);
  }

  // src/exporters/mindboard.js
  function renderTreeToMd(node, depth = 0, lines = []) {
    const indent = "  ".repeat(depth);
    lines.push(`${indent}- ${String(node.text || "").replace(/\r?\n/g, " ")}`);
    for (const child of node.children || []) {
      renderTreeToMd(child, depth + 1, lines);
    }
    return lines;
  }
  function renderTreeToOpml(node, depth = 2) {
    const indent = "  ".repeat(depth);
    const textAttr = escapeXml(node.text || "");
    if (!node.children || node.children.length === 0) {
      return `${indent}<outline text="${textAttr}"/>`;
    }
    const inner = node.children.map((c) => renderTreeToOpml(c, depth + 1)).join("\n");
    return `${indent}<outline text="${textAttr}">
${inner}
${indent}</outline>`;
  }
  function renderMindBoardToMarkdown(ir, config = {}) {
    const parts = [];
    if (config.includeFrontMeta !== false) {
      parts.push(
        `# ${ir.title || "未命名导图"}`,
        "",
        `> 导出自腾讯文档 | 作者: ${ir.creator || "未知"} | 导出时间: ${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN")}`,
        "",
        "---",
        ""
      );
    }
    for (const page of ir.pages || []) {
      if ((ir.pages || []).length > 1) {
        parts.push(`## ${page.name || "画布"}`, "");
      }
      if (page.edges && page.edges.length > 0) {
        const nodeLabelMap = new Map((page.nodes || []).map((n) => [n.id, n.text || n.id]));
        const sanitizeId = (id) => "N_" + String(id).replace(/[^a-zA-Z0-9_]/g, "_");
        const mermaidLines = ["```mermaid", "flowchart TD"];
        for (const e of page.edges) {
          if (!e.from || !e.to) continue;
          const fromLabel = String(nodeLabelMap.get(e.from) || e.from).replace(/"/g, "'");
          const toLabel = String(nodeLabelMap.get(e.to) || e.to).replace(/"/g, "'");
          const arrow = e.label ? `-->|"${String(e.label).replace(/"/g, "'")}"|` : "-->";
          mermaidLines.push(`  ${sanitizeId(e.from)}["${fromLabel}"] ${arrow} ${sanitizeId(e.to)}["${toLabel}"]`);
        }
        mermaidLines.push("```", "");
        parts.push(...mermaidLines);
      }
      if (page.trees && page.trees.length > 0) {
        for (const root of page.trees) {
          parts.push(...renderTreeToMd(root, 0, []));
        }
        parts.push("");
      } else if (page.nodes && page.nodes.length > 0) {
        for (const n of page.nodes) {
          if (n.text) parts.push(`- ${n.text}`);
        }
        parts.push("");
      } else {
        parts.push("_（当前画布暂无可提取的文本节点）_", "");
      }
      for (const img of page.images || []) {
        parts.push(`![${img.alt || "image"}](${img.url})`, "");
      }
    }
    return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }
  function renderMindBoardToOpml(ir) {
    const outlines = [];
    for (const page of ir.pages || []) {
      if (page.trees && page.trees.length > 0) {
        for (const root of page.trees) {
          outlines.push(renderTreeToOpml(root, 2));
        }
      } else {
        for (const n of page.nodes || []) {
          if (n.text) outlines.push(`    <outline text="${escapeXml(n.text)}"/>`);
        }
      }
    }
    return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${escapeXml(ir.title || "未命名导图")}</title>
    <dateCreated>${escapeXml((/* @__PURE__ */ new Date()).toUTCString())}</dateCreated>
  </head>
  <body>
${outlines.join("\n")}
  </body>
</opml>
`;
  }

  // src/exporters/index.js
  async function runExport({ docType, format, config, onProgress }) {
    const ir = await extractByDocType(docType, { format, config, onProgress });
    const safeName = sanitizeFileName(ir.title);
    let copied = false;
    let summary = "";
    let filename = "";
    const maybeCopy = async (text) => {
      if (config?.autoCopyText && text) {
        copied = await copyToClipboard(text);
      }
    };
    if (ir.kind === "spreadsheet") {
      if (format === "xlsx") {
        const res = exportSpreadsheetToXlsx(ir, config);
        filename = res.filename;
        downloadBlob(new Blob([res.bytes], { type: res.mime }), res.filename);
        summary = `已导出 ${ir.sheets.length} 张工作表为 Excel`;
      } else if (format === "csv") {
        const res = exportSpreadsheetToCsv(ir);
        filename = res.filename;
        if (res.isZip) {
          downloadBlob(new Blob([res.bytes], { type: res.mime }), res.filename);
          summary = `已将 ${ir.sheets.length} 张工作表打包为 CSV ZIP`;
        } else {
          downloadText(res.text, res.filename, res.mime);
          await maybeCopy(res.text);
          summary = `已导出 CSV (${res.rowCount ?? 0} 行)`;
        }
      } else if (format === "md") {
        const md = renderSpreadsheetToMarkdown(ir, config);
        filename = `${safeName}.md`;
        downloadText(md, filename, "text/markdown;charset=utf-8");
        await maybeCopy(md);
        summary = `已导出 ${ir.sheets.length} 张工作表为 Markdown`;
      } else if (format === "json") {
        const json = renderSpreadsheetToJson(ir);
        filename = `${safeName}.json`;
        downloadText(json, filename, "application/json;charset=utf-8");
        await maybeCopy(json);
        summary = `已导出 ${ir.sheets.length} 张工作表为 JSON`;
      } else {
        throw new Error(`表格不支持导出为 "${format}"，可选格式：xlsx / csv / md / json`);
      }
    } else if (ir.kind === "pdf") {
      if (format === "pdf") {
        if (!ir.pdfBytes) throw new Error("未能提取到原始 PDF 字节流");
        filename = `${safeName}.pdf`;
        downloadBlob(new Blob([ir.pdfBytes], { type: "application/pdf" }), filename);
        summary = `已提取原始 PDF (${(ir.pdfBytes.length / 1024).toFixed(1)} KB)`;
      } else if (format === "md" || format === "txt") {
        const hasAnyText = ir.pages.some((p) => p.text && p.text.trim().length > 0);
        const text = format === "md" ? `# ${ir.title}

` + ir.pages.map((p) => `## 第 ${p.pageNumber} 页

${p.text || "_（该页无可选文字，可能为扫描图片）_"}`).join("\n\n") + "\n" : ir.pages.map((p) => `--- 第 ${p.pageNumber} 页 ---
${p.text || "（无可选文字）"}`).join("\n\n") + "\n";
        filename = `${safeName}.${format === "md" ? "md" : "txt"}`;
        downloadText(text, filename, format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8");
        await maybeCopy(text);
        summary = hasAnyText ? `已提取 ${ir.pages.length} 页 PDF 文本` : `PDF 未检测到内嵌文字（可能为扫描件），建议直接导出原始 PDF`;
      } else {
        throw new Error(`PDF 不支持导出为 "${format}"，可选格式：pdf / md / txt`);
      }
    } else if (ir.kind === "slide") {
      if (format === "pptx") {
        const bytes = buildPptx(ir);
        filename = `${safeName}.pptx`;
        downloadBlob(
          new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          }),
          filename
        );
        summary = `已导出 ${ir.slides.length} 页 PowerPoint (.pptx)`;
      } else if (format === "html") {
        const html = renderSlideToHtml(ir);
        filename = `${safeName}.html`;
        downloadText(html, filename, "text/html;charset=utf-8");
        summary = `已导出 ${ir.slides.length} 页幻灯片讲义 HTML`;
      } else if (format === "txt") {
        const txt = renderSlideToText(ir);
        filename = `${safeName}.txt`;
        downloadText(txt, filename, "text/plain;charset=utf-8");
        await maybeCopy(txt);
        summary = `已导出 ${ir.slides.length} 页纯文本提纲`;
      } else if (format === "json") {
        const json = JSON.stringify(ir, null, 2) + "\n";
        filename = `${safeName}.json`;
        downloadText(json, filename, "application/json;charset=utf-8");
        await maybeCopy(json);
        summary = `已导出 ${ir.slides.length} 页幻灯片 JSON`;
      } else {
        const md = renderSlideToMarkdown(ir, config);
        filename = `${safeName}.md`;
        downloadText(md, filename, "text/markdown;charset=utf-8");
        await maybeCopy(md);
        summary = `已导出 ${ir.slides.length} 页幻灯片为 Markdown`;
      }
    } else if (ir.kind === "mindboard") {
      if (format === "opml") {
        const opml = renderMindBoardToOpml(ir);
        filename = `${safeName}.opml`;
        downloadText(opml, filename, "application/xml;charset=utf-8");
        await maybeCopy(opml);
        summary = `已导出 OPML 思维导图`;
      } else if (format === "svg") {
        const svg = ir.pages?.find((p) => p.svg)?.svg;
        if (!svg) throw new Error("当前画布使用 Canvas/WebGL 渲染，暂不支持直接导出 SVG，请改用 Markdown / OPML / JSON");
        filename = `${safeName}.svg`;
        downloadText(svg, filename, "image/svg+xml;charset=utf-8");
        summary = "已导出 SVG 矢量图";
      } else if (format === "json") {
        const json = JSON.stringify(ir, null, 2) + "\n";
        filename = `${safeName}.json`;
        downloadText(json, filename, "application/json;charset=utf-8");
        await maybeCopy(json);
        summary = "已导出节点与连线 JSON";
      } else {
        const md = renderMindBoardToMarkdown(ir, config);
        filename = `${safeName}.md`;
        downloadText(md, filename, "text/markdown;charset=utf-8");
        await maybeCopy(md);
        summary = "已导出大纲 Markdown";
      }
    } else {
      if (format === "docx") {
        const bundle = await buildDocumentDocxBundle(ir, config, onProgress);
        filename = bundle.filename;
        downloadBlob(
          new Blob([bundle.bytes], {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          }),
          bundle.filename
        );
        summary = `已导出 Word 文档${bundle.totalImages ? `（嵌入图片 ${bundle.embeddedCount}/${bundle.totalImages} 张）` : ""}`;
      } else if (format === "zip") {
        const bundle = await buildDocumentZipBundle(ir, config, onProgress);
        filename = bundle.filename;
        downloadBlob(new Blob([bundle.bytes], { type: "application/zip" }), bundle.filename);
        summary = `已打包离线 ZIP（本地化图片 ${bundle.localizedImages}/${bundle.totalImages} 张）`;
      } else if (format === "html") {
        const html = renderDocumentToHtml(ir, config);
        filename = `${safeName}.html`;
        downloadText(html, filename, "text/html;charset=utf-8");
        summary = "已导出排版 HTML";
      } else if (format === "txt") {
        const txt = renderDocumentToText(ir);
        filename = `${safeName}.txt`;
        downloadText(txt, filename, "text/plain;charset=utf-8");
        await maybeCopy(txt);
        summary = `已导出纯文本 (${txt.length} 字)`;
      } else if (format === "json") {
        const json = JSON.stringify(ir.rawData || ir, null, 2) + "\n";
        filename = `${safeName}.json`;
        downloadText(json, filename, "application/json;charset=utf-8");
        await maybeCopy(json);
        summary = "已导出 JSON 数据";
      } else {
        const md = renderDocumentToMarkdown(ir, config);
        filename = `${safeName}.md`;
        downloadText(md, filename, "text/markdown;charset=utf-8");
        await maybeCopy(md);
        summary = `已导出 Markdown (${md.length} 字符${ir.images?.length ? `，含 ${ir.images.length} 张图` : ""})`;
      }
    }
    return { filename, summary, copied, ir };
  }

  // src/ui/styles.js
  var PANEL_STYLES = `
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

  // src/ui/panel.js
  var HOST_ID = "tde-root-host";
  var ICONS = {
    grip: `<svg class="tde-ico" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.1"/><circle cx="10.5" cy="4" r="1.1"/><circle cx="5.5" cy="8" r="1.1"/><circle cx="10.5" cy="8" r="1.1"/><circle cx="5.5" cy="12" r="1.1"/><circle cx="10.5" cy="12" r="1.1"/></svg>`,
    download: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5m0 0-3-3m3 3 3-3"/><path d="M2.5 11.5v1.2A1.3 1.3 0 0 0 3.8 14h8.4a1.3 1.3 0 0 0 1.3-1.3v-1.2"/></svg>`,
    chevron: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 6.2 3.5 3.6 3.5-3.6"/></svg>`,
    minus: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>`,
    spinner: `<svg class="tde-ico tde-spin" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 2a6 6 0 1 0 6 6"/></svg>`,
    check: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#07c160" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8"/></svg>`,
    error: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>`,
    info: `<svg class="tde-ico" viewBox="0 0 16 16" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7v4m0-6.2v.2"/></svg>`
  };
  var ExporterUI = class {
    constructor() {
      this.host = null;
      this.shadow = null;
      this.docType = detectCurrentDocType();
      this.activeTab = "export";
      this.busy = false;
      this.toastTimer = null;
      this.supportsPopover = Object.hasOwn(HTMLElement.prototype, "popover");
      this.panelOpen = false;
      this.wasDragged = false;
    }
    mount() {
      if (document.getElementById(HOST_ID)) return;
      const cfg = getConfig();
      this.host = document.createElement("div");
      this.host.id = HOST_ID;
      this.shadow = this.host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = PANEL_STYLES;
      this.shadow.appendChild(style);
      this.wrap = document.createElement("div");
      this.wrap.className = "tde-wrap";
      this.shadow.appendChild(this.wrap);
      this.toastEl = document.createElement("div");
      this.toastEl.className = "tde-toast";
      this.toastEl.setAttribute("role", "status");
      this.toastEl.setAttribute("aria-live", "polite");
      this.wrap.appendChild(this.toastEl);
      this.fabEl = document.createElement("div");
      this.fabEl.className = "tde-fab";
      this.dragHandle = document.createElement("div");
      this.dragHandle.className = "tde-drag-handle";
      this.dragHandle.title = "按住拖动悬浮窗位置";
      this.dragHandle.innerHTML = ICONS.grip;
      this.quickBtn = document.createElement("button");
      this.quickBtn.type = "button";
      this.quickBtn.className = "tde-quick-btn";
      this.quickBtn.addEventListener("click", () => {
        if (this.wasDragged) return;
        const formats = getFormatOptions(this.docType);
        this.triggerExport(formats[0]?.id || "md");
      });
      this.menuBtn = document.createElement("button");
      this.menuBtn.type = "button";
      this.menuBtn.className = "tde-icon-btn";
      this.menuBtn.id = "tde-menu-trigger";
      this.menuBtn.setAttribute("aria-haspopup", "menu");
      this.menuBtn.setAttribute("aria-expanded", "false");
      this.menuBtn.setAttribute("aria-label", "选择导出格式与设置");
      this.menuBtn.title = "选择导出格式 / 设置";
      this.menuBtn.innerHTML = ICONS.chevron;
      this.collapseBtn = document.createElement("button");
      this.collapseBtn.type = "button";
      this.collapseBtn.className = "tde-icon-btn";
      this.collapseBtn.setAttribute("aria-label", "收起悬浮窗");
      this.collapseBtn.title = "收起为极简圆标";
      this.collapseBtn.innerHTML = ICONS.minus;
      this.collapseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closePanel();
        updateConfig({ collapsed: true });
      });
      this.fabEl.appendChild(this.dragHandle);
      this.fabEl.appendChild(this.quickBtn);
      this.fabEl.appendChild(this.menuBtn);
      this.fabEl.appendChild(this.collapseBtn);
      this.wrap.appendChild(this.fabEl);
      this.miniOrb = document.createElement("button");
      this.miniOrb.type = "button";
      this.miniOrb.className = "tde-mini-orb";
      this.miniOrb.title = "腾讯文档导出（点击展开 / 按住拖动）";
      this.miniOrb.setAttribute("aria-label", "展开腾讯文档导出面板");
      this.miniOrb.innerHTML = ICONS.download;
      this.miniOrb.addEventListener("click", () => {
        if (this.wasDragged) return;
        updateConfig({ collapsed: false });
      });
      this.wrap.appendChild(this.miniOrb);
      this.panelEl = document.createElement("div");
      this.panelEl.className = "tde-panel";
      this.panelEl.id = "tde-export-panel";
      if (this.supportsPopover) {
        this.panelEl.setAttribute("popover", "auto");
      }
      this.wrap.appendChild(this.panelEl);
      this.bindDrag(this.dragHandle);
      this.bindDrag(this.miniOrb);
      this.bindMenuInteractions();
      this.applyHostLayout(cfg);
      this.renderQuickButton();
      this.renderPanel();
      window.addEventListener("resize", () => {
        const c = getConfig();
        if (c.customPos) this.applyHostLayout(c);
        if (this.isPanelOpen()) this.positionPopoverNearTrigger();
      });
      onConfigChange((newCfg) => {
        this.applyHostLayout(newCfg);
        if (this.activeTab === "settings") this.renderPanel();
      });
      document.body.appendChild(this.host);
      log(`UI 已挂载 (文档类型: ${this.docType}, v${SCRIPT_VERSION})`);
    }
    /** 应用停靠位置 / 拖拽坐标 / 收起态 / 主题 */
    applyHostLayout(cfg) {
      if (!this.host) return;
      const collapsed = Boolean(cfg.collapsed);
      this.fabEl.classList.toggle("tde-hidden", collapsed);
      this.miniOrb.classList.toggle("tde-hidden", !collapsed);
      if (cfg.theme === "light" || cfg.theme === "dark") {
        this.host.setAttribute("data-theme", cfg.theme);
      } else {
        this.host.removeAttribute("data-theme");
      }
      if (cfg.customPos && typeof cfg.customPos.x === "number" && typeof cfg.customPos.y === "number") {
        this.host.removeAttribute("data-pos");
        const maxX = Math.max(12, window.innerWidth - (collapsed ? 50 : 220));
        const maxY = Math.max(12, window.innerHeight - 52);
        const clampedX = Math.max(12, Math.min(maxX, cfg.customPos.x));
        const clampedY = Math.max(12, Math.min(maxY, cfg.customPos.y));
        this.host.style.left = `${Math.round(clampedX)}px`;
        this.host.style.top = `${Math.round(clampedY)}px`;
        this.host.style.right = "auto";
        this.host.style.bottom = "auto";
      } else {
        this.host.style.left = "";
        this.host.style.top = "";
        this.host.style.right = "";
        this.host.style.bottom = "";
        this.host.setAttribute("data-pos", cfg.buttonPosition || "bottom-right");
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
          this.fabEl.classList.add("is-dragging");
          this.closePanel();
        }
        if (!dragging) return;
        const hostRect = this.host.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - hostRect.width - 8);
        const maxY = Math.max(8, window.innerHeight - hostRect.height - 8);
        const nextX = Math.max(8, Math.min(maxX, originLeft + dx));
        const nextY = Math.max(8, Math.min(maxY, originTop + dy));
        this.host.removeAttribute("data-pos");
        this.host.style.left = `${Math.round(nextX)}px`;
        this.host.style.top = `${Math.round(nextY)}px`;
        this.host.style.right = "auto";
        this.host.style.bottom = "auto";
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        this.fabEl.classList.remove("is-dragging");
        if (dragging) {
          const rect = this.host.getBoundingClientRect();
          updateConfig({ customPos: { x: Math.round(rect.left), y: Math.round(rect.top) } });
          setTimeout(() => {
            this.wasDragged = false;
          }, 60);
        }
        dragging = false;
      };
      handleEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        this.wasDragged = false;
        const rect = this.host.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        originLeft = rect.left;
        originTop = rect.top;
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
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
      const anchor = this.fabEl.classList.contains("tde-hidden") ? this.miniOrb : this.fabEl;
      const rect = anchor.getBoundingClientRect();
      const measuredW = this.panelEl.offsetWidth || 312;
      const measuredH = this.panelEl.offsetHeight || 360;
      const panelW = Math.min(measuredW, window.innerWidth - 24);
      const panelH = Math.min(measuredH, window.innerHeight - 80);
      let left = rect.right - panelW;
      if (left < 12) left = rect.left;
      left = Math.max(12, Math.min(window.innerWidth - panelW - 12, left));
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
        } catch (_) {
        }
        this.positionPopoverNearTrigger();
      } else {
        this.panelEl.classList.add("is-open");
        this.panelOpen = true;
        this.menuBtn.setAttribute("aria-expanded", "true");
        this.positionPopoverNearTrigger();
      }
      if (focusFirst) {
        const firstItem = this.panelEl.querySelector(".tde-item:not(:disabled)");
        firstItem?.focus({ preventScroll: true });
      }
    }
    closePanel(restoreFocus = false) {
      if (this.supportsPopover) {
        try {
          if (this.panelEl.matches(":popover-open")) this.panelEl.hidePopover();
        } catch (_) {
        }
      } else {
        this.panelEl.classList.remove("is-open");
        this.panelOpen = false;
        this.menuBtn.setAttribute("aria-expanded", "false");
      }
      if (restoreFocus) {
        this.menuBtn.focus({ preventScroll: true });
      }
    }
    isPanelOpen() {
      if (this.supportsPopover) {
        try {
          return this.panelEl.matches(":popover-open");
        } catch (_) {
          return false;
        }
      }
      return this.panelOpen;
    }
    bindMenuInteractions() {
      this.menuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.isPanelOpen()) this.closePanel();
        else this.openPanel(false);
      });
      this.menuBtn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.openPanel(true);
        }
      });
      if (this.supportsPopover) {
        this.panelEl.addEventListener("toggle", (e) => {
          const opened = e.newState === "open";
          this.menuBtn.setAttribute("aria-expanded", opened ? "true" : "false");
          if (opened) this.positionPopoverNearTrigger();
        });
      } else {
        document.addEventListener("click", (e) => {
          if (this.panelOpen && !e.composedPath().includes(this.host)) {
            this.closePanel();
          }
        });
      }
      this.panelEl.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          this.closePanel(true);
          return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        const items = [...this.panelEl.querySelectorAll(".tde-item:not(:disabled)")];
        if (items.length === 0) return;
        const cur = items.indexOf(this.shadow.activeElement);
        if (cur < 0) return;
        e.preventDefault();
        let next = 0;
        if (e.key === "Home") next = 0;
        else if (e.key === "End") next = items.length - 1;
        else next = (cur + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
        items[next].focus({ preventScroll: true });
      });
    }
    renderQuickButton() {
      if (!this.quickBtn) return;
      const meta = DOC_TYPE_META[this.docType] || DOC_TYPE_META.unknown;
      const defaultFmt = getFormatOptions(this.docType)[0];
      const fmtUpper = (defaultFmt?.id || "MD").toUpperCase();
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
      const supportsFocusGroup = "focusGroup" in HTMLElement.prototype;
      this.panelEl.innerHTML = "";
      const header = document.createElement("div");
      header.className = "tde-header";
      header.innerHTML = `
      <div>
        <div class="tde-header-title"><span style="color:var(--tde-brand);display:inline-flex">${ICONS.download}</span><span>${meta.label}导出</span></div>
        <div class="tde-header-sub">Tencent Docs Exporter v${SCRIPT_VERSION}</div>
      </div>
      <div class="tde-tabs" role="tablist">
        <button type="button" class="tde-tab ${this.activeTab === "export" ? "is-active" : ""}" data-tab="export">导出</button>
        <button type="button" class="tde-tab ${this.activeTab === "settings" ? "is-active" : ""}" data-tab="settings">设置</button>
      </div>
    `;
      header.querySelectorAll(".tde-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeTab = btn.dataset.tab;
          this.renderPanel();
          if (this.isPanelOpen()) this.positionPopoverNearTrigger();
        });
      });
      this.panelEl.appendChild(header);
      if (this.activeTab === "export") {
        const sec = document.createElement("div");
        sec.className = "tde-section";
        const list = document.createElement("div");
        list.className = "tde-menu-list";
        list.setAttribute("focusgroup", "menu nomemory");
        list.setAttribute("aria-labelledby", "tde-menu-trigger");
        if (!supportsFocusGroup) list.setAttribute("role", "menu");
        for (const fmt of formats) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = "tde-item";
          if (!supportsFocusGroup) item.setAttribute("role", "menuitem");
          item.disabled = this.busy;
          item.innerHTML = `
          <div class="tde-item-top">
            <span>${fmt.label}</span>
            ${fmt.badge ? `<span class="tde-pill">${fmt.badge}</span>` : ""}
          </div>
          <div class="tde-item-desc">${fmt.desc}</div>
        `;
          item.addEventListener("click", () => {
            this.closePanel();
            this.triggerExport(fmt.id);
          });
          list.appendChild(item);
        }
        if (this.docType === "sheet" || this.docType === "smartsheet") {
          const hr = document.createElement("hr");
          hr.className = "tde-sep";
          list.appendChild(hr);
          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "tde-item";
          toggleBtn.setAttribute("role", "menuitemcheckbox");
          toggleBtn.setAttribute("aria-checked", cfg.exportAllSheets ? "true" : "false");
          toggleBtn.innerHTML = `
          <div class="tde-item-top">
            <span>${cfg.exportAllSheets ? "☑" : "☐"} 导出全部工作表</span>
          </div>
          <div class="tde-item-desc">${cfg.exportAllSheets ? "自动拉取并导出所有工作表 Tab" : "仅导出当前正在查看的工作表"}</div>
        `;
          toggleBtn.addEventListener("click", () => {
            updateConfig({ exportAllSheets: !cfg.exportAllSheets });
            this.renderPanel();
          });
          list.appendChild(toggleBtn);
        }
        sec.appendChild(list);
        this.panelEl.appendChild(sec);
      } else {
        const box = document.createElement("div");
        box.className = "tde-settings";
        const addSelect = (label, hint, key, options, onAfterChange) => {
          const row = document.createElement("div");
          row.className = "tde-setting-row";
          const lbl = document.createElement("label");
          lbl.innerHTML = `<span>${label}</span><span class="tde-setting-hint">${hint}</span>`;
          const sel = document.createElement("select");
          for (const [val, txt] of options) {
            const opt = document.createElement("option");
            opt.value = val;
            opt.textContent = txt;
            if (cfg[key] === val) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener("change", () => {
            updateConfig({ [key]: sel.value });
            onAfterChange?.();
          });
          row.appendChild(lbl);
          row.appendChild(sel);
          box.appendChild(row);
        };
        const addCheck = (label, hint, key) => {
          const row = document.createElement("div");
          row.className = "tde-setting-row";
          const id = `tde-chk-${key}`;
          const lbl = document.createElement("label");
          lbl.setAttribute("for", id);
          lbl.innerHTML = `<span>${label}</span><span class="tde-setting-hint">${hint}</span>`;
          const chk = document.createElement("input");
          chk.type = "checkbox";
          chk.id = id;
          chk.checked = Boolean(cfg[key]);
          chk.addEventListener("change", () => updateConfig({ [key]: chk.checked }));
          row.appendChild(lbl);
          row.appendChild(chk);
          box.appendChild(row);
        };
        addSelect(
          "预设停靠角落",
          "也可直接按住左侧圆点自由拖动",
          "buttonPosition",
          [
            ["bottom-right", "右下角"],
            ["bottom-left", "左下角"],
            ["top-right", "右上角"],
            ["top-left", "左上角"]
          ],
          () => updateConfig({ customPos: null })
        );
        addSelect("面板外观主题", "跟随系统或手动锁定", "theme", [
          ["auto", "跟随系统"],
          ["light", "浅色"],
          ["dark", "深色"]
        ]);
        addCheck("导出后复制到剪贴板", "文本类格式自动同步复制", "autoCopyText");
        addCheck("包含文档头元信息", "MD / HTML / DOCX 附带来源与时间", "includeFrontMeta");
        addCheck("导出全部工作表", "关闭则仅导出当前激活表格 Tab", "exportAllSheets");
        addCheck("XLSX 保留公式", "关闭则优先写入计算结果值", "preserveFormulas");
        addCheck("使用 <img> 标签", "Markdown 图片输出 HTML img 标签", "useImageTag");
        const actionsRow = document.createElement("div");
        actionsRow.className = "tde-actions-row";
        if (cfg.customPos) {
          const resetPosBtn = document.createElement("button");
          resetPosBtn.type = "button";
          resetPosBtn.className = "tde-tab";
          resetPosBtn.textContent = "重置拖拽位置";
          resetPosBtn.addEventListener("click", () => {
            updateConfig({ customPos: null });
            this.showToast("已复位至预设停靠角落", "info", 2e3);
          });
          actionsRow.appendChild(resetPosBtn);
        }
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "tde-tab";
        resetBtn.textContent = "恢复默认设置";
        resetBtn.addEventListener("click", () => {
          resetConfig();
          this.showToast("已恢复默认设置", "info", 2e3);
        });
        actionsRow.appendChild(resetBtn);
        box.appendChild(actionsRow);
        this.panelEl.appendChild(box);
      }
      const footer = document.createElement("div");
      footer.className = "tde-footer";
      footer.innerHTML = `
      <span>按住左侧圆点可任意拖动</span>
      <a class="tde-link" href="https://github.com/FrozenYears/TencentDocsExporter" target="_blank" rel="noopener">GitHub</a>
    `;
      this.panelEl.appendChild(footer);
    }
    setVisible(visible) {
      if (!this.host) return;
      if (!visible) this.closePanel();
      this.host.style.display = visible ? "" : "none";
    }
    showToast(message, level = "info", duration = 3500) {
      if (!this.toastEl) return;
      if (this.toastTimer) {
        clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      const icon = level === "success" ? ICONS.check : level === "error" ? ICONS.error : ICONS.info;
      this.toastEl.setAttribute("data-level", level);
      this.toastEl.innerHTML = icon;
      const span = document.createElement("span");
      span.textContent = String(message ?? "");
      this.toastEl.appendChild(span);
      this.toastEl.classList.add("is-show");
      if (duration > 0) {
        this.toastTimer = setTimeout(() => {
          this.toastEl.classList.remove("is-show");
        }, duration);
      }
    }
    async triggerExport(format) {
      if (this.busy) return;
      this.refreshDocType();
      this.busy = true;
      this.renderQuickButton();
      this.showToast("正在准备导出...", "info", 0);
      try {
        const cfg = getConfig();
        const result = await runExport({
          docType: this.docType,
          format,
          config: cfg,
          onProgress: (msg) => this.showToast(msg, "info", 0)
        });
        const copyNote = result.copied ? "（已复制剪贴板）" : "";
        this.showToast(`${result.summary}${copyNote}`, "success", 4200);
        return result;
      } catch (err) {
        errorLog("导出失败:", err);
        this.showToast(`导出失败：${err?.message || String(err)}`, "error", 6e3);
        throw err;
      } finally {
        this.busy = false;
        this.renderQuickButton();
        if (this.isPanelOpen()) this.renderPanel();
      }
    }
  };

  // src/index.js
  var uiInstance = null;
  function registerMenuCommands() {
    try {
      if (typeof GM_registerMenuCommand !== "function") return;
      GM_registerMenuCommand("一键导出当前文档 (推荐格式)", () => {
        if (!uiInstance) return;
        const fmt = getFormatOptions(detectCurrentDocType())[0]?.id || "md";
        uiInstance.triggerExport(fmt);
      });
      GM_registerMenuCommand("打开导出面板 / 设置", () => {
        uiInstance?.openPanel(false);
      });
    } catch (_) {
    }
  }
  function exposeConsoleApi() {
    const win = getPageWindow();
    const fn = async (format) => {
      const docType = detectCurrentDocType();
      const targetFmt = format || getFormatOptions(docType)[0]?.id || "md";
      if (uiInstance) {
        return uiInstance.triggerExport(targetFmt);
      }
      return runExport({
        docType,
        format: targetFmt,
        config: getConfig()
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
    window.addEventListener("popstate", check);
    window.addEventListener("hashchange", check);
    setInterval(check, 2e3);
  }
  function bootstrap() {
    if (!isDocumentPage()) {
      log("当前非文档编辑/浏览页，跳过挂载");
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
      setTimeout(() => uiInstance?.refreshDocType(), 2500);
      setTimeout(() => uiInstance?.refreshDocType(), 6e3);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountNow, { once: true });
    } else {
      mountNow();
    }
    log(`Tencent Docs Exporter v${SCRIPT_VERSION} 初始化完成 | 控制台可执行 exportTencentDoc()`);
  }
  bootstrap();
})();
