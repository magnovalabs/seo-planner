// A tree you can read like a crawler's site tree: every branch opens and closes, the view pans and zooms,
// a search opens the branches that hold a match, and the whole tree downloads as SVG or PNG.
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowsDownUp, ArrowsLeftRight, ArrowsInSimple, ArrowsOutSimple, CornersIn, CornersOut, FrameCorners, Minus, Plus, X } from '@phosphor-icons/react';
import { download, downloadBlob, toast } from '@/engine/host.js';
import { normalize } from '@/engine/utils.js';
import { SearchInput, Tip, cn } from '@/ui/kit';

export interface GNode {
  id: string;
  label: string;
  /** What the node is, shown above its name in the details card. */
  kind?: string;
  color: string;
  r?: number;
  bold?: boolean;
  big?: boolean;
  /** A second, smaller line under the name (left-to-right layout only). */
  sub?: string;
  /** Extra words the search also looks at. */
  search?: string;
  shape?: 'circle' | 'diamond';
  /** Shown faded: the node is outside the current filter. */
  dim?: boolean;
  tip?: [string, ReactNode][];
  actions?: { label: string; onClick: () => void }[];
  children?: GNode[];
}

export interface LegendItem {
  color: string;
  label: string;
  shape?: 'circle' | 'diamond';
}

interface View {
  collapsed: string[] | null;
  orient: 'h' | 'v';
  t: { x: number; y: number; k: number } | null;
}
// open branches, direction and zoom of each graph, kept while the app is open
const memory = new Map<string, View>();

const countDesc = (d: GNode): number => (d.children || []).reduce((n, c) => n + 1 + countDesc(c), 0);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const MATCH = 'var(--rag-amber)';

// text width in the app's font, so columns are as wide as their longest name and nothing overlaps
let ctx2d: CanvasRenderingContext2D | null | undefined;
function textWidth(s: string, size: number, weight = 400) {
  if (ctx2d === undefined) {
    try {
      ctx2d = document.createElement('canvas').getContext('2d');
    } catch {
      ctx2d = null;
    }
  }
  if (!ctx2d) return s.length * size * 0.56;
  ctx2d.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return ctx2d.measureText(s).width;
}

/** Branches at `depth` or deeper start closed. */
function closedBelow(data: GNode, depth: number) {
  const out: string[] = [];
  (function walk(d: GNode, lvl: number) {
    if ((d.children || []).length && lvl >= depth) out.push(d.id);
    (d.children || []).forEach(c => walk(c, lvl + 1));
  })(data, 0);
  return out;
}

/** Replaces the theme's CSS variables with their values, so a downloaded file looks like the screen. */
function resolveVars(text: string) {
  const css = getComputedStyle(document.documentElement);
  let out = text;
  for (let i = 0; i < 3 && /var\(--/.test(out); i++) out = out.replace(/var\((--[\w-]+)\)/g, (_, v) => css.getPropertyValue(v).trim() || '#888');
  return out;
}

export default function TreeGraph({
  data,
  stateKey,
  label,
  fileName,
  legend = [],
  controls,
  rowHeight = 32,
  levelWidth = 150,
  labelLength = 46,
  collapseDepth,
  closed: startClosed,
  showSub = true,
  stageClass = 'h-[min(72vh,760px)] min-h-[420px]',
  readableZoom,
  className
}: {
  data: GNode;
  /** Keeps which branches are open, the direction and the zoom for this graph. */
  stateKey: string;
  label: string;
  fileName: string;
  legend?: LegendItem[];
  controls?: ReactNode;
  rowHeight?: number;
  levelWidth?: number;
  labelLength?: number;
  /** Branches from this depth down start closed. */
  collapseDepth?: number;
  /** These branches start closed (the first time the graph opens). */
  closed?: string[];
  /** Show each node's second line under its name. */
  showSub?: boolean;
  /** Size of the drawing area outside full screen. */
  stageClass?: string;
  /** The view never opens smaller than this zoom, so the names stay readable; Fit still shows the whole tree. */
  readableZoom?: number;
  className?: string;
}) {
  const saved = memory.get(stateKey);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(saved?.collapsed ?? startClosed ?? (collapseDepth != null ? closedBelow(data, collapseDepth) : [])));
  const [orient, setOrient] = useState<'h' | 'v'>(saved?.orient ?? 'h');
  const [t, setT] = useState(saved?.t ?? null);
  const [fitWanted, setFitWanted] = useState<false | 'auto' | 'full'>(saved?.t ? false : 'auto');
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [full, setFull] = useState(false);
  const [dragging, setDragging] = useState(false);
  // once the user pans or zooms, opening a branch no longer refits the view
  const moved = useRef(!!saved?.t);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewRef = useRef<SVGGElement>(null);
  const dragRef = useRef<{ x: number; y: number; t: { x: number; y: number; k: number } } | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    memory.set(stateKey, { collapsed: [...collapsed], orient, t });
  }, [stateKey, collapsed, orient, t]);

  const H = orient === 'h';
  const needle = normalize(q);
  const isMatch = useCallback((d: GNode) => !!needle && normalize(d.label + ' ' + (d.search || '')).includes(needle), [needle]);

  // layout: leaves one row apart, a parent in the middle of its first and last child
  const layout = useMemo(() => {
    type N = { d: GNode; depth: number; y: number; px: number; py: number; text: string; sub: string; lw: number };
    const nodes: N[] = [];
    const links: { a: N; b: N }[] = [];
    const byId = new Map<string, GNode>();
    let leaf = 0;
    const walk = (d: GNode, depth: number): N => {
      const kids = collapsed.has(d.id) ? [] : d.children || [];
      const closed = (d.children || []).length > 0 && collapsed.has(d.id);
      const text = clip(d.label, H ? labelLength : 22) + (closed ? `  +${countDesc(d)}` : '');
      const sub = showSub && H && d.sub ? clip(d.sub, 64) : '';
      const r = d.r || 5;
      // how far the name reaches to the right of the dot
      const lw = r + 7 + Math.max(textWidth(text, d.big ? 13.5 : 12, d.bold ? 650 : 400), sub ? textWidth(sub, 10.5) : 0);
      const n: N = { d, depth, y: 0, px: 0, py: 0, text, sub, lw };
      nodes.push(n);
      byId.set(d.id, d);
      if (kids.length) {
        const ys = kids.map(k => {
          const c = walk(k, depth + 1);
          links.push({ a: n, b: c });
          return c.y;
        });
        n.y = (ys[0] + ys[ys.length - 1]) / 2;
      } else n.y = leaf++;
      return n;
    };
    walk(data, 0);
    // left to right: each level is as wide as its longest name, plus room for the links
    const need: number[] = [];
    for (const n of nodes) need[n.depth] = Math.max(need[n.depth] || 0, n.lw);
    const xs = [0];
    for (let i = 1; i < need.length; i++) xs[i] = xs[i - 1] + Math.max(levelWidth, need[i - 1] + 56);
    for (const n of nodes) {
      n.px = H ? xs[n.depth] : n.y * 150;
      n.py = H ? n.y * rowHeight : n.depth * 110;
    }
    return { nodes, links, byId };
  }, [data, collapsed, H, levelWidth, rowHeight, labelLength, showSub]);

  const fit = useCallback(
    (full: boolean) => {
      const g = viewRef.current,
        st = stageRef.current;
      if (!g || !st) return;
      const box = g.getBBox(),
        w = st.clientWidth,
        h = st.clientHeight;
      if (!box.width || !w) return;
      let k = Math.min(1.15, Math.max(0.15, Math.min((w - 48) / box.width, (h - 64) / box.height)));
      // on a phone-sized view the whole tree would be too small to read: open it readable instead
      const floor = readableZoom ?? (w < 640 ? 0.8 : 0);
      if (!full && floor) k = Math.max(k, floor);
      // when the tree is larger than the view, keep its root in sight: left edge (left to right) or top (top to bottom)
      const fitsW = box.width * k <= w - 48,
        fitsH = box.height * k <= h - 64;
      setT({
        k,
        x: fitsW || !H ? (w - box.width * k) / 2 - box.x * k : 24 - box.x * k,
        y: fitsH || H ? (h - box.height * k) / 2 - box.y * k : 32 - box.y * k
      });
    },
    [H, readableZoom]
  );

  useLayoutEffect(() => {
    if (fitWanted) {
      fit(fitWanted === 'full');
      setFitWanted(false);
    }
  }, [fitWanted, fit, layout]);

  // refit when the stage changes size, unless the user has moved the view
  useEffect(() => {
    const st = stageRef.current;
    if (!st || !window.ResizeObserver) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) return void (first = false);
      if (!moved.current) setFitWanted('auto');
    });
    ro.observe(st);
    return () => ro.disconnect();
  }, []);

  const zoomBy = useCallback((f: number, cx?: number, cy?: number) => {
    const st = stageRef.current;
    const x0 = cx ?? (st ? st.clientWidth / 2 : 0),
      y0 = cy ?? (st ? st.clientHeight / 2 : 0);
    const cur = tRef.current || { x: 40, y: 40, k: 1 };
    const k = Math.min(4, Math.max(0.1, cur.k * f));
    moved.current = true;
    setT({ k, x: x0 - (x0 - cur.x) * (k / cur.k), y: y0 - (y0 - cur.y) * (k / cur.k) });
  }, []);

  // Ctrl or ⌘ + scroll zooms (plain scroll keeps scrolling the page); in full screen plain scroll zooms too
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey && !ev.metaKey && !document.fullscreenElement) return;
      ev.preventDefault();
      const r = svg.getBoundingClientRect();
      zoomBy(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.clientX - r.left, ev.clientY - r.top);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  useEffect(() => {
    const onFs = () => {
      setFull(document.fullscreenElement === wrapRef.current);
      moved.current = false;
      setTimeout(() => setFitWanted('auto'), 60);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggle = (d: GNode) => {
    if (!(d.children || []).length) return;
    setCollapsed(prev => {
      const n = new Set(prev);
      n.has(d.id) ? n.delete(d.id) : n.add(d.id);
      return n;
    });
    if (!moved.current) setFitWanted('auto');
  };
  const refit = (full = false) => {
    moved.current = false;
    setFitWanted(full ? 'full' : 'auto');
  };
  const activate = (d: GNode) => {
    setSelected(d.id);
    toggle(d);
  };

  const search = (v: string) => {
    setQ(v);
    const nq = normalize(v);
    if (!nq) return;
    // open every branch on the way to a match
    const open: string[] = [];
    (function walk(d: GNode, path: string[]) {
      if (normalize(d.label + ' ' + (d.search || '')).includes(nq)) open.push(...path);
      (d.children || []).forEach(c => walk(c, [...path, d.id]));
    })(data, []);
    if (open.length)
      setCollapsed(prev => {
        const n = new Set(prev);
        open.forEach(id => n.delete(id));
        return n;
      });
  };

  async function exportGraph(type: 'svg' | 'png') {
    const svg = svgRef.current,
      g = viewRef.current;
    if (!svg || !g) return;
    const box = g.getBBox(),
      pad = 30;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const w = Math.ceil(box.width + pad * 2),
      h = Math.ceil(box.height + pad * 2);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.setAttribute('viewBox', `${box.x - pad} ${box.y - pad} ${w} ${h}`);
    clone.removeAttribute('class');
    clone.removeAttribute('style');
    (clone.firstElementChild as SVGGElement).removeAttribute('transform');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', String(box.x - pad));
    bg.setAttribute('y', String(box.y - pad));
    bg.setAttribute('width', String(w));
    bg.setAttribute('height', String(h));
    bg.setAttribute('style', 'fill: var(--tile)');
    clone.insertBefore(bg, clone.firstChild);
    clone.setAttribute('font-family', getComputedStyle(document.body).fontFamily);
    const text = resolveVars(new XMLSerializer().serializeToString(clone));
    const name = `${fileName}.${type}`;
    if (type === 'svg') return download(name, text, 'image/svg+xml');
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const c = document.createElement('canvas');
      c.width = Math.min(16000, w * scale);
      c.height = Math.min(16000, h * scale);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.scale(c.width / w, c.height / h);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? downloadBlob(name, b) : toast('The graph is too large for a PNG. Download the SVG instead.')), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast('Could not make the PNG. Download the SVG instead.');
    };
    img.src = url;
  }

  const sel = selected ? layout.byId.get(selected) || null : null;
  const view = t || { x: 40, y: 40, k: 1 };
  let matches = 0;
  const shown = layout.nodes.length;

  return (
    <div ref={wrapRef} className={cn('flex flex-col gap-3', full && 'bg-tile p-4', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={search} placeholder="Find in the graph" className="w-[220px] max-w-full" />
        <div className="flex items-center gap-1">
          <Tip content="Zoom out">
            <button className="btn btn-outline btn-sm btn-icon" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
              <Minus size={14} />
            </button>
          </Tip>
          <Tip content="Zoom in">
            <button className="btn btn-outline btn-sm btn-icon" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
              <Plus size={14} />
            </button>
          </Tip>
          <Tip content="Zoom until the whole tree shows">
            <button className="btn btn-outline btn-sm" onClick={() => refit(true)}>
              <FrameCorners size={14} /> Fit
            </button>
          </Tip>
        </div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setCollapsed(new Set());
            refit();
          }}
        >
          <ArrowsOutSimple size={14} /> Open all
        </button>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setCollapsed(new Set(closedBelow(data, 1)));
            refit();
          }}
        >
          <ArrowsInSimple size={14} /> Close to the first level
        </button>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setOrient(H ? 'v' : 'h');
            refit();
          }}
        >
          {H ? <ArrowsDownUp size={14} /> : <ArrowsLeftRight size={14} />} {H ? 'Top to bottom' : 'Left to right'}
        </button>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            if (document.fullscreenElement) document.exitFullscreen();
            else wrapRef.current?.requestFullscreen?.().catch(() => toast('Full screen is not available here.'));
          }}
        >
          {full ? <CornersIn size={14} /> : <CornersOut size={14} />} {full ? 'Leave full screen' : 'Full screen'}
        </button>
        <div className="flex items-center gap-1">
          <button className="btn btn-outline btn-sm" onClick={() => exportGraph('svg')}>
            SVG
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => exportGraph('png')}>
            PNG
          </button>
        </div>
        {controls}
      </div>

      <div ref={stageRef} className={cn('well relative overflow-hidden', full ? 'min-h-0 flex-1' : stageClass)}>
        <svg
          ref={svgRef}
          role="group"
          aria-label={label}
          className={cn('block h-full w-full touch-none select-none', dragging ? 'cursor-grabbing' : 'cursor-grab')}
          onPointerDown={ev => {
            if ((ev.target as Element).closest('[data-node]')) return;
            dragRef.current = { x: ev.clientX, y: ev.clientY, t: { ...view } };
            (ev.currentTarget as SVGSVGElement).setPointerCapture(ev.pointerId);
            setDragging(true);
            moved.current = true;
          }}
          onPointerMove={ev => {
            const d = dragRef.current;
            if (!d) return;
            setT({ ...d.t, x: d.t.x + ev.clientX - d.x, y: d.t.y + ev.clientY - d.y });
          }}
          onPointerUp={() => {
            dragRef.current = null;
            setDragging(false);
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setDragging(false);
          }}
        >
          <g ref={viewRef} transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            <g fill="none" style={{ stroke: 'var(--line-2)' }} strokeWidth={1.3}>
              {layout.links.map(({ a, b }, i) => {
                // a link leaves after the parent's name (or under it, top to bottom), so it never runs through text
                const x1 = H ? a.px + a.lw + 8 : a.px,
                  y1 = H ? a.py : a.py + (a.d.r || 5) + 20,
                  x2 = H ? b.px - (b.d.r || 5) - 2 : b.px,
                  y2 = H ? b.py : b.py - (b.d.r || 5) - 2;
                const m = H ? (x1 + x2) / 2 : (y1 + y2) / 2;
                return <path key={i} d={H ? `M${x1},${y1}C${m},${y1} ${m},${y2} ${x2},${y2}` : `M${x1},${y1}C${x1},${m} ${x2},${m} ${x2},${y2}`} />;
              })}
            </g>
            <g>
              {layout.nodes.map(n => {
                const d = n.d,
                  r = d.r || 5,
                  kids = (d.children || []).length,
                  closed = kids > 0 && collapsed.has(d.id),
                  hit = isMatch(d);
                if (hit) matches++;
                return (
                  <g
                    key={d.id}
                    data-node=""
                    className="cursor-pointer outline-none [&:focus-visible>.ring]:opacity-100"
                    transform={`translate(${n.px},${n.py})`}
                    opacity={d.dim && !hit ? 0.3 : 1}
                    tabIndex={0}
                    role="button"
                    aria-label={d.label + (kids ? (closed ? ', closed' : ', open') : '')}
                    aria-expanded={kids ? !closed : undefined}
                    onClick={ev => {
                      ev.stopPropagation();
                      activate(d);
                    }}
                    onKeyDown={ev => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        activate(d);
                      }
                    }}
                  >
                    <circle className="ring opacity-0" r={r + 7} fill="none" style={{ stroke: 'var(--violet)' }} strokeWidth={2} />
                    {hit && <circle r={r + 6} fill="none" style={{ stroke: MATCH }} strokeWidth={3} />}
                    {selected === d.id && <circle r={r + 4} fill="none" style={{ stroke: 'var(--ink)' }} strokeWidth={1.5} strokeDasharray="3 2" />}
                    {d.shape === 'diamond' ? (
                      <rect x={-r} y={-r} width={r * 2} height={r * 2} transform="rotate(45)" style={{ fill: closed ? 'var(--tile)' : d.color, stroke: d.color }} strokeWidth={2} />
                    ) : (
                      <circle r={r} style={{ fill: closed ? 'var(--tile)' : d.color, stroke: d.color }} strokeWidth={closed ? 3 : 1.5} />
                    )}
                    <text
                      x={H ? r + 7 : 0}
                      y={H ? (n.sub ? 0 : 4) : r + 15}
                      textAnchor={H ? 'start' : 'middle'}
                      style={{ fill: 'var(--ink)' }}
                      fontSize={d.big ? 13.5 : 12}
                      fontWeight={d.bold ? 650 : 400}
                    >
                      {n.text}
                    </text>
                    {n.sub && (
                      <text x={r + 7} y={13} style={{ fill: 'var(--ink-3)' }} fontSize={10.5}>
                        {n.sub}
                      </text>
                    )}
                    <title>{[d.label, d.sub].filter(Boolean).join('\n')}</title>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {sel && (
          <div className="pop absolute right-3 top-3 w-[300px] max-w-[calc(100%-24px)] !p-4" role="dialog" aria-label="Details">
            <div className="mb-1 flex items-start gap-2">
              <span className="mt-1 inline-block h-3 w-3 flex-none rounded-full" style={{ background: sel.color }} />
              <strong className="min-w-0 flex-1 break-words text-[14px] leading-snug">{sel.label}</strong>
              <button className="btn btn-ghost btn-sm btn-icon -mr-1 -mt-1 flex-none" aria-label="Close the details" onClick={() => setSelected(null)}>
                <X size={14} />
              </button>
            </div>
            {sel.kind && <div className="t-label mb-2">{sel.kind}</div>}
            {!!sel.tip?.length && (
              <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
                {sel.tip
                  .filter(([, v]) => v != null && String(v).trim() !== '')
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-ink-3">{k}</dt>
                      <dd className="min-w-0 break-words">{v}</dd>
                    </div>
                  ))}
              </dl>
            )}
            <div className="flex flex-wrap gap-2">
              {(sel.actions || []).map(a => (
                <button key={a.label} className="btn btn-sm" onClick={a.onClick}>
                  {a.label}
                </button>
              ))}
              {!!(sel.children || []).length && (
                <button className="btn btn-outline btn-sm" onClick={() => toggle(sel)}>
                  {collapsed.has(sel.id) ? `Show ${countDesc(sel)} below it` : 'Hide what is below it'}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2.5 left-3 text-[11.5px] text-ink-3">
          {needle && !matches ? 'Nothing in the graph matches the search.' : `Click a dot to open or close it · drag to move · Ctrl + scroll to zoom · ${shown} shown`}
        </div>
      </div>

      {!!legend.length && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-2">
          {legend.map(l => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <i className={cn('inline-block h-2.5 w-2.5 flex-none', l.shape === 'diamond' ? 'rotate-45 rounded-[1px]' : 'rounded-full')} style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 flex-none rounded-full border-2 border-ink-3" />
            Closed branch (click to open)
          </span>
        </div>
      )}
    </div>
  );
}
