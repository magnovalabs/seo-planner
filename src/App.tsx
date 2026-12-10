import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Tooltip } from 'radix-ui';
import {
  ArrowRight,
  Briefcase,
  CaretUpDown,
  ChartLineUp,
  ChatCircleDots,
  CheckSquare,
  CirclesThree,
  CloudCheck,
  CloudSlash,
  Database,
  FileText,
  Gear,
  List,
  MagnifyingGlass,
  Moon,
  SquaresFour,
  Stethoscope,
  Sun,
  TextT,
  TreeStructure,
  TreeView
} from '@phosphor-icons/react';
import { saveStatus, setNavigator, switchProject } from '@/engine/host.js';
import { nameOf } from '@/engine/utils.js';
import { allPages, current, projectExtras, useEngine } from '@/store';
import { applyTheme, readTheme, type Theme } from '@/lib/theme';
import { AskHost, Dialog, Menu, type MenuItem, Tip, Toaster, cn } from '@/ui/kit';
import { ClaudeBridge } from '@/features/ClaudeBridge';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import Workspace from '@/screens/Workspace';
const Overview = lazy(() => import('@/screens/Overview'));
const MapScreen = lazy(() => import('@/screens/MapScreen'));
const PageScreen = lazy(() => import('@/screens/PageScreen'));
const Keywords = lazy(() => import('@/screens/Keywords'));
const Clustering = lazy(() => import('@/screens/Clustering'));
const Structure = lazy(() => import('@/screens/Structure'));
const MetaScreen = lazy(() => import('@/screens/MetaScreen'));
const Audit = lazy(() => import('@/screens/Audit'));
const Performance = lazy(() => import('@/screens/Performance'));
const AiVisibility = lazy(() => import('@/screens/AiVisibility'));
const Tasks = lazy(() => import('@/screens/Tasks'));
const Reports = lazy(() => import('@/screens/Reports'));
const Settings = lazy(() => import('@/screens/Settings'));

const NAV = [
  {
    label: 'Plan',
    items: [
      { to: '/overview', label: 'Overview', icon: SquaresFour },
      { to: '/map', label: 'Topical map', icon: TreeStructure, count: 'pages' },
      { to: '/keywords', label: 'Keywords', icon: Database, count: 'datasets' },
      { to: '/clustering', label: 'Clustering', icon: CirclesThree },
      { to: '/structure', label: 'Site structure', icon: TreeView },
      { to: '/meta', label: 'Titles & meta', icon: TextT }
    ]
  },
  {
    label: 'Measure',
    items: [
      { to: '/performance', label: 'Performance', icon: ChartLineUp },
      { to: '/audit', label: 'Site audit', icon: Stethoscope },
      { to: '/ai', label: 'AI visibility', icon: ChatCircleDots }
    ]
  },
  {
    label: 'Deliver',
    items: [
      { to: '/tasks', label: 'Tasks', icon: CheckSquare, count: 'tasks' },
      { to: '/reports', label: 'Reports', icon: FileText }
    ]
  },
  {
    label: 'General',
    items: [
      { to: '/', label: 'Clients & projects', icon: Briefcase, end: true },
      { to: '/settings', label: 'Settings', icon: Gear }
    ]
  }
] as const;

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 7.5v8.5M16 16l-7.5 7M16 16l7.5 7" stroke="var(--magenta)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="16" cy="6.5" r="4" fill="var(--plum)" />
      <circle cx="7.5" cy="24" r="3.4" fill="var(--magenta)" />
      <circle cx="24.5" cy="24" r="3.4" fill="var(--violet)" />
      <circle cx="16" cy="16" r="2.4" fill="var(--plum)" />
    </svg>
  );
}

function ProjectSwitcher({ onPick }: { onPick?: () => void }) {
  const S = useEngine();
  const nav = useNavigate();
  const { client, project } = current();
  const items: MenuItem[] = [];
  for (const c of S.ws.clients as any[]) {
    items.push({ heading: c.name || 'Client' });
    for (const p of c.projects)
      items.push({
        label: p.name,
        hint: p.id === project.id ? 'Open now' : undefined,
        onSelect: () => {
          switchProject(p.id);
          onPick?.();
          nav('/overview');
        }
      });
  }
  items.push('sep', { label: 'All clients & projects', icon: <Briefcase size={15} />, onSelect: () => (onPick?.(), nav('/')) });
  return (
    <Menu
      align="start"
      items={items}
      trigger={
        <button className="flex w-full items-center gap-2.5 rounded-[14px] bg-tile px-3 py-2.5 text-left shadow-[var(--shadow-tile)] transition-colors hover:bg-well" aria-label="Switch project">
          <span className="avatar flex-none">{(client.name || 'C').replace(/^Demo · /, '').slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11.5px] text-ink-3">{client.name || 'Client'}</span>
            <span className="block truncate text-[13.5px] font-semibold">{project.name}</span>
          </span>
          <CaretUpDown size={14} className="flex-none text-ink-3" />
        </button>
      }
    />
  );
}

function SideNav({ onGo }: { onGo?: () => void }) {
  useEngine();
  const { project } = current();
  const counts: Record<string, number> = {
    pages: allPages().length,
    datasets: project.datasets.length,
    tasks: projectExtras(project).tasks.filter((t: any) => !t.done).length
  };
  return (
    <nav className="flex flex-col gap-3.5" aria-label="Main">
      {NAV.map(group => (
        <div key={group.label}>
          <div className="t-label mb-1.5 px-3">{group.label}</div>
          <div className="flex flex-col gap-0.5">
            {group.items.map(it => {
              const Icon = it.icon;
              const n = 'count' in it ? counts[it.count] : 0;
              return (
                <NavLink key={it.to} to={it.to} end={'end' in it} onClick={onGo} className={({ isActive }) => cn('nav-item !h-9', isActive && 'active')}>
                  <Icon size={18} />
                  <span>{it.label}</span>
                  {n > 0 && <span className="nav-count">{n}</span>}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function PageSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  useEngine();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  useEffect(() => {
    if (open) setQ('');
  }, [open]);
  const results = useMemo(() => {
    if (!open) return [];
    const needle = q.trim().toLowerCase();
    const list = allPages().map(e => ({
      id: e.page.id,
      name: nameOf(e.page),
      kw: (e.page.brief?.['Primary keyword'] || '').trim(),
      type: e.page.meta?.pageType || e.type
    }));
    return (needle ? list.filter(r => (r.name + ' ' + r.kw).toLowerCase().includes(needle)) : list).slice(0, 12);
  }, [q, open]);
  const pick = (id: string) => {
    onOpenChange(false);
    nav('/page/' + encodeURIComponent(id));
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Find a page" description="Search this project by page name or main keyword." width={560}>
      <div className="relative">
        <MagnifyingGlass size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          autoFocus
          className="input !pl-10"
          placeholder="Type a page name or keyword"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && results[0]) pick(results[0].id);
          }}
        />
      </div>
      <div className="mt-3 flex max-h-[46vh] flex-col gap-1 overflow-y-auto">
        {results.map(r => (
          <button key={r.id} className="flex items-center gap-3 rounded-[12px] px-3 py-2 text-left hover:bg-well" onClick={() => pick(r.id)}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{r.name}</span>
              <span className="block truncate text-[12.5px] text-ink-3">{r.kw || 'No main keyword yet'}</span>
            </span>
            <span className="chip flex-none">{r.type}</span>
          </button>
        ))}
        {!results.length && <div className="px-3 py-6 text-center text-[13.5px] text-ink-3">No page matches “{q}”.</div>}
      </div>
    </Dialog>
  );
}

export default function App() {
  useEngine();
  const nav = useNavigate();
  const loc = useLocation();
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const [claude, setClaude] = useState(false);

  useEffect(() => {
    setNavigator((to: string) => nav(to));
    return () => setNavigator(null);
  }, [nav]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    document.querySelector('#main-scroll')?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);

  const toggleTheme = () => {
    const t: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(t);
    setTheme(t);
  };

  return (
    <Tooltip.Provider delayDuration={150} skipDelayDuration={300}>
      <div className="min-h-screen bg-canvas p-2 text-ink sm:p-3 lg:p-4">
        <div className="frame mx-auto flex min-h-[calc(100vh-16px)] max-w-[1720px] gap-3 p-2 sm:min-h-[calc(100vh-24px)] sm:p-3 lg:min-h-[calc(100vh-32px)]">
          <aside className="panel no-print sticky top-3 hidden h-[calc(100vh-56px)] w-[264px] flex-none flex-col gap-4 overflow-y-auto p-4 lg:flex">
            <div className="flex items-center gap-2.5 px-2 pt-1">
              <Logo />
              <div className="leading-tight">
                <div className="text-[15.5px] font-semibold tracking-[-0.01em]">SEO Planner</div>
                <div className="text-[11.5px] text-ink-3">by MagnovaLabs</div>
              </div>
            </div>
            <ProjectSwitcher />
            <SideNav />
            <button className="tile-dark mt-auto flex flex-none items-center gap-3 rounded-[16px] px-4 py-3 text-left transition-opacity hover:opacity-95" onClick={() => setClaude(true)}>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">Claude desk</span>
                <span className="block text-[12px] leading-[1.35] text-white/70">Hand Claude a job on this project</span>
              </span>
              <ArrowRight size={16} />
            </button>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <header className="panel no-print flex items-center gap-2 p-2.5 sm:gap-3 sm:p-3">
              <button className="btn btn-outline btn-sm lg:hidden" onClick={() => setMenu(true)}>
                <List size={16} /> Menu
              </button>
              <button className="input input-pill flex max-w-[420px] flex-1 items-center gap-2.5 !text-ink-3" onClick={() => setSearch(true)}>
                <MagnifyingGlass size={16} />
                <span className="truncate">Find a page or keyword</span>
                <span className="kbd ml-auto hidden sm:inline-flex">Ctrl K</span>
              </button>
              <div className="ml-auto flex items-center gap-2">
                <Tip content={saveStatus.bad ? saveStatus.text : 'Your work is stored in this browser. Download a backup from Settings to keep a copy.'}>
                  <span className={cn('chip hidden h-[30px] gap-1.5 px-3 md:inline-flex', saveStatus.bad && 'chip-bad')}>
                    {saveStatus.bad ? <CloudSlash size={14} /> : <CloudCheck size={14} />}
                    <span className="max-w-[240px] truncate">{saveStatus.text}</span>
                  </span>
                </Tip>
                <Tip content={theme === 'dark' ? 'Switch to light' : 'Switch to dark'}>
                  <button className="btn btn-outline btn-icon" onClick={toggleTheme} aria-label="Switch between light and dark">
                    {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                  </button>
                </Tip>
                <button className="btn btn-soft hidden sm:inline-flex lg:hidden" onClick={() => setClaude(true)}>
                  Claude desk
                </button>
              </div>
            </header>

            <main id="main-scroll" className="panel min-w-0 flex-1 p-4 sm:p-6 lg:p-7">
              <ErrorBoundary resetKey={loc.pathname}>
              <Suspense fallback={<div className="t-meta px-2 py-10">Opening…</div>}>
              <Routes>
                <Route path="/" element={<Workspace />} />
                <Route path="/overview" element={<Overview />} />
                <Route path="/map" element={<MapScreen />} />
                <Route path="/page/:id" element={<PageScreen />} />
                <Route path="/page/:id/:tab" element={<PageScreen />} />
                <Route path="/keywords" element={<Keywords />} />
                <Route path="/clustering" element={<Clustering />} />
                <Route path="/structure" element={<Structure />} />
                <Route path="/meta" element={<MetaScreen />} />
                <Route path="/audit" element={<Audit />} />
                <Route path="/performance" element={<Performance />} />
                <Route path="/ai" element={<AiVisibility />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
              </ErrorBoundary>
            </main>
          </div>
        </div>

        <Dialog open={menu} onOpenChange={setMenu} title="Menu" sheet width={320}>
          <div className="flex flex-col gap-5">
            <ProjectSwitcher onPick={() => setMenu(false)} />
            <SideNav onGo={() => setMenu(false)} />
            <button
              className="btn btn-soft"
              onClick={() => {
                setMenu(false);
                setClaude(true);
              }}
            >
              Open the Claude desk
            </button>
          </div>
        </Dialog>
        <PageSearch open={search} onOpenChange={setSearch} />
        <ClaudeBridge open={claude} onOpenChange={setClaude} />
        <AskHost />
        <Toaster />
      </div>
    </Tooltip.Provider>
  );
}
