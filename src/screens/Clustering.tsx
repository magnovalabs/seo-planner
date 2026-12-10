// Keyword clustering by what Google already ranks together: terms whose top results overlap belong on one page.
// Results come from an imported SERP file, or from the user's own Serper / DataForSEO account.
import { Fragment, useState } from 'react';
import { Link } from 'react-router';
import { CaretDown, CaretRight, CheckCircle, CloudArrowDown, Plus, TreeStructure, Warning } from '@phosphor-icons/react';
import { clusterBySerp, describeCluster, groupClusters, keywordPool, priorityScore, serpIndex } from '@/engine/clustering.js';
import { mapTermIndex } from '@/engine/datasets.js';
import { destructive, save, toast } from '@/engine/host.js';
import { fetchSerp } from '@/engine/integrations.js';
import { clustersOf, newCluster, newTopic } from '@/engine/model.js';
import { nameOf, normalize } from '@/engine/utils.js';
import { S, current, useDerived } from '@/store';
import { Check2, Empty, Field, InfoTip, Menu, PageHead, Select, StatTile, Tip, cn, confirmDialog } from '@/ui/kit';
import { fmt } from '@/ui/viz';

interface Member {
  keyword: string;
  volume: number;
  kd: number | '';
}
interface PageIdea {
  head: Member;
  members: Member[];
  intent: string;
  mixed: boolean;
  vol: number;
  kd: number | '';
  ranking: { keyword: string; position: number; url: string } | null;
  cannibal: string[] | null;
  competitors: [string, number][];
  features: string[];
  score: number;
  group: string;
  inPlan: { id: string; name: string } | null;
}

const INTENT_CHIP: Record<string, string> = { Transactional: 'chip-good', Commercial: 'chip-info', Informational: '', Navigational: 'chip-warn' };
const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export default function Clustering() {
  const project = current().project;
  const [src, setSrc] = useState('map');
  const [text, setText] = useState('');
  const [n, setN] = useState('3');
  const [mode, setMode] = useState<'soft' | 'hard'>('soft');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [newOnly, setNewOnly] = useState(false);
  const [busy, setBusy] = useState('');

  const keywordFiles = (project.datasets as any[]).filter(d => ['keywords', 'questions', 'queries', 'serp'].includes(d.kind));

  const R = useDerived(() => {
    const serps = serpIndex() as Map<string, any>;
    const pool = keywordPool(src === 'map' ? { type: 'map' } : src === 'paste' ? { type: 'paste', text } : { type: 'dataset', id: src }) as Member[];
    const { clusters, noSerp } = clusterBySerp(pool, serps, { n: Number(n), mode, depth: 10 }) as { clusters: Member[][]; noSerp: Member[] };
    const idx = mapTermIndex() as Map<string, { e: any; how: string }[]>;
    const ideas: PageIdea[] = clusters.map(m => {
      const d = describeCluster(m, serps) as any;
      const hit = m.map(k => idx.get(normalize(k.keyword))?.find(x => x.how === 'primary')).find(Boolean) || idx.get(normalize(m[0].keyword))?.[0];
      return { ...d, score: priorityScore(d), group: '', inPlan: hit ? { id: hit.e.page.id, name: nameOf(hit.e.page) } : null };
    });
    const groups = groupClusters(ideas) as { name: string; items: PageIdea[] }[];
    for (const g of groups) for (const i of g.items) i.group = g.name;
    ideas.sort((a, b) => b.score - a.score);
    const top = Math.max(1, ...ideas.map(i => i.score));
    return { pool, ideas, groups, noSerp, top };
  }, [src, text, n, mode]);

  const toggle = (k: string) =>
    setOpen(s => {
      const x = new Set(s);
      x.has(k) ? x.delete(k) : x.add(k);
      return x;
    });

  const fillTopic = (t: any, idea: PageIdea) => {
    t.brief['Primary keyword'] = idea.head.keyword;
    t.brief['Page intent'] = idea.mixed ? 'Mixed' : idea.intent;
    t.plan.keywords = idea.members.map(m => [m.keyword, m.volume ? String(m.volume) : '', '', 'Clustering']);
    t.meta.priority = idea.score >= R.top * 0.5 ? 'High' : idea.score >= R.top * 0.15 ? 'Medium' : 'Low';
    return t;
  };
  // new clusters go under the first pillar; an existing cluster of the same name, under any pillar, is reused
  const clusterNamed = (name: string) => clustersOf(S.map).find((x: any) => normalize(nameOf(x)) === normalize(name));
  const addIdea = (idea: PageIdea, clusterId: string) => {
    destructive(`“${sentence(idea.head.keyword)}” added to the map`, () => {
      let c = clustersOf(S.map).find((x: any) => x.id === clusterId);
      if (!c) {
        c = newCluster(idea.group);
        S.map.clusters.push(c);
      }
      c.topics.push(fillTopic(newTopic(sentence(idea.head.keyword)), idea));
    });
  };
  const addAll = async () => {
    const fresh = R.ideas.filter(i => !i.inPlan);
    if (!fresh.length) return toast('Every page idea here is already in the map.');
    if (!(await confirmDialog({ title: `Add ${fresh.length} page idea${fresh.length === 1 ? '' : 's'} to the map?`, text: 'Each topic group becomes a cluster (or joins the cluster of the same name) and each page idea becomes a topic with its search terms. You can undo this.', okLabel: 'Add them' }))) return;
    destructive(`${fresh.length} page idea${fresh.length === 1 ? '' : 's'} added to the map`, () => {
      for (const i of fresh) {
        let c = clusterNamed(i.group);
        if (!c) {
          c = newCluster(i.group);
          S.map.clusters.push(c);
        }
        c.topics.push(fillTopic(newTopic(sentence(i.head.keyword)), i));
      }
    });
  };

  const settings = S.ws.settings || {};
  const hasSerpKey = !!(settings.serperKey || settings.dfsLogin);
  const BATCH = 20;
  const fetchMissing = async () => {
    const list = R.noSerp
      .slice()
      .sort((a, b) => b.volume - a.volume)
      .slice(0, BATCH);
    if (!(await confirmDialog({ title: `Read Google's results for ${list.length} term${list.length === 1 ? '' : 's'}?`, text: `Each term uses one search from your own ${settings.serpProvider === 'dataforseo' || (!settings.serperKey && settings.dfsLogin) ? 'DataForSEO' : 'Serper'} account. The terms with the most searches go first.`, okLabel: 'Read the results' }))) return;
    let ok = 0;
    try {
      for (const [i, k] of list.entries()) {
        setBusy(`Reading ${i + 1} of ${list.length}…`);
        const sp = await fetchSerp(k.keyword);
        (project.serps ||= {})[normalize(k.keyword)] = sp;
        ok++;
      }
    } catch (e: any) {
      toast(e.message || 'The results could not be read.');
    } finally {
      setBusy('');
      if (ok) {
        save();
        toast(`Results stored for ${ok} term${ok === 1 ? '' : 's'}.`);
      }
    }
  };

  const grouped = R.ideas.reduce((s, i) => s + i.members.length, 0);
  const fresh = R.ideas.filter(i => !i.inPlan).length;
  const view = newOnly ? R.ideas.filter(i => !i.inPlan) : R.ideas;
  const sources = [
    { value: 'map', label: 'Search terms already in the plan' },
    ...keywordFiles.map(d => ({ value: d.id, label: `${d.name}`, hint: `${d.rows.length} rows` })),
    { value: 'paste', label: 'A list I paste in' }
  ];

  return (
    <div>
      <PageHead
        title="Keyword clustering"
        lead="Search terms that share the same Google results are one search in the reader's mind, so they belong on one page. This groups your terms that way and says which pages to write first."
        actions={
          fresh > 0 && (
            <button className="btn" onClick={addAll}>
              <TreeStructure size={16} /> Add the {fresh} new idea{fresh === 1 ? '' : 's'} to the map
            </button>
          )
        }
      />

      <section className="tile mb-4">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Which search terms">
            <Select value={src} onChange={setSrc} options={sources} />
          </Field>
          <Field label="Results two terms must share" info="Out of Google's first ten. Three is the usual setting: fewer makes bigger, looser groups; more makes small, strict groups.">
            <Select value={n} onChange={setN} options={['2', '3', '4', '5', '6'].map(v => ({ value: v, label: `${v} of the top 10` }))} />
          </Field>
          <Field label="How strict" info="“Match the main term” groups everything that overlaps with the biggest term. “Match every term” only groups terms that all overlap with each other, which gives tighter pages.">
            <Select
              value={mode}
              onChange={v => setMode(v as 'soft' | 'hard')}
              options={[
                { value: 'soft', label: 'Match the main term' },
                { value: 'hard', label: 'Match every term in the group' }
              ]}
            />
          </Field>
        </div>
        {src === 'paste' && (
          <Field label="One search term per line" hint="A monthly search count can follow after a tab or a comma." className="mt-4">
            <textarea className="input min-h-[140px] font-mono !text-[13px]" value={text} onChange={e => setText(e.target.value)} placeholder={'dental implant cost\t9900\nhow much do implants cost\t2400'} />
          </Field>
        )}
      </section>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Page ideas" value={R.ideas.length} note={`${fresh} not in the map yet · ${R.groups.length} topic groups`} info="Each group of terms that share results is one page to write. Page ideas on the same subject form a topic group, which becomes a cluster in the map." />
        <StatTile label="Search terms grouped" value={grouped} note={`of ${R.pool.length} in this list`} info="Terms for which Google's results are known, so they could be compared." />
        <StatTile label="Monthly searches" value={fmt(R.ideas.reduce((s, i) => s + i.vol, 0))} note="across the grouped terms" info="Added up from the search counts in your keyword files." />
        <StatTile label="Without results" value={R.noSerp.length} note={R.noSerp.length ? 'cannot be grouped yet' : 'every term has results'} info="Terms with no stored Google results. Bring in a SERP export, or read them with your own search-results account." />
      </div>

      {R.noSerp.length > 0 && (
        <section className="tile mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-[280px]">
              <div className="t-tile">
                {R.noSerp.length} term{R.noSerp.length === 1 ? '' : 's'} with no Google results stored
              </div>
              <div className="t-meta mt-1 truncate">
                {R.noSerp
                  .slice(0, 6)
                  .map(k => k.keyword)
                  .join(' · ')}
                {R.noSerp.length > 6 ? ` · and ${R.noSerp.length - 6} more` : ''}
              </div>
            </div>
            <Link to="/keywords" className="btn btn-outline">
              Bring in a SERP export
            </Link>
            {hasSerpKey ? (
              <button className="btn btn-soft" disabled={!!busy} onClick={fetchMissing}>
                <CloudArrowDown size={16} /> {busy || `Read the top ${Math.min(BATCH, R.noSerp.length)} now`}
              </button>
            ) : (
              <Link to="/settings?tab=search" className="btn btn-soft">
                Connect a results account
              </Link>
            )}
          </div>
        </section>
      )}

      {R.ideas.length ? (
        <section className="tile">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="mr-auto">
              <div className="t-tile">Pages to write, best first</div>
              <div className="t-meta mt-0.5">Open a row to see its search terms and who ranks for them now.</div>
            </div>
            <Check2 checked={newOnly} onChange={setNewOnly} label="Only ideas not in the map" />
          </div>
          {view.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Page idea (its main search term)</th>
                    <th style={{ width: 190 }}>
                      <span className="inline-flex items-center gap-1">
                        Topic group <InfoTip text="Page ideas on the same subject. A topic group becomes a cluster in the map." />
                      </span>
                    </th>
                    <th style={{ width: 76 }} className="num">
                      Terms
                    </th>
                    <th style={{ width: 100 }} className="num">
                      Searches
                    </th>
                    <th style={{ width: 122 }}>Intent</th>
                    <th style={{ width: 106 }}>
                      <span className="inline-flex items-center gap-1">
                        You rank <InfoTip text="Your best position in the stored results for any term of this page idea." />
                      </span>
                    </th>
                    <th style={{ width: 130 }}>
                      <span className="inline-flex items-center gap-1">
                        Priority <InfoTip text="Searches, weighted up for buying intent and for ideas where you already sit at positions 4 to 20, and down for hard terms. 100 is the best idea in this list." />
                      </span>
                    </th>
                    <th style={{ width: 136 }} />
                  </tr>
                </thead>
                <tbody>
                  {view.map(i => {
                    const k = i.head.keyword;
                    const isOpen = open.has(k);
                    const home = clusterNamed(i.group);
                    return (
                      <Fragment key={k}>
                        <tr>
                          <td>
                            <button className="flex w-full items-center gap-2 text-left" onClick={() => toggle(k)} aria-expanded={isOpen}>
                              {isOpen ? <CaretDown size={13} className="flex-none text-ink-3" /> : <CaretRight size={13} className="flex-none text-ink-3" />}
                              <span className="font-medium">{i.head.keyword}</span>
                            </button>
                            {i.cannibal && (
                              <Tip content={`${i.cannibal.length} of your pages show up for this one search. Pick one and point the others at it.`}>
                                <span className="chip chip-warn ml-[21px] mt-1 !h-[22px] gap-1">
                                  <Warning size={12} /> {i.cannibal.length} of your pages compete here
                                </span>
                              </Tip>
                            )}
                          </td>
                          <td className="text-ink-2">
                            <span className="block max-w-[180px] truncate">{i.group}</span>
                          </td>
                          <td className="num">{i.members.length}</td>
                          <td className="num">{i.vol ? fmt(i.vol) : '–'}</td>
                          <td>
                            <span className={cn('chip', i.mixed ? 'chip-warn' : INTENT_CHIP[i.intent])}>{i.mixed ? 'Mixed' : i.intent}</span>
                          </td>
                          <td>{i.ranking ? <span className={cn('chip', i.ranking.position <= 3 ? 'chip-good' : i.ranking.position <= 10 ? 'chip-info' : '')}>Position {i.ranking.position}</span> : <span className="text-ink-3">Not yet</span>}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <div className="h-[8px] flex-1 overflow-hidden rounded-full bg-well">
                                <div className="h-full rounded-full bg-[var(--viz-solid)]" style={{ width: Math.max(4, Math.round((i.score / R.top) * 100)) + '%' }} />
                              </div>
                              <span className="w-[26px] text-right text-[12px] tabular-nums text-ink-2">{Math.round((i.score / R.top) * 100)}</span>
                            </div>
                          </td>
                          <td className="text-right">
                            {i.inPlan ? (
                              <Tip content={`Open “${i.inPlan.name}”`}>
                                <Link to={'/page/' + encodeURIComponent(i.inPlan.id)} className="chip chip-good gap-1 hover:underline">
                                  <CheckCircle size={13} weight="fill" /> In the map
                                </Link>
                              </Tip>
                            ) : (
                              <Menu
                                trigger={
                                  <button className="btn btn-outline btn-sm">
                                    <Plus size={13} /> Add to the map
                                  </button>
                                }
                                items={[
                                  { heading: 'Put this page under' },
                                  ...(home ? [] : [{ label: `A new cluster “${i.group}”`, icon: <Plus size={15} />, onSelect: () => addIdea(i, '') }]),
                                  ...clustersOf(S.map).map((c: any) => ({ label: nameOf(c), hint: home === c ? 'same topic' : undefined, onSelect: () => addIdea(i, c.id) }))
                                ]}
                              />
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={8} className="!bg-well/60">
                              <div className="grid gap-4 py-1 md:grid-cols-2">
                                <div>
                                  <div className="t-label mb-1.5">Search terms for this one page</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {i.members.map(m => (
                                      <span key={m.keyword} className="chip !bg-surface">
                                        {m.keyword}
                                        {m.volume ? <span className="ml-1 text-ink-3">{fmt(m.volume)}</span> : null}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                                <div>
                                  <div className="t-label mb-1.5">Who ranks for them now</div>
                                  {i.competitors.length ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {i.competitors.map(([d, c]) => (
                                        <span key={d} className="chip !bg-surface">
                                          {d} <span className="ml-1 text-ink-3">×{c}</span>
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-[13px] text-ink-3">No other sites in the stored results.</span>
                                  )}
                                  {i.features.length > 0 && <div className="t-meta mt-2">On the results page: {i.features.join(', ')}</div>}
                                  {i.kd !== '' && <div className="t-meta mt-1">Average difficulty {i.kd} of 100</div>}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">Every page idea in this list is already in the map. Pick an imported keyword file above to find new ones.</div>
          )}
        </section>
      ) : (
        <section className="tile">
          <Empty
            icon={<TreeStructure size={22} />}
            title={R.pool.length ? 'No Google results stored for these terms yet' : 'No search terms in this list'}
            text={
              R.pool.length
                ? 'Clustering compares the top ten results of each term. Bring in a SERP export from your keyword tool, or connect your own search-results account in Settings and read them here.'
                : src === 'paste'
                  ? 'Paste one search term per line above.'
                  : 'Add search terms to the pages of the plan, or bring in a keyword file first.'
            }
            action={
              <Link to="/keywords" className="btn">
                Go to Keywords
              </Link>
            }
          />
        </section>
      )}
    </div>
  );
}
