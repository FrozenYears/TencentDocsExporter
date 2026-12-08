import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

// GreasyFork & Tampermonkey 元数据头部
// 保留原 @namespace https://greasyfork.org/users/1548809 以确保 v1.x 用户平滑升级
const USERSCRIPT_BANNER = `// ==UserScript==
// @name         腾讯文档导出 - Tencent Docs Exporter
// @name:zh-CN   腾讯文档导出 - 全格式支持 & 绕过复制打印限制
// @namespace    https://greasyfork.org/users/1548809
// @version      ${pkg.version}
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
`;

async function build() {
  const result = await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/index.js')],
    bundle: true,
    format: 'iife',
    target: ['chrome100', 'edge100', 'firefox100', 'safari15'],
    charset: 'utf8',
    minify: false,
    write: false,
    banner: {
      js: USERSCRIPT_BANNER,
    },
  });

  const code = result.outputFiles[0].text;
  const userJsPath = path.join(rootDir, 'tencent-doc-exporter.user.js');
  const legacyJsPath = path.join(rootDir, 'tencent-doc-exporter.js');

  fs.writeFileSync(userJsPath, code, 'utf8');
  // 保持向后兼容，同步更新原文件名
  fs.writeFileSync(legacyJsPath, code, 'utf8');

  console.log(`Built v${pkg.version} -> tencent-doc-exporter.user.js & tencent-doc-exporter.js (${(code.length / 1024).toFixed(1)} KB)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
