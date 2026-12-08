/**
 * 收集表 (Form / forms / formcol) 适配器
 * 优先解析 window.preData / window.tempData / window.clientVars 中的表单题目配置，降级 DOM 提取
 */

import { extractDocParams, getPageWindow, log } from '../core/env.js';

const QUESTION_TYPE_MAP = {
  simple: '单行文本',
  text: '单行文本',
  textarea: '多行文本',
  radio: '单选题',
  checkbox: '多选题',
  select: '下拉选择',
  dropdown: '下拉选择',
  date: '日期',
  datetime: '日期时间',
  time: '时间',
  number: '数字',
  phone: '手机号',
  email: '邮箱',
  image: '图片上传',
  file: '文件上传',
  location: '地理位置',
  matrix: '矩阵题',
  score: '评分',
  rating: '评分',
  scale: '量表',
};

/** 解析 docs.qq.com 收集表内嵌的 JSON 字符串（位于 initialAttributedText.text） */
export function parseQQFormPayload(formInfo) {
  const textCandidates = [
    formInfo?.data?.initialAttributedText?.text,
    formInfo?.initialAttributedText?.text,
    formInfo?.data?.formData,
  ];
  for (const raw of textCandidates) {
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.questions)) return parsed;
      } catch (_) {}
    }
  }
  return null;
}

function findQuestionsArray(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return null;
  if (Array.isArray(obj)) {
    if (obj.length > 0 && obj.some((x) => x && typeof x === 'object' && (x.title !== undefined || x.questionTitle || x.label || x.question_title))) {
      return obj;
    }
    return null;
  }
  for (const key of ['questions', 'questionList', 'items', 'fields', 'components', 'formItems', 'schema']) {
    if (Array.isArray(obj[key]) && obj[key].length > 0) return obj[key];
  }
  for (const val of Object.values(obj)) {
    if (typeof val === 'string' && val.includes('"questions"') && val.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed?.questions) && parsed.questions.length > 0) return parsed.questions;
      } catch (_) {}
    } else if (val && typeof val === 'object') {
      const found = findQuestionsArray(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const WECOM_REPLY_TYPE_MAP = {
  1: '文本题',
  2: '单选题',
  3: '多选题',
  4: '地理位置',
  5: '图片上传',
  6: '文件上传',
  9: '日期',
  10: '时间',
  11: '下拉选择',
  14: '数字',
  15: '手机号',
  16: '邮箱',
};

/** 提取企业微信收集表 dvaApp._store 状态 */
function extractWeComFormFromDva(win) {
  const st = win.dvaApp?._store?.getState?.();
  if (!st || typeof st !== 'object') return null;

  const candidates = [st.create?.form, st.fill?.form, st.create?.form?.sourceForm];
  for (const form of candidates) {
    const items = form?.question?.items;
    if (Array.isArray(items) && items.length > 0) {
      return {
        title: form.title || '',
        desc: form.note || '',
        raw: form,
        questions: items.map((it) => ({
          title: it.title || '',
          type: WECOM_REPLY_TYPE_MAP[it.reply_type] || `题型${it.reply_type || ''}`,
          required: Boolean(it.must_reply),
          note: it.note || '',
          options: (it.option_item || []).map((o) => o?.value || o?.text || '').filter(Boolean),
        })),
      };
    }
  }
  return null;
}

export async function extractForm({ onProgress } = {}) {
  const win = getPageWindow();
  const params = extractDocParams();
  onProgress?.('正在解析收集表结构...');

  // 1. 优先解析企业微信收集表 dvaApp._store
  const wecomForm = extractWeComFormFromDva(win);
  if (wecomForm) {
    log(`从企业微信 dvaApp 提取到 ${wecomForm.questions.length} 道收集表题目`);
    const blocks = [];
    if (wecomForm.desc) blocks.push({ type: 'blockquote', spans: [{ text: wecomForm.desc }] });
    wecomForm.questions.forEach((q, idx) => {
      const req = q.required ? '（必填）' : '';
      blocks.push({
        type: 'heading',
        level: 3,
        spans: [{ text: `${idx + 1}. ${q.title} [${q.type}]${req}` }],
      });
      if (q.note) blocks.push({ type: 'paragraph', spans: [{ text: q.note }] });
      for (const opt of q.options) {
        blocks.push({ type: 'list_item', ordered: false, indent: 0, spans: [{ text: opt }] });
      }
    });
    return {
      kind: 'document',
      title: wecomForm.title || params.title,
      creator: params.creator,
      sourceType: 'form',
      blocks,
      images: [],
      rawData: wecomForm.raw,
    };
  }

  // 2. 腾讯文档主站 preData / tempData（兼容 initialAttributedText.text JSON 字符串）
  const formInfo = win.preData?.formInfo || win.preData?.editFormInfo || win.tempData?.formInfo || null;
  const parsedQQForm = parseQQFormPayload(formInfo);
  const blocks = [];
  const rawQuestions = parsedQQForm?.questions || findQuestionsArray(formInfo) || [];

  const formTitle =
    parsedQQForm?.title ||
    parsedQQForm?.formName ||
    formInfo?.data?.title ||
    formInfo?.title ||
    document.querySelector('[class*="form-title"], h1, input[placeholder*="标题"]')?.textContent?.trim() ||
    params.title;

  const formDesc =
    parsedQQForm?.subtitle ||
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
      const qTitle = (q.title || q.questionTitle || q.question_title || q.label || '').trim() || `未命名题目 ${idx + 1}`;
      const qTypeRaw = String(q.type || q.questionType || '').toLowerCase();
      const qType = QUESTION_TYPE_MAP[qTypeRaw] || qTypeRaw || '题目';
      const required = Boolean(q.required || q.isRequired || q.toggle?.required) ? '（必填）' : '';
      blocks.push({
        type: 'heading',
        level: 3,
        spans: [{ text: `${idx + 1}. ${qTitle} [${qType}]${required}` }],
      });
      const sub = q.subtitle || q.description || q.remark || q.tip || '';
      if (sub) {
        blocks.push({ type: 'paragraph', spans: [{ text: String(sub) }] });
      }
      const opts = q.qdata?.options || q.options || q.choices || q.optionList || [];
      if (Array.isArray(opts)) {
        opts.forEach((opt, optIdx) => {
          const text =
            typeof opt === 'string'
              ? opt
              : (opt?.label || opt?.text || opt?.title || opt?.value || '').trim() || `选项 ${optIdx + 1}`;
          if (text) {
            blocks.push({ type: 'list_item', ordered: false, indent: 0, spans: [{ text: String(text) }] });
          }
        });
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
