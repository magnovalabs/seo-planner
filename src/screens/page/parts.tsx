// Parts shared by the tabs of one page: bound fields, the row tables, the outline tree, the checklist.
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CaretDown, CaretRight, CheckCircle, Plus, Star, Trash, WarningCircle, XCircle } from '@phosphor-icons/react';
import { NODE_FIELDS, PLAN_FIELDS, SELECT_COLS } from '@/engine/constants.js';
import { makeNode, outlineId } from '@/engine/outline.js';
import { filledRows, rawName } from '@/engine/utils.js';
import { commit } from '@/store';
import { Select, Tip, cn } from '@/ui/kit';

/** A text field tied to one key of an object in the workspace. */
export function BText({
  obj,
  k,
  placeholder,
  area,
  rows = 3,
  className,
  ariaLabel,
  onAfter
}: {
  obj: any;
  k: string;
  placeholder?: string;
  area?: boolean;
  rows?: number;
  className?: string;
  ariaLabel?: string;
  onAfter?: (v: string) => void;
}) {
  const set = (v: string) => {
    obj[k] = v;
    onAfter?.(v);
    commit();
  };
  return area ? (
    <textarea className={cn('textarea', className)} rows={rows} value={obj[k] ?? ''} placeholder={placeholder} aria-label={ariaLabel} onChange={e => set(e.target.value)} />
  ) : (
    <input className={cn('input', className)} value={obj[k] ?? ''} placeholder={placeholder} aria-label={ariaLabel} onChange={e => set(e.target.value)} />
  );
}

/** A length bar for titles and descriptions: green inside the range, amber outside. */
export function LengthHint({ value, min, max, unit = 'characters' }: { value: number; min: number; max: number; unit?: string }) {
  const state = !value ? 'none' : value < min ? 'short' : value > max ? 'long' : 'ok';
  const w = Math.min(100, (value / max) * 100);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-bg">
        <div className="h-full rounded-full" style={{ width: w + '%', background: state === 'ok' ? 'var(--rag-green)' : state === 'none' ? 'transparent' : 'var(--rag-amber)' }} />
      </div>
      <span className="t-meta whitespace-nowrap">
        {value} {unit}
        {state === 'short' ? `, aim for ${min} to ${max}` : state === 'long' ? `, over ${max}` : ''}
      </span>
    </div>
  );
}

/** One of the page's row tables (keywords, questions, links…). Rows are plain arrays, as in the saved file. */
export function RowsEditor({ page, fieldKey, columns, primary, onPrimary, emptyText }: { page: any; fieldKey: string; columns?: string[]; primary?: string; onPrimary?: (kw: string) => void; emptyText?: string }) {
  const field = (PLAN_FIELDS as any[]).find(f => f.key === fieldKey);
  const cols: string[] = columns || field.columns;
  const rows: string[][] = (page.plan[fieldKey] ||= []);
  const add = (first = '') => {
    rows.push(cols.map((_, i) => (i === 0 ? first : '')));
    commit();
  };
  const paste = (e: React.ClipboardEvent<HTMLInputElement>, ri: number) => {
    const text = e.clipboardData.getData('text');
    if (!/[\n\t]/.test(text)) return;
    e.preventDefault();
    const lines = text
      .split(/\r?\n/)
      .map(l => l.split('\t').map(c => c.trim()))
      .filter(l => l.some(Boolean));
    lines.forEach((cells, i) => {
      const row = cols.map((_, ci) => cells[ci] || '');
      if (i === 0 && !rows[ri].some(c => String(c).trim())) rows[ri] = row;
      else rows.push(row);
    });
    commit();
  };
  return (
    <div>
      {rows.length ? (
        <div className="table-wrap">
          {/* wide tables scroll sideways instead of squeezing the first column */}
          <table className="data" style={{ minWidth: cols.length >= 5 ? 860 : cols.length === 4 ? 700 : undefined }}>
            <thead>
              <tr>
                {onPrimary && <th style={{ width: 36 }} />}
                {cols.map((c, i) => (
                  <th key={c} style={{ width: i === 0 ? (cols.length > 2 ? '36%' : '55%') : /volume/i.test(c) ? 120 : /intent|model|cited\?/i.test(c) ? 150 : undefined }}>
                    {c}
                  </th>
                ))}
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {onPrimary && (
                    <td>
                      {(() => {
                        const isP = !!primary && String(r[0]).trim().toLowerCase() === primary.trim().toLowerCase();
                        return (
                          <Tip content={isP ? 'This is the main keyword of the page' : 'Make this the main keyword'}>
                            <button type="button" className={cn('btn btn-ghost btn-sm btn-icon', isP && '!text-magenta')} aria-label="Make this the main keyword" disabled={!String(r[0]).trim()} onClick={() => onPrimary(String(r[0]).trim())}>
                              <Star size={15} weight={isP ? 'fill' : 'regular'} />
                            </button>
                          </Tip>
                        );
                      })()}
                    </td>
                  )}
                  {cols.map((c, ci) => (
                    <td key={ci} className="!py-1">
                      {(SELECT_COLS as any)[c] ? (
                        <Select
                          bare
                          size="sm"
                          ariaLabel={c}
                          value={r[ci] || ''}
                          placeholder="–"
                          options={[{ value: '', label: '–' }, ...(SELECT_COLS as any)[c]]}
                          onChange={v => {
                            r[ci] = v;
                            commit();
                          }}
                        />
                      ) : (
                        <input
                          className="input input-sm input-bare"
                          value={r[ci] ?? ''}
                          aria-label={c}
                          placeholder={ci === 0 ? c : ''}
                          onPaste={ci === 0 ? e => paste(e, ri) : undefined}
                          onChange={e => {
                            r[ci] = e.target.value;
                            commit();
                          }}
                        />
                      )}
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-icon"
                      aria-label="Remove this row"
                      onClick={() => {
                        rows.splice(ri, 1);
                        commit();
                      }}
                    >
                      <Trash size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="well hatch px-4 py-5 text-center text-[13px] text-ink-3">{emptyText || `No ${field.add}s yet.`}</div>
      )}
      <div className="mt-2 flex items-center gap-3">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => add()}>
          <Plus size={13} /> Add {field.add}
        </button>
        {rows.length > 0 && <span className="t-meta">Tip: paste several lines (or cells from a spreadsheet) into the first column.</span>}
      </div>
    </div>
  );
}

// ---------- outline
const OPEN_HEADING = 'seo-planner:open-heading';

/** Scrolls to a heading of the outline, opens its details and puts the cursor in it. */
export function jumpToHeading(node: any) {
  const id = outlineId(node);
  window.dispatchEvent(new CustomEvent(OPEN_HEADING, { detail: id }));
  requestAnimationFrame(() => {
    const el = document.getElementById('heading-' + id) as HTMLInputElement | null;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  });
}

const NODE_COLS = Object.fromEntries((NODE_FIELDS as any[]).map(f => [f.key, f.columns])) as Record<string, string[]>;
const DETAILS = [
  { key: 'keywords', label: 'Keywords' },
  { key: 'questions', label: 'Questions' },
  { key: 'entities', label: 'Entities' },
  { key: 'suggestions', label: 'Autocomplete' },
  { key: 'links', label: 'Internal links' },
  { key: 'externalLinks', label: 'Sources' },
  { key: 'aiCoverage', label: 'AI queries' }
];
const countOf = (node: any, k: string) => (k === 'entities' ? (node.entities || []).filter((x: string) => x.trim()).length : filledRows(node, k).length);

/** What one section has to cover: its keywords, questions, entities, links and AI queries. */
function SectionDetails({ node }: { node: any }) {
  const [tab, setTab] = useState('keywords');
  node.plan ||= {};
  node.entities ||= [];
  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap gap-1.5" role="tablist" aria-label="What this section covers">
        {DETAILS.map(t => {
          const n = countOf(node, t.key);
          return (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={cn('chip !h-[26px] cursor-pointer', tab === t.key && 'chip-violet')} onClick={() => setTab(t.key)}>
              {t.label}
              {n > 0 && <span className="opacity-70">{n}</span>}
            </button>
          );
        })}
      </div>
      {tab === 'entities' ? (
        <input
          className="input input-sm"
          value={node.entities.join(', ')}
          placeholder="People, places, products and ideas this section names, separated by commas"
          aria-label="Entities in this section"
          onChange={e => {
            node.entities = e.target.value.split(',').map(x => x.trimStart());
            commit();
          }}
        />
      ) : (
        <RowsEditor page={node} fieldKey={tab} columns={NODE_COLS[tab]} />
      )}
    </div>
  );
}

function OutlineNode({ node, level, siblings, index }: { node: any; level: number; siblings: any[] | null; index: number }) {
  const [open, setOpen] = useState(false);
  const lvl = node.level ?? level;
  const id = outlineId(node);
  useEffect(() => {
    const on = (ev: Event) => (ev as CustomEvent).detail === id && setOpen(true);
    window.addEventListener(OPEN_HEADING, on);
    return () => window.removeEventListener(OPEN_HEADING, on);
  }, [id]);
  const covers = [
    [countOf(node, 'keywords'), 'keyword'],
    [countOf(node, 'questions'), 'question'],
    [countOf(node, 'entities'), 'entity']
  ]
    .filter(([n]) => n)
    .map(([n, w]) => `${n} ${n === 1 ? w : w === 'entity' ? 'entities' : w + 's'}`)
    .join(' · ');
  const move = (d: -1 | 1) => {
    if (!siblings) return;
    const j = index + d;
    if (j < 0 || j >= siblings.length) return;
    [siblings[index], siblings[j]] = [siblings[j], siblings[index]];
    commit();
  };
  const notes = (node.suggestions || '').trim();
  return (
    <div>
      <div className="group flex items-center gap-1.5 py-0.5">
        <button type="button" className="btn btn-ghost btn-sm btn-icon !h-6 !w-6" aria-label={open ? 'Hide the section details' : 'Show the section details'} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <CaretDown size={12} /> : <CaretRight size={12} />}
        </button>
        <span className={cn('chip !h-[20px] !px-1.5 !text-[10.5px] font-bold', lvl === 1 && 'chip-magenta', lvl === 2 && 'chip-violet')}>H{lvl}</span>
        <input
          id={'heading-' + id}
          className={cn('input input-sm input-bare min-w-0 flex-1', lvl <= 2 && 'font-semibold')}
          value={node.heading}
          placeholder={lvl === 1 ? 'The page heading' : 'Section heading'}
          aria-label={`H${lvl} heading`}
          onChange={e => {
            node.heading = e.target.value;
            commit();
          }}
        />
        {!open && (covers || notes) && <span className="t-meta hidden max-w-[240px] truncate md:block">{covers || notes}</span>}
        <div className="flex flex-none items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {lvl < 6 && (
            <Tip content="Add a sub-section under this one">
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-icon"
                aria-label="Add a sub-section"
                onClick={() => {
                  node.children.push(makeNode(''));
                  commit();
                }}
              >
                <Plus size={13} />
              </button>
            </Tip>
          )}
          {siblings && (
            <>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Move up" disabled={index === 0} onClick={() => move(-1)}>
                <ArrowUp size={13} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Move down" disabled={index === siblings.length - 1} onClick={() => move(1)}>
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-icon"
                aria-label="Remove this section"
                onClick={() => {
                  siblings.splice(index, 1);
                  commit();
                }}
              >
                <Trash size={13} />
              </button>
            </>
          )}
        </div>
      </div>
      {open && (
        <div className="well mb-3 ml-[30px] mt-1 px-3 py-3">
          <textarea
            className="textarea !min-h-[60px] !text-[13px]"
            rows={2}
            value={node.suggestions}
            placeholder="What this section must cover: the point to make, facts, examples, keywords to use."
            aria-label="Notes for this section"
            onChange={e => {
              node.suggestions = e.target.value;
              commit();
            }}
          />
          <SectionDetails node={node} />
        </div>
      )}
      {node.children.length > 0 && (
        <div className="ml-[18px] border-l border-line pl-2">
          {node.children.map((c: any, i: number) => (
            <OutlineNode key={i} node={c} level={Math.min(lvl + 1, 6)} siblings={node.children} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

export function OutlineEditor({ page }: { page: any }) {
  const root = page.brief.outline;
  if (!root)
    return (
      <div className="well hatch flex flex-col items-center gap-3 px-4 py-6 text-center">
        <div className="text-[13.5px] text-ink-3">No outline yet. Start with the page heading, then add the sections under it.</div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => {
            page.brief.outline = makeNode(rawName(page));
            commit();
          }}
        >
          <Plus size={13} /> Start the outline
        </button>
      </div>
    );
  return (
    <div>
      <OutlineNode node={root} level={1} siblings={null} index={0} />
      <button
        type="button"
        className="btn btn-outline btn-sm mt-2"
        onClick={() => {
          root.children.push(makeNode(''));
          commit();
        }}
      >
        <Plus size={13} /> Add a section
      </button>
    </div>
  );
}

// ---------- checklist
export interface CheckItem {
  group: string;
  label: string;
  state: 'pass' | 'warn' | 'fail' | string;
  tip: string;
}
const ICON = {
  pass: <CheckCircle size={16} weight="fill" style={{ color: 'var(--rag-green)' }} />,
  warn: <WarningCircle size={16} weight="fill" style={{ color: 'var(--rag-amber)' }} />,
  fail: <XCircle size={16} weight="fill" style={{ color: 'var(--rag-red)' }} />
} as Record<string, React.ReactNode>;

/** Checks by group. Passed ones fold away so the list reads as a to-do. */
export function Checklist({ checks }: { checks: CheckItem[] }) {
  const [all, setAll] = useState(false);
  const groups = [...new Set(checks.map(c => c.group))];
  const open = checks.filter(c => c.state !== 'pass').length;
  return (
    <div>
      {groups.map(g => {
        const list = checks.filter(c => c.group === g);
        const shown = all ? list : list.filter(c => c.state !== 'pass');
        const passed = list.filter(c => c.state === 'pass').length;
        return (
          <div key={g} className="border-t border-line py-2.5 first:border-t-0 first:pt-0">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold">{g}</div>
              <div className="t-meta">
                {passed} of {list.length} done
              </div>
            </div>
            {shown.map((c, i) => (
              <div key={i} className="mt-1.5 flex gap-2">
                <span className="mt-[1px] flex-none">{ICON[c.state] || ICON.warn}</span>
                <div className="min-w-0">
                  <div className="text-[13px] leading-snug">{c.label}</div>
                  {c.state !== 'pass' && <div className="t-meta mt-0.5 leading-snug">{c.tip}</div>}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      <button type="button" className="mt-1 text-[12.5px] font-semibold text-link hover:underline" onClick={() => setAll(!all)}>
        {all ? 'Show only what is left' : open ? `Show the ${checks.length - open} checks already passed` : 'Show every check'}
      </button>
    </div>
  );
}
