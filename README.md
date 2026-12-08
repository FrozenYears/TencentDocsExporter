# Tencent Docs Exporter

[![Version](https://img.shields.io/badge/version-2.0.0-07c160?style=flat-square)](./tencent-doc-exporter.user.js)
[![GreasyFork](https://img.shields.io/badge/GreasyFork-578844-670000?style=flat-square)](https://greasyfork.org/zh-CN/scripts/578844-%E8%85%BE%E8%AE%AF%E6%96%87%E6%A1%A3%E5%AF%BC%E5%87%BA-tencent-docs-exporter)
[![Zero Dependencies](https://img.shields.io/badge/runtime-Zero%20CDN%20Deps-blue?style=flat-square)](#核心特性)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](#license)

一款面向 **腾讯文档（`docs.qq.com`）** 与 **企业微信文档（`doc.weixin.qq.com`）** 的全格式增强导出油猴脚本。  
只要你有页面查看权限，即可绕过前端“禁止复制 / 打印 / 导出”限制，一键将各类云端文档高保真导出到本地。

> [!TIP]
> **v2.0.0 全面重构**：不再只支持旧版 Word 文档！现在已支持在线表格（原生多 Sheet `.xlsx`）、智能表格、智能文档、幻灯片、脑图/流程图/白板、收集表、PDF、Markdown、简历全家族，并彻底修复表格页报错（GreasyFork `#345446`）。

---

## 目录

- [核心特性](#核心特性)
- [支持范围与导出格式](#支持范围与导出格式)
- [安装方式](#安装方式)
- [使用指南](#使用指南)
- [面板设置项](#面板设置项)
- [已知限制与说明](#已知限制与说明)
- [v2.0.0 更新日志](#v200-更新日志)
- [本地开发与构建](#本地开发与构建)
- [License](#license)

---

## 核心特性

- **双平台全覆盖**：同时适配腾讯文档主站（`docs.qq.com`）与企业微信文档（`doc.weixin.qq.com`），不再强依赖链接里的 `scode` 分享码。
- **全文档类型自动识别**：打开任意文档自动识别类型，并给出最顺手的默认导出格式（如表格默认 `.xlsx`，文档默认 `.md`，PDF 默认原文件 `.pdf`）。
- **零外部 CDN 依赖**：内置纯 JS 原生 **ZIP 打包器** 与 **OOXML `.xlsx` 生成器**，不依赖任何外链脚本，加载快、永不挂 CDN。
- **离线图文打包**：文档支持导出为 `.zip` 离线包，自动突破防盗链抓取文档图片并改写为本地相对路径。
- **原生多表 Excel**：在线表格与智能表格支持自动加载全部工作表 Tab，保留合并单元格、列宽、表头样式与可选公式。
- **现代交互体验**：Shadow DOM 样式强隔离、深浅色主题自适应、可视化设置面板（持久化保存）、非阻塞进度 Toast，彻底告别 `alert()` 弹窗。

---

## 支持范围与导出格式

| 文档类型 | 适配路径（双平台） | 默认推荐格式 | 全部可导出格式 |
| :--- | :--- | :--- | :--- |
| **在线文档 (Doc)** | `/doc/*`, `/txdoc/word*` | `Markdown (.md)` | `MD` / `含图 ZIP` / `HTML` / `TXT` |
| **智能文档 (Smart Canvas)** | `/aio/*`, `/smartcanvas/*` | `Markdown (.md)` | `MD` / `含图 ZIP` / `HTML` / `TXT` |
| **在线表格 (Sheet)** | `/sheet/*`, `/txdoc/excel*` | `Excel (.xlsx)` | `XLSX` / `CSV (多表自动 ZIP)` / `MD` / `JSON` |
| **智能表格 (Smart Sheet)** | `/smartsheet/*` | `Excel (.xlsx)` | `XLSX` / `CSV (多表自动 ZIP)` / `MD` / `JSON` |
| **幻灯片 (Slide)** | `/slide/*`, `/txdoc/ppt*` | `Markdown (.md)` | `MD` / `HTML 讲义` / `TXT` / `JSON` |
| **白板 (Board)** | `/board/*` | `Markdown (.md)` | `MD` / `OPML` / `SVG` / `JSON` |
| **思维导图 (Mind)** | `/mind/*` | `Markdown (.md)` | `MD` / `OPML` / `SVG` / `JSON` |
| **流程图 (Flowchart)** | `/flowchart/*` | `Markdown + Mermaid (.md)` | `MD (含 Mermaid)` / `SVG` / `JSON` |
| **收集表 (Form)** | `/form/*`, `/forms/*`, `/formcol/*` | `Markdown (.md)` | `MD` / `HTML` / `JSON` |
| **PDF 文档** | `/pdf/*` | `原始 PDF (.pdf)` | `原始 PDF` / `MD` / `TXT` |
| **Markdown 文档** | `/markdown/*` | `Markdown (.md)` | `原始 MD` / `含图 ZIP` / `HTML` |
| **在线简历 (Resume)** | `/resume/*` | `Markdown (.md)` | `MD` / `HTML` / `JSON` |

---

## 安装方式

### 方式一：GreasyFork 一键安装（推荐）

1. 先在浏览器安装脚本管理器：[Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 打开脚本页点击安装：[GreasyFork - 腾讯文档导出](https://greasyfork.org/zh-CN/scripts/578844-%E8%85%BE%E8%AE%AF%E6%96%87%E6%A1%A3%E5%AF%BC%E5%87%BA-tencent-docs-exporter)。

### 方式二：GitHub 直链安装

点击下方 Raw 链接，油猴扩展会自动弹出安装界面：

- 推荐入口：[tencent-doc-exporter.user.js](https://raw.githubusercontent.com/FrozenYears/TencentDocsExporter/master/tencent-doc-exporter.user.js)
- 兼容旧链接：[tencent-doc-exporter.js](https://raw.githubusercontent.com/FrozenYears/TencentDocsExporter/master/tencent-doc-exporter.js)（与 `.user.js` 构建产物保持同步）

> [!NOTE]
> 首次在离线 ZIP 中打包跨域名图片时，Tampermonkey 可能会弹出“允许脚本跨域访问图片域名”的提示，选择 **“总是允许”** 即可正常本地化图片。

---

## 使用指南

1. **打开任意文档**：登录并打开 `docs.qq.com` 或 `doc.weixin.qq.com` 下的文档页面，等待正文加载完成。
2. **一键快捷导出**：点击右下角绿色悬浮胶囊左侧（例如 `📊 导出 XLSX`、`📄 导出 MD`），立即按当前文档类型的推荐格式导出。
3. **切换格式与设置**：点击胶囊右侧 `▾` 按钮展开弹出菜单：
   - **导出页**：自由选择其他输出格式；在表格页可直接勾选/取消“导出全部工作表”。
   - **设置页**：可视化调整悬浮球停靠角落、深浅色主题、剪贴板行为等，修改后自动持久保存。
4. **其他触发方式**：
   - **油猴插件菜单**：点击浏览器右上角 Tampermonkey 图标 → 选择“一键导出当前文档”或“打开导出面板”。
   - **开发者控制台**：支持 `exportTencentDoc()`（默认格式）或指定格式如 `exportTencentDoc('xlsx')`、`exportTencentDoc('zip')`、`exportTencentDoc('csv')`。

---

## 面板设置项

所有配置均保存在本地脚本存储（`GM_setValue`），无需修改源码：

| 设置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| 悬浮按钮位置 | 右下角 | 可选右下 / 左下 / 右上 / 左上，底部默认避开表格工作表栏 |
| 面板外观主题 | 跟随系统 | 可选跟随系统 / 强制浅色 / 强制深色 |
| 导出后复制到剪贴板 | 开启 | 导出 MD / TXT / CSV / JSON 等文本格式时同步复制 |
| 包含文档头元信息 | 开启 | 在 Markdown / HTML 顶部附带来源、作者与导出时间 |
| 导出全部工作表 | 开启 | 关闭后仅导出当前正在查看的单个 Sheet Tab |
| XLSX 保留公式 | 关闭 | 关闭时优先写入计算结果值，避免跨软件公式不兼容 |
| 使用 `<img>` 标签 | 关闭 | 开启后 Markdown 图片输出为 `<img src="..." />` |

---

## 已知限制与说明

> [!IMPORTANT]
> **权限前提**：本脚本仅解析浏览器已正常加载的页面数据与当前登录账号有权限访问的接口，**无法也绝不会**突破“无访问权限 / 需要密码 / 未登录”的后端权限校验。

> [!WARNING]
> **各格式边界说明**：
> - **在线表格 / 智能表格**：超大工作表（数万行以上）按需加载多 Tab 时可能需要数秒，请勿在提示“导出中”时刷新页面；`.xlsx` 导出保留数据、合并单元格、列宽与基础表头样式，暂不还原复杂条件格式与嵌入式图表。
> - **幻灯片 (Slide)**：受限于前端渲染结构，目前导出为结构化大纲 / 讲义（MD / HTML / TXT / JSON），暂不支持直接生成 `.pptx` 文件。
> - **白板 / 思维导图 / 流程图**：腾讯文档新版白板使用 Canvas/WASM 渲染，若页面不存在原生 SVG 节点，将无法导出 `.svg` 矢量图，建议使用 Markdown / OPML / JSON 格式导出。
> - **离线 ZIP 图片**：个别受特殊防盗链或过期签名限制的图片可能抓取失败，失败图片会自动回退保留原远程链接，不会中断整个打包流程。
> - **合规提醒**：本工具仅限个人学习、资料备份与合理使用，请尊重文档作者版权与企业信息安全规范。

---

## v2.0.0 更新日志

- **修复 Bug `#345446`**：彻底解决在企业微信在线表格（`/sheet/*`、`/txdoc/excel*`）点击导出时报 `Cannot read properties of undefined (reading '0')` 的问题。
- **双平台与全格式适配**：新增 `docs.qq.com` 主站与 `doc.weixin.qq.com` 企业微信全路径适配，覆盖 12 种文档类型。
- **内置零依赖 XLSX & ZIP 引擎**：表格原生导出多工作表 `.xlsx`（含合并单元格与自适应列宽），文档支持含本地图片的 `.zip` 离线包。
- **重写传统文档解析器**：移除旧版硬编码规则，支持通用段落/标题/列表/代码块/表格/超链接解析，且不再强依赖 URL 中的 `scode`。
- **全新 Shadow DOM 交互界面**：新增组合悬浮胶囊、格式菜单、可视化设置抽屉、暗黑模式自适应与非阻塞 Toast 提示。
- **工程化重构**：拆分模块化 `src/` 源码，接入 `esbuild` 打包与 `node:test` 单元测试。

---

## 本地开发与构建

项目使用 `pnpm` + `esbuild` 构建，使用 Node.js 原生 `node:test` 运行单元测试（要求 Node.js >= 20）：

```bash
# 安装开发依赖（仅 esbuild）
pnpm install

# 构建单文件脚本（输出 tencent-doc-exporter.user.js 与 tencent-doc-exporter.js）
pnpm run build

# 运行单元测试
pnpm test
```

### 目录结构

```text
├── src/
│   ├── index.js            # 入口：SPA 路由监听、UI 挂载、控制台 API
│   ├── core/               # 环境检测、持久化配置、原生 ZIP / XLSX 生成器、下载工具
│   ├── adapters/           # 12 种腾讯文档数据提取适配器
│   ├── exporters/          # 多格式渲染与离线打包引擎
│   └── ui/                 # Shadow DOM 悬浮胶囊、弹出面板与设置抽屉
├── scripts/build.mjs       # esbuild 打包脚本（自动注入 UserScript 元数据头）
├── tests/core.test.mjs     # 核心单元测试
├── tencent-doc-exporter.user.js  # 构建产物（推荐安装/GreasyFork 发布）
└── tencent-doc-exporter.js       # 兼容旧路径构建产物
```

---

## License

MIT
