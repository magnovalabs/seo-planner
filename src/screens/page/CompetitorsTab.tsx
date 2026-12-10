// Compare this page with the pages that rank: length, sections, terms and questions they share
// and this page lacks. Pages come from a live search (your own SERP key), a typed address or a paste.
import { useState } from 'react';
import { ArrowSquareOut, ClipboardText, DownloadSimple, MagnifyingGlass, Plus, Trash, UsersThree } from '@phosphor-icons/react';
import { serpUrlKey, siteHostOf } from '@/engine/clustering.js';
import { applyGaps, asHtml, competitorModel, coverageScore, extractPage, gapReport, headingGroups, ownPageData, questionList } from '@/engine/competitor.js';
import { download, toast } from '@/engine/host.js';
import { fetchPage, fetchSerp } from '@/engine/integrations.js';
import { proj } from '@/engine/model.js';
import { hostOf, nameOf, normalize, rawName, slugify, today, uid } from '@/engine/utils.js';
import { S, commit, type PageEntry } from '@/store';
import { Check2, DataTable, Dialog, Empty, Field, StatTile, Tile, Tip, cn, type Col } from '@/ui/kit';
import { fmt } from '@/ui/viz';

const fresh = () => {
  S.compMemo = null;
  S.semMemo = null;
};

export default function CompetitorsTab({ e }: { e: PageEntry }) {
  const p = e.page;
  const C = (p.competitors ||= { keyword: p.brief['Primary keyword'] || rawName(p), items: [], serp: null });
  C.items ||= [];
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [pasteFor, setPasteFor] = useState<any>(null);
  const [pasteText, setPasteText] = useState('');

  const model = competitorModel(p) as any;
  const own = ownPageData(p) as any;
  const cov = model ? (coverageScore(own, model) as { score: number; counts: Map<string, number> }) : null;
  const heads = model ? (headingGroups(model.items.map((x: any) => x.ex), own) as any[]) : [];
  const questions = model ? (questionList(model.items.map((x: any) => x.ex), own, p) as any[]) : [];

  const addItem = (u: string, title = '', source = 'Typed in') => {
    if (C.items.some((x: any) => u && serpUrlKey(x.url) === serpUrlKey(u))) return null;
    const it = { id: uid(), url: u, title, source, addedAt: today(), include: true };
    C.items.push(it);
    return it;
  };
  const load = async (it: any) => {
    const html = await fetchPage(it.url);
    it.ex = extractPage(html, it.url);
    it.title ||= it.ex.title;
    it.fetchedAt = today();
  };
  const loadOne = async (it: any) => {
    setBusy(it.id);
    try {
      await load(it);
      fresh();
      commit();
    } catch (err: any) {
      toast(err.message || 'This page could not be read.');
    } finally {
      setBusy('');
    }
  };
  const loadAll = async () => {
    const todo = C.items.filter((x: any) => !x.ex && x.url);
    if (!todo.length) return toast('Every page is already loaded.');
    setBusy('__all');
    let ok = 0,
      fail = '';
    for (const it of todo) {
      try {
        await load(it);
        ok++;
      } catch (err: any) {
        fail = err.message || 'could not be read';
      }
    }
    fresh();
    commit();
    setBusy('');
    toast(ok === todo.length ? `${ok} page${ok === 1 ? '' : 's'} loaded.` : `${ok} of ${todo.length} loaded. ${fail} Use “Paste the page” for the rest.`);
  };
  const findTop = async () => {
    const kw = (C.keyword || p.brief['Primary keyword'] || '').trim();
    if (!kw) return toast('Type the keyword to search first.');
    setBusy('__serp');
    try {
      const r: any = await fetchSerp(kw);
      C.serp = { fetchedAt: r.fetchedAt, results: r.results, paa: r.paa, features: r.features, ai: r.ai, related: r.related };
      ((proj() as any).serps ||= {})[normalize(r.keyword)] = r;
      const host = siteHostOf();
      let added = 0;
      for (const x of r.results) {
        if (added >= 5) break;
        if (host && hostOf(x.url) === host) continue;
        if (addItem(x.url, x.title, 'Result ' + x.position)) added++;
      }
      fresh();
      commit();
      toast(`${added} page${added === 1 ? '' : 's'} added from the live top 10. Load their content next.`);
    } catch (err: any) {
      toast(err.message || 'The search could not be run.');
    } finally {
      setBusy('');
    }
  };
  const addUrl = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/.test(u)) return toast('Type a full address, starting with https://');
    if (!addItem(u)) return toast('That page is already on the list.');
    setUrl('');
    commit();
  };
  const savePaste = () => {
    if (!pasteText.trim()) return;
    pasteFor.ex = extractPage(asHtml(pasteText), pasteFor.url);
    pasteFor.title ||= pasteFor.ex.title;
    pasteFor.fetchedAt = today();
    fresh();
    commit();
    setPasteFor(null);
    setPasteText('');
  };

  interface TermRow {
    term: string;
    df: number;
    min: number;
    max: number;
    yours: number;
  }
  const termRows: TermRow[] = model ? model.terms.map((t: any) => ({ term: t.term, df: t.df, min: t.min, max: t.max, yours: cov!.counts.get(t.term) || 0 })) : [];
  const termCols: Col<TermRow>[] = [
    { key: 'term', label: 'Term', value: r => r.term, render: r => <span className="font-medium">{r.term}</span>, width: '40%' },
    { key: 'df', label: 'Used by', num: true, info: 'How many of the compared pages use this term.', value: r => r.df, render: r => `${r.df} of ${model.n}` },
    { key: 'range', label: 'Times per page', num: true, value: r => r.max, render: r => (r.min === r.max ? r.min : `${r.min} to ${r.max}`) },
    { key: 'yours', label: 'In your draft', num: true, value: r => r.yours, render: r => (r.yours ? <span className="chip chip-good">{r.yours}×</span> : <span className="chip chip-warn">missing</span>) }
  ];
  const missingTerms = termRows.filter(r => !r.yours).length;
  const missingHeads = heads.filter(h => h.count >= Math.ceil((model?.n || 1) / 2) && !h.ownHeading);
  const openQs = questions.filter(q => !q.own && !q.planned && (q.count >= 2 || q.paa));

  return (
    <div className="flex flex-col gap-4">
      <Tile title="Pages to compare with" info="The pages that rank for this keyword today. Five is enough. Untick a page to leave it out of the comparison.">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Keyword to compare on">
            <input
              className="input"
              value={C.keyword || ''}
              placeholder="e.g. dental implant cost"
              onChange={ev => {
                C.keyword = ev.target.value;
                commit();
              }}
            />
          </Field>
          <div className="flex items-end">
            <Tip content="Reads the live top 10 with your own Serper or DataForSEO key (Settings). One search is used.">
              <button className="btn btn-outline" disabled={!!busy} onClick={findTop}>
                <MagnifyingGlass size={15} /> {busy === '__serp' ? 'Searching…' : 'Get the top results'}
              </button>
            </Tip>
          </div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <input className="input" value={url} placeholder="Or type a competitor page address: https://…" aria-label="Competitor page address" onChange={ev => setUrl(ev.target.value)} onKeyDown={ev => ev.key === 'Enter' && addUrl()} />
          <button className="btn btn-outline" onClick={addUrl}>
            <Plus size={15} /> Add the page
          </button>
        </div>

        {C.items.length > 0 && (
          <>
            <div className="table-wrap mt-4">
              <table className="data">
                <thead>
                  <tr>
                    <th style={{ width: 44 }} />
                    <th>Page</th>
                    <th style={{ width: 110 }}>From</th>
                    <th className="num" style={{ width: 90 }}>
                      Words
                    </th>
                    <th className="num" style={{ width: 90 }}>
                      Sections
                    </th>
                    <th style={{ width: 250 }} />
                  </tr>
                </thead>
                <tbody>
                  {C.items.map((it: any, i: number) => (
                    <tr key={it.id} className={cn(it.include === false && 'opacity-55')}>
                      <td>
                        <Check2
                          checked={it.include !== false}
                          onChange={v => {
                            it.include = v;
                            fresh();
                            commit();
                          }}
                        />
                      </td>
                      <td>
                        <div className="truncate font-medium">{it.title || it.url}</div>
                        <a href={it.url} target="_blank" rel="noreferrer" className="t-meta inline-flex max-w-full items-center gap-1 hover:underline">
                          <span className="truncate">{it.url}</span> <ArrowSquareOut size={11} className="flex-none" />
                        </a>
                      </td>
                      <td className="text-ink-2">{it.source}</td>
                      <td className="num">{it.ex ? fmt(it.ex.words) : '–'}</td>
                      <td className="num">{it.ex ? it.ex.headings.filter((h: any) => h.level === 2).length : '–'}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          {!it.ex && (
                            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => loadOne(it)}>
                              {busy === it.id ? 'Loading…' : 'Load'}
                            </button>
                          )}
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setPasteFor(it);
                              setPasteText('');
                            }}
                          >
                            <ClipboardText size={13} /> Paste the page
                          </button>
                          <button
                            className="btn btn-ghost btn-sm btn-icon"
                            aria-label="Remove this page"
                            onClick={() => {
                              C.items.splice(i, 1);
                              fresh();
                              commit();
                            }}
                          >
                            <Trash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {C.items.some((x: any) => !x.ex) && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button className="btn btn-sm" disabled={!!busy} onClick={loadAll}>
                  {busy === '__all' ? 'Loading…' : 'Load every page'}
                </button>
                <span className="t-meta">Many sites block reading from a browser. If a page will not load, open it, copy its text and use “Paste the page”.</span>
              </div>
            )}
          </>
        )}
        {C.serp?.paa?.length > 0 && (
          <div className="mt-4">
            <div className="t-label mb-1.5">People also ask, from the live results ({C.serp.fetchedAt})</div>
            <div className="flex flex-wrap gap-1.5">
              {C.serp.paa.map((q: string) => (
                <span key={q} className="chip">
                  {q}
                </span>
              ))}
            </div>
          </div>
        )}
      </Tile>

      {!model ? (
        <section className="tile">
          <Empty icon={<UsersThree size={22} />} title="Nothing to compare yet" text="Add two to five pages that rank for the keyword and load their content. The comparison shows the terms, sections and questions they share and this page lacks." />
        </section>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile accent label="Term coverage" value={own.empty ? '–' : cov!.score} unit={own.empty ? undefined : 'of 100'} note={own.empty ? 'No draft yet' : `${missingTerms} terms missing`} info="How many of the terms the compared pages share are in your draft, weighted by how common each term is." />
            <StatTile label="Typical length" value={fmt(model.medWords)} unit="words" note={`yours: ${fmt(own.words)}`} info="The middle word count of the compared pages." />
            <StatTile label="Typical sections" value={model.medH2} unit="H2" note={`yours: ${own.headings.filter((h: any) => h.level === 2).length}`} info="The middle number of H2 sections on the compared pages." />
            <StatTile label="Typical links" value={model.medInt} unit="internal" note={`${model.medExt} to other sites`} info="The middle number of internal and outside links on the compared pages." />
          </div>

          <section className="tile tile-dark flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1 basis-[320px]">
              <h2 className="t-title">Put the gaps into the brief</h2>
              <p className="mt-1 text-[13px] text-white/75">
                Adds {Math.min(15, missingTerms)} missing terms to the keywords, {missingHeads.length} common section{missingHeads.length === 1 ? '' : 's'} to the outline, {openQs.length} open question{openQs.length === 1 ? '' : 's'}, and lifts the word target to match. It can be undone.
              </p>
            </div>
            <button className="btn btn-white" onClick={() => applyGaps(p, model, own)}>
              Add the gaps
            </button>
            <button className="btn btn-white" onClick={() => download(`gaps-${slugify(nameOf(p)) || 'page'}.md`, gapReport(p, model, own), 'text/markdown')}>
              <DownloadSimple size={15} /> Report
            </button>
          </section>

          <Tile title="Terms the ranking pages share" info="Words and phrases used by several of the compared pages. Missing ones are topics your draft does not touch yet.">
            <DataTable columns={termCols} rows={termRows} rowKey={r => r.term} initialSort={{ key: 'df', dir: -1 }} pageSize={15} searchPlaceholder="Find a term" exportName="competitor-terms" />
          </Tile>

          <div className="grid gap-4 lg:grid-cols-2">
            <Tile title="Sections they have in common" info="Headings that appear, in similar words, on several compared pages.">
              {heads.length ? (
                <div className="flex flex-col">
                  {heads.slice(0, 18).map((h, i) => (
                    <div key={i} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0 first:pt-0">
                      <span className="min-w-0 flex-1 truncate text-[13.5px]">{h.label}</span>
                      <span className="t-meta whitespace-nowrap">
                        {h.count} of {model.n}
                      </span>
                      <span className={cn('chip', h.ownHeading ? 'chip-good' : h.ownText ? 'chip-info' : 'chip-warn')}>{h.ownHeading ? 'You have it' : h.ownText ? 'In your text' : 'Missing'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="t-meta">No shared headings found.</div>
              )}
            </Tile>
            <Tile title="Questions they answer" info="Question headings and FAQ items on the compared pages, plus People Also Ask from the live results.">
              {questions.length ? (
                <div className="flex flex-col">
                  {questions.slice(0, 18).map((q, i) => (
                    <div key={i} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0 first:pt-0">
                      <span className="min-w-0 flex-1 text-[13.5px]">{q.q}</span>
                      {q.paa && <span className="chip chip-violet">asked on Google</span>}
                      <span className={cn('chip', q.own ? 'chip-good' : q.planned ? 'chip-info' : 'chip-warn')}>{q.own ? 'Answered' : q.planned ? 'In the brief' : 'Open'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="t-meta">No questions found on the compared pages.</div>
              )}
            </Tile>
          </div>
        </>
      )}

      <Dialog
        open={!!pasteFor}
        onOpenChange={o => !o && setPasteFor(null)}
        width={680}
        title="Paste the page"
        description="Open the competitor page, select all, copy, and paste here. Page source (HTML) works best; plain text works too."
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setPasteFor(null)}>
              Cancel
            </button>
            <button className="btn" disabled={!pasteText.trim()} onClick={savePaste}>
              Use this text
            </button>
          </>
        }
      >
        <div className="t-meta mb-2 truncate">{pasteFor?.url}</div>
        <textarea className="textarea min-h-[260px] font-mono !text-[12.5px]" value={pasteText} onChange={ev => setPasteText(ev.target.value)} placeholder="Paste the page here" aria-label="Pasted page" />
      </Dialog>
    </div>
  );
}
