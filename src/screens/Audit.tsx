// The live site, page by page: what to fix, merge, refresh or leave alone, ranked by how much it matters.
// Built from a crawl or sitemap plus the Search Console data, never from a guess.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Bug, ListPlus, Plus, TreeStructure, UploadSimple } from '@phosphor-icons/react';
import { toast } from '@/engine/host.js';
import { hubSpokeCheck, linkGraph, linkOpportunities } from '@/engine/links.js';
import { issuesFor, keywordIndex } from '@/engine/seo.js';
import { ACTION_LABELS, classifyUrl, liveToPage, newSitePage, pageNameFromRow, parseSitemap, readSitemapFiles, siteRows, websiteIssues } from '@/engine/site.js';
import { nameOf, uid } from '@/engine/utils.js';
import { addTask } from '@/lib/tasks';
import { S, allPages, commit, current, useDerived, useEngine } from '@/store';
import { DataTable, Empty, FileButton, PageHead, Select, StatTile, TabBar, Tile, Tip, cn, type Col } from '@/ui/kit';
import { Legend, PillBar, fmt } from '@/ui/viz';

type Tab = 'pages' | 'issues' | 'links' | 'plan';
const TONE: Record<string, string> = { error: 'chip-bad', warn: 'chip-warn', ok: 'chip-good', info: '' };
const GROUPS = [
  { label: 'Fix now', keys: ['fix', 'merge', 'prune'], color: 'var(--rag-red)' },
  { label: 'Improve', keys: ['refresh', 'update', 'index', 'thin'], color: 'var(--rag-amber)' },
  { label: 'Fine as it is', keys: ['keep', 'monitor'], color: 'var(--rag-green)' }
];

export default function Audit() {
  useEngine();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (['pages', 'issues', 'links', 'plan'].includes(params.get('tab') || '') ? params.get('tab') : 'pages') as Tab;
  const [action, setAction] = useState('');
  const [issue, setIssue] = useState('');
  const project = current().project;

  const rows = useDerived<any[]>(() => siteRows() as any[]);
  const graph = useDerived(() => linkGraph() as any);
  const planIssues = useDerived(() => {
    const list = allPages();
    const idx = keywordIndex(list);
    return [...(issuesFor(list, idx) as any[]), ...(websiteIssues(idx) as any[])];
  });

  const addSitemap = async (files: File[]) => {
    try {
      const urls: { page: string; lastmod: string }[] = [];
      let index = 0;
      for (const f of (await readSitemapFiles(files)) as { name: string; text: string }[]) {
        const p = parseSitemap(f.text) as any;
        urls.push(...p.urls);
        index += p.index.length;
      }
      const seen = new Set<string>();
      const uniq = urls.filter(u => !seen.has(u.page) && seen.add(u.page));
      if (!uniq.length) return toast(index ? 'This is a sitemap index: it only lists other sitemaps. Open those files and add them instead.' : 'No page addresses found in that file.');
      project.datasets.push({ id: uid(), name: files[0].name.replace(/\.[^.]+$/, ''), source: 'Sitemap', kind: 'inventory', fileName: files.map(f => f.name).join(', '), importedAt: new Date().toISOString(), start: '', end: '', role: '', cols: ['page', 'lastmod'], rows: uniq.map(u => [u.page, u.lastmod]) });
      S.perfMemo = null;
      commit();
      toast(`${fmt(uniq.length)} pages added from the sitemap.`);
    } catch (e: any) {
      toast(e.message || 'That sitemap could not be read.');
    }
  };

  const byAction = (keys: string[]) => rows.filter(r => keys.includes(r.action[0])).length;
  const unplanned = rows.filter(r => !r.e && !(Number(r.status) >= 300));
  const orphans = rows.filter(r => r.tech.includes('orphan (no internal links)'));
  const issueCounts = new Map<string, any[]>();
  for (const r of rows)
    for (const t of r.tech as string[]) {
      const k = t.replace(/^(\d{3}) (error|redirect)$/, (_, c, w) => (w === 'error' ? 'Broken page (4xx or 5xx)' : 'Redirect')).replace(/^not indexed: .*/, 'not indexed by Google');
      if (!issueCounts.has(k)) issueCounts.set(k, []);
      issueCounts.get(k)!.push(r);
    }
  const SEVERE = /broken|noindex|not indexed|orphan|canonical/i;
  const issueList = [...issueCounts.entries()].sort((a, b) => Number(SEVERE.test(b[0])) - Number(SEVERE.test(a[0])) || b[1].length - a[1].length);

  const shown = rows.filter(r => (!action || r.action[0] === action) && (!issue || (r.tech as string[]).some(t => t.includes(issue))));

  const toPlan = (r: any) => {
    const p: any = newSitePage(pageNameFromRow(r), classifyUrl(r.key, r.title || ''));
    liveToPage(p, r, { useGsc: true, addQueries: true, origin: (S.map.brief?.['Site origin'] || '').replace(/\/+$/, '') });
    (S.map.sitePages ||= []).push(p);
    commit();
    toast(`“${nameOf(p)}” added to the plan with its live title and top queries.`, 'Open', () => nav('/page/' + encodeURIComponent(p.id)));
  };
  const planAll = () => {
    let n = 0;
    for (const r of unplanned.slice(0, 500)) {
      const p: any = newSitePage(pageNameFromRow(r), classifyUrl(r.key, r.title || ''));
      liveToPage(p, r, { useGsc: true, addQueries: true, origin: (S.map.brief?.['Site origin'] || '').replace(/\/+$/, '') });
      (S.map.sitePages ||= []).push(p);
      n++;
    }
    commit();
    toast(`${n} live page${n === 1 ? '' : 's'} added to the plan under Site structure.`);
  };

  const cols: Col<any>[] = [
    {
      key: 'url',
      label: 'Page',
      value: r => r.key,
      render: r => (
        <div className="min-w-0">
          <div className="max-w-[250px] truncate font-medium" title={r.title || r.key}>{r.title || r.key}</div>
          <div className="t-meta max-w-[250px] truncate">{r.key}</div>
        </div>
      )
    },
    {
      key: 'action',
      label: 'What to do, and why',
      width: '34%',
      value: r => (ACTION_LABELS as any)[r.action[0]][0] + ' ' + r.action[1],
      render: r => (
        <div className="flex min-w-[250px] items-start gap-2.5">
          <span className={cn('chip flex-none', TONE[(ACTION_LABELS as any)[r.action[0]][1]])}>{(ACTION_LABELS as any)[r.action[0]][0]}</span>
          <span className="pt-[3px] text-[13px] leading-snug text-ink-2">{r.action[1]}</span>
        </div>
      )
    },
    { key: 'clicks', label: 'Clicks', num: true, value: r => (r.clicks === '' ? null : r.clicks), render: r => (r.clicks === '' ? '–' : fmt(r.clicks)) },
    { key: 'position', label: 'Position', num: true, value: r => (r.position === '' ? null : Number(r.position)), render: r => (r.position === '' ? '–' : Number(r.position).toFixed(1)) },
    { key: 'words', label: 'Words', num: true, value: r => (r.words === '' ? null : Number(r.words)), render: r => (r.words === '' ? '–' : fmt(Number(r.words))) },
    ...(graph
      ? [
          { key: 'in', label: 'Links in', num: true, info: 'How many other pages of the site link to this one.', value: (r: any) => graph.nodes.get(r.key)?.inPages.size ?? null, render: (r: any) => graph.nodes.get(r.key)?.inPages.size ?? '–' } as Col<any>
        ]
      : []),
    {
      key: 'plan',
      label: 'In the plan',
      value: r => (r.e ? nameOf(r.e.page) : ''),
      render: r => (
        <div className="flex items-center justify-between gap-1">
          {r.e ? (
            <button
              className="max-w-[118px] truncate text-left text-link hover:underline"
              title={nameOf(r.e.page)}
              onClick={ev => {
                ev.stopPropagation();
                nav('/page/' + encodeURIComponent(r.e.page.id));
              }}
            >
              {nameOf(r.e.page)}
            </button>
          ) : (
            <button className="btn btn-outline btn-sm" onClick={() => toPlan(r)}>
              <Plus size={12} /> Add
            </button>
          )}
          {!['keep', 'monitor'].includes(r.action[0]) && (
            <Tip content="Put this on the task list">
              <button className="btn btn-ghost btn-sm btn-icon flex-none" aria-label="Put this on the task list" onClick={() => addTask({ title: `${(ACTION_LABELS as any)[r.action[0]][0]}: ${r.key}`, note: r.action[1], pageId: r.e?.page.id || '', priority: ['fix', 'merge', 'prune'].includes(r.action[0]) ? 'High' : 'Medium', source: 'Site audit' })}>
                <ListPlus size={15} />
              </button>
            </Tip>
          )}
        </div>
      )
    }
  ];

  const head = (
    <PageHead
      title="Site audit"
      lead="Every live page with one clear call: fix, merge, refresh, improve or leave alone. It reads your crawl, your sitemap and your Search Console data."
      actions={
        <>
          <FileButton accept=".xml,.txt,.gz,.zip" multiple onFiles={addSitemap}>
            <TreeStructure size={16} /> Add a sitemap file
          </FileButton>
          <button className="btn btn-outline" onClick={() => nav('/keywords')}>
            <UploadSimple size={16} /> Bring in a crawl
          </button>
        </>
      }
    />
  );

  if (!rows.length)
    return (
      <div>
        {head}
        <section className="tile mb-4">
          <Empty
            icon={<Bug size={22} />}
            title="No live pages to audit yet"
            text="Add the site's sitemap.xml (open it in the browser, save it, add the file), or bring in a crawl export such as Screaming Frog's “Internal: HTML”. With Search Console data on top, every page gets a recommendation."
          />
        </section>
        {planIssues.length > 0 && <PlanIssues list={planIssues} onOpen={id => nav('/page/' + encodeURIComponent(id))} />}
      </div>
    );

  return (
    <div>
      {head}
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Live pages" value={fmt(rows.length)} note={`${fmt(rows.filter(r => r.crawled).length)} crawled`} info="Pages found in the crawl, the sitemap and Search Console, counted once each." />
        <StatTile label="To fix now" value={fmt(byAction(GROUPS[0].keys))} note="broken, competing or dead weight" info="Pages that are broken, redirect, are blocked from Google, compete with another page for the same query, or are thin with no search visibility." onOpen={() => setAction('fix')} />
        <StatTile label="Not in the plan" value={fmt(unplanned.length)} note="live but untracked" info="Live pages that have no page in this project's plan. Add them to manage their brief, keywords and status here." />
        <StatTile label="Orphan pages" value={graph ? fmt(orphans.length) : '–'} note={graph ? 'no internal link points to them' : 'needs a links export'} info="Pages no other page links to. Google finds them late and gives them little weight. Needs an internal links export from a crawler." />
      </div>

      <Tile title="Where the site stands" info="Share of live pages by what they need." className="mb-4">
        <PillBar segments={GROUPS.map(g => ({ value: byAction(g.keys), color: g.color, label: g.label }))} height={16} />
        <div className="mt-3">
          <Legend items={GROUPS.map(g => ({ color: g.color, label: `${g.label}: ${fmt(byAction(g.keys))}` }))} />
        </div>
      </Tile>

      <div className="mb-4 overflow-x-auto">
        <TabBar
          value={tab}
          onChange={v => setParams(v === 'pages' ? {} : { tab: v }, { replace: true })}
          tabs={[
            { id: 'pages', label: 'Pages', count: rows.length },
            { id: 'issues', label: 'Technical issues', count: issueList.length },
            { id: 'links', label: 'Internal links' },
            { id: 'plan', label: 'Plan issues', count: planIssues.length }
          ]}
        />
      </div>

      {tab === 'pages' && (
        <section className="tile">
          <DataTable
            columns={cols}
            rows={shown}
            rowKey={r => r.key}
            initialSort={{ key: 'clicks', dir: -1 }}
            searchPlaceholder="Find a page"
            exportName="site-audit"
            pageSize={25}
            toolbar={
              <>
                <Select pill size="sm" className="!w-[190px]" ariaLabel="Filter by what to do" value={action} onChange={setAction} options={[{ value: '', label: 'Every recommendation' }, ...Object.entries(ACTION_LABELS as Record<string, string[]>).map(([k, v]) => ({ value: k, label: `${v[0]} (${rows.filter(r => r.action[0] === k).length})` }))]} />
                {issue && (
                  <button className="chip chip-magenta cursor-pointer" onClick={() => setIssue('')}>
                    {issue} ✕
                  </button>
                )}
                {unplanned.length > 0 && (
                  <button className="btn btn-outline btn-sm" onClick={planAll}>
                    <Plus size={13} /> Add all {fmt(Math.min(500, unplanned.length))} untracked pages to the plan
                  </button>
                )}
              </>
            }
          />
        </section>
      )}

      {tab === 'issues' && (
        <Tile title="Technical issues" info="Problems found in the crawl data, most serious first. Click one to see its pages.">
          {issueList.length ? (
            <div className="flex flex-col">
              {issueList.map(([k, list]) => (
                <div key={k} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                  <span className={cn('chip', SEVERE.test(k) ? 'chip-bad' : 'chip-warn')}>{SEVERE.test(k) ? 'Serious' : 'Worth fixing'}</span>
                  <span className="min-w-0 flex-1 text-[14px] font-medium first-letter:uppercase">{k}</span>
                  <span className="t-meta">
                    {fmt(list.length)} page{list.length === 1 ? '' : 's'}
                  </span>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setIssue(k.replace(/^Broken page.*/, 'error').replace(/^Redirect$/, 'redirect').replace(/ by Google$/, ''));
                      setAction('');
                      setParams({}, { replace: true });
                    }}
                  >
                    See the pages
                  </button>
                  <button className="btn btn-outline btn-sm" onClick={() => addTask({ title: `Fix: ${k} on ${list.length} page${list.length === 1 ? '' : 's'}`, note: list.slice(0, 5).map(r => r.key).join(', ') + (list.length > 5 ? '…' : ''), priority: SEVERE.test(k) ? 'High' : 'Medium', source: 'Site audit' })}>
                    <Plus size={12} /> Task
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">{rows.some(r => r.crawled) ? 'No technical issues found in the crawl.' : 'Technical checks need a crawl export with titles, status codes and word counts. A sitemap alone only lists the addresses.'}</div>
          )}
        </Tile>
      )}

      {tab === 'links' && <LinksPanel graph={graph} rows={rows} onOpen={id => nav('/page/' + encodeURIComponent(id))} />}
      {tab === 'plan' && <PlanIssues list={planIssues} onOpen={id => nav('/page/' + encodeURIComponent(id))} />}
    </div>
  );
}

function PlanIssues({ list, onOpen }: { list: any[]; onOpen: (id: string) => void }) {
  const TONES: Record<string, [string, string]> = { error: ['chip-bad', 'Serious'], warn: ['chip-warn', 'Worth fixing'], info: ['', 'Note'] };
  return (
    <Tile title="Issues in the plan" info="Problems in the plan itself, before anything is live: two pages chasing one keyword, thin clusters, pages without a keyword, missing core pages.">
      {list.length ? (
        <div className="flex flex-col">
          {list.map((i, n) => (
            <div key={n} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
              <span className={cn('chip', (TONES[i.level] || TONES.info)[0])}>{(TONES[i.level] || TONES.info)[1]}</span>
              <span className="min-w-0 flex-1 basis-[320px] text-[13.5px]">{i.text}</span>
              {i.page?.id && (
                <button className="btn btn-outline btn-sm" onClick={() => onOpen(i.page.id)}>
                  Open the page
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No issues in the plan.</div>
      )}
    </Tile>
  );
}

function LinksPanel({ graph, rows, onOpen }: { graph: any; rows: any[]; onOpen: (id: string) => void }) {
  if (!graph)
    return (
      <section className="tile">
        <Empty icon={<TreeStructure size={22} />} title="No internal link data yet" text="Bring in an internal links export from a crawler (Screaming Frog: Bulk export, Links, All inlinks). It shows orphan pages, how deep each page sits, and where the plan's hub-and-spoke links are missing." />
      </section>
    );
  const hub = (hubSpokeCheck(graph) as any[]).filter(h => h.need.length);
  const ops = linkOpportunities(graph, rows) as any[];
  const orphans = rows.filter(r => r.tech.includes('orphan (no internal links)'));
  const deep = rows.filter(r => (graph.nodes.get(r.key)?.depth ?? 0) > 3);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Internal links" value={fmt(graph.edges.length)} note={`across ${fmt(graph.nodes.size)} pages`} info="Unique page-to-page links inside the site." />
        <StatTile label="Orphan pages" value={fmt(orphans.length)} info="Pages no other page links to." />
        <StatTile label="Deeper than 3 clicks" value={fmt(deep.length)} info="Pages that take more than three clicks to reach from the home page. Important pages should sit closer." />
        <StatTile label="Broken link targets" value={fmt(graph.broken)} note={`${fmt(graph.nofollow)} nofollow`} info="Internal links that point to a page answering with a redirect or an error." />
      </div>
      <Tile title="Missing hub-and-spoke links" info="In a topic cluster every topic links up to its cluster page, the cluster page links down to each topic and up to the pillar. These are the links the crawl did not find.">
        {hub.length ? (
          <div className="flex flex-col">
            {hub.slice(0, 12).map((h, i) => (
              <div key={i} className="border-t border-line py-2.5 first:border-t-0">
                <div className="mb-1 text-[13.5px] font-semibold">
                  {nameOf(h.c)} <span className="t-meta font-normal">{h.need.length} missing</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {h.need.slice(0, 8).map((n: any, j: number) => (
                    <button key={j} className="chip cursor-pointer hover:!bg-magenta-wash" onClick={() => onOpen(n.from.id)}>
                      {nameOf(n.from)} → {nameOf(n.to)}
                    </button>
                  ))}
                  {h.need.length > 8 && <span className="t-meta self-center">and {h.need.length - 8} more</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">Every cluster with live pages has its hub-and-spoke links, or the planned pages have no address yet.</div>
        )}
      </Tile>
      <Tile title="Pages that could link to a planned page" info="A live page whose title or top queries match the main keyword of a planned page, and that does not link to it yet.">
        {ops.length ? (
          <div className="flex flex-col">
            {ops.slice(0, 25).map((o, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                <div className="min-w-0 flex-1 basis-[320px]">
                  <div className="truncate text-[13.5px]">
                    <span className="font-medium">{o.fromTitle}</span> <span className="text-ink-3">should link to</span>{' '}
                    <button className="font-medium text-link hover:underline" onClick={() => onOpen(o.to.id)}>
                      {nameOf(o.to)}
                    </button>
                  </div>
                  <div className="t-meta truncate">
                    {o.fromKey} · anchor “{o.anchor}”
                  </div>
                </div>
                <button className="btn btn-outline btn-sm" onClick={() => addTask({ title: `Link ${o.fromKey} to “${nameOf(o.to)}”`, note: `Anchor: ${o.anchor}`, pageId: o.to.id, source: 'Site audit' })}>
                  <Plus size={12} /> Task
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No link opportunities found between the live pages and the plan.</div>
        )}
      </Tile>
    </div>
  );
}
