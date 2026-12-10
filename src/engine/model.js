import { S } from './state.js';
import { PLAN_FIELDS, ensurePlan } from './constants.js';
import { fixOutline } from './outline.js';
import { uid } from './utils.js';

export function starter() {
  return {
    pillar: 'Complete Guide to SEO',
    clusters: [
      { name: 'Keyword Research', topics: ['Keyword research for beginners', 'Keyword difficulty explained'] },
      { name: 'Technical SEO', topics: ['Technical SEO audit checklist'] },
      { name: 'On-Page SEO', topics: ['Internal linking strategy'] },
      { name: 'Link Building', topics: [] },
      { name: 'SEO Tools', topics: [] }
    ]
  };
}

export const valid = s =>
  typeof s?.pillar === 'string' &&
  Array.isArray(s.clusters) &&
  s.clusters.every(c => typeof c?.name === 'string' && Array.isArray(c.topics));

// A map holds one or more pillars. The map object itself is the first pillar (its name is `pillar`, its id
// 'pillar'); more pillars sit in `m.pillars`, each with its own `name` and `clusters`.
export const pillarsOf = m => [m, ...(m?.pillars || [])];
export const clustersOf = m => pillarsOf(m).flatMap(P => P.clusters || []);
export const pillarOfCluster = (m, c) => pillarsOf(m).find(P => (P.clusters || []).includes(c)) || m;

// Inside a cluster a topic can sit under another topic of the same cluster (a sub-page), at any depth.
// A parent counts only when it is in the same cluster and following the parents never loops.
/** Map of each topic in the cluster → the id of the topic it sits under ('' at the top of the cluster). */
export function topicParents(c) {
  const byId = new Map(c.topics.map(x => [x.id, x])),
    eff = new Map();
  for (const t of c.topics) {
    let ok = !!t.parentId && t.parentId !== t.id && byId.has(t.parentId);
    if (ok) {
      const seen = new Set([t.id]);
      for (let p = byId.get(t.parentId); p; p = p.parentId ? byId.get(p.parentId) : null) {
        if (seen.has(p.id)) {
          ok = false;
          break;
        }
        seen.add(p.id);
      }
    }
    eff.set(t, ok ? t.parentId : '');
  }
  return eff;
}
export const topicParentId = (c, t) => topicParents(c).get(t) || '';
/** The topics directly under `t` (or at the top of the cluster when `t` is empty), in their saved order. */
export function topicKids(c, t) {
  const eff = topicParents(c),
    id = t ? t.id : '';
  return c.topics.filter(x => eff.get(x) === id);
}
export function topicDescendants(c, t) {
  const eff = topicParents(c),
    out = [];
  const walk = id => c.topics.filter(x => eff.get(x) === id).forEach(k => (out.push(k), walk(k.id)));
  walk(t.id);
  return out;
}

export function pagesOf(m) {
  const list = [];
  for (const P of pillarsOf(m)) {
    list.push({ page: P, type: 'Pillar', chain: [P] });
    for (const c of P.clusters) {
      list.push({ page: c, type: 'Cluster', cluster: c, parent: P, chain: [P, c] });
      const eff = topicParents(c),
        kids = new Map();
      for (const t of c.topics) {
        const k = eff.get(t);
        if (!kids.has(k)) kids.set(k, []);
        kids.get(k).push(t);
      }
      const walk = (id, chain, depth) => {
        for (const t of kids.get(id) || []) {
          const ch = [...chain, t];
          list.push({ page: t, type: 'Supporting topic', cluster: c, parent: chain[chain.length - 1], chain: ch, depth });
          walk(t.id, ch, depth + 1);
        }
      };
      walk('', [P, c], 0);
    }
  }
  // website pages (home, money, location, resource…): any depth via parentId
  const sp = m.sitePages || [],
    byId2 = new Map(sp.map(x => [x.id, x]));
  const walk = (parentId, chain) => {
    for (const x of sp)
      if ((x.parentId || '') === parentId && !chain.includes(x)) {
        const ch = [...chain, x];
        list.push({ page: x, type: 'Site page', parent: chain[chain.length - 1] || null, chain: ch });
        walk(x.id, ch);
      }
  };
  walk('', []);
  for (const x of sp)
    if (x.parentId && !byId2.has(x.parentId)) {
      x.parentId = '';
    }
  return list;
}

export const pages = () => pagesOf(S.map);

export function ensurePage(p) {
  if (!p.meta || typeof p.meta !== 'object') p.meta = {};
  p.meta.status ||= 'Idea';
  if (!p.brief || typeof p.brief !== 'object') p.brief = {};
  for (const k of Object.keys(p.brief))
    if (k !== 'outline' && typeof p.brief[k] !== 'string') p.brief[k] = String(p.brief[k] ?? '');
  ensurePlan(p, PLAN_FIELDS);
  return p;
}

function fixClusters(P) {
  P.clusters = (Array.isArray(P.clusters) ? P.clusters : []).filter(c => c && typeof c === 'object');
  for (const c of P.clusters) {
    c.id ||= uid();
    c.name = String(c.name ?? '');
    c.topics = (Array.isArray(c.topics) ? c.topics : [])
      .map(t => (typeof t === 'string' ? { name: t } : t))
      .filter(t => t && typeof t === 'object');
    for (const t of c.topics) {
      t.id ||= uid();
      t.name = String(t.name ?? '');
      t.parentId = String(t.parentId ?? '');
    }
    // one pass in saved order clears a parent that is missing or would loop
    for (const t of c.topics) t.parentId = topicParentId(c, t);
  }
}

export function migrate(m) {
  m.id = 'pillar';
  m.pillar = String(m.pillar ?? '');
  fixClusters(m);
  m.pillars = (Array.isArray(m.pillars) ? m.pillars : []).filter(P => P && typeof P === 'object');
  for (const P of m.pillars) {
    P.id = P.id && P.id !== 'pillar' ? P.id : uid();
    P.name = String(P.name ?? '');
    delete P.pillars;
    fixClusters(P);
  }
  m.sitePages = (Array.isArray(m.sitePages) ? m.sitePages : []).filter(x => x && typeof x === 'object');
  for (const x of m.sitePages) {
    x.id ||= uid();
    x.name = String(x.name ?? '');
    x.parentId = String(x.parentId ?? '');
  }
  if (m.taxonomy && typeof m.taxonomy === 'object') {
    m.taxonomy.categories = Array.isArray(m.taxonomy.categories) ? m.taxonomy.categories : [];
    m.taxonomy.tags = Array.isArray(m.taxonomy.tags) ? m.taxonomy.tags : [];
    m.taxonomy.base ||= '/blog/%postname%';
  }
  pagesOf(m).forEach(e => {
    ensurePage(e.page);
    if (e.page.brief.outline) fixOutline(e.page.brief.outline);
  });
  return m;
}

export const newPillar = name => ensurePage({ id: uid(), name, clusters: [] });

export const newCluster = name => ensurePage({ id: uid(), name, topics: [] });

export const newTopic = (name, parentId = '') => ensurePage({ id: uid(), name, parentId });

export const WS_KEY = 'seo-planner-workspace-v2';

export const blankMap = () => ({ pillar: '', clusters: [] });

export function newProject(name, m) {
  return {
    id: uid(),
    name,
    createdAt: new Date().toISOString(),
    map: migrate(m || blankMap()),
    datasets: [],
    tracking: { tracked: [], gscSite: '', ga4Property: '', range: '28', compare: 'previous' }
  };
}

export function newClient(name, niche = '', website = '') {
  return { id: uid(), name, niche, website, projects: [] };
}

export function findProject(w, pid) {
  for (const c of w.clients) for (const p of c.projects) if (p.id === pid) return { client: c, project: p };
  return null;
}

export function fixWorkspace(w) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.clients)) return null;
  w.version = 2;
  if (!w.settings || typeof w.settings !== 'object') w.settings = {};
  w.clients = w.clients.filter(c => c && typeof c === 'object' && Array.isArray(c.projects));
  for (const c of w.clients) {
    c.id ||= uid();
    for (const k of ['name', 'niche', 'website']) c[k] = String(c[k] ?? '');
    c.projects = c.projects.filter(p => p && valid(p.map));
    for (const p of c.projects) {
      p.id ||= uid();
      p.name = String(p.name ?? 'Project');
      p.map = migrate(p.map);
      p.datasets = Array.isArray(p.datasets)
        ? p.datasets.filter(d => d && Array.isArray(d.rows) && Array.isArray(d.cols))
        : [];
      p.tracking = {
        tracked: [],
        gscSite: '',
        ga4Property: '',
        range: '28',
        compare: 'previous',
        ...(p.tracking && typeof p.tracking === 'object' ? p.tracking : {})
      };
      if (!Array.isArray(p.tracking.tracked)) p.tracking.tracked = [];
    }
  }
  if (!w.clients.length) return null;
  if (!w.clients.some(c => c.projects.length)) w.clients[0].projects.push(newProject('Main project'));
  if (!w.current || !findProject(w, w.current.project)) {
    const c = w.clients.find(x => x.projects.length);
    w.current = { client: c.id, project: c.projects[0].id };
  }
  return w;
}

export function cur() {
  let f = findProject(S.ws, S.ws.current?.project);
  if (!f) {
    let c = S.ws.clients.find(x => x.projects.length);
    if (!c) {
      c = S.ws.clients[0] || (S.ws.clients[0] = newClient('My client'));
      c.projects.push(newProject('Main project'));
    }
    S.ws.current = { client: c.id, project: c.projects[0].id };
    f = { client: c, project: c.projects[0] };
  }
  return f;
}

export const proj = () => cur().project;
