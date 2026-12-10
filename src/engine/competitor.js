import { S } from './state.js';
import { siteHostOf } from './clustering.js';
import { kwRegex, mdToHtml } from './content.js';
import { QUESTION_RE } from './datasets.js';
import { destructive, route } from './host.js';
import { GENERIC_ANCHOR } from './links.js';
import { fixOutline, makeNode } from './outline.js';
import { pageUrl, toneOf } from './seo.js';
import { tokensOf } from './site.js';
import { countWords, escHtml, filledRows, hostOf, normalize, rawName, readability, today } from './utils.js';

export const MID_OK = new Set(['of', 'and', 'for', 'to', 'in', 'vs', 'with', 'on', 'per', 'by']);

export const TERM_STOP = new Set(
  'a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just let me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself also get got like one two may might much many make made use used using via per etc yes well even still back way ways new need needs want know see take give go going come thing things lot really 2023 2024 2025 2026 2027 click read more share email us page site home menu cookie cookies privacy policy terms copyright rights reserved subscribe newsletter'.split(
    ' '
  )
);

export function extractPage(html, url = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const meta = n =>
    (doc.querySelector(`meta[name="${n}" i],meta[property="${n}" i]`)?.getAttribute('content') || '').trim();
  const schema = new Set(),
    dates = {},
    ldQuestions = [];
  let author = meta('author');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const walk = o => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) return o.forEach(walk);
        const t = o['@type'];
        (Array.isArray(t) ? t : t ? [t] : []).forEach(x => schema.add(String(x)));
        if (o.datePublished && !dates.published) dates.published = String(o.datePublished).slice(0, 10);
        if (o.dateModified && !dates.modified) dates.modified = String(o.dateModified).slice(0, 10);
        if (o.author && !author)
          author = typeof o.author === 'string' ? o.author : o.author.name || o.author[0]?.name || '';
        if (t === 'Question' && o.name) ldQuestions.push(o.name);
        Object.values(o).forEach(walk);
      };
      walk(JSON.parse(s.textContent));
    } catch {}
  }
  dates.published ||=
    meta('article:published_time').slice(0, 10) ||
    (doc.querySelector('time[datetime]')?.getAttribute('datetime') || '').slice(0, 10);
  dates.modified ||= meta('article:modified_time').slice(0, 10) || meta('og:updated_time').slice(0, 10);
  author ||= (doc.querySelector('[rel="author"], .author, .byline, [itemprop="author"]')?.textContent || '')
    .trim()
    .slice(0, 80);
  const videos = doc.querySelectorAll(
    'video, iframe[src*="youtube"], iframe[src*="vimeo"], iframe[data-src*="youtube"]'
  ).length;
  const title = (doc.querySelector('title')?.textContent || '').trim(),
    canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    robots = meta('robots');
  const og = !!(meta('og:title') || meta('og:description'));
  doc
    .querySelectorAll(
      'script,style,noscript,svg,iframe,template,nav,footer,header,aside,form,[role="navigation"],[role="banner"],[role="contentinfo"],[aria-hidden="true"],.sidebar,.menu,.cookie,.newsletter,.related-posts,.comments,#comments'
    )
    .forEach(n => n.remove());
  const bodyText = doc.body?.textContent || '';
  let main =
    doc.querySelector('article') || doc.querySelector('main') || doc.querySelector('[role="main"]') || doc.body;
  if (main && main !== doc.body && (main.textContent || '').length < bodyText.length * 0.35) main = doc.body;
  main ||= doc.body || doc.documentElement;
  const BLOCK = 'h1,h2,h3,h4,h5,h6,p,li,td,th,blockquote,dt,dd,figcaption';
  const blocks = [...main.querySelectorAll(BLOCK)]
    .filter(el => !el.querySelector(BLOCK))
    .map(el => el.textContent.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const text = (blocks.length ? blocks.join('\n') : main.textContent.replace(/\s+/g, ' ')).slice(0, 120000);
  const headings = [...main.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .map(el => ({ level: +el.tagName[1], text: el.textContent.replace(/\s+/g, ' ').trim() }))
    .filter(x => x.text);
  let host = hostOf(url);
  const links = [...main.querySelectorAll('a[href]')]
    .map(a => {
      const raw = a.getAttribute('href');
      let abs = raw;
      try {
        abs = new URL(raw, url || 'https://example.com/').href;
      } catch {}
      const hst = hostOf(abs);
      return {
        text: a.textContent.replace(/\s+/g, ' ').trim(),
        url: abs,
        internal: !/^https?:/i.test(raw) || (host && hst === host),
        anchorOnly: /^#/.test(raw)
      };
    })
    .filter(l => !/^(mailto:|tel:|javascript:)/i.test(l.url));
  const images = [...main.querySelectorAll('img')].map(i => ({
    alt: (i.getAttribute('alt') || '').trim(),
    src: i.getAttribute('src') || i.getAttribute('data-src') || ''
  }));
  return {
    title,
    meta: meta('description'),
    canonical,
    robots,
    og,
    schema: [...schema],
    dates,
    author,
    headings,
    text,
    words: countWords(text),
    links: links.filter(l => !l.anchorOnly),
    toc: links.filter(l => l.anchorOnly).length >= 3,
    images,
    tables: main.querySelectorAll('table').length,
    lists: main.querySelectorAll('ul,ol').length,
    videos,
    ldQuestions
  };
}

export function ownPageData(p) {
  const md = p.brief['Content'] || '';
  const html = `<html><head><title>${escHtml(p.brief['SEO title'] || rawName(p))}</title><meta name="description" content="${escHtml(p.brief['Meta description'] || '')}"></head><body><article>${mdToHtml(md)}</article></body></html>`;
  const ex = extractPage(
    html,
    pageUrl(p) && /^https?:/.test(pageUrl(p)) ? pageUrl(p) : 'https://' + (siteHostOf() || 'your-site.com') + '/'
  );
  ex.schema = p.brief['Schema type']
    ? [p.brief['Schema type'], ...(filledRows(p, 'questions').length ? ['FAQPage'] : [])]
    : [];
  ex.canonical = p.brief['Canonical URL'] || '';
  ex.robots = '';
  ex.og = null;
  ex.author = p.meta.owner || '';
  ex.dates = { modified: p.meta.updated || p.meta.contentUpdated || '' };
  ex.own = true;
  ex.empty = !md.trim();
  return ex;
}

export function asHtml(text) {
  return /<(html|body|article|main|div|p|h[1-6])[\s>]/i.test(text)
    ? text
    : `<html><body><article>${mdToHtml(text)}</article></body></html>`;
}

// The address a pasted or saved page came from: a browser's save note, the canonical link or og:url.
// Links on the page can only be told apart as internal or outside when the address is known.
export function pageAddress(text) {
  const head = String(text || '').slice(0, 300000);
  const m =
    head.match(/^Snapshot-Content-Location:\s*(https?:\/\/\S+)/im) ||
    head.match(/<!--\s*saved from url=\(\d+\)(https?:\/\/[^\s>]+?)\s*-->/i) ||
    head.match(/<link\b[^>]*\brel=["']?canonical\b[^>]*\bhref=["']([^"']+)["']/i) ||
    head.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']?canonical\b/i) ||
    head.match(/<meta\b[^>]*\bproperty=["']og:url["'][^>]*\bcontent=["']([^"']+)["']/i) ||
    head.match(/<meta\b[^>]*\bcontent=["']([^"']+)["'][^>]*\bproperty=["']og:url["']/i);
  const u = (m?.[1] || '').replace(/&amp;/g, '&');
  return /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(u) ? u : '';
}

// A page saved from the browser: .html as it is, or a single-file .mhtml (Chrome's "Webpage, Single File"),
// whose HTML part is quoted-printable or base64 inside a MIME message.
export function savedPageHtml(text, name = '') {
  const s = String(text || '');
  if (!/\.mht(ml)?$/i.test(name) && !/^MIME-Version:/im.test(s.slice(0, 3000))) return s;
  const boundary = s.slice(0, 5000).match(/boundary="?([^";\r\n]+)"?/i)?.[1];
  const part = (boundary ? s.split('--' + boundary) : [s]).find(x => /Content-Type:\s*text\/html/i.test(x.slice(0, 800)));
  if (!part) return s;
  const cut = part.search(/\r?\n\r?\n/);
  if (cut < 0) return s;
  const headers = part.slice(0, cut),
    body = part.slice(cut).replace(/^\s+/, '');
  const enc = (headers.match(/Content-Transfer-Encoding:\s*([\w-]+)/i)?.[1] || '').toLowerCase();
  let bytes;
  if (enc === 'base64') {
    try {
      bytes = Uint8Array.from(atob(body.replace(/\s+/g, '')), c => c.charCodeAt(0));
    } catch {
      return s;
    }
  } else if (enc === 'quoted-printable') {
    const q = body.replace(/=\r?\n/g, ''),
      out = [];
    for (let i = 0; i < q.length; i++) {
      const hex = q[i] === '=' ? q.slice(i + 1, i + 3) : '';
      if (/^[0-9A-F]{2}$/i.test(hex)) {
        out.push(parseInt(hex, 16));
        i += 2;
      } else out.push(q.charCodeAt(i) & 0xff);
    }
    bytes = new Uint8Array(out);
  } else return body;
  return new TextDecoder('utf-8').decode(bytes);
}

// web and e-mail addresses are not topic terms: without this, “https://site.com/page” turns into “https site com”
const ADDRESS_RE =
  /\b(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w-]+\.[\w.-]+|\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|co|uk|in|au|ca|de|fr|es|it|nl|ch|info|biz|gov|edu|health|example)\b(?:\/\S*)?/gi;

export function termCounts(text) {
  const words =
      String(text)
        .replace(ADDRESS_RE, ' ')
        .toLowerCase()
        .match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [],
    m = new Map();
  for (let i = 0; i < words.length; i++)
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const g = words.slice(i, i + n);
      if (
        TERM_STOP.has(g[0]) ||
        TERM_STOP.has(g[n - 1]) ||
        g.some(w => w.length < 2 || /^\d+$/.test(w)) ||
        (n === 1 && g[0].length < 4)
      )
        continue;
      if (n === 3 && TERM_STOP.has(g[1]) && !MID_OK.has(g[1])) continue; // “dentist will review” is filler, “cost of implants” is a term
      const k = g.join(' ');
      m.set(k, (m.get(k) || 0) + 1);
    }
  return m;
}

export const median = arr => {
  const a = arr
    .filter(x => x != null && x !== '')
    .map(Number)
    .sort((x, y) => x - y);
  if (!a.length) return 0;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
};

export function headingGroups(pagesEx, own) {
  const groups = [];
  pagesEx.forEach((ex, pi) =>
    ex.headings
      .filter(hd => hd.level >= 2 && hd.level <= 4)
      .forEach(hd => {
        const t = tokensOf(hd.text);
        if (!t.size) return;
        let best = null;
        for (const g of groups) {
          const inter = [...t].filter(w => g.tokens.has(w)).length,
            sim = inter / Math.min(t.size, g.tokens.size);
          if (sim >= 0.6 && (!best || sim > best.sim)) best = { g, sim };
        }
        if (best) {
          best.g.items.push({ pi, ...hd });
          best.g.pages.add(pi);
        } else groups.push({ tokens: t, items: [{ pi, ...hd }], pages: new Set([pi]) });
      })
  );
  const ownHeads = own.headings.map(hd => tokensOf(hd.text)),
    ownText = own.text.toLowerCase();
  return groups
    .map(g => {
      const label =
        g.items.map(x => x.text).sort((a, b) => a.length - b.length)[Math.floor(g.items.length / 2)] || g.items[0].text;
      const inHead = ownHeads.some(
        t => t.size && [...g.tokens].filter(w => t.has(w)).length / Math.min(t.size, g.tokens.size) >= 0.6
      );
      const inText = [...g.tokens].every(w => ownText.includes(w));
      return {
        label,
        level: Math.round(median(g.items.map(x => x.level))),
        count: g.pages.size,
        pages: [...g.pages],
        variants: [...new Set(g.items.map(x => x.text))].slice(0, 5),
        ownHeading: inHead,
        ownText: inText
      };
    })
    .sort((a, b) => b.count - a.count);
}

export function questionList(pagesEx, own, p) {
  const qs = [];
  const add = (q, pi) => {
    q = q.replace(/\s+/g, ' ').trim();
    if (q.length < 8 || q.length > 160) return;
    const t = tokensOf(q);
    const g = qs.find(x => {
      const inter = [...t].filter(w => x.tokens.has(w)).length;
      return t.size && inter / Math.min(t.size, x.tokens.size) >= 0.7;
    });
    if (g) g.pages.add(pi);
    else qs.push({ q, tokens: t, pages: new Set([pi]) });
  };
  pagesEx.forEach((ex, pi) => {
    ex.headings.forEach(hd => {
      if (hd.level < 2) return;
      const q = hd.text.includes('?')
        ? hd.text.slice(0, hd.text.indexOf('?') + 1)
        : QUESTION_RE.test(hd.text) && hd.text.split(' ').length >= 3 && !/:/.test(hd.text)
          ? hd.text + '?'
          : '';
      if (q) add(q, pi);
    });
    ex.ldQuestions.forEach(q => add(q, pi));
  });
  (p.competitors?.serp?.paa || []).forEach(q => add(q, -1));
  const ownText = own.text.toLowerCase(),
    ownHeads = own.headings.map(hd => tokensOf(hd.text)),
    planned = filledRows(p, 'questions').map(r => tokensOf(r[0]));
  return qs
    .map(x => ({
      q: x.q,
      count: [...x.pages].filter(i => i >= 0).length,
      paa: x.pages.has(-1),
      pages: [...x.pages].filter(i => i >= 0),
      own:
        ownHeads.some(
          t => t.size && [...x.tokens].filter(w => t.has(w)).length / Math.min(t.size, x.tokens.size || 1) >= 0.7
        ) || ownText.includes(x.q.toLowerCase().replace(/\?$/, '')),
      planned: planned.some(
        t => [...x.tokens].filter(w => t.has(w)).length / Math.max(1, Math.min(t.size, x.tokens.size)) >= 0.7
      )
    }))
    .sort((a, b) => b.count + (b.paa ? 0.5 : 0) - (a.count + (a.paa ? 0.5 : 0)));
}

export const POWER_WORDS =
  /\b(best|ultimate|complete|guide|easy|simple|proven|free|step[- ]by[- ]step|expert|essential|quick|top|cheap|affordable|review|vs)\b/i;

export function metaFacts(ex, kw) {
  const t = ex.title || '',
    m = ex.meta || '',
    kr = kw ? kwRegex(kw) : null;
  return {
    title: t,
    tLen: t.length,
    tKw: kr ? kr.test(t) : false,
    meta: m,
    mLen: m.length,
    mKw: kr ? kr.test(m) : false,
    year: /\b20\d\d\b/.test(t),
    number: /\b\d+\b/.test(t.replace(/\b20\d\d\b/g, '')),
    brackets: /[\[(]/.test(t),
    colon: /[:|–—-]/.test(t),
    power: (t.match(POWER_WORDS) || [])[0] || '',
    question: /\?/.test(t),
    cta: /\b(learn|discover|find out|get|book|try|see|compare|read)\b/i.test(m)
  };
}

export function expertChecklist(ex, ctx) {
  const kw = ctx.kw,
    kr = kw ? kwRegex(kw) : null,
    C = [];
  const add = (group, label, state, note) => C.push({ group, label, state, note });
  const first100 = ex.text.split(/\s+/).slice(0, 100).join(' ');
  const h1s = ex.headings.filter(x => x.level === 1),
    h2 = ex.headings.filter(x => x.level === 2).length;
  const extLinks = ex.links.filter(l => !l.internal),
    intLinks = ex.links.filter(l => l.internal);
  const qHeads = ex.headings.filter(x => /\?\s*$/.test(x.text)).length;
  const age =
    ex.dates?.modified || ex.dates?.published
      ? (Date.now() - Date.parse(ex.dates.modified || ex.dates.published)) / 864e5
      : null;
  const fl = ex.words >= 100 ? readability(ex.text) : null;
  add(
    'Metadata',
    'Title 30–60 characters',
    !ex.title ? 'fail' : ex.title.length >= 30 && ex.title.length <= 60 ? 'pass' : 'warn',
    `${ex.title.length} chars`
  );
  add('Metadata', 'Keyword in title', !kr ? null : kr.test(ex.title) ? 'pass' : 'fail');
  add(
    'Metadata',
    'Meta description 120–160 characters',
    !ex.meta ? 'fail' : ex.meta.length >= 120 && ex.meta.length <= 160 ? 'pass' : 'warn',
    `${ex.meta.length} chars`
  );
  add('Metadata', 'Keyword in meta description', !kr ? null : kr.test(ex.meta) ? 'pass' : 'warn');
  add(
    'Structure',
    'Exactly one H1',
    h1s.length === 1 ? 'pass' : h1s.length ? 'fail' : ex.own ? 'warn' : 'fail',
    `${h1s.length} H1`
  );
  add('Structure', 'Keyword in H1', !kr ? null : h1s.some(x => kr.test(x.text)) ? 'pass' : 'warn');
  add('Structure', 'Keyword in first 100 words', !kr ? null : kr.test(first100) ? 'pass' : 'fail');
  add(
    'Structure',
    `H2 sections ≥ competitor median (${Math.round(ctx.medH2)})`,
    h2 >= ctx.medH2 * 0.8 ? 'pass' : h2 >= ctx.medH2 * 0.5 ? 'warn' : 'fail',
    `${h2} H2`
  );
  add(
    'Depth',
    `Word count ≥ competitor median (${Math.round(ctx.medWords).toLocaleString()})`,
    ex.words >= ctx.medWords * 0.85 ? 'pass' : ex.words >= ctx.medWords * 0.6 ? 'warn' : 'fail',
    `${ex.words.toLocaleString()} words`
  );
  add(
    'Depth',
    'Covers the topic terms competitors use (70%+)',
    ex.coverage == null ? null : ex.coverage >= 70 ? 'pass' : ex.coverage >= 45 ? 'warn' : 'fail',
    ex.coverage == null ? '' : ex.coverage + '%'
  );
  add(
    'Depth',
    'FAQ / questions answered (3+)',
    qHeads >= 3 || ex.schema.includes('FAQPage') ? 'pass' : qHeads ? 'warn' : 'fail',
    `${qHeads} question headings`
  );
  add(
    'Depth',
    'Tables or lists for scannability',
    ex.tables || ex.lists >= 2 ? 'pass' : ex.lists ? 'warn' : 'fail',
    `${ex.tables} tables · ${ex.lists} lists`
  );
  add('Depth', 'Table of contents / jump links (long pages)', ex.words < 1500 ? null : ex.toc ? 'pass' : 'warn');
  add(
    'Media',
    'Images with alt text',
    !ex.images.length ? 'warn' : ex.images.every(i => i.alt) ? 'pass' : 'warn',
    `${ex.images.length} images, ${ex.images.filter(i => !i.alt).length} without alt`
  );
  add('Media', 'Video embedded', ex.videos ? 'pass' : null);
  add(
    'Links',
    'Internal links (3+)',
    intLinks.length >= 3 ? 'pass' : intLinks.length ? 'warn' : 'fail',
    `${intLinks.length}`
  );
  add('Links', 'External authoritative sources', extLinks.length ? 'pass' : 'warn', `${extLinks.length}`);
  add(
    'Links',
    'Descriptive anchors (no “click here”)',
    ex.links.some(l => GENERIC_ANCHOR.test(l.text)) ? 'warn' : ex.links.length ? 'pass' : null
  );
  add('Trust (E-E-A-T)', 'Author shown', ex.author ? 'pass' : 'warn', ex.author ? ex.author.slice(0, 40) : '');
  add(
    'Trust (E-E-A-T)',
    'Updated in the last 12 months',
    age == null ? 'warn' : age <= 365 ? 'pass' : 'fail',
    ex.dates?.modified || ex.dates?.published || 'no date'
  );
  add('Technical', 'Structured data (schema)', ex.schema.length ? 'pass' : 'fail', ex.schema.slice(0, 4).join(', '));
  add('Technical', 'Canonical tag', ex.own && !ex.canonical ? 'warn' : ex.canonical ? 'pass' : 'warn');
  add('Technical', 'Indexable (no noindex)', /noindex/i.test(ex.robots || '') ? 'fail' : 'pass');
  add('Technical', 'Open Graph tags for sharing', ex.og == null ? null : ex.og ? 'pass' : 'warn');
  add(
    'Readability',
    'Flesch reading ease 50+',
    fl == null ? null : fl >= 50 ? 'pass' : fl >= 30 ? 'warn' : 'fail',
    fl == null ? '' : String(fl)
  );
  const scored = C.filter(c => c.state);
  return {
    checks: C,
    score: scored.length
      ? Math.round(
          (scored.reduce((n, c) => n + (c.state === 'pass' ? 1 : c.state === 'warn' ? 0.5 : 0), 0) / scored.length) *
            100
        )
      : 0
  };
}

export function competitorModel(p) {
  const c = p.competitors,
    items = (c?.items || []).filter(x => x.ex && x.include !== false);
  if (!items.length) return null;
  const sig = p.id + items.map(x => x.id + x.ex.words).join() + (c.keyword || '');
  if (S.compMemo?.sig === sig) return S.compMemo.model;
  const counts = items.map(x => termCounts(x.ex.text)),
    n = items.length,
    minDf = n === 1 ? 1 : Math.max(2, Math.ceil(n * 0.4));
  const df = new Map();
  counts.forEach(m => m.forEach((v, k) => df.set(k, (df.get(k) || 0) + 1)));
  let terms = [...df.entries()]
    .filter(([k, d]) => d >= minDf && (n > 1 || counts[0].get(k) >= 3))
    .map(([k, d]) => {
      const vals = counts.map(m => m.get(k) || 0).filter(Boolean);
      return {
        term: k,
        df: d,
        min: Math.min(...vals),
        max: Math.max(...vals),
        med: median(vals),
        imp: (d / n) * Math.log2(1 + median(vals)) * (1 + (k.split(' ').length - 1) * 0.2)
      };
    });
  terms.sort((a, b) => b.imp - a.imp);
  const kept = [];
  for (const t of terms) {
    if (kept.length >= 70) break;
    const tw = t.term.split(' ');
    if (tw.length === 1 && kept.some(k => k.term.split(' ').includes(t.term) && k.df >= t.df - 1)) continue;
    // skip chains of overlapping phrases from the same sentence (“medical history gum”, “history gum health”)
    if (
      tw.length > 1 &&
      kept.some(k => {
        const kw2 = k.term.split(' ');
        if (kw2.length < 2) return false;
        const shared = tw.filter(w => kw2.includes(w)).length;
        return (
          shared >= Math.min(tw.length, kw2.length) - (tw.length === 3 && kw2.length === 3 ? 1 : 0) &&
          shared >= 2 &&
          k.df >= t.df
        );
      })
    )
      continue;
    kept.push(t);
  }
  const model = {
    items,
    terms: kept,
    n,
    medWords: median(items.map(x => x.ex.words)),
    medH2: median(items.map(x => x.ex.headings.filter(hd => hd.level === 2).length)),
    medInt: median(items.map(x => x.ex.links.filter(l => l.internal).length)),
    medExt: median(items.map(x => x.ex.links.filter(l => !l.internal).length))
  };
  S.compMemo = { sig, model };
  return model;
}

export function coverageScore(ex, model) {
  const cnt = termCounts(ex.text);
  const tot = model.terms.reduce((s, t) => s + t.imp, 0) || 1;
  const got = model.terms.reduce((s, t) => {
    const c = cnt.get(t.term) || 0;
    return s + t.imp * (c >= Math.max(1, t.min) ? 1 : c ? 0.6 : 0);
  }, 0);
  return { score: Math.round((got / tot) * 100), counts: cnt };
}

export function topFixes(p, model, own, termRows, heads, questions, ownCheck, all) {
  const out = [],
    n = model.n;
  if (own.empty)
    out.push({
      impact: 'High',
      text: 'Write or paste your article in the Write tab so it can be compared properly.'
    });
  if (own.words < model.medWords * 0.85)
    out.push({
      impact: 'High',
      text: `Expand to about ${Math.round((model.medWords * 1.05) / 50) * 50} words (competitor median ${Math.round(model.medWords).toLocaleString()}, you ${own.words.toLocaleString()}). Add depth, not filler.`
    });
  const missH = heads.filter(x => x.count >= Math.ceil(n / 2) && !x.ownHeading);
  if (missH.length)
    out.push({
      impact: 'High',
      text: `Add ${missH.length} section${missH.length === 1 ? '' : 's'} most competitors cover: ${missH
        .slice(0, 5)
        .map(x => `“${x.label}”`)
        .join(', ')}.`
    });
  const missT = termRows.filter(r => r.status === 'missing' && r.df >= Math.ceil(n / 2));
  if (missT.length)
    out.push({
      impact: missT.length > 8 ? 'High' : 'Medium',
      text: `Cover missing topic terms: ${missT
        .slice(0, 10)
        .map(r => r.term)
        .join(', ')}.`
    });
  const missQ = questions.filter(q => !q.own && (q.count >= 2 || q.paa));
  if (missQ.length)
    out.push({
      impact: 'Medium',
      text: `Answer ${missQ.length} question${missQ.length === 1 ? '' : 's'} competitors / People Also Ask cover, e.g. “${missQ[0].q}”.`
    });
  for (const c of ownCheck.checks)
    if (c.state === 'fail' && !/Word count|H2 sections|topic terms/.test(c.label))
      out.push({
        impact: /Keyword in title|first 100|schema|Title|Meta/i.test(c.label) ? 'High' : 'Medium',
        text: `${c.label}${c.note ? ` (now: ${c.note})` : ''}.`
      });
  const compSchema = new Set(all.slice(1).flatMap(x => x.schema));
  const missSchema = [...compSchema].filter(
    s =>
      /FAQPage|HowTo|Article|BlogPosting|Product|Review|VideoObject|BreadcrumbList/.test(s) && !own.schema.includes(s)
  );
  if (missSchema.length)
    out.push({ impact: 'Low', text: `Competitors use schema you don’t: ${missSchema.slice(0, 4).join(', ')}.` });
  if (own.links.filter(l => !l.internal).length < model.medExt)
    out.push({
      impact: 'Low',
      text: `Cite more authoritative sources (competitor median ${model.medExt} external links).`
    });
  const order = { High: 0, Medium: 1, Low: 2 };
  return out.sort((a, b) => order[a.impact] - order[b.impact]).slice(0, 14);
}

export function applyGaps(p, model, own) {
  destructive(
    'Gaps added to the brief: missing terms as keywords, common sections in the outline, open questions, word target',
    () => {
      const termRows = model.terms.filter(t => !termCounts(own.text).get(t.term));
      termRows.slice(0, 15).forEach(t => {
        if (!p.plan.keywords.some(x => normalize(x[0]) === t.term))
          p.plan.keywords.push([t.term, '', '', 'Competitor gap · ' + today()]);
      });
      const root = fixOutline((p.brief.outline ??= makeNode(rawName(p))));
      headingGroups(
        model.items.map(x => x.ex),
        own
      )
        .filter(x => x.count >= Math.ceil(model.n / 2) && !x.ownHeading)
        .forEach(x => {
          if (!root.children.some(c => normalize(c.heading) === normalize(x.label))) {
            const nd = makeNode(x.label);
            nd.suggestions = `Covered by ${x.count}/${model.n} competitors.`;
            root.children.push(nd);
          }
        });
      questionList(
        model.items.map(x => x.ex),
        own,
        p
      )
        .filter(q => !q.own && !q.planned && (q.count >= 2 || q.paa))
        .forEach(q => p.plan.questions.push([q.q, '', 'Competitor gap · ' + today()]));
      const target = Math.round((model.medWords * 1.1) / 50) * 50;
      if (target > (Number(p.meta.wordTarget) || 0)) p.meta.wordTarget = String(target);
      if (!p.brief['Schema type']) {
        const s = model.items.flatMap(x => x.ex.schema).find(x => /BlogPosting|Article|HowTo|Product|Service/.test(x));
        if (s) p.brief['Schema type'] = s;
      }
    }
  );
  S.compMemo = null;
  route();
}

export function gapReport(p, model, own) {
  const kw = p.competitors.keyword || p.brief['Primary keyword'] || '';
  const ownCounts = termCounts(own.text);
  const missT = model.terms
    .filter(t => !ownCounts.get(t.term))
    .slice(0, 25)
    .map(t => t.term);
  const heads = headingGroups(
    model.items.map(x => x.ex),
    own
  )
    .filter(x => !x.ownHeading)
    .slice(0, 15);
  const qs = questionList(
    model.items.map(x => x.ex),
    own,
    p
  )
    .filter(q => !q.own)
    .slice(0, 12);
  return [
    `# Competitor gap: ${rawName(p)}`,
    `Keyword: ${kw}`,
    `Competitors analysed: ${model.items.map(x => (/^https?:/i.test(x.url || '') ? x.url : x.title || 'a pasted page')).join(', ')}`,
    '',
    `Word count: you ${own.words}, competitor median ${Math.round(model.medWords)}`,
    `H2 sections: you ${own.headings.filter(x => x.level === 2).length}, competitor median ${model.medH2}`,
    '',
    '## Missing topic terms',
    missT.map(t => '- ' + t).join('\n') || '- none',
    '',
    '## Sections competitors cover that you do not',
    heads.map(x => `- ${x.label} (${x.count}/${model.n})`).join('\n') || '- none',
    '',
    '## Questions to answer',
    qs.map(q => `- ${q.q} (${q.count}/${model.n}${q.paa ? ', PAA' : ''})`).join('\n') || '- none',
    '',
    '## Competitor titles',
    model.items.map(x => `- ${x.ex.title} (${x.ex.title.length} chars)`).join('\n'),
    '',
    `Your title: ${own.title} (${own.title.length} chars)`,
    `Your meta: ${own.meta} (${own.meta.length} chars)`
  ].join('\n');
}

export function gapCsv(p, model, own) {
  const all = [own, ...model.items.map(x => x.ex)],
    kw = p.competitors.keyword || '';
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [
    [
      'Page',
      'URL',
      'Words',
      'H2',
      'H3',
      'Keyword uses',
      'Title',
      'Title length',
      'Meta description',
      'Meta length',
      'Internal links',
      'External links',
      'Images',
      'Schema',
      'Flesch',
      'Tone',
      'Updated',
      'Topic coverage %'
    ]
  ];
  all.forEach((ex, i) =>
    rows.push([
      i ? '#' + i : 'You',
      i ? model.items[i - 1].url : pageUrl(p),
      ex.words,
      ex.headings.filter(x => x.level === 2).length,
      ex.headings.filter(x => x.level === 3).length,
      kw ? (ex.text.match(kwRegex(kw)) || []).length : '',
      ex.title,
      ex.title.length,
      ex.meta,
      ex.meta.length,
      ex.links.filter(l => l.internal).length,
      ex.links.filter(l => !l.internal).length,
      ex.images.length,
      ex.schema.join(' '),
      ex.words >= 100 ? readability(ex.text) : '',
      toneOf(ex.text).style,
      ex.dates?.modified || ex.dates?.published || '',
      coverageScore(ex, model).score
    ])
  );
  rows.push([]);
  rows.push(['Term', 'Used by', 'Min', 'Max', 'Median', 'You']);
  const oc = termCounts(own.text);
  model.terms.forEach(t => rows.push([t.term, t.df, t.min, t.max, t.med, oc.get(t.term) || 0]));
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
}
