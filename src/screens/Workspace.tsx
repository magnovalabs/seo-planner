// Clients and their projects. The front door of the workspace.
import { useNavigate } from 'react-router';
import { ArrowRight, Briefcase, DotsThree, DownloadSimple, FolderPlus, PencilSimple, Plus, Trash, UploadSimple, UserPlus } from '@phosphor-icons/react';
import { download, loadDemo, removeDemo, switchProject, toast, wsDestructive } from '@/engine/host.js';
import { readFileText } from '@/engine/files.js';
import { SECRET_KEYS, exportableWorkspace } from '@/engine/storage.js';
import { blankMap, fixWorkspace, migrate, newClient, newProject, pagesOf, starter, valid } from '@/engine/model.js';
import { today, uid } from '@/engine/utils.js';
import { commit, current, useEngine } from '@/store';
import { Empty, FileButton, Menu, PageHead, Tip, askText, confirmDialog } from '@/ui/kit';
import { Legend, PillBar } from '@/ui/viz';

const DONE = new Set(['Published']);
const IN_WORK = new Set(['Researching', 'Brief ready', 'Writing', 'In review', 'Needs update']);

function projectStats(p: any) {
  const list = pagesOf(p.map);
  let done = 0,
    work = 0;
  for (const e of list) {
    const s = e.page.meta?.status || 'Idea';
    if (DONE.has(s)) done++;
    else if (IN_WORK.has(s)) work++;
  }
  return { pages: list.length, done, work, idea: list.length - done - work };
}

export default function Workspace() {
  const S = useEngine();
  const nav = useNavigate();
  const clients: any[] = S.ws.clients;
  const hasDemo = clients.some(c => c.demo);
  const openId = current().project.id;

  const open = (pid: string) => {
    switchProject(pid);
    nav('/overview');
  };

  const addClient = async () => {
    const name = await askText({ title: 'New client', label: 'Client or brand name', placeholder: 'e.g. Northside Dental', okLabel: 'Add client' });
    if (!name) return;
    const c = newClient(name);
    c.projects.push(newProject('Main project', blankMap()));
    S.ws.clients.push(c);
    commit();
    toast(`“${name}” added with an empty project.`);
  };
  const editClient = async (c: any, key: 'name' | 'niche' | 'website', label: string) => {
    const v = await askText({ title: `Edit ${label.toLowerCase()}`, label, initial: c[key] || '' });
    if (v == null) return;
    c[key] = v;
    commit();
  };
  const removeClient = async (c: any) => {
    if (clients.length < 2) return toast('Keep at least one client. Add another before removing this one.');
    if (!(await confirmDialog({ title: `Remove “${c.name}”?`, text: `Its ${c.projects.length} project${c.projects.length === 1 ? '' : 's'} go with it. You can undo right after.`, okLabel: 'Remove client', danger: true }))) return;
    wsDestructive(`“${c.name}” removed`, () => {
      S.ws.clients = S.ws.clients.filter((x: any) => x !== c);
    });
  };
  const addProject = async (c: any, withExample: boolean) => {
    const name = await askText({ title: 'New project', label: 'Project name', placeholder: 'e.g. Blog: dental implants', okLabel: 'Create project' });
    if (!name) return;
    const p = newProject(name, withExample ? starter() : blankMap());
    c.projects.push(p);
    commit();
    open(p.id);
  };
  const renameProject = async (p: any) => {
    const v = await askText({ title: 'Rename project', label: 'Project name', initial: p.name });
    if (!v) return;
    p.name = v;
    commit();
  };
  const duplicateProject = (c: any, p: any) => {
    const copy = JSON.parse(JSON.stringify(p));
    copy.id = uid();
    copy.name = p.name + ' (copy)';
    copy.createdAt = new Date().toISOString();
    copy.map = migrate(copy.map);
    c.projects.push(copy);
    commit();
    toast('Project copied.');
  };
  const removeProject = async (c: any, p: any) => {
    if (clients.reduce((n, x) => n + x.projects.length, 0) < 2) return toast('Keep at least one project.');
    if (!(await confirmDialog({ title: `Delete “${p.name}”?`, text: 'Its map, briefs and imported data are deleted. You can undo right after.', okLabel: 'Delete project', danger: true }))) return;
    wsDestructive(`“${p.name}” deleted`, () => {
      c.projects = c.projects.filter((x: any) => x !== p);
      if (!c.projects.length) c.projects.push(newProject('Main project', blankMap()));
    });
  };
  const exportProject = (c: any, p: any) => {
    const copy = JSON.parse(JSON.stringify(p));
    delete copy.extras?.wp?.appPassword;
    download(`${p.name.replace(/[^\w-]+/g, '-').toLowerCase()}.project.json`, JSON.stringify({ kind: 'seo-planner-project', client: { name: c.name, niche: c.niche, website: c.website }, project: copy }, null, 1), 'application/json');
  };

  const backup = () => download(`seo-planner-backup-${today()}.json`, JSON.stringify(exportableWorkspace(), null, 1), 'application/json');
  const restore = async (files: File[]) => {
    let data: any;
    try {
      data = JSON.parse(await readFileText(files[0]));
    } catch {
      return toast('This file is not a backup this tool can read.');
    }
    // one shared project
    if (data?.kind === 'seo-planner-project' && data.project && valid(data.project.map)) {
      const target = clients.find(c => c.name === data.client?.name) || newClient(data.client?.name || 'Shared client', data.client?.niche, data.client?.website);
      if (!clients.includes(target)) S.ws.clients.push(target);
      const p = { ...data.project, id: uid() };
      p.map = migrate(p.map);
      target.projects.push(p);
      S.ws = fixWorkspace(S.ws);
      commit();
      toast(`Project “${p.name}” added under ${target.name}.`);
      return open(p.id);
    }
    // an old single-map file from the first version of the tool
    if (valid(data)) {
      const c = current().client;
      const p = newProject(files[0].name.replace(/\.json$/i, ''), data);
      c.projects.push(p);
      commit();
      toast('Topic map imported as a new project.');
      return open(p.id);
    }
    const w = fixWorkspace(data);
    if (!w) return toast('This file is not a backup this tool can read.');
    const count = w.clients.reduce((n: number, c: any) => n + c.projects.length, 0);
    if (!(await confirmDialog({ title: 'Replace this workspace with the backup?', text: `The backup holds ${w.clients.length} client${w.clients.length === 1 ? '' : 's'} and ${count} project${count === 1 ? '' : 's'}. What is here now is replaced. You can undo right after.`, okLabel: 'Replace workspace' }))) return;
    const keep = Object.fromEntries(SECRET_KEYS.map((k: string) => [k, S.ws.settings[k]]));
    wsDestructive('Workspace restored from the backup', () => {
      S.ws.clients = w.clients;
      S.ws.current = w.current;
      S.ws.settings = { ...w.settings, ...keep };
    });
  };

  return (
    <div>
      <PageHead
        title="Clients & projects"
        lead="Each client holds one or more projects. A project is one topical map with its pages, keyword data and tracking."
        actions={
          <>
            <button className="btn btn-outline" onClick={() => (hasDemo ? removeDemo() : loadDemo().then(ok => ok && toast('Demo clients loaded. Open one to look around.')))}>
              <Briefcase size={16} /> {hasDemo ? 'Remove the demo' : 'Load the demo'}
            </button>
            <Tip content="Every client and project in one file. No passwords or keys go into it.">
              <button className="btn btn-outline" onClick={backup}>
                <DownloadSimple size={16} /> Download a backup
              </button>
            </Tip>
            <FileButton accept=".json,application/json" onFiles={restore}>
              <UploadSimple size={16} /> Open a backup or shared project
            </FileButton>
            <button className="btn" onClick={addClient}>
              <UserPlus size={16} /> New client
            </button>
          </>
        }
      />

      {S.firstRun && !hasDemo && (
        <div className="tile-dark mb-4 flex flex-wrap items-center gap-4 rounded-[20px] p-5">
          <div className="min-w-0 flex-1">
            <div className="text-[18px] font-semibold tracking-[-0.01em]">New here? Look around with real-looking data first.</div>
            <p className="mt-1 max-w-[70ch] text-[14px] text-white/75">The demo loads two clients with a full topical map, keyword files, rankings and a live-site crawl, so every screen has something to show. Remove it with one click.</p>
          </div>
          <button
            className="btn btn-white"
            onClick={() => loadDemo().then(ok => ok && nav('/overview'))}
          >
            Load the demo <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {clients.map(c => (
          <section key={c.id} className="tile">
            <div className="flex flex-wrap items-start gap-3">
              <span className="avatar !h-11 !w-11 !text-[14px]">{(c.name || 'C').replace(/^Demo · /, '').slice(0, 2).toUpperCase()}</span>
              <div className="min-w-[180px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="t-title">{c.name || 'Unnamed client'}</h2>
                  {c.demo && <span className="chip chip-violet">Demo</span>}
                </div>
                <div className="t-meta mt-0.5">
                  {[c.niche || 'No niche set', c.website ? c.website.replace(/^https?:\/\//, '') : 'No website set'].join(' · ')}
                </div>
              </div>
              {/* the two actions wrap together under the name on a narrow screen */}
              <div className="flex items-center gap-1.5">
                <button className="btn btn-outline btn-sm" onClick={() => addProject(c, false)}>
                  <FolderPlus size={15} /> New project
                </button>
                <Menu
                  trigger={
                    <button className="btn btn-ghost btn-sm btn-icon" aria-label={`More for ${c.name}`}>
                      <DotsThree size={18} weight="bold" />
                    </button>
                  }
                  items={[
                    { label: 'Rename client', icon: <PencilSimple size={15} />, onSelect: () => editClient(c, 'name', 'Client name') },
                    { label: 'Set niche', icon: <PencilSimple size={15} />, onSelect: () => editClient(c, 'niche', 'Niche or industry') },
                    { label: 'Set website', icon: <PencilSimple size={15} />, onSelect: () => editClient(c, 'website', 'Website address') },
                    { label: 'New project with an example map', icon: <Plus size={15} />, onSelect: () => addProject(c, true) },
                    'sep',
                    { label: 'Remove client', icon: <Trash size={15} />, danger: true, onSelect: () => removeClient(c) }
                  ]}
                />
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {c.projects.map((p: any) => {
                const st = projectStats(p);
                const isOpen = p.id === openId;
                return (
                  <div key={p.id} className="well flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
                    <div className="min-w-[180px] flex-1">
                      <div className="flex items-center gap-2">
                        <button className="truncate text-left text-[14.5px] font-semibold hover:underline" onClick={() => open(p.id)}>
                          {p.name}
                        </button>
                        {isOpen && <span className="chip chip-magenta">Open now</span>}
                      </div>
                      <div className="t-meta mt-0.5">
                        {st.pages} page{st.pages === 1 ? '' : 's'} · {p.datasets.length} data file{p.datasets.length === 1 ? '' : 's'}
                        {p.updatedAt ? ` · edited ${String(p.updatedAt).slice(0, 10)}` : ''}
                      </div>
                    </div>
                    <div className="w-full max-w-[320px] sm:w-[280px]">
                      <PillBar
                        height={12}
                        segments={[
                          { value: st.done, color: 'var(--viz-solid)', label: 'Published' },
                          { value: st.work, color: 'var(--viz-soft)', label: 'In work' }
                        ]}
                        rest={{ value: st.idea, label: 'Not started' }}
                      />
                      <div className="t-meta mt-1.5">
                        {st.done} published · {st.work} in work · {st.idea} not started
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button className={isOpen ? 'btn btn-outline btn-sm' : 'btn btn-sm'} onClick={() => open(p.id)}>
                        Open <ArrowRight size={14} />
                      </button>
                      <Menu
                        trigger={
                          <button className="btn btn-ghost btn-sm btn-icon" aria-label={`More for ${p.name}`}>
                            <DotsThree size={18} weight="bold" />
                          </button>
                        }
                        items={[
                          { label: 'Rename', icon: <PencilSimple size={15} />, onSelect: () => renameProject(p) },
                          { label: 'Make a copy', icon: <Plus size={15} />, onSelect: () => duplicateProject(c, p) },
                          { label: 'Share as a file', icon: <DownloadSimple size={15} />, onSelect: () => exportProject(c, p), hint: 'for a teammate' },
                          'sep',
                          { label: 'Delete project', icon: <Trash size={15} />, danger: true, onSelect: () => removeProject(c, p) }
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
              {!c.projects.length && <Empty title="No projects yet" action={<button className="btn" onClick={() => addProject(c, false)}>New project</button>} />}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1">
        <Legend items={[{ color: 'var(--viz-solid)', label: 'Published' }, { color: 'var(--viz-soft)', label: 'In work' }, { hatch: true, label: 'Not started' }]} />
        <Tip content="Everything is stored in this browser on this computer. Nothing is uploaded. Download a backup to move it or keep it safe.">
          <span className="t-meta cursor-help underline decoration-dotted underline-offset-4">Where is my data kept?</span>
        </Tip>
      </div>
    </div>
  );
}
