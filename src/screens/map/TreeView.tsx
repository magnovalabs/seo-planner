// The map as a tree: the pillar on top, one tile per cluster, topics as rows you can rename in place.
import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, DotsThree, DotsSixVertical, Plus, Trash, User } from '@phosphor-icons/react';
import { STATUSES } from '@/engine/constants.js';
import { S } from '@/engine/state.js';
import { rawName } from '@/engine/utils.js';
import { pipeline } from '@/lib/insights';
import { addTopic, initials, moveCluster, moveTopic, moveTopicBy, removePage, renamePage, setMeta } from '@/lib/mapOps';
import { Empty, Menu, type MenuItem, ScoreChip, Tip, askText, cn, statusClass } from '@/ui/kit';
import { PillBar } from '@/ui/viz';
import type { MapRow } from '../MapScreen';

const STATUS_DOT: Record<string, string> = {
  Idea: 'var(--hatch-ink)',
  Researching: 'var(--info)',
  'Brief ready': 'var(--violet)',
  Writing: 'var(--rag-amber)',
  'In review': 'var(--magenta)',
  Published: 'var(--rag-green)',
  'Needs update': 'var(--rag-red)'
};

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

function StatusMenu({ row }: { row: MapRow }) {
  return (
    <Menu
      trigger={
        <button className={cn('chip cursor-pointer', statusClass(row.status))} aria-label={`Status: ${row.status}. Change it`}>
          {row.status}
        </button>
      }
      items={[{ heading: 'Set status' }, ...(STATUSES as string[]).map(s => ({ label: s, hint: s === row.status ? 'now' : undefined, onSelect: () => setMeta(row.e.page, 'status', s) }))]}
    />
  );
}

function writerItems(row: MapRow, writers: string[]): MenuItem[] {
  return [
    { heading: 'Writer' },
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

export default function TreeView({ rows, match, filtered, writers, onOpen }: { rows: MapRow[]; match: (r: MapRow) => boolean; filtered: boolean; writers: string[]; onOpen: (id: string) => void }) {
  const byId = new Map(rows.map(r => [r.id, r]));
  const pillar = byId.get('pillar');
  const [drag, setDrag] = useState<{ topic: any; from: any } | null>(null);
  const [over, setOver] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const clusters: any[] = S.map.clusters;

  return (
    <div className="flex flex-col gap-4">
      {pillar && (!filtered || match(pillar)) && (
        <section className="tile flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-[240px] flex-1">
            <div className="t-label mb-1">Pillar page</div>
            <NameInput page={S.map} placeholder="Name the pillar page" className="!h-auto !px-2 !py-1 !text-[22px] !font-medium !tracking-[-0.02em] -ml-2 w-full" />
            <div className="t-meta mt-1">{pillar.kw ? `Main keyword: ${pillar.kw}` : 'No main keyword yet'}</div>
          </div>
          <StatusMenu row={pillar} />
          <ScoreChip score={pillar.score} />
          <button className="btn btn-outline" onClick={() => onOpen('pillar')}>
            Open brief <ArrowRight size={15} />
          </button>
        </section>
      )}

      {!clusters.length && (
        <div className="tile">
          <Empty title="No clusters yet" text="A cluster is one sub-topic of the pillar, with its own page and several supporting articles under it. Add the first one with “New cluster”, import a list, or ask Claude for a first map." />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {clusters.map((c, ci) => {
          const crow = byId.get(c.id);
          if (!crow) return null;
          const topicRows = c.topics.map((t: any) => byId.get(t.id)).filter(Boolean) as MapRow[];
          const visible = filtered ? topicRows.filter(match) : topicRows;
          if (filtered && !visible.length && !match(crow)) return null;
          const pipe = pipeline([crow.e, ...topicRows.map(r => r.e)]);
          return (
            <section
              key={c.id}
              className={cn('tile flex flex-col transition-shadow', over === c.id && 'ring-2 ring-magenta')}
              onDragOver={e => {
                if (drag && drag.from !== c) {
                  e.preventDefault();
                  setOver(c.id);
                }
              }}
              onDragLeave={() => setOver(o => (o === c.id ? '' : o))}
              onDrop={() => {
                if (drag && drag.from !== c) moveTopic(drag.topic, drag.from, c);
                setDrag(null);
                setOver('');
              }}
            >
              <div className="flex items-center gap-2">
                <NameInput page={c} placeholder="Name this cluster" className="!h-8 !px-2 !text-[16px] !font-semibold -ml-2" />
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
                    { label: 'Move up', icon: <ArrowUp size={15} />, disabled: ci === 0, onSelect: () => moveCluster(c, -1) },
                    { label: 'Move down', icon: <ArrowDown size={15} />, disabled: ci === clusters.length - 1, onSelect: () => moveCluster(c, 1) },
                    'sep',
                    ...writerItems(crow, writers),
                    'sep',
                    { label: 'Delete cluster and its topics', icon: <Trash size={15} />, danger: true, onSelect: () => removePage(crow.e) }
                  ]}
                />
              </div>
              <div className="t-meta mb-3 mt-0.5">
                {crow.kw || 'No main keyword yet'} · {c.topics.length} topic{c.topics.length === 1 ? '' : 's'}
                {c.topics.length < 3 && <span className="text-warn"> · aim for 3 or more</span>}
              </div>
              <PillBar height={8} segments={pipe.groups.map(g => ({ value: g.value, color: g.color, label: g.label }))} rest={{ value: pipe.notStarted, label: 'Not started' }} />

              <div className="mt-3 flex flex-col">
                {visible.map(r => {
                  const ti = c.topics.indexOf(r.e.page);
                  return (
                    <div
                      key={r.id}
                      draggable
                      onDragStart={() => setDrag({ topic: r.e.page, from: c })}
                      onDragEnd={() => (setDrag(null), setOver(''))}
                      className="group -mx-2 flex items-center gap-1.5 rounded-[10px] px-2 py-1 hover:bg-well"
                    >
                      <DotsSixVertical size={14} className="flex-none cursor-grab text-ink-3 opacity-0 group-hover:opacity-100" aria-hidden />
                      <Tip content={r.status}>
                        <span className="dot flex-none" style={{ background: STATUS_DOT[r.status] || 'var(--hatch-ink)' }} />
                      </Tip>
                      <NameInput page={r.e.page} placeholder="Name this topic" className="!h-8 !px-1.5 !text-[14px]" />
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
                          { heading: 'Set status' },
                          ...(STATUSES as string[]).map(s => ({ label: s, hint: s === r.status ? 'now' : undefined, onSelect: () => setMeta(r.e.page, 'status', s) })),
                          'sep',
                          ...writerItems(r, writers),
                          'sep',
                          { label: 'Move up', icon: <ArrowUp size={15} />, disabled: ti === 0, onSelect: () => moveTopicBy(r.e.page, c, -1) },
                          { label: 'Move down', icon: <ArrowDown size={15} />, disabled: ti === c.topics.length - 1, onSelect: () => moveTopicBy(r.e.page, c, 1) },
                          ...(clusters.length > 1 ? ([{ heading: 'Move to another cluster' }, ...clusters.filter(x => x !== c).map(x => ({ label: rawName(x) || 'Untitled', onSelect: () => moveTopic(r.e.page, c, x) }))] as MenuItem[]) : []),
                          'sep',
                          { label: 'Delete topic', icon: <Trash size={15} />, danger: true, onSelect: () => removePage(r.e) }
                        ]}
                      />
                    </div>
                  );
                })}
                {filtered && visible.length < topicRows.length && <div className="t-meta px-1 py-1.5">{topicRows.length - visible.length} more hidden by the filters</div>}
              </div>

              <form
                className="mt-auto flex items-center gap-2 pt-3"
                onSubmit={e => {
                  e.preventDefault();
                  const name = (draft[c.id] || '').trim();
                  if (!name) return;
                  addTopic(c, name);
                  setDraft(d => ({ ...d, [c.id]: '' }));
                }}
              >
                <input className="input input-sm flex-1" placeholder="Add a supporting topic" aria-label={`Add a topic to ${crow.name}`} value={draft[c.id] || ''} onChange={e => setDraft(d => ({ ...d, [c.id]: e.target.value }))} />
                <button className="btn btn-soft btn-sm" type="submit" disabled={!(draft[c.id] || '').trim()}>
                  <Plus size={14} /> Add
                </button>
              </form>
            </section>
          );
        })}
      </div>
      {clusters.length > 0 && <p className="t-meta px-1">Drag a topic by its handle onto another cluster to move it. Click a name to rename it.</p>}
    </div>
  );
}
