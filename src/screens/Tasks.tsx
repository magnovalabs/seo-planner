// The to-do list of the project: what, who, by when, and which page it belongs to.
import { useState } from 'react';
import { Link } from 'react-router';
import { CheckSquare, Plus, Trash } from '@phosphor-icons/react';
import { PRIORITIES } from '@/engine/constants.js';
import { nameOf, today } from '@/engine/utils.js';
import { writersOf } from '@/lib/mapOps';
import { addTask, tasks, type Task } from '@/lib/tasks';
import { allPages, commit, useEngine } from '@/store';
import { Check2, DateField, Empty, Field, PageHead, Select, StatTile, Tile, cn, niceDate } from '@/ui/kit';

const PRI_CHIP: Record<string, string> = { High: 'chip-bad', Medium: 'chip-warn', Low: '' };

export default function Tasks() {
  useEngine();
  const list = tasks();
  const pages = allPages();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('Medium');
  const [pageId, setPageId] = useState('');
  const [who, setWho] = useState('');
  const [showDone, setShowDone] = useState(false);

  const people = [...new Set([...writersOf(pages), ...list.map(t => (t.owner || '').trim()).filter(Boolean)])].sort();
  const open = list.filter(t => !t.done);
  const done = list.filter(t => t.done);
  const overdue = open.filter(t => t.due && t.due < today());
  const match = (t: Task) => !who || (who === '__none' ? !t.owner : t.owner === who);
  const order = { High: 0, Medium: 1, Low: 2 } as Record<string, number>;
  const shownOpen = open.filter(match).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || order[a.priority] - order[b.priority]);
  const pageOf = (id?: string) => pages.find(e => e.page.id === id);

  const add = () => {
    if (!title.trim()) return;
    addTask({ title: title.trim(), owner: owner.trim(), due, priority, pageId }, true);
    setTitle('');
    setPageId('');
  };

  const row = (t: Task) => {
    const e = pageOf(t.pageId);
    const late = !t.done && t.due && t.due < today();
    return (
      <div key={t.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3 first:border-t-0">
        <Check2
          checked={t.done}
          onChange={v => {
            t.done = v;
            t.doneAt = v ? today() : undefined;
            commit();
          }}
        />
        <div className="min-w-0 flex-1 basis-[280px]">
          <input
            className={cn('input input-sm input-bare !px-0 font-medium', t.done && 'text-ink-3 line-through')}
            value={t.title}
            aria-label="Task"
            onChange={ev => {
              t.title = ev.target.value;
              commit();
            }}
          />
          <div className="t-meta flex flex-wrap items-center gap-x-2">
            {t.note && <span className="truncate">{t.note}</span>}
            {e && (
              <Link to={'/page/' + encodeURIComponent(e.page.id)} className="font-medium text-link hover:underline">
                {nameOf(e.page)}
              </Link>
            )}
            {t.source && <span>from {t.source.toLowerCase()}</span>}
          </div>
        </div>
        <span className={cn('chip', PRI_CHIP[t.priority])}>{t.priority}</span>
        <Select
          bare
          size="sm"
          className="!w-[150px]"
          ariaLabel="Who does it"
          value={t.owner || ''}
          placeholder="Nobody yet"
          options={[{ value: '', label: 'Nobody yet' }, ...people]}
          onChange={v => {
            t.owner = v;
            commit();
          }}
        />
        <div className={cn('w-[160px]', late && '[&_button]:!border-bad [&_span]:!text-bad')}>
          <DateField
            value={t.due || ''}
            placeholder="No due date"
            ariaLabel="Due date"
            className="input-sm"
            onChange={v => {
              t.due = v;
              commit();
            }}
          />
        </div>
        <button
          className="btn btn-ghost btn-sm btn-icon"
          aria-label="Remove this task"
          onClick={() => {
            list.splice(list.indexOf(t), 1);
            commit();
          }}
        >
          <Trash size={14} />
        </button>
      </div>
    );
  };

  return (
    <div>
      <PageHead title="Tasks" lead="Everything that has to be done on this project that is not a page status: fixes from the audit, quick wins, client asks." />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatTile accent label="Open tasks" value={open.length} note={open.length ? `${open.filter(t => t.priority === 'High').length} high priority` : 'Nothing waiting'} info="Tasks not ticked off yet." />
        <StatTile label="Overdue" value={overdue.length} note={overdue.length ? 'past their due date' : 'Nothing late'} info="Open tasks whose due date has passed." />
        <StatTile label="Done" value={done.length} note={done.filter(t => t.doneAt && t.doneAt >= today().slice(0, 8) + '01').length + ' this month'} info="Tasks ticked off, kept as a record of the work." />
      </div>

      <Tile title="New task" className="mb-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_150px_140px_170px_auto] lg:items-end">
          <Field label="What needs doing">
            <input className="input" value={title} placeholder="e.g. Redirect the old pricing page" onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
          </Field>
          <Field label="For page">
            <Select value={pageId} onChange={setPageId} placeholder="No page" options={[{ value: '', label: 'No page' }, ...pages.map(e => ({ value: e.page.id, label: nameOf(e.page) }))]} />
          </Field>
          <Field label="Who">
            <input className="input" value={owner} placeholder="Name" onChange={e => setOwner(e.target.value)} />
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={v => setPriority(v as any)} options={PRIORITIES as string[]} />
          </Field>
          <Field label="Due">
            <DateField value={due} onChange={setDue} />
          </Field>
          <button className="btn" disabled={!title.trim()} onClick={add}>
            <Plus size={15} /> Add
          </button>
        </div>
      </Tile>

      <Tile
        title="To do"
        sub={who ? `${shownOpen.length} of ${open.length} shown` : undefined}
        action={
          people.length > 0 && <Select pill size="sm" className="!w-[180px]" ariaLabel="Filter by person" value={who} onChange={setWho} options={[{ value: '', label: 'Everyone' }, ...people, { value: '__none', label: 'Nobody yet' }]} />
        }
      >
        {shownOpen.length ? (
          <div className="flex flex-col">{shownOpen.map(row)}</div>
        ) : (
          <Empty icon={<CheckSquare size={22} />} title={open.length ? 'Nothing for this person' : 'No open tasks'} text={open.length ? undefined : 'Add one above, or press “Task” next to a quick win on the Performance screen or an issue in the Site audit.'} />
        )}
      </Tile>

      {done.length > 0 && (
        <div className="mt-4">
          <button className="mb-3 text-[13px] font-semibold text-link hover:underline" onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Hide' : 'Show'} the {done.length} finished task{done.length === 1 ? '' : 's'}
          </button>
          {showDone && (
            <Tile title="Done" sub={done[0]?.doneAt ? `Last one finished ${niceDate(done[0].doneAt)}` : undefined}>
              <div className="flex flex-col">{done.filter(match).map(row)}</div>
            </Tile>
          )}
        </div>
      )}
    </div>
  );
}
