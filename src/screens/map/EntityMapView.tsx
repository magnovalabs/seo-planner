// Entity mapping across the project: every named thing the pages cover, and which pages cover it.
import { useNavigate } from 'react-router';
import { LinkSimple } from '@phosphor-icons/react';
import { writingText } from '@/engine/utils.js';
import { mentionCount, type Entity } from '@/lib/entities';
import { DataTable, Empty, Tile, Tip, type Col } from '@/ui/kit';
import { Meter } from '@/ui/viz';
import type { MapRow } from '../MapScreen';

interface Row {
  key: string;
  name: string;
  type: string;
  pages: { id: string; name: string; written: boolean }[];
  salience: number;
  linked: string;
}

export default function EntityMapView({ rows, onOpen }: { rows: MapRow[]; onOpen: (id: string) => void }) {
  const nav = useNavigate();
  const agg = new Map<string, Row>();
  let mapped = 0;
  for (const r of rows) {
    const list: Entity[] = (r.e.page.semantic?.entities || []).filter((e: Entity) => e?.name?.trim());
    if (list.length) mapped++;
    const text = writingText(r.e.page.brief || {});
    for (const e of list) {
      const key = e.name.trim().toLowerCase();
      const row = agg.get(key) || { key, name: e.name.trim(), type: e.type || 'Concept', pages: [], salience: 0, linked: '' };
      row.pages.push({ id: r.id, name: r.name, written: mentionCount(text, e.name) > 0 });
      row.salience = Math.max(row.salience, e.salience || 0);
      row.linked ||= e.sameAs || '';
      agg.set(key, row);
    }
  }
  const data = [...agg.values()];
  const unmapped = rows.filter(r => !(r.e.page.semantic?.entities || []).length);

  if (!data.length)
    return (
      <div className="tile">
        <Empty
          title="No entities mapped yet"
          text="An entity is a named thing a search engine recognises: a person, a place, an organisation, a product, a core concept. Mapping which entities each page must cover is how a site shows depth on a topic. Open a page and use its Entities tab; the list can come from your draft, from competitor pages or from Claude."
          action={
            rows[0] && (
              <button className="btn" onClick={() => nav(`/page/${encodeURIComponent(rows[0].id)}/entities`)}>
                Map entities for “{rows[0].name}”
              </button>
            )
          }
        />
      </div>
    );

  const columns: Col<Row>[] = [
    { key: 'name', label: 'Entity', value: r => r.name, render: r => <span className="font-medium">{r.name}</span>, width: '24%' },
    { key: 'type', label: 'Type', value: r => r.type, render: r => <span className="chip">{r.type}</span> },
    {
      key: 'pages',
      label: 'Planned on',
      num: true,
      info: 'How many pages list this entity in their map.',
      value: r => r.pages.length
    },
    {
      key: 'where',
      label: 'Pages',
      sortable: false,
      value: r => r.pages.map(p => p.name).join(', '),
      render: r => (
        <div className="flex flex-wrap gap-1">
          {r.pages.slice(0, 3).map(p => (
            <button key={p.id} className={`chip cursor-pointer ${p.written ? 'chip-good' : ''}`} onClick={() => onOpen(p.id)}>
              {p.name.length > 28 ? p.name.slice(0, 27) + '…' : p.name}
            </button>
          ))}
          {r.pages.length > 3 && <span className="chip">+{r.pages.length - 3}</span>}
        </div>
      )
    },
    {
      key: 'written',
      label: 'Written in',
      info: 'Pages whose draft already mentions this entity, out of the pages that plan to.',
      value: r => r.pages.filter(p => p.written).length / r.pages.length,
      render: r => {
        const w = r.pages.filter(p => p.written).length;
        return (
          <div className="flex items-center gap-2">
            <div className="w-[70px]">
              <Meter value={w} max={r.pages.length} label={`Mentioned in ${w} of ${r.pages.length} drafts`} />
            </div>
            <span className="tabular-nums text-ink-2">
              {w}/{r.pages.length}
            </span>
          </div>
        );
      }
    },
    { key: 'salience', label: 'Weight', num: true, info: 'How central the entity is, 1 to 100, taken from the page where it matters most.', value: r => r.salience },
    {
      key: 'linked',
      label: 'Reference',
      value: r => (r.linked ? 'linked' : ''),
      render: r =>
        r.linked ? (
          <Tip content={r.linked}>
            <a className="inline-flex items-center gap-1 text-link hover:underline" href={r.linked} target="_blank" rel="noreferrer">
              <LinkSimple size={14} /> linked
            </a>
          </Tip>
        ) : (
          <span className="text-ink-3">none</span>
        )
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <Tile
        title="Entity map"
        sub={`${data.length} entities across ${mapped} page${mapped === 1 ? '' : 's'}${unmapped.length ? ` · ${unmapped.length} page${unmapped.length === 1 ? ' has' : 's have'} no entity map yet` : ''}`}
        info="Entities each page plans to cover, joined across the project. A green page chip means that page's draft already mentions the entity. Entities with a reference link go into the page's schema markup as about and mentions."
      >
        <DataTable columns={columns} rows={data} rowKey={r => r.key} initialSort={{ key: 'pages', dir: -1 }} searchPlaceholder="Find an entity" exportName="entity-map" pageSize={30} />
      </Tile>
      {unmapped.length > 0 && (
        <Tile title="Pages without an entity map" info="Open one and use its Entities tab to build the list.">
          <div className="flex flex-wrap gap-1.5">
            {unmapped.slice(0, 40).map(r => (
              <button key={r.id} className="chip cursor-pointer hover:bg-magenta-wash" onClick={() => nav(`/page/${encodeURIComponent(r.id)}/entities`)}>
                {r.name}
              </button>
            ))}
            {unmapped.length > 40 && <span className="chip">+{unmapped.length - 40}</span>}
          </div>
        </Tile>
      )}
    </div>
  );
}
