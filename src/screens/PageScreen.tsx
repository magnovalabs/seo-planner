// One page of the plan, from brief to published: six tabs over the same page.
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, DotsThree, FileText, LinkSimple, PaperPlaneTilt, PencilSimple, Sparkle, Trash, UsersThree, ListBullets } from '@phosphor-icons/react';
import { PRIORITIES, STATUSES } from '@/engine/constants.js';
import { nameOf, rawName } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { JOBS } from '@/features/claudeJobs';
import { PAGE_TYPES, pageTypeOf } from '@/engine/site.js';
import { canRemove, removePage, renamePage, setMeta, writersOf } from '@/lib/mapOps';
import { allPages, findPage, useEngine } from '@/store';
import { DateField, Empty, Field, Menu, Select, TabBar, askText, confirmDialog } from '@/ui/kit';
import BriefTab from './page/BriefTab';
import WriteTab from './page/WriteTab';
import EntitiesTab from './page/EntitiesTab';
import LinksTab from './page/LinksTab';
import CompetitorsTab from './page/CompetitorsTab';
import PublishTab from './page/PublishTab';

type Tab = 'brief' | 'write' | 'entities' | 'links' | 'competitors' | 'publish';
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'brief', label: 'Brief', icon: <FileText size={15} /> },
  { id: 'write', label: 'Write', icon: <PencilSimple size={15} /> },
  { id: 'entities', label: 'Entities', icon: <ListBullets size={15} /> },
  { id: 'links', label: 'Links', icon: <LinkSimple size={15} /> },
  { id: 'competitors', label: 'Competitors', icon: <UsersThree size={15} /> },
  { id: 'publish', label: 'Publish', icon: <PaperPlaneTilt size={15} /> }
];
const NEW_WRITER = '__new';

export default function PageScreen() {
  useEngine();
  const nav = useNavigate();
  const { id = '', tab: rawTab } = useParams();
  const e = findPage(decodeURIComponent(id));
  const tab = (TABS.some(t => t.id === rawTab) ? rawTab : 'brief') as Tab;

  if (!e)
    return (
      <section className="tile">
        <Empty
          icon={<FileText size={22} />}
          title="This page is not in the project"
          text="It may have been removed, or it belongs to another project."
          action={
            <Link className="btn" to="/map">
              Back to the topical map
            </Link>
          }
        />
      </section>
    );

  const p = e.page;
  const base = '/page/' + encodeURIComponent(p.id);
  const writers = writersOf(allPages());
  const kind = p.meta?.pageType || (e.type === 'Supporting topic' ? (e.depth ? 'Sub-page' : 'Topic') : e.type);
  // what the page counts as when no kind is set; choosing it again clears the setting
  const fallbackKind = pageTypeOf({ ...e, page: { ...p, meta: { ...p.meta, pageType: '' } } });
  const counts: Partial<Record<Tab, number>> = { entities: (p.semantic?.entities || []).length, competitors: (p.competitors?.items || []).length };

  const rename = async () => {
    const name = await askText({ title: 'Rename this page', label: 'Page name', initial: rawName(p), okLabel: 'Rename' });
    if (name) renamePage(p, name);
  };
  const remove = async () => {
    const text =
      e.type === 'Pillar'
        ? 'The pillar, its clusters and every page in them are removed. You can undo this right after.'
        : e.type === 'Cluster'
          ? 'The cluster and every topic in it are removed. You can undo this right after.'
          : 'The page, its brief and its draft are removed. Pages under it move up one level. You can undo this right after.';
    if (!(await confirmDialog({ title: `Remove “${nameOf(p)}”?`, text, okLabel: 'Remove', danger: true }))) return;
    removePage(e);
    nav('/map');
  };
  const pickWriter = async (v: string) => {
    if (v !== NEW_WRITER) return setMeta(p, 'owner', v);
    const name = await askText({ title: 'Add a writer', label: 'Name', placeholder: 'e.g. Priya', okLabel: 'Assign' });
    if (name) setMeta(p, 'owner', name.trim());
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-3">
        <Link to="/map" className="inline-flex items-center gap-1 font-medium text-ink-2 hover:text-ink">
          <ArrowLeft size={14} /> Topical map
        </Link>
        {e.chain.slice(0, -1).map((x: any) => (
          <span key={x.id} className="inline-flex items-center gap-2">
            <span>/</span>
            <Link to={'/page/' + encodeURIComponent(x.id)} className="max-w-[220px] truncate hover:text-ink hover:underline">
              {nameOf(x)}
            </Link>
          </span>
        ))}
      </div>

      <header className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="t-label mb-1.5">{kind}</div>
          <h1 className="t-page flex items-center gap-2">
            <span className="min-w-0 break-words">{nameOf(p)}</span>
            <button className="btn btn-ghost btn-sm btn-icon flex-none" aria-label="Rename this page" onClick={rename}>
              <PencilSimple size={15} />
            </button>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Menu
            trigger={
              <button className="btn btn-soft">
                <Sparkle size={16} /> Ask Claude
              </button>
            }
            items={[{ heading: 'Jobs for this page' }, ...JOBS.filter(j => j.needsPage).map(j => ({ label: j.label, onSelect: () => openClaudeDesk(j.id, p.id) }))]}
          />
          <Menu
            trigger={
              <button className="btn btn-outline btn-icon" aria-label="More actions for this page">
                <DotsThree size={18} weight="bold" />
              </button>
            }
            items={[
              { label: 'Rename', icon: <PencilSimple size={15} />, onSelect: rename },
              ...(canRemove(e) ? ['sep' as const, { label: 'Remove this page', icon: <Trash size={15} />, danger: true, onSelect: remove }] : [])
            ]}
          />
        </div>
      </header>

      <section className="tile mb-4 !py-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Kind of page">
            <Select
              ariaLabel="Kind of page"
              value={p.meta.pageType || fallbackKind}
              options={(PAGE_TYPES as string[]).map(k => ({ value: k, label: k === fallbackKind ? `${k} (default)` : k }))}
              onChange={v => setMeta(p, 'pageType', v === fallbackKind && e.type !== 'Site page' ? '' : v)}
            />
          </Field>
          <Field label="Status">
            <Select value={p.meta.status || 'Idea'} options={STATUSES as string[]} onChange={v => setMeta(p, 'status', v)} />
          </Field>
          <Field label="Priority">
            <Select value={p.meta.priority || ''} placeholder="Not set" options={[{ value: '', label: 'Not set' }, ...(PRIORITIES as string[])]} onChange={v => setMeta(p, 'priority', v)} />
          </Field>
          <Field label="Writer">
            <Select
              value={(p.meta.owner || '').trim()}
              placeholder="No writer yet"
              options={[{ value: '', label: 'No writer yet' }, ...writers.map(w => ({ value: w, label: w })), { value: NEW_WRITER, label: 'Add a writer…' }]}
              onChange={pickWriter}
            />
          </Field>
          <Field label="Due date">
            <DateField value={p.meta.due || ''} onChange={v => setMeta(p, 'due', v)} ariaLabel="Due date" />
          </Field>
        </div>
      </section>

      <div className="mb-4 overflow-x-auto">
        <TabBar value={tab} onChange={t => nav(t === 'brief' ? base : `${base}/${t}`, { replace: true })} tabs={TABS.map(t => ({ ...t, count: counts[t.id] || undefined }))} />
      </div>

      {/* keyed by page, so a tab never keeps the last page's local state */}
      {tab === 'brief' && <BriefTab key={e.page.id} e={e} />}
      {tab === 'write' && <WriteTab key={e.page.id} e={e} />}
      {tab === 'entities' && <EntitiesTab key={e.page.id} e={e} />}
      {tab === 'links' && <LinksTab key={e.page.id} e={e} />}
      {tab === 'competitors' && <CompetitorsTab key={e.page.id} e={e} />}
      {tab === 'publish' && <PublishTab key={e.page.id} e={e} />}
    </div>
  );
}
