// Compare this page with the pages that rank for its keyword. Pages come from a live search (your own SERP key),
// an address typed in, or the page itself pasted or uploaded when a site blocks reading from a browser.
// The comparison is shown in eight views (GapViews).
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowClockwise, ArrowSquareOut, ClipboardText, CopySimple, DownloadSimple, ListPlus, MagnifyingGlass, Plus, Trash, UploadSimple, UsersThree } from '@phosphor-icons/react';
import { serpUrlKey, siteHostOf } from '@/engine/clustering.js';
import { applyGaps, asHtml, competitorModel, extractPage, gapCsv, gapReport, ownPageData, pageAddress, savedPageHtml } from '@/engine/competitor.js';
import { copyText, destructive, download, toast } from '@/engine/host.js';
import { CORS_HELP, fetchPage, fetchSerp } from '@/engine/integrations.js';
import { proj } from '@/engine/model.js';
import { hostOf, normalize, rawName, slugify, today, uid } from '@/engine/utils.js';
import { S, commit, useDerived, type PageEntry } from '@/store';
import { Check2, Dialog, Empty, Field, FileButton, Tile, Tip, cn, niceDate } from '@/ui/kit';
import { fmt } from '@/ui/viz';
import { ChecklistView, EntitiesView, HeadingsView, LinksView, MetaView, OverviewView, QuestionsView, TermsView, buildGap, shortName, type Gap } from './GapViews';

const MAX = 10;
const ACCEPT = '.html,.htm,.mhtml,.mht,.txt,.md';
const VIEWS: { id: string; label: string; View: (props: { g: Gap }) => ReactNode }[] = [
  { id: 'overview', label: 'Overview and scores', View: OverviewView },
  { id: 'terms', label: 'Keywords and terms', View: TermsView },
  { id: 'entities', label: 'Entities and semantics', View: EntitiesView },
  { id: 'headings', label: 'Headings', View: HeadingsView },
  { id: 'questions', label: 'Questions', View: QuestionsView },
  { id: 'links', label: 'Linking', View: LinksView },
  { id: 'meta', label: 'Title, meta and tone', View: MetaView },
  { id: 'checklist', label: 'Expert checklist', View: ChecklistView }
];

const fresh = () => {
  S.compMemo = null;
  S.semMemo = null;
};
const isAddress = (u: string) => /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(u || '');
const fileTitle = (name: string) => name.replace(/\.(html?|mht(ml)?|txt|md)$/i, '').replace(/[_-]+/g, ' ').trim();
const sourceLabel = (s = '') => {
  const m = s.match(/^(?:SERP #|Result )(\d+)/);
  return m ? `Google #${m[1]}` : !s || /^(Manual|Typed in|By hand)$/i.test(s) ? 'Added by hand' : s;
};
const whyNot = (err: any) => {
  const m = String(err?.message || '');
  const code = m.match(/^Proxy returned (\d+)/)?.[1];
  return !m || m === CORS_HELP ? 'the site does not let a browser read it' : code ? `the fetch proxy could not read it (error ${code})` : m.replace(/\.$/, '');
};
/** Reads a page's source (HTML, or plain text) into a competitor entry. */
function readInto(it: any, source: string) {
  it.ex = extractPage(asHtml(source), it.url);
  it.title ||= it.ex.title || it.ex.headings.find((h: any) => h.level === 1)?.text || '';
  it.fetchedAt = today();
}

export default function CompetitorsTab({ e }: { e: PageEntry }) {
  const p = e.page;
  const C = (p.competitors ||= { keyword: p.brief['Primary keyword'] || rawName(p), items: [], serp: null });
  C.items ||= [];
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find(v => v.id === params.get('gap')) || VIEWS[0];
  const [busy, setBusy] = useState('');
  const [pasteFor, setPasteFor] = useState<any>(null);
  // worked out again only when the workspace changes, not on every keystroke in the forms below
  const g = useDerived(() => {
    const model = competitorModel(p);
    return model ? buildGap(p, model, ownPageData(p)) : null;
  }, [p]);
  const host = siteHostOf();
  const full = C.items.length >= MAX;
  const numberOf = new Map<string, number>((g?.model.items || []).map((x: any, i: number) => [x.id, i + 1]));
  const known = (u: string) => !!u && C.items.some((x: any) => x.url && serpUrlKey(x.url) === serpUrlKey(u));
  const newItem = (url: string, title = '', source = 'Manual'): any => ({ id: uid(), url, title, source, addedAt: today(), include: true });
  const showView = (id: string) =>
    setParams(
      prev => {
        const n = new URLSearchParams(prev);
        if (id === 'overview') n.delete('gap');
        else n.set('gap', id);
        return n;
      },
      { replace: true }
    );

  const load = async (it: any) => readInto(it, await fetchPage(it.url));
  const loadOne = async (it: any) => {
    setBusy(it.id);
    try {
      await load(it);
      toast(`${shortName(it)} read: ${fmt(it.ex.words)} words.`);
    } catch (err) {
      toast(`${shortName(it)} could not be read: ${whyNot(err)}. Use “Paste the page” on its card.`);
    } finally {
      fresh();
      commit();
      setBusy('');
    }
  };
  const loadAll = async () => {
    const todo = C.items.filter((x: any) => !x.ex && isAddress(x.url));
    if (!todo.length) return toast('Every page is already read.');
    setBusy('__all');
    let ok = 0;
    for (const it of todo) {
      try {
        await load(it);
        ok++;
      } catch {
        // counted below; the page keeps its card so it can be pasted in
      }
    }
    fresh();
    commit();
    setBusy('');
    toast(
      ok === todo.length
        ? `${ok} page${ok === 1 ? '' : 's'} read.`
        : `${ok} of ${todo.length} read. The other sites do not let a browser read them: use “Paste the page” on their cards, or add a fetch proxy in Settings.`
    );
  };
  const findTop = async () => {
    const kw = String(C.keyword || p.brief['Primary keyword'] || '').trim();
    if (!kw) return toast('Type the keyword to search for first.');
    if (full) return toast(`Up to ${MAX} pages can be compared. Remove some first.`);
    setBusy('__serp');
    try {
      const r: any = await fetchSerp(kw);
      C.serp = { fetchedAt: r.fetchedAt, results: r.results, paa: r.paa, features: r.features, ai: r.ai, related: r.related };
      ((proj() as any).serps ||= {})[normalize(r.keyword)] = r;
      let added = 0;
      for (const x of r.results) {
        if (added >= 5 || C.items.length >= MAX) break;
        if ((host && hostOf(x.url) === host) || known(x.url)) continue;
        C.items.push(newItem(x.url, x.title, 'SERP #' + x.position));
        added++;
      }
      fresh();
      commit();
      toast(added ? `${added} page${added === 1 ? '' : 's'} added from the live top 10. Read them next with “Load every page”.` : 'The top results are already on the list.');
    } catch (err: any) {
      toast(err.message || 'The search could not be run.');
    } finally {
      setBusy('');
    }
  };

  /** A page typed in or pasted on the form. True when the form can be cleared. */
  const addByHand = async (typed: string, source: string) => {
    const u0 = typed.trim(),
      txt = source.trim();
    if (!u0 && !txt) return (toast('Type the page address, paste the page, or upload a saved copy.'), false);
    if (u0 && !isAddress(u0)) return (toast('Type the full address, starting with https://'), false);
    if (full) return (toast(`Up to ${MAX} pages can be compared. Remove one first.`), false);
    const u = u0 || pageAddress(txt);
    if (known(u)) return (toast('That page is already on the list.'), false);
    const it = newItem(u);
    C.items.push(it);
    if (txt) {
      readInto(it, txt);
      toast(`${it.title || 'The page'} was added: ${fmt(it.ex.words)} words read.`);
    } else {
      setBusy('__add');
      try {
        await load(it);
        toast(`${it.title || shortName(it)} was added: ${fmt(it.ex.words)} words read.`);
      } catch (err) {
        toast(`The page was added, but ${whyNot(err)}. Use “Paste the page” on its card.`);
      }
      setBusy('');
    }
    fresh();
    commit();
    return true;
  };
  /** Pages saved from the browser, one competitor each. */
  const uploadFiles = async (files: File[], typed: string) => {
    const room = MAX - C.items.length;
    if (room <= 0) return (toast(`Up to ${MAX} pages can be compared. Remove one first.`), false);
    let added = 0,
      skipped = 0;
    for (const f of files.slice(0, room)) {
      const raw = await f.text();
      const html = savedPageHtml(raw, f.name);
      const u = (files.length === 1 && isAddress(typed.trim()) ? typed.trim() : '') || pageAddress(raw) || pageAddress(html);
      if (known(u)) {
        skipped++;
        continue;
      }
      const it = newItem(u);
      readInto(it, html);
      it.title ||= fileTitle(f.name);
      C.items.push(it);
      added++;
    }
    fresh();
    commit();
    const left = Math.max(0, files.length - room);
    toast(`${added} saved page${added === 1 ? '' : 's'} added${skipped ? `, ${skipped} already on the list` : ''}${left ? `, ${left} left out (${MAX} pages at most)` : ''}.`);
    return added > 0;
  };
  /** New content for a page already on the list. */
  const pasteInto = (it: any, source: string, fileName = '') => {
    const html = savedPageHtml(source, fileName);
    if (!it.url) {
      const u = pageAddress(source) || pageAddress(html);
      if (u && !known(u)) it.url = u;
    }
    readInto(it, html);
    if (fileName) it.title ||= fileTitle(fileName);
    fresh();
    commit();
    setPasteFor(null);
    toast(`${shortName(it)} read: ${fmt(it.ex.words)} words.`);
  };
  const remove = (it: any) =>
    destructive(`${shortName(it)} removed from the comparison`, () => {
      C.items.splice(C.items.indexOf(it), 1);
      fresh();
    });

  const gapsToAdd = g
    ? {
        terms: Math.min(15, g.termRows.filter(r => r.status === 'missing').length),
        heads: g.heads.filter(h => h.count >= Math.ceil(g.model.n / 2) && !h.ownHeading).length,
        qs: g.questions.filter(q => !q.own && !q.planned && (q.count >= 2 || q.paa)).length
      }
    : null;
  const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

  return (
    <div className="flex flex-col gap-4">
      <Tile title="Pages to compare with" info="The pages that rank for this page's keyword. Five is usually enough, ten at most. Untick a page to leave it out of the comparison without removing it.">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Keyword to compare on">
            <input
              className="input"
              value={C.keyword || ''}
              placeholder="e.g. dental implant cost"
              aria-label="Keyword to compare on"
              onChange={ev => {
                C.keyword = ev.target.value;
                commit();
              }}
            />
          </Field>
          <div className="flex flex-wrap items-end gap-2">
            <Tip content="Reads the live top 10 with your own Serper or DataForSEO key (Settings) and adds the first five that are not your own site. One search is used.">
              <button className="btn btn-outline" disabled={!!busy || full} onClick={findTop}>
                <MagnifyingGlass size={15} /> {busy === '__serp' ? 'Searching…' : 'Find the top 5 on Google'}
              </button>
            </Tip>
            {C.items.some((x: any) => !x.ex && isAddress(x.url)) && (
              <button className="btn btn-outline" disabled={!!busy} onClick={loadAll}>
                <ArrowClockwise size={15} /> {busy === '__all' ? 'Reading…' : 'Load every page'}
              </button>
            )}
          </div>
        </div>
        {C.serp && (
          <p className="t-meta mt-3">
            Google checked {niceDate(C.serp.fetchedAt)}: {C.serp.features?.length ? 'shows ' + C.serp.features.join(', ') : 'no special results'}
            {C.serp.ai &&
              ` · the AI Overview cites ${plural(C.serp.ai.refs?.length || 0, 'source')}${host ? ((C.serp.ai.refs || []).some((u: string) => hostOf(u) === host) ? ', yours among them' : ', not yours') : ''}`}
          </p>
        )}

        {C.items.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {C.items.map((it: any) => {
              const n = numberOf.get(it.id),
                src = sourceLabel(it.source),
                web = isAddress(it.url),
                off = it.include === false;
              return (
                <div key={it.id} className={cn('well flex min-w-0 flex-col gap-1.5 px-4 py-3', off && 'opacity-60')}>
                  <div className="flex items-center gap-2">
                    <Check2
                      checked={!off}
                      onChange={v => {
                        it.include = v;
                        fresh();
                        commit();
                      }}
                      label={
                        <span className="font-semibold tabular-nums">
                          <span className="sr-only">Compare </span>
                          {n ? '#' + n : shortName(it)}
                        </span>
                      }
                    />
                    <span className={cn('chip', src.startsWith('Google') ? 'chip-violet' : 'chip-info')}>{src}</span>
                    <Tip content="Remove from the comparison">
                      <button className="btn btn-ghost btn-sm btn-icon ml-auto" aria-label={`Remove ${shortName(it)}`} onClick={() => remove(it)}>
                        <Trash size={14} />
                      </button>
                    </Tip>
                  </div>
                  <div className="line-clamp-2 text-[14px] font-semibold leading-snug">{it.title || it.ex?.title || shortName(it)}</div>
                  {web ? (
                    <a href={it.url} target="_blank" rel="noreferrer" className="t-meta inline-flex max-w-full items-center gap-1 hover:underline">
                      <span className="truncate">{it.url.replace(/^https?:\/\/(www\.)?/i, '')}</span> <ArrowSquareOut size={11} className="flex-none" />
                    </a>
                  ) : (
                    <div className="t-meta">Pasted, no address</div>
                  )}
                  <div className={cn('text-[12.5px]', it.ex ? 'text-ink-2' : 'font-medium text-warn')}>
                    {off ? 'Left out of the comparison' : it.ex ? `${fmt(it.ex.words)} words · ${it.ex.headings.length} headings · ${it.ex.links.length} links` : 'Not read yet'}
                  </div>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-1.5">
                    {web && (
                      <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => loadOne(it)}>
                        <ArrowClockwise size={13} /> {busy === it.id ? 'Reading…' : it.ex ? 'Load again' : 'Load the page'}
                      </button>
                    )}
                    <button className="btn btn-outline btn-sm" onClick={() => setPasteFor(it)}>
                      <ClipboardText size={13} /> Paste the page
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="t-meta mt-4">No pages yet. Find the top 5 on Google, or add a page by hand below.</p>
        )}

        <AddByHand count={C.items.length} busy={busy} onAdd={addByHand} onUpload={uploadFiles} />

        {C.serp?.paa?.length > 0 && (
          <div className="mt-4">
            <div className="t-label mb-1.5">People also ask, from the live results</div>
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

      {g && gapsToAdd && (
        <section className="tile tile-dark flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-[300px]">
            <h2 className="t-title">Put the gaps into the brief</h2>
            <p className="mt-1 text-[13px] text-white/75">
              Adds {plural(gapsToAdd.terms, 'missing term')} to the keywords, {plural(gapsToAdd.heads, 'common section')} to the outline and {plural(gapsToAdd.qs, 'open question')}, and lifts the word target to match the compared pages. It can be undone.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-white" onClick={() => applyGaps(p, g.model, g.own)}>
              <ListPlus size={15} /> Add the gaps to the brief
            </button>
            <button className="btn btn-white" onClick={() => copyText(gapReport(p, g.model, g.own))}>
              <CopySimple size={15} /> Copy the report
            </button>
            <button className="btn btn-white" onClick={() => download(`${slugify(rawName(p)) || 'page'}-competitor-gap.csv`, gapCsv(p, g.model, g.own), 'text/csv;charset=utf-8')}>
              <DownloadSimple size={15} /> Download CSV
            </button>
          </div>
        </section>
      )}

      <Tile title="Gap analysis" info="Your page next to every compared page, one side of the gap per view. The + buttons add what is missing to this page's brief, outline or entity map.">
        {g ? (
          <>
            <div role="tablist" aria-label="Gap views" className="mb-5 flex flex-wrap gap-1.5">
              {VIEWS.map(v => (
                <button key={v.id} type="button" role="tab" aria-selected={v.id === view.id} className={cn('btn btn-sm', v.id !== view.id && 'btn-soft')} onClick={() => showView(v.id)}>
                  {v.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" aria-label={view.label}>
              <view.View g={g} />
            </div>
          </>
        ) : (
          <Empty
            icon={<UsersThree size={22} />}
            title={C.items.length ? 'Read the pages to see the gap' : 'Add competitor pages to see the gap'}
            text={
              C.items.length
                ? 'Load the pages from their addresses, or paste or upload them. Then you get scores for your page and each compared page, the terms, entities, sections and questions they cover, their links, titles and tone, and an expert checklist side by side.'
                : 'Add two to five pages that rank for the keyword. Then you get scores for your page and each compared page, the terms, entities, sections and questions they cover, their links, titles and tone, and an expert checklist side by side.'
            }
          />
        )}
      </Tile>

      <PasteDialog it={pasteFor} onClose={() => setPasteFor(null)} onUse={pasteInto} />
    </div>
  );
}

function AddByHand({ count, busy, onAdd, onUpload }: { count: number; busy: string; onAdd: (url: string, text: string) => Promise<boolean>; onUpload: (files: File[], url: string) => Promise<boolean> }) {
  const [addr, setAddr] = useState('');
  const [text, setText] = useState('');
  const full = count >= MAX;
  const add = async () => {
    if (await onAdd(addr, text)) {
      setAddr('');
      setText('');
    }
  };
  return (
    <div className="well mt-4 px-4 py-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-semibold">Add a competitor by hand</h3>
        <span className="t-meta">
          {count} of {MAX} pages
        </span>
      </div>
      <div className="grid gap-3">
        <Field label="Page address">
          <input className="input" type="url" inputMode="url" value={addr} placeholder="https://competitor.com/page" aria-label="Competitor page address" onChange={ev => setAddr(ev.target.value)} onKeyDown={ev => ev.key === 'Enter' && add()} />
        </Field>
        <Field label="The page itself (optional)" hint="Leave this empty to read the page from its address. Many sites block that: then open the page, press Ctrl+U, select all, copy, and paste it here. Plain text works too. With a pasted page the address can stay empty.">
          <textarea className="textarea min-h-[110px] font-mono !text-[12.5px]" value={text} placeholder="Paste the page source (HTML) or its text" aria-label="Competitor page source or text" onChange={ev => setText(ev.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn" disabled={full || busy === '__add'} onClick={add}>
          <Plus size={15} /> {busy === '__add' ? 'Reading the page…' : 'Add the competitor'}
        </button>
        <FileButton
          accept={ACCEPT}
          multiple
          onFiles={async files => {
            if (full) return toast(`Up to ${MAX} pages can be compared. Remove one first.`);
            if (await onUpload(files, addr)) setAddr('');
          }}
        >
          <UploadSimple size={15} /> Upload saved pages
        </FileButton>
        <span className="t-meta">Save a page from the browser (Save page as), then upload it. Several at once is fine.</span>
      </div>
    </div>
  );
}

function PasteDialog({ it, onClose, onUse }: { it: any; onClose: () => void; onUse: (it: any, source: string, fileName?: string) => void }) {
  const [text, setText] = useState('');
  const close = () => {
    setText('');
    onClose();
  };
  return (
    <Dialog
      open={!!it}
      onOpenChange={o => !o && close()}
      width={680}
      title={it?.ex ? 'Paste the page again' : 'Paste the page'}
      description="Open the page, press Ctrl+U to see its source, select all, copy, and paste it here. Plain text works too, but the source also carries the title, description, links and schema."
      footer={
        <>
          <FileButton
            className="btn btn-ghost mr-auto"
            accept={ACCEPT}
            onFiles={async files => {
              onUse(it, await files[0].text(), files[0].name);
              setText('');
            }}
          >
            <UploadSimple size={15} /> Upload a saved page
          </FileButton>
          <button className="btn btn-outline" onClick={close}>
            Cancel
          </button>
          <button
            className="btn"
            disabled={!text.trim()}
            onClick={() => {
              onUse(it, text);
              setText('');
            }}
          >
            Use this page
          </button>
        </>
      }
    >
      <div className="t-meta mb-2 truncate">{it ? (isAddress(it.url) ? it.url : it.title || 'Pasted page') : ''}</div>
      <textarea className="textarea min-h-[260px] font-mono !text-[12.5px]" value={text} onChange={ev => setText(ev.target.value)} placeholder="Paste the page here" aria-label="Pasted page" />
    </Dialog>
  );
}
