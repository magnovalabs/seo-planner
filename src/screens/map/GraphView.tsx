// The map as a hub and spokes: pillar in the middle, clusters around it, topics on the outer ring.
import { useId, useState } from 'react';
import { S } from '@/engine/state.js';
import { Legend } from '@/ui/viz';
import type { MapRow } from '../MapScreen';

const FILL: Record<string, string> = {
  Researching: 'var(--viz-soft)',
  'Brief ready': 'var(--viz-soft)',
  Writing: 'var(--viz-mid)',
  'In review': 'var(--viz-mid)',
  Published: 'var(--viz-solid)',
  'Needs update': 'var(--rag-amber)'
};

export default function GraphView({ rows, match, onOpen }: { rows: MapRow[]; match: (r: MapRow) => boolean; onOpen: (id: string) => void }) {
  const hatch = useId();
  const [hover, setHover] = useState<{ r: MapRow; x: number; y: number } | null>(null);
  const byId = new Map(rows.map(r => [r.id, r]));
  const clusters: any[] = S.map.clusters;
  const W = 1000,
    H = 760,
    cx = W / 2,
    cy = H / 2,
    R1 = 190,
    R2 = 320;
  const weights = clusters.map(c => c.topics.length + 1.4);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const pt = (angle: number, radius: number) => [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;

  let at = -Math.PI / 2;
  const nodes: { r: MapRow; x: number; y: number; size: number; label?: boolean; angle: number }[] = [];
  const lines: { x1: number; y1: number; x2: number; y2: number; dim: boolean }[] = [];
  const pillar = byId.get('pillar');
  clusters.forEach((c, i) => {
    const span = (weights[i] / total) * Math.PI * 2;
    const mid = at + span / 2;
    const crow = byId.get(c.id);
    if (crow) {
      const [x, y] = pt(mid, R1);
      nodes.push({ r: crow, x, y, size: 12, label: true, angle: mid });
      lines.push({ x1: cx, y1: cy, x2: x, y2: y, dim: !match(crow) });
      const n = c.topics.length;
      c.topics.forEach((t: any, k: number) => {
        const trow = byId.get(t.id);
        if (!trow) return;
        const a = n === 1 ? mid : at + span * 0.12 + (span * 0.76 * k) / (n - 1);
        const [tx, ty] = pt(a, R2 + (n > 9 && k % 2 ? 34 : 0));
        nodes.push({ r: trow, x: tx, y: ty, size: 7, angle: a });
        lines.push({ x1: x, y1: y, x2: tx, y2: ty, dim: !match(trow) });
      });
    }
    at += span;
  });

  const fillOf = (r: MapRow) => FILL[r.status] || `url(#${hatch})`;
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  return (
    <section className="tile">
      <div className="relative" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="The topical map drawn as a hub and spokes">
          <defs>
            <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill="var(--hatch-bg)" />
              <rect width="1.4" height="5" fill="var(--hatch-ink)" />
            </pattern>
          </defs>
          {lines.map((l, i) => (
            <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="var(--line-2)" strokeWidth={1.4} opacity={l.dim ? 0.3 : 1} />
          ))}
          {nodes.map(n => {
            const dim = !match(n.r);
            const right = Math.cos(n.angle) >= 0;
            return (
              <g key={n.r.id} opacity={dim ? 0.25 : 1} className="cursor-pointer" onClick={() => onOpen(n.r.id)} onMouseEnter={() => setHover({ r: n.r, x: n.x, y: n.y })}>
                <circle cx={n.x} cy={n.y} r={n.size + 8} fill="transparent" />
                <circle cx={n.x} cy={n.y} r={n.size} fill={fillOf(n.r)} stroke="var(--tile)" strokeWidth={2} />
                {n.label && (
                  <text x={n.x + (right ? n.size + 7 : -n.size - 7)} y={n.y + 4} textAnchor={right ? 'start' : 'end'} fontSize={13.5} fontWeight={600} fill="var(--ink)">
                    {short(n.r.name, 26)}
                  </text>
                )}
              </g>
            );
          })}
          {pillar && (
            <g className="cursor-pointer" onClick={() => onOpen('pillar')} onMouseEnter={() => setHover({ r: pillar, x: cx, y: cy })}>
              <circle cx={cx} cy={cy} r={22} fill={fillOf(pillar)} stroke="var(--tile)" strokeWidth={3} />
              <text x={cx} y={cy + 44} textAnchor="middle" fontSize={15} fontWeight={600} fill="var(--ink)">
                {short(pillar.name, 34)}
              </text>
            </g>
          )}
        </svg>
        {hover && (
          <div className="tip pointer-events-none absolute -translate-x-1/2 !max-w-[260px]" style={{ left: `${(hover.x / W) * 100}%`, top: `calc(${(hover.y / H) * 100}% + 18px)` }}>
            <div className="font-semibold">{hover.r.name}</div>
            <div className="opacity-80">
              {hover.r.status} · brief {hover.r.score}%{hover.r.kw ? ` · ${hover.r.kw}` : ''}
            </div>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <Legend items={[{ color: 'var(--viz-solid)', label: 'Published' }, { color: 'var(--viz-mid)', label: 'Writing or in review' }, { color: 'var(--viz-soft)', label: 'Researching or brief ready' }, { color: 'var(--rag-amber)', label: 'Needs update' }, { hatch: true, label: 'Not started' }]} />
        <span className="t-meta">Click a dot to open the page.</span>
      </div>
    </section>
  );
}
