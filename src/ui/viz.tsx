// The house chart marks: thick pill bars, hatching for "not yet", a half gauge, small trend lines.
// Colour carries one job per mark, text stays in text inks, every mark has a hover explanation.
import { type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Minus } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Tip } from './kit';

export const fmt = (n: number | null | undefined, digits = 0) =>
  n == null || Number.isNaN(n) ? '–' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Math.abs(n) >= 1e4 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : n.toLocaleString(undefined, { maximumFractionDigits: digits });
export const pct = (n: number | null | undefined, digits = 1) => (n == null || Number.isNaN(n) ? '–' : (n * 100).toFixed(digits) + '%');

/** Change against the comparison period. `better` says which direction is good. */
export function Delta({ value, better = 'up', suffix = '%', digits = 0, glass }: { value: number | null | undefined; better?: 'up' | 'down'; suffix?: string; digits?: number; glass?: boolean }) {
  if (value == null || Number.isNaN(value) || !Number.isFinite(value)) return <span className={cn('chip', glass && 'chip-glass')}>new</span>;
  const flat = Math.abs(value) < (digits ? 0.05 : 0.5);
  const good = better === 'up' ? value > 0 : value < 0;
  return (
    <span className={cn('chip', glass ? 'chip-glass' : flat ? '' : good ? 'chip-good' : 'chip-bad')}>
      {flat ? <Minus size={10} weight="bold" /> : value > 0 ? <ArrowUp size={10} weight="bold" /> : <ArrowDown size={10} weight="bold" />}
      {flat ? 'no change' : `${Math.abs(value).toFixed(digits)}${suffix}`}
    </span>
  );
}

export function Sparkline({ values, invert, width = 96, height = 28, color = 'var(--viz-1)' }: { values: (number | null)[]; invert?: boolean; width?: number; height?: number; color?: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter(p => p[1] != null) as [number, number][];
  if (pts.length < 2) return <span className="t-meta">no history</span>;
  const min = Math.min(...pts.map(p => p[1])),
    max = Math.max(...pts.map(p => p[1]));
  const span = max - min || 1;
  const x = (i: number) => 2 + (i / (values.length - 1)) * (width - 4);
  const y = (v: number) => {
    const t = (v - min) / span;
    return 3 + (invert ? t : 1 - t) * (height - 6);
  };
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} role="img" aria-label={`Trend from ${pts[0][1]} to ${last[1]}`}>
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last[0])} cy={y(last[1])} r={3} fill={color} stroke="var(--tile)" strokeWidth={1.5} />
    </svg>
  );
}

export interface Seg {
  value: number;
  color: string;
  label: string;
  hatch?: boolean;
}
/** A thick pill bar split into parts with a 2px gap; a hatched part means "not yet". */
export function PillBar({ segments, height = 14, rest }: { segments: Seg[]; height?: number; rest?: { value: number; label: string } }) {
  const all = rest && rest.value > 0 ? [...segments, { value: rest.value, color: '', label: rest.label, hatch: true }] : segments;
  const total = all.reduce((n, s) => n + Math.max(0, s.value), 0);
  if (!total) return <div className="hatch w-full rounded-full" style={{ height }} />;
  return (
    <div className="flex w-full gap-[2px]" style={{ height }}>
      {all
        .filter(s => s.value > 0)
        .map((s, i) => (
          <Tip key={i} content={`${s.label}: ${s.value.toLocaleString()} (${Math.round((s.value / total) * 100)}%)`}>
            <div className={cn('h-full min-w-[6px] rounded-full', s.hatch && 'hatch')} style={{ flexGrow: s.value, flexBasis: 0, background: s.hatch ? undefined : s.color }} />
          </Tip>
        ))}
    </div>
  );
}

export function Legend({ items }: { items: { color?: string; label: ReactNode; hatch?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          <span className={cn('inline-block h-2.5 w-2.5 rounded-full', it.hatch && 'hatch')} style={it.hatch ? undefined : { background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** One value against a limit; what is left is hatched. */
export function Meter({ value, max, color = 'var(--viz-solid)', height = 10, label }: { value: number; max: number; color?: string; height?: number; label?: string }) {
  const t = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <Tip content={label ?? `${value.toLocaleString()} of ${max.toLocaleString()}`}>
      <div className="hatch relative w-full overflow-hidden rounded-full" style={{ height }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${t * 100}%`, background: color, minWidth: t > 0 ? height : 0 }} />
      </div>
    </Tip>
  );
}

/** Half gauge, 0 to 100. The unreached arc is hatched. */
export function HalfGauge({ value, size = 180, label, sub }: { value: number; size?: number; label?: ReactNode; sub?: ReactNode }) {
  const id = useId();
  const v = Math.max(0, Math.min(100, value));
  const w = size,
    stroke = Math.round(size * 0.11),
    r = (w - stroke) / 2,
    cx = w / 2,
    cy = r + stroke / 2;
  const arc = (from: number, to: number) => {
    const a = (t: number) => Math.PI * (1 - t);
    const p = (t: number) => `${(cx + r * Math.cos(a(t))).toFixed(2)},${(cy - r * Math.sin(a(t))).toFixed(2)}`;
    return `M${p(from)} A${r},${r} 0 0 1 ${p(to)}`;
  };
  const color = v >= 80 ? 'var(--rag-green)' : v >= 50 ? 'var(--rag-amber)' : 'var(--rag-red)';
  return (
    <div className="relative mx-auto" style={{ width: w, height: cy + 6 }}>
      <svg width={w} height={cy + 6} role="img" aria-label={`${Math.round(v)} out of 100`}>
        <defs>
          <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--hatch-bg)" />
            <rect width="1.5" height="6" fill="var(--hatch-ink)" />
          </pattern>
        </defs>
        <path d={arc(0, 1)} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round" />
        {v > 0 && <path d={arc(0, Math.max(0.02, v / 100))} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" />}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="text-[38px] font-normal leading-none tracking-[-0.035em]">{label ?? Math.round(v)}</div>
        {sub && <div className="t-meta mt-1">{sub}</div>}
      </div>
    </div>
  );
}

export interface LinePoint {
  label: string; // x label (a date)
  a: number | null; // current period
  b?: number | null; // comparison period
}
/** Trend line with a dashed comparison, a crosshair with values, and dated notes. Lower-is-better metrics flip the axis. */
export function LineSvg({
  points,
  invert,
  height = 260,
  format = (n: number) => fmt(n, 1),
  nameA = 'This period',
  nameB = 'Comparison',
  notes = []
}: {
  points: LinePoint[];
  invert?: boolean;
  height?: number;
  format?: (n: number) => string;
  nameA?: string;
  nameB?: string;
  notes?: { label: string; text: string }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const measure = (el: HTMLDivElement | null) => {
    (ref as any).current = el;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
  };
  const pad = { l: 46, r: 14, t: 18, b: 28 };
  const g = useMemo(() => {
    const vals = points.flatMap(p => [p.a, p.b]).filter((v): v is number => v != null);
    if (!vals.length) return null;
    let min = invert ? Math.max(1, Math.floor(Math.min(...vals) - 1)) : 0,
      max = Math.max(...vals);
    if (max === min) max = min + 1;
    max = invert ? Math.ceil(max + 1) : max * 1.08;
    const iw = Math.max(10, w - pad.l - pad.r),
      ih = height - pad.t - pad.b;
    const x = (i: number) => pad.l + (points.length < 2 ? iw / 2 : (i / (points.length - 1)) * iw);
    const y = (v: number) => {
      const t = (v - min) / (max - min);
      return pad.t + (invert ? t : 1 - t) * ih;
    };
    const path = (key: 'a' | 'b') => {
      let d = '',
        pen = false;
      points.forEach((p, i) => {
        const v = p[key];
        if (v == null) {
          pen = false;
          return;
        }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
        pen = true;
      });
      return d;
    };
    const ticks = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
    return { x, y, path, ticks, iw, ih };
  }, [points, w, height, invert]);
  if (!g) return <div className="hatch flex items-center justify-center rounded-[14px] text-[13px] text-ink-3" style={{ height }}>No data for this period yet</div>;
  const hasB = points.some(p => p.b != null);
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 90))));
  const hp = hover != null ? points[hover] : null;
  return (
    <div>
      <div
        ref={measure}
        className="relative"
        style={{ height }}
        onMouseMove={e => {
          const rect = ref.current!.getBoundingClientRect();
          const t = (e.clientX - rect.left - pad.l) / g.iw;
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(t * (points.length - 1)))));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <svg width={w} height={height} role="img" aria-label="Trend over time">
          {g.ticks.map((t, i) => (
            <g key={i}>
              <line x1={pad.l} x2={w - pad.r} y1={g.y(t)} y2={g.y(t)} stroke="var(--viz-grid)" strokeWidth={1} />
              <text x={pad.l - 8} y={g.y(t) + 4} textAnchor="end" fontSize={11} fill="var(--ink-3)">
                {format(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % every === 0 ? (
              <text key={i} x={g.x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i >= points.length - every ? 'end' : 'middle'} fontSize={11} fill="var(--ink-3)">
                {/^\d{4}-\d\d-\d\d$/.test(p.label) ? p.label.slice(5) : p.label}
              </text>
            ) : null
          )}
          {notes.map((n, i) => {
            const idx = points.findIndex(p => p.label === n.label);
            if (idx < 0) return null;
            return (
              <g key={i}>
                <line x1={g.x(idx)} x2={g.x(idx)} y1={pad.t} y2={height - pad.b} stroke="var(--ink-3)" strokeWidth={1} strokeDasharray="2 4" />
                <circle cx={g.x(idx)} cy={pad.t} r={4} fill="var(--tile)" stroke="var(--ink-2)" strokeWidth={1.5} />
              </g>
            );
          })}
          {hasB && <path d={g.path('b')} fill="none" stroke="var(--ink-3)" strokeWidth={1.75} strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />}
          <path d={g.path('a')} fill="none" stroke="var(--viz-1)" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
          {hp && (
            <g>
              <line x1={g.x(hover!)} x2={g.x(hover!)} y1={pad.t} y2={height - pad.b} stroke="var(--ink-2)" strokeWidth={1} />
              {hp.b != null && <circle cx={g.x(hover!)} cy={g.y(hp.b)} r={4} fill="var(--tile)" stroke="var(--ink-3)" strokeWidth={2} />}
              {hp.a != null && <circle cx={g.x(hover!)} cy={g.y(hp.a)} r={4.5} fill="var(--viz-1)" stroke="var(--tile)" strokeWidth={2} />}
            </g>
          )}
        </svg>
        {hp && (
          <div className="tip pointer-events-none absolute top-2 !max-w-none whitespace-nowrap" style={{ left: Math.min(Math.max(g.x(hover!) + 12, 8), w - 190) }}>
            <div className="mb-1 font-semibold">{hp.label}</div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--viz-1)' }} />
              {nameA}: <b>{hp.a == null ? '–' : format(hp.a)}</b>
            </div>
            {hp.b != null && (
              <div className="flex items-center gap-2 opacity-80">
                <span className="inline-block h-2 w-2 rounded-full border border-white/70" />
                {nameB}: <b>{format(hp.b)}</b>
              </div>
            )}
            {notes
              .filter(n => n.label === hp.label)
              .map((n, i) => (
                <div key={i} className="mt-1 max-w-[220px] whitespace-normal border-t border-white/15 pt-1">
                  {n.text}
                </div>
              ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[3px] w-5 rounded-full" style={{ background: 'var(--viz-1)' }} /> {nameA}
        </span>
        {hasB && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0 w-5 border-t-2 border-dashed border-ink-3" /> {nameB}
          </span>
        )}
        {notes.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-[1.5px] border-ink-2" /> A note on that day
          </span>
        )}
        {invert && <span className="text-ink-3">Position 1 is at the top</span>}
      </div>
    </div>
  );
}
