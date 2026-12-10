// The competitor gap, view by view: scores, terms, entities, headings, questions, links, titles and tone,
// and the expert checklist. Every view sets this page next to each compared page.
import { useState, type ReactNode } from 'react';
import { ArrowSquareOut, Check, CopySimple, MagnifyingGlass, Plus, Sparkle, Warning, X } from '@phosphor-icons/react';
import { coverageScore, expertChecklist, headingGroups, median, metaFacts, questionList, termCounts, topFixes } from '@/engine/competitor.js';
import { kwRegex, mdToHtml, targetKeywords } from '@/engine/content.js';
import { googleNlpEntities, semanticModel, termGroups } from '@/engine/entities.js';
import { copyText, destructive, toast } from '@/engine/host.js';
import { GENERIC_ANCHOR } from '@/engine/links.js';
import { fixOutline, makeNode, walkOutline } from '@/engine/outline.js';
import { toneOf } from '@/engine/seo.js';
import { hostOf, normalize, rawName, readability, today } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { pageEntities } from '@/lib/entities';
import { S, commit } from '@/store';
import { DataTable, Tip, cn, niceDate, type Col } from '@/ui/kit';
import { HalfGauge, fmt } from '@/ui/viz';

type State = 'pass' | 'warn' | 'fail' | null;
interface CheckRow {
  group: string;
  label: string;
  state: State;
  note?: string;
}
export interface TermRow {
  term: string;
  df: number;
  min: number;
  max: number;
  med: number;
  imp: number;
  you: number;
  status: 'missing' | 'under' | 'over' | 'ok';
}
export interface Gap {
  p: any;
  model: any;
  own: any;
  kw: string;
  /** this page first, then the compared pages */
  all: any[];
  names: string[];
  cov: number[];
  checks: { checks: CheckRow[]; score: number }[];
  overall: number[];
  termRows: TermRow[];
  heads: any[];
  questions: any[];
  fixes: { impact: 'High' | 'Medium' | 'Low'; text: string }[];
}

export const shortName = (it: any) => (/^https?:/i.test(it.url || '') ? hostOf(it.url).replace(/^www\./, '') : '') || String(it.title || it.ex?.title || 'Pasted page').slice(0, 32);

export function buildGap(p: any, model: any, own: any): Gap {
  const kw = String(p.competitors?.keyword || p.brief['Primary keyword'] || '').trim();
  const all = [own, ...model.items.map((x: any) => x.ex)];
  const names = ['You', ...model.items.map((x: any, i: number) => `#${i + 1} ${shortName(x)}`)];
  const cov = all.map(ex => (coverageScore(ex, model) as any).score as number);
  const ctx = { kw, medWords: model.medWords, medH2: model.medH2 };
  const checks = all.map((ex, i) => expertChecklist({ ...ex, coverage: cov[i] }, ctx) as Gap['checks'][number]);
  const overall = checks.map((c, i) => Math.round(c.score * 0.5 + cov[i] * 0.5));
  const ownCounts = termCounts(own.text) as Map<string, number>;
  const termRows: TermRow[] = model.terms.map((t: any) => {
    const c = ownCounts.get(t.term) || 0;
    return { ...t, you: c, status: c === 0 ? 'missing' : c < Math.max(1, Math.floor(t.min * 0.5)) ? 'under' : c > t.max * 1.6 + 2 ? 'over' : 'ok' };
  });
  const pagesEx = model.items.map((x: any) => x.ex);
  const heads = headingGroups(pagesEx, own) as any[];
  const questions = questionList(pagesEx, own, p) as any[];
  const fixes = topFixes(p, model, own, termRows, heads, questions, checks[0], all) as Gap['fixes'];
  return { p, model, own, kw, all, names, cov, checks, overall, termRows, heads, questions, fixes };
}

// ---------- shared parts
const YOU = 'bg-magenta-wash/70';
const scoreCls = (n: number) => (n >= 80 ? 'chip-good' : n >= 50 ? 'chip-warn' : 'chip-bad');
const Score = ({ n }: { n: number }) => <span className={cn('chip tabular-nums', scoreCls(n))}>{n}</span>;
const Done = ({ children }: { children: ReactNode }) => <span className="chip chip-good whitespace-nowrap">{children}</span>;
const kwCount = (text: string, kw: string) => (kw ? (text.match(kwRegex(kw)) || []).length : 0);
const h2Of = (ex: any) => ex.headings.filter((h: any) => h.level === 2).length;
const h3Of = (ex: any) => ex.headings.filter((h: any) => h.level === 3).length;
const intOf = (ex: any) => ex.links.filter((l: any) => l.internal).length;
const extOf = (ex: any) => ex.links.filter((l: any) => !l.internal).length;
const flesch = (ex: any) => (ex.words >= 100 ? readability(ex.text) : null);
const mid = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round(median(v) * 10) / 10 : null;
};

function Hint({ children }: { children: ReactNode }) {
  return <p className="mb-3 max-w-[880px] text-[13px] leading-relaxed text-ink-3">{children}</p>;
}
function Sub({ children, first }: { children: ReactNode; first?: boolean }) {
  return <h3 className={cn('mb-2.5 text-[15px] font-semibold', first ? 'mt-1' : 'mt-8')}>{children}</h3>;
}

/** This page in the first column, every compared page after it, and the typical value of the compared pages last. */
function SideTable({ g, rows, typical }: { g: Gap; rows: [ReactNode, (ex: any, i: number) => ReactNode, ReactNode?][]; typical?: boolean }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th style={{ minWidth: 170 }} />
            {g.names.map((nm, i) => (
              <th key={i} className={cn(i === 0 && '!bg-magenta-wash/70 !text-ink')}>
                {nm}
              </th>
            ))}
            {typical && (
              <th>
                <Tip content="The middle value of the compared pages.">
                  <span className="cursor-help underline decoration-dotted underline-offset-4">Typical</span>
                </Tip>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f, t], r) => (
            <tr key={r}>
              <td className="font-medium">{label}</td>
              {g.all.map((ex, i) => (
                <td key={i} className={cn('tabular-nums', i === 0 && YOU)}>
                  {f(ex, i)}
                </td>
              ))}
              {typical && <td className="tabular-nums text-ink-2">{t ?? ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- 1. overview and scores
export function OverviewView({ g }: { g: Gap }) {
  const { p, model, own, all, names, cov, checks, overall, fixes, kw } = g;
  const comp = overall.slice(1);
  const avg = Math.round(comp.reduce((a, b) => a + b, 0) / comp.length);
  const best = Math.max(...comp);
  const plan = p.competitors?.plan;
  const cs = (f: (ex: any, i: number) => number | null) => mid(all.slice(1).map((ex, i) => f(ex, i + 1)));
  return (
    <div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="well flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 ring-1 ring-magenta/25">
          <HalfGauge value={overall[0]} size={150} />
          <div className="min-w-[180px] flex-1">
            <div className="text-[15px] font-semibold">Your page</div>
            <div className="t-meta mt-1">
              Checklist {checks[0].score} · term coverage {cov[0]}%
            </div>
          </div>
        </div>
        <div className="well flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <HalfGauge value={avg} size={150} />
          <div className="min-w-[180px] flex-1">
            <div className="text-[15px] font-semibold">Compared pages, on average</div>
            <div className="t-meta mt-1">
              Best: {best}, {names[1 + comp.indexOf(best)]}
            </div>
          </div>
        </div>
      </div>
      <p className="t-meta mt-2">The score is half the expert checklist and half how many of the shared topic terms the page uses.</p>
      {own.empty && (
        <div className="mt-3 rounded-[12px] bg-warn-bg px-4 py-3 text-[13.5px] text-warn">
          Your draft is empty, so your content scores are low. Write or paste the article in the{' '}
          <a className="font-semibold underline underline-offset-2" href={`#/page/${encodeURIComponent(p.id)}/write`}>
            Write tab
          </a>
          , then come back.
        </div>
      )}

      <Sub>Scoreboard</Sub>
      <SideTable
        g={g}
        typical
        rows={[
          ['Overall score', (_ex, i) => <Score n={overall[i]} />, cs((_ex, i) => overall[i])],
          ['Expert checklist', (_ex, i) => <Score n={checks[i].score} />, cs((_ex, i) => checks[i].score)],
          ['Topic term coverage', (_ex, i) => cov[i] + '%', (cs((_ex, i) => cov[i]) ?? '') + '%'],
          ['Words', ex => fmt(ex.words), fmt(model.medWords)],
          ['H2 / H3 sections', ex => `${h2Of(ex)} / ${h3Of(ex)}`, `${cs(h2Of) ?? '–'} / ${cs(h3Of) ?? '–'}`],
          [kw ? `“${kw}” used` : 'Keyword used', ex => (kw ? kwCount(ex.text, kw) : '–'), kw ? cs(ex => kwCount(ex.text, kw)) : ''],
          ['Title length', ex => ex.title.length, cs(ex => ex.title.length)],
          ['Meta description length', ex => ex.meta.length, cs(ex => ex.meta.length)],
          ['Internal / outside links', ex => `${intOf(ex)} / ${extOf(ex)}`, `${model.medInt} / ${model.medExt}`],
          ['Images (without alt text)', ex => `${ex.images.length} (${ex.images.filter((i: any) => !i.alt).length})`, cs(ex => ex.images.length)],
          ['Question headings', ex => ex.headings.filter((h: any) => /\?\s*$/.test(h.text)).length, cs(ex => ex.headings.filter((h: any) => /\?\s*$/.test(h.text)).length)],
          ['Schema', ex => ex.schema.slice(0, 3).join(', ') || '–'],
          ['Reading ease (Flesch)', ex => flesch(ex) ?? '–', cs(flesch)],
          ['Tone', ex => toneOf(ex.text).style || '–'],
          ['Last updated', ex => niceDate(ex.dates?.modified || ex.dates?.published || '') || '–']
        ]}
      />

      <Sub>Top fixes for your page ({fixes.length})</Sub>
      {fixes.length ? (
        <ol className="flex flex-col">
          {fixes.map((f, i) => (
            <li key={i} className="flex items-start gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0">
              <span className="t-meta w-5 flex-none pt-0.5 text-right tabular-nums">{i + 1}</span>
              <span className={cn('chip w-[68px] flex-none justify-center', f.impact === 'High' ? 'chip-bad' : f.impact === 'Medium' ? 'chip-warn' : 'chip-info')}>{f.impact}</span>
              <span className="text-[13.5px] leading-relaxed">{f.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="t-meta">Nothing to fix: your page matches or beats the compared pages on every check.</div>
      )}

      <Sub>Action plan from Claude</Sub>
      {plan?.text ? (
        <div className="well px-5 py-4">
          <div className="t-meta mb-2">Written {niceDate(plan.at)}</div>
          <div className="prose-preview text-[14px]" dangerouslySetInnerHTML={{ __html: mdToHtml(plan.text) }} />
        </div>
      ) : (
        <Hint>Claude can turn this gap into a short plan to outrank the compared pages. Run it with your own Claude key, or copy the prompt into any Claude chat and paste the answer back.</Hint>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-outline btn-sm" onClick={() => openClaudeDesk('gapplan', p.id)}>
          <Sparkle size={14} /> {plan?.text ? 'Ask Claude for a new plan' : 'Ask Claude for a plan'}
        </button>
        {plan?.text && (
          <button className="btn btn-ghost btn-sm" onClick={() => copyText(plan.text)}>
            <CopySimple size={14} /> Copy the plan
          </button>
        )}
      </div>
    </div>
  );
}

// ---------- 2. keywords and terms
const TERM_STATUS: Record<TermRow['status'], [string, string]> = {
  missing: ['Missing', 'chip-bad'],
  under: ['Too few', 'chip-warn'],
  over: ['Too many', 'chip-warn'],
  ok: ['Good', 'chip-good']
};
export function TermsView({ g }: { g: Gap }) {
  const { p, model, termRows, all, names } = g;
  const inList = new Set<string>(p.plan.keywords.map((r: string[]) => normalize(r[0] || '')));
  const addTerm = (t: string) => {
    if (inList.has(normalize(t))) return;
    p.plan.keywords.push([t, '', '', 'Competitor gap · ' + today()]);
    inList.add(normalize(t));
  };
  const minDf = model.n === 1 ? 1 : Math.max(2, Math.ceil(model.n * 0.4));
  const open = termRows.filter(r => r.status === 'missing' && !inList.has(normalize(r.term))).slice(0, 25);
  const targets = targetKeywords(p).slice(0, 20) as { kw: string; color: string }[];
  const cols: Col<TermRow>[] = [
    { key: 'term', label: 'Term', value: r => r.term, render: r => <span className="font-medium">{r.term}</span> },
    { key: 'df', label: 'Used by', num: true, info: 'How many of the compared pages use it.', value: r => r.df, render: r => `${r.df} of ${model.n}` },
    { key: 'range', label: 'Times per page', num: true, info: 'Fewest to most uses on one compared page, and the typical number.', value: r => r.med, render: r => (r.min === r.max ? String(r.min) : `${r.min} to ${r.max} (typically ${fmt(r.med, 1)})`) },
    { key: 'you', label: 'In your draft', num: true, value: r => r.you },
    { key: 'status', label: 'Status', value: r => TERM_STATUS[r.status][0], render: r => <span className={cn('chip', TERM_STATUS[r.status][1])}>{TERM_STATUS[r.status][0]}</span> },
    { key: 'imp', label: 'Importance', num: true, info: 'Higher when more pages use it and use it often. Phrases of two or three words weigh a little more.', value: r => Math.round(r.imp * 100) / 100, render: r => r.imp.toFixed(2) },
    {
      key: 'add',
      label: '',
      sortable: false,
      render: r =>
        r.status === 'ok' ? null : inList.has(normalize(r.term)) ? (
          <Done>In the keywords</Done>
        ) : (
          <button
            className="btn btn-ghost btn-sm whitespace-nowrap"
            onClick={() => {
              addTerm(r.term);
              commit();
            }}
          >
            <Plus size={13} /> Keyword
          </button>
        )
    }
  ];
  return (
    <div>
      <Hint>
        Words and phrases that at least {minDf} of the {model.n} compared pages use, most important first. Covering them in a natural way is what tools like Surfer and Clearscope score. A term you add goes to the page's keyword list and is highlighted while you write.
      </Hint>
      <DataTable
        columns={cols}
        rows={termRows}
        rowKey={r => r.term}
        pageSize={20}
        searchPlaceholder="Find a term"
        exportName={`competitor-terms-${normalize(rawName(p)).replace(/\s+/g, '-').slice(0, 40) || 'page'}`}
        toolbar={
          <button
            className="btn btn-outline btn-sm"
            disabled={!open.length}
            onClick={() => destructive(`${open.length} missing term${open.length === 1 ? '' : 's'} added to the keywords`, () => open.forEach(r => addTerm(r.term)))}
          >
            <Plus size={13} /> Add every missing term to the keywords{open.length ? ` (${open.length})` : ''}
          </button>
        }
      />

      <Sub>Your target keywords on each page</Sub>
      {targets.length ? (
        <>
          <Hint>How often each keyword of this page appears on every page. T means it is in the title, H that it is in a heading.</Hint>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Keyword</th>
                  {names.map((nm, i) => (
                    <th key={i} className={cn('num', i === 0 && '!bg-magenta-wash/70 !text-ink')}>
                      {nm}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {targets.map(k => (
                  <tr key={k.kw}>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: k.color }} />
                        {k.kw}
                      </span>
                    </td>
                    {all.map((ex, i) => {
                      const inT = kwRegex(k.kw).test(ex.title),
                        inH = ex.headings.some((h: any) => kwRegex(k.kw).test(h.text));
                      return (
                        <td key={i} className={cn('num tabular-nums', i === 0 && YOU)}>
                          <span className="inline-flex items-center gap-1">
                            {kwCount(ex.text, k.kw)}
                            {inT && <Mini label="T" tip="In the title" />}
                            {inH && <Mini label="H" tip="In a heading" />}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="t-meta">This page has no keywords yet. Set the main keyword in the Brief tab.</div>
      )}
    </div>
  );
}
function Mini({ label, tip }: { label: string; tip: string }) {
  return (
    <Tip content={tip}>
      <span className="chip chip-violet !h-[18px] cursor-help !px-1.5 !text-[11px]">{label}</span>
    </Tip>
  );
}

// ---------- 3. entities and semantics
const TO_MAP_TYPE: Record<string, string> = { 'Concept / thing': 'Concept', 'Topic term': 'Concept', 'Product / brand': 'Product', Organization: 'Organization', Person: 'Person', Place: 'Place' };
export function EntitiesView({ g }: { g: Gap }) {
  const { p, model, own } = g;
  const [busy, setBusy] = useState(false);
  const sem = semanticModel(p, model, own) as any;
  const n = model.n;
  const map = pageEntities(p);
  const onMap = new Set(map.map(e => normalize(e.name)));
  const toMap = (e: any) => {
    if (onMap.has(normalize(e.name))) return;
    map.push({ name: e.name, type: TO_MAP_TYPE[e.type] || 'Concept', salience: e.df / n >= 0.8 ? 90 : e.df / n >= 0.5 ? 60 : 30, section: '', why: `Used by ${e.df} of ${n} compared pages.`, sameAs: e.wiki || '', source: 'Competitors' });
    onMap.add(normalize(e.name));
  };
  const named = sem.named as any[];
  const missing = named.filter(e => !e.you && !onMap.has(normalize(e.name))).slice(0, 30);
  const covered = named.filter(e => e.you).length;
  const google = async () => {
    setBusy(true);
    try {
      const k = await googleNlpEntities(p, model);
      S.semMemo = null;
      commit();
      toast(`Google found ${k} entities on the compared pages.`);
    } catch (err: any) {
      toast(err.message || 'Google could not read the pages.');
    } finally {
      setBusy(false);
    }
  };
  const cols: Col<any>[] = [
    {
      key: 'name',
      label: 'Entity or concept',
      value: r => r.name,
      render: r => (
        <div>
          <span className="font-medium">{r.name}</span>
          {r.wiki && (
            <a href={r.wiki} target="_blank" rel="noreferrer" className="t-meta ml-2 inline-flex items-center gap-0.5 hover:underline">
              Wikipedia <ArrowSquareOut size={11} />
            </a>
          )}
          {r.source !== 'Text' && <div className="t-meta">{r.source === 'Term model' ? 'from the shared terms' : 'from ' + r.source}</div>}
        </div>
      )
    },
    { key: 'type', label: 'Type', value: r => r.type },
    { key: 'df', label: 'Used by', num: true, value: r => r.df, render: r => `${r.df} of ${n}` },
    { key: 'total', label: 'Mentions', num: true, value: r => r.total },
    { key: 'inHead', label: 'In their headings', num: true, value: r => r.inHead },
    { key: 'you', label: 'In your draft', num: true, value: r => r.you, render: r => (r.you ? <Done>{`${r.you}×${r.inYourHeads ? ', in a heading' : ''}`}</Done> : <span className="chip chip-bad">Missing</span>) },
    {
      key: 'ctx',
      label: 'Words used near it',
      info: 'Terms the compared pages use close to this entity. Green ones you use near it too.',
      sortable: false,
      render: r =>
        r.context?.length ? (
          <div className="flex max-w-[300px] flex-wrap gap-1">
            {r.context.map((t: string) => (
              <span key={t} className={cn('chip !text-[11.5px]', r.yourContext?.includes(t) && 'chip-good')}>
                {t}
              </span>
            ))}
          </div>
        ) : null
    },
    {
      key: 'add',
      label: '',
      sortable: false,
      render: r =>
        onMap.has(normalize(r.name)) ? (
          <Done>On the map</Done>
        ) : (
          <Tip content="Adds it to this page's entity map (Entities tab).">
            <button
              className="btn btn-ghost btn-sm whitespace-nowrap"
              onClick={() => {
                toMap(r);
                commit();
              }}
            >
              <Plus size={13} /> Map
            </button>
          </Tip>
        )
    }
  ];
  const groups = termGroups(model, own).slice(0, 12) as { name: string; terms: { term: string; you: boolean }[] }[];
  return (
    <div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="well flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <HalfGauge value={sem.coverage} size={150} />
          <div className="min-w-[180px] flex-1">
            <div className="text-[15px] font-semibold">Entity coverage</div>
            <div className="t-meta mt-1">
              You mention {covered} of the {named.length} entities and concepts the compared pages use, weighted by importance.
            </div>
          </div>
        </div>
        <div className="well px-5 py-4">
          <div className="text-[15px] font-semibold">Entity types</div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {Object.entries(sem.byType as Record<string, number>)
              .sort((a, b) => b[1] - a[1])
              .map(([t, c]) => (
                <span key={t} className="chip">
                  {t}: {c}
                </span>
              ))}
          </div>
          <div className="t-meta mt-2.5">Found on each compared page: {sem.perDoc.join(', ')}</div>
        </div>
      </div>
      <div className="mt-4">
        <Hint>
          Search engines understand a topic through its entities: the people, organisations, products, places and concepts in it, and how they relate. Pages that rank usually name the same core entities and explain them with the same nearby words. This list is found in your browser. Claude, or Google's Natural Language API with your own key, find more.
        </Hint>
      </div>
      <DataTable
        columns={cols}
        rows={(sem.ents as any[]).filter(e => e.type !== 'Number / price')}
        rowKey={r => r.name.toLowerCase()}
        pageSize={20}
        searchPlaceholder="Find an entity"
        exportName={`competitor-entities-${normalize(rawName(p)).replace(/\s+/g, '-').slice(0, 40) || 'page'}`}
        toolbar={
          <>
            <button className="btn btn-outline btn-sm" disabled={!missing.length} onClick={() => destructive(`${missing.length} entit${missing.length === 1 ? 'y' : 'ies'} added to the page's entity map`, () => missing.forEach(toMap))}>
              <Plus size={13} /> Add every missing one to the map{missing.length ? ` (${missing.length})` : ''}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => copyText((sem.ents as any[]).map(e => `${e.name}\t${e.type}\t${e.df}/${n}\t${e.you ? 'covered' : 'missing'}`).join('\n'))}>
              <CopySimple size={13} /> Copy the list
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => openClaudeDesk('gapentities', p.id)}>
              <Sparkle size={13} /> Find more with Claude
            </button>
            <Tip content="Uses the Google API key saved in Settings, with the Cloud Natural Language API switched on. Each compared page is one call.">
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={google}>
                <MagnifyingGlass size={13} /> {busy ? 'Asking Google…' : 'Find more with Google'}
              </button>
            </Tip>
          </>
        }
      />

      <Sub>Facts and numbers they give</Sub>
      <Hint>
        Exact numbers (prices, percentages, time frames) make a page more useful and more likely to be quoted. The compared pages share {sem.numbers.length} figures; your draft has {sem.ownNumbers}.
      </Hint>
      {sem.numbers.length ? (
        <div className="flex flex-wrap gap-1.5">
          {(sem.numbers as any[]).slice(0, 30).map(e => (
            <span key={e.name} className={cn('chip', e.you && 'chip-good')}>
              {e.name} · {e.df} of {n}
            </span>
          ))}
        </div>
      ) : (
        <div className="t-meta">No figures repeat across the compared pages.</div>
      )}

      <Sub>Groups of related terms</Sub>
      <Hint>The shared terms, grouped by the words they have in common. Each group is a sub-topic to cover, often one H2 or H3. Green terms are in your draft.</Hint>
      {groups.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map(gr => (
            <div key={gr.name} className="well px-4 py-3">
              <div className="mb-2 text-[13.5px] font-semibold">{gr.name}</div>
              <div className="flex flex-wrap gap-1">
                {gr.terms.map(t => (
                  <span key={t.term} className={cn('chip !text-[11.5px]', t.you && 'chip-good')}>
                    {t.term}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="t-meta">The shared terms do not form groups yet. Compare more pages.</div>
      )}
    </div>
  );
}

// ---------- 4. headings
export function HeadingsView({ g }: { g: Gap }) {
  const { p, model, heads, all, names } = g;
  const inOutline = new Set<string>();
  walkOutline(p.brief.outline, (nd: any) => nd.heading && inOutline.add(normalize(nd.heading)));
  const half = Math.ceil(model.n / 2);
  const addSection = (h: any) => {
    const root = fixOutline((p.brief.outline ??= makeNode(rawName(p))));
    if (root.children.some((c: any) => normalize(c.heading) === normalize(h.label))) return;
    const nd = makeNode(h.label);
    nd.suggestions = `Covered by ${h.count} of ${model.n} compared pages.`;
    if (h.level > 2) nd.level = h.level;
    root.children.push(nd);
  };
  const common = heads.filter(h => h.count >= half && !h.ownHeading && !inOutline.has(normalize(h.label)));
  // your side: the draft's headings, or the planned outline while there is no draft
  const ownHeads: { level: number; text: string }[] = all[0].headings.length ? all[0].headings : [];
  if (!ownHeads.length) walkOutline(p.brief.outline, (nd: any, lvl: number) => nd.heading && ownHeads.push({ level: lvl, text: nd.heading }));
  const cols: Col<any>[] = [
    {
      key: 'label',
      label: 'Section',
      value: r => r.label,
      render: r => (
        <div>
          <span className="font-medium">{r.label}</span>
          {r.variants.length > 1 && <div className="t-meta">{r.variants.slice(1, 4).join(' · ')}</div>}
        </div>
      )
    },
    { key: 'level', label: 'Level', value: r => 'H' + r.level },
    { key: 'count', label: 'Used by', num: true, value: r => r.count, render: r => `${r.count} of ${model.n}` },
    {
      key: 'you',
      label: 'You',
      value: r => (r.ownHeading ? 'Has a section' : inOutline.has(normalize(r.label)) ? 'In the outline' : r.ownText ? 'Mentioned only' : 'Missing'),
      render: r =>
        r.ownHeading ? <Done>Has a section</Done> : inOutline.has(normalize(r.label)) ? <span className="chip chip-info">In the outline</span> : r.ownText ? <span className="chip chip-warn">Mentioned only</span> : <span className="chip chip-bad">Missing</span>
    },
    {
      key: 'add',
      label: '',
      sortable: false,
      render: r =>
        r.ownHeading || inOutline.has(normalize(r.label)) ? null : (
          <button
            className="btn btn-ghost btn-sm whitespace-nowrap"
            onClick={() => {
              addSection(r);
              commit();
            }}
          >
            <Plus size={13} /> Outline
          </button>
        )
    }
  ];
  return (
    <div>
      <Hint>The sections (H2 to H4) the compared pages use, grouped by topic. A section most of them have is usually what searchers and Google expect to find.</Hint>
      <DataTable
        columns={cols}
        rows={heads}
        rowKey={(r, i) => r.label + i}
        pageSize={20}
        searchPlaceholder="Find a section"
        exportName={`competitor-sections-${normalize(rawName(p)).replace(/\s+/g, '-').slice(0, 40) || 'page'}`}
        toolbar={
          <button className="btn btn-outline btn-sm" disabled={!common.length} onClick={() => destructive(`${common.length} section${common.length === 1 ? '' : 's'} added to the outline`, () => common.forEach(addSection))}>
            <Plus size={13} /> Add every section half of them use to the outline{common.length ? ` (${common.length})` : ''}
          </button>
        }
      />

      <Sub>Heading outlines side by side</Sub>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {all.map((ex, i) => {
          const list = i === 0 ? ownHeads : ex.headings;
          return (
            <div key={i} className={cn('well w-[272px] flex-none px-4 py-3', i === 0 && 'ring-1 ring-magenta/25')}>
              <div className="truncate text-[13.5px] font-semibold">{names[i]}</div>
              {i === 0 && !all[0].headings.length && list.length > 0 && <div className="t-meta">Planned outline, no draft yet</div>}
              {list.length ? (
                <ul className="mt-2 flex flex-col gap-1">
                  {list.slice(0, 60).map((h: any, j: number) => (
                    <li key={j} className="flex items-start gap-1.5 text-[12.5px] leading-snug" style={{ paddingLeft: Math.max(0, h.level - 1) * 10 }}>
                      <span className="chip !h-[17px] flex-none !px-1 !text-[10px]">H{h.level}</span>
                      <span>{h.text}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="t-meta mt-2">No headings yet.</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- 5. questions
export function QuestionsView({ g }: { g: Gap }) {
  const { p, model, questions } = g;
  const add = (q: string) => p.plan.questions.push([q, '', 'Competitor gap · ' + today()]);
  const open = questions.filter(q => !q.own && !q.planned);
  const cols: Col<any>[] = [
    { key: 'q', label: 'Question', value: r => r.q, render: r => <span className="font-medium">{r.q}</span> },
    {
      key: 'count',
      label: 'Asked by',
      num: true,
      value: r => r.count + (r.paa ? 0.5 : 0),
      render: r => (
        <span className="inline-flex items-center gap-1.5">
          {r.count} of {model.n}
          {r.paa && (
            <Tip content="Also in People also ask on Google.">
              <span className="chip chip-violet cursor-help">Google</span>
            </Tip>
          )}
        </span>
      )
    },
    {
      key: 'you',
      label: 'You',
      value: r => (r.own ? 'Answered' : r.planned ? 'In the brief' : 'Missing'),
      render: r => (r.own ? <Done>Answered</Done> : r.planned ? <span className="chip chip-info">In the brief</span> : <span className="chip chip-bad">Missing</span>)
    },
    {
      key: 'add',
      label: '',
      sortable: false,
      render: r =>
        r.own || r.planned ? null : (
          <button
            className="btn btn-ghost btn-sm whitespace-nowrap"
            onClick={() => {
              add(r.q);
              commit();
            }}
          >
            <Plus size={13} /> Question
          </button>
        )
    }
  ];
  return (
    <div>
      <Hint>Questions the compared pages answer in their headings or FAQ markup, and People also ask from the live results. Answer the common ones as H3s with a short, direct answer first.</Hint>
      <DataTable
        columns={cols}
        rows={questions}
        rowKey={r => r.q}
        pageSize={20}
        searchPlaceholder="Find a question"
        exportName={`competitor-questions-${normalize(rawName(p)).replace(/\s+/g, '-').slice(0, 40) || 'page'}`}
        empty={<div className="t-meta px-4 py-6 text-center">No question headings on the compared pages.</div>}
        toolbar={
          <button className="btn btn-outline btn-sm" disabled={!open.length} onClick={() => destructive(`${open.length} question${open.length === 1 ? '' : 's'} added to the brief`, () => open.forEach(q => add(q.q)))}>
            <Plus size={13} /> Add every open question to the brief{open.length ? ` (${open.length})` : ''}
          </button>
        }
      />
    </div>
  );
}

// ---------- 6. linking
export function LinksView({ g }: { g: Gap }) {
  const { p, model, own, names } = g;
  const domains = new Map<string, { d: string; pages: Set<number>; urls: string[] }>();
  model.items.forEach((x: any, i: number) => {
    for (const l of x.ex.links.filter((l: any) => !l.internal)) {
      const d = hostOf(l.url).replace(/^www\./, '');
      if (!d) continue;
      const e = domains.get(d) || { d, pages: new Set<number>(), urls: [] as string[] };
      e.pages.add(i);
      if (e.urls.length < 2 && !e.urls.includes(l.url)) e.urls.push(l.url);
      domains.set(d, e);
    }
  });
  const youCite = new Set(own.links.filter((l: any) => !l.internal).map((l: any) => hostOf(l.url).replace(/^www\./, '')));
  const planned = new Set(p.plan.externalLinks.map((r: string[]) => hostOf(r[0] || '').replace(/^www\./, '')));
  const sources = [...domains.values()].sort((a, b) => b.pages.size - a.pages.size).slice(0, 25);
  return (
    <div>
      <SideTable
        g={g}
        rows={[
          ['Internal links', ex => intOf(ex)],
          ['Outside links', ex => extOf(ex)],
          ['Sites linked to', ex => new Set(ex.links.filter((l: any) => !l.internal).map((l: any) => hostOf(l.url))).size],
          ['Vague anchors (“click here”)', ex => ex.links.filter((l: any) => GENERIC_ANCHOR.test(l.text)).length]
        ]}
      />

      <Sub>Sources they cite</Sub>
      {sources.length ? (
        <div className="flex flex-col">
          {sources.map(s => (
            <div key={s.d} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 first:border-t-0 first:pt-0">
              <a href={s.urls[0]} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 text-[13.5px] font-medium hover:underline">
                <span className="truncate">{s.d}</span> <ArrowSquareOut size={12} className="flex-none" />
              </a>
              <span className="t-meta">
                cited by {s.pages.size} of {model.n}
              </span>
              <span className="ml-auto">
                {youCite.has(s.d) ? (
                  <Done>You cite it</Done>
                ) : planned.has(s.d) ? (
                  <span className="chip chip-info">In your sources</span>
                ) : (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      p.plan.externalLinks.push([s.urls[0], s.d]);
                      commit();
                    }}
                  >
                    <Plus size={13} /> Add as a source
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="t-meta">The compared pages do not link to other sites.</div>
      )}

      <Sub>Their internal links, with the anchors they use</Sub>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {model.items.map((x: any, i: number) => {
          const links = x.ex.links.filter((l: any) => l.internal && l.text).slice(0, 15);
          return (
            <div key={x.id} className="well w-[272px] flex-none px-4 py-3">
              <div className="truncate text-[13.5px] font-semibold">{names[i + 1]}</div>
              {links.length ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {links.map((l: any, j: number) => (
                    <li key={j} className="text-[12.5px] leading-snug">
                      “{l.text.slice(0, 60)}” <span className="text-ink-3">→ {pathOf(l.url)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="t-meta mt-2">No internal links in the article.</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname || '/';
  } catch {
    return u;
  }
};

// ---------- 7. title, meta and tone
export function MetaView({ g }: { g: Gap }) {
  const { model, all, names, kw } = g;
  const facts = all.map(ex => metaFacts(ex, kw) as any);
  const tones = all.map(ex => toneOf(ex.text) as any);
  const share = (f: (x: any) => boolean) => facts.slice(1).filter(f).length;
  const half = Math.ceil(model.n / 2);
  const me = facts[0];
  const tips: string[] = [];
  if (share(x => x.year) >= half && !me.year) tips.push(`${share(x => x.year)} of ${model.n} compared titles include the year. Consider adding ${new Date().getFullYear()}.`);
  if (share(x => x.number) >= half && !me.number) tips.push('Most compared titles use a number (“7 ways”, “$3,000”). Numbers often lift the click rate.');
  if (share(x => x.brackets) >= 2 && !me.brackets) tips.push('Several compared titles use brackets, like “(2026 guide)”. One can make yours stand out.');
  if (!me.tKw && kw) tips.push(`Put “${kw}” near the start of your title.`);
  if (me.tLen > 60) tips.push(`Your title has ${me.tLen} characters. Google may cut it after about 60.`);
  if (me.mLen < 120 || me.mLen > 160) tips.push(`Your meta description has ${me.mLen} characters. Aim for 120 to 160.`);
  if (!me.cta) tips.push('Give your meta description a call to action: learn, compare, get, book.');
  const formal = Object.entries(tones.slice(1).reduce((m: Record<string, number>, t) => ((m[t.formality] = (m[t.formality] || 0) + 1), m), {})).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0];
  const len = (n: number, lo: number, hi: number, k: boolean) => (
    <div className={cn('mt-1 text-[12px]', n >= lo && n <= hi ? 'text-good' : 'text-warn')}>
      {n} characters{k ? ' · keyword in it' : ''}
    </div>
  );
  return (
    <div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th style={{ width: 160 }}>Page</th>
              <th>Title</th>
              <th>Meta description</th>
              <th style={{ width: 210 }}>Signals</th>
            </tr>
          </thead>
          <tbody>
            {facts.map((f, i) => (
              <tr key={i}>
                <td className={cn('font-medium', i === 0 && YOU)}>{names[i]}</td>
                <td className={cn(i === 0 && YOU)}>
                  {f.title || <span className="text-ink-3">No title</span>}
                  {len(f.tLen, 30, 60, f.tKw)}
                </td>
                <td className={cn(i === 0 && YOU)}>
                  {f.meta || <span className="text-ink-3">No description</span>}
                  {len(f.mLen, 120, 160, f.mKw)}
                </td>
                <td className={cn(i === 0 && YOU)}>
                  <div className="flex flex-wrap gap-1">
                    {[f.year && 'year', f.number && 'number', f.brackets && 'brackets', f.question && 'question', f.power && `“${f.power}”`, f.cta && 'call to action']
                      .filter(Boolean)
                      .map(x => (
                        <span key={x as string} className="chip !text-[11.5px]">
                          {x}
                        </span>
                      ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {tips.length > 0 && (
        <>
          <Sub>Suggestions for your title and description</Sub>
          <ul className="flex flex-col gap-1.5">
            {tips.map(t => (
              <li key={t} className="flex gap-2 text-[13.5px]">
                <span className="text-magenta">→</span> {t}
              </li>
            ))}
          </ul>
        </>
      )}

      <Sub>Tone and readability</Sub>
      <SideTable
        g={g}
        rows={[
          ['Tone', (_ex, i) => tones[i].style || '–'],
          ['Average sentence (words)', (_ex, i) => (tones[i].avgSentence ? tones[i].avgSentence.toFixed(1) : '–')],
          ['“You, your” per 100 words', (_ex, i) => tones[i].you.toFixed(1)],
          ['“We, our” per 100 words', (_ex, i) => tones[i].we.toFixed(1)],
          ['Contractions per 100 words', (_ex, i) => tones[i].contractions.toFixed(1)],
          ['Positive / negative words per 100', (_ex, i) => `${tones[i].positive.toFixed(1)} / ${tones[i].negative.toFixed(1)}`],
          ['Reading ease (Flesch)', ex => flesch(ex) ?? '–']
        ]}
      />
      {formal && <p className="t-meta mt-3">Most compared pages write in a {formal.toLowerCase()} tone. Match what searchers expect, then stand out with clearer answers and first-hand experience.</p>}
    </div>
  );
}

// ---------- 8. expert checklist
const MARK: Record<'pass' | 'warn' | 'fail', [string, typeof Check, string]> = {
  pass: ['bg-good-bg text-good', Check, 'Good'],
  warn: ['bg-warn-bg text-warn', Warning, 'Could improve'],
  fail: ['bg-bad-bg text-bad', X, 'Missing']
};
function Mark({ s, note }: { s: State; note?: string }) {
  if (!s) return <span className="text-ink-3">–</span>;
  const [cls, Icon, label] = MARK[s];
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className={cn('grid h-6 w-6 place-items-center rounded-full', cls)} role="img" aria-label={label} title={label}>
        <Icon size={13} weight="bold" />
      </span>
      {note && <span className="max-w-[150px] text-center text-[11.5px] leading-tight text-ink-3">{note}</span>}
    </span>
  );
}
export function ChecklistView({ g }: { g: Gap }) {
  const { names, checks } = g;
  return (
    <div>
      <Hint>The checks an SEO expert runs in a content gap review, for your page and every compared page.</Hint>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
        {(['pass', 'warn', 'fail'] as const).map(s => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <Mark s={s} /> {MARK[s][2]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-6 text-center text-ink-3">–</span> Does not apply
        </span>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th style={{ minWidth: 220 }}>Check</th>
              {names.map((nm, i) => (
                <th key={i} className={cn('!text-center', i === 0 && '!bg-magenta-wash/70 !text-ink')}>
                  {nm}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {checks[0].checks.map((c, ci) => (
              <tr key={ci}>
                <td>
                  <div className="font-medium">{c.label}</div>
                  <div className="t-meta">{c.group}</div>
                </td>
                {checks.map((ch, i) => (
                  <td key={i} className={cn('text-center', i === 0 && YOU)}>
                    <Mark s={ch.checks[ci].state} note={ch.checks[ci].note} />
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="font-semibold">Checklist score</td>
              {checks.map((ch, i) => (
                <td key={i} className={cn('text-center', i === 0 && YOU)}>
                  <Score n={ch.score} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
