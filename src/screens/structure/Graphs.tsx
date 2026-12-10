// Site structure as tree graphs: the whole website (site pages and the blog plan under it), and the blog's
// categories with their sub-categories and posts. Both use the same tree graph as the Topical map.
import { useState } from 'react';
import { STATUSES } from '@/engine/constants.js';
import { perfIndex } from '@/engine/performance.js';
import { pageUrl } from '@/engine/seo.js';
import { MONEY_TYPES, PAGE_TYPE_COLORS, blogPosts, pageTypeOf, taxo } from '@/engine/site.js';
import { hostOf, nameOf, pathKey } from '@/engine/utils.js';
import { auditAll, type PageAudit } from '@/lib/insights';
import { S, allPages, current, useDerived, type PageEntry } from '@/store';
import { Check2, Select } from '@/ui/kit';
import TreeGraph, { type GNode, type LegendItem } from '@/ui/TreeGraph';
import { fmt } from '@/ui/viz';
import { STATUS_DOT } from '../map/TreeView';

const TYPES = PAGE_TYPE_COLORS as Record<string, string>;

function usePrefs<T extends object>(key: string, defaults: T) {
  const [prefs, set] = useState<T>(() => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') };
    } catch {
      return defaults;
    }
  });
  const update = (p: Partial<T>) => {
    const next = { ...prefs, ...p };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private window: the choice lasts until the page closes */
    }
  };
  return [prefs, update] as const;
}

const perfOf = (perf: any, p: any) => {
  const u = pageUrl(p);
  return u && perf?.a ? perf.a.pages.get(pathKey(u)) : null;
};

/** The website from the top: every site page by its parent, with each pillar of the blog plan as a branch. */
export function WebsiteGraph({ onOpen }: { onOpen: (id: string) => void }) {
  const [prefs, setPrefs] = usePrefs('seo-planner-site-graph', { color: 'kind' as 'kind' | 'status', blog: true, details: false });
  const audits = useDerived(() => auditAll());
  const perf = useDerived(() => perfIndex() as any);
  const { client, project } = current();

  const kids = new Map<any, PageAudit[]>();
  const tops: PageAudit[] = [];
  for (const a of audits) {
    const e = a.entry;
    if (!prefs.blog && e.type !== 'Site page') continue;
    if (e.parent) {
      if (!kids.has(e.parent)) kids.set(e.parent, []);
      kids.get(e.parent)!.push(a);
    } else tops.push(a);
  }

  const node = (a: PageAudit): GNode => {
    const e = a.entry,
      p = e.page,
      type = pageTypeOf(e),
      u = pageUrl(p),
      x = perfOf(perf, p),
      kw = (p.brief?.['Primary keyword'] || '').trim(),
      st = p.meta?.status || 'Idea';
    return {
      id: 'w:' + p.id,
      label: nameOf(p),
      kind: type + (e.type === 'Supporting topic' && e.depth ? ' · sub-page' : ''),
      color: prefs.color === 'status' ? STATUS_DOT[st] || 'var(--hatch-ink)' : TYPES[type] || TYPES.Other,
      r: type === 'Home' ? 10 : e.type === 'Pillar' ? 9 : MONEY_TYPES.has(type) || e.type === 'Cluster' ? 8 : 6,
      bold: type === 'Home' || MONEY_TYPES.has(type) || e.type === 'Pillar' || e.type === 'Cluster',
      big: e.type === 'Pillar',
      sub: [type, st, kw].filter(Boolean).join(' · '),
      search: kw + ' ' + (u || ''),
      tip: [
        ['Kind of page', type],
        ['Status', st],
        ['Main keyword', kw || '–'],
        ['Address', u || 'not set yet'],
        ['Brief', a.score + '%'],
        ['Clicks', x ? fmt(x.clicks) : ''],
        ['Avg. position', x && x.position !== '' ? Number(x.position).toFixed(1) : '']
      ],
      actions: [{ label: 'Open the page', onClick: () => onOpen(p.id) }],
      children: (kids.get(p) || []).map(node)
    };
  };

  // website pages first, then each pillar of the blog plan
  const site = tops.filter(a => a.entry.type === 'Site page'),
    pillars = tops.filter(a => a.entry.type !== 'Site page');
  const host = hostOf(S.map.brief?.['Site origin'] || client?.website || '');
  const data: GNode = {
    id: 'w:root',
    label: host || project.name || 'Website',
    kind: 'Website',
    color: 'var(--plum)',
    r: 11,
    bold: true,
    big: true,
    sub: `${audits.filter(a => a.entry.type === 'Site page').length} website pages · ${pillars.length} pillar${pillars.length === 1 ? '' : 's'}`,
    children: [...site, ...pillars].map(node)
  };
  // the blog plan starts closed, so the first view is the website's own pages
  const closed = pillars.map(a => 'w:' + a.entry.page.id);

  const shownTypes = new Map<string, number>();
  for (const a of audits) if (prefs.blog || a.entry.type === 'Site page') shownTypes.set(pageTypeOf(a.entry), (shownTypes.get(pageTypeOf(a.entry)) || 0) + 1);
  const legend: LegendItem[] =
    prefs.color === 'status'
      ? (STATUSES as string[]).map(s => ({ color: STATUS_DOT[s], label: s }))
      : [...shownTypes].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ color: TYPES[k] || TYPES.Other, label: `${k} (${n})` }));

  if (!audits.length) return null;
  return (
    <TreeGraph
      data={data}
      stateKey={'website:' + project.id}
      label="Website architecture graph"
      fileName="website-architecture"
      closed={closed}
      rowHeight={prefs.details ? 38 : 30}
      showSub={prefs.details}
      legend={legend}
      controls={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Select
            size="sm"
            ariaLabel="Colour the dots by"
            value={prefs.color}
            onChange={v => setPrefs({ color: v as 'kind' | 'status' })}
            options={[
              { value: 'kind', label: 'Colour: kind of page' },
              { value: 'status', label: 'Colour: status' }
            ]}
            className="!w-[190px]"
          />
          <Check2 checked={prefs.blog} onChange={v => setPrefs({ blog: v })} label="Blog plan" />
          <Check2 checked={prefs.details} onChange={v => setPrefs({ details: v })} label="Kind, status and keyword under names" />
        </div>
      }
    />
  );
}

const CATEGORY = TYPES['Category archive'],
  POST = TYPES['Blog post'],
  NONE = 'var(--hatch-ink)';

/** Blog → categories → sub-categories → posts, with the posts that have no category on their own branch. */
export function TaxonomyGraph({ onOpen }: { onOpen: (id: string) => void }) {
  const { project } = current();
  const T = taxo() as { base: string; categories: any[]; tags: any[] };
  const posts = blogPosts() as PageEntry[];
  const pages = allPages();
  const tagNames = (e: PageEntry) =>
    (e.page.meta.tags || [])
      .map((id: string) => T.tags.find(t => t.id === id)?.name)
      .filter(Boolean)
      .join(', ');
  const inCat = (c: any) => posts.filter(e => (e.page.meta.cats || []).includes(c.id));
  const postNode = (e: PageEntry, under: string, color = POST): GNode => ({
    id: 'p:' + under + ':' + e.page.id,
    label: nameOf(e.page),
    kind: 'Post',
    color,
    r: 5,
    search: tagNames(e),
    tip: [
      ['Status', e.page.meta.status || 'Idea'],
      ['Tags', tagNames(e) || 'none'],
      ['Address', pageUrl(e.page) || 'not set yet']
    ],
    actions: [{ label: 'Open the page', onClick: () => onOpen(e.page.id) }]
  });

  const seen = new Set<string>();
  const build = (c: any): GNode => {
    seen.add(c.id);
    const subs = T.categories.filter(x => x.parentId === c.id && !seen.has(x.id));
    const subPosts = new Set(subs.flatMap(s => inCat(s).map(e => e.page.id)));
    const n = inCat(c).length;
    const hub = c.pillarId ? pages.find(e => e.page.id === c.pillarId) : null;
    return {
      id: 'c:' + c.id,
      label: c.name || 'Untitled',
      kind: c.parentId ? 'Sub-category' : 'Category',
      color: CATEGORY,
      r: c.parentId ? 7 : 8,
      bold: true,
      sub: `${n} post${n === 1 ? '' : 's'} · ${hub ? 'hub: ' + nameOf(hub.page) : 'no hub page'}`,
      search: c.slug,
      tip: [
        ['Address', '/' + (c.slug || '')],
        ['Posts', n],
        ['Hub page', hub ? nameOf(hub.page) : 'none'],
        ['Main keyword', c.keyword || '–']
      ],
      actions: hub ? [{ label: 'Open the hub page', onClick: () => onOpen(hub.page.id) }] : [],
      children: [...subs.map(build), ...inCat(c).filter(e => !subPosts.has(e.page.id)).map(e => postNode(e, c.id))]
    };
  };

  const loose = posts.filter(e => !(e.page.meta.cats || []).length);
  const data: GNode = {
    id: 'root',
    label: 'Blog',
    kind: 'Blog',
    color: 'var(--plum)',
    r: 10,
    big: true,
    bold: true,
    sub: T.base,
    tip: [
      ['Posts', posts.length],
      ['Categories', T.categories.length],
      ['Tags', T.tags.length],
      ['Address pattern', T.base]
    ],
    children: [
      ...T.categories.filter(c => !c.parentId || !T.categories.some(x => x.id === c.parentId)).map(build),
      ...(loose.length
        ? [{ id: 'c:__none', label: 'No category yet', kind: 'Posts without a category', color: NONE, r: 7, bold: true, sub: `${loose.length} post${loose.length === 1 ? '' : 's'}`, children: loose.map(e => postNode(e, '__none', NONE)) }]
        : [])
    ]
  };

  const legend: LegendItem[] = [
    { color: CATEGORY, label: 'Category' },
    { color: POST, label: 'Post' },
    ...(loose.length ? [{ color: NONE, label: 'Post without a category' }] : [])
  ];

  return <TreeGraph data={data} stateKey={'taxonomy:' + project.id} label="Blog taxonomy graph" fileName="blog-taxonomy" rowHeight={30} legend={legend} />;
}
