import { S } from './state.js';
import { STOP } from './constants.js';
import { contentPlain } from './content.js';

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

export const normalize = v =>
  String(v ?? '')
    .trim()
    .toLowerCase();

export const rawName = p => (p === S.map ? S.map.pillar : p.name) ?? '';

export const nameOf = p => rawName(p).trim() || 'Untitled';

export function setName(p, v) {
  if (p === S.map) S.map.pillar = v;
  else p.name = v;
}

export const countWords = t => (String(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

export const filledRows = (p, key) => (p.plan?.[key] ?? []).filter(r => String(r[0] ?? '').trim());

export const volumeOf = p => filledRows(p, 'keywords').reduce((n, r) => n + (Number(r[1]) || 0), 0);

export const level = s => (s >= 80 ? 'good' : s >= 50 ? 'ok' : 'low');

export const titleCase = s => s.replace(/(^|\s)(\p{L})/gu, (m, a, c) => a + c.toUpperCase());

export function slugify(text, strip = true) {
  let words = normalize(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
  if (strip) {
    const kept = words.filter(w => !STOP.has(w));
    if (kept.length) words = kept;
  }
  return words.slice(0, 8).join('-');
}

export function syllables(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  return (w.match(/[aeiouy]{1,2}/g) || []).length || 1;
}

export function readability(text) {
  const words = text.match(/[A-Za-z']+/g) || [];
  if (!words.length) return null;
  const sentences = Math.max(1, (text.match(/[.!?]+(?=\s|$)/g) || []).length);
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round(206.835 - 1.015 * (words.length / sentences) - 84.6 * (syl / words.length));
}

export const writingText = b =>
  (b['Content'] || '').trim()
    ? contentPlain(b['Content'])
    : ['Introduction and quick answer', 'Examples and evidence', 'Blog draft', 'Conclusion and next step']
        .map(k => b[k] ?? '')
        .join('\n\n');

export const fmtBytes = n =>
  n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB';

export const fmtVol = v => {
  const n = Number(v) || 0;
  return n >= 1e6
    ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
    : n >= 1000
      ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      : String(n);
};

export const today = () => new Date().toISOString().slice(0, 10);

export const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;

export const fmtNum = (v, f) =>
  v === '' || v == null
    ? '—'
    : f === 'ctr' || f === 'engagement'
      ? Number(v).toFixed(1) + '%'
      : f === 'position' || f === 'prevPosition'
        ? Number(v).toFixed(1)
        : typeof v === 'number'
          ? v.toLocaleString()
          : String(v);

export const shortUrl = u =>
  String(u)
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '') || '/';

export const pathKey = u => {
  let s = String(u || '')
    .trim()
    .toLowerCase();
  if (!s) return '';
  s = s.replace(/^[a-z]+:\/\//, '').replace(/[?#].*$/, '');
  const i = s.indexOf('/');
  s = i < 0 ? '/' : s.slice(i);
  return s.length > 1 ? s.replace(/\/+$/, '') : '/';
};

export const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

export const escHtml = s =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const safeHref = u => /^(https?:\/\/|\/|#|mailto:)/i.test(u.replace(/&amp;/g, '&'));

export const hostOf = u => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
