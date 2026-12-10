// Numbers several screens share, worked out once from the project's pages and imported data.
import { EXPECTED_CTR, QUESTION_RE, dsRows, mapTermIndex } from '@/engine/datasets.js';
import { cur } from '@/engine/model.js';
import { mapPagesByPath, perfIndex, refreshQueue } from '@/engine/performance.js';
import { audit, classifyIntent, keywordIndex } from '@/engine/seo.js';
import { nameOf, normalize, pathKey } from '@/engine/utils.js';
import { allPages, type PageEntry } from '@/store';

export interface PageAudit {
  entry: PageEntry;
  score: number;
  words: number;
  fails: number;
  checks: { group: string; label: string; state: 'pass' | 'warn' | 'fail'; tip: string }[];
}

export function auditAll(): PageAudit[] {
  const list = allPages();
  const idx = keywordIndex(list);
  return list.map(entry => {
    const a = audit(entry, idx);
    return { entry, score: a.score, words: a.words, checks: a.checks, fails: a.checks.filter((c: any) => c.state === 'fail').length };
  });
}

export const STATUS_GROUPS = [
  { id: 'published', label: 'Published', statuses: ['Published'], color: 'var(--viz-solid)' },
  { id: 'review', label: 'In review', statuses: ['In review'], color: 'var(--viz-mid)' },
  { id: 'writing', label: 'Being written', statuses: ['Writing', 'Brief ready'], color: 'var(--viz-soft)' },
  { id: 'update', label: 'Needs update', statuses: ['Needs update'], color: 'var(--rag-amber)' }
] as const;

export function pipeline(list = allPages()) {
  const count = (statuses: readonly string[]) => list.filter(e => statuses.includes(e.page.meta?.status || 'Idea')).length;
  const groups = STATUS_GROUPS.map(g => ({ ...g, value: count(g.statuses) }));
  const started = groups.reduce((n, g) => n + g.value, 0);
  return { groups, notStarted: list.length - started, total: list.length };
}

const num = (v: unknown) => (v === '' || v == null ? null : Number(v));

export interface QueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
  prevPosition: number | null;
  prevClicks: number | null;
  page: string;
  pages: number;
}

/** Every search query of the current period with its change against the comparison period. */
export function queryRows(pi = perfIndex()): QueryRow[] {
  if (!pi.a) return [];
  const out: QueryRow[] = [];
  for (const q of pi.a.queries.values() as Iterable<any>) {
    const prev = pi.b?.queries.get(q.key);
    const byPage = pi.a.qpByQuery.get(q.key)?.sub as Map<string, any[]> | undefined;
    let best = '',
      bestImp = -1;
    if (byPage)
      for (const [page, rows] of byPage) {
        const imp = rows.reduce((n: number, r: any) => n + (Number(r.impressions) || 0), 0);
        if (imp > bestImp) {
          bestImp = imp;
          best = page;
        }
      }
    out.push({
      query: q.label,
      clicks: q.clicks,
      impressions: q.impressions,
      ctr: num(q.ctr),
      position: num(q.position),
      prevPosition: prev ? num(prev.position) : null,
      prevClicks: prev ? prev.clicks : null,
      page: best,
      pages: byPage ? byPage.size : 0
    });
  }
  return out;
}

export const BUCKETS = [
  { label: 'Top 3', max: 3.5, color: 'var(--viz-solid)' },
  { label: '4 to 10', max: 10.5, color: 'var(--viz-mid)' },
  { label: '11 to 20', max: 20.5, color: 'var(--viz-soft)' },
  { label: '21 and below', max: Infinity, color: 'var(--viz-track)' }
] as const;

export function rankBuckets(rows: { position: number | null }[]) {
  const n = [0, 0, 0, 0];
  for (const r of rows) {
    if (r.position == null) continue;
    n[BUCKETS.findIndex(b => r.position! <= b.max)]++;
  }
  return n;
}

export interface Win {
  kind: 'striking' | 'ctr' | 'cannibal' | 'decay';
  title: string;
  detail: string;
  gain: number; // estimated extra clicks per period
  query?: string;
  page?: string;
  pageId?: string;
}

/** What to work on next, from the search data: the four classic "quick win" lists. */
export function quickWins(pi = perfIndex()) {
  const byPath = mapPagesByPath() as Map<string, PageEntry>;
  const idOf = (url: string) => byPath.get(pathKey(url))?.page.id;
  const qs = queryRows(pi);

  const striking: Win[] = qs
    .filter(q => q.position != null && q.position > 3.5 && q.position <= 20.5 && q.impressions >= 30)
    .map(q => {
      const gain = Math.round((q.impressions * (EXPECTED_CTR(3) - EXPECTED_CTR(q.position!))) / 100);
      return { kind: 'striking' as const, title: q.query, detail: `Position ${q.position!.toFixed(1)} with ${q.impressions.toLocaleString()} impressions`, gain, query: q.query, page: q.page, pageId: q.page ? idOf(q.page) : undefined };
    })
    .filter(w => w.gain > 0)
    .sort((a, b) => b.gain - a.gain);

  const ctr: Win[] = qs
    .filter(q => q.position != null && q.position <= 10.5 && q.impressions >= 100 && q.ctr != null && q.ctr < EXPECTED_CTR(q.position) * 0.6)
    .map(q => {
      const gain = Math.round((q.impressions * (EXPECTED_CTR(q.position!) - q.ctr!)) / 100);
      return { kind: 'ctr' as const, title: q.query, detail: `CTR ${q.ctr!.toFixed(1)}% at position ${q.position!.toFixed(1)}; ${EXPECTED_CTR(q.position!)}% is usual there`, gain, query: q.query, page: q.page, pageId: q.page ? idOf(q.page) : undefined };
    })
    .sort((a, b) => b.gain - a.gain);

  const cannibal: Win[] = [];
  if (pi.a)
    for (const q of pi.a.qpByQuery.values() as Iterable<any>) {
      if (!q.sub || q.sub.size < 2 || q.impressions < 50) continue;
      const shares = [...(q.sub as Map<string, any[]>).entries()]
        .map(([page, rows]) => ({ page, imp: rows.reduce((n: number, r: any) => n + (Number(r.impressions) || 0), 0) }))
        .filter(s => s.imp >= q.impressions * 0.15)
        .sort((a, b) => b.imp - a.imp);
      if (shares.length < 2) continue;
      cannibal.push({
        kind: 'cannibal',
        title: q.label,
        detail: `${shares.length} pages share this query: ${shares.map(s => pathKey(s.page)).join(', ')}`,
        gain: Math.round(q.impressions * 0.02),
        query: q.label,
        page: shares[0].page,
        pageId: idOf(shares[0].page)
      });
    }
  cannibal.sort((a, b) => b.gain - a.gain);

  const decay: Win[] = [];
  if (pi.a && pi.b)
    for (const p of pi.b.pages.values() as Iterable<any>) {
      const now = pi.a.pages.get(p.key);
      const nowClicks = now?.clicks || 0;
      if (p.clicks < 10 || nowClicks >= p.clicks * 0.75) continue;
      const e = byPath.get(p.key);
      decay.push({
        kind: 'decay',
        title: e ? nameOf(e.page) : p.key,
        detail: `Clicks fell from ${p.clicks.toLocaleString()} to ${nowClicks.toLocaleString()} (${Math.round((1 - nowClicks / p.clicks) * 100)}% down)`,
        gain: p.clicks - nowClicks,
        page: p.label,
        pageId: e?.page.id
      });
    }
  decay.sort((a, b) => b.gain - a.gain);

  return { striking, ctr, cannibal, decay };
}

export interface KwRow {
  kw: string;
  volume: number | null;
  kd: number | null;
  clicks: number | null;
  impressions: number | null;
  position: number | null;
  intent: string;
  page: string;
  pageId: string;
  from: string;
  question: boolean;
}

/** Every keyword and question the project knows: from the plan, the imported keyword files and Search Console. */
export function keywordPool(): KwRow[] {
  const idx = mapTermIndex() as Map<string, { e: any; how: string }[]>;
  const m = new Map<string, KwRow>();
  const get = (kw: string, from: string) => {
    const k = normalize(kw);
    if (!k) return null;
    let r = m.get(k);
    if (!r) {
      const hit = idx.get(k)?.[0];
      r = { kw: String(kw).trim(), volume: null, kd: null, clicks: null, impressions: null, position: null, intent: '', page: hit ? nameOf(hit.e.page) : '', pageId: hit ? hit.e.page.id : '', from, question: QUESTION_RE.test(String(kw).trim()) };
      m.set(k, r);
    } else if (!r.from.includes(from)) r.from += ', ' + from;
    return r;
  };
  for (const e of allPages()) {
    const pk = e.page.brief?.['Primary keyword'];
    if (pk) get(pk, 'Plan');
    for (const r of e.page.plan?.keywords || []) {
      const x = r[0] && get(r[0], 'Plan');
      if (x) {
        if (Number(r[1])) x.volume = Math.max(x.volume || 0, Number(r[1]));
        if (r[2] && !x.intent) x.intent = r[2];
      }
    }
    for (const r of e.page.plan?.questions || []) {
      const x = r[0] && get(r[0], 'Plan');
      if (x) x.question = true;
    }
  }
  for (const d of (cur() as any).project.datasets) {
    if (d.kind !== 'keywords' && d.kind !== 'questions') continue;
    for (const r of dsRows(d) as any[]) {
      const x = get(r.query || r.question, d.source);
      if (!x) continue;
      if (d.kind === 'questions' || r.question) x.question = true;
      if (Number(r.volume)) x.volume = Math.max(x.volume || 0, Number(r.volume));
      if (r.difficulty !== '' && r.difficulty != null && x.kd == null) x.kd = Number(r.difficulty);
      if (r.intent && !x.intent) x.intent = String(r.intent).split(/[,/]/)[0].trim();
    }
  }
  for (const q of queryRows()) {
    const x = get(q.query, 'Search Console');
    if (!x) continue;
    x.clicks = q.clicks;
    x.impressions = q.impressions;
    x.position = q.position;
  }
  for (const r of m.values()) if (!r.intent) r.intent = classifyIntent(r.kw);
  return [...m.values()];
}

export const refreshList = (pi = perfIndex()) => refreshQueue(pi) as { e: PageEntry; age: number | null; last: string; x: any; y: any; declining: boolean }[];

export const delta = (now: number | null | undefined, before: number | null | undefined) => (now == null || before == null || !before ? null : ((now - before) / before) * 100);
