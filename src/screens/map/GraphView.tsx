// The map as a tree graph, read like a crawler's site tree: pillar → clusters → topics → sub-pages, with the
// keywords as leaves when asked. Colour by status, brief score or kind of page.
import { useState } from 'react';
import { STATUSES } from '@/engine/constants.js';
import { keywordMapping } from '@/engine/outline.js';
import { perfIndex } from '@/engine/performance.js';
import { pageUrl } from '@/engine/seo.js';
import { PAGE_TYPE_COLORS, pageTypeOf } from '@/engine/site.js';
import { filledRows, level, nameOf, normalize, pathKey } from '@/engine/utils.js';
import { current, useDerived } from '@/store';
import { Check2, Select } from '@/ui/kit';
import TreeGraph, { type GNode, type LegendItem } from '@/ui/TreeGraph';
import { fmt } from '@/ui/viz';
import type { MapRow } from '../MapScreen';
import { STATUS_DOT } from './TreeView';

type ColorBy = 'status' | 'score' | 'kind';
interface Prefs {
  color: ColorBy;
  keywords: boolean;
  size: boolean;
  site: boolean;
  details: boolean;
}
const DEFAULTS: Prefs = { color: 'status', keywords: false, size: false, site: false, details: false };
const PREFS_KEY = 'seo-planner-map-graph';
const readPrefs = (): Prefs => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
};
const SCORE_COLOR = { good: 'var(--rag-green)', ok: 'var(--rag-amber)', low: 'var(--rag-red)' } as Record<string, string>;
const KEYWORD_COLOR = 'var(--ink-3)';
const TYPES = PAGE_TYPE_COLORS as Record<string, string>;

export default function GraphView({ rows, match, onOpen }: { rows: MapRow[]; match: (r: MapRow) => boolean; onOpen: (id: string) => void }) {
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const setPrefs = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p };
    setPrefsState(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* private window: the choice lasts until the page closes */
    }
  };
  const perf = useDerived(() => perfIndex() as any);
  const { project } = current();
  const filtering = rows.some(r => !match(r));

  const colorOf = (r: MapRow) =>
    prefs.color === 'score' ? SCORE_COLOR[level(r.score)] : prefs.color === 'kind' ? TYPES[pageTypeOf(r.e)] || TYPES.Other : STATUS_DOT[r.status] || 'var(--hatch-ink)';

  // a page's children: the pages whose parent it is, in map order
  const kids = new Map<any, MapRow[]>();
  for (const r of rows)
    if (r.e.parent) {
      if (!kids.has(r.e.parent)) kids.set(r.e.parent, []);
      kids.get(r.e.parent)!.push(r);
    }

  const node = (r: MapRow): GNode => {
    const p = r.e.page,
      vol = r.volume;
    const base = r.e.type === 'Pillar' ? 10 : r.e.type === 'Cluster' ? 8 : 6;
    const u = pageUrl(p),
      x = u && perf.a ? perf.a.pages.get(pathKey(u)) : null;
    const km = prefs.keywords ? keywordMapping(p) : [];
    const leaves: GNode[] = prefs.keywords
      ? filledRows(p, 'keywords').map((row: string[], i: number) => {
          const main = !!r.kw && normalize(row[0]) === normalize(r.kw),
            m = km.find((y: any) => normalize(y.kw) === normalize(row[0]));
          return {
            id: p.id + ':kw:' + i,
            label: (main ? '★ ' : '') + row[0].trim() + (Number(row[1]) ? ' · ' + fmt(Number(row[1])) : ''),
            kind: main ? 'Main keyword' : 'Keyword',
            shape: 'diamond' as const,
            r: main ? 5 : 4,
            bold: main,
            color: KEYWORD_COLOR,
            search: row[0],
            tip: [
              ['Keyword', row[0]],
              ['Monthly searches', row[1] ? fmt(Number(row[1])) : '–'],
              ['Intent', row[2]],
              ['Page', nameOf(p)],
              ['Under heading', m?.node ? `H${m.lvl}: ${m.node.heading || 'Untitled'}` : 'Not placed yet']
            ],
            actions: [{ label: 'Open the page', onClick: () => onOpen(p.id) }]
          };
        })
      : [];
    return {
      id: p.id,
      label: r.name,
      kind: r.e.type === 'Supporting topic' ? (r.e.depth ? 'Sub-page' : 'Topic') + ' · ' + pageTypeOf(r.e) : r.e.type === 'Site page' ? pageTypeOf(r.e) : r.e.type,
      color: colorOf(r),
      r: prefs.size ? Math.min(18, 4 + Math.sqrt(vol) / 6) : base,
      bold: r.e.type !== 'Supporting topic' && r.e.type !== 'Site page',
      big: r.e.type === 'Pillar',
      dim: filtering && !match(r),
      sub: [r.kw ? 'kw: ' + r.kw : 'no main keyword', vol ? fmt(vol) + '/mo' : '', r.score + '% brief', r.status].filter(Boolean).join(' · '),
      search: r.kw + ' ' + filledRows(p, 'keywords').map((k: string[]) => k[0]).join(' '),
      tip: [
        ['Main keyword', r.kw || '–'],
        ['Monthly searches', vol ? fmt(vol) : '–'],
        ['Intent', r.intent],
        ['Kind of page', pageTypeOf(r.e)],
        ['Status', r.status],
        ['Priority', r.priority],
        ['Brief', r.score + '%'],
        ['Address', u],
        ['Clicks', x ? fmt(x.clicks) : ''],
        ['Avg. position', x && x.position !== '' ? Number(x.position).toFixed(1) : ''],
        ['Keywords', filledRows(p, 'keywords').length],
        ['Questions', filledRows(p, 'questions').length],
        ['Internal links', filledRows(p, 'links').length],
        ['Writer', r.owner],
        ['Due', r.due]
      ],
      actions: [{ label: 'Open the page', onClick: () => onOpen(p.id) }],
      children: [...(kids.get(p) || []).map(node), ...leaves]
    };
  };

  const pillars = rows.filter(r => r.e.type === 'Pillar').map(node);
  const site = prefs.site ? rows.filter(r => r.e.type === 'Site page' && !r.e.parent).map(node) : [];
  const many = pillars.length > 1 || site.length > 0;
  const data: GNode = many
    ? {
        id: '__project',
        label: project.name,
        kind: 'Project',
        color: 'var(--plum)',
        r: 11,
        big: true,
        bold: true,
        sub: `${pillars.length} pillar${pillars.length === 1 ? '' : 's'}${site.length ? ' · website pages' : ''}`,
        children: [
          ...pillars,
          ...(site.length ? [{ id: '__site', label: 'Website pages', kind: 'Pages outside the clusters', color: TYPES.Home, r: 9, bold: true, children: site }] : [])
        ]
      }
    : pillars[0] || { id: '__empty', label: 'No pages yet', color: 'var(--hatch-ink)' };

  const legend: LegendItem[] =
    prefs.color === 'score'
      ? [
          { color: SCORE_COLOR.good, label: 'Brief 80% or more' },
          { color: SCORE_COLOR.ok, label: 'Brief 50–79%' },
          { color: SCORE_COLOR.low, label: 'Brief under 50%' }
        ]
      : prefs.color === 'kind'
        ? [...new Set(rows.filter(r => prefs.site || r.e.type !== 'Site page').map(r => pageTypeOf(r.e)))].map(k => ({ color: TYPES[k] || TYPES.Other, label: k }))
        : (STATUSES as string[]).map(s => ({ color: STATUS_DOT[s], label: s }));
  if (prefs.keywords) legend.push({ color: KEYWORD_COLOR, label: 'Keyword (★ the main one)', shape: 'diamond' });

  return (
    <section className="tile">
      <TreeGraph
        data={data}
        stateKey={'map:' + project.id}
        label="Topical map graph"
        fileName="topical-map-graph"
        rowHeight={prefs.details ? 38 : 28}
        showSub={prefs.details}
        legend={legend}
        controls={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Select
              size="sm"
              ariaLabel="Colour the dots by"
              value={prefs.color}
              onChange={v => setPrefs({ color: v as ColorBy })}
              options={[
                { value: 'status', label: 'Colour: status' },
                { value: 'score', label: 'Colour: brief score' },
                { value: 'kind', label: 'Colour: kind of page' }
              ]}
              className="!w-[190px]"
            />
            <Check2 checked={prefs.keywords} onChange={v => setPrefs({ keywords: v })} label="Keywords" />
            <Check2 checked={prefs.size} onChange={v => setPrefs({ size: v })} label="Size by searches" />
            <Check2 checked={prefs.site} onChange={v => setPrefs({ site: v })} label="Website pages" />
            <Check2 checked={prefs.details} onChange={v => setPrefs({ details: v })} label="Keyword and status under names" />
          </div>
        }
      />
    </section>
  );
}
