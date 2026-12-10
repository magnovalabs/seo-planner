// The topical map: one plan, six ways to look at it, one set of filters above them all.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { CalendarBlank, DownloadSimple, Graph, Kanban, ListBullets, Plus, Table, TreeStructure, UploadSimple, UsersThree } from '@phosphor-icons/react';
import { STATUSES } from '@/engine/constants.js';
import { download, downloadBlob, toast } from '@/engine/host.js';
import { makeZip, readFileText } from '@/engine/files.js';
import { applyClusterImport, parseClusters } from '@/engine/importers.js';
import { exportCsv, icsFor } from '@/engine/report.js';
import { briefMarkdown, keywordIndex, pageUrl } from '@/engine/seo.js';
import { nameOf, slugify, volumeOf } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { auditAll } from '@/lib/insights';
import { addCluster, addPillar, pillarChoices, writersOf } from '@/lib/mapOps';
import { allPages, useDerived, type PageEntry } from '@/store';
import { Check2, DataTable, Dialog, Field, FileButton, Menu, PageHead, ScoreChip, SearchInput, Seg, Select, StatusChip, askText, type Col } from '@/ui/kit';
import { fmt } from '@/ui/viz';
import TreeView from './map/TreeView';
import BoardView from './map/BoardView';
import CalendarView from './map/CalendarView';
import GraphView from './map/GraphView';
import EntityMapView from './map/EntityMapView';

export interface MapRow {
  e: PageEntry;
  id: string;
  name: string;
  type: string;
  /** The pillar the page belongs to ('' for website pages outside the map). */
  pillar: string;
  cluster: string;
  kw: string;
  volume: number;
  intent: string;
  status: string;
  priority: string;
  owner: string;
  due: string;
  words: number;
  score: number;
  url: string;
}

type View = 'tree' | 'table' | 'board' | 'calendar' | 'graph' | 'entities';
const VIEWS: { value: View; label: string; icon: React.ReactNode }[] = [
  { value: 'tree', label: 'Map', icon: <TreeStructure size={15} /> },
  { value: 'table', label: 'Table', icon: <Table size={15} /> },
  { value: 'board', label: 'Board', icon: <Kanban size={15} /> },
  { value: 'calendar', label: 'Calendar', icon: <CalendarBlank size={15} /> },
  { value: 'graph', label: 'Graph', icon: <Graph size={15} /> },
  { value: 'entities', label: 'Entities', icon: <ListBullets size={15} /> }
];

function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [replace, setReplace] = useState(false);
  const [usePillar, setUsePillar] = useState(false);
  const [target, setTarget] = useState('pillar');
  let parsed: any = null,
    error = '';
  if (text.trim()) {
    try {
      parsed = parseClusters(text, name);
    } catch (e: any) {
      error = e.message || 'Could not read this text.';
    }
  }
  const pillars = pillarChoices();
  const asNew = target === '__new';
  const extra = parsed?.extraPillars || [];
  const all = parsed ? [...parsed.clusters, ...extra.flatMap((P: any) => P.clusters)] : [];
  const clusters = all.length;
  const topics = all.reduce((n: number, c: any) => n + c.topics.length, 0);
  const run = () => {
    const r = applyClusterImport(parsed, { mode: replace ? 'replace' : 'merge', source: name || 'Pasted list', usePillar, pillarId: asNew ? '' : target, asNewPillar: asNew });
    toast(
      `${r.pillars ? `${r.pillars} pillar${r.pillars === 1 ? '' : 's'}, ` : ''}${r.clusters} cluster${r.clusters === 1 ? '' : 's'} and ${r.topics} topic${r.topics === 1 ? '' : 's'} added.`
    );
    setText('');
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={680}
      title="Import topics"
      description="Paste a list or open a file. Works with an indented outline, a CSV with cluster and topic columns, a keyword tool's cluster export, or JSON."
      footer={
        <>
          <button className="btn btn-outline" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button className="btn" disabled={!clusters} onClick={run}>
            Add {clusters} cluster{clusters === 1 ? '' : 's'}, {topics} topic{topics === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <FileButton
          accept=".csv,.tsv,.txt,.md,.json"
          onFiles={async f => {
            setName(f[0].name);
            setText(await readFileText(f[0]));
          }}
        >
          <UploadSimple size={15} /> Open a file
        </FileButton>
        <Field
          label="Or paste here"
          hint={
            error ||
            (text.trim()
              ? `Found ${clusters} cluster${clusters === 1 ? '' : 's'} and ${topics} topic${topics === 1 ? '' : 's'}${parsed?.pillar ? `, pillar “${parsed.pillar}”` : ''}${extra.length ? ` and ${extra.length} more pillar${extra.length === 1 ? '' : 's'}` : ''}.`
              : 'Example: a cluster name on one line, its topics indented below it.')
          }
        >
          <textarea className="textarea min-h-[200px] font-mono !text-[12.5px]" value={text} onChange={e => setText(e.target.value)} placeholder={'Keyword research\n  Keyword research for beginners\n  How to find long-tail keywords\nTechnical SEO\n  Technical SEO audit checklist'} />
        </Field>
        <Field label="Put the clusters under">
          <Select
            ariaLabel="Pillar to import into"
            value={target}
            onChange={setTarget}
            options={[...pillars.map(x => ({ value: x.P.id, label: x.label })), { value: '__new', label: parsed?.pillar ? `A new pillar: “${parsed.pillar}”` : 'A new pillar' }]}
          />
        </Field>
        {!asNew && (
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Check2 checked={replace} onChange={setReplace} label="Replace this pillar's clusters (can be undone)" />
            {parsed?.pillar && <Check2 checked={usePillar} onChange={setUsePillar} label={`Rename the pillar to “${parsed.pillar}”`} />}
          </div>
        )}
      </div>
    </Dialog>
  );
}

export default function MapScreen() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = (VIEWS.some(v => v.value === params.get('view')) ? params.get('view') : 'tree') as View;
  const [writer, setWriter] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);

  const rows = useDerived<MapRow[]>(() =>
    auditAll().map(a => {
      const p = a.entry.page;
      return {
        e: a.entry,
        id: p.id,
        name: nameOf(p),
        type: p.meta?.pageType || (a.entry.type === 'Supporting topic' ? (a.entry.depth ? 'Sub-page' : 'Topic') : a.entry.type),
        pillar: a.entry.type === 'Site page' ? '' : nameOf(a.entry.chain[0]),
        cluster: a.entry.cluster ? nameOf(a.entry.cluster) : a.entry.type === 'Pillar' ? 'Pillar' : 'Website',
        kw: (p.brief?.['Primary keyword'] || '').trim(),
        volume: volumeOf(p),
        intent: (p.brief?.['Page intent'] || '').trim(),
        status: p.meta?.status || 'Idea',
        priority: p.meta?.priority || '',
        owner: (p.meta?.owner || '').trim(),
        due: p.meta?.due || '',
        words: a.words,
        score: a.score,
        url: pageUrl(p)
      };
    })
  );
  const writers = writersOf(rows.map(r => r.e));
  const needle = q.trim().toLowerCase();
  const match = (r: MapRow) =>
    (!writer || (writer === '__none' ? !r.owner : r.owner === writer)) && (!status || r.status === status) && (!needle || (r.name + ' ' + r.kw).toLowerCase().includes(needle));
  const shown = rows.filter(match);
  const filtered = !!(writer || status || needle);
  const openPage = (id: string) => nav('/page/' + encodeURIComponent(id));

  const pillars = pillarChoices();
  const newCluster = async (P: any) => {
    const name = await askText({
      title: pillars.length > 1 ? `New cluster under “${nameOf(P)}”` : 'New cluster',
      label: 'Cluster name',
      placeholder: 'e.g. Dental implant costs',
      okLabel: 'Add cluster'
    });
    if (name) addCluster(name, P);
  };
  const newPillar = async () => {
    const name = await askText({ title: 'New pillar page', label: 'Pillar page name', placeholder: 'e.g. Cosmetic dentistry in Pune', okLabel: 'Add pillar' });
    if (name) addPillar(name);
  };
  const briefsZip = () => {
    const list = allPages();
    const idx = keywordIndex(list);
    const files = list.map((e, i) => ({ name: `${String(i + 1).padStart(2, '0')}-${slugify(nameOf(e.page)) || 'page'}.md`, text: briefMarkdown(e, idx) }));
    downloadBlob('briefs.zip', makeZip(files));
  };

  const columns: Col<MapRow>[] = [
    { key: 'name', label: 'Page', value: r => r.name, render: r => <span className="font-medium">{r.name}</span>, width: '26%' },
    { key: 'type', label: 'Kind', value: r => r.type },
    ...(pillars.length > 1 ? [{ key: 'pillar', label: 'Pillar', value: (r: MapRow) => r.pillar } as Col<MapRow>] : []),
    { key: 'cluster', label: 'Cluster', value: r => r.cluster },
    { key: 'kw', label: 'Main keyword', value: r => r.kw, render: r => r.kw || <span className="text-ink-3">not set</span> },
    { key: 'volume', label: 'Volume', num: true, info: 'Monthly searches for all keywords listed on the page, from your keyword tool.', value: r => r.volume || null, render: r => (r.volume ? fmt(r.volume) : '–') },
    { key: 'status', label: 'Status', value: r => r.status, render: r => <StatusChip status={r.status} /> },
    { key: 'owner', label: 'Writer', value: r => r.owner, render: r => r.owner || <span className="text-ink-3">–</span> },
    { key: 'due', label: 'Due', value: r => r.due, render: r => r.due || <span className="text-ink-3">–</span> },
    { key: 'words', label: 'Words', num: true, value: r => r.words || null, render: r => (r.words ? fmt(r.words) : '–') },
    { key: 'score', label: 'Brief', num: true, info: 'Share of the on-page checklist this page passes.', value: r => r.score, render: r => <ScoreChip score={r.score} /> }
  ];

  return (
    <div>
      <PageHead
        title="Topical map"
        lead="Your pillar pages, their clusters and every page under them: articles, money pages, location pages and their sub-pages. Plan it here, then open any page to write its brief."
        actions={
          <>
            <Menu
              trigger={
                <button className="btn btn-outline">
                  <DownloadSimple size={16} /> Export
                </button>
              }
              items={[
                { label: 'Whole plan as a spreadsheet (CSV)', onSelect: () => exportCsv() },
                { label: 'All briefs as Markdown files (zip)', onSelect: briefsZip },
                { label: 'Due dates as a calendar file (.ics)', onSelect: () => download('content-calendar.ics', icsFor(allPages().filter(e => e.page.meta?.due)), 'text/calendar') }
              ]}
            />
            <button className="btn btn-outline" onClick={() => setImporting(true)}>
              <UploadSimple size={16} /> Import topics
            </button>
            <button className="btn btn-soft" onClick={() => openClaudeDesk('gaps')}>
              Ask Claude for gaps
            </button>
            <button className="btn btn-outline" onClick={newPillar}>
              <Plus size={16} /> New pillar
            </button>
            {pillars.length > 1 ? (
              <Menu
                trigger={
                  <button className="btn">
                    <Plus size={16} /> New cluster
                  </button>
                }
                items={[{ heading: 'Under which pillar?' }, ...pillars.map(x => ({ label: x.label, onSelect: () => newCluster(x.P) }))]}
              />
            ) : (
              <button className="btn" onClick={() => newCluster(pillars[0].P)}>
                <Plus size={16} /> New cluster
              </button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Seg value={view} onChange={v => setParams(v === 'tree' ? {} : { view: v }, { replace: true })} options={VIEWS} ariaLabel="How to show the map" />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Filter by page or keyword" className="w-[230px] max-w-full" />
          <Select
            pill
            ariaLabel="Filter by writer"
            value={writer}
            onChange={setWriter}
            placeholder="All writers"
            options={[{ value: '', label: 'All writers' }, ...writers.map(w => ({ value: w, label: w })), { value: '__none', label: 'No writer yet' }]}
            className="!w-[170px]"
          />
          <Select pill ariaLabel="Filter by status" value={status} onChange={setStatus} placeholder="All statuses" options={[{ value: '', label: 'All statuses' }, ...(STATUSES as string[])]} className="!w-[160px]" />
        </div>
      </div>
      {filtered && (
        <div className="mb-3 flex items-center gap-2 text-[13px] text-ink-2">
          <UsersThree size={15} />
          Showing {shown.length} of {rows.length} pages
          <button
            className="font-semibold text-link hover:underline"
            onClick={() => {
              setWriter('');
              setStatus('');
              setQ('');
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {view === 'tree' && <TreeView rows={rows} match={match} filtered={filtered} writers={writers} onOpen={openPage} />}
      {view === 'table' && (
        <div className="tile">
          <DataTable columns={columns} rows={shown} rowKey={r => r.id} search={false} exportName="topical-map" onRowClick={r => openPage(r.id)} pageSize={30} />
        </div>
      )}
      {view === 'board' && <BoardView rows={shown} onOpen={openPage} />}
      {view === 'calendar' && <CalendarView rows={shown} onOpen={openPage} />}
      {view === 'graph' && <GraphView rows={rows} match={match} onOpen={openPage} />}
      {view === 'entities' && <EntityMapView rows={shown} onOpen={openPage} />}

      <ImportDialog open={importing} onOpenChange={setImporting} />
    </div>
  );
}
