// Every keyword the project knows about, from the plan and from imported files, in one table.
// Also the place where data comes in: Search Console, GA4, keyword tools, crawls, SERP exports.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Database, DownloadSimple, Plus, Question, Trash, UploadSimple } from '@phosphor-icons/react';
import { FIELDS, FIELD_ORDER, KIND_LABELS, QUESTION_RE, buildDataset, datasetsFrom, dsRows, mapTermIndex, prepFile, previousPeriod } from '@/engine/datasets.js';
import { SAMPLE_FILES, sampleCompareCsv, sampleGscZip } from '@/engine/demo.js';
import { SOURCES, readPicked } from '@/engine/files.js';
import { download, downloadBlob, toast, wsDestructive } from '@/engine/host.js';
import { classifyIntent } from '@/engine/seo.js';
import { addDays, nameOf, normalize, today } from '@/engine/utils.js';
import { queryRows } from '@/lib/insights';
import { addTopic } from '@/lib/mapOps';
import { S, allPages, commit, current, useDerived, useEngine } from '@/store';
import { Check2, DataTable, DateField, Dialog, Empty, Field, FileButton, Menu, PageHead, Select, StatTile, TabBar, Tile, confirmDialog, niceDate, type Col } from '@/ui/kit';
import { fmt } from '@/ui/viz';

// ---------- import
function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [source, setSource] = useState('Google Search Console');
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [end, setEnd] = useState(addDays(today(), -3));
  const [start, setStart] = useState(addDays(addDays(today(), -3), -27));
  const [, bump] = useState(0);
  const redraw = () => bump(n => n + 1);

  const reset = () => {
    setItems([]);
    setText('');
    setName('');
  };
  const load = (list: { name: string; text: string; zip?: string }[]) => {
    const many = list.length > 1;
    setItems(
      list.map(x => {
        const it: any = prepFile(x.name, x.text);
        it.zip = x.zip;
        if (!many && it.table?.rows.length && !it.mapping.some(Boolean)) {
          it.mapping[0] = 'query';
          it.ok = true;
        }
        it.checked = it.ok && !/^(filters|search appearance)\b/i.test(x.name);
        return it;
      })
    );
  };
  const onFiles = async (files: File[]) => {
    try {
      const list = await readPicked(files, /\.(csv|tsv|txt|json)$/i);
      if (!list.length) return toast('No CSV or JSON files found in that file.');
      if (!name) setName(files[0].name.replace(/\.[^.]+$/, ''));
      if (/search.?console|gsc|queries|performance/i.test(files[0].name)) setSource('Google Search Console');
      setText('');
      load(list);
    } catch (e: any) {
      toast(e.message || 'That file could not be read.');
    }
  };
  const single = items.length === 1 ? items[0] : null;
  if (single?.table) {
    single.kind = buildDataset({ headers: single.table.headers, rows: single.table.rows.slice(0, 5) }, single.mapping, {}).kind;
    single.hasDate = single.mapping.includes('date');
  }
  const picked = items.filter(it => it.checked && it.ok);
  const timed = picked.some(it => (it.kind === 'performance' || it.kind === 'analytics') && !it.hasDate);
  const compare = picked.some(it => it.compare);
  const prev = compare && start && end ? previousPeriod(start, end) : null;

  const run = async () => {
    const per = timed ? { start, end } : { start: '', end: '' };
    if (timed && (!start || !end || start > end)) return toast('Set the dates the data covers.');
    const project = current().project;
    const base = name.trim() || 'Data ' + (project.datasets.length + 1);
    const fresh: any[] = [];
    for (const it of picked) {
      const nm = items.length > 1 ? `${base} · ${it.name.replace(/\.[^.]+$/, '')}` : base;
      fresh.push(...datasetsFrom(it, { name: nm, source, fileName: (it.zip ? it.zip + ' / ' : '') + it.name }, per));
    }
    if (!fresh.length) return toast('No rows found to bring in.');
    const key = (d: any) => d.source + '|' + d.start + '|' + d.end + '|' + d.kind + '|' + d.cols.slice().sort().join();
    const dupes = project.datasets.filter((d: any) => d.start && fresh.some(f => key(f) === key(d)));
    if (dupes.length && (await confirmDialog({ title: 'Replace the earlier import?', text: `${dupes.length} file${dupes.length === 1 ? '' : 's'} from ${source} for the same dates ${dupes.length === 1 ? 'is' : 'are'} already here. Replacing avoids counting the same clicks twice.`, okLabel: 'Replace' })))
      project.datasets = project.datasets.filter((d: any) => !dupes.includes(d));
    project.datasets.push(...fresh);
    S.perfMemo = null;
    commit();
    toast(`${fresh.length} file${fresh.length === 1 ? '' : 's'} brought in, ${fmt(fresh.reduce((n, d) => n + d.rows.length, 0))} rows.`);
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) reset();
        onOpenChange(o);
      }}
      width={820}
      title="Bring in data"
      description="Search Console (a CSV or the whole ZIP), GA4, Semrush, Ahrefs, Keyword Planner, People Also Ask tools, a Screaming Frog crawl, a SERP export, or your own sheet."
      footer={
        <>
          <button className="btn btn-outline" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button className="btn" disabled={!picked.length} onClick={run}>
            Bring in {picked.length || ''} file{picked.length === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-[auto_minmax(0,1fr)_220px] md:items-end">
          <FileButton accept=".csv,.tsv,.txt,.json,.zip" multiple onFiles={onFiles}>
            <UploadSimple size={15} /> Open files
          </FileButton>
          <Field label="Name">
            <input className="input" value={name} placeholder="e.g. Search Console, November" onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="Where it comes from">
            <Select value={source} onChange={setSource} options={SOURCES as string[]} />
          </Field>
        </div>
        {!items.length && (
          <Field label="Or paste rows here" hint="The first row has the column names. Commas, tabs or JSON all work.">
            <textarea
              className="textarea min-h-[130px] font-mono !text-[12.5px]"
              value={text}
              placeholder={'Keyword,Volume,KD\ndental implant cost,12100,48\nfull mouth dental implants,9900,52'}
              onChange={e => {
                setText(e.target.value);
                if (e.target.value.trim()) load([{ name: 'pasted data', text: e.target.value }]);
                else setItems([]);
              }}
            />
          </Field>
        )}

        {timed && (
          <div className="well flex flex-wrap items-end gap-3 px-4 py-3">
            <Field label="Data from">
              <DateField value={start} onChange={setStart} className="!w-[170px]" />
            </Field>
            <Field label="to">
              <DateField value={end} onChange={setEnd} className="!w-[170px]" />
            </Field>
            <div className="t-meta pb-2.5">
              Search Console files do not carry their dates, so set them here.
              {prev ? ` The comparison columns are saved as ${niceDate(prev.start)} to ${niceDate(prev.end)}.` : ''}
            </div>
          </div>
        )}

        {single &&
          (single.err || !single.table?.rows.length ? (
            <div className="rounded-[12px] bg-bad-bg px-3.5 py-2.5 text-[13.5px]">{single.err ? 'This data could not be read: ' + single.err : 'No rows found. The first row must have the column names.'}</div>
          ) : (
            <div>
              <div className="mb-2 text-[13.5px]">
                <span className="font-semibold">{fmt(single.table.rows.length)} rows</span>, read as {(KIND_LABELS as any)[single.kind]?.toLowerCase()}. Check what each column is.
              </div>
              <div className="table-wrap" style={{ maxHeight: 260 }}>
                <table className="data">
                  <thead>
                    <tr>
                      {single.table.headers.map((hd: string, i: number) => (
                        <th key={i} style={{ minWidth: 150 }}>
                          <div className="mb-1 truncate">{hd || `Column ${i + 1}`}</div>
                          <Select
                            size="sm"
                            ariaLabel={`What column ${hd} holds`}
                            value={single.mapping[i] || ''}
                            placeholder="Leave out"
                            options={[{ value: '', label: 'Leave out' }, ...(FIELD_ORDER as string[]).map(f => ({ value: f, label: (FIELDS as any)[f].label }))]}
                            onChange={v => {
                              single.mapping[i] = v;
                              redraw();
                            }}
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {single.table.rows.slice(0, 5).map((r: any[], ri: number) => (
                      <tr key={ri}>
                        {single.table.headers.map((_: any, i: number) => (
                          <td key={i} className="max-w-[220px] truncate">
                            {String(r[i] ?? '').slice(0, 60)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

        {items.length > 1 && (
          <div>
            <div className="mb-2 text-[13.5px]">
              <span className="font-semibold">{items.length} files found</span>
              {items[0].zip ? ` in ${items[0].zip}` : ''}. Each ticked file is kept as its own table.
            </div>
            <div className="flex flex-col gap-2">
              {items.map((it, i) => (
                <div key={i} className="flex items-start gap-3">
                  <Check2
                    checked={!!it.checked}
                    onChange={v => {
                      if (!it.ok) return;
                      it.checked = v;
                      redraw();
                    }}
                  />
                  <div className={it.ok ? '' : 'opacity-55'}>
                    <div className="text-[13.5px] font-medium">{it.name}</div>
                    <div className="t-meta">
                      {it.ok
                        ? `${fmt(it.table.rows.length)} rows · ${(KIND_LABELS as any)[it.kind]} · ${[...new Set(it.mapping.filter(Boolean))].map((f: any) => (FIELDS as any)[f].label).join(', ')}${it.compare ? ' · two periods' : ''}`
                        : it.err || 'No columns this tool knows'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

// ---------- screen
interface KwRow {
  kw: string;
  volume: number | null;
  kd: number | null;
  clicks: number | null;
  impressions: number | null;
  position: number | null;
  intent: string;
  page: string;
  pageId: string;
  from: string;
  question: boolean;
}
type Tab = 'keywords' | 'questions' | 'files';

export default function Keywords() {
  useEngine();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (['keywords', 'questions', 'files'].includes(params.get('tab') || '') ? params.get('tab') : 'keywords') as Tab;
  const [importing, setImporting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [only, setOnly] = useState('');
  const [target, setTarget] = useState('');
  const [viewing, setViewing] = useState<any>(null);
  const project = current().project;

  const rows = useDerived<KwRow[]>(() => {
    const idx = mapTermIndex() as Map<string, { e: any; how: string }[]>;
    const m = new Map<string, KwRow>();
    const get = (kw: string, from: string) => {
      const k = normalize(kw);
      if (!k) return null;
      let r = m.get(k);
      if (!r) {
        const hit = idx.get(k)?.[0];
        r = { kw: String(kw).trim(), volume: null, kd: null, clicks: null, impressions: null, position: null, intent: '', page: hit ? nameOf(hit.e.page) : '', pageId: hit ? hit.e.page.id : '', from, question: QUESTION_RE.test(String(kw).trim()) };
        m.set(k, r);
      } else if (!r.from.includes(from)) r.from += ', ' + from;
      return r;
    };
    for (const e of allPages()) {
      const pk = e.page.brief?.['Primary keyword'];
      if (pk) get(pk, 'Plan');
      for (const r of e.page.plan?.keywords || []) {
        const x = r[0] && get(r[0], 'Plan');
        if (x) {
          if (Number(r[1])) x.volume = Math.max(x.volume || 0, Number(r[1]));
          if (r[2] && !x.intent) x.intent = r[2];
        }
      }
      for (const r of e.page.plan?.questions || []) {
        const x = r[0] && get(r[0], 'Plan');
        if (x) x.question = true;
      }
    }
    for (const d of project.datasets) {
      if (d.kind !== 'keywords' && d.kind !== 'questions') continue;
      for (const r of dsRows(d) as any[]) {
        const x = get(r.query || r.question, d.source);
        if (!x) continue;
        if (d.kind === 'questions' || r.question) x.question = true;
        if (Number(r.volume)) x.volume = Math.max(x.volume || 0, Number(r.volume));
        if (r.difficulty !== '' && r.difficulty != null && x.kd == null) x.kd = Number(r.difficulty);
        if (r.intent && !x.intent) x.intent = String(r.intent).split(/[,/]/)[0].trim();
      }
    }
    for (const q of queryRows()) {
      const x = get(q.query, 'Search Console');
      if (!x) continue;
      x.clicks = q.clicks;
      x.impressions = q.impressions;
      x.position = q.position;
    }
    for (const r of m.values()) if (!r.intent) r.intent = classifyIntent(r.kw);
    return [...m.values()];
  });

  const base = rows.filter(r => (tab === 'questions' ? r.question : !r.question));
  const shown = base.filter(r => (only === 'unmapped' ? !r.pageId : only === 'mapped' ? !!r.pageId : only === 'page2' ? r.position != null && r.position > 10.5 && r.position <= 20.5 : true));
  const unmapped = rows.filter(r => !r.pageId).length;
  const totalVol = rows.reduce((n, r) => n + (r.volume || 0), 0);
  const chosen = shown.filter(r => sel.has(r.kw));
  const toggle = (kw: string, v: boolean) => {
    const n = new Set(sel);
    v ? n.add(kw) : n.delete(kw);
    setSel(n);
  };
  const pageOpts = allPages().map(e => ({ value: e.page.id, label: `${e.type === 'Cluster' ? 'Cluster: ' : e.type === 'Pillar' ? 'Pillar: ' : ''}${nameOf(e.page)}` }));
  const clusterOpts = (S.map.clusters as any[]).map(c => ({ value: 'new:' + c.id, label: `New topics in “${nameOf(c)}”` }));

  const apply = () => {
    if (!target || !chosen.length) return;
    if (target.startsWith('new:')) {
      const c = (S.map.clusters as any[]).find(x => x.id === target.slice(4));
      for (const r of chosen) {
        const topic: any = addTopic(c, r.kw.replace(/^./, ch => ch.toUpperCase()));
        topic.brief ||= {};
        topic.brief['Primary keyword'] = r.kw;
        topic.brief['Page intent'] = r.intent;
        (topic.plan ||= {}).keywords ||= [];
        topic.plan.keywords.push([r.kw, r.volume ? String(r.volume) : '', r.intent, r.from]);
      }
      commit();
      toast(`${chosen.length} new topic${chosen.length === 1 ? '' : 's'} added to “${nameOf(c)}”.`);
    } else {
      const e = allPages().find(x => x.page.id === target);
      if (!e) return;
      const key = tab === 'questions' ? 'questions' : 'keywords';
      const list: string[][] = (e.page.plan[key] ||= []);
      let n = 0;
      for (const r of chosen) {
        if (list.some(x => normalize(x[0]) === normalize(r.kw))) continue;
        list.push(key === 'questions' ? [r.kw, '', r.from] : [r.kw, r.volume ? String(r.volume) : '', r.intent, r.from]);
        n++;
      }
      commit();
      toast(`${n} ${key === 'questions' ? 'question' : 'keyword'}${n === 1 ? '' : 's'} added to “${nameOf(e.page)}”.`);
    }
    setSel(new Set());
  };

  const cols: Col<KwRow>[] = [
    { key: 'sel', label: '', width: 40, sortable: false, render: r => <Check2 checked={sel.has(r.kw)} onChange={v => toggle(r.kw, v)} /> },
    { key: 'kw', label: tab === 'questions' ? 'Question' : 'Keyword', value: r => r.kw, render: r => <span className="font-medium">{r.kw}</span>, width: '30%' },
    { key: 'volume', label: 'Volume', num: true, info: 'Monthly searches, from your keyword tool.', value: r => r.volume, render: r => (r.volume ? fmt(r.volume) : '–') },
    { key: 'kd', label: 'Difficulty', num: true, info: 'Keyword difficulty from your keyword tool, 0 to 100.', value: r => r.kd, render: r => (r.kd == null ? '–' : <span className={r.kd >= 60 ? 'chip chip-bad' : r.kd >= 35 ? 'chip chip-warn' : 'chip chip-good'}>{r.kd}</span>) },
    { key: 'position', label: 'Position', num: true, info: 'Average position in Google for the current period, from Search Console.', value: r => r.position, render: r => (r.position == null ? '–' : r.position.toFixed(1)) },
    { key: 'clicks', label: 'Clicks', num: true, value: r => r.clicks, render: r => (r.clicks == null ? '–' : fmt(r.clicks)) },
    { key: 'intent', label: 'Intent', value: r => (r.intent ? r.intent[0].toUpperCase() + r.intent.slice(1).toLowerCase() : '') },
    {
      key: 'page',
      label: 'On page',
      info: 'The page of the plan that already targets this term.',
      value: r => r.page,
      render: r =>
        r.pageId ? (
          <button className="max-w-[220px] truncate text-left font-medium text-link hover:underline" onClick={() => nav('/page/' + encodeURIComponent(r.pageId))}>
            {r.page}
          </button>
        ) : (
          <span className="chip chip-warn">not planned</span>
        )
    },
    { key: 'from', label: 'From', width: 190, value: r => r.from, render: r => <span title={r.from} className="block max-w-[180px] truncate text-ink-3">{r.from}</span> }
  ];

  const dsCols: Col<any>[] = [
    { key: 'name', label: 'Name', value: d => d.name, render: d => <span className="font-medium">{d.name}</span>, width: '30%' },
    { key: 'source', label: 'From', value: d => d.source },
    { key: 'kind', label: 'Holds', value: d => (KIND_LABELS as any)[d.kind] },
    { key: 'rows', label: 'Rows', num: true, value: d => d.rows.length, render: d => fmt(d.rows.length) },
    { key: 'period', label: 'Dates', value: d => d.start, render: d => (d.start ? `${niceDate(d.start)} to ${niceDate(d.end)}` : '–') },
    { key: 'importedAt', label: 'Brought in', value: d => d.importedAt, render: d => niceDate(String(d.importedAt).slice(0, 10)) },
    {
      key: 'x',
      label: '',
      width: 50,
      sortable: false,
      render: d => (
        <button
          className="btn btn-ghost btn-sm btn-icon"
          aria-label={`Remove ${d.name}`}
          onClick={ev => {
            ev.stopPropagation();
            wsDestructive(`“${d.name}” removed`, () => {
              project.datasets = project.datasets.filter((x: any) => x !== d);
              S.perfMemo = null;
            });
          }}
        >
          <Trash size={14} />
        </button>
      )
    }
  ];

  return (
    <div>
      <PageHead
        title="Keywords"
        lead="Every search term the project knows: from the plan, your keyword tools and Search Console. Pick the ones that have no page yet and give them one."
        actions={
          <>
            <Menu
              trigger={
                <button className="btn btn-outline">
                  <DownloadSimple size={16} /> Sample files
                </button>
              }
              items={[
                { heading: 'See what a file should look like' },
                { label: 'Search Console export (ZIP)', onSelect: () => downloadBlob('gsc-export-sample.zip', sampleGscZip()) },
                { label: 'Search Console, two periods (CSV)', onSelect: () => download('gsc-compare-sample.csv', sampleCompareCsv(), 'text/csv') },
                ...Object.entries(SAMPLE_FILES as Record<string, any>).map(([k, f]) => ({ label: f.label || k, onSelect: () => download(k, f.text, 'text/plain') }))
              ]}
            />
            <button className="btn" onClick={() => setImporting(true)}>
              <UploadSimple size={16} /> Bring in data
            </button>
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile accent label="Search terms known" value={fmt(rows.length)} note={`${fmt(rows.filter(r => r.question).length)} are questions`} info="Unique keywords and questions across the plan and every imported file." />
        <StatTile label="Without a page" value={fmt(unmapped)} note="not planned yet" info="Terms that no page of the plan targets, as a main keyword, a listed keyword or a question." onOpen={() => setOnly('unmapped')} />
        <StatTile label="Monthly searches" value={fmt(totalVol)} note="where volume is known" info="Sum of monthly search volume for the terms that have a volume from a keyword tool." />
        <StatTile label="Files brought in" value={project.datasets.length} note="tables kept with this project" info="Tables kept with this project: Search Console, analytics, keyword tools, crawls." onOpen={() => setParams({ tab: 'files' }, { replace: true })} />
      </div>

      <div className="mb-4 overflow-x-auto">
        <TabBar
          value={tab}
          onChange={t => {
            setSel(new Set());
            setParams(t === 'keywords' ? {} : { tab: t }, { replace: true });
          }}
          tabs={[
            { id: 'keywords', label: 'Keywords', count: rows.filter(r => !r.question).length },
            { id: 'questions', label: 'Questions', icon: <Question size={15} />, count: rows.filter(r => r.question).length },
            { id: 'files', label: 'Imported files', icon: <Database size={15} />, count: project.datasets.length }
          ]}
        />
      </div>

      {tab === 'files' ? (
        <section className="tile">
          {project.datasets.length ? (
            <DataTable columns={dsCols} rows={project.datasets} rowKey={d => d.id} searchPlaceholder="Find a file" onRowClick={d => setViewing(d)} pageSize={20} />
          ) : (
            <Empty
              icon={<Database size={22} />}
              title="No data yet"
              text="Start with the Search Console performance export: it powers the performance screen, the quick wins and the rank tracker. Keyword tool exports add volume and difficulty."
              action={
                <button className="btn" onClick={() => setImporting(true)}>
                  <UploadSimple size={15} /> Bring in data
                </button>
              }
            />
          )}
        </section>
      ) : (
        <section className="tile">
          {base.length ? (
            <DataTable
              columns={cols}
              rows={shown}
              rowKey={r => r.kw}
              initialSort={{ key: 'volume', dir: -1 }}
              pageSize={25}
              searchPlaceholder={tab === 'questions' ? 'Find a question' : 'Find a keyword'}
              exportName={tab}
              toolbar={
                <>
                  <Select
                    pill
                    size="sm"
                    ariaLabel="Which terms to show"
                    value={only}
                    onChange={setOnly}
                    className="!w-[190px]"
                    options={[
                      { value: '', label: 'All terms' },
                      { value: 'unmapped', label: 'Without a page' },
                      { value: 'mapped', label: 'Already planned' },
                      { value: 'page2', label: 'Ranking 11 to 20' }
                    ]}
                  />
                  {chosen.length > 0 && (
                    <>
                      <Select pill size="sm" ariaLabel="Where to put the ticked terms" value={target} onChange={setTarget} placeholder={`Put ${chosen.length} ticked on…`} className="!w-[250px]" options={[...clusterOpts, ...pageOpts]} />
                      <button className="btn btn-sm" disabled={!target} onClick={apply}>
                        <Plus size={13} /> Add
                      </button>
                    </>
                  )}
                </>
              }
            />
          ) : (
            <Empty
              icon={<Database size={22} />}
              title={tab === 'questions' ? 'No questions yet' : 'No keywords yet'}
              text="Bring in a keyword tool export or the Search Console file, or add keywords on a page's brief."
              action={
                <button className="btn" onClick={() => setImporting(true)}>
                  <UploadSimple size={15} /> Bring in data
                </button>
              }
            />
          )}
        </section>
      )}

      <ImportDialog open={importing} onOpenChange={setImporting} />
      <Dialog open={!!viewing} onOpenChange={o => !o && setViewing(null)} width={980} title={viewing?.name || ''} description={viewing ? `${viewing.source} · ${(KIND_LABELS as any)[viewing.kind]} · ${fmt(viewing.rows.length)} rows` : ''}>
        {viewing && (
          <DataTable
            columns={(viewing.cols as string[]).map((c, i) => ({ key: c, label: (FIELDS as any)[c]?.label || c, num: !!(FIELDS as any)[c]?.num, value: (r: any[]) => r[i], render: (r: any[]) => <span className="block max-w-[320px] truncate">{String(r[i] ?? '')}</span> }))}
            rows={viewing.rows as any[][]}
            rowKey={(_, i) => String(i)}
            pageSize={12}
            exportName={viewing.name}
          />
        )}
      </Dialog>
    </div>
  );
}
