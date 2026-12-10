// The map as a board: one column per status. Drag a card to move a page along.
import { useState } from 'react';
import { STATUSES } from '@/engine/constants.js';
import { initials, setMeta } from '@/lib/mapOps';
import { Menu, ScoreChip, Tip, cn } from '@/ui/kit';
import type { MapRow } from '../MapScreen';

export default function BoardView({ rows, onOpen }: { rows: MapRow[]; onOpen: (id: string) => void }) {
  const [drag, setDrag] = useState<MapRow | null>(null);
  const [over, setOver] = useState('');
  return (
    <div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {(STATUSES as string[]).map(status => {
          const cards = rows.filter(r => r.status === status);
          return (
            <section
              key={status}
              className={cn('flex w-[264px] flex-none flex-col rounded-[18px] bg-well p-2.5 transition-shadow', over === status && 'ring-2 ring-magenta')}
              onDragOver={e => {
                if (drag && drag.status !== status) {
                  e.preventDefault();
                  setOver(status);
                }
              }}
              onDragLeave={() => setOver(o => (o === status ? '' : o))}
              onDrop={() => {
                if (drag) setMeta(drag.e.page, 'status', status);
                setDrag(null);
                setOver('');
              }}
            >
              <div className="flex items-center justify-between px-1.5 pb-2 pt-1">
                <h2 className="text-[13.5px] font-semibold">{status}</h2>
                <span className="t-meta tabular-nums">{cards.length}</span>
              </div>
              <div className="flex min-h-[80px] flex-col gap-2">
                {cards.map(r => (
                  <article key={r.id} draggable onDragStart={() => setDrag(r)} onDragEnd={() => (setDrag(null), setOver(''))} className="cursor-grab rounded-[14px] bg-tile p-3 shadow-[var(--shadow-tile)] active:cursor-grabbing">
                    <button className="block w-full text-left text-[14px] font-medium leading-[1.3] hover:text-magenta" onClick={() => onOpen(r.id)}>
                      {r.name}
                    </button>
                    <div className="t-meta mt-1 truncate">{r.kw || 'No main keyword'}</div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <span className="chip">{r.cluster}</span>
                      <span className="ml-auto" />
                      {r.due && (
                        <Tip content={`Due ${r.due}`}>
                          <span className="t-meta tabular-nums">{r.due.slice(5)}</span>
                        </Tip>
                      )}
                      {r.owner && (
                        <Tip content={`Writer: ${r.owner}`}>
                          <span className="avatar !h-6 !w-6 !text-[10px]">{initials(r.owner)}</span>
                        </Tip>
                      )}
                      <ScoreChip score={r.score} />
                    </div>
                    <Menu
                      align="start"
                      trigger={<button className="mt-2 text-[12px] font-semibold text-link hover:underline">Move to…</button>}
                      items={(STATUSES as string[]).filter(s => s !== status).map(s => ({ label: s, onSelect: () => setMeta(r.e.page, 'status', s) }))}
                    />
                  </article>
                ))}
                {!cards.length && <div className="hatch flex-1 rounded-[12px] opacity-60" style={{ minHeight: 64 }} />}
              </div>
            </section>
          );
        })}
      </div>
      <p className="t-meta mt-2 px-1">Drag a card to another column, or use “Move to…” on the card.</p>
    </div>
  );
}
