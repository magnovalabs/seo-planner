import { S } from './state.js';
import { EXPECTED_CTR, dsRows } from './datasets.js';
import { pages, proj } from './model.js';
import { pageUrl } from './seo.js';
import { PAGE_TYPE_COLORS, pageTypeOf, siteInventory } from './site.js';
import { nameOf, normalize, pathKey } from './utils.js';

export function perfPeriods(kind = 'performance') {
  const groups = new Map();
  for (const d of proj().datasets) {
    if (d.kind !== kind || d.role === 'history') continue;
    const key = d.start && d.end ? d.start + '|' + d.end : 'ds:' + d.id;
    if (!groups.has(key)) groups.set(key, { key, start: d.start, end: d.end, sets: [] });
    groups.get(key).sets.push(d);
  }
  return [...groups.values()].sort((a, b) => (b.end || '').localeCompare(a.end || ''));
}

export const periodLabel = g =>
  (g.start ? `${g.start} → ${g.end}` : g.sets[0].name) + ' · ' + [...new Set(g.sets.map(s => s.source))].join(', ');

export const periodRows = g => (g ? g.sets.flatMap(dsRows) : []);

export function splitRows(rows) {
  return {
    daily: rows.filter(r => r.date && !r.query && !r.page),
    page: rows.filter(r => r.page && !r.query && !r.date),
    query: rows.filter(r => r.query && !r.page && !r.date),
    qp: rows.filter(r => r.query && r.page && !r.date)
  };
}

export function summarise(rows) {
  let clicks = 0,
    impressions = 0,
    pw = 0,
    w = 0;
  for (const r of rows) {
    const c = Number(r.clicks) || 0,
      i = Number(r.impressions) || 0;
    clicks += c;
    impressions += i;
    if (r.position !== '' && r.position != null) {
      pw += Number(r.position) * (i || 1);
      w += i || 1;
    }
  }
  return { clicks, impressions, ctr: impressions ? (clicks / impressions) * 100 : '', position: w ? pw / w : '' };
}

export function agg(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = key === 'page' ? pathKey(r.page) : normalize(r[key]);
    if (!k) continue;
    let a = m.get(k);
    if (!a) m.set(k, (a = { key: k, label: r[key], rows: [], sub: new Map() }));
    a.rows.push(r);
    const subKey = key === 'page' ? r.query : r.page;
    if (subKey) {
      if (!a.sub.has(subKey)) a.sub.set(subKey, []);
      a.sub.get(subKey).push(r);
    }
  }
  for (const a of m.values()) Object.assign(a, summarise(a.rows));
  return m;
}

export function perfIndex() {
  const p = proj(),
    t = p.tracking,
    periods = perfPeriods();
  const A = periods.find(g => g.key === t.a) || periods[0] || null;
  const B = t.b === 'none' ? null : periods.find(g => g.key === t.b) || periods.find(g => g !== A) || null;
  const sig = [p.id, A?.key, B?.key, p.datasets.map(d => d.id + d.rows.length).join()].join('|');
  if (S.perfMemo?.sig === sig) return S.perfMemo;
  const build = g => {
    const s = splitRows(periodRows(g));
    // Daily rows only give true totals if they cover (almost) the whole period; otherwise use the pages export.
    const days = g.start && g.end ? (Date.parse(g.end) - Date.parse(g.start)) / 864e5 + 1 : 0;
    const dailyFull = s.daily.length && (!days || new Set(s.daily.map(r => r.date)).size >= days * 0.8);
    return {
      pages: agg(s.page.length ? s.page : s.qp, 'page'),
      queries: agg(s.query.length ? s.query : s.qp, 'query'),
      qpByQuery: agg(s.qp, 'query'),
      qpByPage: agg(s.qp, 'page'),
      totals: summarise(
        dailyFull
          ? s.daily
          : s.page.length
            ? s.page
            : s.daily.length && !s.query.length && !s.qp.length
              ? s.daily
              : s.query.length
                ? s.query
                : s.qp
      ),
      daily: s.daily.slice().sort((x, y) => x.date.localeCompare(y.date))
    };
  };
  const gaPeriods = perfPeriods('analytics');
  const gaA = gaPeriods.find(g => g.key === A?.key) || gaPeriods[0] || null;
  const gaB = gaPeriods.find(g => g.key === B?.key) || gaPeriods.find(g => g !== gaA) || null;
  const gaBuild = g => {
    const m = new Map();
    for (const r of periodRows(g)) {
      const k = pathKey(r.page);
      if (!k) continue;
      const a = m.get(k) || { sessions: 0, users: 0, conversions: 0, ew: 0 };
      a.sessions += Number(r.sessions) || 0;
      a.users += Number(r.users) || 0;
      a.conversions += Number(r.conversions) || 0;
      a.ew += (Number(r.engagement) || 0) * (Number(r.sessions) || 0);
      m.set(k, a);
    }
    const tot = { sessions: 0, users: 0, conversions: 0, ew: 0 };
    for (const a of m.values()) {
      a.engagement = a.sessions ? a.ew / a.sessions : '';
      tot.sessions += a.sessions;
      tot.users += a.users;
      tot.conversions += a.conversions;
      tot.ew += a.ew;
    }
    tot.engagement = tot.sessions ? tot.ew / tot.sessions : '';
    return { pages: m, totals: tot };
  };
  S.perfMemo = {
    sig,
    periods,
    A,
    B,
    a: A ? build(A) : null,
    b: B ? build(B) : null,
    gaA,
    gaB,
    ga: gaA ? gaBuild(gaA) : null,
    gb: gaB ? gaBuild(gaB) : null
  };
  return S.perfMemo;
}

export function mapPagesByPath() {
  const m = new Map();
  for (const e of pages()) {
    const u = pageUrl(e.page);
    if (u) m.set(pathKey(u), e);
  }
  return m;
}

export function keywordHistory(q) {
  const k = normalize(q),
    pts = new Map();
  const put = (date, rows) => {
    const s = summarise(rows);
    if (s.position !== '') pts.set(date, s);
  };
  const sets = proj().datasets.filter(d => d.kind === 'performance');
  for (const d of sets) {
    const rows = dsRows(d).filter(r => normalize(r.query) === k && !r.date);
    if (rows.length && d.end) put(d.end, rows);
  }
  for (const d of sets) {
    const by = new Map();
    for (const r of dsRows(d))
      if (r.date && normalize(r.query) === k) {
        if (!by.has(r.date)) by.set(r.date, []);
        by.get(r.date).push(r);
      }
    for (const [date, rows] of by) put(date, rows);
  }
  return [...pts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, s]) => ({ date, ...s }));
}

export function refreshQueue(pi) {
  const inv = proj().datasets.some(d => d.kind === 'inventory') ? siteInventory() : new Map();
  const out = [];
  for (const e of pages()) {
    const u = pageUrl(e.page);
    if (!u) continue;
    const k = pathKey(u),
      x = pi.a?.pages.get(k),
      y = pi.b?.pages.get(k);
    const last = e.page.meta.updated || e.page.meta.contentUpdated || inv.get(k)?.lastmod || '';
    const age = last ? Math.round((Date.now() - Date.parse(last)) / 864e5) : null;
    const declining = x && y && y.clicks >= 10 && x.clicks < y.clicks * 0.8;
    if ((age != null && age > 365 && x?.impressions) || declining) out.push({ e, age, last, x, y, declining });
  }
  return out.sort((a, b) => (b.x?.impressions || 0) - (a.x?.impressions || 0));
}

export const TT_MODES = [
  ['cluster', 'By topic cluster'],
  ['section', 'By website section'],
  ['type', 'By page type'],
  ['category', 'By blog category'],
  ['location', 'By location']
];

export function trackKeyOf(e) {
  const u = pageUrl(e.page);
  if (u) return pathKey(u);
  return pageTypeOf(e) === 'Home' ? '/' : '';
}

export function topicTrackGroups(mode) {
  const all = pages(),
    groups = new Map();
  const put = (id, label, e, color) => {
    if (!groups.has(id)) groups.set(id, { id, label, color, members: [] });
    groups.get(id).members.push(e);
  };
  for (const e of all) {
    if (mode === 'cluster') {
      if (e.type === 'Pillar') put(e.page.id, 'Pillar page: ' + nameOf(e.page), e, PAGE_TYPE_COLORS['Pillar page']);
      else if (e.cluster) put(e.cluster.id, nameOf(e.cluster), e, PAGE_TYPE_COLORS['Cluster page']);
      else put('site', 'Website pages (not in a cluster)', e, '#64748b');
    } else if (mode === 'section') {
      if (e.type === 'Site page') {
        const top = e.chain[0];
        put(
          top.id,
          nameOf(top) + (e.chain.length > 1 || all.some(x => x.parent === top) ? ' section' : ''),
          e,
          PAGE_TYPE_COLORS[pageTypeOf({ page: top, type: 'Site page' })]
        );
      } else put('blog', 'Blog / topic clusters', e, PAGE_TYPE_COLORS['Pillar page']);
    } else if (mode === 'type') put(pageTypeOf(e), pageTypeOf(e), e, PAGE_TYPE_COLORS[pageTypeOf(e)]);
    else if (mode === 'category') {
      const cats = e.page.meta.cats || [];
      if (!cats.length) continue;
      for (const id of cats) {
        const c = (S.map.taxonomy?.categories || []).find(x => x.id === id);
        if (c) put(c.id, c.name, e, '#7c3aed');
      }
    } else if (mode === 'location') {
      const loc = (e.page.meta.location || '').trim();
      if (loc) put(normalize(loc), loc, e, PAGE_TYPE_COLORS['Location page']);
    }
  }
  return [...groups.values()];
}

export function topicTrackStats(g, pi) {
  const a = pi.a,
    b = pi.b,
    qa = new Map(),
    qb = new Map();
  let withUrl = 0,
    withData = 0;
  const pageRows = g.members.map(e => {
    const k = trackKeyOf(e),
      x = k ? a?.pages.get(k) : null,
      y = k && b ? b.pages.get(k) : null;
    if (k) withUrl++;
    if (x) withData++;
    const subA = k ? a?.qpByPage.get(k)?.sub : null,
      subB = k && b ? b.qpByPage.get(k)?.sub : null;
    if (subA)
      for (const [q, rs] of subA) {
        const nq = normalize(q);
        if (!qa.has(nq)) qa.set(nq, []);
        qa.get(nq).push(...rs);
      }
    if (subB)
      for (const [q, rs] of subB) {
        const nq = normalize(q);
        if (!qb.has(nq)) qb.set(nq, []);
        qb.get(nq).push(...rs);
      }
    const kw = (e.page.brief['Primary keyword'] || '').trim();
    let kwPos = '',
      kwPrev = '';
    if (kw && subA) {
      const hit = [...subA.entries()].find(([q]) => normalize(q) === normalize(kw));
      if (hit) kwPos = summarise(hit[1]).position;
    }
    if (kw && kwPos === '' && a) {
      const hq = a.queries.get(normalize(kw));
      if (hq) kwPos = hq.position;
    }
    if (kw && b) {
      const hit = subB && [...subB.entries()].find(([q]) => normalize(q) === normalize(kw));
      kwPrev = hit ? summarise(hit[1]).position : (b.queries.get(normalize(kw))?.position ?? '');
    }
    return { e, k, x, y, kw, kwPos, kwPrev, kwCount: subA ? subA.size : 0 };
  });
  const sum = rs =>
    summarise(rs.filter(Boolean).map(x => ({ clicks: x.clicks, impressions: x.impressions, position: x.position })));
  const A = sum(pageRows.map(r => r.x)),
    B = b ? sum(pageRows.map(r => r.y)) : null;
  const qs = [...qa.entries()].map(([q, rs]) => ({ q, ...summarise(rs) }));
  const qsb = new Map([...qb.entries()].map(([q, rs]) => [q, summarise(rs)]));
  const buckets = [0, 0, 0, 0];
  for (const q of qs) {
    if (q.position === '') continue;
    buckets[q.position <= 3.5 ? 0 : q.position <= 10.5 ? 1 : q.position <= 20.5 ? 2 : 3]++;
  }
  const top10b = [...qsb.values()].filter(x => x.position !== '' && x.position <= 10.5).length;
  const kwRows = pageRows.filter(r => r.kw),
    kwRanked = kwRows.filter(r => r.kwPos !== '');
  // visibility: impression-weighted expected CTR share across this group's queries (0–100)
  const vis = qs.length
    ? Math.round(
        (qs.reduce(
          (s, q) => s + (q.position === '' ? 0 : EXPECTED_CTR(q.position) * Math.log10(1 + q.impressions)),
          0
        ) /
          qs.reduce((s, q) => s + 28 * Math.log10(1 + q.impressions), 0)) *
          100
      )
    : 0;
  return {
    pageRows,
    A,
    B,
    qs,
    buckets,
    top10: buckets[0] + buckets[1],
    top10b,
    b: !!b,
    withUrl,
    withData,
    kwRows: kwRows.length,
    kwRanked: kwRanked.length,
    kwAvg: kwRanked.length ? kwRanked.reduce((s, r) => s + r.kwPos, 0) / kwRanked.length : '',
    vis
  };
}
