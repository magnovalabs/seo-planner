import { KEYWORD_TYPES, NODE_FIELDS, STOP, ensurePlan } from './constants.js';
import { filledRows, normalize, uid } from './utils.js';

/** The words that carry meaning, singular, without stop words: "Implant costs in 2026" → implant, cost, 2026. */
export const sigWords = t =>
  new Set(
    (normalize(t).match(/[\p{L}\p{N}]{3,}/gu) || [])
      .filter(w => !STOP.has(w))
      .map(w => (w.length > 4 ? w.replace(/(?:ies|es|s)$/, m => (m === 'ies' ? 'y' : '')) : w))
  );

/** Gives a keyword one home heading: moves its row there from wherever it sat, or off the outline when `node` is null. */
export function assignKeyword(root, r, node) {
  const k = normalize(r.kw);
  let kept = null;
  walkOutline(root, n => {
    const rows = ensurePlan(n, NODE_FIELDS).keywords;
    const i = rows.findIndex(x => normalize(x[0]) === k);
    if (i >= 0) {
      kept ??= rows[i];
      rows.splice(i, 1);
    }
  });
  if (node)
    ensurePlan(node, NODE_FIELDS).keywords.push(
      kept || [r.kw, r.vol || '', r.intent || '', r.source === 'Autocomplete' || r.kw.split(/\s+/).length >= 4 ? KEYWORD_TYPES[1] : KEYWORD_TYPES[0], r.from || '']
    );
}

/** Places every keyword that has no heading yet under the heading that shares most of its words. */
export function autoMapKeywords(p) {
  const root = p.brief?.outline;
  if (!root) return { done: 0, missed: 0 };
  const primary = normalize(p.brief['Primary keyword'] || '');
  const pw = sigWords(primary);
  const heads = [];
  walkOutline(root, (n, l) => {
    if (n.heading.trim()) heads.push({ n, l, words: new Set([...sigWords(n.heading)].filter(w => !pw.has(w))) });
  });
  let done = 0,
    missed = 0;
  for (const r of keywordMapping(p).filter(x => !x.node)) {
    const words = new Set([...sigWords(r.kw)].filter(w => !pw.has(w)));
    // the main keyword, and variants made only of its words, belong on the H1
    if (normalize(r.kw) === primary || (pw.size && !words.size)) {
      assignKeyword(root, r, root);
      done++;
      continue;
    }
    let best = null;
    for (const hd of heads) {
      if (hd.n === root) continue;
      const overlap = [...words].filter(w => hd.words.has(w)).length;
      if (!overlap) continue;
      // more shared words first, then the broader, shorter heading
      const score = overlap * 10 - hd.l * 0.5 - hd.words.size * 0.05;
      if (!best || score > best.score) best = { score, n: hd.n };
    }
    if (best) {
      assignKeyword(root, r, best.n);
      done++;
    } else missed++;
  }
  return { done, missed };
}

export function keywordMapping(p) {
  const where = new Map();
  walkOutline(p.brief?.outline, (node, lvl) => {
    for (const r of node.plan?.keywords ?? []) {
      const k = normalize(r[0]);
      if (k && !where.has(k)) where.set(k, { node, lvl });
    }
  });
  const seen = new Set(),
    out = [];
  for (const [src, rows] of [
    ['Keyword', filledRows(p, 'keywords')],
    ['Autocomplete', filledRows(p, 'suggestions')]
  ])
    for (const r of rows) {
      const k = normalize(r[0]);
      if (seen.has(k)) continue;
      seen.add(k);
      const w = where.get(k);
      out.push({
        kw: r[0].trim(),
        vol: src === 'Keyword' ? r[1] : '',
        intent: src === 'Keyword' ? r[2] : '',
        source: src,
        from: (src === 'Keyword' ? r[3] : r[1]) || '',
        node: w?.node || null,
        lvl: w?.lvl || 0
      });
    }
  return out;
}

export const outlineIds = new WeakMap();

export const outlineId = n => {
  if (!outlineIds.has(n)) outlineIds.set(n, uid());
  return outlineIds.get(n);
};

export const makeNode = (heading = '') =>
  fixOutline({ heading, suggestions: '', entities: [], customColumns: [], plan: {}, children: [] });

export function fixOutline(n) {
  if (!n || typeof n !== 'object') return n;
  for (const k of ['heading', 'suggestions']) n[k] = String(n[k] ?? '');
  n.entities = Array.isArray(n.entities) ? n.entities.map(x => String(x ?? '')) : [];
  n.customColumns = Array.isArray(n.customColumns)
    ? n.customColumns.filter(Array.isArray).map(r => [String(r[0] ?? ''), String(r[1] ?? '')])
    : [];
  const rows = ensurePlan(n, NODE_FIELDS).keywords;
  for (const [key, type] of [
    ['secondary', KEYWORD_TYPES[0]],
    ['supporting', KEYWORD_TYPES[2]]
  ]) {
    for (const value of String(n[key] ?? '').split(/[,\r\n]+/)) {
      const kw = value.trim();
      if (kw && !rows.some(r => normalize(r[0]) === normalize(kw))) rows.push([kw, '', '', type]);
    }
    delete n[key];
  }
  if (n.level != null) {
    const l = Number(n.level);
    if (l >= 2 && l <= 6) n.level = l;
    else delete n.level;
  }
  n.children = Array.isArray(n.children) ? n.children.filter(x => x && typeof x === 'object') : [];
  n.children.forEach(fixOutline);
  return n;
}

export function walkOutline(node, fn, lvl = 1, path = []) {
  if (!node) return;
  fn(node, lvl, path);
  for (const c of node.children ?? [])
    walkOutline(c, fn, c.level ?? Math.min(lvl + 1, 6), [...path, { node, level: lvl }]);
}
