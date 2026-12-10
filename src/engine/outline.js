import { KEYWORD_TYPES, NODE_FIELDS, ensurePlan } from './constants.js';
import { filledRows, normalize, uid } from './utils.js';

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
