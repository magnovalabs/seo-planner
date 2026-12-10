// The whole website as a tree: home, service and location pages, the blog, its categories and tags.
// Pages can be typed in, started from a template, or read straight from the WordPress site.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CloudArrowDown, DotsThree, DownloadSimple, Graph, ListBullets, MagicWand, Plus, Tag, Trash, TreeStructure } from '@phosphor-icons/react';
import { download, toast, wsDestructive } from '@/engine/host.js';
import { pageUrl } from '@/engine/seo.js';
import { PAGE_TYPES, SCHEMA_BY_TYPE, SITE_TEMPLATES, applyTemplate, applyUrlPattern, blogPosts, catPath, categoriesFromClusters, classifyUrl, ensureTag, newSitePage, postsIn, postsTagged, suggestForPost, taxo, taxonomyCsv, taxonomyIssues } from '@/engine/site.js';
import { nameOf, pathKey, slugify, uid } from '@/engine/utils.js';
import { removePage } from '@/lib/mapOps';
import { wpList, wpReady, type WpConnection } from '@/lib/wordpress';
import { S, allPages, commit, projectExtras, useEngine, type PageEntry } from '@/store';
import { Dialog, Empty, Field, Menu, PageHead, Seg, Select, StatTile, StatusChip, TabBar, Tile, askText, cn } from '@/ui/kit';
import { TaxonomyGraph, WebsiteGraph } from './structure/Graphs';

type Tab = 'pages' | 'taxonomy';

export default function Structure() {
  useEngine();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') === 'taxonomy' ? 'taxonomy' : 'pages') as Tab;
  const pageView = params.get('view') === 'graph' ? 'graph' : 'list';
  const openPage = (id: string) => nav('/page/' + encodeURIComponent(id));
  const [adding, setAdding] = useState<{ parentId: string } | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('Main page');
  const [moving, setMoving] = useState<any>(null);
  const [moveTo, setMoveTo] = useState('');
  const [busy, setBusy] = useState('');

  const site: any[] = (S.map.sitePages ||= []);
  const all = allPages();
  const entryOf = (p: any) => all.find(e => e.page === p)!;
  const kids = (id: string) => site.filter(x => (x.parentId || '') === id);
  const wp = projectExtras().wp as WpConnection;
  const origin = (S.map.brief?.['Site origin'] || '').replace(/\/+$/, '');

  const add = () => {
    if (!name.trim() || !adding) return;
    const p: any = newSitePage(name.trim(), type, adding.parentId);
    p.brief['URL slug'] = type === 'Home' ? '' : slugify(name, false);
    p.brief['Schema type'] = (SCHEMA_BY_TYPE as any)[type] || '';
    const parent = site.find(x => x.id === adding.parentId);
    if (parent) p.brief['Parent path'] = [parent.brief['Parent path'], parent.brief['URL slug']].filter(Boolean).join('/').replace(/^\/+/, '');
    site.push(p);
    commit();
    setName('');
    setAdding(null);
  };
  const descendants = (p: any): any[] => kids(p.id).flatMap(c => [c, ...descendants(c)]);
  const readWordPress = async () => {
    setBusy('Reading WordPress…');
    try {
      const items = [...(await wpList(wp, 'pages', (d, t) => setBusy(`Reading pages… ${d} of ${t || d}`))), ...(await wpList(wp, 'posts', (d, t) => setBusy(`Reading posts… ${d} of ${t || d}`)))];
      const have = new Map(all.map(e => [pathKey(pageUrl(e.page) || ''), e]));
      let added = 0,
        linked = 0;
      for (const it of items) {
        const key = pathKey(it.link);
        const hit = (key && have.get(key)) || all.find(e => e.page.meta?.wp?.id === it.id && e.page.meta?.wp?.type === it.type);
        const stamp = { id: it.id, type: it.type, link: it.link, editLink: `${String(wp.url).replace(/\/+$/, '')}/wp-admin/post.php?post=${it.id}&action=edit`, status: it.status, at: it.modified, site: wp.url };
        if (hit) {
          if (!hit.page.meta.wp) linked++;
          hit.page.meta.wp = stamp;
          continue;
        }
        const seg = key.split('/').filter(Boolean);
        const p: any = newSitePage(it.title || it.slug, it.type === 'posts' ? 'Blog post' : classifyUrl(key, it.title));
        p.brief['Parent path'] = seg.slice(0, -1).join('/');
        p.brief['URL slug'] = seg[seg.length - 1] || '';
        if (it.excerpt) p.brief['Meta description'] = it.excerpt.slice(0, 300);
        p.meta.status = it.status === 'publish' ? 'Published' : 'Writing';
        p.meta.updated = it.modified;
        p.meta.source = 'WordPress';
        p.meta.wp = stamp;
        site.push(p);
        added++;
      }
      if (!origin && wp.url) (S.map.brief ||= {})['Site origin'] = String(wp.url).replace(/\/+$/, '');
      commit();
      toast(`${items.length} posts and pages read from WordPress: ${added} added to the plan, ${linked} matched to pages already here.`);
    } catch (e: any) {
      toast(e.message || 'WordPress could not be read.');
    } finally {
      setBusy('');
    }
  };

  const node = (p: any, depth: number): React.ReactNode => {
    const e = entryOf(p);
    const url = pageUrl(p);
    return (
      <div key={p.id}>
        <div className="group flex items-center gap-3 border-t border-line py-2" style={{ paddingLeft: depth * 22 }}>
          <span className="chip flex-none !text-[11px]">{p.meta.pageType || 'Other'}</span>
          <div className="min-w-0 flex-1">
            <Link to={'/page/' + encodeURIComponent(p.id)} className="block truncate text-[14px] font-medium hover:text-link hover:underline">
              {nameOf(p)}
            </Link>
            <div className="t-meta truncate">{url || 'no address yet'}</div>
          </div>
          {p.meta.wp && <span className="chip chip-info hidden sm:inline-flex">WordPress</span>}
          <StatusChip status={p.meta.status} />
          <Menu
            trigger={
              <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Actions for ${nameOf(p)}`}>
                <DotsThree size={17} weight="bold" />
              </button>
            }
            items={[
              { label: 'Add a page under this one', icon: <Plus size={15} />, onSelect: () => setAdding({ parentId: p.id }) },
              {
                label: 'Move under another page',
                icon: <TreeStructure size={15} />,
                onSelect: () => {
                  setMoving(p);
                  setMoveTo(p.parentId || '');
                }
              },
              'sep',
              { label: 'Remove', icon: <Trash size={15} />, danger: true, onSelect: () => e && removePage(e) }
            ]}
          />
        </div>
        {kids(p.id).map(c => node(c, depth + 1))}
      </div>
    );
  };

  // taxonomy
  const T = taxo() as { base: string; categories: any[]; tags: any[] };
  const posts = blogPosts() as PageEntry[];
  const issues = taxonomyIssues() as { level: string; text: string }[];
  const uncategorised = posts.filter(e => !(e.page.meta.cats || []).length);

  return (
    <div>
      <PageHead
        title="Site structure"
        lead="Every page of the website in one tree, so nothing is orphaned and every service has a place. The blog's pillar, clusters and topics live in the Topical map."
        actions={
          tab === 'pages' ? (
            <>
              {wpReady(wp) && (
                <button className="btn btn-outline" disabled={!!busy} onClick={readWordPress}>
                  <CloudArrowDown size={16} /> {busy || 'Read pages from WordPress'}
                </button>
              )}
              <Menu
                trigger={
                  <button className="btn btn-outline">
                    <MagicWand size={16} /> Start from a template
                  </button>
                }
                items={[
                  { heading: 'Adds the usual pages for this kind of site' },
                  ...Object.keys(SITE_TEMPLATES as object).map(k => ({
                    label: k,
                    onSelect: () => {
                      const n = applyTemplate(k) as number;
                      commit();
                      toast(n ? `${n} page${n === 1 ? '' : 's'} added from the “${k}” template.` : 'Those pages are already in the tree.');
                    }
                  }))
                ]}
              />
              <button className="btn" onClick={() => setAdding({ parentId: '' })}>
                <Plus size={16} /> Add a page
              </button>
            </>
          ) : (
            <button className="btn btn-outline" onClick={() => download('categories-and-tags.csv', taxonomyCsv(), 'text/csv')}>
              <DownloadSimple size={16} /> Export CSV
            </button>
          )
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Website pages" value={site.length} note={`${site.filter(p => p.meta.status === 'Published').length} published`} info="Pages outside the blog plan: home, services, locations, about, contact, legal." />
        <StatTile label="Blog plan" value={all.length - site.length} note="pillar, clusters and topics" info="Pages kept in the Topical map." onOpen={() => nav('/map')} />
        <StatTile label="Categories" value={T.categories.length} note={`${uncategorised.length} post${uncategorised.length === 1 ? '' : 's'} without one`} info="Blog categories. Each post should sit in exactly one main category." />
        <StatTile label="Tags" value={T.tags.length} note={`${T.tags.filter(t => (postsTagged(t) as any[]).length < 2).length} used on fewer than two posts`} info="Blog tags. Two to five per post is plenty; a tag used on one post only is not worth having." />
      </div>

      <div className="mb-4 overflow-x-auto">
        <TabBar
          value={tab}
          onChange={v => setParams(v === 'pages' ? {} : { tab: v }, { replace: true })}
          tabs={[
            { id: 'pages', label: 'Pages', icon: <TreeStructure size={15} />, count: site.length },
            { id: 'taxonomy', label: 'Categories & tags', icon: <Tag size={15} />, count: T.categories.length + T.tags.length }
          ]}
        />
      </div>

      {tab === 'pages' && (
        <>
          <div className="mb-3">
            <Seg
              value={pageView}
              onChange={v => setParams(v === 'list' ? {} : { view: v }, { replace: true })}
              ariaLabel="How to show the pages"
              options={[
                { value: 'list', label: 'List', icon: <ListBullets size={15} /> },
                { value: 'graph', label: 'Graph', icon: <Graph size={15} /> }
              ]}
            />
          </div>
          {pageView === 'graph' ? (
            <section className="tile">
              <WebsiteGraph onOpen={openPage} />
            </section>
          ) : (
            <section className="tile">
              {site.length ? (
                <div className="[&>div:first-child>div:first-child]:border-t-0">{kids('').map(p => node(p, 0))}</div>
              ) : (
                <Empty
                  icon={<TreeStructure size={22} />}
                  title="No website pages yet"
                  text={wpReady(wp) ? 'Read the pages from WordPress, start from a template, or add pages one by one.' : 'Start from a template for your kind of site, or add pages one by one. Connect WordPress in Settings to read the existing pages in.'}
                />
              )}
            </section>
          )}
        </>
      )}

      {tab === 'taxonomy' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Tile
            title="Categories"
            info="The main sections of the blog. Making them from the clusters keeps one category per cluster, with the cluster page as its hub."
            action={
              <>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    const n = categoriesFromClusters() as number;
                    commit();
                    toast(n ? `${n} categor${n === 1 ? 'y' : 'ies'} made from the clusters.` : 'Every cluster already has its category.');
                  }}
                >
                  <MagicWand size={13} /> Make from the clusters
                </button>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const v = await askText({ title: 'New category', label: 'Category name', okLabel: 'Add' });
                    if (!v) return;
                    T.categories.push({ id: uid(), name: v.trim(), slug: slugify(v, false), parentId: '' });
                    commit();
                  }}
                >
                  <Plus size={13} /> Add
                </button>
              </>
            }
          >
            {T.categories.length ? (
              <div className="flex flex-col">
                {T.categories.map(c => (
                  <div key={c.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">{catPath(c)}</div>
                      <div className="t-meta truncate">/{c.slug}</div>
                    </div>
                    <span className={cn('chip', !(postsIn(c) as any[]).length && 'chip-warn')}>
                      {(postsIn(c) as any[]).length} post{(postsIn(c) as any[]).length === 1 ? '' : 's'}
                    </span>
                    <button
                      className="btn btn-ghost btn-sm btn-icon"
                      aria-label={`Remove ${c.name}`}
                      onClick={() =>
                        wsDestructive(`Category “${c.name}” removed`, () => {
                          const T2 = taxo() as any;
                          T2.categories = T2.categories.filter((x: any) => x.id !== c.id);
                          for (const e of allPages()) if (e.page.meta.cats) e.page.meta.cats = e.page.meta.cats.filter((id: string) => id !== c.id);
                        })
                      }
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No categories yet.</div>
            )}
          </Tile>

          <Tile
            title="Tags"
            action={
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const v = await askText({ title: 'New tags', label: 'One tag, or several separated by commas', okLabel: 'Add' });
                  if (!v) return;
                  v.split(',').map(x => x.trim()).filter(Boolean).forEach(x => ensureTag(x));
                  commit();
                }}
              >
                <Plus size={13} /> Add
              </button>
            }
          >
            {T.tags.length ? (
              <div className="flex flex-wrap gap-2">
                {T.tags.map(t => (
                  <span key={t.id} className="chip !h-[30px] gap-1.5">
                    {t.name} <span className="text-ink-3">{(postsTagged(t) as any[]).length}</span>
                    <button
                      aria-label={`Remove the tag ${t.name}`}
                      className="text-ink-3 hover:text-ink"
                      onClick={() =>
                        wsDestructive(`Tag “${t.name}” removed`, () => {
                          const T2 = taxo() as any;
                          T2.tags = T2.tags.filter((x: any) => x.id !== t.id);
                          for (const e of allPages()) if (e.page.meta.tags) e.page.meta.tags = e.page.meta.tags.filter((id: string) => id !== t.id);
                        })
                      }
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No tags yet.</div>
            )}
          </Tile>

          <Tile
            title="Which category each post sits in"
            className="lg:col-span-2"
            info="One main category per post. “Suggest” fills the empty ones from the cluster each post belongs to."
            action={
              <button
                className="btn btn-outline btn-sm"
                disabled={!T.categories.length}
                onClick={() => {
                  let n = 0;
                  for (const e of posts) {
                    if ((e.page.meta.cats || []).length) continue;
                    const s = suggestForPost(e) as any;
                    if (s.cat) {
                      e.page.meta.cats = [s.cat.id];
                      n++;
                    }
                    if (s.tags.length && !(e.page.meta.tags || []).length) e.page.meta.tags = s.tags.map((t: any) => t.id);
                  }
                  commit();
                  toast(n ? `${n} post${n === 1 ? '' : 's'} put into a category.` : 'No post without a category could be matched.');
                }}
              >
                <MagicWand size={13} /> Suggest for the empty ones
              </button>
            }
          >
            <div className="mb-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <Field label="Address pattern for posts" info="%category% becomes the post's main category, %postname% the post's own slug. /blog/%postname% keeps every post directly under /blog.">
                <input
                  className="input font-mono !text-[13px]"
                  value={T.base}
                  onChange={e => {
                    T.base = e.target.value;
                    commit();
                  }}
                />
              </Field>
              <button
                className="btn btn-outline"
                onClick={() => {
                  const n = applyUrlPattern() as number;
                  commit();
                  toast(`Address folder set on ${n} post${n === 1 ? '' : 's'}.`);
                }}
              >
                Apply to every post
              </button>
            </div>
            {posts.length ? (
              <div className="table-wrap" style={{ maxHeight: 420 }}>
                <table className="data">
                  <thead>
                    <tr>
                      <th>Post</th>
                      <th style={{ width: 280 }}>Main category</th>
                      <th>Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posts.map(e => (
                      <tr key={e.page.id}>
                        <td>
                          <Link to={'/page/' + encodeURIComponent(e.page.id)} className="font-medium hover:text-link hover:underline">
                            {nameOf(e.page)}
                          </Link>
                        </td>
                        <td className="!py-1">
                          <Select
                            bare
                            size="sm"
                            ariaLabel="Main category"
                            value={(e.page.meta.cats || [])[0] || ''}
                            placeholder="None"
                            options={[{ value: '', label: 'None' }, ...T.categories.map(c => ({ value: c.id, label: catPath(c) }))]}
                            onChange={v => {
                              e.page.meta.cats = v ? [v, ...(e.page.meta.cats || []).slice(1).filter((x: string) => x !== v)] : [];
                              commit();
                            }}
                          />
                        </td>
                        <td className="text-ink-2">
                          {(e.page.meta.tags || [])
                            .map((id: string) => T.tags.find(t => t.id === id)?.name)
                            .filter(Boolean)
                            .join(', ') || <span className="text-ink-3">–</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">No blog posts in the plan yet.</div>
            )}
            {issues.length > 0 && (
              <div className="mt-5 flex flex-col gap-1.5">
                <div className="t-label mb-1">What to fix</div>
                {issues.map((i, n) => (
                  <div key={n} className="flex items-start gap-2 text-[13px]">
                    <span className={cn('chip flex-none', i.level === 'error' ? 'chip-bad' : i.level === 'warn' ? 'chip-warn' : '')}>{i.level === 'error' ? 'Serious' : i.level === 'warn' ? 'Worth fixing' : 'Note'}</span>
                    <span className="pt-0.5 text-ink-2">{i.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Tile>

          <Tile title="Taxonomy graph" className="lg:col-span-2" info="The blog's categories, their sub-categories and the posts in each, as a tree. Posts without a category sit on a branch of their own.">
            <TaxonomyGraph onOpen={openPage} />
          </Tile>
        </div>
      )}

      <Dialog
        open={!!adding}
        onOpenChange={o => !o && setAdding(null)}
        title="Add a page"
        description={adding?.parentId ? `Under “${nameOf(site.find(x => x.id === adding.parentId) || {})}”` : 'At the top level of the site'}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setAdding(null)}>
              Cancel
            </button>
            <button className="btn" disabled={!name.trim()} onClick={add}>
              Add the page
            </button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Page name">
            <input className="input" autoFocus value={name} placeholder="e.g. Teeth whitening" onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
          </Field>
          <Field label="Kind of page" info="Sets the default schema type and how the audit judges the page.">
            <Select value={type} onChange={setType} options={(PAGE_TYPES as string[]).filter(t => !/Pillar|Cluster/.test(t))} />
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={!!moving}
        onOpenChange={o => !o && setMoving(null)}
        title={`Move “${moving ? nameOf(moving) : ''}”`}
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setMoving(null)}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={() => {
                moving.parentId = moveTo;
                commit();
                setMoving(null);
              }}
            >
              Move
            </button>
          </>
        }
      >
        <Field label="New parent page">
          <Select value={moveTo} onChange={setMoveTo} placeholder="Top level" options={[{ value: '', label: 'Top level' }, ...site.filter(x => moving && x !== moving && !descendants(moving).includes(x)).map(x => ({ value: x.id, label: nameOf(x) }))]} />
        </Field>
      </Dialog>
    </div>
  );
}
