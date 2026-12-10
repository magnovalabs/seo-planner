// The small set of parts every screen is built from. One look, one behaviour, no browser-default controls.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as RDialog, DropdownMenu, Popover, Select as RSelect, Tooltip } from 'radix-ui';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarBlank,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  DownloadSimple,
  Info,
  MagnifyingGlass,
  X
} from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { copyText, dismissToast, download, toasts } from '@/engine/host.js';
import { useEngine } from '@/store';

// ---------- tooltip + the small "i" that explains a number
export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>;
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={10}>
          {content}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
export function InfoTip({ text }: { text: ReactNode }) {
  return (
    <Tip content={text}>
      <button type="button" className="info-mark" aria-label="What this means">
        <Info size={15} />
      </button>
    </Tip>
  );
}

// ---------- select (a designed listbox, never the native one)
export type Opt = string | { value: string; label: ReactNode; hint?: string };
const NONE = '__none__';
export function Select({
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  size,
  className,
  ariaLabel,
  pill,
  bare,
  disabled
}: {
  value: string;
  onChange: (v: string) => void;
  options: Opt[];
  placeholder?: string;
  size?: 'sm';
  className?: string;
  ariaLabel?: string;
  pill?: boolean;
  bare?: boolean;
  disabled?: boolean;
}) {
  const opts = options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
  if (value && !opts.some(o => o.value === value)) opts.push({ value, label: value });
  return (
    <RSelect.Root value={value === '' ? NONE : value} onValueChange={v => onChange(v === NONE ? '' : v)} disabled={disabled}>
      <RSelect.Trigger
        aria-label={ariaLabel}
        className={cn('select-trigger', size === 'sm' && 'input-sm', pill && 'input-pill', bare && 'input-bare', className)}
      >
        <RSelect.Value placeholder={placeholder} />
        <RSelect.Icon>
          <CaretDown size={13} weight="bold" className="text-ink-3" />
        </RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content className="pop" position="popper" sideOffset={6} style={{ minWidth: 'var(--radix-select-trigger-width)' }}>
          <RSelect.Viewport>
            {opts.map(o => (
              <RSelect.Item key={o.value || NONE} value={o.value === '' ? NONE : o.value} className="pop-item">
                <RSelect.ItemText>{o.label}</RSelect.ItemText>
                <RSelect.ItemIndicator className="ml-auto">
                  <Check size={14} weight="bold" />
                </RSelect.ItemIndicator>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

// ---------- menu
export type MenuItem =
  | { label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; hint?: string }
  | { label: ReactNode; icon?: ReactNode; items: MenuItem[]; disabled?: boolean; hint?: string }
  | { heading: string }
  | 'sep';
function MenuItems({ items }: { items: MenuItem[] }) {
  return (
    <>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="pop-sep" />
        ) : 'heading' in it ? (
          <div key={i} className="pop-label">
            {it.heading}
          </div>
        ) : 'items' in it ? (
          <DropdownMenu.Sub key={i}>
            <DropdownMenu.SubTrigger className="pop-item" disabled={it.disabled}>
              {it.icon}
              <span>{it.label}</span>
              <span className="ml-auto flex items-center gap-1.5 pl-4 text-[11.5px] text-ink-3">
                {it.hint}
                <CaretRight size={12} weight="bold" />
              </span>
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent className="pop" sideOffset={6} alignOffset={-6} collisionPadding={10}>
                <MenuItems items={it.items} />
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
        ) : (
          <DropdownMenu.Item key={i} className={cn('pop-item', it.danger && 'danger')} disabled={it.disabled} onSelect={it.onSelect}>
            {it.icon}
            <span>{it.label}</span>
            {it.hint && <span className="ml-auto pl-4 text-[11.5px] text-ink-3">{it.hint}</span>}
          </DropdownMenu.Item>
        )
      )}
    </>
  );
}
export function Menu({ trigger, items, align = 'end' }: { trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'end' }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="pop" align={align} sideOffset={6} collisionPadding={10}>
          <MenuItems items={items} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---------- dialog + side sheet
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 560,
  sheet
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  sheet?: boolean;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="overlay" />
        <RDialog.Content
          className={sheet ? 'sheet' : 'dialog'}
          style={{ [sheet ? '--sheet-w' : '--dialog-w']: width + 'px' } as any}
          aria-describedby={undefined}
        >
          <div className="mb-4 flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <RDialog.Title className="text-[19px] font-semibold tracking-[-0.015em]">{title}</RDialog.Title>
              {description && <p className="mt-1 text-[13.5px] text-ink-2">{description}</p>}
            </div>
            <RDialog.Close asChild>
              <button className="btn btn-ghost btn-sm btn-icon" aria-label="Close">
                <X size={16} />
              </button>
            </RDialog.Close>
          </div>
          {children}
          {footer && <div className="mt-6 flex flex-wrap items-center justify-end gap-2">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

// ---------- ask / confirm, as promises
type Ask =
  | { kind: 'confirm'; title: string; text?: string; okLabel?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'text'; title: string; label?: string; initial?: string; placeholder?: string; okLabel?: string; resolve: (v: string | null) => void };
let askSetter: ((a: Ask | null) => void) | null = null;
export const confirmDialog = (o: { title: string; text?: string; okLabel?: string; danger?: boolean }) =>
  new Promise<boolean>(resolve => askSetter?.({ kind: 'confirm', ...o, resolve }));
export const askText = (o: { title: string; label?: string; initial?: string; placeholder?: string; okLabel?: string }) =>
  new Promise<string | null>(resolve => askSetter?.({ kind: 'text', ...o, resolve }));
export function AskHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    askSetter = a => {
      setText(a && a.kind === 'text' ? a.initial || '' : '');
      setAsk(a);
    };
    return () => {
      askSetter = null;
    };
  }, []);
  if (!ask) return null;
  const close = (v: any) => {
    ask.resolve(v as never);
    setAsk(null);
  };
  return (
    <Dialog
      open
      onOpenChange={o => !o && close(ask.kind === 'confirm' ? false : null)}
      title={ask.title}
      description={ask.kind === 'confirm' ? ask.text : undefined}
      width={440}
      footer={
        <>
          <button className="btn btn-outline" onClick={() => close(ask.kind === 'confirm' ? false : null)}>
            Cancel
          </button>
          <button
            className={cn('btn', ask.kind === 'confirm' && ask.danger && 'bg-bad hover:bg-bad')}
            onClick={() => close(ask.kind === 'confirm' ? true : text.trim() || null)}
          >
            {ask.okLabel || (ask.kind === 'confirm' ? 'Yes, continue' : 'Save')}
          </button>
        </>
      }
    >
      {ask.kind === 'text' && (
        <form
          onSubmit={e => {
            e.preventDefault();
            close(text.trim() || null);
          }}
        >
          {ask.label && <label className="field-label">{ask.label}</label>}
          <input autoFocus className="input" value={text} placeholder={ask.placeholder} onChange={e => setText(e.target.value)} />
        </form>
      )}
    </Dialog>
  );
}

// ---------- toasts
export function Toaster() {
  useEngine();
  return (
    <div className="no-print pointer-events-none fixed bottom-5 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2">
      {(toasts as any[]).map(t => (
        <div key={t.id} className="tip pointer-events-auto flex max-w-[520px] items-center gap-3 !px-4 !py-2.5 !text-[13.5px]">
          <span>{t.msg}</span>
          {t.action && (
            <button
              className="font-semibold text-[#f0a8cf] hover:underline"
              onClick={() => {
                dismissToast(t.id);
                t.action();
              }}
            >
              {t.actionLabel}
            </button>
          )}
          <button aria-label="Dismiss" className="opacity-60 hover:opacity-100" onClick={() => dismissToast(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------- date field (a designed month grid, never the native picker)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const niceDate = (v: string) => {
  if (!v) return '';
  const d = new Date(v + 'T00:00:00');
  return Number.isNaN(+d) ? v : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
export function DateField({ value, onChange, placeholder = 'No date', className, ariaLabel }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const start = value ? new Date(value + 'T00:00:00') : new Date();
  const [view, setView] = useState({ y: start.getFullYear(), m: start.getMonth() });
  useEffect(() => {
    if (open) setView({ y: start.getFullYear(), m: start.getMonth() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const todayIso = iso(new Date());
  const move = (n: number) => setView(v => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={ariaLabel} className={cn('select-trigger', className)}>
          <span className={value ? '' : 'text-ink-3'}>{value ? niceDate(value) : placeholder}</span>
          <CalendarBlank size={14} className="text-ink-3" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="pop !w-[268px] !p-3" sideOffset={6} align="start" collisionPadding={10}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => move(-1)} aria-label="Previous month">
              <CaretLeft size={14} />
            </button>
            <div className="text-[13.5px] font-semibold">{MONTHS[view.m]} {view.y}</div>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => move(1)} aria-label="Next month">
              <CaretRight size={14} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-ink-3">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => (
              <div key={d} className="py-1">{d}</div>
            ))}
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const v = iso(new Date(view.y, view.m, d));
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => { onChange(v); setOpen(false); }}
                  className={cn('h-8 rounded-full text-[13px] text-ink transition-colors hover:bg-neutral-bg', v === value && '!bg-plum !text-on-plum', v === todayIso && v !== value && 'font-bold text-magenta')}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange(todayIso); setOpen(false); }}>Today</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!value} onClick={() => { onChange(''); setOpen(false); }}>Clear</button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ---------- a block of code or text with a copy button
export function CodeBlock({ text, maxHeight = 320 }: { text: string; maxHeight?: number }) {
  return (
    <div className="relative">
      <pre className="code-block" style={{ maxHeight }}>{text}</pre>
      <button type="button" className="btn btn-white btn-sm absolute right-2 top-2" onClick={() => copyText(text)}>
        <Copy size={13} /> Copy
      </button>
    </div>
  );
}

// ---------- small parts
export function Field({ label, info, hint, children, className }: { label?: ReactNode; info?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      {label && (
        <div className="field-label">
          <span>{label}</span>
          {info && <InfoTip text={info} />}
        </div>
      )}
      {children}
      {hint && <div className="t-meta mt-1.5">{hint}</div>}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, options, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; icon?: ReactNode }[]; ariaLabel?: string }) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TabBar<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode; icon?: ReactNode; count?: number | string }[] }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" type="button" aria-selected={value === t.id} data-state={value === t.id ? 'active' : 'inactive'} onClick={() => onChange(t.id)}>
          {t.icon}
          {t.label}
          {t.count != null && t.count !== '' && <span className="chip !h-[18px] !px-1.5 !text-[11px]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = {
  Idea: '',
  Researching: 'chip-info',
  'Brief ready': 'chip-violet',
  Writing: 'chip-warn',
  'In review': 'chip-magenta',
  Published: 'chip-good',
  'Needs update': 'chip-bad'
};
export const statusClass = (s: string) => STATUS_CLASS[s] ?? '';
export function StatusChip({ status }: { status: string }) {
  return <span className={cn('chip', statusClass(status))}>{status || 'Idea'}</span>;
}
export function ScoreChip({ score, title }: { score: number; title?: string }) {
  const cls = score >= 80 ? 'chip-good' : score >= 50 ? 'chip-warn' : 'chip-bad';
  return (
    <Tip content={title ?? 'Brief completeness: how much of the on-page checklist this page passes.'}>
      <span className={cn('chip', cls)}>{score}</span>
    </Tip>
  );
}

export function PageHead({ eyebrow, title, lead, actions }: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="t-label mb-2">{eyebrow}</div>}
        <h1 className="t-page">{title}</h1>
        {lead && <p className="mt-2 max-w-[70ch] text-[15px] text-ink-2">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Tile({ title, sub, info, action, children, className, pad = true }: { title?: ReactNode; sub?: ReactNode; info?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cn('tile', !pad && '!p-0', className)}>
      {(title || action) && (
        <div className={cn('mb-4 flex flex-wrap items-start justify-between gap-3', !pad && 'px-5 pt-5')}>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="t-title">{title}</h2>
              {info && <InfoTip text={info} />}
            </div>
            {sub && <div className="t-meta mt-0.5">{sub}</div>}
          </div>
          {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  unit,
  chip,
  note,
  info,
  accent,
  onOpen,
  children
}: {
  label: string;
  value: ReactNode;
  unit?: ReactNode;
  chip?: ReactNode;
  note?: ReactNode;
  info: ReactNode;
  accent?: boolean;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  return (
    <section className={cn('tile flex min-h-[150px] flex-col', accent && 'tile-accent')}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[14.5px] font-medium">{label}</h2>
          <InfoTip text={info} />
        </div>
        {onOpen && (
          <button className="corner-arrow" onClick={onOpen} aria-label={`Open ${label}`}>
            <ArrowUpRight size={15} />
          </button>
        )}
      </div>
      <div className="mt-auto flex items-baseline gap-2 pt-4">
        <span className="t-stat">{value}</span>
        {unit && <span className={cn('text-[14px]', accent ? 'text-white/75' : 'text-ink-3')}>{unit}</span>}
      </div>
      {children}
      {(chip || note) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
          {chip}
          {note && <span className={accent ? 'text-white/80' : 'text-ink-3'}>{note}</span>}
        </div>
      )}
    </section>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-bg text-ink-2">{icon}</div>}
      <div className="text-[15px] font-semibold">{title}</div>
      {text && <div className="max-w-[52ch] text-[13.5px] text-ink-3">{text}</div>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <MagnifyingGlass size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
      <input className="input input-pill !pl-9" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} aria-label={placeholder} />
      {value && (
        <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" onClick={() => onChange('')} aria-label="Clear search">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function FileButton({ accept, multiple, onFiles, children, className = 'btn btn-outline' }: { accept?: string; multiple?: boolean; onFiles: (files: File[]) => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={e => {
          const files = [...(e.target.files || [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

export function Check2({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[13.5px]">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn('flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[6px] border transition-colors', checked ? 'border-plum bg-plum text-on-plum' : 'border-line-2 bg-tile')}
      >
        {checked && <Check size={12} weight="bold" />}
      </button>
      {label}
    </label>
  );
}

// ---------- data table: sort, search, page, export
export interface Col<R> {
  key: string;
  label: ReactNode;
  info?: string;
  num?: boolean;
  width?: number | string;
  value?: (r: R) => string | number | null | undefined; // for sorting, search and export
  render?: (r: R) => ReactNode;
  sortable?: boolean;
}
export function DataTable<R>({
  columns,
  rows,
  rowKey,
  initialSort,
  pageSize = 25,
  search = true,
  searchPlaceholder = 'Search…',
  exportName,
  toolbar,
  empty,
  onRowClick,
  maxHeight
}: {
  columns: Col<R>[];
  rows: R[];
  rowKey: (r: R, i: number) => string;
  initialSort?: { key: string; dir: 1 | -1 };
  pageSize?: number;
  search?: boolean;
  searchPlaceholder?: string;
  exportName?: string;
  toolbar?: ReactNode;
  empty?: ReactNode;
  onRowClick?: (r: R) => void;
  maxHeight?: number;
}) {
  const [sort, setSort] = useState(initialSort || null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows;
    if (needle) out = rows.filter(r => columns.some(c => String(c.value?.(r) ?? '').toLowerCase().includes(needle)));
    if (sort) {
      const col = columns.find(c => c.key === sort.key);
      if (col?.value)
        out = [...out].sort((a, b) => {
          const x = col.value!(a),
            y = col.value!(b);
          const xe = x == null || x === '',
            ye = y == null || y === '';
          if (xe || ye) return xe === ye ? 0 : xe ? 1 : -1;
          return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
        });
    }
    return out;
  }, [rows, q, sort, columns]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const p = Math.min(page, pages - 1);
  const shown = filtered.slice(p * pageSize, (p + 1) * pageSize);
  const exportCsv = () => {
    const cols = columns.filter(c => c.value);
    const esc = (v: any) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const head = cols.map(c => esc(typeof c.label === 'string' ? c.label : c.key)).join(',');
    download(`${exportName}.csv`, '﻿' + [head, ...filtered.map(r => cols.map(c => esc(c.value!(r))).join(','))].join('\n'), 'text/csv;charset=utf-8');
  };
  return (
    <div>
      {(search || toolbar || exportName) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {search && <SearchInput value={q} onChange={v => (setQ(v), setPage(0))} placeholder={searchPlaceholder} className="w-[260px] max-w-full" />}
          {toolbar}
          <div className="ml-auto flex items-center gap-2">
            <span className="t-meta">{filtered.length.toLocaleString()} rows</span>
            {exportName && (
              <button className="btn btn-outline btn-sm" onClick={exportCsv}>
                <DownloadSimple size={14} /> Export CSV
              </button>
            )}
          </div>
        </div>
      )}
      <div className="table-wrap" style={maxHeight ? { maxHeight } : undefined}>
        <table className="data">
          <thead>
            <tr>
              {columns.map(c => {
                const can = c.sortable !== false && !!c.value;
                const on = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    className={cn(c.num && 'num', can && 'sortable')}
                    style={{ width: c.width }}
                    onClick={can ? () => setSort(on ? (sort!.dir === (c.num ? -1 : 1) ? { key: c.key, dir: c.num ? 1 : -1 } : null) : { key: c.key, dir: c.num ? -1 : 1 }) : undefined}
                    aria-sort={on ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined}
                  >
                    <span className={cn('inline-flex items-center gap-1', c.num && 'flex-row-reverse')}>
                      {c.label}
                      {c.info && <InfoTip text={c.info} />}
                      {on && (sort!.dir === 1 ? <ArrowUp size={11} weight="bold" /> : <ArrowDown size={11} weight="bold" />)}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r, i)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={onRowClick ? 'cursor-pointer' : undefined}>
                {columns.map(c => (
                  <td key={c.key} className={c.num ? 'num' : undefined}>
                    {c.render ? c.render(r) : (c.value?.(r) ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (empty || <Empty title="Nothing here yet" text={q ? 'No rows match your search.' : undefined} />)}
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2">
          <span className="t-meta">
            {p * pageSize + 1}–{Math.min(filtered.length, (p + 1) * pageSize)} of {filtered.length.toLocaleString()}
          </span>
          <button className="btn btn-outline btn-sm btn-icon" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label="Previous page">
            <CaretLeft size={14} />
          </button>
          <button className="btn btn-outline btn-sm btn-icon" disabled={p >= pages - 1} onClick={() => setPage(p + 1)} aria-label="Next page">
            <CaretRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export { cn };
