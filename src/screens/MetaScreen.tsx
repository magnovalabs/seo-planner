// Titles and meta descriptions of every page, edited in one list with their problems next to them.
import { useState } from 'react';
import { Link } from 'react-router';
import { CaretLeft, CaretRight, DownloadSimple, MagicWand, Sparkle, TextT } from '@phosphor-icons/react';
import { destructive, textPx, toast } from '@/engine/host.js';
import { META_ISSUE_FILTERS, TITLE_PX, downloadCsv, metaCsvRows, metaDupCounts, metaIssues } from '@/engine/meta.js';
import { pageUrl, suggestMeta, suggestTitle } from '@/engine/seo.js';
import { nameOf } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { allPages, commit, useEngine, type PageEntry } from '@/store';
import { Empty, PageHead, SearchInput, Select, StatTile, cn } from '@/ui/kit';

const TONE: Record<string, string> = { error: 'chip-bad', warn: 'chip-warn', info: '' };
const PER = 15;

function Bar({ n, min, max, what }: { n: number; min: number; max: number; what: string }) {
  const ok = n >= min && n <= max;
  return (
    <div className="mt-1 flex items-center gap-2">
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-neutral-bg">
        <div className="h-full rounded-full" style={{ width: Math.min(100, (n / max) * 100) + '%', background: !n ? 'transparent' : ok ? 'var(--rag-green)' : 'var(--rag-amber)' }} />
      </div>
      <span className="whitespace-nowrap text-right text-[11.5px] tabular-nums text-ink-3">
        {what}: {n} of {min} to {max} characters
      </span>
    </div>
  );
}

export default function MetaScreen() {
  useEngine();
  const all = allPages();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const dupT = metaDupCounts(all, 'SEO title') as Map<string, number>,
    dupD = metaDupCounts(all, 'Meta description') as Map<string, number>;
  const rows = all.map(e => ({ e, issues: metaIssues(e, dupT, dupD) as [string, string][] }));
  const bad = (r: (typeof rows)[number]) => r.issues.some(i => i[0] !== 'info');
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(r => {
    if (needle && !(nameOf(r.e.page) + ' ' + (r.e.page.brief['SEO title'] || '') + ' ' + (r.e.page.brief['Primary keyword'] || '')).toLowerCase().includes(needle)) return false;
    if (!filter) return true;
    if (filter === 'bad') return bad(r);
    if (filter === 'ok') return !bad(r);
    return r.issues.some(i => i[1].includes(filter));
  });
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const p = Math.min(page, pages - 1);
  const missing = rows.filter(r => r.issues.some(i => /missing/i.test(i[1])));
  const dups = rows.filter(r => r.issues.some(i => /Duplicate/.test(i[1])));
  const good = rows.filter(r => !bad(r)).length;

  const fill = () => {
    const todo = all.filter(e => !(e.page.brief['SEO title'] || '').trim() || !(e.page.brief['Meta description'] || '').trim());
    if (!todo.length) return toast('Every page already has a title and a description.');
    destructive(`Titles and descriptions drafted for ${todo.length} page${todo.length === 1 ? '' : 's'}`, () => {
      for (const e of todo) {
        if (!(e.page.brief['SEO title'] || '').trim()) e.page.brief['SEO title'] = suggestTitle(e);
        if (!(e.page.brief['Meta description'] || '').trim()) e.page.brief['Meta description'] = suggestMeta(e);
      }
    });
  };

  // a plain function, not a component: a component made here would be new on every render and drop the cursor
  const row = (e: PageEntry, issues: [string, string][]) => {
    const b = e.page.brief;
    const t = (b['SEO title'] || '').trim(),
      d = (b['Meta description'] || '').trim();
    const px = t ? Math.round(textPx(t, 20)) : 0;
    return (
      <div key={e.page.id} className="grid gap-x-6 gap-y-3 border-t border-line py-4 first:border-t-0 first:pt-0 lg:grid-cols-[250px_minmax(0,1fr)]">
        <div className="min-w-0">
          <Link to={'/page/' + encodeURIComponent(e.page.id)} className="block truncate text-[14px] font-semibold hover:text-link hover:underline">
            {nameOf(e.page)}
          </Link>
          <div className="t-meta truncate">{pageUrl(e.page) || 'no address yet'}</div>
          {(b['Primary keyword'] || '').trim() && <div className="t-meta mt-0.5 truncate">Keyword: {b['Primary keyword']}</div>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {issues.length ? (
              issues.map((i, n) => (
                <span key={n} className={cn('chip', TONE[i[0]])}>
                  {i[1]}
                </span>
              ))
            ) : (
              <span className="chip chip-good">Good</span>
            )}
          </div>
        </div>
        <div className="grid min-w-0 gap-3">
          <div className="min-w-0">
            <input
              className="input input-sm !font-medium"
              value={b['SEO title'] || ''}
              placeholder={suggestTitle(e)}
              aria-label={`SEO title of ${nameOf(e.page)}`}
              onChange={ev => {
                b['SEO title'] = ev.target.value;
                commit();
              }}
            />
            <Bar n={t.length} min={30} max={60} what="Title" />
            {px > TITLE_PX && <div className="text-[11.5px] text-warn">{px} px wide, Google cuts at about {TITLE_PX}</div>}
          </div>
          <div className="min-w-0">
            <textarea
              className="textarea !min-h-[58px] !py-2 !text-[13px]"
              rows={2}
              value={b['Meta description'] || ''}
              placeholder={suggestMeta(e)}
              aria-label={`Meta description of ${nameOf(e.page)}`}
              onChange={ev => {
                b['Meta description'] = ev.target.value;
                commit();
              }}
            />
            <Bar n={d.length} min={120} max={160} what="Description" />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHead
        title="Titles & meta"
        lead="What Google shows for each page. Fix the missing, the duplicated and the too long here without opening every page."
        actions={
          <>
            <button className="btn btn-outline" onClick={() => downloadCsv('titles-and-meta', metaCsvRows(all, dupT, dupD))}>
              <DownloadSimple size={16} /> Export CSV
            </button>
            <button className="btn btn-outline" onClick={fill}>
              <MagicWand size={16} /> Draft the empty ones
            </button>
            <button className="btn btn-soft" onClick={() => openClaudeDesk('meta')}>
              <Sparkle size={16} /> Ask Claude to write them
            </button>
          </>
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Pages in good shape" value={good} unit={`of ${rows.length}`} note="title and description both sound" info="Pages whose title and description are present, unique, the right length and carry the main keyword." />
        <StatTile label="Missing" value={missing.length} note="no title or no description" info="Pages with an empty SEO title or meta description." onOpen={() => setFilter('missing')} />
        <StatTile label="Duplicates" value={dups.length} note="shared with another page" info="Pages that share their title or description with another page. Google then picks one and may ignore the rest." onOpen={() => setFilter('Duplicate')} />
        <StatTile label="Too long" value={rows.filter(r => r.issues.some(i => /too long/.test(i[1]))).length} note="cut off in the results" info="Titles wider than about 600 px or descriptions over 160 characters get cut off in the results." onOpen={() => setFilter('too long')} />
      </div>

      <section className="tile">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={v => (setQ(v), setPage(0))} placeholder="Find a page, title or keyword" className="w-[280px] max-w-full" />
          <Select
            pill
            ariaLabel="Which pages to show"
            className="!w-[250px]"
            value={filter}
            onChange={v => (setFilter(v), setPage(0))}
            options={[...(META_ISSUE_FILTERS as string[][]).filter(f => f[0] !== 'lowctr').map(f => ({ value: f[0], label: f[1] })), { value: 'missing', label: 'Anything missing' }]}
          />
          <span className="t-meta ml-auto">
            {shown.length} page{shown.length === 1 ? '' : 's'}
          </span>
        </div>
        {shown.length ? (
          shown.slice(p * PER, (p + 1) * PER).map(r => row(r.e, r.issues))
        ) : (
          <Empty icon={<TextT size={22} />} title="No pages match" text="Change the filter or the search." />
        )}
        {pages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-[13px] text-ink-3">
            {p * PER + 1}–{Math.min(shown.length, (p + 1) * PER)} of {shown.length}
            <button className="btn btn-outline btn-sm btn-icon" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label="Previous">
              <CaretLeft size={13} />
            </button>
            <button className="btn btn-outline btn-sm btn-icon" disabled={p >= pages - 1} onClick={() => setPage(p + 1)} aria-label="Next">
              <CaretRight size={13} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
