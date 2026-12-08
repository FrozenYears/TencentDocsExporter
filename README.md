# Tencent Docs Exporter

[![Version](https://img.shields.io/badge/version-2.0.0-07c160?style=flat-square)](./tencent-doc-exporter.user.js)
[![GreasyFork](https://img.shields.io/badge/GreasyFork-578844-670000?style=flat-square)](https://greasyfork.org/zh-CN/scripts/578844-%E8%85%BE%E8%AE%AF%E6%96%87%E6%A1%A3%E5%AF%BC%E5%87%BA-tencent-docs-exporter)
[![Zero CDN Deps](https://img.shields.io/badge/runtime-Zero%20CDN%20Deps-blue?style=flat-square)](#核心特性)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](#license)

面向 **腾讯文档（`docs.qq.com`）** 与 **企业微信文档（`doc.weixin.qq.com`）** 的全格式导出油猴脚本。  
只要拥有页面查看权限，即可绕过前端禁止复制/导出限制，将各类云端文档导出为原生或通用本地文件。

> [!TIP]
> **v2.0.0 全面重构**：修复企业微信表格导出崩溃（GreasyFork `#345446`），覆盖 12 种文档类型，内置零依赖 `.xlsx` / `.docx` / `.pptx` / `.zip` 生成引擎。

[核心特性](#核心特性) · [支持格式](#支持格式) · [安装](#安装) · [使用](#使用) · [已知限制](#已知限制) · [本地开发](#本地开发)

---

## 核心特性

- **双平台全覆盖**：同时支持 `docs.qq.com` 与 `doc.weixin.qq.com`，不再强依赖链接中的 `scode`。
- **零外部 CDN 依赖**：纯 JS 内置全样式 Excel（`.xlsx`）、Word（`.docx`）、PowerPoint（`.pptx`）与 `.zip` 打包器，加载快、不挂外链。
- **高保真原生导出**：表格完整还原字体、底色、边框、对齐换行、数字格式、合并单元格、真实行列宽与多 Sheet；文档支持图文内嵌 `.docx` 与本地化图片 `.zip`。
- **轻巧悬浮窗**：Shadow DOM 隔离 + 纯 SVG 图标，支持拖拽记忆位置、一键折叠为微圆标、深浅色自适应，不挡工具栏。

---

## 支持格式

| 文档类型 | 适配路径 | 默认推荐 | 全部支持格式 |
| :--- | :--- | :--- | :--- |
| **在线文档 (Doc)** | `/doc/*`, `/txdoc/word*` | `DOCX` | `DOCX` / `MD` / `含图 ZIP` / `HTML` / `TXT` |
| **智能文档 (Smart Canvas)** | `/aio/*`, `/smartcanvas/*` | `MD` | `MD` / `DOCX` / `含图 ZIP` / `HTML` / `TXT` |
| **在线表格 (Sheet)** | `/sheet/*`, `/txdoc/excel*` | `XLSX` | `全样式 XLSX` / `CSV (多表 ZIP)` / `MD` / `JSON` |
| **智能表格 (Smart Sheet)** | `/smartsheet/*` | `XLSX` | `XLSX` / `CSV (多表 ZIP)` / `MD` / `JSON` |
| **幻灯片 (Slide)** | `/slide/*`, `/txdoc/ppt*` | `PPTX` | `PPTX` / `MD` / `HTML` / `TXT` / `JSON` |
| **白板 / 思维导图** | `/board/*`, `/mind/*` | `MD` | `MD (含 Mermaid)` / `OPML` / `SVG` / `JSON` |
| **流程图 (Flowchart)** | `/flowchart/*` | `MD` | `MD (含 Mermaid)` / `SVG` / `JSON` |
| **收集表 (Form)** | `/form*`, `/formcol/*` | `MD` | `MD` / `DOCX` / `HTML` / `JSON` |
| **PDF 文档** | `/pdf/*` | `PDF` | `原始 PDF` / `MD` / `TXT` |
| **Markdown 文档** | `/markdown/*` | `MD` | `原始 MD` / `DOCX` / `含图 ZIP` / `HTML` |
| **在线简历 (Resume)** | `/resume/*` | `DOCX` | `DOCX` / `MD` / `HTML` / `JSON` |

---

## 安装

先安装 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)，再任选一种方式安装：

- **GreasyFork（推荐）**：[点此安装 (#578844)](https://greasyfork.org/zh-CN/scripts/578844-%E8%85%BE%E8%AE%AF%E6%96%87%E6%A1%A3%E5%AF%BC%E5%87%BA-tencent-docs-exporter)
- **GitHub 直链**：[tencent-doc-exporter.user.js](https://raw.githubusercontent.com/FrozenYears/TencentDocsExporter/master/tencent-doc-exporter.user.js)（兼容旧链接：[tencent-doc-exporter.js](https://raw.githubusercontent.com/FrozenYears/TencentDocsExporter/master/tencent-doc-exporter.js)）

> [!NOTE]
> 导出含图 `.zip` / `.docx` 时，油猴首次请求跨域名图片会弹出跨域授权提示，选择 **“总是允许”** 即可正常打包本地图片。

---

## 使用

- **一键导出**：打开任意文档后，点击悬浮窗主按钮（如 `导出 XLSX`）直接按推荐格式导出。
- **更多格式与设置**：点击 `▾` 切换其他格式，或在“设置”页调整停靠位置、主题、自动复制剪贴板、导出全部工作表、XLSX 保留公式等（本地自动持久化）。
- **拖拽与收起**：按住左侧 `⋮⋮` 自由拖拽；点击 `—` 折叠为半透明小圆标。
- **快捷调用**：支持油猴扩展菜单，或在控制台直接运行 `exportTencentDoc()` / `exportTencentDoc('xlsx')`。

---

## 已知限制

> [!IMPORTANT]
> **权限前提**：仅读取当前登录账号在浏览器中已有权访问的数据，不会也不能突破无权限、加密或未登录校验。仅限个人备份与合规使用。

> [!WARNING]
> - **在线表格**：`.xlsx` 暂不还原复杂条件格式与嵌入式图表；数万行多表加载需等待数秒。
> - **智能表格**：自动跳过仪表盘/表单等非数据页；单选、多选、日期、进度、编号、超链接、关联、公式、查找引用均已还原，空图片/附件/AI 列留空。
> - **幻灯片**：`.pptx` 还原可编辑标题、要点与表格，暂不还原母版背景、矢量排版与动画。
> - **白板与离线图**：Canvas/WASM 白板无原生 SVG 时不支持 `.svg` 导出（请用 MD/OPML）；防盗链抓取失败的图片会自动回退原链接。

---

## 本地开发

需要 Node.js >= 20 与 `pnpm`：

```bash
pnpm install        # 安装开发依赖（esbuild）
pnpm run build      # 构建 tencent-doc-exporter.user.js 与 .js
pnpm test           # 运行全部 19 项单元测试（node:test）
```

<details>
<summary>查看目录结构与 v2.0.0 更新摘要</summary>

```text
├── src/
│   ├── index.js        # 入口：SPA 路由监听、UI 挂载、控制台 API
│   ├── core/           # 识别器、配置、零依赖 ZIP / XLSX / DOCX / PPTX 生成器
│   ├── adapters/       # 12 种文档类型解析器（含 OOXML mutations & 企微 Melo 内核）
│   ├── exporters/      # 多格式渲染与离线打包引擎
│   └── ui/             # Shadow DOM 悬浮胶囊与设置面板
├── scripts/build.mjs   # esbuild 单文件打包脚本
└── tests/              # 单元测试与边界回归测试（19 项）
```

- 修复企微表格导出报错 `#345446`（`/sheet/*`、`/txdoc/excel*`）
- 新增 `docs.qq.com` 与 `doc.weixin.qq.com` 双平台 12 类文档适配
- 内置全样式 `.xlsx`、内嵌图表 `.docx`、可编辑 `.pptx` 与离线 `.zip` 引擎
- 重做 Shadow DOM 悬浮窗（可拖拽、可折叠、深浅色自适应）并完成工程化重构

</details>

## License

MIT
