// The map as a tree: each pillar heads its own clusters, topics are rows you can rename in place, and a sub-page
// sits indented under the topic it belongs to.
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowElbowDownRight, ArrowRight, ArrowUp, DotsSixVertical, DotsThree, FolderSimplePlus, Plus, Tag, TextIndent, TextOutdent, Trash, TreeStructure, User } from '@phosphor-icons/react';
import { STATUSES } from '@/engine/constants.js';
import { pillarsOf, topicKids } from '@/engine/model.js';
import { PAGE_TYPE_COLORS } from '@/engine/site.js';
import { S } from '@/engine/state.js';
import { nameOf, rawName } from '@/engine/utils.js';
import { pipeline } from '@/lib/insights';
import { addCluster, addTopic, canRemove, indentTopic, initials, moveCluster, moveClusterTo, movePillar, moveTopic, moveTopicBy, outdentTopic, removePage, renamePage, setMeta, topicAbove } from '@/lib/mapOps';
import { Empty, Menu, type MenuItem, ScoreChip, Select, Tip, askText, cn, statusClass } from '@/ui/kit';
import { PillBar } from '@/ui/viz';
import type { MapRow } from '../MapScreen';

export const STATUS_DOT: Record<string, string> = {
  Idea: 'var(--hatch-ink)',
  Researching: 'var(--info)',
  'Brief ready': 'var(--violet)',
  Writing: 'var(--rag-amber)',
  'In review': 'var(--magenta)',
  Published: 'var(--rag-green)',
  'Needs update': 'var(--rag-red)'
};

/** What a page in the map can be. A topic is a blog post unless set otherwise. */
export const TOPIC_KINDS = ['Blog post', 'Money page (service)', 'Location page', 'Product page', 'Landing page', 'Resource / guide', 'Case study', 'Tool / calculator'];
const SHORT: Record<string, string> = { 'Money page (service)': 'Money page', 'Resource / guide': 'Guide', 'Tool / calculator': 'Tool' };
export const kindLabel = (k: string) => SHORT[k] || k;
const clip = (s: string, n = 32) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Menu entries that set the kind of page. `fallback` is what the page counts as when nothing is set. */
function kindItems(page: any, fallback: string): MenuItem[] {
  const now = page.meta?.pageType || fallback;
  const list = fallback === 'Blog post' ? TOPIC_KINDS : [fallback, ...TOPIC_KINDS.filter(k => k !== 'Blog post')];
  return list.map(k => ({ label: k, hint: k === now ? 'now' : undefined, onSelect: () => setMeta(page, 'pageType', k === fallback ? '' : k) }));
}

function KindChip({ page }: { page: any }) {
  const k = page.meta?.pageType;
  if (!k) return null;
  return (
    <span className="chip flex-none gap-1.5 !text-[11.5px]">
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: (PAGE_TYPE_COLORS as Record<string, string>)[k] || 'var(--ink-3)' }} />
      {kindLabel(k)}
    </span>
  );
}

function NameInput({ page, className, placeholder }: { page: any; className?: string; placeholder: string }) {
  const [v, setV] = useState<string | null>(null);
  return (
    <input
      className={cn('input input-bare min-w-0 flex-1 truncate', className)}
      value={v ?? rawName(page)}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={e => setV(e.target.value)}
      onBlur={() => {
        if (v != null && v !== rawName(page)) renamePage(page, v);
        setV(null);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setV(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

const statusItems = (row: MapRow): MenuItem[] => (STATUSES as string[]).map(s => ({ label: s, hint: s === row.status ? 'now' : undefined, onSelect: () => setMeta(row.e.page, 'status', s) }));

function StatusMenu({ row }: { row: MapRow }) {
  return (
    <Menu
      trigger={
        <button className={cn('chip cursor-pointer', statusClass(row.status))} aria-label={`Status: ${row.status}. Change it`}>
          {row.status}
        </button>
      }
      items={[{ heading: 'Set status' }, ...statusItems(row)]}
    />
  );
}

function writerItems(row: MapRow, writers: string[]): MenuItem[] {
  return [
    ...writers.map(w => ({ label: w, hint: w === row.owner ? 'now' : undefined, onSelect: () => setMeta(row.e.page, 'owner', w) })),
    {
      label: 'Someone new…',
      icon: <User size={15} />,
      onSelect: async () => {
        const name = await askText({ title: 'Assign a writer', label: 'Writer name', initial: row.owner, okLabel: 'Assign' });
        if (name) setMeta(row.e.page, 'owner', name);
      }
    },
    ...(row.owner ? [{ label: 'Clear the writer', onSelect: () => setMeta(row.e.page, 'owner', '') }] : [])
  ];
}

async function newClusterIn(P: any) {
  const name = await askText({ title: `New cluster under “${clip(nameOf(P), 40)}”`, label: 'Cluster name', placeholder: 'e.g. Treatments', okLabel: 'Add cluster' });
  if (name) addCluster(name, P);
}

async function newSubPage(c: any, t: any) {
  const name = await askText({ title: `New sub-page under “${clip(nameOf(t), 40)}”`, label: 'Page name', placeholder: 'e.g. All-on-4 implants in Pune', okLabel: 'Add sub-page' });
  if (name) addTopic(c, name, t.id, t.meta?.pageType && t.meta.pageType !== 'Blog post' ? t.meta.pageType : '');
}

interface Ctx {
  byId: Map<string, MapRow>;
  match: (r: MapRow) => boolean;
  filtered: boolean;
  writers: string[];
  onOpen: (id: string) => void;
  pillars: any[];
  drag: { topic: any; from: any } | null;
  setDrag: (d: { topic: any; from: any } | null) => void;
}

function ClusterTile({ c, P, ci, ctx }: { c: any; P: any; ci: number; ctx: Ctx }) {
  const { byId, match, filtered, writers, onOpen, pillars, drag, setDrag } = ctx;
  const [over, setOver] = useState(false);
  const [draft, setDraft] = useState('');
  // a cluster of money or location pages adds pages of the same kind unless told otherwise
  const [kind, setKind] = useState(() => (TOPIC_KINDS.includes(c.meta?.pageType) && c.meta.pageType !== 'Blog post' ? c.meta.pageType : ''));
  const crow = byId.get(c.id);
  if (!crow) return null;
  // topics in tree order: each one followed by its sub-pages
  const ordered: { r: MapRow; depth: number; sibs: any[]; i: number }[] = [];
  const walk = (parent: any, depth: number) => {
    const sibs = topicKids(c, parent);
    sibs.forEach((t: any, i: number) => {
      const r = byId.get(t.id);
      if (r) ordered.push({ r, depth, sibs, i });
      walk(t, depth + 1);
    });
  };
  walk(null, 0);
  const visible = filtered ? ordered.filter(o => match(o.r)) : ordered;
  if (filtered && !visible.length && !match(crow)) return null;
  const pipe = pipeline([crow.e, ...ordered.map(o => o.r.e)]);
  const subCount = ordered.filter(o => o.depth > 0).length;
  const moveTargets = (t: any): MenuItem[] =>
    pillars.length > 1
      ? pillars.flatMap((X: any) => {
          const cs = X.clusters.filter((x: any) => x !== c);
          return cs.length ? [{ heading: clip(nameOf(X), 30) } as MenuItem, ...cs.map((x: any) => ({ label: nameOf(x), onSelect: () => moveTopic(t, c, x) }))] : [];
        })
      : P.clusters.filter((x: any) => x !== c).map((x: any) => ({ label: nameOf(x), onSelect: () => moveTopic(t, c, x) }));

  return (
    <section
      className={cn('tile flex flex-col transition-shadow', over && 'ring-2 ring-magenta')}
      onDragOver={e => {
        if (drag && drag.from !== c) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={() => {
        if (drag && drag.from !== c) moveTopic(drag.topic, drag.from, c);
        setDrag(null);
        setOver(false);
      }}
    >
      <div className="flex items-center gap-2">
        <NameInput page={c} placeholder="Name this cluster" className="!h-8 !px-2 !text-[16px] !font-semibold -ml-2" />
        <KindChip page={c} />
        <StatusMenu row={crow} />
        <ScoreChip score={crow.score} />
        <Menu
          trigger={
            <button className="btn btn-ghost btn-sm btn-icon" aria-label={`More for ${crow.name}`}>
              <DotsThree size={18} weight="bold" />
            </button>
          }
          items={[
            { label: 'Open the cluster page', icon: <ArrowRight size={15} />, onSelect: () => onOpen(c.id) },
            { label: 'Kind of page', icon: <Tag size={15} />, hint: kindLabel(c.meta?.pageType || 'Cluster page'), items: kindItems(c, 'Cluster page') },
            { label: 'Writer', icon: <User size={15} />, hint: crow.owner ? clip(crow.owner, 16) : undefined, items: writerItems(crow, writers) },
            'sep',
            { label: 'Move up', icon: <ArrowUp size={15} />, disabled: ci === 0, onSelect: () => moveCluster(c, -1) },
            { label: 'Move down', icon: <ArrowDown size={15} />, disabled: ci === P.clusters.length - 1, onSelect: () => moveCluster(c, 1) },
            ...(pillars.length > 1
              ? [{ label: 'Move to another pillar', icon: <TreeStructure size={15} />, items: pillars.filter((x: any) => x !== P).map((x: any) => ({ label: nameOf(x), onSelect: () => moveClusterTo(c, x) })) } as MenuItem]
              : []),
            'sep',
            { label: 'Delete cluster and its topics', icon: <Trash size={15} />, danger: true, onSelect: () => removePage(crow.e) }
          ]}
        />
      </div>
      <div className="t-meta mb-3 mt-0.5">
        {crow.kw || 'No main keyword yet'} · {ordered.length} topic{ordered.length === 1 ? '' : 's'}
        {subCount > 0 && ` (${subCount} sub-page${subCount === 1 ? '' : 's'})`}
        {ordered.length < 3 && <span className="text-warn"> · aim for 3 or more</span>}
      </div>
      <PillBar height={8} segments={pipe.groups.map(g => ({ value: g.value, color: g.color, label: g.label }))} rest={{ value: pipe.notStarted, label: 'Not started' }} />

      <div className="mt-3 flex flex-col">
        {visible.map(({ r, depth, sibs, i }) => {
          const t = r.e.page;
          const above = topicAbove(c, t);
          const hasKids = topicKids(c, t).length > 0;
          const others = moveTargets(t);
          return (
            <div
              key={r.id}
              draggable
              onDragStart={() => setDrag({ topic: t, from: c })}
              onDragEnd={() => setDrag(null)}
              className="group -mx-2 flex items-center gap-1.5 rounded-[10px] px-2 py-1 hover:bg-well"
              style={depth ? { paddingLeft: 8 + depth * 20 } : undefined}
              data-depth={depth}
            >
              <DotsSixVertical size={14} className="flex-none cursor-grab text-ink-3 opacity-0 group-hover:opacity-100" aria-hidden />
              {depth > 0 && <ArrowElbowDownRight size={13} className="-ml-1 flex-none text-ink-3" aria-label="Sub-page" />}
              <Tip content={r.status}>
                <span className="dot flex-none" style={{ background: STATUS_DOT[r.status] || 'var(--hatch-ink)' }} />
              </Tip>
              <NameInput page={t} placeholder={depth ? 'Name this sub-page' : 'Name this topic'} className="!h-8 !px-1.5 !text-[14px]" />
              <KindChip page={t} />
              {r.owner && (
                <Tip content={`Writer: ${r.owner}`}>
                  <span className="avatar !h-6 !w-6 flex-none !text-[10px]">{initials(r.owner)}</span>
                </Tip>
              )}
              <ScoreChip score={r.score} />
              <Tip content="Open this page">
                <button className="btn btn-ghost btn-sm btn-icon flex-none" aria-label={`Open ${r.name}`} onClick={() => onOpen(r.id)}>
                  <ArrowRight size={15} />
                </button>
              </Tip>
              <Menu
                trigger={
                  <button className="btn btn-ghost btn-sm btn-icon flex-none" aria-label={`More for ${r.name}`}>
                    <DotsThree size={17} weight="bold" />
                  </button>
                }
                items={[
                  { label: 'Status', hint: r.status, items: statusItems(r) },
                  { label: 'Writer', icon: <User size={15} />, hint: r.owner ? clip(r.owner, 16) : undefined, items: writerItems(r, writers) },
                  { label: 'Kind of page', icon: <Tag size={15} />, hint: kindLabel(t.meta?.pageType || 'Blog post'), items: kindItems(t, 'Blog post') },
                  'sep',
                  { label: 'Add a sub-page under it', icon: <Plus size={15} />, onSelect: () => newSubPage(c, t) },
                  { label: above ? `Put it under “${clip(nameOf(above), 26)}”` : 'Put it under the topic above', icon: <TextIndent size={15} />, disabled: !above, onSelect: () => indentTopic(c, t) },
                  { label: 'Move it up a level', icon: <TextOutdent size={15} />, disabled: !depth, onSelect: () => outdentTopic(c, t) },
                  { label: 'Move up', icon: <ArrowUp size={15} />, disabled: i === 0, onSelect: () => moveTopicBy(t, c, -1) },
                  { label: 'Move down', icon: <ArrowDown size={15} />, disabled: i === sibs.length - 1, onSelect: () => moveTopicBy(t, c, 1) },
                  ...(others.length ? [{ label: 'Move to another cluster', items: others } as MenuItem] : []),
                  'sep',
                  { label: hasKids ? 'Delete it (its sub-pages move up)' : depth ? 'Delete sub-page' : 'Delete topic', icon: <Trash size={15} />, danger: true, onSelect: () => removePage(r.e) }
                ]}
              />
            </div>
          );
        })}
        {filtered && visible.length < ordered.length && <div className="t-meta px-1 py-1.5">{ordered.length - visible.length} more hidden by the filters</div>}
      </div>

      <form
        className="mt-auto flex flex-wrap items-center gap-2 pt-3"
        onSubmit={e => {
          e.preventDefault();
          const name = draft.trim();
          if (!name) return;
          addTopic(c, name, '', kind);
          setDraft('');
        }}
      >
        <input className="input input-sm min-w-[150px] flex-1" placeholder="Add a page to this cluster" aria-label={`Add a page to ${crow.name}`} value={draft} onChange={e => setDraft(e.target.value)} />
        <Select size="sm" ariaLabel={`Kind of page to add to ${crow.name}`} value={kind} onChange={setKind} options={[{ value: '', label: 'Blog post' }, ...TOPIC_KINDS.slice(1).map(k => ({ value: k, label: kindLabel(k) }))]} className="!w-[132px]" />
        <button className="btn btn-soft btn-sm" type="submit" disabled={!draft.trim()}>
          <Plus size={14} /> Add
        </button>
      </form>
    </section>
  );
}

export default function TreeView({ rows, match, filtered, writers, onOpen }: { rows: MapRow[]; match: (r: MapRow) => boolean; filtered: boolean; writers: string[]; onOpen: (id: string) => void }) {
  const byId = new Map(rows.map(r => [r.id, r]));
  const [drag, setDrag] = useState<{ topic: any; from: any } | null>(null);
  const pillars: any[] = pillarsOf(S.map);
  const many = pillars.length > 1;
  const ctx: Ctx = { byId, match, filtered, writers, onOpen, pillars, drag, setDrag };
  const anyClusters = pillars.some(P => P.clusters.length);

  return (
    <div className="flex flex-col gap-10">
      {pillars.map((P, pi) => {
        const prow = byId.get(P.id);
        if (!prow) return null;
        const clusterRows = P.clusters.map((c: any) => byId.get(c.id)).filter(Boolean) as MapRow[];
        const topicCount = P.clusters.reduce((n: number, c: any) => n + c.topics.length, 0);
        const shownSelf = !filtered || match(prow);
        if (filtered && !shownSelf && !clusterRows.length) return null;
        return (
          <div key={P.id} className="flex flex-col gap-4" data-pillar={P.id}>
            {shownSelf && (
              <section className="tile flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-[240px] flex-1">
                  <div className="t-label mb-1">{many ? `Pillar page ${pi + 1} of ${pillars.length}` : 'Pillar page'}</div>
                  <NameInput page={P} placeholder="Name the pillar page" className="!h-auto !px-2 !py-1 !text-[22px] !font-medium !tracking-[-0.02em] -ml-2 w-full" />
                  <div className="t-meta mt-1">
                    {prow.kw ? `Main keyword: ${prow.kw}` : 'No main keyword yet'} · {P.clusters.length} cluster{P.clusters.length === 1 ? '' : 's'} · {topicCount} topic{topicCount === 1 ? '' : 's'}
                  </div>
                </div>
                <KindChip page={P} />
                <StatusMenu row={prow} />
                <ScoreChip score={prow.score} />
                <button className="btn btn-outline" onClick={() => onOpen(P.id)}>
                  Open brief <ArrowRight size={15} />
                </button>
                <Menu
                  trigger={
                    <button className="btn btn-ghost btn-icon" aria-label={`More for ${prow.name}`}>
                      <DotsThree size={18} weight="bold" />
                    </button>
                  }
                  items={[
                    { label: 'Add a cluster under it', icon: <FolderSimplePlus size={15} />, onSelect: () => newClusterIn(P) },
                    { label: 'Kind of page', icon: <Tag size={15} />, hint: kindLabel(P.meta?.pageType || 'Pillar page'), items: kindItems(P, 'Pillar page') },
                    { label: 'Writer', icon: <User size={15} />, hint: prow.owner ? clip(prow.owner, 16) : undefined, items: writerItems(prow, writers) },
                    ...(pi > 0
                      ? (['sep', { label: 'Move up', icon: <ArrowUp size={15} />, disabled: pi === 1, onSelect: () => movePillar(P, -1) }, { label: 'Move down', icon: <ArrowDown size={15} />, disabled: pi === pillars.length - 1, onSelect: () => movePillar(P, 1) }] as MenuItem[])
                      : []),
                    ...(canRemove(prow.e) ? (['sep', { label: 'Delete this pillar and its clusters', icon: <Trash size={15} />, danger: true, onSelect: () => removePage(prow.e) }] as MenuItem[]) : [])
                  ]}
                />
              </section>
            )}

            {!P.clusters.length && !filtered && (
              <div className="tile">
                <Empty
                  title="No clusters yet"
                  text="A cluster is one sub-topic of the pillar, with its own page and several pages under it: articles, money pages, location pages. Add the first one, import a list, or ask Claude for a first map."
                  action={
                    <button className="btn btn-soft" onClick={() => newClusterIn(P)}>
                      <FolderSimplePlus size={15} /> Add a cluster
                    </button>
                  }
                />
              </div>
            )}

            {P.clusters.length > 0 && (
              <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {P.clusters.map((c: any, ci: number) => (
                  <ClusterTile key={c.id} c={c} P={P} ci={ci} ctx={ctx} />
                ))}
                {!filtered && (
                  <button className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-[var(--r-tile)] border border-dashed border-line-2 px-4 text-[13.5px] font-medium text-ink-2 transition-colors hover:border-magenta hover:text-ink" onClick={() => newClusterIn(P)}>
                    <FolderSimplePlus size={20} />
                    Add a cluster{many ? ` to “${clip(nameOf(P), 30)}”` : ''}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className="flex flex-col gap-1.5">
        {anyClusters && <p className="t-meta px-1">Drag a topic by its handle onto another cluster to move it, with its sub-pages. Click a name to rename it. The ⋯ menu adds a sub-page, sets the kind of page (money page, location page…) and moves pages around.</p>}
        <p className="t-meta px-1">
          Pages outside the clusters, such as the home, about and contact pages or service pages you plan separately, live in{' '}
          <Link to="/structure" className="font-semibold text-link hover:underline">
            Site structure
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
