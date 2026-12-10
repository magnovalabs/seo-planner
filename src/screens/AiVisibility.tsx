// AI search visibility: the prompts people ask ChatGPT, Gemini, Perplexity and Google's AI answers,
// and whether this site is cited in the answer. Checking is done by hand; this screen keeps the record.
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowSquareOut, Copy, Plus, Robot, Sparkle, Trash } from '@phosphor-icons/react';
import { AI_MODELS, SELECT_COLS } from '@/engine/constants.js';
import { copyText, destructive, toast } from '@/engine/host.js';
import { classifyIntent } from '@/engine/seo.js';
import { hostOf, nameOf, normalize, today } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { allPages, commit, useEngine, type PageEntry } from '@/store';
import { DateField, Empty, Field, Menu, PageHead, SearchInput, Select, StatTile, Tile, Tip, cn } from '@/ui/kit';
import { Legend, PillBar } from '@/ui/viz';

const RESULTS = (SELECT_COLS as any)['Cited?'] as string[]; // Cited with link · Mentioned, no link · Not cited · No AI Overview
const STATE = [
  { key: RESULTS[0], label: 'Cited with a link', color: 'var(--viz-solid)', chip: 'chip-good' },
  { key: RESULTS[1], label: 'Mentioned, no link', color: 'var(--viz-mid)', chip: 'chip-info' },
  { key: RESULTS[2], label: 'Not cited', color: 'var(--viz-soft)', chip: 'chip-bad' },
  { key: RESULTS[3], label: 'No AI answer shown', color: 'var(--viz-track)', chip: '' }
];
const ASK_URL: Record<string, (q: string) => string> = {
  ChatGPT: q => 'https://chatgpt.com/?q=' + encodeURIComponent(q),
  Perplexity: q => 'https://www.perplexity.ai/search?q=' + encodeURIComponent(q),
  'Google AI Overviews': q => 'https://www.google.com/search?q=' + encodeURIComponent(q),
  Copilot: q => 'https://copilot.microsoft.com/?q=' + encodeURIComponent(q),
  Claude: q => 'https://claude.ai/new?q=' + encodeURIComponent(q),
  Gemini: () => 'https://gemini.google.com/app'
};
const MAIN_MODELS = ['ChatGPT', 'Gemini', 'Google AI Overviews', 'Perplexity'];

interface Row {
  e: PageEntry;
  r: string[];
  i: number;
  key: string;
}

export default function AiVisibility() {
  useEngine();
  const pagesList = allPages();
  const [q, setQ] = useState('');
  const [model, setModel] = useState('');
  const [result, setResult] = useState('');
  const [shown, setShown] = useState(40);
  const [prompt, setPrompt] = useState('');
  const [pageId, setPageId] = useState('');
  const [newModel, setNewModel] = useState('ChatGPT');

  const rows: Row[] = [];
  for (const e of pagesList) (e.page.plan?.aiCoverage || []).forEach((r: string[], i: number) => String(r[0] ?? '').trim() && rows.push({ e, r, i, key: e.page.id + ':' + i }));

  const count = (list: Row[], k: string) => list.filter(x => (x.r[3] || '') === k).length;
  const checked = rows.filter(x => x.r[3]);
  const cited = count(rows, RESULTS[0]),
    mentioned = count(rows, RESULTS[1]);
  const models = [...new Set(rows.map(x => x.r[1] || 'Not set'))].sort((a, b) => (AI_MODELS as string[]).indexOf(a) - (AI_MODELS as string[]).indexOf(b));

  const rivals = new Map<string, number>();
  for (const x of rows)
    for (const d of String(x.r[4] || '')
      .split(/[,;\n]/)
      .map(s => hostOf(s.trim()) || s.trim().toLowerCase())
      .filter(Boolean))
      rivals.set(d, (rivals.get(d) || 0) + 1);
  const rivalList = [...rivals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const rivalTop = rivalList[0]?.[1] || 1;

  const view = rows.filter(x => (!q || normalize(x.r[0] + ' ' + nameOf(x.e.page)).includes(normalize(q))) && (!model || (x.r[1] || 'Not set') === model) && (!result || (result === 'none' ? !x.r[3] : x.r[3] === result)));

  const set = (x: Row, col: number, v: string) => {
    x.r[col] = v;
    if (col === 3 && v && !x.r[5]) x.r[5] = today();
    commit();
  };
  const add = () => {
    const p = prompt.trim();
    const e = pagesList.find(x => x.page.id === pageId) || pagesList[0];
    if (!p || !e) return;
    (e.page.plan.aiCoverage ||= []).push([p, newModel, classifyIntent(p), '', '', '']);
    commit();
    setPrompt('');
    toast(`Prompt added to “${nameOf(e.page)}”.`);
  };
  const everyAssistant = () => {
    let n = 0;
    destructive('Prompts spread across the four main assistants', () => {
      for (const e of allPages()) {
        const list: string[][] = e.page.plan?.aiCoverage || [];
        const have = new Set(list.map(r => normalize(r[0]) + '|' + (r[1] || '')));
        for (const p of [...new Set(list.map(r => String(r[0] || '').trim()).filter(Boolean))]) {
          const intent = list.find(r => r[0] === p)?.[2] || '';
          // a prompt with no assistant set yet takes the first one
          const blank = list.find(r => r[0] === p && !r[1]);
          if (blank) {
            blank[1] = MAIN_MODELS.find(m => !have.has(normalize(p) + '|' + m)) || MAIN_MODELS[0];
            have.add(normalize(p) + '|' + blank[1]);
          }
          for (const m of MAIN_MODELS)
            if (!have.has(normalize(p) + '|' + m)) {
              list.push([p, m, intent, '', '', '']);
              have.add(normalize(p) + '|' + m);
              n++;
            }
        }
      }
    });
    toast(n ? `${n} row${n === 1 ? '' : 's'} added, so each prompt is tracked on ChatGPT, Gemini, Google AI Overviews and Perplexity.` : 'Every prompt is already tracked on the four main assistants.');
  };

  const row = (x: Row) => {
    const st = STATE.find(s => s.key === x.r[3]);
    const ask = ASK_URL[x.r[1]];
    return (
      <tr key={x.key}>
        <td>
          <div className="font-medium">{x.r[0]}</div>
          <Link to={'/page/' + encodeURIComponent(x.e.page.id)} className="t-meta hover:text-link hover:underline">
            {nameOf(x.e.page)}
          </Link>
        </td>
        <td className="!py-1">
          <Select bare size="sm" ariaLabel="Assistant" value={x.r[1] || ''} placeholder="Choose…" options={AI_MODELS as string[]} onChange={v => set(x, 1, v)} />
        </td>
        <td className="!py-1">
          <Select
            bare
            size="sm"
            ariaLabel="Result"
            value={x.r[3] || ''}
            placeholder="Not checked"
            options={[{ value: '', label: 'Not checked' }, ...STATE.map(s => ({ value: s.key, label: s.label }))]}
            onChange={v => set(x, 3, v)}
            className={cn(st?.chip && 'font-medium')}
          />
        </td>
        <td className="!py-1">
          <input className="input input-sm input-bare" aria-label="Sites cited instead" placeholder="e.g. healthline.com" value={x.r[4] || ''} onChange={e => set(x, 4, e.target.value)} />
        </td>
        <td className="!py-1">
          <DateField value={x.r[5] || ''} onChange={v => set(x, 5, v)} placeholder="Never" ariaLabel="Checked on" />
        </td>
        <td className="!py-1 text-right whitespace-nowrap">
          <Tip content="Copy the prompt">
            <button
              className="btn btn-ghost btn-sm btn-icon"
              aria-label="Copy the prompt"
              onClick={async () => {
                await copyText(x.r[0]);
                toast('Prompt copied.');
              }}
            >
              <Copy size={14} />
            </button>
          </Tip>
          {ask && (
            <Tip content={x.r[1] === 'Gemini' ? 'Open Gemini (paste the prompt there)' : `Ask ${x.r[1] === 'Google AI Overviews' ? 'Google' : x.r[1]} this prompt in a new tab`}>
              <a className="btn btn-ghost btn-sm btn-icon" aria-label="Open the assistant" href={ask(x.r[0])} target="_blank" rel="noreferrer noopener">
                <ArrowSquareOut size={14} />
              </a>
            </Tip>
          )}
          <Tip content="Remove">
            <button className="btn btn-ghost btn-sm btn-icon" aria-label="Remove this prompt" onClick={() => destructive('Prompt removed', () => x.e.page.plan.aiCoverage.splice(x.i, 1))}>
              <Trash size={14} />
            </button>
          </Tip>
        </td>
      </tr>
    );
  };

  return (
    <div>
      <PageHead
        title="AI search visibility"
        lead="People now ask ChatGPT, Gemini, Perplexity and Google's AI answers instead of scrolling results. Keep the prompts that matter here, check them by hand, and record who gets cited."
        actions={
          <>
            {rows.length > 0 && (
              <button className="btn btn-outline" onClick={everyAssistant}>
                <Robot size={16} /> Track each prompt on all four
              </button>
            )}
            <Menu
              trigger={
                <button className="btn btn-soft">
                  <Sparkle size={16} /> Ask Claude for prompts
                </button>
              }
              items={[{ heading: 'For which page' }, ...pagesList.slice(0, 40).map(e => ({ label: nameOf(e.page), hint: e.type, onSelect: () => openClaudeDesk('fanout', e.page.id) }))]}
            />
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Prompts tracked" value={rows.length} note={`${checked.length} checked so far`} info="One row is one prompt on one assistant." />
        <StatTile label="Cited with a link" value={checked.length ? Math.round((cited / checked.length) * 100) : '–'} unit={checked.length ? '%' : undefined} note={`${cited} of ${checked.length} checked`} info="The answer named this site and linked to it. This is the number to grow." />
        <StatTile label="Mentioned, no link" value={mentioned} note="named but not linked" info="The brand shows in the answer but the reader cannot click through. Usually fixed by a clearer, more quotable page." />
        <StatTile label="Not checked yet" value={rows.length - checked.length} note={rows.length - checked.length ? 'open them and mark the result' : 'all up to date'} info="Prompts with no result recorded." />
      </div>

      {rows.length > 0 && (
        <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Tile title="By assistant" info="How the answers treated this site on each assistant. The hatched part has not been checked yet.">
            <div className="flex flex-col gap-3.5">
              {models.map(m => {
                const list = rows.filter(x => (x.r[1] || 'Not set') === m);
                const done = list.filter(x => x.r[3]).length;
                return (
                  <div key={m} className="grid grid-cols-[150px_minmax(0,1fr)_86px] items-center gap-3">
                    <div className="truncate text-[13.5px] font-medium">{m}</div>
                    <PillBar segments={STATE.map(s => ({ value: count(list, s.key), color: s.color, label: s.label }))} rest={{ value: list.length - done, label: 'Not checked' }} />
                    <div className="text-right text-[12.5px] tabular-nums text-ink-2">
                      {count(list, RESULTS[0])} of {list.length} cited
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4">
              <Legend items={[...STATE.map(s => ({ color: s.color, label: s.label })), { hatch: true, label: 'Not checked' }]} />
            </div>
          </Tile>
          <Tile title="Who gets cited instead" info="Sites you noted as cited in the answers, counted across every prompt.">
            {rivalList.length ? (
              <div className="flex flex-col gap-2.5">
                {rivalList.map(([d, n]) => (
                  <div key={d} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_24px] items-center gap-3">
                    <div className="truncate text-[13.5px]">{d}</div>
                    <div className="h-[10px] overflow-hidden rounded-full bg-well">
                      <div className="h-full rounded-full bg-[var(--viz-2)]" style={{ width: Math.max(6, (n / rivalTop) * 100) + '%' }} />
                    </div>
                    <div className="text-right text-[12.5px] tabular-nums text-ink-2">{n}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">Write the cited sites into a prompt's row and they are counted here.</div>
            )}
          </Tile>
        </div>
      )}

      <section className="tile mb-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_200px_auto] md:items-end">
          <Field label="Add a prompt">
            <input className="input" value={prompt} placeholder="e.g. what is the best way to replace a missing tooth" onChange={e => setPrompt(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
          </Field>
          <Field label="Page it belongs to">
            <Select value={pageId || pagesList[0]?.page.id || ''} onChange={setPageId} options={pagesList.map(e => ({ value: e.page.id, label: nameOf(e.page), hint: e.type }))} />
          </Field>
          <Field label="Assistant">
            <Select value={newModel} onChange={setNewModel} options={AI_MODELS as string[]} />
          </Field>
          <button className="btn" disabled={!prompt.trim() || !pagesList.length} onClick={add}>
            <Plus size={16} /> Add
          </button>
        </div>
      </section>

      <section className="tile">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="t-tile mr-auto">Prompts</div>
          <SearchInput value={q} onChange={setQ} placeholder="Search prompts and pages" className="w-[260px] max-w-full" />
          <Select pill className="!w-[200px]" value={model} onChange={setModel} placeholder="Every assistant" options={[{ value: '', label: 'Every assistant' }, ...models]} ariaLabel="Assistant" />
          <Select pill className="!w-[200px]" value={result} onChange={setResult} placeholder="Every result" options={[{ value: '', label: 'Every result' }, { value: 'none', label: 'Not checked' }, ...STATE.map(s => ({ value: s.key, label: s.label }))]} ariaLabel="Result" />
        </div>
        {view.length ? (
          <>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Prompt and its page</th>
                    <th style={{ width: 168 }}>Assistant</th>
                    <th style={{ width: 172 }}>Result</th>
                    <th style={{ width: 178 }}>Sites cited instead</th>
                    <th style={{ width: 138 }}>Checked on</th>
                    <th style={{ width: 104 }} />
                  </tr>
                </thead>
                <tbody>{view.slice(0, shown).map(row)}</tbody>
              </table>
            </div>
            {view.length > shown && (
              <div className="mt-3 text-center">
                <button className="btn btn-outline btn-sm" onClick={() => setShown(s => s + 40)}>
                  Show 40 more ({view.length - shown} left)
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty
            icon={<Robot size={22} />}
            title={rows.length ? 'No prompt matches this filter' : 'No prompts tracked yet'}
            text={rows.length ? 'Clear the search or the filters.' : 'Add the questions your customers would put to an AI assistant, or let Claude list them for a page. Then ask each one and record whether the site was cited.'}
          />
        )}
      </section>
    </div>
  );
}
