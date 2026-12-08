/**
 * 在线简历 (/resume/) 适配器
 * 优先请求 /api/resume/files/<padId>，降级提取简历渲染 DOM
 */

import { extractDocParams, log, warn } from '../core/env.js';
import { extractDocumentFromDom } from './doc.js';

export async function extractResume({ onProgress } = {}) {
  const params = extractDocParams();
  onProgress?.('正在提取简历内容...');

  let rawData = null;
  if (params.localPadId) {
    try {
      const qs = new URLSearchParams({ withTheme: '1' });
      if (params.xsrf) qs.set('xsrf', params.xsrf);
      const r = await fetch(`/api/resume/files/${encodeURIComponent(params.localPadId)}?${qs.toString()}`, {
        credentials: 'include',
      });
      if (r.ok) {
        const j = await r.json();
        if (j && j.code === 0 && j.data) {
          rawData = j.data;
          log('成功拉取简历 JSON 数据');
        }
      }
    } catch (e) {
      warn('拉取简历接口失败，降级 DOM 提取', e);
    }
  }

  const domDoc = extractDocumentFromDom(
    ['[class*="resume-page"]', '[class*="resume-container"]', '[class*="resume-preview"]', 'main'],
    params,
    'resume'
  );
  domDoc.rawData = rawData || { title: domDoc.title, blocks: domDoc.blocks };
  return domDoc;
}
