import { S } from './state.js';
import { dsRows } from './datasets.js';
import { clustersOf, cur, pages, proj } from './model.js';
import { perfIndex } from './performance.js';
import { audit, classifyIntent, keywordIndex, pageUrl, parseVolume } from './seo.js';
import { tokensOf } from './site.js';
import { filledRows, hostOf, normalize, pathKey } from './utils.js';

export const serpUrlKey = u =>
  String(u || '')
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

export const siteHostOf = () => hostOf(S.map.brief['Site origin'] || cur().client.website || '') || '';

export function serpIndex() {
  const p = proj(),
    idx = new Map();
  for (const d of p.datasets) {
    if (d.kind !== 'serp') continue;
    for (const r of dsRows(d)) {
      const k = normalize(r.query);
      if (!k || !r.page) continue;
      const e = idx.get(k) || {
        keyword: r.query,
        results: [],
        features: [],
        paa: [],
        source: d.source,
        fetchedAt: d.importedAt.slice(0, 10)
      };
      if (!e.results.some(x => serpUrlKey(x.url) === serpUrlKey(r.page)))
        e.results.push({ position: Number(r.position) || e.results.length + 1, url: r.page, title: r.title || '' });
      idx.set(k, e);
    }
  }
  for (const [k, e] of Object.entries(p.serps || {})) idx.set(k, e);
  for (const e of idx.values()) e.results.sort((a, b) => a.position - b.position);
  return idx;
}

export function keywordPool(src) {
  const p = proj(),
    out = new Map();
  const add = (kw, vol, kd, extra = {}) => {
    const k = normalize(kw);
    if (!k) return;
    const cur0 = out.get(k);
    if (!cur0)
      out.set(k, {
        keyword: String(kw).trim(),
        volume: Number(vol) || 0,
        kd: kd === '' || kd == null ? '' : Number(kd),
        ...extra
      });
    else {
      cur0.volume = Math.max(cur0.volume, Number(vol) || 0);
      if (cur0.kd === '' && kd !== '' && kd != null) cur0.kd = Number(kd);
    }
  };
  if (src.type === 'paste')
    for (const line of src.text.split(/\r?\n/)) {
      const m = line.split(/\t|,(?=\s*[\d.,]+\s*[kK]?\s*$)/);
      if (m[0].trim()) add(m[0].trim(), parseVolume(m[1] || ''), '');
    }
  else if (src.type === 'map')
    for (const e of pages()) {
      add(e.page.brief['Primary keyword'], '', '');
      for (const r of filledRows(e.page, 'keywords')) add(r[0], r[1], '');
    }
  else if (src.type === 'dataset') {
    const d = p.datasets.find(x => x.id === src.id);
    for (const r of d ? dsRows(d) : [])
      if (r.query || r.question) add(r.query || r.question, r.volume ?? r.impressions ?? '', r.difficulty ?? '');
  }
  // fill missing volume / difficulty from any keyword dataset
  const vols = new Map();
  for (const d of p.datasets)
    if (d.kind === 'keywords')
      for (const r of dsRows(d)) {
        const k = normalize(r.query);
        if (k && (r.volume || r.difficulty !== '')) vols.set(k, { v: r.volume, kd: r.difficulty });
      }
  for (const [k, e] of out) {
    const x = vols.get(k);
    if (x) {
      if (!e.volume && x.v) e.volume = Number(x.v) || 0;
      if (e.kd === '' && x.kd !== '' && x.kd != null) e.kd = Number(x.kd);
    }
  }
  return [...out.values()];
}

export function clusterBySerp(pool, serps, { n = 3, mode = 'soft', depth = 10 }) {
  const withSerp = pool
    .filter(k => serps.get(normalize(k.keyword))?.results.length)
    .sort((a, b) => b.volume - a.volume);
  const urls = new Map(
    withSerp.map(k => [
      k,
      new Set(
        serps
          .get(normalize(k.keyword))
          .results.slice(0, depth)
          .map(r => serpUrlKey(r.url))
      )
    ])
  );
  const shared = (a, b) => {
    let c = 0;
    for (const u of urls.get(a)) if (urls.get(b).has(u)) c++;
    return c;
  };
  const left = new Set(withSerp),
    clusters = [];
  for (const head of withSerp) {
    if (!left.has(head)) continue;
    left.delete(head);
    const members = [head];
    for (const k of withSerp) {
      if (!left.has(k)) continue;
      const ok = mode === 'hard' ? members.every(m => shared(m, k) >= n) : shared(head, k) >= n;
      if (ok) {
        members.push(k);
        left.delete(k);
      }
    }
    clusters.push(members);
  }
  return { clusters, noSerp: pool.filter(k => !serps.get(normalize(k.keyword))?.results.length) };
}

export function describeCluster(members, serps) {
  const host = siteHostOf(),
    head = members[0];
  const intents = members.map(m => classifyIntent(m.keyword)),
    counts = intents.reduce((m, i) => ((m[i] = (m[i] || 0) + 1), m), {});
  const intent = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const vol = members.reduce((s, m) => s + (m.volume || 0), 0),
    kds = members.map(m => m.kd).filter(x => x !== '' && x != null);
  const own = [],
    domains = new Map(),
    features = new Set();
  let ai = 0;
  for (const m of members) {
    const sp = serps.get(normalize(m.keyword));
    (sp.features || []).forEach(f => features.add(f));
    if (sp.ai) ai++;
    for (const r of sp.results.slice(0, 10)) {
      const d = hostOf(r.url);
      if (host && d === host) own.push({ keyword: m.keyword, position: r.position, url: r.url });
      else if (d) domains.set(d, (domains.get(d) || 0) + 1);
    }
  }
  const ownUrls = [...new Set(own.map(o => serpUrlKey(o.url)))];
  const best = own.sort((a, b) => a.position - b.position)[0];
  return {
    head,
    members,
    intent,
    mixed: Object.keys(counts).length > 1 && Object.values(counts).every(c => c < members.length * 0.8),
    vol,
    kd: kds.length ? Math.round(kds.reduce((a, b) => a + b, 0) / kds.length) : '',
    ranking: best || null,
    cannibal: ownUrls.length > 1 ? ownUrls : null,
    competitors: [...domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    features: [...features],
    ai
  };
}

export function priorityScore(c) {
  const w = { Transactional: 1.3, Commercial: 1.2, Informational: 1, Navigational: 0.5 }[c.intent] || 1;
  const kd = c.kd === '' ? 40 : c.kd;
  const striking =
    c.ranking && c.ranking.position >= 4 && c.ranking.position <= 20
      ? 1.35
      : c.ranking && c.ranking.position <= 3
        ? 0.7
        : 1;
  return Math.max(c.vol, 10) * w * (1 - (kd / 100) * 0.7) * striking;
}

export function groupClusters(cs, threshold = 0.3) {
  const raw = cs.map(c => tokensOf(c.members.map(m => m.keyword).join(' ')));
  const df = new Map();
  raw.forEach(t => t.forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const common = new Set([...df.entries()].filter(([, n]) => cs.length >= 4 && n > cs.length * 0.35).map(([w]) => w));
  const tok = raw.map(t => {
    const f = new Set([...t].filter(w => !common.has(w)));
    return f.size ? f : t;
  });
  const groups = [];
  cs.forEach((c, i) => {
    let best = null;
    for (const g of groups) {
      const inter = [...tok[i]].filter(w => g.tokens.has(w)).length;
      const sim = inter / Math.min(tok[i].size || 1, g.tokens.size || 1);
      if (sim >= threshold && (!best || sim > best.sim)) best = { g, sim };
    }
    if (best) {
      best.g.items.push(c);
      tok[i].forEach(w => best.g.tokens.add(w));
    } else groups.push({ items: [c], tokens: new Set(tok[i]) });
  });
  for (const g of groups) {
    const freq = new Map();
    for (const c of g.items)
      for (const w of tokensOf(c.members.map(m => m.keyword).join(' ')))
        if (!common.has(w)) freq.set(w, (freq.get(w) || 0) + c.vol + 1);
    const top = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(x => x[0]);
    // name the group after a real search term: the biggest short one, else the biggest
    const byVol = g.items.slice().sort((a, b) => b.vol - a.vol);
    const lead = byVol.find(c => c.head.keyword.trim().split(/\s+/).length <= 4) || byVol[0];
    const kw = lead.head.keyword.trim() || top.join(' ');
    g.name = kw.charAt(0).toUpperCase() + kw.slice(1);
  }
  return groups.sort((a, b) => b.items.reduce((s, c) => s + c.vol, 0) - a.items.reduce((s, c) => s + c.vol, 0));
}

export function topicAuthority(c, idx) {
  const pageList = [c, ...c.topics],
    pi = perfIndex();
  const published = pageList.filter(p => p.meta.status === 'Published').length;
  const entries = pages().filter(e => pageList.includes(e.page));
  const quality = entries.length ? entries.reduce((s, e) => s + audit(e, idx).score, 0) / entries.length : 0;
  let vis = 0;
  for (const p of pageList) {
    const u = pageUrl(p),
      x = u && pi.a?.pages.get(pathKey(u));
    if (x && x.position !== '') vis += Math.max(0, (25 - x.position) / 25);
  }
  return Math.round(
    Math.min(1, published / Math.max(5, pageList.length)) * 35 +
      quality * 0.25 +
      Math.min(1, vis / Math.max(3, pageList.length)) * 40
  );
}

export function siteAuthority() {
  const idx = keywordIndex(pages());
  const a = clustersOf(S.map).map(c => topicAuthority(c, idx));
  return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
}
