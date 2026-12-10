// Reads a draft the way an editor would: words, headings, links, keywords, the brief's promises.
import { S } from '@/engine/state.js';
import { contentChecks, kwRegex, mdToHtml, targetKeywords } from '@/engine/content.js';
import { pages } from '@/engine/model.js';
import { walkOutline } from '@/engine/outline.js';
import { pageUrl } from '@/engine/seo.js';
import { tokensOf } from '@/engine/site.js';
import { countWords, filledRows, hostOf, normalize, pathKey, rawName, readability } from '@/engine/utils.js';
import type { PageEntry } from '@/store';

export interface Check {
  group: string;
  label: string;
  state: 'pass' | 'warn' | 'fail';
  tip: string;
}

export function analyzeContent(e: PageEntry, md: string) {
  const p = e.page;
  const div = document.createElement('div');
  div.innerHTML = mdToHtml(md);
  const text = div.textContent || '',
    lower = text.toLowerCase(),
    words = countWords(text);
  const headings = [...div.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(el => ({ level: +el.tagName[1], text: (el.textContent || '').trim() }));
  const paras = [...div.querySelectorAll('p,li,blockquote,td')].map(el => (el.textContent || '').trim()).filter(Boolean);
  const origin = (p.brief['Site origin'] || S.map.brief?.['Site origin'] || '').trim(),
    siteHost = hostOf(origin);
  const links: { text: string; url: string; page?: PageEntry }[] = [...div.querySelectorAll('a')].map(a => ({ text: (a.textContent || '').trim(), url: a.getAttribute('href') || '' }));
  const internal = links.filter(l => l.url.startsWith('/') || (siteHost && hostOf(l.url) === siteHost));
  const external = links.filter(l => /^https?:/i.test(l.url) && !internal.includes(l));
  const images = [...div.querySelectorAll('img')].map(i => ({ alt: (i.getAttribute('alt') || '').trim(), src: i.getAttribute('src') || '' }));
  const body = paras.join('\n');
  const sentences = body
    .split(/(?<=[.!?])\s+|\n/)
    .map(s => s.trim())
    .filter(s => countWords(s) >= 3);
  const sLens: number[] = sentences.map(x => countWords(x) as number);
  const avgSentence = sLens.length ? sLens.reduce((a, b) => a + b, 0) / sLens.length : 0;
  const longSentences = sLens.filter(n => n > 25).length;
  const longParas = paras.filter(x => countWords(x) > 150).length;
  const passive = sentences.filter(s => /\b(am|is|are|was|were|be|been|being)\s+(\w+ly\s+)?\w+(ed|en)\b/i.test(s)).length;
  const flesch = countWords(body) >= 50 ? readability(body) : null;
  const first100 = text.split(/\s+/).slice(0, 100).join(' ').toLowerCase();
  const kws = (targetKeywords(p) as any[]).map(k => {
    const count = (text.match(kwRegex(k.kw)) || []).length;
    return { ...k, count, density: words ? (count / words) * 100 : 0, inHeading: headings.some(hd => kwRegex(k.kw).test(hd.text)), inFirst100: kwRegex(k.kw).test(first100) } as { kw: string; source: string; primary: boolean; color: string; count: number; density: number; inHeading: boolean; inFirst100: boolean };
  });
  const plannedHeads: { level: number; text: string }[] = [];
  walkOutline(p.brief.outline, (n: any, l: number) => {
    if (l >= 2 && n.heading.trim()) plannedHeads.push({ level: l, text: n.heading.trim() });
  });
  const headToks = headings.map(hd => tokensOf(hd.text) as Set<string>);
  const covered = (ph: { text: string }) => {
    const t = tokensOf(ph.text) as Set<string>;
    if (!t.size) return headings.some(hd => normalize(hd.text) === normalize(ph.text));
    return headToks.some(ht => [...t].filter(w => ht.has(w)).length / t.size >= 0.6);
  };
  const plan = plannedHeads.map(ph => ({ ...ph, ok: covered(ph) }));
  // entities: the page's entity map first, then any typed into outline sections
  const entities: { name: string; ok: boolean }[] = [];
  const addEntity = (name: string) => {
    const nm = String(name || '').trim();
    if (nm && !entities.some(y => normalize(y.name) === normalize(nm))) entities.push({ name: nm, ok: kwRegex(nm).test(text) });
  };
  for (const x of p.semantic?.entities || []) if (!x.skip) addEntity(x.name);
  walkOutline(p.brief.outline, (n: any) => n.entities.forEach(addEntity));
  const questions = filledRows(p, 'questions').map((r: string[]) => {
    const q = r[0].trim().replace(/\?$/, ''),
      t = tokensOf(q) as Set<string>;
    return { q: r[0].trim(), ok: lower.includes(q.toLowerCase()) || headToks.some(ht => t.size > 0 && [...t].filter(w => ht.has(w)).length / t.size >= 0.7) };
  });
  const linkTargets = filledRows(p, 'links').map((r: string[]) => {
    const target = r[0].trim(),
      isUrl = /^(https?:|\/)/i.test(target);
    const ok = links.some(l => (isUrl ? pathKey(l.url) === pathKey(target) : normalize(l.text).includes(normalize(target)) || (normalize(target).includes(normalize(l.text)) && l.text.length > 3)));
    return { target, anchor: r[1] || '', ok };
  });
  const parent = e.parent,
    parentUrl = parent ? pageUrl(parent) : '';
  const linksParent = parent ? internal.some(l => (parentUrl && pathKey(l.url) === pathKey(parentUrl)) || normalize(l.text).includes(normalize(parent.brief?.['Primary keyword'] || rawName(parent)))) : null;
  const byPath = new Map((pages() as PageEntry[]).filter(x => pageUrl(x.page)).map(x => [pathKey(pageUrl(x.page)), x]));
  internal.forEach(l => {
    l.page = byPath.get(pathKey(l.url));
  });
  return { md, text, lower, words, headings, paras, links, internal, external, images, sentences, avgSentence, longSentences, longParas, passive, flesch, kws, plan, entities, questions, linkTargets, linksParent, parent };
}

export type Analysis = ReturnType<typeof analyzeContent>;

/** One score for a draft, 0 to 100: every check counts, a half-pass counts half. */
export function contentScore(e: PageEntry, a: Analysis) {
  const { checks, score } = contentChecks(e.page, a) as { checks: Check[]; score: number };
  const groups = [...new Set(checks.map(c => c.group))].map(g => {
    const list = checks.filter(c => c.group === g);
    return { group: g, checks: list, passed: list.filter(c => c.state === 'pass').length };
  });
  return { checks, score, groups };
}
