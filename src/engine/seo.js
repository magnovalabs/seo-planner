import { S } from './state.js';
import { BRIEF, INTENTS, NODE_FIELDS } from './constants.js';
import { schemaEntities } from './entities.js';
import { changed } from './host.js';
import { clustersOf, topicKids } from './model.js';
import { keywordMapping, walkOutline } from './outline.js';
import { MONEY_TYPES, SCHEMA_BY_TYPE, pageTypeOf } from './site.js';
import {
  countWords,
  filledRows,
  nameOf,
  normalize,
  rawName,
  readability,
  slugify,
  titleCase,
  writingText
} from './utils.js';

export function classifyIntent(q) {
  const s = ' ' + normalize(q) + ' ';
  if (
    /\b(buy|order|hire|book|booking|coupon|discount|deal|deals|for sale|near me|shop|subscribe|download|quote|appointment)\b/.test(
      s
    )
  )
    return 'Transactional';
  if (
    /\b(best|top|vs|versus|review|reviews|compare|comparison|alternative|alternatives|price|prices|pricing|cost|costs|cheap|cheapest|affordable)\b/.test(
      s
    )
  )
    return 'Commercial';
  if (/\b(login|log in|sign in|website|official|contact|address|phone number|hours)\b/.test(s)) return 'Navigational';
  return 'Informational';
}

export function toneOf(text) {
  const words = countWords(text) || 1;
  const sents = String(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .filter(x => countWords(x) >= 3);
  const per100 = re => ((String(text).match(re) || []).length / words) * 100;
  const you = per100(/\b(you|your|you're|yours|yourself)\b/gi),
    we = per100(/\b(we|our|ours|us)\b/gi),
    contractions = per100(/\b\w+['’](s|re|ll|ve|d|t|m)\b/gi);
  const avg = sents.length ? words / sents.length : 0,
    excl = (String(text).match(/!/g) || []).length;
  const pos = per100(
      /\b(best|easy|simple|proven|safe|fast|effective|trusted|expert|free|guaranteed|amazing|great)\b/gi
    ),
    neg = per100(/\b(risk|risks|pain|painful|expensive|problem|mistake|mistakes|fail|failure|danger|worst|avoid)\b/gi);
  const formality =
    avg > 21 && contractions < 0.4 && you < 1.5
      ? 'Formal'
      : you >= 2 || contractions >= 0.8
        ? 'Conversational'
        : 'Neutral';
  const style = [
    formality,
    you >= 2 ? 'reader-focused' : '',
    we >= 1.5 ? 'brand voice (we/our)' : '',
    excl >= 4 ? 'energetic' : '',
    pos - neg > 1 ? 'promotional' : neg - pos > 1 ? 'problem-focused' : ''
  ]
    .filter(Boolean)
    .join(', ');
  return {
    formality,
    style,
    you,
    we,
    contractions,
    avgSentence: avg,
    exclamations: excl,
    positive: pos,
    negative: neg
  };
}

export function keywordIndex(list) {
  const idx = new Map();
  for (const e of list) {
    const k = normalize(e.page.brief?.['Primary keyword']);
    if (!k) continue;
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push(e);
  }
  return idx;
}

export function pageUrl(p, absoluteOnly = false) {
  const b = p.brief ?? {};
  const origin = (b['Site origin'] || S.map.brief?.['Site origin'] || '').trim().replace(/\/+$/, '');
  const path = (b['Parent path'] ?? '').trim().replace(/^\/+|\/+$/g, '');
  const slug = (b['URL slug'] ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!slug && !path) return p.meta?.pageType === 'Home' ? (origin ? origin + '/' : absoluteOnly ? '' : '/') : '';
  const rel = '/' + [path, slug].filter(Boolean).join('/');
  return origin ? origin + rel : absoluteOnly ? '' : rel;
}

export function audit(e, idx) {
  const p = e.page,
    b = p.brief ?? {};
  const kwRaw = (b['Primary keyword'] ?? '').trim(),
    kw = normalize(kwRaw);
  const has = t => !!kw && normalize(t).includes(kw);
  const kwCheck = (ok, miss = 'warn') => (!kw ? 'fail' : ok ? 'pass' : miss);
  const title = (b['SEO title'] ?? '').trim(),
    meta = (b['Meta description'] ?? '').trim(),
    slug = (b['URL slug'] ?? '').trim();
  const h1 = (b.outline?.heading ?? '').trim() || rawName(p);
  let h2 = 0;
  walkOutline(b.outline, (n, l) => {
    if (l === 2 && String(n.heading ?? '').trim()) h2++;
  });
  const links = filledRows(p, 'links'),
    ext = filledRows(p, 'externalLinks'),
    qs = filledRows(p, 'questions');
  const text = writingText(b),
    words = countWords(text),
    target = Number(p.meta?.wordTarget) || 0;
  const intro = (b['Introduction and quick answer'] ?? '').trim() || text.trim().split(/\s+/).slice(0, 120).join(' ');
  const dups = kw ? (idx.get(kw) ?? []).filter(x => x.page !== p) : [];
  const flesch = words >= 100 ? readability(text) : null;
  const kwSlug = slugify(kwRaw).split('-').filter(Boolean),
    slugWords = slugify(slug, false).split('-');
  const C = [];
  const add = (group, label, state, tip) => C.push({ group, label, state, tip });
  add('Strategy', 'Primary keyword chosen', kw ? 'pass' : 'fail', 'Choose one main search query for this page.');
  add(
    'Strategy',
    'Search intent defined',
    (b['Page intent'] ?? '').trim() ? 'pass' : 'fail',
    'Match the format to what searchers want: learn, compare, buy or find.'
  );
  if (kw)
    add(
      'Strategy',
      dups.length ? 'Keyword cannibalization' : 'Primary keyword is unique',
      dups.length ? 'fail' : 'pass',
      dups.length
        ? 'Also targeted by: ' +
            dups.map(x => nameOf(x.page)).join(', ') +
            '. Pick a different keyword or merge the pages.'
        : ''
    );
  add(
    'Metadata',
    `SEO title: ${title.length} characters`,
    !title ? 'fail' : title.length >= 30 && title.length <= 60 ? 'pass' : 'warn',
    'Aim for 30–60 characters so it isn’t cut off in results.'
  );
  add(
    'Metadata',
    'Keyword in SEO title',
    has(title) ? 'pass' : 'fail',
    'Put the primary keyword near the start of the title.'
  );
  add(
    'Metadata',
    `Meta description: ${meta.length} characters`,
    !meta ? 'fail' : meta.length >= 120 && meta.length <= 160 ? 'pass' : 'warn',
    'Aim for 120–160 characters with a clear benefit and call to action.'
  );
  add(
    'Metadata',
    'Keyword in meta description',
    kwCheck(has(meta)),
    'Google bolds matching terms, which helps click-through rate.'
  );
  add(
    'Metadata',
    'Keyword in URL slug',
    !slug ? 'fail' : kwCheck(kwSlug.every(w => slugWords.includes(w))),
    'Short, lowercase, hyphenated slug containing the keyword.'
  );
  add(
    'Metadata',
    'Canonical URL set',
    (b['Canonical URL'] ?? '').trim() ? 'pass' : 'warn',
    'Avoids duplicate-URL issues (tracking parameters, http/https).'
  );
  add('Structure', 'Keyword in H1', kwCheck(has(h1)), 'The H1 should closely match the search query.');
  add(
    'Structure',
    `H2 sections: ${h2}`,
    h2 >= 3 ? 'pass' : h2 ? 'warn' : 'fail',
    'Cover the topic in at least 3 H2 sections. Try “Suggest outline”.'
  );
  add(
    'Structure',
    `FAQ questions: ${qs.length}`,
    qs.length >= 3 ? 'pass' : qs.length ? 'warn' : 'fail',
    'Answer People Also Ask questions to cover more long-tail queries.'
  );
  const km = keywordMapping(p).filter(r => r.source === 'Keyword');
  if (km.length) {
    const m = km.filter(r => r.node).length;
    add(
      'Structure',
      `Keywords mapped to headings: ${m}/${km.length}`,
      m === km.length ? 'pass' : m ? 'warn' : 'fail',
      'Give every researched keyword a home section. Use “Auto-map” in Keyword mapping.'
    );
  }
  add(
    'Links',
    `Internal links: ${links.length}`,
    links.length >= 3 ? 'pass' : links.length ? 'warn' : 'fail',
    'Link to the pillar, parent cluster and related articles. Try “Suggest internal links”.'
  );
  if (e.parent) {
    const targets = [rawName(e.parent), e.parent.brief?.['Primary keyword'], pageUrl(e.parent)]
      .map(normalize)
      .filter(Boolean);
    add(
      'Links',
      'Links up to parent page',
      links.some(r => targets.includes(normalize(r[0]))) ? 'pass' : 'warn',
      `Link to “${nameOf(e.parent)}” to strengthen the cluster.`
    );
  }
  add(
    'Links',
    `External sources: ${ext.length}`,
    ext.length ? 'pass' : 'warn',
    'Cite at least one authoritative source to support E-E-A-T.'
  );
  add(
    'Content',
    `Word count: ${words.toLocaleString()}${target ? ' / ' + target.toLocaleString() : ''}`,
    target
      ? words >= target
        ? 'pass'
        : words >= target * 0.6
          ? 'warn'
          : 'fail'
      : words >= 600
        ? 'pass'
        : words
          ? 'warn'
          : 'fail',
    target
      ? 'Cover the topic fully. Length should match what already ranks, without padding.'
      : 'Set a target word count based on top-ranking pages.'
  );
  add(
    'Content',
    'Keyword in introduction',
    kwCheck(has(intro)),
    'Mention the keyword and answer the query in the first 100 words.'
  );
  if (flesch != null)
    add(
      'Content',
      `Readability: ${flesch} (Flesch)`,
      flesch >= 60 ? 'pass' : flesch >= 40 ? 'warn' : 'fail',
      'Use shorter sentences and simpler words. 60+ is easy for most readers.'
    );
  add(
    'Publishing',
    'Schema type chosen',
    (b['Schema type'] ?? '').trim() ? 'pass' : 'warn',
    'Structured data helps search engines understand the page.'
  );
  add(
    'Publishing',
    'Image alt text planned',
    (b['Image and alt text notes'] ?? '').trim() ? 'pass' : 'warn',
    'Describe images for accessibility and image search.'
  );
  if (MONEY_TYPES.has(pageTypeOf(e)))
    add(
      'Strategy',
      'Call to action defined',
      (b['Call to action'] ?? '').trim() ? 'pass' : 'fail',
      'Money, landing and location pages need one clear next step (book, buy, call).'
    );
  if (pageTypeOf(e) === 'Location page' && p.meta.location)
    add(
      'Metadata',
      'Location in SEO title',
      normalize(title).includes(normalize(p.meta.location)) ? 'pass' : 'warn',
      'Name the city/area in the title for local searches.'
    );
  const score = Math.round(
    (C.reduce((n, c) => n + (c.state === 'pass' ? 1 : c.state === 'warn' ? 0.5 : 0), 0) / C.length) * 100
  );
  return { checks: C, score, words, flesch };
}

export function issuesFor(list, idx) {
  const out = [],
    seen = new Set();
  const push = i => {
    if (!seen.has(i.text)) {
      seen.add(i.text);
      out.push(i);
    }
  };
  for (const es of idx.values())
    if (es.length > 1)
      push({
        level: 'error',
        text: `Cannibalization: “${es[0].page.brief['Primary keyword'].trim()}” is the primary keyword of ${es.map(e => nameOf(e.page)).join(', ')}`,
        page: es[1].page
      });
  for (const e of list)
    for (const r of filledRows(e.page, 'keywords')) {
      const owner = (idx.get(normalize(r[0])) ?? []).find(o => o.page !== e.page);
      if (owner)
        push({
          level: 'warn',
          text: `Overlap: “${r[0].trim()}” is listed on ${nameOf(e.page)} but is the primary keyword of ${nameOf(owner.page)}`,
          page: e.page
        });
    }
  for (const c of clustersOf(S.map))
    if (c.topics.length < 3)
      push({
        level: 'warn',
        text: `Thin cluster: “${nameOf(c)}” has ${c.topics.length} supporting topic${c.topics.length === 1 ? '' : 's'}. Aim for 3+ to build topical authority.`,
        page: c
      });
  const unnamed = list.filter(e => !rawName(e.page).trim());
  if (unnamed.length)
    push({
      level: 'warn',
      text: `${unnamed.length} page${unnamed.length === 1 ? ' has' : 's have'} no name`,
      page: unnamed[0].page
    });
  const noKw = list.filter(e => !normalize(e.page.brief?.['Primary keyword']));
  if (noKw.length)
    push({
      level: 'info',
      text: `${noKw.length} page${noKw.length === 1 ? '' : 's'} without a primary keyword`,
      page: noKw[0].page
    });
  return out;
}

export function suggestTitle(e) {
  const b = e.page.brief,
    kw = (b['Primary keyword'] || '').trim(),
    name = rawName(e.page).trim();
  let t;
  if (!kw) t = name;
  else if (normalize(name).startsWith(normalize(kw))) t = name;
  else if (/commercial|transactional/i.test(b['Page intent'] || ''))
    t = `${titleCase(kw)}: Compare Options, Features & Pricing`;
  else if (e.type === 'Pillar') t = `${titleCase(kw)}: The Complete Guide`;
  else if (normalize(name).includes(normalize(kw))) t = name;
  else t = `${titleCase(kw)}: ${name}`;
  if (kw && t.length < 40 && !t.includes(':')) {
    const s =
      t +
      (e.type === 'Pillar'
        ? ': The Complete Guide'
        : /commercial|transactional/i.test(b['Page intent'] || '')
          ? ': Compare Your Options'
          : ': A Step-by-Step Guide');
    if (s.length <= 60) t = s;
  }
  if (t.length > 60) t = t.slice(0, 60).replace(/[\s:,&—-]+\S*$/, '');
  return t;
}

export function suggestMeta(e) {
  const b = e.page.brief,
    kw = (b['Primary keyword'] || rawName(e.page)).trim().toLowerCase();
  const aud = (b['Audience'] || '').trim(),
    cta = (b['Call to action'] || '').trim();
  let m = /commercial|transactional/i.test(b['Page intent'] || '')
    ? `Compare ${kw} options, features and pricing${aud ? ' for ' + aud : ''}. See what matters before you choose.`
    : `Learn ${kw} step by step${aud ? ' for ' + aud : ''}: key concepts, common mistakes and practical examples.`;
  if (cta) m += ' ' + cta.replace(/[.!]?$/, '.');
  else if (m.length < 120) m += ' Read the full guide.';
  if (m.length > 160) m = m.slice(0, 157).replace(/\s+\S*$/, '') + '…';
  return m;
}

export function suggestLinks(e) {
  const p = e.page,
    rows = p.plan.links;
  const have = new Set(rows.map(r => normalize(r[0])));
  // a pillar links down to its clusters; a cluster up to its pillar and down to its top-level topics; a topic up
  // to its parent, its cluster and its pillar, down to its sub-pages, and across to a few pages beside it
  const sameLevel = () => e.cluster.topics.filter(t => t !== p && (t.parentId || '') === (p.parentId || ''));
  const targets =
    e.type === 'Pillar'
      ? p.clusters
      : e.type === 'Cluster'
        ? [e.parent, ...topicKids(p, null)]
        : e.type === 'Site page'
          ? [
              e.parent,
              ...(S.map.sitePages || []).filter(x => x.parentId === p.id),
              ...(S.map.sitePages || [])
                .filter(x => x !== p && x.parentId === (p.parentId || '') && x.meta.pageType === p.meta.pageType)
                .slice(0, 3)
            ].filter(Boolean)
          : [...new Set([e.parent, e.cluster, e.chain[0], ...topicKids(e.cluster, p), ...sameLevel().slice(0, 3)])];
  let added = 0;
  for (const t of targets) {
    if (!rawName(t).trim()) continue;
    const target = pageUrl(t) || rawName(t).trim();
    if (have.has(normalize(target)) || have.has(normalize(rawName(t)))) continue;
    rows.push([target, (t.brief?.['Primary keyword'] || rawName(t)).trim()]);
    have.add(normalize(target));
    added++;
  }
  if (added) changed();
  return added;
}

export function jsonLd(e) {
  const p = e.page,
    b = p.brief ?? {},
    v = k => (b[k] ?? '').trim();
  const url = v('Canonical URL') || pageUrl(p, true) || undefined;
  const name = v('SEO title') || rawName(p);
  const desc = v('Meta description') || undefined;
  const type =
    v('Schema type') || SCHEMA_BY_TYPE[pageTypeOf(e)] || (e.type === 'Supporting topic' ? 'BlogPosting' : 'Article');
  const today = new Date().toISOString().slice(0, 10);
  const qs = filledRows(p, 'questions');
  const graph = [];
  if (type === 'Article' || type === 'BlogPosting') {
    const kws = [v('Primary keyword'), ...filledRows(p, 'keywords').map(r => r[0].trim())]
      .filter((x, i, a) => x && a.indexOf(x) === i)
      .slice(0, 10);
    graph.push({
      '@type': type,
      headline: name.slice(0, 110),
      description: desc,
      url,
      mainEntityOfPage: url,
      image: 'https://example.com/featured-image.jpg',
      author: { '@type': 'Person', name: p.meta?.owner || 'Author name' },
      publisher: { '@type': 'Organization', name: 'Your brand' },
      datePublished: p.meta?.due || today,
      dateModified: today,
      keywords: kws.join(', ') || undefined
    });
  } else if (type === 'HowTo') {
    const steps = (b.outline?.children ?? []).filter(n => n.heading.trim());
    graph.push({
      '@type': 'HowTo',
      name,
      description: desc,
      step: steps.map((n, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        name: n.heading.trim(),
        text: n.suggestions.trim() || n.heading.trim()
      }))
    });
  } else if (type !== 'FAQPage') graph.push({ '@type': type, name, description: desc, url });
  if (type === 'FAQPage' || qs.length)
    graph.push({
      '@type': 'FAQPage',
      mainEntity: qs.map(r => ({
        '@type': 'Question',
        name: r[0].trim(),
        acceptedAnswer: { '@type': 'Answer', text: (r[1] || '').trim() || 'Add a concise answer here.' }
      }))
    });
  if (graph[0] && graph[0]['@type'] !== 'FAQPage') Object.assign(graph[0], schemaEntities(p));
  if (e.chain.length > 1)
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: e.chain.map((x, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: nameOf(x),
        item: (x === p ? url : pageUrl(x, true)) || undefined
      }))
    });
  return (
    '<script type="application/ld+json">\n' +
    JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2) +
    '\n<\/script>'
  );
}

export function outlineLines(node, level, out, md, depth = 0) {
  if (!node) return out;
  const ind = '  '.repeat(depth);
  out.push(md ? `${ind}- **H${level}:** ${node.heading || '(untitled)'}` : `${ind}H${level}: ${node.heading}`);
  const fmt = (f, r) =>
    r[0].trim() +
    (r.slice(1).some(x => String(x).trim())
      ? ' (' +
        r
          .slice(1)
          .map((x, i) => String(x).trim() && (f.columns[i + 1] === 'Monthly volume' ? x + '/mo' : x))
          .filter(Boolean)
          .join(', ') +
        ')'
      : '');
  const extra = [
    ...NODE_FIELDS.map(f => [
      f.title.replace(/ \(.*/, ''),
      filledRows(node, f.key)
        .map(r => fmt(f, r))
        .join('; ')
    ]),
    ['Secondary keywords', node.secondary],
    ['Supporting terms', node.supporting],
    ['Entities', (node.entities ?? []).filter(s => s.trim()).join(', ')],
    ...(node.customColumns ?? []).map(([k, v]) => [k?.trim() || 'Custom column', v]),
    ['Notes', node.suggestions]
  ];
  for (const [label, val] of extra)
    if (String(val ?? '').trim()) out.push(`${ind}  ${md ? '- ' : ''}${label}: ${String(val).trim()}`);
  for (const c of node.children ?? []) outlineLines(c, c.level ?? Math.min(level + 1, 6), out, md, depth + 1);
  return out;
}

export function briefMarkdown(e, idx) {
  const p = e.page,
    b = p.brief ?? {},
    m = p.meta ?? {},
    a = audit(e, idx),
    L = [],
    v = k => (b[k] ?? '').trim();
  const list = (title, items) => {
    if (items.length) L.push('', '## ' + title, ...items);
  };
  L.push(
    '# ' + nameOf(p),
    '',
    `**Type:** ${e.type}${e.parent ? ` · **Parent:** ${nameOf(e.parent)}` : ''} · **Status:** ${m.status} · **Priority:** ${m.priority || '—'} · **SEO score:** ${a.score}%`
  );
  if (m.owner || m.due) L.push('', `**Owner:** ${m.owner || '—'} · **Due:** ${m.due || '—'}`);
  list(
    'Strategy',
    [
      ['Primary keyword', v('Primary keyword')],
      ['Search intent', v('Page intent')],
      ['Audience', v('Audience')],
      ['Tone of voice', v('Tone of voice')],
      ['Content goal', v('Content goal')],
      ['Call to action', v('Call to action')],
      ['Target length', m.wordTarget ? m.wordTarget + ' words' : ''],
      ['Content angle', v('Content angle')]
    ]
      .filter(x => x[1])
      .map(([k, x]) => `- **${k}:** ${x}`)
  );
  list(
    'SEO metadata',
    [
      ['URL', pageUrl(p)],
      ['Canonical', v('Canonical URL')],
      ['SEO title', v('SEO title') && `${v('SEO title')} (${v('SEO title').length} chars)`],
      ['Meta description', v('Meta description') && `${v('Meta description')} (${v('Meta description').length} chars)`],
      ['Schema', v('Schema type')]
    ]
      .filter(x => x[1])
      .map(([k, x]) => `- **${k}:** ${x}`)
  );
  list('Outline', outlineLines(b.outline, 1, [], true));
  const kws = filledRows(p, 'keywords');
  const kmap = keywordMapping(p);
  if (kws.length)
    L.push(
      '',
      '## Keywords & mapping',
      '',
      '| Keyword | Volume | Intent | Mapped heading |',
      '| --- | ---: | --- | --- |',
      ...kws.map(r => {
        const m = kmap.find(x => normalize(x.kw) === normalize(r[0]));
        return `| ${r[0].trim()} | ${r[1] || '—'} | ${r[2] || '—'} | ${m?.node ? `H${m.lvl}: ${m.node.heading}` : 'Not mapped'} |`;
      })
    );
  list(
    'Questions to answer',
    filledRows(p, 'questions').map(r => `- **${r[0].trim()}**${r[1]?.trim() ? ' — ' + r[1].trim() : ''}`)
  );
  list(
    'Autocomplete ideas',
    filledRows(p, 'suggestions').map(r => '- ' + r[0].trim())
  );
  list(
    'Internal links',
    filledRows(p, 'links').map(r => `- ${r[1]?.trim() ? `“${r[1].trim()}” → ` : ''}${r[0].trim()}`)
  );
  list(
    'External sources',
    filledRows(p, 'externalLinks').map(r => `- ${r[1]?.trim() ? `“${r[1].trim()}” → ` : ''}${r[0].trim()}`)
  );
  list(
    'AI coverage',
    filledRows(p, 'aiCoverage').map(
      r =>
        `- ${r[0].trim()}${[r[1], r[2], r[3]].some(Boolean) ? ' — ' + [r[1], r[2], r[3]].filter(Boolean).join(' · ') : ''}`
    )
  );
  list(
    'Custom fields',
    filledRows(p, 'customColumns').map(r => `- **${r[0].trim()}:** ${r[1] ?? ''}`)
  );
  for (const [label] of [...BRIEF.writing.slice(1), ...BRIEF.publishing])
    if (v(label)) L.push('', '## ' + label, '', v(label));
  if (v('Content')) L.push('', '## Article content', '', v('Content'));
  return L.join('\n');
}

export function parseVolume(v) {
  v = String(v).replace(/[,\s]/g, '');
  if (!v) return '';
  const n = /k$/i.test(v) ? parseFloat(v) * 1000 : /m$/i.test(v) ? parseFloat(v) * 1e6 : parseFloat(v);
  return Number.isFinite(n) ? String(Math.round(n)) : '';
}

export const matchIntent = v =>
  !v.trim() ? '' : INTENTS.find(i => normalize(i).startsWith(normalize(v).slice(0, 4))) || '';
