import { S } from './state.js';
import { FIELDS } from './datasets.js';
import { parseDelimited } from './files.js';
import { confirm, destructive, download, route, save, textPx, toast } from './host.js';
import { askClaude } from './integrations.js';
import { cur, migrate, pages, proj } from './model.js';
import { pageUrl } from './seo.js';
import { pageTypeOf } from './site.js';
import { nameOf, normalize, pathKey, slugify, today } from './utils.js';

export const TITLE_PX = 600,
  DESC_PX = 1030;

export function metaDupCounts(all, key) {
  const m = new Map();
  for (const e of all) {
    const v = normalize(e.page.brief?.[key] || '');
    if (v) m.set(v, (m.get(v) || 0) + 1);
  }
  return m;
}

export function metaIssues(e, dupT, dupD) {
  const b = e.page.brief || {},
    t = (b['SEO title'] || '').trim(),
    d = (b['Meta description'] || '').trim(),
    kw = normalize(b['Primary keyword'] || '');
  const out = [];
  if (!t) out.push(['error', 'Title missing']);
  else {
    if (textPx(t, 20) > TITLE_PX) out.push(['warn', 'Title too long']);
    else if (t.length < 30) out.push(['warn', 'Title too short']);
    if ((dupT.get(normalize(t)) || 0) > 1) out.push(['error', 'Duplicate title']);
    if (kw && !normalize(t).includes(kw)) out.push(['warn', 'Keyword not in title']);
  }
  if (!d) out.push(['error', 'Description missing']);
  else {
    if (d.length > 160 || textPx(d, 14) > DESC_PX) out.push(['warn', 'Description too long']);
    else if (d.length < 70) out.push(['warn', 'Description too short']);
    if ((dupD.get(normalize(d)) || 0) > 1) out.push(['error', 'Duplicate description']);
    if (kw && !normalize(d).includes(kw)) out.push(['info', 'Keyword not in description']);
  }
  const loc = (e.page.meta?.location || '').trim();
  if (loc && t && !normalize(t).includes(normalize(loc))) out.push(['warn', 'Location not in title']);
  return out;
}

export const META_ISSUE_FILTERS = [
  ['', 'All pages'],
  ['bad', 'Needs work (errors or warnings)'],
  ['Title missing', 'Title missing'],
  ['Description missing', 'Description missing'],
  ['Duplicate', 'Duplicates'],
  ['too long', 'Too long'],
  ['too short', 'Too short'],
  ['Keyword not in title', 'Keyword not in title'],
  ['lowctr', 'Low CTR for its position'],
  ['ok', 'All good']
];

export function metaCsvRows(all, dupT, dupD) {
  const rows = [
    [
      'Page',
      'Page type',
      'URL',
      'Primary keyword',
      'Meta title',
      'Title length',
      'Meta description',
      'Description length',
      'Issues'
    ]
  ];
  for (const e of all) {
    const b = e.page.brief || {},
      t = (b['SEO title'] || '').trim(),
      d = (b['Meta description'] || '').trim();
    rows.push([
      nameOf(e.page),
      pageTypeOf(e),
      pageUrl(e.page),
      b['Primary keyword'] || '',
      t,
      t.length,
      d,
      d.length,
      metaIssues(e, dupT, dupD)
        .map(x => x[1])
        .join('; ')
    ]);
  }
  return rows;
}

export function csvText(rows) {
  const esc = v => {
    let s = String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
}

export const csvName = what =>
  `${slugify(cur().client.name) || 'client'}-${slugify(proj().name) || 'project'}-${slugify(what, false) || 'export'}-${today()}.csv`;

export const downloadCsv = (what, rows) => {
  download(csvName(what), csvText(rows), 'text/csv;charset=utf-8');
  toast(`Downloaded ${Math.max(0, rows.length - 1).toLocaleString()} row${rows.length === 2 ? '' : 's'} as CSV`);
};

export const datasetCsvRows = (ds, rows = ds.rows) => [ds.cols.map(c => FIELDS[c]?.label || c), ...rows];

export async function aiWriteMeta(todo, button, rerender) {
  if (!todo.length) return toast('Nothing to write: every page already has a good title and description.');
  const batch = todo.slice(0, 40);
  if (
    !confirm(
      `Ask Claude to write meta titles and descriptions for ${batch.length} page${batch.length === 1 ? '' : 's'}${todo.length > 40 ? ' (first 40)' : ''}? Existing text on these pages will be replaced (you can undo).`
    )
  )
    return;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = 'Writing…';
  try {
    const brand = cur().client.name;
    const lines = batch
      .map(
        (e, i) =>
          `${i + 1}. page="${nameOf(e.page)}" type="${pageTypeOf(e)}" keyword="${e.page.brief['Primary keyword'] || ''}" url="${pageUrl(e.page)}" location="${e.page.meta.location || ''}" cta="${e.page.brief['Call to action'] || ''}"`
      )
      .join('\n');
    const out = await askClaude(
      `Write an SEO meta title and meta description for each page of the website of "${brand}".\nRules: title 45–60 characters with the keyword near the start, brand at the end only if it fits; description 140–158 characters, includes the keyword naturally, one clear benefit and a call to action; every title and description must be unique; location pages must name the location; no clickbait, no quotes.\nAnswer ONLY with a JSON array like [{"n":1,"title":"…","description":"…"}].\n\n${lines}`,
      { maxTokens: 8000 }
    );
    const arr = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
    let done = 0;
    destructive('Claude wrote titles and descriptions', () => {
      for (const o of arr) {
        const e = batch[(Number(o.n) || 0) - 1];
        if (e && o.title) {
          e.page.brief['SEO title'] = String(o.title).trim();
          if (o.description) e.page.brief['Meta description'] = String(o.description).trim();
          done++;
        }
      }
    });
    toast(`Claude wrote ${done} titles and descriptions. Review them before publishing.`, 'Undo', () => {
      S.map = migrate(JSON.parse(S.undoState));
      save();
      route();
    });
    rerender();
  } catch (err) {
    toast(err.message || 'Claude could not write the titles.');
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

export const META_COLS = {
  url: [
    'url',
    'address',
    'page url',
    'link',
    'permalink',
    'canonical',
    'canonical url',
    'landing page',
    'loc',
    'page path'
  ],
  name: ['page name', 'name', 'page', 'topic', 'h1', 'h1 1', 'post title'],
  title: ['meta title', 'seo title', 'title', 'title tag', 'title 1', 'page title', 'meta title 1'],
  desc: ['meta description', 'description', 'meta description 1', 'meta desc', 'seo description', 'meta'],
  kw: ['primary keyword', 'focus keyword', 'focus keyphrase', 'keyword', 'target keyword', 'main keyword']
};

export function parseMetaRows(text) {
  const rows = parseDelimited(text).filter(r => r.some(c => String(c).trim()));
  if (rows.length < 2) return { error: 'Add a header row and at least one page row.' };
  const head = rows[0].map(x => normalize(String(x).replace(/^﻿/, '')));
  const find = names => {
    for (const nm of names) {
      const i = head.indexOf(nm);
      if (i >= 0) return i;
    }
    return -1;
  };
  const col = {
    url: find(META_COLS.url),
    name: find(META_COLS.name),
    title: find(META_COLS.title),
    desc: find(META_COLS.desc),
    kw: find(META_COLS.kw)
  };
  // a "Page" column full of URLs is the URL column
  if (
    col.url < 0 &&
    col.name >= 0 &&
    rows.slice(1, 6).every(r => /^(https?:\/\/|\/)/i.test(String(r[col.name] || '').trim()))
  ) {
    col.url = col.name;
    col.name = -1;
  }
  if (col.url < 0 && col.name < 0)
    return { error: 'Could not find a URL or Page name column. Name a column “URL” (or “Address”) or “Page name”.' };
  if (col.title < 0 && col.desc < 0) return { error: 'Could not find a “Meta title” or “Meta description” column.' };
  const g = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  return {
    col,
    items: rows
      .slice(1)
      .map(r => ({
        url: g(r, col.url),
        name: g(r, col.name),
        title: g(r, col.title),
        desc: g(r, col.desc),
        kw: g(r, col.kw)
      }))
      .filter(x => x.url || x.name)
  };
}

export function matchMetaRows(items) {
  const all = pages(),
    byPath = new Map(),
    bySlug = new Map(),
    byName = new Map();
  for (const e of all) {
    const u = pageUrl(e.page);
    if (u) byPath.set(pathKey(u), e);
    const s = normalize(e.page.brief['URL slug'] || '');
    if (s && !bySlug.has(s)) bySlug.set(s, e);
    const nm = normalize(nameOf(e.page));
    if (!byName.has(nm)) byName.set(nm, e);
  }
  return items.map(it => {
    let e = null,
      how = '';
    if (it.url) {
      const k = pathKey(it.url);
      e = byPath.get(k);
      how = 'URL';
      if (!e) {
        const seg = normalize(k.split('/').filter(Boolean).pop() || '');
        e = seg ? bySlug.get(seg) : k === '/' ? all.find(x => pageTypeOf(x) === 'Home') : null;
        how = 'slug';
      }
    }
    if (!e && it.name) {
      e = byName.get(normalize(it.name));
      how = 'name';
    }
    return { ...it, e, how: e ? how : '' };
  });
}
