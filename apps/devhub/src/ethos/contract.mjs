import { cleanKeyword, rewrittenKeyword } from './lab-keywords.mjs';

export const rewritePath = '/api/lab/ethos/rewrite';
export const promptLimit = 180;
const loneSurrogate = /\p{Surrogate}/u;

export function validKeyword(value) {
  return typeof value === 'string' && cleanKeyword(value) === value;
}

export function rewriteInput(value) {
  if (!value || Object.keys(value).length !== 2) return null;
  const { keyword, prompt } = value;
  if (!validKeyword(keyword) || typeof prompt !== 'string' || !prompt || prompt !== prompt.trim() ||
      loneSurrogate.test(prompt) || prompt.length > promptLimit || /[\p{Cc}\p{Cf}]/u.test(prompt)) return null;
  return { keyword, prompt };
}

export function rewriteResult(value, keyword, prompt) {
  if (!value || Object.keys(value).length !== 2 || value.source !== 'qwen') return null;
  return rewrittenKeyword(value.keyword, keyword, prompt);
}
