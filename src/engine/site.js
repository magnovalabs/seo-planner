import { S } from './state.js';
import { TERM_STOP } from './competitor.js';
import { STOP } from './constants.js';
import { dsRows } from './datasets.js';
import { decodeBytes, gunzipBytes, isZip, readFileText, unzip, zipEntryBytes } from './files.js';
import { cwvVerdict } from './google.js';
import { save } from './host.js';
import { linkGraph } from './links.js';
import { cur, ensurePage, pages, pillarsOf, proj } from './model.js';
import { makeNode } from './outline.js';
import { mapPagesByPath, perfIndex, summarise } from './performance.js';
import { pageUrl } from './seo.js';
import {
  countWords,
  escRe,
  filledRows,
  nameOf,
  normalize,
  pathKey,
  rawName,
  slugify,
  titleCase,
  today,
  uid,
  writingText
} from './utils.js';

export async function readSitemapFiles(files) {
  const out = [];
  for (const f of files) {
    if (isZip(f)) {
      for (const e of (await unzip(f)).filter(x => /\.(xml|txt|gz)$/i.test(x.name) && !/__MACOSX\//.test(x.name))) {
        let bytes = await zipEntryBytes(e);
        if (/\.gz$/i.test(e.name)) bytes = await gunzipBytes(bytes);
        out.push({ name: e.name.split('/').pop(), text: decodeBytes(bytes) });
      }
    } else if (/\.gz$/i.test(f.name))
      out.push({ name: f.name, text: decodeBytes(await gunzipBytes(new Uint8Array(await f.arrayBuffer()))) });
    else out.push({ name: f.name, text: await readFileText(f) });
  }
  return out;
}

export function parseSitemap(text) {
  const t = text.trim();
  if (/^<\?xml|<urlset|<sitemapindex/i.test(t)) {
    const doc = new DOMParser().parseFromString(t, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('This XML could not be read.');
    const first = (el, tag) => (el.getElementsByTagNameNS('*', tag)[0]?.textContent || '').trim();
    return {
      index: [...doc.getElementsByTagNameNS('*', 'sitemap')].map(s => first(s, 'loc')).filter(Boolean),
      urls: [...doc.getElementsByTagNameNS('*', 'url')]
        .map(u => ({ page: first(u, 'loc'), lastmod: first(u, 'lastmod').slice(0, 10) }))
        .filter(u => u.page)
    };
  }
  return {
    index: [],
    urls: t
      .split(/[\s,]+/)
      .filter(x => /^https?:\/\//i.test(x))
      .map(page => ({ page, lastmod: '' }))
  };
}

export const NON_HTML = /\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|mp3|docx?|xlsx?|pptx?|css|js|xml|ico|avif)(\?|$)/i;

export function siteInventory() {
  const m = new Map();
  for (const d of proj().datasets) {
    if (d.kind !== 'inventory') continue;
    for (const r of dsRows(d)) {
      const k = pathKey(r.page);
      if (!k) continue;
      const it = m.get(k) || { key: k, url: r.page, sources: new Set() };
      for (const [f, v] of Object.entries(r))
        if (v !== '' && v != null && (it[f] === undefined || it[f] === '')) it[f] = v;
      if (/^https?:/i.test(r.page) && !/^https?:/i.test(it.url)) it.url = r.page;
      it.sources.add(d.source);
      if (d.cols.includes('title')) it.crawled = true;
      m.set(k, it);
    }
  }
  const pi = perfIndex();
  for (const [k, x] of pi.a?.pages || [])
    if (!m.has(k)) m.set(k, { key: k, url: x.label, sources: new Set(['Search Console only']) });
  return m;
}

export const GENERIC_WORDS = new Set(
  'how what why when where which who best guide complete ultimate tips ways your you with for the and top new near free easy blog page home post article vs versus does can are is'.split(
    ' '
  )
);

export const urlWords = u => {
  const k = pathKey(u);
  const seg = k.split('/').filter(Boolean);
  return (seg[seg.length - 1] || '')
    .replace(/\.[a-z]+$/, '')
    .split(/[-_]+/)
    .filter(Boolean);
};

export const tokensOf = (...texts) =>
  new Set(
    texts
      .join(' ')
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter(w => !STOP.has(w) && !GENERIC_WORDS.has(w) && !/^\d+$/.test(w))
      .map(w => (w.length > 4 ? w.replace(/(?:ies|es|s)$/, m => (m === 'ies' ? 'y' : '')) : w)) || []
  );

export function siteRows() {
  const inv = siteInventory(),
    pi = perfIndex(),
    byPath = mapPagesByPath();
  const cannibal = new Map();
  for (const x of pi.a?.qpByQuery.values() || []) {
    const parts = [...x.sub.entries()]
      .map(([pg, rs]) => [pathKey(pg), summarise(rs)])
      .filter(([, s]) => s.impressions / (x.impressions || 1) >= 0.15);
    if (parts.length >= 2 && x.impressions >= 20)
      for (const [k] of parts) if (!cannibal.has(k)) cannibal.set(k, x.label);
  }
  const titles = new Map();
  for (const it of inv.values())
    if (it.title) titles.set(normalize(it.title), (titles.get(normalize(it.title)) || 0) + 1);
  return [...inv.values()].map(it => {
    const x = pi.a?.pages.get(it.key),
      y = pi.b?.pages.get(it.key),
      g = pi.ga?.pages.get(it.key);
    const top = [...(pi.a?.qpByPage.get(it.key)?.sub.entries() || [])]
      .map(([q, rs]) => [q, summarise(rs)])
      .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions);
    const r = {
      ...it,
      x,
      y,
      g,
      e: byPath.get(it.key),
      top,
      topQuery: top[0]?.[0] || '',
      cannibal: cannibal.get(it.key) || '',
      clicks: x?.clicks ?? '',
      impressions: x?.impressions ?? '',
      position: x?.position ?? '',
      words: it.words ?? '',
      dupTitle: it.title && titles.get(normalize(it.title)) > 1
    };
    const tech = [];
    const st = Number(it.status) || 0;
    if (st && st !== 200) tech.push(st >= 400 ? `${st} error` : `${st} redirect`);
    if (/non-?indexable|noindex/i.test(it.indexability || '')) tech.push('noindex');
    if (it.crawled) {
      if (!it.title) tech.push('missing title');
      if (!it.meta) tech.push('missing meta description');
      if (!it.h1) tech.push('missing H1');
    }
    if (r.dupTitle) tech.push('duplicate title');
    const g0 = linkGraph();
    if (g0 && it.key !== g0.start && !g0.nodes.get(it.key)?.inPages.size && !(st >= 300))
      tech.push('orphan (no internal links)');
    const ins = proj().inspections?.[it.key];
    if (ins?.verdict && ins.verdict !== 'PASS')
      tech.push('not indexed: ' + String(ins.coverage || ins.verdict).toLowerCase());
    const cw = proj().cwv?.[it.key];
    if (cw && cwvVerdict(cw) === 'poor') tech.push('poor Core Web Vitals');
    if (it.canonical && pathKey(it.canonical) !== it.key) tech.push('canonical points elsewhere');
    r.tech = tech;
    r.action = siteAction(r, !!pi.a);
    return r;
  });
}

export function siteAction(r, hasPerf) {
  const st = Number(r.status) || 0;
  if (st >= 400) return ['fix', `Broken (${st}): redirect it and remove it from the sitemap`];
  if (st >= 300) return ['fix', `Redirects (${st}): update internal links and the sitemap`];
  if (r.tech.includes('noindex')) return ['fix', 'Noindex: remove from the sitemap, or make it indexable'];
  if (r.cannibal) return ['merge', `Competes with another page for “${r.cannibal}”: merge or differentiate`];
  if (r.x && r.y && r.y.clicks >= 10 && r.x.clicks < r.y.clicks * 0.7)
    return ['refresh', `Clicks fell ${r.y.clicks} → ${r.x.clicks}: refresh and re-optimise`];
  if (r.x && r.x.position >= 4 && r.x.position <= 20 && r.x.impressions >= 100)
    return ['update', `Position ${r.x.position.toFixed(1)}: improve the content and internal links to reach the top 3`];
  if (hasPerf && (!r.x || !r.x.impressions))
    return Number(r.words) && r.words < 300
      ? ['prune', 'No search visibility and thin: prune, merge or noindex']
      : ['index', 'No search visibility: check indexing, internal links and search intent'];
  if (Number(r.words) && r.words < 300) return ['thin', 'Thin content (under 300 words): expand it'];
  if (r.x && r.x.position <= 3) return ['keep', 'Top 3: keep it fresh and protect it'];
  if (r.tech.length) return ['fix', 'On-page issues: ' + r.tech.join(', ')];
  return ['monitor', hasPerf ? 'Stable: monitor' : 'Add Search Console data to get a recommendation'];
}

export const ACTION_LABELS = {
  fix: ['Fix', 'error'],
  merge: ['Merge', 'error'],
  refresh: ['Refresh', 'warn'],
  update: ['Update', 'warn'],
  prune: ['Prune', 'error'],
  index: ['Check indexing', 'warn'],
  thin: ['Expand', 'warn'],
  keep: ['Keep', 'ok'],
  monitor: ['Monitor', 'info']
};

export function folderOf(path) {
  const seg = path.split('/').filter(Boolean);
  if (seg.length <= 1) return seg.length ? 'Top-level pages' : '';
  const f =
    /^(blog|articles?|news|resources|guides?|posts?|insights|learn|en|in|us|uk)$/i.test(seg[0]) && seg.length > 2
      ? seg[1]
      : seg[0];
  return titleCase(f.replace(/[-_]+/g, ' '));
}

export function groupPages(rows, mode) {
  const groups = new Map(),
    add = (name, r) => {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(r);
    };
  if (mode === 'folder') {
    for (const r of rows) add(folderOf(r.key) || 'Homepage', r);
    // a top-level page like /services belongs with the /services/... folder as its cluster page
    for (const r of (groups.get('Top-level pages') || []).slice()) {
      const name = titleCase(r.key.slice(1).replace(/[-_]+/g, ' '));
      if (groups.has(name)) {
        groups.get('Top-level pages').splice(groups.get('Top-level pages').indexOf(r), 1);
        groups.get(name).unshift(r);
      }
    }
    if (groups.get('Top-level pages')?.length === 0) groups.delete('Top-level pages');
    return groups;
  }
  const toks = new Map(rows.map(r => [r, tokensOf(urlWords(r.url).join(' '), r.title || '', r.h1 || '')]));
  const df = new Map();
  for (const t of toks.values()) for (const w of t) df.set(w, (df.get(w) || 0) + 1);
  const tooBroad = rows.length >= 6 ? rows.length * 0.5 : Infinity;
  const seeds = [...df.entries()]
    .filter(([, n]) => n >= 2 && n <= tooBroad)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  const left = new Set(rows);
  for (const [w] of seeds) {
    const members = [...left].filter(r => toks.get(r).has(w));
    if (members.length < 2) continue;
    // name: the most common two-word phrase with the seed, else the seed itself
    const bi = new Map();
    for (const r of members) {
      const ws2 = urlWords(r.url).map(x => x.toLowerCase());
      for (let i = 0; i < ws2.length - 1; i++) {
        const p = ws2[i] + ' ' + ws2[i + 1];
        if (p.includes(w) && !STOP.has(ws2[i]) && !STOP.has(ws2[i + 1])) bi.set(p, (bi.get(p) || 0) + 1);
      }
    }
    const best = [...bi.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
    let name = titleCase(best ? best[0] : w);
    while (groups.has(name)) name += ' ';
    members.forEach(r => {
      left.delete(r);
      add(name.trim(), r);
    });
  }
  for (const r of left) add(r.key === '/' ? 'Homepage' : 'Other pages', r);
  return groups;
}

export function pageNameFromRow(r) {
  const t = (r.h1 || r.title || '').trim().replace(/(\s*\|\s*|\s+[–—-]\s+)[^|–—]{2,40}$/, ''); // drop " | Brand" (not hyphens inside words)
  return t || titleCase(urlWords(r.url).join(' ')) || r.key;
}

export function liveToPage(p, r, { useGsc, addQueries, origin }) {
  const k = r.key,
    seg = k.split('/').filter(Boolean);
  Object.assign(p.brief, {
    'Parent path': seg.length > 1 ? '/' + seg.slice(0, -1).join('/') : '',
    'URL slug': seg[seg.length - 1] || '',
    'Canonical URL': /^https?:/i.test(r.url) ? r.url : origin ? origin + k : ''
  });
  if (r.title) p.brief['SEO title'] ||= r.title;
  if (r.meta) p.brief['Meta description'] ||= r.meta;
  if (r.h1) {
    p.brief.outline ??= makeNode(r.h1);
  }
  p.meta.status = Number(r.status) >= 400 ? 'Needs update' : 'Published';
  p.meta.source = [...r.sources][0] || 'Live site';
  const notes = [
    r.words ? `${r.words} words live` : '',
    r.lastmod ? `last modified ${r.lastmod}` : '',
    r.action ? 'Audit: ' + r.action[1] : ''
  ]
    .filter(Boolean)
    .join(' · ');
  if (notes)
    p.brief['Editorial review notes'] = [p.brief['Editorial review notes'], 'Live page: ' + notes]
      .filter(Boolean)
      .join('\n');
  const tag = 'Search Console · ' + today();
  if (useGsc && r.topQuery) p.brief['Primary keyword'] ||= r.topQuery;
  if (!p.brief['Primary keyword']) p.brief['Primary keyword'] = pageNameFromRow(r).toLowerCase().replace(/[?:!]/g, '');
  if (addQueries)
    for (const [q] of r.top.slice(0, 10))
      if (!p.plan.keywords.some(x => normalize(x[0]) === normalize(q))) p.plan.keywords.push([q, '', '', tag]);
}

export const PAGE_TYPES = [
  'Home',
  'Main page',
  'Money page (service)',
  'Product page',
  'Landing page',
  'Location page',
  'Resource / guide',
  'Tool / calculator',
  'Case study',
  'Pillar page',
  'Cluster page',
  'Blog post',
  'Category archive',
  'Tag archive',
  'Legal / policy',
  'Other'
];

export const PAGE_TYPE_COLORS = {
  Home: '#1e3a8a',
  'Main page': '#475569',
  'Money page (service)': '#15803d',
  'Product page': '#16a34a',
  'Landing page': '#0d9488',
  'Location page': '#c2410c',
  'Resource / guide': '#7c3aed',
  'Tool / calculator': '#9333ea',
  'Case study': '#a16207',
  'Pillar page': '#2549a5',
  'Cluster page': '#0f9d9a',
  'Blog post': '#6366f1',
  'Category archive': '#db2777',
  'Tag archive': '#f472b6',
  'Legal / policy': '#94a3b8',
  Other: '#9aa5b8'
};

export const SCHEMA_BY_TYPE = {
  Home: 'WebPage',
  'Main page': 'WebPage',
  'Money page (service)': 'Service',
  'Product page': 'Product',
  'Landing page': 'WebPage',
  'Location page': 'LocalBusiness',
  'Resource / guide': 'Article',
  'Tool / calculator': 'WebPage',
  'Case study': 'Article',
  'Pillar page': 'Article',
  'Cluster page': 'Article',
  'Blog post': 'BlogPosting',
  'Category archive': 'CollectionPage',
  'Tag archive': 'CollectionPage',
  'Legal / policy': 'WebPage'
};

export const MONEY_TYPES = new Set(['Money page (service)', 'Product page', 'Landing page', 'Location page']);

export function pageTypeOf(e) {
  return (
    e.page.meta.pageType ||
    (e.type === 'Pillar'
      ? 'Pillar page'
      : e.type === 'Cluster'
        ? 'Cluster page'
        : e.type === 'Supporting topic'
          ? 'Blog post'
          : 'Other')
  );
}

export function newSitePage(name, type, parentId = '') {
  const p = ensurePage({ id: uid(), name, parentId });
  p.meta.pageType = type;
  return p;
}

export const siteChildren = (m, id) => (m.sitePages || []).filter(x => (x.parentId || '') === (id || ''));

export function classifyUrl(path, title = '') {
  const k = String(path).toLowerCase(),
    t = String(title).toLowerCase();
  if (k === '/' || k === '') return 'Home';
  if (/\/(tag|tags)\//.test(k)) return 'Tag archive';
  if (/\/(category|categories|topics?)\//.test(k)) return 'Category archive';
  if (/(privacy|terms|cookie|disclaimer|refund|legal|gdpr)/.test(k)) return 'Legal / policy';
  if (/^\/(about|contact|team|careers|faq|reviews|testimonials|our-story)/.test(k)) return 'Main page';
  if (/\/(locations?|areas?|cities|near-me|service-areas?)\//.test(k) || /\b(in|near)\s+[A-Z]/.test(title))
    return 'Location page';
  if (/\/(products?|shop|store|item)\//.test(k)) return 'Product page';
  if (/\/(services?|solutions|treatments?|pricing|plans|book|hire)(\/|$)/.test(k)) return 'Money page (service)';
  if (/\/(lp|landing|offer|promo|get-started|demo)(\/|$)/.test(k)) return 'Landing page';
  if (/\/(case-stud(y|ies)|success-stories|portfolio|work)\//.test(k)) return 'Case study';
  if (/(calculator|tool|checker|generator|estimator|quiz)/.test(k)) return 'Tool / calculator';
  if (/\/(resources?|guides?|learn|library|ebooks?|templates?|glossary|downloads?)\//.test(k) || /\bguide\b/.test(t))
    return 'Resource / guide';
  if (/\/(blog|news|articles?|posts?|insights?)\//.test(k)) return 'Blog post';
  return 'Other';
}

export const SITE_TEMPLATES = {
  'Local business': [
    ['Home', 'Home'],
    ['About us', 'Main page'],
    ['Contact', 'Main page'],
    [
      'Services',
      'Money page (service)',
      [
        ['Service 1', 'Money page (service)'],
        ['Service 2', 'Money page (service)'],
        ['Service 3', 'Money page (service)']
      ]
    ],
    [
      'Locations',
      'Main page',
      [
        ['Location 1', 'Location page'],
        ['Location 2', 'Location page']
      ]
    ],
    ['Reviews', 'Main page'],
    ['FAQ', 'Main page'],
    [
      'Resources',
      'Resource / guide',
      [
        ['Cost guide', 'Resource / guide'],
        ['Price calculator', 'Tool / calculator']
      ]
    ],
    ['Privacy policy', 'Legal / policy']
  ],
  'SaaS / software': [
    ['Home', 'Home'],
    [
      'Features',
      'Money page (service)',
      [
        ['Feature 1', 'Money page (service)'],
        ['Feature 2', 'Money page (service)']
      ]
    ],
    ['Pricing', 'Money page (service)'],
    ['Integrations', 'Main page'],
    [
      'Use cases',
      'Landing page',
      [
        ['Use case 1', 'Landing page'],
        ['Use case 2', 'Landing page']
      ]
    ],
    ['Customers', 'Case study', [['Case study 1', 'Case study']]],
    [
      'Resources',
      'Resource / guide',
      [
        ['Guides', 'Resource / guide'],
        ['Templates', 'Resource / guide'],
        ['Free tool', 'Tool / calculator']
      ]
    ],
    ['Compare (vs competitors)', 'Landing page'],
    ['About', 'Main page'],
    ['Contact', 'Main page'],
    ['Terms', 'Legal / policy'],
    ['Privacy', 'Legal / policy']
  ],
  'E-commerce': [
    ['Home', 'Home'],
    [
      'Shop',
      'Category archive',
      [
        ['Category 1', 'Category archive'],
        ['Category 2', 'Category archive']
      ]
    ],
    ['Best sellers', 'Landing page'],
    ['Product template', 'Product page'],
    ['Buying guides', 'Resource / guide'],
    ['About', 'Main page'],
    ['Shipping & returns', 'Legal / policy'],
    ['FAQ', 'Main page'],
    ['Contact', 'Main page']
  ],
  'Agency / B2B services': [
    ['Home', 'Home'],
    [
      'Services',
      'Money page (service)',
      [
        ['Service 1', 'Money page (service)'],
        ['Service 2', 'Money page (service)'],
        ['Service 3', 'Money page (service)']
      ]
    ],
    [
      'Industries',
      'Landing page',
      [
        ['Industry 1', 'Landing page'],
        ['Industry 2', 'Landing page']
      ]
    ],
    ['Case studies', 'Case study', [['Case study 1', 'Case study']]],
    ['Resources', 'Resource / guide'],
    ['About', 'Main page'],
    ['Careers', 'Main page'],
    ['Contact', 'Main page']
  ]
};

export function applyTemplate(name) {
  const tpl = SITE_TEMPLATES[name];
  S.map.sitePages ??= [];
  let added = 0;
  const walk = (items, parentId) =>
    items.forEach(([nm, type, kids]) => {
      let p = S.map.sitePages.find(x => normalize(x.name) === normalize(nm) && (x.parentId || '') === parentId);
      if (!p) {
        p = newSitePage(nm, type, parentId);
        p.brief['URL slug'] = type === 'Home' ? '' : slugify(nm, false);
        p.brief['Schema type'] = SCHEMA_BY_TYPE[type] || '';
        S.map.sitePages.push(p);
        added++;
      }
      if (kids) walk(kids, p.id);
    });
  walk(tpl, '');
  return added;
}

export function pagePath(p) {
  const chain = [];
  let x = p;
  const seen = new Set();
  while (x && !seen.has(x.id)) {
    seen.add(x.id);
    chain.unshift(x);
    x = S.map.sitePages.find(y => y.id === x.parentId);
  }
  return chain;
}

export function websiteIssues(idx) {
  const all = pages(),
    out = [];
  const byType = t => all.filter(e => pageTypeOf(e) === t);
  for (const t of ['Home', 'Main page'])
    if (!byType(t).length)
      out.push({
        level: 'warn',
        text:
          t === 'Home'
            ? 'No Home page in the website map.'
            : 'No About / Contact (main) pages: they support trust (E-E-A-T).'
      });
  const money = all.filter(e => MONEY_TYPES.has(pageTypeOf(e)));
  const blog = all.filter(e =>
    ['Blog post', 'Pillar page', 'Cluster page', 'Resource / guide'].includes(pageTypeOf(e))
  );
  const g = typeof linkGraph === 'function' ? linkGraph() : null;
  for (const m of money) {
    const u = pageUrl(m.page),
      k = u ? pathKey(u) : '';
    const planned = blog.filter(b =>
      filledRows(b.page, 'links').some(
        r => (k && pathKey(r[0]) === k) || normalize(r[0]) === normalize(rawName(m.page))
      )
    ).length;
    const real =
      g && k
        ? [...(g.nodes.get(k)?.inPages || [])].filter(src =>
            blog.some(b => pageUrl(b.page) && pathKey(pageUrl(b.page)) === src)
          ).length
        : null;
    if (!planned && !real)
      out.push({
        level: 'warn',
        text: `${pageTypeOf(m).replace(' (service)', '')} “${nameOf(m.page)}” gets no links from blog / resource content. Link to it from related articles to pass authority to pages that convert.`,
        page: m.page
      });
    if (!(m.page.brief['Call to action'] || '').trim())
      out.push({ level: 'info', text: `“${nameOf(m.page)}” has no call to action in its brief.`, page: m.page });
  }
  const locs = byType('Location page');
  if (locs.length >= 3) {
    const strip = e =>
      normalize((e.page.brief['SEO title'] || '') + ' ' + (e.page.brief['Meta description'] || '')).replace(
        new RegExp(escRe(normalize(e.page.meta.location || '')), 'g'),
        ''
      );
    const sig = new Map();
    locs.forEach(e => {
      const s = strip(e);
      if (s.trim()) sig.set(s, (sig.get(s) || 0) + 1);
    });
    const dup = [...sig.values()].filter(n => n > 1).reduce((a, b) => a + b, 0);
    if (dup)
      out.push({
        level: 'warn',
        text: `${dup} location pages have the same title/meta apart from the city name. Add unique local details (team, reviews, landmarks, local FAQs) so they are not seen as thin doorway pages.`
      });
    const thin = locs.filter(e => countWords(writingText(e.page.brief)) < 300);
    if (thin.length)
      out.push({
        level: 'info',
        text: `${thin.length} location page${thin.length === 1 ? ' has' : 's have'} under 300 words of content.`,
        page: thin[0].page
      });
  }
  for (const e of all) {
    const t = pageTypeOf(e),
      sch = e.page.brief['Schema type'];
    if (SCHEMA_BY_TYPE[t] && sch && t === 'Location page' && sch !== 'LocalBusiness')
      out.push({
        level: 'info',
        text: `Location page “${nameOf(e.page)}” uses ${sch} schema; LocalBusiness (with address and opening hours) fits better.`,
        page: e.page
      });
  }
  return out;
}

export function taxo() {
  S.map.taxonomy ??= { base: '/blog/%postname%', categories: [], tags: [] };
  return S.map.taxonomy;
}

export const blogPosts = () => pages().filter(e => pageTypeOf(e) === 'Blog post');

export const catPath = c => {
  const T = taxo(),
    out = [];
  let x = c;
  const seen = new Set();
  while (x && !seen.has(x.id)) {
    seen.add(x.id);
    out.unshift(x.name || 'Untitled');
    x = T.categories.find(y => y.id === x.parentId);
  }
  return out.join(' › ');
};

export const postsIn = c => blogPosts().filter(e => (e.page.meta.cats || []).includes(c.id));

export const postsTagged = t => blogPosts().filter(e => (e.page.meta.tags || []).includes(t.id));

export const sigToks = s => new Set([...tokensOf(s)].map(w => w.replace(/s$/, '')));

export function ensureTag(name) {
  const T = taxo();
  let t = T.tags.find(x => normalize(x.name) === normalize(name));
  if (!t) {
    t = { id: uid(), name: name.trim(), slug: slugify(name, false) };
    T.tags.push(t);
  }
  return t;
}

export function categoriesFromClusters() {
  const T = taxo();
  let added = 0;
  // one parent category per pillar, one child category per cluster under it
  for (const P of pillarsOf(S.map)) {
    const pid = P === S.map ? 'pillar' : P.id,
      pname = rawName(P),
      kw = P.brief['Primary keyword'] || '';
    let parent = T.categories.find(c => c.pillarId === pid || (pname.trim() && normalize(c.name) === normalize(pname)));
    if (!parent && pname.trim()) {
      parent = {
        id: uid(),
        name: (kw ? titleCase(kw) : pname).trim(),
        slug: slugify(kw || pname, false),
        parentId: '',
        pillarId: pid,
        keyword: kw
      };
      T.categories.push(parent);
      added++;
    }
    for (const c of P.clusters) {
      if (!c.name.trim()) continue;
      let cat = T.categories.find(x => x.pillarId === c.id || normalize(x.name) === normalize(c.name));
      if (!cat) {
        cat = {
          id: uid(),
          name: c.name.trim(),
          slug: slugify(c.name, false),
          parentId: parent?.id || '',
          pillarId: c.id,
          keyword: c.brief['Primary keyword'] || ''
        };
        T.categories.push(cat);
        added++;
      }
      for (const t of c.topics) {
        t.meta.cats ??= [];
        if (!t.meta.cats.length) t.meta.cats.push(cat.id);
      }
    }
  }
  return added;
}

export function tagCandidates() {
  const posts = blogPosts(),
    n = posts.length,
    df = new Map(),
    phrases = new Map();
  for (const e of posts) {
    const text = [
      rawName(e.page),
      e.page.brief['Primary keyword'],
      ...filledRows(e.page, 'keywords')
        .slice(0, 12)
        .map(r => r[0])
    ]
      .join(' | ')
      .toLowerCase();
    const seen = new Set();
    for (const part of text.split('|')) {
      const w = (part.match(/[\p{L}\p{N}]+/gu) || []).filter(x => !STOP.has(x) && !TERM_STOP.has(x) && x.length > 2);
      for (let i = 0; i < w.length; i++)
        for (const k of [w[i], w[i] + ' ' + (w[i + 1] || '')]) {
          const kk = k.trim();
          if (!kk.includes(' ') && kk.length < 4) continue;
          if (seen.has(kk)) continue;
          seen.add(kk);
          df.set(kk, (df.get(kk) || 0) + 1);
          if (!phrases.has(kk)) phrases.set(kk, new Set());
          phrases.get(kk).add(e.page.id);
        }
    }
  }
  const common = new Set([...df.entries()].filter(([, c]) => n >= 5 && c > n * 0.3).map(([k]) => k));
  const T = taxo(),
    existing = new Set([...T.tags, ...T.categories].map(x => normalize(x.name)));
  return [...df.entries()]
    .filter(
      ([k, c]) =>
        c >= 2 &&
        !common.has(k) &&
        !existing.has(k) &&
        ![...k.split(' ')].some(w => common.has(w) && k.split(' ').length === 1)
    )
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .reduce((acc, [k, c]) => {
      if (acc.length < 25 && !acc.some(x => x.k.includes(k) && x.c >= c)) acc.push({ k, c, posts: phrases.get(k) });
      return acc;
    }, []);
}

export function suggestForPost(e) {
  const T = taxo(),
    p = e.page,
    toks = sigToks(
      [
        rawName(p),
        p.brief['Primary keyword'],
        ...filledRows(p, 'keywords')
          .slice(0, 10)
          .map(r => r[0])
      ].join(' ')
    );
  let cat = e.cluster ? T.categories.find(c => c.pillarId === e.cluster.id) : null;
  if (!cat)
    cat =
      T.categories
        .map(c => ({ c, s: [...sigToks(c.name + ' ' + (c.keyword || ''))].filter(w => toks.has(w)).length }))
        .sort((a, b) => b.s - a.s)
        .find(x => x.s > 0)?.c || null;
  const tags = T.tags
    .filter(t => {
      const tt = sigToks(t.name);
      return tt.size && [...tt].every(w => toks.has(w));
    })
    .slice(0, 5);
  return { cat, tags };
}

export function taxonomyIssues() {
  const T = taxo(),
    out = [],
    posts = blogPosts();
  if (!T.categories.length && !T.tags.length) return out;
  for (const c of T.categories) {
    const desc = cc => [cc, ...T.categories.filter(x => x.parentId === cc.id).flatMap(desc)];
    const n = new Set(desc(c).flatMap(x => postsIn(x).map(e => e.page.id))).size;
    if (!c.pillarId)
      out.push({
        level: 'warn',
        text: `Category “${c.name}” has no pillar/landing page. Map it to a pillar or cluster page so the category hub and the page support each other instead of competing.`
      });
    const kw = normalize(c.keyword || c.name),
      clash = pages().find(e => normalize(e.page.brief['Primary keyword']) === kw && e.page.id !== c.pillarId);
    if (clash)
      out.push({
        level: 'error',
        text: `Category archive “${c.name}” targets the same keyword as page “${nameOf(clash.page)}”. Make that page the category’s pillar, or noindex/canonical the archive to avoid cannibalization.`,
        page: clash.page
      });
    if (n === 0) out.push({ level: 'info', text: `Category “${c.name}” has no posts.` });
    if (posts.length >= 10 && n > posts.length * 0.45)
      out.push({
        level: 'warn',
        text: `Category “${c.name}” holds ${n} of ${posts.length} posts. Split it into more specific categories (one per cluster).`
      });
  }
  const thin = T.tags.filter(t => postsTagged(t).length < 3);
  if (thin.length)
    out.push({
      level: 'warn',
      text: `${thin.length} tag${thin.length === 1 ? ' has' : 's have'} fewer than 3 posts (${thin
        .slice(0, 6)
        .map(t => t.name)
        .join(
          ', '
        )}${thin.length > 6 ? '…' : ''}). Thin tag archives waste crawl budget: merge them or set the tag archives to noindex.`
    });
  for (let i = 0; i < T.tags.length; i++)
    for (let j = i + 1; j < T.tags.length; j++) {
      const a = sigToks(T.tags[i].name),
        b = sigToks(T.tags[j].name),
        inter = [...a].filter(w => b.has(w)).length;
      if (a.size && b.size && inter / Math.max(a.size, b.size) >= 0.99)
        out.push({
          level: 'warn',
          text: `Tags “${T.tags[i].name}” and “${T.tags[j].name}” mean the same thing. Merge them.`
        });
    }
  for (const t of T.tags)
    if (T.categories.some(c => normalize(c.name) === normalize(t.name)))
      out.push({
        level: 'warn',
        text: `“${t.name}” is both a category and a tag: duplicate archive pages. Keep the category.`
      });
  const uncategorized = posts.filter(e => !(e.page.meta.cats || []).length);
  if (uncategorized.length)
    out.push({
      level: 'info',
      text: `${uncategorized.length} blog post${uncategorized.length === 1 ? ' has' : 's have'} no category.`,
      page: uncategorized[0].page
    });
  const many = posts.filter(e => (e.page.meta.tags || []).length > 6);
  if (many.length)
    out.push({
      level: 'info',
      text: `${many.length} post${many.length === 1 ? ' has' : 's have'} more than 6 tags. Keep 2–5 relevant tags per post.`,
      page: many[0].page
    });
  return out;
}

export function applyUrlPattern() {
  const T = taxo();
  let n = 0;
  for (const e of blogPosts()) {
    const cat = T.categories.find(c => c.id === (e.page.meta.cats || [])[0]);
    const path = T.base
      .replace('%postname%', '')
      .replace('%category%', cat ? cat.slug : 'uncategorized')
      .replace(/\/+$/, '');
    e.page.brief['Parent path'] = path || '';
    e.page.brief['URL slug'] ||= slugify(e.page.brief['Primary keyword'] || rawName(e.page));
    n++;
  }
  return n;
}

export async function importWordPressTaxonomy() {
  const site = (S.ws.settings.wpUrl || cur().client.website || '').trim().replace(/\/+$/, '');
  if (!site) throw new Error('Add the WordPress site URL in Settings (or the client website).');
  const get = async path => {
    let r;
    try {
      r = await fetch(site + '/wp-json/wp/v2/' + path);
    } catch {
      throw new Error(
        'Could not reach ' +
          site +
          '/wp-json. The site may block requests from the browser, or the REST API is disabled.'
      );
    }
    if (!r.ok) throw new Error('WordPress returned ' + r.status + ' for ' + path);
    return r.json();
  };
  const all = async path => {
    let page = 1,
      out = [];
    for (;;) {
      const batch = await get(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      out = out.concat(batch);
      if (batch.length < 100 || page >= 20) break;
      page++;
    }
    return out;
  };
  const [cats, tags, posts] = [
    await all('categories?_fields=id,name,slug,parent,count'),
    await all('tags?_fields=id,name,slug,count'),
    await all('posts?_fields=id,link,categories,tags,title')
  ];
  const T = taxo(),
    catMap = new Map(),
    tagMap = new Map();
  for (const c of cats) {
    let x = T.categories.find(y => normalize(y.name) === normalize(c.name));
    if (!x) {
      x = { id: uid(), name: c.name, slug: c.slug, parentId: '', pillarId: '', keyword: '' };
      T.categories.push(x);
    }
    x.wpId = c.id;
    catMap.set(c.id, x);
  }
  for (const c of cats) if (c.parent && catMap.get(c.parent)) catMap.get(c.id).parentId = catMap.get(c.parent).id;
  for (const t of tags) {
    let x = T.tags.find(y => normalize(y.name) === normalize(t.name));
    if (!x) {
      x = { id: uid(), name: t.name, slug: t.slug };
      T.tags.push(x);
    }
    x.wpId = t.id;
    tagMap.set(t.id, x);
  }
  const byPath = mapPagesByPath();
  let matched = 0;
  for (const p of posts) {
    const e = byPath.get(pathKey(p.link));
    if (!e) continue;
    e.page.meta.cats = (p.categories || []).map(id => catMap.get(id)?.id).filter(Boolean);
    e.page.meta.tags = (p.tags || []).map(id => tagMap.get(id)?.id).filter(Boolean);
    matched++;
  }
  for (const x of T.categories)
    if (!x.pillarId) {
      const hit = pages().find(
        e =>
          normalize(rawName(e.page)) === normalize(x.name) ||
          normalize(e.page.brief['Primary keyword']) === normalize(x.name)
      );
      if (hit) x.pillarId = hit.page.id;
    }
  save();
  return { cats: cats.length, tags: tags.length, posts: posts.length, matched };
}

export function importTaxonomyFromInventory() {
  const T = taxo();
  let n = 0;
  for (const it of siteInventory().values()) {
    const m = it.key.match(/\/(category|tag)\/([^/]+)(?:\/([^/]+))?/);
    if (!m) continue;
    const slug = m[3] || m[2],
      name = titleCase(slug.replace(/[-_]+/g, ' '));
    if (m[1] === 'category' && !T.categories.some(c => c.slug === slug)) {
      T.categories.push({ id: uid(), name, slug, parentId: '', pillarId: '', keyword: '' });
      n++;
    }
    if (m[1] === 'tag' && !T.tags.some(t => t.slug === slug)) {
      T.tags.push({ id: uid(), name, slug });
      n++;
    }
  }
  save();
  return n;
}

export function taxonomyCsv() {
  const T = taxo(),
    esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Post', 'URL', 'Primary category', 'Other categories', 'Tags', 'Category pillar page']];
  for (const e of blogPosts()) {
    const cs = (e.page.meta.cats || []).map(id => T.categories.find(c => c.id === id)).filter(Boolean);
    const pil = cs[0] ? pages().find(x => x.page.id === cs[0].pillarId) : null;
    rows.push([
      rawName(e.page),
      pageUrl(e.page),
      cs[0] ? catPath(cs[0]) : '',
      cs.slice(1).map(catPath).join('; '),
      (e.page.meta.tags || [])
        .map(id => T.tags.find(t => t.id === id)?.name)
        .filter(Boolean)
        .join('; '),
      pil ? nameOf(pil.page) : ''
    ]);
  }
  rows.push([]);
  rows.push(['Category', 'Slug', 'Parent', 'Pillar page', 'Posts']);
  for (const c of T.categories)
    rows.push([
      c.name,
      c.slug,
      T.categories.find(x => x.id === c.parentId)?.name || '',
      pages().find(e => e.page.id === c.pillarId) ? nameOf(pages().find(e => e.page.id === c.pillarId).page) : '',
      postsIn(c).length
    ]);
  rows.push([]);
  rows.push(['Tag', 'Slug', 'Posts']);
  for (const t of T.tags) rows.push([t.name, t.slug, postsTagged(t).length]);
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
}
