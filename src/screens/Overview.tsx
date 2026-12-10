// The project's front page: where it stands, what the search data says, and the next useful thing to do.
import { useNavigate } from 'react-router';
import { ArrowRight, ArrowUpRight, Database, TreeStructure } from '@phosphor-icons/react';
import { siteAuthority, topicAuthority } from '@/engine/clustering.js';
import { clustersOf } from '@/engine/model.js';
import { perfIndex } from '@/engine/performance.js';
import { issuesFor, keywordIndex } from '@/engine/seo.js';
import { daysBetween, nameOf, today } from '@/engine/utils.js';
import { BUCKETS, auditAll, delta, pipeline, queryRows, quickWins, rankBuckets, type Win } from '@/lib/insights';
import { S, allPages, current, useDerived } from '@/store';
import { Empty, PageHead, StatTile, StatusChip, Tile, Tip, niceDate } from '@/ui/kit';
import { Delta, HalfGauge, Legend, Meter, PillBar, fmt } from '@/ui/viz';

const WIN_LABEL: Record<Win['kind'], { label: string; cls: string }> = {
  striking: { label: 'Almost page one', cls: 'chip-magenta' },
  ctr: { label: 'Low click rate', cls: 'chip-warn' },
  cannibal: { label: 'Two pages compete', cls: 'chip-bad' },
  decay: { label: 'Losing clicks', cls: 'chip-info' }
};

export default function Overview() {
  const nav = useNavigate();
  const { client, project } = current();
  const d = useDerived(() => {
    const list = allPages();
    const audits = auditAll();
    const pipe = pipeline(list);
    const pi = perfIndex();
    const qs = queryRows(pi);
    const buckets = rankBuckets(qs);
    const prevTop10 = pi.b ? [...(pi.b.queries.values() as Iterable<any>)].filter(q => q.position !== '' && q.position <= 10.5).length : null;
    const wins = quickWins(pi);
    const allWins = [...wins.striking.slice(0, 5), ...wins.ctr.slice(0, 3), ...wins.cannibal.slice(0, 2), ...wins.decay.slice(0, 3)].sort((a, b) => b.gain - a.gain).slice(0, 8);
    const idx = keywordIndex(list);
    const clusters = clustersOf(S.map).map((c: any) => {
      const members = list.filter(e => e.cluster === c);
      return { c, pipe: pipeline(members), authority: topicAuthority(c, idx) };
    });
    const issues = issuesFor(list, idx) as { level: string; text: string; page: any }[];
    const due = list
      .filter(e => e.page.meta?.due && e.page.meta.status !== 'Published')
      .map(e => ({ e, days: daysBetween(today(), e.page.meta.due) - 1 }))
      .filter(x => x.days <= 14)
      .sort((a, b) => a.days - b.days)
      .slice(0, 6);
    const avg = audits.length ? Math.round(audits.reduce((n, a) => n + a.score, 0) / audits.length) : 0;
    const weakest = [...audits].filter(a => a.entry.page.meta?.status !== 'Published').sort((a, b) => a.score - b.score)[0];
    const noKw = list.filter(e => !(e.page.brief?.['Primary keyword'] || '').trim());
    return { list, pipe, pi, qs, buckets, prevTop10, wins, allWins, clusters, issues, due, avg, weakest, noKw, authority: siteAuthority() };
  });

  const published = d.pipe.groups[0].value;
  const hasPerf = !!d.pi.a;
  const totals = d.pi.a?.totals;
  const prev = d.pi.b?.totals;
  const top10 = d.buckets[0] + d.buckets[1];

  // the one next step, picked from what the project is missing most
  const next = (() => {
    const w = d.allWins[0];
    if (d.noKw.length > d.list.length / 2)
      return { head: `${d.noKw.length} pages have no main keyword.`, sub: 'A page without a keyword cannot be scored, tracked or linked properly. Start here.', label: 'Open the map', to: '/map' };
    if (w)
      return {
        head: w.kind === 'striking' ? `“${w.title}” is close to the top.` : w.kind === 'decay' ? `“${w.title}” is losing clicks.` : w.kind === 'ctr' ? `“${w.title}” gets seen, not clicked.` : `Two pages fight for “${w.title}”.`,
        sub: `${w.detail}. Fixing it is worth about ${fmt(w.gain)} more clicks in a period like this one.`,
        label: w.pageId ? 'Open the page' : 'See all quick wins',
        to: w.pageId ? '/page/' + encodeURIComponent(w.pageId) : '/performance'
      };
    if (d.weakest && d.weakest.score < 70)
      return { head: `“${nameOf(d.weakest.entry.page)}” has the weakest brief.`, sub: `It passes ${d.weakest.score}% of the on-page checklist, with ${d.weakest.fails} items still missing.`, label: 'Finish the brief', to: '/page/' + encodeURIComponent(d.weakest.entry.page.id) };
    if (!hasPerf) return { head: 'No search data yet.', sub: 'Import a Google Search Console export and this page starts pointing at real opportunities.', label: 'Import data', to: '/keywords' };
    return { head: 'Nothing is on fire.', sub: 'Every page has a keyword and a solid brief. The next gain is new topics.', label: 'Open the map', to: '/map' };
  })();

  const gap = [...d.clusters].filter(x => x.pipe.total > 0).sort((a, b) => a.pipe.groups[0].value / a.pipe.total - b.pipe.groups[0].value / b.pipe.total)[0];

  return (
    <div>
      <PageHead
        eyebrow={client.name}
        title={project.name}
        lead={
          <>
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}. <b className="font-semibold text-ink">{published} of {d.pipe.total} planned pages are live</b>
            {hasPerf ? `, and search data runs to ${d.pi.A?.end ? niceDate(d.pi.A.end) : 'the last import'}.` : '; no search data imported yet.'}
          </>
        }
        actions={
          <>
            <button className="btn btn-outline" onClick={() => nav('/keywords')}>
              <Database size={16} /> Import data
            </button>
            <button className="btn" onClick={() => nav('/map')}>
              <TreeStructure size={16} /> Open the map
            </button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          accent
          label="Pages published"
          value={published}
          unit={`of ${d.pipe.total} planned`}
          info="Pages whose status is Published, out of every page planned in this project's map and site structure."
          chip={<span className="chip chip-glass">{d.pipe.total - published - d.pipe.notStarted} in work</span>}
          note={`${d.pipe.notStarted} not started`}
          onOpen={() => nav('/map')}
        />
        <StatTile
          label="Clicks from search"
          value={hasPerf ? fmt(totals.clicks) : '–'}
          info="Clicks from Google search in the latest imported period, against the period before it. Comes from your Search Console export."
          chip={hasPerf && prev ? <Delta value={delta(totals.clicks, prev.clicks)} /> : undefined}
          note={hasPerf ? (prev ? 'vs the period before' : 'one period imported so far') : 'Import Search Console data to fill this'}
          onOpen={() => nav(hasPerf ? '/performance' : '/keywords')}
        />
        <StatTile
          label="Terms on page one"
          value={hasPerf ? top10 : '–'}
          unit={hasPerf ? `of ${fmt(d.qs.length)} seen` : undefined}
          info="How many search terms this site shows for on page one of Google, out of all terms it appeared for in the period."
          chip={hasPerf && d.prevTop10 != null ? <Delta value={top10 - d.prevTop10} suffix="" /> : undefined}
          note={hasPerf ? (d.prevTop10 != null ? 'vs the period before' : undefined) : 'Needs search data'}
          onOpen={() => nav('/performance')}
        />
        <Tile title="Brief quality" info="The average share of the on-page checklist each page passes: keyword, title, meta, outline, links, length and schema. 80 or more is ready to write.">
          <HalfGauge value={d.avg} size={168} sub={`average of ${d.list.length} pages`} />
        </Tile>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
        <Tile title="Pipeline by cluster" sub="From idea to published" info="Each bar is one topic cluster. Solid is live, lighter is being worked on, hatched has not started.">
          {d.clusters.length ? (
            <div className="flex flex-col gap-3">
              {d.clusters.slice(0, 8).map(({ c, pipe }: any) => (
                <button key={c.id} className="grid grid-cols-[minmax(0,150px)_1fr_auto] items-center gap-3 text-left sm:grid-cols-[minmax(0,200px)_1fr_auto]" onClick={() => nav('/page/' + encodeURIComponent(c.id))}>
                  <span className={`truncate text-[14px] ${gap?.c === c ? 'font-semibold text-magenta' : 'text-ink-2'}`}>{nameOf(c)}</span>
                  <PillBar segments={pipe.groups.map((g: any) => ({ value: g.value, color: g.color, label: g.label }))} rest={{ value: pipe.notStarted, label: 'Not started' }} />
                  <span className="w-[64px] text-right text-[14px] tabular-nums">
                    <b className="font-semibold">{pipe.groups[0].value}</b> <span className="text-ink-3">of {pipe.total}</span>
                  </span>
                </button>
              ))}
              <div className="mt-1">
                <Legend items={[{ color: 'var(--viz-solid)', label: 'Published' }, { color: 'var(--viz-mid)', label: 'In review' }, { color: 'var(--viz-soft)', label: 'Being written' }, { color: 'var(--rag-amber)', label: 'Needs update' }, { hatch: true, label: 'Not started' }]} />
              </div>
              {gap && gap.pipe.total - gap.pipe.groups[0].value > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[14px]">
                  <span className="chip chip-magenta">Biggest gap</span>
                  <span>
                    <b className="font-semibold">{gap.pipe.total - gap.pipe.groups[0].value} pages</b> of “{nameOf(gap.c)}” are not live yet
                  </span>
                </div>
              )}
            </div>
          ) : (
            <Empty title="No clusters yet" text="A topical map starts with one pillar page and the clusters under it." action={<button className="btn" onClick={() => nav('/map')}>Build the map</button>} />
          )}
        </Tile>

        <section className="tile tile-dark flex flex-col">
          <h2 className="text-[15px] font-semibold">Do this next</h2>
          <div className="mt-4 text-[26px] font-normal leading-[1.15] tracking-[-0.02em]">{next.head}</div>
          <p className="mt-3 text-[14px] leading-[1.5] text-white/75">{next.sub}</p>
          <button className="btn btn-white mt-auto w-full" style={{ marginTop: 'auto' }} onClick={() => nav(next.to)}>
            {next.label} <ArrowRight size={15} />
          </button>
        </section>

        <Tile title="Topical authority" info="A 0 to 100 estimate per cluster from three things: how much of it is published, how complete the briefs are, and where its pages rank. It is this tool's own score, not a Google metric." action={<button className="corner-arrow" aria-label="Open clustering" onClick={() => nav('/clustering')}><ArrowUpRight size={15} /></button>}>
          <div className="flex items-baseline gap-2">
            <span className="t-stat">{d.authority}</span>
            <span className="text-[14px] text-ink-3">of 100, all clusters</span>
          </div>
          <div className="mt-4 flex flex-col gap-2.5">
            {[...d.clusters].sort((a, b) => a.authority - b.authority).slice(0, 5).map(({ c, authority }: any) => (
              <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_84px_26px] items-center gap-2.5 text-[13px]">
                <span className="truncate text-ink-2">{nameOf(c)}</span>
                <Meter value={authority} max={100} label={`${nameOf(c)}: ${authority} of 100`} />
                <span className="text-right font-semibold tabular-nums">{authority}</span>
              </div>
            ))}
          </div>
          {d.clusters.length > 5 && <div className="t-meta mt-3">The five weakest clusters are shown.</div>}
        </Tile>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Tile title="Quick wins from search data" sub="Ranked by the clicks each one could add" info="Found in your imported search data: terms just off page one, results people see but skip, two pages competing for one term, and pages that lost clicks. The click figure is an estimate from typical click rates by position." action={<button className="corner-arrow" aria-label="Open performance" onClick={() => nav('/performance')}><ArrowUpRight size={15} /></button>}>
          {d.allWins.length ? (
            <div className="flex flex-col">
              {d.allWins.map((w, i) => (
                <button key={i} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-line py-3 text-left last:border-0 hover:bg-well sm:grid-cols-[150px_1fr_auto]" onClick={() => nav(w.pageId ? '/page/' + encodeURIComponent(w.pageId) : '/performance')}>
                  <span className={`chip hidden sm:inline-flex ${WIN_LABEL[w.kind].cls}`}>{WIN_LABEL[w.kind].label}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium">{w.title}</span>
                    <span className="block truncate text-[12.5px] text-ink-3">{w.detail}</span>
                  </span>
                  <Tip content="Estimated extra clicks per period if this is fixed">
                    <span className="text-right text-[14px] font-semibold tabular-nums">+{fmt(w.gain)}</span>
                  </Tip>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              icon={<Database size={22} />}
              title={hasPerf ? 'No quick wins in this period' : 'Search data turns this on'}
              text={hasPerf ? 'Nothing is sitting just off page one and nothing lost clicks.' : 'Export Queries and Pages from Google Search Console and import the files. The tool then finds terms close to page one, weak click rates and pages losing traffic.'}
              action={!hasPerf && <button className="btn" onClick={() => nav('/keywords')}>Import search data</button>}
            />
          )}
        </Tile>

        <div className="flex flex-col gap-4">
          <Tile title="Map problems" info="Structural problems in the plan itself: two pages aiming at one keyword, clusters with too few pages, pages with no name or keyword.">
            {d.issues.length ? (
              <div className="flex flex-col gap-2.5">
                {d.issues.slice(0, 5).map((it, i) => (
                  <button key={i} className="flex items-start gap-2.5 text-left text-[13.5px] leading-[1.45] hover:text-magenta" onClick={() => nav('/page/' + encodeURIComponent(it.page.id))}>
                    <span className="dot mt-[7px] flex-none" style={{ background: it.level === 'error' ? 'var(--rag-red)' : it.level === 'warn' ? 'var(--rag-amber)' : 'var(--ink-3)' }} />
                    <span>{it.text}</span>
                  </button>
                ))}
                {d.issues.length > 5 && <div className="t-meta">and {d.issues.length - 5} more on the map screen</div>}
              </div>
            ) : (
              <div className="text-[14px] text-ink-2">No structural problems found in the map.</div>
            )}
          </Tile>
          <Tile title="Due in the next two weeks" info="Pages with a due date inside 14 days that are not published yet. Set due dates on a page's brief.">
            {d.due.length ? (
              <div className="flex flex-col">
                {d.due.map(({ e, days }) => (
                  <button key={e.page.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-line py-2.5 text-left last:border-0" onClick={() => nav('/page/' + encodeURIComponent(e.page.id))}>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">{nameOf(e.page)}</span>
                      <span className="block truncate text-[12.5px] text-ink-3">{e.page.meta.owner || 'No writer set'}</span>
                    </span>
                    <StatusChip status={e.page.meta.status} />
                    <span className={`w-[76px] text-right text-[13px] tabular-nums ${days < 0 ? 'font-semibold text-bad' : 'text-ink-2'}`}>{days < 0 ? `${-days}d late` : days === 0 ? 'today' : `in ${days}d`}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-[14px] text-ink-2">Nothing is due. Pages get a due date in their brief.</div>
            )}
          </Tile>
        </div>
      </div>

      {hasPerf && (
        <div className="mt-4">
          <Tile title="Where the search terms rank" sub={`${fmt(d.qs.filter(q => q.position != null).length)} terms with a known position`} info="Every search term from the latest period, grouped by its average position in Google.">
            <PillBar height={18} segments={BUCKETS.map((b, i) => ({ value: d.buckets[i], color: b.color, label: b.label }))} />
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {BUCKETS.map((b, i) => (
                <div key={b.label} className="flex items-center gap-2 text-[13.5px]">
                  <span className="dot" style={{ background: b.color }} />
                  <span className="text-ink-2">{b.label}</span>
                  <b className="ml-auto font-semibold tabular-nums">{fmt(d.buckets[i])}</b>
                </div>
              ))}
            </div>
          </Tile>
        </div>
      )}
    </div>
  );
}
