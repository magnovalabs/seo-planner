// What search is doing for the site: the trend, the queries, the pages, tracked keywords,
// and the lists of things worth fixing first. Built from Search Console data (file or live).
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowsClockwise, ChartLineUp, Plus, Star, Trash, UploadSimple } from '@phosphor-icons/react';
import { fetchLive } from '@/engine/google.js';
import { toast } from '@/engine/host.js';
import { keywordHistory, mapPagesByPath, perfIndex } from '@/engine/performance.js';
import { nameOf, normalize, today } from '@/engine/utils.js';
import { BUCKETS, delta, queryRows, quickWins, rankBuckets, type QueryRow, type Win } from '@/lib/insights';
import { addTask } from '@/lib/tasks';
import { S, allPages, commit, current, useDerived, useEngine, type PageEntry } from '@/store';
import { DataTable, DateField, Empty, Field, PageHead, Seg, Select, StatTile, TabBar, Tile, Tip, askText, cn, niceDate, type Col } from '@/ui/kit';
import { Delta, Legend, LineSvg, PillBar, Sparkline, fmt } from '@/ui/viz';

type Metric = 'clicks' | 'impressions' | 'ctr' | 'position';
type Tab = 'queries' | 'pages' | 'tracker' | 'wins' | 'log';
const METRICS: { value: Metric; label: string }[] = [
  { value: 'clicks', label: 'Clicks' },
  { value: 'impressions', label: 'Impressions' },
  { value: 'ctr', label: 'CTR' },
  { value: 'position', label: 'Position' }
];
const num = (v: any): number | null => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const span = (g: any) => (g?.start ? `${niceDate(g.start)} to ${niceDate(g.end)}` : g?.sets?.[0]?.name || '');

function PosChange({ now, before }: { now: number | null; before: number | null }) {
  if (now == null || before == null) return <span className="text-ink-3">–</span>;
  const d = before - now; // up is good
  if (Math.abs(d) < 0.05) return <span className="text-ink-3">0</span>;
  return <span className={cn('chip', d > 0 ? 'chip-good' : 'chip-bad')}>{d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(1)}</span>;
}

export default function Performance() {
  useEngine();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (['queries', 'pages', 'tracker', 'wins', 'log'].includes(params.get('tab') || '') ? params.get('tab') : 'queries') as Tab;
  const [metric, setMetric] = useState<Metric>('clicks');
  const [busy, setBusy] = useState(false);
  const [winKind, setWinKind] = useState<'striking' | 'ctr' | 'cannibal' | 'decay'>('striking');
  const [noteDate, setNoteDate] = useState(today());
  const [noteText, setNoteText] = useState('');
  const project = current().project;
  const t = project.tracking;
  t.notes ||= [];

  const pi = perfIndex() as any;
  const qs = useDerived<QueryRow[]>(() => queryRows());
  const wins = useDerived(() => quickWins());
  const byPath = useDerived(() => mapPagesByPath() as Map<string, PageEntry>);

  const live = async () => {
    setBusy(true);
    try {
      const n = (await fetchLive()) as number;
      S.perfMemo = null;
      commit();
      toast(`${fmt(n)} rows read from Google.`);
    } catch (e: any) {
      toast(e.message || 'Google could not be read.');
    } finally {
      setBusy(false);
    }
  };

  if (!pi.a)
    return (
      <div>
        <PageHead title="Performance" lead="Clicks, impressions and positions from Google Search Console, with the queries and pages behind them." />
        <section className="tile">
          <Empty
            icon={<ChartLineUp size={22} />}
            title="No search data yet"
            text="In Search Console open Performance, press Export and download the ZIP. Drop that file here. Or connect Google in Settings and read it live."
            action={
              <>
                <button className="btn" onClick={() => nav('/keywords')}>
                  <UploadSimple size={15} /> Bring in the Search Console file
                </button>
                {(t.gscSite || t.ga4Property) && (
                  <button className="btn btn-outline" disabled={busy} onClick={live}>
                    <ArrowsClockwise size={15} /> {busy ? 'Reading…' : 'Fetch from Google'}
                  </button>
                )}
              </>
            }
          />
        </section>
      </div>
    );

  const A = pi.a.totals,
    B = pi.b?.totals;
  const periodOpts = (pi.periods as any[]).map(g => ({ value: g.key, label: span(g) }));
  const daily: any[] = pi.a.daily,
    dailyB: any[] = pi.b?.daily || [];
  const points = daily.map((r, i) => ({ label: niceDate(r.date).replace(/ \d{4}$/, ''), a: num(r[metric]), b: dailyB[i] ? num(dailyB[i][metric]) : null }));
  const notes = (t.notes as { date: string; text: string }[]).filter(n => daily.some(r => r.date === n.date)).map(n => ({ label: niceDate(n.date).replace(/ \d{4}$/, ''), text: n.text }));
  const buckets = rankBuckets(qs);
  const bucketsPrev = rankBuckets(qs.map(q => ({ position: q.prevPosition })));
  const both = qs.filter(q => q.position != null && q.prevPosition != null);
  const moves = [
    { label: 'moved up', n: both.filter(q => q.prevPosition! - q.position! >= 0.5).length, tone: 'text-good' },
    { label: 'moved down', n: both.filter(q => q.position! - q.prevPosition! >= 0.5).length, tone: 'text-bad' },
    { label: 'new this period', n: qs.filter(q => q.position != null && q.prevPosition == null).length, tone: '' }
  ];
  const tracked = (t.tracked as { q: string }[]).map(x => x.q);
  const isTracked = (q: string) => tracked.some(x => normalize(x) === normalize(q));
  const toggleTrack = (q: string) => {
    if (isTracked(q)) t.tracked = t.tracked.filter((x: any) => normalize(x.q) !== normalize(q));
    else t.tracked.push({ q, addedAt: today() });
    commit();
  };
  const fmtMetric = (n: number) => (metric === 'ctr' ? n.toFixed(1) + '%' : metric === 'position' ? n.toFixed(1) : fmt(n));

  const qCols: Col<QueryRow>[] = [
    {
      key: 'star',
      label: '',
      width: 40,
      sortable: false,
      render: r => (
        <Tip content={isTracked(r.query) ? 'Tracked. Click to stop tracking.' : 'Track this keyword'}>
          <button className={cn('btn btn-ghost btn-sm btn-icon', isTracked(r.query) && '!text-magenta')} aria-label="Track this keyword" onClick={() => toggleTrack(r.query)}>
            <Star size={15} weight={isTracked(r.query) ? 'fill' : 'regular'} />
          </button>
        </Tip>
      )
    },
    { key: 'query', label: 'Query', value: r => r.query, render: r => <span className="font-medium">{r.query}</span>, width: '34%' },
    { key: 'clicks', label: 'Clicks', num: true, value: r => r.clicks, render: r => fmt(r.clicks) },
    { key: 'dclicks', label: 'Change', num: true, info: 'Clicks against the comparison period.', value: r => delta(r.clicks, r.prevClicks), render: r => <Delta value={delta(r.clicks, r.prevClicks)} /> },
    { key: 'impressions', label: 'Impressions', num: true, value: r => r.impressions, render: r => fmt(r.impressions) },
    { key: 'ctr', label: 'CTR', num: true, value: r => r.ctr, render: r => (r.ctr == null ? '–' : r.ctr.toFixed(1) + '%') },
    { key: 'position', label: 'Position', num: true, value: r => r.position, render: r => (r.position == null ? '–' : r.position.toFixed(1)) },
    { key: 'dpos', label: 'Moved', num: true, info: 'Positions gained (green) or lost (red) against the comparison period.', value: r => (r.position != null && r.prevPosition != null ? r.prevPosition - r.position : null), render: r => <PosChange now={r.position} before={r.prevPosition} /> }
  ];

  interface PRow {
    key: string;
    label: string;
    clicks: number;
    prev: number | null;
    impressions: number;
    ctr: number | null;
    position: number | null;
    e?: PageEntry;
    queries: number;
  }
  const pRows: PRow[] = [...(pi.a.pages.values() as Iterable<any>)].map(p => ({ key: p.key, label: p.label, clicks: p.clicks, prev: pi.b?.pages.get(p.key)?.clicks ?? null, impressions: p.impressions, ctr: num(p.ctr), position: num(p.position), e: byPath.get(p.key), queries: pi.a.qpByPage.get(p.key)?.sub?.size || 0 }));
  const pCols: Col<PRow>[] = [
    { key: 'page', label: 'Page', value: r => r.key, render: r => <span className="block max-w-[380px] truncate font-medium">{r.key}</span>, width: '32%' },
    {
      key: 'plan',
      label: 'In the plan',
      value: r => (r.e ? nameOf(r.e.page) : ''),
      render: r =>
        r.e ? (
          <button className="max-w-[220px] truncate text-left text-link hover:underline" onClick={() => nav('/page/' + encodeURIComponent(r.e!.page.id))}>
            {nameOf(r.e.page)}
          </button>
        ) : (
          <span className="text-ink-3">–</span>
        )
    },
    { key: 'clicks', label: 'Clicks', num: true, value: r => r.clicks, render: r => fmt(r.clicks) },
    { key: 'dclicks', label: 'Change', num: true, value: r => delta(r.clicks, r.prev), render: r => <Delta value={delta(r.clicks, r.prev)} /> },
    { key: 'impressions', label: 'Impressions', num: true, value: r => r.impressions, render: r => fmt(r.impressions) },
    { key: 'ctr', label: 'CTR', num: true, value: r => r.ctr, render: r => (r.ctr == null ? '–' : r.ctr.toFixed(1) + '%') },
    { key: 'position', label: 'Position', num: true, value: r => r.position, render: r => (r.position == null ? '–' : r.position.toFixed(1)) }
  ];

  interface TRow {
    q: string;
    position: number | null;
    prev: number | null;
    clicks: number | null;
    page: string;
    hist: (number | null)[];
  }
  const tRows: TRow[] = tracked.map(q => {
    const row = qs.find(x => normalize(x.query) === normalize(q));
    const hist = (keywordHistory(q) as any[]).map(h => num(h.position));
    return { q, position: row?.position ?? null, prev: row?.prevPosition ?? null, clicks: row?.clicks ?? null, page: row?.page || '', hist };
  });
  const tCols: Col<TRow>[] = [
    { key: 'q', label: 'Keyword', value: r => r.q, render: r => <span className="font-medium">{r.q}</span>, width: '30%' },
    { key: 'position', label: 'Position', num: true, value: r => r.position, render: r => (r.position == null ? <span className="chip">not seen</span> : r.position.toFixed(1)) },
    { key: 'dpos', label: 'Moved', num: true, value: r => (r.position != null && r.prev != null ? r.prev - r.position : null), render: r => <PosChange now={r.position} before={r.prev} /> },
    { key: 'trend', label: 'Trend', sortable: false, info: 'Position over every period and day you have data for. Up is better.', render: r => (r.hist.length > 1 ? <Sparkline values={r.hist} invert /> : <span className="text-ink-3">–</span>) },
    { key: 'clicks', label: 'Clicks', num: true, value: r => r.clicks, render: r => (r.clicks == null ? '–' : fmt(r.clicks)) },
    { key: 'page', label: 'Ranking page', value: r => r.page, render: r => <span className="block max-w-[260px] truncate text-ink-2">{r.page ? r.page.replace(/^https?:\/\/[^/]+/, '') || '/' : '–'}</span> },
    {
      key: 'x',
      label: '',
      width: 44,
      sortable: false,
      render: r => (
        <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Stop tracking ${r.q}`} onClick={() => toggleTrack(r.q)}>
          <Trash size={14} />
        </button>
      )
    }
  ];

  const WIN_KINDS = [
    { value: 'striking' as const, label: `Almost on page one (${wins.striking.length})`, what: 'Queries ranking 4 to 20 with real demand. A better section, a clearer title or two internal links often moves them up.' },
    { value: 'ctr' as const, label: `Low click rate (${wins.ctr.length})`, what: 'Queries on page one that get fewer clicks than their position usually earns. Rewrite the title and meta description.' },
    { value: 'cannibal' as const, label: `Two pages, one query (${wins.cannibal.length})`, what: 'Several of your pages compete for the same query. Pick one page, merge or redirect the other, and link to the winner.' },
    { value: 'decay' as const, label: `Losing clicks (${wins.decay.length})`, what: 'Pages that lost a quarter or more of their clicks against the comparison period. Refresh them first.' }
  ];
  const winList: Win[] = wins[winKind];
  const taskFor = (w: Win) => addTask({ title: `${winKind === 'ctr' ? 'Rewrite title and meta for' : winKind === 'cannibal' ? 'Fix overlap on' : winKind === 'decay' ? 'Refresh' : 'Push up'} “${w.title}”`, note: w.detail, pageId: w.pageId || '', source: 'Quick win' });

  return (
    <div>
      <PageHead
        title="Performance"
        lead="Clicks, impressions and positions from Google Search Console, with the queries and pages behind them."
        actions={
          <>
            {(t.gscSite || t.ga4Property) && (
              <button className="btn btn-outline" disabled={busy} onClick={live}>
                <ArrowsClockwise size={16} /> {busy ? 'Reading…' : 'Fetch from Google'}
              </button>
            )}
            <button className="btn btn-outline" onClick={() => nav('/keywords')}>
              <UploadSimple size={16} /> Bring in a file
            </button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Period">
          <Select
            pill
            className="!w-[260px]"
            value={pi.A.key}
            options={periodOpts}
            onChange={v => {
              t.a = v;
              S.perfMemo = null;
              commit();
            }}
          />
        </Field>
        <Field label="Compared with">
          <Select
            pill
            className="!w-[260px]"
            value={pi.B ? pi.B.key : 'none'}
            options={[...periodOpts.filter(o => o.value !== pi.A.key), { value: 'none', label: 'Nothing' }]}
            onChange={v => {
              t.b = v;
              S.perfMemo = null;
              commit();
            }}
          />
        </Field>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Clicks" value={fmt(A.clicks)} chip={B && <Delta value={delta(A.clicks, B.clicks)} glass />} note={B ? `was ${fmt(B.clicks)}` : undefined} info="Times someone clicked through to the site from Google in this period." />
        <StatTile label="Impressions" value={fmt(A.impressions)} chip={B && <Delta value={delta(A.impressions, B.impressions)} />} note={B ? `was ${fmt(B.impressions)}` : undefined} info="Times a page of the site was shown in Google results." />
        <StatTile label="Click rate" value={num(A.ctr) == null ? '–' : num(A.ctr)!.toFixed(1)} unit="%" chip={B && num(B.ctr) != null && num(A.ctr) != null && <Delta value={num(A.ctr)! - num(B.ctr)!} suffix=" pts" digits={1} />} info="Clicks divided by impressions. The change is in percentage points." />
        <StatTile
          label="Average position"
          value={num(A.position) == null ? '–' : num(A.position)!.toFixed(1)}
          chip={B && num(B.position) != null && num(A.position) != null && <PosChange now={num(A.position)} before={num(B.position)} />}
          note={B && num(B.position) != null ? `was ${num(B.position)!.toFixed(1)}` : undefined}
          info="Average place in Google across all queries, weighted by impressions. Lower is better."
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Tile title="Trend" info="Each day of the period, with the comparison period as a dashed line. Dated notes from the change log show as markers." action={<Seg value={metric} onChange={setMetric} options={METRICS} ariaLabel="Which number to chart" />}>
          {points.length > 1 ? (
            <LineSvg points={points} invert={metric === 'position'} format={fmtMetric} nameA={span(pi.A)} nameB={pi.B ? span(pi.B) : 'Comparison'} notes={notes} />
          ) : (
            <div className="well hatch flex h-[220px] items-center justify-center px-6 text-center text-[13.5px] text-ink-3">No day-by-day rows in this period. The Search Console ZIP has them in its Dates file.</div>
          )}
        </Tile>
        <Tile title="Where the queries rank" info="How many queries sit in each band of Google positions, now and in the comparison period.">
          <div className="t-meta mb-1.5">This period</div>
          <PillBar segments={BUCKETS.map((b, i) => ({ value: buckets[i], color: b.color, label: b.label }))} />
          {pi.b && (
            <>
              <div className="t-meta mb-1.5 mt-4">Comparison</div>
              <PillBar segments={BUCKETS.map((b, i) => ({ value: bucketsPrev[i], color: b.color, label: b.label }))} />
            </>
          )}
          <div className="mt-4">
            <Legend items={BUCKETS.map((b, i) => ({ color: b.color, label: `${b.label}: ${fmt(buckets[i])}` }))} />
          </div>
          {pi.b && (
            <div className="mt-5 grid grid-cols-3 gap-2">
              {moves.map(m => (
                <div key={m.label} className="well px-3 py-2.5">
                  <div className={cn('text-[22px] leading-none tracking-[-0.02em]', m.tone)}>{m.n}</div>
                  <div className="t-meta mt-1.5">{m.label}</div>
                </div>
              ))}
            </div>
          )}
        </Tile>
      </div>

      <div className="mb-4 overflow-x-auto">
        <TabBar
          value={tab}
          onChange={v => setParams(v === 'queries' ? {} : { tab: v }, { replace: true })}
          tabs={[
            { id: 'queries', label: 'Queries', count: qs.length },
            { id: 'pages', label: 'Pages', count: pRows.length },
            { id: 'tracker', label: 'Rank tracker', count: tracked.length },
            { id: 'wins', label: 'Quick wins', count: wins.striking.length + wins.ctr.length + wins.cannibal.length + wins.decay.length },
            { id: 'log', label: 'Change log', count: t.notes.length }
          ]}
        />
      </div>

      {tab === 'queries' && (
        <section className="tile">
          <DataTable columns={qCols} rows={qs} rowKey={r => r.query} initialSort={{ key: 'clicks', dir: -1 }} searchPlaceholder="Find a query" exportName="queries" pageSize={25} />
        </section>
      )}
      {tab === 'pages' && (
        <section className="tile">
          <DataTable columns={pCols} rows={pRows} rowKey={r => r.key} initialSort={{ key: 'clicks', dir: -1 }} searchPlaceholder="Find a page" exportName="pages" pageSize={25} />
        </section>
      )}
      {tab === 'tracker' && (
        <Tile
          title="Tracked keywords"
          info="Keywords you chose to watch. Positions come from your Search Console data, so they are your real average position, not a one-off check."
          action={
            <>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => {
                  let n = 0;
                  for (const e of allPages()) {
                    const k = (e.page.brief?.['Primary keyword'] || '').trim();
                    if (k && !isTracked(k) && !t.tracked.some((x: any) => normalize(x.q) === normalize(k))) {
                      t.tracked.push({ q: k, addedAt: today() });
                      n++;
                    }
                  }
                  commit();
                  toast(n ? `${n} main keyword${n === 1 ? '' : 's'} from the plan added.` : 'Every main keyword of the plan is already tracked.');
                }}
              >
                <Star size={13} /> Track every main keyword
              </button>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const v = await askText({ title: 'Track keywords', label: 'One keyword, or several separated by commas', okLabel: 'Track' });
                  if (!v) return;
                  for (const q of v.split(/[,\n]/).map(x => x.trim()).filter(Boolean)) if (!t.tracked.some((x: any) => normalize(x.q) === normalize(q))) t.tracked.push({ q, addedAt: today() });
                  commit();
                }}
              >
                <Plus size={13} /> Add keywords
              </button>
            </>
          }
        >
          {tRows.length ? (
            <DataTable columns={tCols} rows={tRows} rowKey={r => r.q} search={tRows.length > 12} exportName="tracked-keywords" pageSize={25} />
          ) : (
            <Empty icon={<Star size={22} />} title="No keywords tracked yet" text="Star a query in the Queries tab, or track the main keyword of every page in the plan with one click." />
          )}
        </Tile>
      )}
      {tab === 'wins' && (
        <Tile title="Quick wins" info="Four lists worked out from your own search data. The number on the right is a rough estimate of extra clicks per period if the fix works.">
          <div className="mb-3 overflow-x-auto">
            <Seg value={winKind} onChange={setWinKind} options={WIN_KINDS.map(k => ({ value: k.value, label: k.label }))} ariaLabel="Which list" />
          </div>
          <p className="mb-3 max-w-[80ch] text-[13.5px] text-ink-2">{WIN_KINDS.find(k => k.value === winKind)!.what}</p>
          {winList.length ? (
            <div className="flex flex-col">
              {winList.slice(0, 30).map((w, i) => (
                <div key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                  <div className="min-w-0 flex-1 basis-[320px]">
                    <div className="truncate text-[13.5px] font-semibold">{w.title}</div>
                    <div className="t-meta truncate">{w.detail}</div>
                  </div>
                  <span className="chip chip-good whitespace-nowrap">+{fmt(w.gain)} clicks</span>
                  {w.pageId && (
                    <button className="btn btn-outline btn-sm" onClick={() => nav('/page/' + encodeURIComponent(w.pageId!))}>
                      Open the page
                    </button>
                  )}
                  <button className="btn btn-outline btn-sm" onClick={() => taskFor(w)}>
                    <Plus size={13} /> Task
                  </button>
                </div>
              ))}
              {winList.length > 30 && <div className="t-meta border-t border-line pt-2.5">and {winList.length - 30} more, smaller ones</div>}
            </div>
          ) : (
            <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">{winKind === 'decay' && !pi.b ? 'Needs a comparison period.' : 'Nothing in this list right now.'}</div>
          )}
        </Tile>
      )}
      {tab === 'log' && (
        <Tile title="Change log" info="Write down what changed and when: a title rewrite, a migration, a Google update. Each note shows as a marker on the trend, so a jump or a drop has its cause next to it.">
          <div className="mb-4 grid gap-3 md:grid-cols-[180px_minmax(0,1fr)_auto] md:items-end">
            <Field label="Date">
              <DateField value={noteDate} onChange={setNoteDate} />
            </Field>
            <Field label="What changed">
              <input className="input" value={noteText} placeholder="e.g. New titles on all service pages" onChange={e => setNoteText(e.target.value)} />
            </Field>
            <button
              className="btn"
              disabled={!noteText.trim() || !noteDate}
              onClick={() => {
                t.notes.push({ date: noteDate, text: noteText.trim() });
                t.notes.sort((a: any, b: any) => b.date.localeCompare(a.date));
                setNoteText('');
                commit();
              }}
            >
              <Plus size={15} /> Add the note
            </button>
          </div>
          {t.notes.length ? (
            <div className="flex flex-col">
              {(t.notes as any[]).map((n, i) => (
                <div key={i} className="flex items-center gap-3 border-t border-line py-2.5">
                  <span className="chip whitespace-nowrap">{niceDate(n.date)}</span>
                  <span className="min-w-0 flex-1 text-[13.5px]">{n.text}</span>
                  <button
                    className="btn btn-ghost btn-sm btn-icon"
                    aria-label="Remove this note"
                    onClick={() => {
                      t.notes.splice(i, 1);
                      commit();
                    }}
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No notes yet.</div>
          )}
        </Tile>
      )}
    </div>
  );
}
