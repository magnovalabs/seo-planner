import { looksJson, parseDelimited } from './files.js';
import { save, toast } from './host.js';
import { pages, proj } from './model.js';
import { walkOutline } from './outline.js';
import { addDays, daysBetween, filledRows, normalize, uid } from './utils.js';

export const FIELDS = {
  query: {
    label: 'Query / keyword',
    aliases: [
      'query',
      'queries',
      'top queries',
      'keyword',
      'keywords',
      'search term',
      'search query',
      'search terms',
      'term',
      'keyword phrase'
    ]
  },
  page: {
    label: 'Page / URL',
    aliases: [
      'page',
      'pages',
      'top pages',
      'url',
      'urls',
      'landing page',
      'landing pages',
      'page path',
      'page path and screen class',
      'page path + query string',
      'address',
      'current url',
      'target url',
      'ranking url',
      'page url'
    ]
  },
  title: { label: 'Title tag', aliases: ['title', 'title 1', 'page title', 'meta title', 'seo title', 'title tag'] },
  h1: { label: 'H1', aliases: ['h1', 'h1-1', 'h1 1', 'h1-1 text'] },
  meta: { label: 'Meta description', aliases: ['meta description', 'meta description 1', 'description', 'meta desc'] },
  status: {
    label: 'Status code',
    num: true,
    aliases: ['status code', 'http status', 'http status code', 'response code', 'status']
  },
  indexability: {
    label: 'Indexability',
    aliases: ['indexability', 'indexable', 'index status', 'indexability status']
  },
  words: { label: 'Word count', num: true, aliases: ['word count', 'words', 'wordcount'] },
  lastmod: {
    label: 'Last modified',
    aliases: ['lastmod', 'last modified', 'last-modified', 'modified', 'last updated']
  },
  inlinks: {
    label: 'Inlinks',
    num: true,
    aliases: ['inlinks', 'unique inlinks', 'internal links in', 'incoming links']
  },
  depth: { label: 'Crawl depth', num: true, aliases: ['crawl depth', 'depth', 'level', 'click depth'] },
  linkFrom: {
    label: 'Link source',
    aliases: ['source', 'from', 'source url', 'from url', 'referring page', 'linking page']
  },
  linkTo: {
    label: 'Link destination',
    aliases: ['destination', 'to', 'destination url', 'to url', 'target url', 'linked page']
  },
  anchor: { label: 'Anchor text', aliases: ['anchor', 'anchor text'] },
  follow: { label: 'Follow', aliases: ['follow', 'is follow'] },
  linkType: { label: 'Link type', aliases: ['type', 'link type'] },
  linkPos: { label: 'Link position', aliases: ['link position', 'position in page'] },
  canonical: {
    label: 'Canonical',
    aliases: ['canonical link element 1', 'canonical', 'canonical url', 'canonical link']
  },
  question: {
    label: 'Question',
    aliases: ['question', 'questions', 'people also ask', 'paa', 'paa question', 'related question']
  },
  answer: { label: 'Answer / snippet', aliases: ['answer', 'snippet', 'answer snippet', 'featured snippet'] },
  clicks: { label: 'Clicks', num: true, aliases: ['clicks', 'url clicks'] },
  impressions: { label: 'Impressions', num: true, aliases: ['impressions', 'impr.', 'impr'] },
  ctr: { label: 'CTR %', num: true, aliases: ['ctr', 'url ctr', 'site ctr'] },
  position: {
    label: 'Position',
    num: true,
    aliases: [
      'position',
      'avg. position',
      'average position',
      'avg position',
      'current position',
      'pos',
      'rank',
      'ranking',
      'google position'
    ]
  },
  prevPosition: {
    label: 'Previous position',
    num: true,
    aliases: ['previous position', 'prev position', 'previous pos']
  },
  volume: {
    label: 'Search volume',
    num: true,
    aliases: [
      'search volume',
      'volume',
      'avg. monthly searches',
      'avg monthly searches',
      'monthly searches',
      'sv',
      'global volume'
    ]
  },
  difficulty: {
    label: 'Keyword difficulty',
    num: true,
    aliases: ['keyword difficulty', 'kd', 'kd %', 'difficulty', 'keyword difficulty index']
  },
  cpc: { label: 'CPC', num: true, aliases: ['cpc', 'cpc (usd)', 'top of page bid (high range)', 'cost per click'] },
  competition: { label: 'Competition', aliases: ['competition', 'competitive density', 'competition (indexed value)'] },
  intent: { label: 'Intent', aliases: ['intent', 'intents', 'keyword intents', 'search intent'] },
  traffic: { label: 'Traffic', num: true, aliases: ['traffic', 'organic traffic', 'traffic (%)'] },
  date: { label: 'Date', aliases: ['date', 'day', 'dates'] },
  sessions: { label: 'Sessions', num: true, aliases: ['sessions', 'engaged sessions'] },
  users: { label: 'Users', num: true, aliases: ['users', 'total users', 'active users', 'new users'] },
  engagement: { label: 'Engagement rate %', num: true, aliases: ['engagement rate', 'engagement rate (%)'] },
  conversions: { label: 'Key events', num: true, aliases: ['conversions', 'key events', 'goal completions'] },
  country: { label: 'Country', aliases: ['country', 'countries'] },
  device: { label: 'Device', aliases: ['device', 'devices', 'device category'] }
};

export const FIELD_ORDER = Object.keys(FIELDS);

export function detectField(header) {
  const hd = normalize(header).replace(/\s+/g, ' ');
  for (const f of FIELD_ORDER) if (FIELDS[f].aliases.includes(hd)) return f;
  for (const f of FIELD_ORDER) if (FIELDS[f].aliases.some(a => a.length > 3 && hd.startsWith(a))) return f;
  return '';
}

export function parseNumber(v, field) {
  let s = String(v ?? '').trim();
  if (!s || s === '-' || s === '—') return '';
  const range = s.match(/^([\d.,]+\s*[kKmM]?)\s*[–-]\s*[\d.,]+\s*[kKmM]?$/); // Keyword Planner "1K – 10K"
  if (range) s = range[1];
  const pct = /%$/.test(s);
  s = s.replace(/[%<>~$€£₹\s]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s))
    s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
  else s = s.replace(/,/g, '');
  let n = /k$/i.test(s) ? parseFloat(s) * 1000 : /m$/i.test(s) ? parseFloat(s) * 1e6 : parseFloat(s);
  if (!Number.isFinite(n)) return '';
  if ((field === 'ctr' || field === 'engagement') && !pct && n <= 1 && n > 0) n *= 100; // 0.052 → 5.2 %
  return Math.round(n * 100) / 100;
}

export function normDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(d) ? s : d.toISOString().slice(0, 10);
}

export function tableFromText(text, name = '') {
  if (looksJson(text, name)) {
    let data = JSON.parse(text);
    if (!Array.isArray(data))
      data = data.rows || data.data || data.items || data.results || data.keywords || data.questions || [];
    if (data.length && Array.isArray(data[0]?.keys)) {
      // Search Console API format
      const keyFields = data[0].keys.map(k =>
        /^https?:\/\//.test(k) ? 'page' : /^\d{4}-\d{2}-\d{2}$/.test(k) ? 'date' : 'query'
      );
      return {
        headers: [...keyFields, 'clicks', 'impressions', 'ctr', 'position'],
        rows: data.map(r => [...r.keys, r.clicks, r.impressions, r.ctr * 100, r.position].map(x => String(x ?? '')))
      };
    }
    const headers = [...new Set(data.flatMap(o => (typeof o === 'object' && o ? Object.keys(o) : ['value'])))];
    return {
      headers,
      rows: data.map(o =>
        typeof o === 'object' && o
          ? headers.map(k => (Array.isArray(o[k]) ? o[k].join(', ') : String(o[k] ?? '')))
          : [String(o)]
      )
    };
  }
  const rows = parseDelimited(text);
  // header = the early row with the most recognisable column names (skips title lines like Keyword Planner's)
  let hi = -1,
    best = 0;
  rows.slice(0, 15).forEach((r, i) => {
    const n = new Set(r.map(detectField).filter(Boolean)).size + (r.filter(Boolean).length >= 2 ? 0.5 : 0);
    if (n > best) {
      best = n;
      hi = i;
    }
  });
  if (best < 1) hi = rows.findIndex(r => r.filter(Boolean).length >= 2);
  if (hi < 0) hi = 0;
  const headers = rows[hi] || [];
  const body = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r.some(c => c)) {
      if (body.length) break;
      continue;
    }
    body.push(r);
  }
  return { headers, rows: body };
}

export function buildDataset(table, mapping, meta) {
  mapping = mapping.map((f, i) => (f && mapping.indexOf(f) !== i ? '' : f)); // one column per field (e.g. “Title 1”, not “Title 1 Length”)
  const cols = [...new Set(mapping.filter(Boolean))];
  const rows = [];
  for (const r of table.rows) {
    const out = cols.map(() => '');
    mapping.forEach((f, i) => {
      if (!f) return;
      const raw = r[i] ?? '';
      const v = FIELDS[f].num ? parseNumber(raw, f) : f === 'date' ? normDate(raw) : String(raw).trim();
      const ci = cols.indexOf(f);
      if (out[ci] === '') out[ci] = v;
    });
    if (out.some(v => v !== '')) rows.push(out);
  }
  const has = f => cols.includes(f);
  const qi = cols.indexOf('query'),
    perQuery = qi < 0 ? 0 : rows.length / (new Set(rows.map(r => normalize(r[qi]))).size || 1);
  const kind =
    has('linkFrom') && has('linkTo')
      ? 'links'
      : has('query') &&
          has('page') &&
          has('position') &&
          !has('clicks') &&
          !has('impressions') &&
          !has('volume') &&
          perQuery >= 3
        ? 'serp'
        : has('clicks') || has('impressions')
          ? 'performance'
          : has('sessions') || has('users')
            ? 'analytics'
            : has('question') && !has('query')
              ? 'questions'
              : has('page') && !has('query')
                ? 'inventory'
                : 'keywords';
  let { start = '', end = '' } = meta;
  if (has('date')) {
    const ds = rows
      .map(r => r[cols.indexOf('date')])
      .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x))
      .sort();
    if (ds.length) {
      start ||= ds[0];
      end ||= ds[ds.length - 1];
    }
  }
  return {
    id: uid(),
    name: meta.name,
    source: meta.source,
    kind,
    fileName: meta.fileName || '',
    importedAt: new Date().toISOString(),
    start,
    end,
    role: meta.role || '',
    cols,
    rows
  };
}

export const dsCache = new WeakMap();

export function dsRows(ds) {
  if (!dsCache.has(ds))
    dsCache.set(
      ds,
      ds.rows.map(r => Object.fromEntries(ds.cols.map((c, i) => [c, r[i]])))
    );
  return dsCache.get(ds);
}

export const KIND_LABELS = {
  performance: 'Search performance',
  analytics: 'Analytics',
  questions: 'Questions',
  keywords: 'Keywords',
  inventory: 'Site pages',
  serp: 'SERP results',
  links: 'Internal links'
};

export const dsLabel = ds => `${ds.source} · ${ds.name}${ds.start ? ` (${ds.start} → ${ds.end})` : ''}`;

export function addDataset(ds) {
  const p = proj();
  p.datasets.push(ds);
  if (!save()) {
    p.datasets.pop();
    toast(
      'This browser cannot store more data here. Open the planner from http://localhost or your site (IndexedDB), or delete older datasets.'
    );
    return false;
  }
  return true;
}

export function splitCompare(table) {
  const re = /^(.+?)\s+(clicks|impressions|ctr|position)$/i;
  const prefixes = [...new Set(table.headers.map(x => x.match(re)?.[1]).filter(Boolean))];
  if (prefixes.length !== 2) return null;
  return prefixes.map(pre => ({
    headers: table.headers.map(x => {
      const m = x.match(re);
      return m ? (m[1] === pre ? m[2] : '') : x;
    }),
    rows: table.rows,
    label: pre
  }));
}

export function previousPeriod(start, end) {
  const n = daysBetween(start, end),
    e = addDays(start, -1);
  return { start: addDays(e, -(n - 1)), end: e };
}

export function prepFile(name, text) {
  const it = { name };
  try {
    const t = tableFromText(text, name);
    it.compare = splitCompare(t);
    it.table = it.compare ? it.compare[0] : t;
    it.mapping = it.table.headers.map(detectField);
    it.mapping = it.mapping.map((f, i) => (f && it.mapping.indexOf(f) !== i ? '' : f));
    it.ok = it.table.rows.length > 0 && it.mapping.some(Boolean);
    it.kind = it.ok
      ? buildDataset({ headers: it.table.headers, rows: it.table.rows.slice(0, 5) }, it.mapping, {}).kind
      : '';
    it.hasDate = it.mapping.includes('date');
  } catch (err) {
    it.ok = false;
    it.err = err.message;
  }
  return it;
}

export function datasetsFrom(it, meta, period) {
  const timed = it.kind === 'performance' || it.kind === 'analytics';
  // files in one export share the chosen period (daily rows keep their dates); a lone dated file uses its own date range
  const per = timed && period.start ? period : { start: '', end: '' };
  const out = [
    buildDataset(it.table, it.mapping, {
      ...meta,
      name: meta.name + (it.compare ? ` (${it.compare[0].label})` : ''),
      start: per.start,
      end: per.end
    })
  ];
  // previous-period half of a comparison export (daily files are skipped: their rows are dated by the current period)
  if (it.compare && !it.hasDate && period.start && period.end) {
    const prev = previousPeriod(period.start, period.end),
      t2 = it.compare[1];
    out.push(
      buildDataset(t2, t2.headers.map(detectField), {
        ...meta,
        name: meta.name + ` (${t2.label})`,
        start: prev.start,
        end: prev.end
      })
    );
  }
  return out.filter(d => d.rows.length);
}

export function mapTermIndex() {
  const idx = new Map();
  const add = (t, e, how) => {
    const k = normalize(t);
    if (!k) return;
    if (!idx.has(k)) idx.set(k, []);
    const arr = idx.get(k);
    if (!arr.some(x => x.e.page === e.page)) arr.push({ e, how });
  };
  for (const e of pages()) {
    add(e.page.brief['Primary keyword'], e, 'primary');
    for (const k of ['keywords', 'questions', 'suggestions']) for (const r of filledRows(e.page, k)) add(r[0], e, k);
    walkOutline(e.page.brief.outline, n => {
      for (const r of n.plan?.keywords ?? []) add(r[0], e, 'heading');
    });
  }
  return idx;
}

export const QUESTION_RE =
  /^(who|what|when|where|why|how|which|can|could|do|does|did|is|are|was|should|will|would)\b|\?\s*$/i;

export const EXPECTED_CTR = pos =>
  pos <= 1.5 ? 28 : pos <= 2.5 ? 15 : pos <= 3.5 ? 10 : pos <= 4.5 ? 7 : pos <= 5.5 ? 5 : pos <= 10.5 ? 3 : 1;
