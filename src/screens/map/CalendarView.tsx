// The map as a month: pages sit on their due date. Drag one to another day to reschedule it.
import { useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { setMeta } from '@/lib/mapOps';
import { cn, statusClass } from '@/ui/kit';
import type { MapRow } from '../MapScreen';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarView({ rows, onOpen }: { rows: MapRow[]; onOpen: (id: string) => void }) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [drag, setDrag] = useState<MapRow | null>(null);
  const [over, setOver] = useState('');
  const today = iso(new Date());

  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const weeks = cells[35].getMonth() === month.getMonth() ? 6 : 5;
  const byDay = new Map<string, MapRow[]>();
  for (const r of rows) if (r.due) byDay.set(r.due, [...(byDay.get(r.due) || []), r]);
  const unscheduled = rows.filter(r => !r.due && r.status !== 'Published');
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
      <section className="tile">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="t-title">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <div className="ml-auto flex items-center gap-1.5">
            <button className="btn btn-outline btn-sm" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
              This month
            </button>
            <button className="btn btn-outline btn-sm btn-icon" aria-label="Previous month" onClick={() => shift(-1)}>
              <CaretLeft size={14} />
            </button>
            <button className="btn btn-outline btn-sm btn-icon" aria-label="Next month" onClick={() => shift(1)}>
              <CaretRight size={14} />
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-7 gap-1.5 pb-1.5">
              {DAYS.map(d => (
                <div key={d} className="t-label px-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {cells.slice(0, weeks * 7).map(d => {
                const key = iso(d);
                const inMonth = d.getMonth() === month.getMonth();
                const items = byDay.get(key) || [];
                return (
                  <div
                    key={key}
                    className={cn('min-h-[104px] rounded-[12px] p-1.5 transition-shadow', inMonth ? 'bg-well' : 'bg-transparent', over === key && 'ring-2 ring-magenta')}
                    onDragOver={e => {
                      if (drag) {
                        e.preventDefault();
                        setOver(key);
                      }
                    }}
                    onDragLeave={() => setOver(o => (o === key ? '' : o))}
                    onDrop={() => {
                      if (drag) setMeta(drag.e.page, 'due', key);
                      setDrag(null);
                      setOver('');
                    }}
                  >
                    <div className={cn('mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[12px] tabular-nums', key === today ? 'bg-plum font-semibold text-on-plum' : inMonth ? 'text-ink-2' : 'text-ink-3 opacity-60')}>{d.getDate()}</div>
                    <div className="flex flex-col gap-1">
                      {items.map(r => (
                        <button key={r.id} draggable onDragStart={() => setDrag(r)} onDragEnd={() => (setDrag(null), setOver(''))} onClick={() => onOpen(r.id)} title={`${r.name} · ${r.status}${r.owner ? ' · ' + r.owner : ''}`} className={cn('chip !h-auto w-full cursor-grab !justify-start whitespace-normal !rounded-[8px] !px-2 !py-1 text-left leading-[1.25]', statusClass(r.status))}>
                          <span className="truncate-2">{r.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section
        className={cn('tile transition-shadow', over === 'none' && 'ring-2 ring-magenta')}
        onDragOver={e => {
          if (drag?.due) {
            e.preventDefault();
            setOver('none');
          }
        }}
        onDragLeave={() => setOver(o => (o === 'none' ? '' : o))}
        onDrop={() => {
          if (drag) setMeta(drag.e.page, 'due', '');
          setDrag(null);
          setOver('');
        }}
      >
        <h2 className="t-title">No due date</h2>
        <div className="t-meta mb-3 mt-0.5">Drag one onto a day to schedule it.</div>
        <div className="flex max-h-[560px] flex-col gap-1.5 overflow-y-auto">
          {unscheduled.slice(0, 60).map(r => (
            <button key={r.id} draggable onDragStart={() => setDrag(r)} onDragEnd={() => (setDrag(null), setOver(''))} onClick={() => onOpen(r.id)} className="well cursor-grab px-3 py-2 text-left">
              <span className="block truncate text-[13.5px] font-medium">{r.name}</span>
              <span className="t-meta block truncate">
                {r.status}
                {r.owner ? ` · ${r.owner}` : ''}
              </span>
            </button>
          ))}
          {!unscheduled.length && <div className="text-[13.5px] text-ink-2">Every unpublished page has a date.</div>}
          {unscheduled.length > 60 && <div className="t-meta">and {unscheduled.length - 60} more</div>}
        </div>
      </section>
    </div>
  );
}
