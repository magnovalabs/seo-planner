import { S } from './state.js';
import { topicAuthority } from './clustering.js';
import { competitorModel, ownPageData, termCounts } from './competitor.js';
import { BRIEF_LABELS, LEGACY, STATUSES } from './constants.js';
import { mdToHtml } from './content.js';
import { confirm, destructive, download, toast } from './host.js';
import { applyStructure, parseStructure } from './importers.js';
import { askClaude } from './integrations.js';
import { clustersOf, cur, pages, proj } from './model.js';
import { fixOutline, keywordMapping, makeNode } from './outline.js';
import { perfIndex, periodLabel, summarise } from './performance.js';
import { audit, keywordIndex, outlineLines, pageUrl } from './seo.js';
import { pageTypeOf } from './site.js';
import {
  addDays,
  escHtml,
  filledRows,
  hostOf,
  nameOf,
  normalize,
  pathKey,
  rawName,
  round2,
  shortUrl,
  slugify,
  today
} from './utils.js';

export function icsFor(list) {
  const esc = s =>
    String(s)
      .replace(/[\\,;]/g, m => '\\' + m)
      .replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SEO Planner//Content calendar//EN', 'CALSCALE:GREGORIAN'];
  for (const e of list) {
    const d = e.page.meta.due;
    if (!d) continue;
    const ds = d.replace(/-/g, ''),
      next = addDays(d, 1).replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.page.id}@seo-planner`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${ds}`,
      `DTEND;VALUE=DATE:${next}`,
      `SUMMARY:${esc(`[${e.page.meta.status}] ${nameOf(e.page)}`)}`,
      `DESCRIPTION:${esc(`${e.type} · keyword: ${e.page.brief['Primary keyword'] || '—'} · owner: ${e.page.meta.owner || '—'}`)}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function aiRows() {
  const out = [];
  for (const e of pages()) for (const r of filledRows(e.page, 'aiCoverage')) out.push({ e, r });
  return out;
}

export function reportChart(cur, prev, notes) {
  if (!cur.length) return '';
  const W = 760,
    H = 220,
    L = 46,
    R = 10,
    T = 12,
    B = 26,
    vals = [...cur, ...prev].map(r => Number(r.clicks) || 0),
    hi = Math.max(1, ...vals),
    n = Math.max(cur.length, prev.length);
  const X = i => L + (n > 1 ? i / (n - 1) : 0.5) * (W - L - R),
    Y = v => H - B - (v / hi) * (H - T - B);
  const line = (rows, color, dash = '') =>
    `<polyline fill="none" stroke="${color}" stroke-width="2.2" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${rows.map((r, i) => `${X(i).toFixed(1)},${Y(Number(r.clicks) || 0).toFixed(1)}`).join(' ')}"/>`;
  const marks = (notes || [])
    .map(nt => {
      const i = cur.findIndex(r => r.date === nt.date);
      return i < 0
        ? ''
        : `<line x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H - B}" stroke="#d97706" stroke-dasharray="3 3"/><text x="${X(i) + 3}" y="${T + 10}" font-size="10" fill="#b45309">${escHtml(nt.text.slice(0, 24))}</text>`;
    })
    .join('');
  const grid = [0, 0.5, 1]
    .map(
      f =>
        `<line x1="${L}" x2="${W - R}" y1="${Y(hi * f)}" y2="${Y(hi * f)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${Y(hi * f) + 4}" font-size="11" text-anchor="end" fill="#6b7280">${Math.round(hi * f)}</text>`
    )
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Clicks per day">${grid}${line(prev, '#9ca3af', '5 4')}${line(cur, 'var(--brand)')}${marks}<text x="${L}" y="${H - 6}" font-size="11" fill="#6b7280">${cur[0].date}</text><text x="${W - R}" y="${H - 6}" font-size="11" text-anchor="end" fill="#6b7280">${cur[cur.length - 1].date}</text></svg>`;
}

export function buildReport(o) {
  const p = proj(),
    c = cur().client,
    pi = perfIndex(),
    t = p.tracking,
    idx = keywordIndex(pages());
  const A = pi.a?.totals,
    B = pi.b?.totals,
    G = pi.ga?.totals,
    GB = pi.gb?.totals;
  const pct = (a, b) =>
    a === '' || b === '' || b == null || !Number(b)
      ? ''
      : `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%</span>`;
  const pos = (a, b) =>
    a === '' || b === '' || b == null
      ? ''
      : `<span class="${a <= b ? 'up' : 'down'}">${a <= b ? '▲' : '▼'} ${Math.abs(a - b).toFixed(1)}</span>`;
  const kpi = (label, val, d, goal) =>
    `<div class="kpi"><div class="kl">${label}</div><div class="kv">${val}</div><div class="kd">${d || ''}</div>${goal ? `<div class="goal"><i style="width:${Math.min(100, goal.pct)}%"></i></div><div class="kd">${goal.text}</div>` : ''}</div>`;
  const list = pages(),
    byStatus = STATUSES.map(s => [s, list.filter(e => e.page.meta.status === s).length]).filter(x => x[1]);
  const topPages = [...(pi.a?.pages.values() || [])].sort((x, y) => y.clicks - x.clicks).slice(0, 10);
  const topQueries = [...(pi.a?.queries.values() || [])].sort((x, y) => y.clicks - x.clicks).slice(0, 10);
  const tracked = t.tracked.slice(0, 15).map(x => {
    const cq = pi.a?.queries.get(normalize(x.q)),
      pq = pi.b?.queries.get(normalize(x.q));
    return { q: x.q, pos: cq?.position ?? '', prev: pq?.position ?? '' };
  });
  const ai = aiRows(),
    cited = ai.filter(x => /with link/i.test(x.r[3] || '')).length;
  const sec = (key, title, html) => (o.sections[key] && html ? `<section><h2>${title}</h2>${html}</section>` : '');
  const goalClicks = Number(t.goals?.clicks) || 0,
    goalPub = Number(t.goals?.published) || 0,
    pub = list.filter(e => e.page.meta.status === 'Published').length;
  const table = (heads, rows) =>
    `<table><thead><tr>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const body = [
    `<header><div>${o.logo ? `<img src="${escHtml(o.logo)}" alt="" class="logo">` : ''}<div class="eyebrow">${escHtml(o.agency || 'SEO report')}</div><h1>${escHtml(o.title)}</h1><p class="muted">${escHtml(c.name)}${c.website ? ' · ' + escHtml(c.website) : ''} · ${pi.A ? escHtml(periodLabel(pi.A).split(' · ')[0]) : escHtml(today())}${pi.B ? ' vs ' + escHtml(periodLabel(pi.B).split(' · ')[0]) : ''}</p></div></header>`,
    o.summary.trim() ? `<section class="summary"><h2>Summary</h2>${mdToHtml(o.summary)}</section>` : '',
    sec(
      'kpis',
      'Search performance',
      A
        ? `<div class="kpis">${kpi('Clicks', A.clicks.toLocaleString(), pct(A.clicks, B?.clicks ?? ''), goalClicks ? { pct: (A.clicks / goalClicks) * 100, text: `${Math.round((A.clicks / goalClicks) * 100)}% of goal (${goalClicks.toLocaleString()})` } : null)}${kpi('Impressions', A.impressions.toLocaleString(), pct(A.impressions, B?.impressions ?? ''))}${kpi('Avg. CTR', A.ctr === '' ? '—' : A.ctr.toFixed(2) + '%', '')}${kpi('Avg. position', A.position === '' ? '—' : A.position.toFixed(1), pos(A.position, B?.position ?? ''))}${G ? kpi('Sessions (GA4)', G.sessions.toLocaleString(), pct(G.sessions, GB?.sessions ?? '')) + kpi('Key events', G.conversions.toLocaleString(), pct(G.conversions, GB?.conversions ?? '')) : ''}</div>${o.sections.trend ? reportChart(pi.a.daily, pi.b?.daily || [], o.sections.notes ? t.notes : []) : ''}`
        : '<p class="muted">No Search Console data for this period.</p>'
    ),
    sec(
      'pages',
      'Top pages',
      topPages.length
        ? table(
            ['Page', 'Clicks', 'Impressions', 'Position'],
            topPages.map(x => [
              escHtml(shortUrl(x.label)),
              x.clicks.toLocaleString(),
              x.impressions.toLocaleString(),
              x.position === '' ? '—' : x.position.toFixed(1)
            ])
          )
        : ''
    ),
    sec(
      'queries',
      'Top search queries',
      topQueries.length
        ? table(
            ['Query', 'Clicks', 'Impressions', 'Position'],
            topQueries.map(x => [
              escHtml(x.label),
              x.clicks.toLocaleString(),
              x.impressions.toLocaleString(),
              x.position === '' ? '—' : x.position.toFixed(1)
            ])
          )
        : ''
    ),
    sec(
      'tracked',
      'Keyword rankings',
      tracked.length
        ? table(
            ['Keyword', 'Position', 'Change'],
            tracked.map(x => [escHtml(x.q), x.pos === '' ? '—' : x.pos.toFixed(1), pos(x.pos, x.prev)])
          )
        : ''
    ),
    sec(
      'content',
      'Content plan progress',
      `<div class="kpis">${kpi('Pages planned', list.length, `${clustersOf(S.map).length} topic clusters`)}${kpi('Published', pub, '', goalPub ? { pct: (pub / goalPub) * 100, text: `${pub}/${goalPub} goal` } : null)}${kpi('Avg. SEO readiness', Math.round(list.reduce((s, e) => s + audit(e, idx).score, 0) / list.length) + '%', '')}</div>${table(
        ['Status', 'Pages'],
        byStatus.map(([s, n]) => [s, n])
      )}${o.internal ? '' : ''}`
    ),
    sec(
      'clusters',
      'Topic clusters',
      table(
        ['Cluster', 'Pages', 'Published', 'Topic authority'],
        clustersOf(S.map).map(cl => [
          escHtml(nameOf(cl)),
          cl.topics.length + 1,
          [cl, ...cl.topics].filter(x => x.meta.status === 'Published').length,
          topicAuthority(cl, idx) + '/100'
        ])
      )
    ),
    sec(
      'ai',
      'AI search visibility',
      ai.length
        ? `<p>${ai.length} AI prompts tracked · cited with a link in <strong>${cited}</strong> (${Math.round((cited / ai.length) * 100)}%).</p>`
        : ''
    ),
    sec(
      'notes',
      'What we did',
      t.notes?.length
        ? `<ul>${t.notes
            .slice()
            .sort((x, y) => String(y.date).localeCompare(String(x.date)))
            .slice(0, 12)
            .map(n => `<li><strong>${n.date}</strong> · ${escHtml(n.text)}</li>`)
            .join('')}</ul>`
        : ''
    ),
    o.next.trim() ? `<section><h2>Next steps</h2>${mdToHtml(o.next)}</section>` : ''
  ].join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(o.title)}</title><style>
:root{--brand:${o.color || '#2549a5'}}*{box-sizing:border-box}body{margin:0;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:#fff}main{max-width:900px;margin:auto;padding:36px 24px}
header{border-bottom:4px solid var(--brand);padding-bottom:16px;margin-bottom:20px}.logo{max-height:48px;margin-bottom:8px}.eyebrow{color:var(--brand);font-weight:700;text-transform:uppercase;letter-spacing:.1em;font-size:12px}h1{margin:4px 0;font-size:30px}h2{font-size:19px;margin:28px 0 10px;color:var(--brand)}.muted{color:#6b7280}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:8px 0 14px}.kpi{border:1px solid #e5e7eb;border-radius:10px;padding:12px}.kl{font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.06em}.kv{font-size:24px;font-weight:700}.kd{font-size:12px}.up{color:#15803d;font-weight:700}.down{color:#b91c1c;font-weight:700}
.goal{height:6px;background:#e5e7eb;border-radius:9px;overflow:hidden;margin:6px 0 2px}.goal i{display:block;height:100%;background:var(--brand)}
table{width:100%;border-collapse:collapse;font-size:14px;margin:6px 0}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #e5e7eb}th{font-size:12px;color:#6b7280;text-transform:uppercase}
.summary{background:#f8fafc;border-left:4px solid var(--brand);padding:4px 16px;border-radius:6px}.print{position:fixed;top:12px;right:12px;background:var(--brand);color:#fff;border:0;border-radius:8px;padding:10px 14px;font-weight:700;cursor:pointer}
footer{margin-top:30px;font-size:12px;color:#9ca3af}@media print{.print{display:none}main{padding:0}section{break-inside:avoid}}
</style></head><body><button class="print" onclick="window.print()">Print / save as PDF</button><main>${body}<footer>Prepared ${today()}${o.agency ? ' by ' + escHtml(o.agency) : ''}. Data: Google Search Console${pi.ga ? ', Google Analytics 4' : ''} and the project’s content plan.</footer></main></body></html>`;
}

export const WRITER_SYSTEM =
  'You are an expert SEO content writer and editor. Write helpful, accurate, people-first content that shows real expertise. Use clear, simple English, short paragraphs, descriptive headings and natural keyword use (never stuff keywords). Do not invent statistics, prices, studies or quotes; where a number or source is needed, write [ADD SOURCE] so the editor can fill it in. Output GitHub-flavoured Markdown only, with no preamble or closing remarks.';

export function briefContext(p) {
  const b = p.brief,
    lines = [];
  const add = (k, v) => {
    if (String(v || '').trim()) lines.push(`${k}: ${String(v).trim()}`);
  };
  add('Page title', rawName(p));
  add('Primary keyword', b['Primary keyword']);
  add('Search intent', b['Page intent']);
  add('Audience', b['Audience']);
  add('Tone of voice', b['Tone of voice']);
  add('Content goal', b['Content goal']);
  add('Call to action', b['Call to action']);
  add('Content angle', b['Content angle']);
  add('Target length (words)', p.meta.wordTarget);
  const kws = filledRows(p, 'keywords')
    .map(r => r[0].trim())
    .slice(0, 30);
  if (kws.length) add('Keywords to cover naturally', kws.join(', '));
  const outline = outlineLines(b.outline, 1, [], false);
  if (outline.length > 1) lines.push('Planned structure (keep these headings and notes):\n' + outline.join('\n'));
  const qs = filledRows(p, 'questions').map(r => r[0].trim());
  if (qs.length) add('Questions to answer', qs.join(' | '));
  const links = filledRows(p, 'links').map(r => `[${r[1] || r[0]}](${/^(https?:|\/)/.test(r[0]) ? r[0] : '#'})`);
  if (links.length) add('Internal links to include (use these exact Markdown links where they fit)', links.join(', '));
  const ext = filledRows(p, 'externalLinks').map(r => `[${r[1] || hostOf(r[0])}](${r[0]})`);
  if (ext.length) add('Sources you may cite', ext.join(', '));
  const m = competitorModel(p);
  if (m) {
    const own = ownPageData(p),
      oc = termCounts(own.text);
    add(
      'Topic terms competitors use that are missing',
      m.terms
        .filter(t => !oc.get(t.term))
        .slice(0, 20)
        .map(t => t.term)
        .join(', ')
    );
    add('Competitor median length', Math.round(m.medWords));
  }
  return lines.join('\n');
}

export async function aiOutline(p, after) {
  if (!S.ws.settings.anthropicKey) return toast('Add your Claude API key in Settings first.');
  toast('Claude is planning the outline…');
  try {
    const out = await askClaude(
      `Create an SEO content outline for this page. Use Markdown headings (# for H1, ## H2, ### H3). Under each heading add a line "Keywords: …" (2–4 keywords from the list that fit that section) and, where useful, "Notes: …" with what the section must cover. Include a "## Frequently asked questions" section with ### questions. Match the search intent; 6–10 H2s.\n\n${briefContext(p)}`,
      { maxTokens: 6000 }
    );
    const items = parseStructure(out, 'outline.md');
    if (!items.length) throw new Error('Claude did not return headings. Try again.');
    const root = fixOutline((p.brief.outline ??= makeNode(rawName(p))));
    const mode = root.children.length
      ? confirm('Replace the current headings with Claude’s outline? (Cancel = add below)')
        ? 'replace'
        : 'append'
      : 'replace';
    destructive(`AI outline added (${items.length} headings)`, () =>
      applyStructure(root, items, { mode, source: 'Claude' })
    );
    after?.();
  } catch (err) {
    toast(err.message);
  }
}

export function exportCsv() {
  const list = pages(),
    idx = keywordIndex(list);
  const legacy = LEGACY.filter(l => list.some(e => (e.page.brief?.[l] ?? '').trim()));
  const head = [
    'Page type',
    'Map level',
    'Title',
    'Parent page',
    'Pillar',
    'Status',
    'Priority',
    'Target word count',
    'Owner',
    'Due date',
    'SEO score',
    'Page URL',
    'Clicks (GSC)',
    'Impressions (GSC)',
    'CTR % (GSC)',
    'Avg. position (GSC)',
    'Top query (GSC)',
    'Sessions (GA4)',
    'Keyword',
    'Monthly volume',
    'Intent',
    'Data source',
    'Mapped heading',
    'Internal link target',
    'Anchor text',
    'Question',
    'Answer',
    'Google suggestion',
    'External link URL',
    'External anchor text',
    'AI query',
    'AI model',
    'AI intent',
    'Cited in AI answer',
    ...BRIEF_LABELS,
    ...legacy,
    'Outline',
    'Custom column name',
    'Custom column value'
  ];
  const rows = [head];
  const push = o => rows.push(head.map(c => o[c] ?? ''));
  const pi = perfIndex();
  const perfCols = p => {
    const u = pageUrl(p),
      k = u ? pathKey(u) : '',
      x = k && pi.a ? pi.a.pages.get(k) : null,
      g = k && pi.ga ? pi.ga.pages.get(k) : null;
    const top = x
      ? [...(pi.a.qpByPage.get(k)?.sub.entries() || [])]
          .map(([q, rs]) => [q, summarise(rs)])
          .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions)[0]?.[0] || ''
      : '';
    return x || g
      ? {
          'Clicks (GSC)': x?.clicks ?? '',
          'Impressions (GSC)': x?.impressions ?? '',
          'CTR % (GSC)': x && x.ctr !== '' ? round2(x.ctr) : '',
          'Avg. position (GSC)': x && x.position !== '' ? round2(x.position) : '',
          'Top query (GSC)': top,
          'Sessions (GA4)': g?.sessions ?? ''
        }
      : {};
  };
  for (const e of list) {
    const p = e.page;
    if (e.type !== 'Pillar' && !rawName(p).trim()) continue;
    const base = {
      'Page type': pageTypeOf(e),
      'Map level': e.type === 'Supporting topic' && e.depth ? 'Sub-page' : e.type,
      Title: rawName(p),
      Pillar: e.type === 'Site page' ? '' : rawName(e.chain[0]),
      'Parent page': e.parent ? rawName(e.parent) : ''
    };
    const pageRow = {
      ...base,
      Status: p.meta.status,
      Priority: p.meta.priority,
      'Target word count': p.meta.wordTarget,
      Owner: p.meta.owner,
      'Due date': p.meta.due,
      'SEO score': audit(e, idx).score + '%',
      'Page URL': pageUrl(p),
      ...perfCols(p),
      Outline: outlineLines(p.brief.outline, 1, [], false).join('\n')
    };
    for (const l of [...BRIEF_LABELS, ...legacy]) pageRow[l] = p.brief[l] ?? '';
    push(pageRow);
    const km = keywordMapping(p);
    for (const r of filledRows(p, 'keywords')) {
      const m = km.find(x => normalize(x.kw) === normalize(r[0]));
      push({
        ...base,
        Keyword: r[0],
        'Monthly volume': r[1],
        Intent: r[2],
        'Data source': r[3],
        'Mapped heading': m?.node ? `H${m.lvl}: ${m.node.heading}` : ''
      });
    }
    for (const r of filledRows(p, 'links')) push({ ...base, 'Internal link target': r[0], 'Anchor text': r[1] });
    for (const r of filledRows(p, 'questions')) push({ ...base, Question: r[0], Answer: r[1], 'Data source': r[2] });
    for (const r of filledRows(p, 'suggestions')) push({ ...base, 'Google suggestion': r[0], 'Data source': r[1] });
    for (const r of filledRows(p, 'externalLinks'))
      push({ ...base, 'External link URL': r[0], 'External anchor text': r[1] });
    for (const r of filledRows(p, 'aiCoverage'))
      push({ ...base, 'AI query': r[0], 'AI model': r[1], 'AI intent': r[2], 'Cited in AI answer': r[3] });
    for (const r of p.plan.customColumns)
      if (r[0].trim() || r[1].trim()) push({ ...base, 'Custom column name': r[0], 'Custom column value': r[1] });
  }
  const esc = v => {
    v = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"', '""') + '"';
  };
  download(
    `${slugify(cur().client.name) || 'client'}-${slugify(proj().name) || 'project'}-topic-map.csv`,
    '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n'),
    'text/csv;charset=utf-8'
  );
}
