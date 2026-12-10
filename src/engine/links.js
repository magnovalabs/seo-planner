import { S } from './state.js';
import { siteHostOf } from './clustering.js';
import { dsRows } from './datasets.js';
import { pages, pillarsOf, proj, topicParents } from './model.js';
import { pageUrl } from './seo.js';
import { tokensOf } from './site.js';
import { hostOf, pathKey } from './utils.js';

export function linkGraph() {
  const p = proj(),
    sets = p.datasets.filter(d => d.kind === 'links');
  if (!sets.length) return null;
  const sig = p.id + sets.map(d => d.id + d.rows.length).join();
  if (S.graphMemo?.sig === sig) return S.graphMemo;
  const host =
    siteHostOf() ||
    (() => {
      const counts = new Map();
      for (const d of sets)
        for (const r of dsRows(d).slice(0, 500)) {
          const x = hostOf(r.linkFrom);
          if (x) counts.set(x, (counts.get(x) || 0) + 1);
        }
      return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    })();
  const isInternal = u => /^\//.test(u) || (host && hostOf(u) === host);
  const nodes = new Map(),
    edges = [],
    seen = new Set();
  const node = k => {
    if (!nodes.has(k))
      nodes.set(k, { key: k, inPages: new Set(), out: new Set(), anchors: [], nofollowIn: 0, inCount: 0 });
    return nodes.get(k);
  };
  let external = 0,
    nofollow = 0,
    broken = 0;
  for (const d of sets)
    for (const r of dsRows(d)) {
      if (r.linkType && !/hyperlink|^a$|link/i.test(r.linkType)) continue;
      if (!r.linkFrom || !r.linkTo) continue;
      if (!isInternal(r.linkTo)) {
        external++;
        continue;
      }
      const from = pathKey(r.linkFrom),
        to = pathKey(r.linkTo);
      if (!from || !to || from === to) continue;
      const nf = /nofollow|false|^0$/i.test(String(r.follow ?? ''));
      if (nf) nofollow++;
      if (Number(r.status) >= 300) broken++;
      const a = node(from),
        b = node(to);
      a.out.add(to);
      b.inPages.add(from);
      b.inCount++;
      if (nf) b.nofollowIn++;
      if (r.anchor) b.anchors.push(String(r.anchor).trim());
      const ek = from + '>' + to;
      if (!seen.has(ek)) {
        seen.add(ek);
        edges.push({ from, to, nofollow: nf, status: r.status, pos: r.linkPos || '' });
      }
    }
  // PageRank-style internal link score (20 iterations, damping 0.85), scaled 0–100
  const keys = [...nodes.keys()],
    N = keys.length || 1,
    pr = new Map(keys.map(k => [k, 1 / N]));
  for (let it = 0; it < 20; it++) {
    const next = new Map(keys.map(k => [k, (1 - 0.85) / N]));
    let dangling = 0;
    for (const k of keys) {
      const n = nodes.get(k),
        outs = [...n.out];
      if (!outs.length) {
        dangling += pr.get(k);
        continue;
      }
      const share = pr.get(k) / outs.length;
      for (const o of outs) next.set(o, next.get(o) + 0.85 * share);
    }
    for (const k of keys) next.set(k, next.get(k) + (0.85 * dangling) / N);
    for (const k of keys) pr.set(k, next.get(k));
  }
  const maxPr = Math.max(...pr.values(), 1e-9);
  for (const k of keys) nodes.get(k).score = Math.round(Math.sqrt(pr.get(k) / maxPr) * 100);
  // click depth from the homepage (or the best-linked page)
  const start = nodes.has('/') ? '/' : keys.sort((a, b) => nodes.get(b).inPages.size - nodes.get(a).inPages.size)[0];
  const depth = new Map([[start, 0]]),
    queue = [start];
  while (queue.length) {
    const k = queue.shift();
    for (const o of nodes.get(k)?.out || [])
      if (!depth.has(o)) {
        depth.set(o, depth.get(k) + 1);
        queue.push(o);
      }
  }
  for (const k of keys) nodes.get(k).depth = depth.has(k) ? depth.get(k) : null;
  S.graphMemo = { sig, host, nodes, edges, external, nofollow, broken, start };
  return S.graphMemo;
}

export const GENERIC_ANCHOR =
  /^(click here|here|read more|learn more|more|this|link|this page|website|continue|go|see more|details)$/i;

export function hubSpokeCheck(g) {
  const url = p => {
    const u = pageUrl(p);
    return u ? pathKey(u) : '';
  };
  const has = (a, b) => a && b && g.nodes.get(a)?.out.has(b);
  const out = [];
  for (const P of pillarsOf(S.map)) {
    const pillar = url(P);
    for (const c of P.clusters) {
      const cu = url(c);
      const need = [];
      if (cu && pillar) {
        if (!has(cu, pillar)) need.push({ from: c, to: P, why: 'cluster → pillar' });
        if (!has(pillar, cu)) need.push({ from: P, to: c, why: 'pillar → cluster' });
      }
      const eff = topicParents(c);
      for (const t of c.topics) {
        const tu = url(t);
        if (!tu) continue;
        // a sub-page hangs off its parent topic, a topic off the cluster page
        const pid = eff.get(t) || '',
          up = (pid && c.topics.find(x => x.id === pid)) || c,
          uu = url(up),
          sub = up !== c;
        if (uu && !has(tu, uu)) need.push({ from: t, to: up, why: sub ? 'sub-page → its parent topic' : 'topic → its cluster page' });
        if (uu && !has(uu, tu)) need.push({ from: up, to: t, why: sub ? 'parent topic → sub-page' : 'cluster page → topic' });
        const sibs = c.topics.filter(x => x !== t && (eff.get(x) || '') === pid && url(x));
        if (sibs.length && !sibs.some(x => has(tu, url(x))))
          need.push({ from: t, to: sibs[0], why: 'topic → at least one sibling topic' });
      }
      out.push({ c, pillar: P, need, mapped: [c, ...c.topics].filter(url).length });
    }
  }
  return out;
}

export function linkOpportunities(g, rows) {
  const ops = [];
  for (const e of pages()) {
    const u = pageUrl(e.page),
      kw = (e.page.brief['Primary keyword'] || '').trim();
    if (!u || !kw) continue;
    const target = pathKey(u),
      kt = tokensOf(kw);
    if (!kt.size) continue;
    for (const r of rows) {
      if (r.key === target || g.nodes.get(r.key)?.out.has(target) || Number(r.status) >= 300) continue;
      const text = [r.title, r.h1, r.topQuery, ...(r.top || []).slice(0, 5).map(x => x[0])].filter(Boolean).join(' ');
      const rt = tokensOf(text),
        hit = [...kt].filter(w => rt.has(w)).length;
      if (hit >= Math.max(1, Math.ceil(kt.size * 0.6)))
        ops.push({ fromKey: r.key, fromTitle: r.title || r.key, to: e.page, anchor: kw, score: hit / kt.size });
    }
  }
  return ops.sort((a, b) => b.score - a.score).slice(0, 60);
}
