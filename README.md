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
- **全文档类型自动识别**：打开任意文档自动识别类型，并给出最顺手的默认导出格式（如表格默认 `.xlsx`，在线文档默认 `.docx`，智能文档默认 `.md`，PDF 默认原文件 `.pdf`）。
- **零外部 CDN 依赖**：内置纯 JS 原生 **ZIP 打包器**、**全样式 OOXML `.xlsx` 生成器**、**原生 Word `.docx` 生成器** 与 **原生 PowerPoint `.pptx` 生成器**，不依赖任何外链脚本，加载快、永不挂 CDN。
- **高保真原生 Excel (`.xlsx`)**：完整还原字体字号字色、背景填充色、四边边框线型与颜色、对齐与自动换行、货币/百分比/日期数字格式、合并单元格、真实行高列宽、隐藏行列与冻结窗格，并支持自动加载多工作表。
- **原生 Word (`.docx`) 与离线图文包**：在线文档、智能文档、收集表、简历均支持一键导出原生 Word `.docx`（自动内嵌图片与表格），也支持 Markdown 及本地化图片的 `.zip` 离线包。
- **清爽可拖拽悬浮窗**：Shadow DOM 强隔离 + 纯矢量 SVG 图标，支持按住左侧圆点自由拖拽并记住位置、一键折叠为半透明极简圆标、自动避开顶部工具栏与底部状态栏，深浅色自适应。

---

## 支持范围与导出格式

| 文档类型 | 适配路径（双平台） | 默认推荐格式 | 全部可导出格式 |
| :--- | :--- | :--- | :--- |
| **在线文档 (Doc)** | `/doc/*`, `/txdoc/word*` | `Word (.docx)` | `DOCX (含图表)` / `MD` / `含图 ZIP` / `HTML` / `TXT` |
| **智能文档 (Smart Canvas)** | `/aio/*`, `/smartcanvas/*` | `Markdown (.md)` | `MD` / `DOCX` / `含图 ZIP` / `HTML` / `TXT` |
| **在线表格 (Sheet)** | `/sheet/*`, `/txdoc/excel*` | `Excel (.xlsx)` | `全样式 XLSX` / `CSV (多表自动 ZIP)` / `MD` / `JSON` |
| **智能表格 (Smart Sheet)** | `/smartsheet/*` | `Excel (.xlsx)` | `XLSX` / `CSV (多表自动 ZIP)` / `MD` / `JSON` |
| **幻灯片 (Slide)** | `/slide/*`, `/txdoc/ppt*` | `PowerPoint (.pptx)` | `PPTX (可编辑文本页)` / `MD` / `HTML 讲义` / `TXT` / `JSON` |
| **白板 (Board)** | `/board/*` | `Markdown (.md)` | `MD` / `OPML` / `SVG` / `JSON` |
| **思维导图 (Mind)** | `/mind/*` | `Markdown (.md)` | `MD` / `OPML` / `SVG` / `JSON` |
| **流程图 (Flowchart)** | `/flowchart/*` | `Markdown + Mermaid (.md)` | `MD (含 Mermaid)` / `SVG` / `JSON` |
| **收集表 (Form)** | `/form/*`, `/forms/*`, `/formcol/*` | `Markdown (.md)` | `MD` / `DOCX` / `HTML` / `JSON` |
| **PDF 文档** | `/pdf/*` | `原始 PDF (.pdf)` | `原始 PDF` / `MD` / `TXT` |
| **Markdown 文档** | `/markdown/*` | `Markdown (.md)` | `原始 MD` / `DOCX` / `含图 ZIP` / `HTML` |
| **在线简历 (Resume)** | `/resume/*` | `Word (.docx)` | `DOCX` / `MD` / `HTML` / `JSON` |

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
2. **一键快捷导出**：点击悬浮胶囊中的主按钮（如 `导出 XLSX [SHEET]`、`导出 DOCX [DOC]`），立即按推荐格式导出。
3. **切换格式、拖动与收起**：
   - **展开菜单 (`▾`)**：选择其他输出格式，或在表格页切换“导出全部工作表”；切换到“设置”Tab 可视化调整配置并自动持久化保存。
   - **自由拖动 (`⋮⋮`)**：按住胶囊左侧 6 点手柄可拖到屏幕任意位置并自动记忆。
   - **极简收起 (`—`)**：点击右侧收起按钮可缩为半透明小圆标，绝不遮挡正文或工具栏；再点圆标即可展开。
4. **其他触发方式**：
   - **油猴插件菜单**：点击浏览器右上角 Tampermonkey 图标 → 选择“一键导出当前文档”或“打开导出面板”。
   - **开发者控制台**：支持 `exportTencentDoc()`（默认格式）或指定格式如 `exportTencentDoc('xlsx')`、`exportTencentDoc('docx')`、`exportTencentDoc('zip')`、`exportTencentDoc('csv')`；传入不支持的格式会给出可用格式提示。

---

## 面板设置项

所有配置均保存在本地脚本存储（`GM_setValue`），无需修改源码：

| 设置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| 预设停靠角落 | 右下角 | 可选右下 / 左下 / 右上 / 左上（自动避开顶栏与底栏）；也可直接拖拽并一键重置 |
| 面板外观主题 | 跟随系统 | 可选跟随系统 / 强制浅色 / 强制深色 |
| 导出后复制到剪贴板 | 开启 | 导出 MD / TXT / CSV / JSON 等文本格式时同步复制 |
| 包含文档头元信息 | 开启 | 在 Markdown / HTML / DOCX 顶部附带来源、作者与导出时间 |
| 导出全部工作表 | 开启 | 关闭后仅导出当前正在查看的单个 Sheet Tab |
| XLSX 保留公式 | 关闭 | 关闭时优先写入计算结果值，避免跨软件公式不兼容 |
| 使用 `<img>` 标签 | 关闭 | 开启后 Markdown 图片输出为 `<img src="..." />` |

---

## 已知限制与说明

> [!IMPORTANT]
> **权限前提**：本脚本仅解析浏览器已正常加载的页面数据与当前登录账号有权限访问的接口，**无法也绝不会**突破“无访问权限 / 需要密码 / 未登录”的后端权限校验。

> [!WARNING]
> **各格式边界说明**：
> - **超大表格 / 复杂样式**：超大工作表（数万行以上）按需加载多 Tab 时可能需要数秒，请勿在提示“导出中”时刷新页面；`.xlsx` 导出支持绝大多数单元格样式（字体、背景色、边框、对齐、换行、数字格式、合并单元格、真实行列宽、冻结与隐藏），暂不还原复杂条件格式与嵌入式图表。
> - **智能表格 (Smart Sheet)**：多子表导出会自动过滤掉仪表盘（Dashboard）、收集表单等非数据标签页；单选、多选、日期、进度、自动编号、超链接、关联、公式与查找引用字段均支持还原，暂无值的图片/附件/AI 列保留为空。
> - **幻灯片 (Slide)**：原生 `.pptx` 导出按页还原标题、中英混排正文要点与表格内容（可直接在 PowerPoint / WPS 中打开二次编辑），暂不还原复杂母版背景、矢量图形排版与切换动画。
> - **白板 / 思维导图 / 流程图**：腾讯文档新版白板使用 Canvas/WASM 渲染，若页面不存在原生 SVG 节点，将无法导出 `.svg` 矢量图，建议使用 Markdown / OPML / JSON 格式导出。
> - **离线 ZIP 图片**：个别受特殊防盗链或过期签名限制的图片可能抓取失败，失败图片会自动回退保留原远程链接，不会中断整个打包流程。
> - **合规提醒**：本工具仅限个人学习、资料备份与合理使用，请尊重文档作者版权与企业信息安全规范。

---

## v2.0.0 更新日志

- **修复 Bug `#345446`**：彻底解决在企业微信在线表格（`/sheet/*`、`/txdoc/excel*`）点击导出时报 `Cannot read properties of undefined (reading '0')` 的问题。
- **双平台与全格式适配**：新增 `docs.qq.com` 主站与 `doc.weixin.qq.com` 企业微信全路径适配，覆盖 12 种文档类型。
- **内置零依赖全样式 XLSX、DOCX、PPTX 与 ZIP 引擎**：表格高保真还原字体/底色/四边边框/对齐/自动换行/货币与百分比数字格式/合并单元格/真实行列宽；文档新增原生 Word `.docx`（自动内嵌图片与表格）及含本地图片的 `.zip` 离线包；幻灯片支持原生 `.pptx` 与结构化大纲。
- **重写文档解析器（双内核支持）**：同时支持 OOXML `mutations`（修复含空单元格断表问题）与企业微信 Melo `AText` + `tableStream` 内嵌表格解析，且不再强依赖 URL 中的 `scode`。
- **全新可拖拽可收起悬浮窗**：Shadow DOM 强隔离、纯矢量 SVG 图标、按住拖拽自由定位并记忆、一键收起为极简微圆标、自动避开顶部工具栏与底部状态栏。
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
│   ├── index.js            # 入口：SPA 路由监听（离页自动隐藏）、UI 挂载、控制台 API
│   ├── core/               # 环境检测、持久化配置、原生 ZIP / XLSX / DOCX / PPTX 生成器、下载工具
│   ├── adapters/           # 12 种腾讯文档数据提取适配器
│   ├── exporters/          # 多格式渲染与离线打包引擎（含 CSV/MD 纯样式空行列裁剪）
│   └── ui/                 # Shadow DOM 可拖拽/可收起悬浮胶囊、弹出面板与设置抽屉
├── scripts/build.mjs       # esbuild 打包脚本（自动注入 UserScript 元数据头）
├── tests/                  # 单元测试与边界回归测试（19 项用例，node:test）
├── tencent-doc-exporter.user.js  # 构建产物（推荐安装/GreasyFork 发布）
└── tencent-doc-exporter.js       # 兼容旧路径构建产物
```

---

## License

MIT
