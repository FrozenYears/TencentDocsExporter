/**
 * 收集表 (Form / forms / formcol) 适配器
 * 优先解析 window.preData / window.tempData / window.clientVars 中的表单题目配置，降级 DOM 提取
 */

import { extractDocParams, getPageWindow, log } from '../core/env.js';

const QUESTION_TYPE_MAP = {
  text: '单行文本',
  textarea: '多行文本',
  radio: '单选题',
  checkbox: '多选题',
  select: '下拉选择',
  date: '日期',
  time: '时间',
  number: '数字',
  phone: '手机号',
  email: '邮箱',
  image: '图片上传',
  file: '文件上传',
  location: '地理位置',
  matrix: '矩阵题',
  score: '评分',
};

function findQuestionsArray(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return null;
  if (Array.isArray(obj)) {
    if (obj.length > 0 && obj.some((x) => x && typeof x === 'object' && (x.title || x.questionTitle || x.label || x.question_title))) {
      return obj;
    }
    return null;
  }
  for (const key of ['questions', 'questionList', 'items', 'fields', 'components', 'formItems', 'schema']) {
    if (Array.isArray(obj[key]) && obj[key].length > 0) return obj[key];
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findQuestionsArray(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

export async function extractForm({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  onProgress?.('正在解析收集表结构...');

  const formInfo = win.preData?.formInfo || win.tempData?.formInfo || win.preData?.editFormInfo || null;
  const blocks = [];
  const rawQuestions = findQuestionsArray(formInfo) || [];

  const formTitle =
    formInfo?.data?.title ||
    formInfo?.title ||
    document.querySelector('[class*="form-title"], h1, input[placeholder*="标题"]')?.textContent?.trim() ||
    params.title;

  const formDesc =
    formInfo?.data?.description ||
    formInfo?.description ||
    document.querySelector('[class*="form-desc"], [class*="form-subtitle"]')?.textContent?.trim() ||
    '';

  if (formDesc) {
    blocks.push({ type: 'blockquote', spans: [{ text: formDesc }] });
  }

  if (rawQuestions.length > 0) {
    log(`从 formInfo 提取到 ${rawQuestions.length} 道收集表题目`);
    rawQuestions.forEach((q, idx) => {
      const qTitle = q.title || q.questionTitle || q.question_title || q.label || `题目 ${idx + 1}`;
      const qTypeRaw = String(q.type || q.questionType || '').toLowerCase();
      const qType = QUESTION_TYPE_MAP[qTypeRaw] || qTypeRaw || '题目';
      const required = q.required || q.isRequired ? '（必填）' : '';
      blocks.push({
        type: 'heading',
        level: 3,
        spans: [{ text: `${idx + 1}. ${qTitle} [${qType}]${required}` }],
      });
      if (q.description || q.remark || q.tip) {
        blocks.push({ type: 'paragraph', spans: [{ text: String(q.description || q.remark || q.tip) }] });
      }
      const opts = q.options || q.choices || q.optionList || [];
      if (Array.isArray(opts)) {
        for (const opt of opts) {
          const text = typeof opt === 'string' ? opt : (opt?.label || opt?.text || opt?.title || opt?.value || '');
          if (text) {
            blocks.push({ type: 'list_item', ordered: false, indent: 0, spans: [{ text: String(text) }] });
          }
        }
      }
    });
  } else {
    // DOM 兜底提取题目列表
    const qEls = document.querySelectorAll('[class*="question-item"], [class*="form-item"], [class*="field-item"]');
    qEls.forEach((el, idx) => {
      const txt = (el.innerText || '').trim();
      if (!txt) return;
      const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) return;
      blocks.push({ type: 'heading', level: 3, spans: [{ text: `${idx + 1}. ${lines[0]}` }] });
      for (const line of lines.slice(1)) {
        blocks.push({ type: 'list_item', ordered: false, indent: 0, spans: [{ text: line }] });
      }
    });
  }

  return {
    kind: 'document',
    title: formTitle || params.title,
    creator: params.creator,
    sourceType: 'form',
    blocks,
    images: [],
    rawData: formInfo || { title: formTitle, blocks },
  };
}
