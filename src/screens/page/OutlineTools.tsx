// Tools around a page's outline: the headings as a tree graph, one home heading per keyword, importing an
// outline written elsewhere, and picking keywords and questions from the project's keyword data.
import { useState } from 'react';
import { MagicWand, UploadSimple } from '@phosphor-icons/react';
import { readFileText } from '@/engine/files.js';
import { destructive, toast } from '@/engine/host.js';
import { applyStructure, parseStructure } from '@/engine/importers.js';
import { assignKeyword, autoMapKeywords, fixOutline, keywordMapping, makeNode, outlineId, sigWords, walkOutline } from '@/engine/outline.js';
import { filledRows, level, normalize, rawName, slugify } from '@/engine/utils.js';
import { keywordPool, type KwRow } from '@/lib/insights';
import { commit, useDerived } from '@/store';
import { Check2, Dialog, Field, FileButton, SearchInput, Select, cn } from '@/ui/kit';
import TreeGraph, { type GNode, type LegendItem } from '@/ui/TreeGraph';
import { fmt } from '@/ui/viz';
import { jumpToHeading } from './parts';

// ---------- structure graph
const LEVEL_COLOR = ['', 'var(--magenta)', 'var(--violet)', 'var(--viz-mid)', 'var(--ink-3)', 'var(--ink-3)', 'var(--ink-3)'];
const LEAF: Record<string, string> = { Keyword: '#c2410c', Entity: '#0e7490', Question: '#be185d', 'AI query': '#7c3aed', 'Internal link': '#15803d' };
const LEAVES = [
  { key: 'keywords', label: 'Keywords', kind: 'Keyword' },
  { key: 'entities', label: 'Entities', kind: 'Entity' },
  { key: 'questions', label: 'Questions', kind: 'Question' },
  { key: 'ai', label: 'AI queries', kind: 'AI query' },
  { key: 'links', label: 'Links', kind: 'Internal link' }
] as const;
type LeafKey = (typeof LEAVES)[number]['key'];
const LEAF_PREFS = 'seo-planner-outline-leaves';

/** The page's headings as a tree, with what each section covers as leaves. Downloads as SVG or PNG. */
export function StructureGraph({ page }: { page: any }) {
  const [show, setShowState] = useState<Record<LeafKey, boolean>>(() => {
    try {
      return { keywords: true, entities: false, questions: false, ai: false, links: false, ...JSON.parse(localStorage.getItem(LEAF_PREFS) || '{}') };
    } catch {
      return { keywords: true, entities: false, questions: false, ai: false, links: false };
    }
  });
  const setShow = (k: LeafKey, v: boolean) => {
    const next = { ...show, [k]: v };
    setShowState(next);
    try {
      localStorage.setItem(LEAF_PREFS, JSON.stringify(next));
    } catch {
      /* private window */
    }
  };
  const root = page.brief.outline;
  if (!root) return <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">Start the outline to see it as a graph.</div>;

  const build = (node: any, lvl: number): GNode => {
    const leaves: GNode[] = [];
    const add = (kind: string, label: string, tip: [string, string][]) =>
      leaves.push({
        id: outlineId(node) + ':' + kind + ':' + leaves.length,
        label,
        kind,
        shape: 'diamond',
        r: 4,
        color: LEAF[kind],
        search: label,
        tip: [...tip, ['Heading', `H${lvl}: ${node.heading.trim() || 'Untitled'}`]],
        actions: [{ label: 'Edit the heading', onClick: () => jumpToHeading(node) }]
      });
    if (show.keywords)
      filledRows(node, 'keywords').forEach((r: string[]) =>
        add('Keyword', r[0].trim() + (Number(r[1]) ? ' · ' + fmt(Number(r[1])) : ''), [
          ['Keyword', r[0]],
          ['Type', r[3]],
          ['Monthly searches', r[1]],
          ['Intent', r[2]]
        ])
      );
    if (show.entities) node.entities.filter((x: string) => x.trim()).forEach((x: string) => add('Entity', x.trim(), [['Entity', x]]));
    if (show.questions)
      filledRows(node, 'questions').forEach((r: string[]) =>
        add('Question', r[0].trim(), [
          ['Question', r[0]],
          ['Answer', r[1]]
        ])
      );
    if (show.ai)
      filledRows(node, 'aiCoverage').forEach((r: string[]) =>
        add('AI query', r[0].trim(), [
          ['Query', r[0]],
          ['AI model', r[1]],
          ['Cited?', r[3]]
        ])
      );
    if (show.links)
      filledRows(node, 'links').forEach((r: string[]) =>
        add('Internal link', (r[1] || r[0]).trim(), [
          ['Links to', r[0]],
          ['Anchor text', r[1]]
        ])
      );
    const kw = filledRows(node, 'keywords').length,
      ents = node.entities.filter((x: string) => x.trim()).length;
    return {
      id: outlineId(node),
      label: node.heading.trim() || 'Untitled H' + lvl,
      kind: 'H' + lvl + ' heading',
      color: LEVEL_COLOR[lvl] || 'var(--ink-3)',
      r: Math.max(4.5, 11 - lvl * 1.3),
      bold: lvl <= 2,
      big: lvl === 1,
      sub: `H${lvl} · ${kw} keyword${kw === 1 ? '' : 's'}` + (ents ? ` · ${ents} entit${ents === 1 ? 'y' : 'ies'}` : ''),
      search: node.heading,
      tip: [
        ['Level', 'H' + lvl],
        ['Keywords', filledRows(node, 'keywords').map((r: string[]) => r[0].trim()).join(', ')],
        ['Entities', node.entities.filter((x: string) => x.trim()).join(', ')],
        ['Questions', filledRows(node, 'questions').length || ''],
        ['Notes', node.suggestions]
      ],
      actions: [{ label: 'Edit the heading', onClick: () => jumpToHeading(node) }],
      children: [...node.children.map((c: any) => build(c, c.level ?? Math.min(lvl + 1, 6))), ...leaves]
    };
  };

  const legend: LegendItem[] = [
    { color: LEVEL_COLOR[1], label: 'H1' },
    { color: LEVEL_COLOR[2], label: 'H2' },
    { color: LEVEL_COLOR[3], label: 'H3' },
    { color: LEVEL_COLOR[4], label: 'H4 to H6' },
    ...LEAVES.filter(l => show[l.key]).map(l => ({ color: LEAF[l.kind], label: l.kind, shape: 'diamond' as const }))
  ];

  return (
    <TreeGraph
      data={build(root, 1)}
      stateKey={'outline:' + page.id}
      label="Content structure graph"
      fileName={'content-structure-' + (slugify(rawName(page)) || 'page')}
      labelLength={50}
      rowHeight={28}
      showSub={false}
      readableZoom={0.85}
      stageClass="h-[min(60vh,520px)] min-h-[360px]"
      legend={legend}
      controls={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {LEAVES.map(l => (
            <Check2 key={l.key} checked={show[l.key]} onChange={v => setShow(l.key, v)} label={l.label} />
          ))}
        </div>
      }
    />
  );
}

// ---------- keyword mapping
/** Every keyword of the page with the heading it lives under. One home per keyword avoids repeating it everywhere. */
export function KeywordMapping({ page }: { page: any }) {
  const root = page.brief.outline;
  const rows = keywordMapping(page) as { kw: string; vol: string; source: string; from: string; node: any }[];
  const primary = normalize(page.brief['Primary keyword'] || '');
  if (!rows.length) return <div className="well hatch px-4 py-5 text-center text-[13px] text-ink-3">Add keywords or autocomplete ideas below, then give each one a home heading here.</div>;
  if (!root) return <div className="well hatch px-4 py-5 text-center text-[13px] text-ink-3">Start the outline first. Then every keyword gets a heading to live under.</div>;
  const heads: { n: any; l: number; depth: number }[] = [];
  walkOutline(root, (n: any, l: number, path: any[]) => heads.push({ n, l, depth: path.length }));
  const mapped = rows.filter(r => r.node).length;
  const pct = Math.round((mapped / rows.length) * 100);
  const opts = [{ value: '', label: 'Not placed yet' }, ...heads.map((h, i) => ({ value: String(i), label: '  '.repeat(h.depth) + 'H' + h.l + ' · ' + (h.n.heading.trim() || 'Untitled') }))];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className={cn('chip', level(pct) === 'good' ? 'chip-good' : level(pct) === 'ok' ? 'chip-warn' : 'chip-bad')}>
          {mapped} of {rows.length} keywords placed
        </span>
        <button
          className="btn btn-outline btn-sm"
          disabled={mapped === rows.length}
          onClick={() => {
            const { done, missed } = autoMapKeywords(page);
            commit();
            toast(done ? `${done} keyword${done === 1 ? '' : 's'} placed${missed ? `. ${missed} matched no heading: place those by hand.` : '.'}` : missed ? 'No heading matches the keywords left. Place them by hand or add headings.' : 'Every keyword already has a heading.');
          }}
        >
          <MagicWand size={13} /> Place the rest by matching words
        </button>
      </div>
      <div className="table-wrap" style={{ maxHeight: 420 }}>
        <table className="data" style={{ tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th>Keyword</th>
              <th style={{ width: 92 }}>Searches</th>
              <th style={{ width: '46%' }}>Heading</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.kw}>
                <td>
                  <div className={cn('break-words', normalize(r.kw) === primary && 'font-semibold')}>
                    {normalize(r.kw) === primary ? '★ ' : ''}
                    {r.kw}
                  </div>
                  <div className="t-meta truncate">{[r.source === 'Autocomplete' ? 'Autocomplete idea' : '', r.from].filter(Boolean).join(' · ')}</div>
                </td>
                <td className="num">{Number(r.vol) ? fmt(Number(r.vol)) : '–'}</td>
                <td className="!py-1">
                  <Select
                    bare
                    size="sm"
                    ariaLabel={'Heading for ' + r.kw}
                    value={r.node ? String(heads.findIndex(h => h.n === r.node)) : ''}
                    options={opts}
                    onChange={v => {
                      assignKeyword(root, r, v === '' ? null : heads[Number(v)].n);
                      commit();
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- import an outline
const OUTLINE_SOURCES = ['ChatGPT', 'Claude', 'Gemini', 'Surfer', 'Frase', 'Clearscope', 'A document', 'Other'];

/** Paste or upload an outline written elsewhere: Markdown headings, "H2:" lines, bullets, HTML, CSV or JSON. */
export function ImportOutlineDialog({ page, open, onOpenChange }: { page: any; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState('');
  const [source, setSource] = useState('ChatGPT');
  const [mode, setMode] = useState('');
  const has = !!page.brief.outline?.children?.length;
  const how = mode || (has ? 'append' : 'replace');
  let items: any[] = [],
    err = '';
  try {
    items = text.trim() ? parseStructure(text, file) : [];
  } catch (e: any) {
    err = e?.message || 'This format could not be read.';
  }
  const sum = (k: string) => items.reduce((n, it) => n + it[k].length, 0);
  const close = () => {
    onOpenChange(false);
    setText('');
    setFile('');
    setMode('');
  };
  const run = () => {
    let n = 0;
    const go = () => {
      const root = fixOutline((page.brief.outline ??= makeNode(rawName(page))));
      n = applyStructure(root, items, { mode: how, source });
    };
    if (how === 'replace' && has) destructive('Outline replaced', go);
    else {
      go();
      commit();
    }
    toast(`${n} heading${n === 1 ? '' : 's'} brought in${sum('keywords') ? `, with ${sum('keywords')} keywords` : ''}.`);
    close();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={o => (o ? onOpenChange(true) : close())}
      title="Import an outline"
      description="Paste an outline from ChatGPT, Claude, Surfer, Frase or a document. Keywords, entities and questions written under a heading come with it."
      width={680}
      footer={
        <>
          <button className="btn btn-outline" onClick={close}>
            Cancel
          </button>
          <button className="btn" disabled={!items.length} onClick={run}>
            {how === 'replace' && has ? 'Replace the outline' : 'Add the headings'}
          </button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Where it comes from" className="w-[200px]">
            <Select value={source} onChange={setSource} options={OUTLINE_SOURCES} />
          </Field>
          <Field label="What to do with the current headings" className="min-w-[220px] flex-1">
            <Select
              value={how}
              onChange={setMode}
              options={[
                { value: 'append', label: 'Keep them, add these below' },
                { value: 'replace', label: 'Replace them' }
              ]}
            />
          </Field>
          <FileButton
            accept=".md,.txt,.csv,.tsv,.json,.html,.htm"
            className="btn btn-outline"
            onFiles={async f => {
              setFile(f[0].name);
              setText(await readFileText(f[0]));
            }}
          >
            <UploadSimple size={15} /> Open a file
          </FileButton>
        </div>
        <textarea
          className="textarea font-mono !text-[12.5px]"
          rows={9}
          value={text}
          aria-label="The outline to import"
          placeholder={'# How to choose a dental implant\n## What a dental implant is\nKeywords: implant post, abutment\nEntities: titanium, zirconia\n### How long it lasts\n## What it costs\nQuestions: Is it worth it? Does insurance pay?\n\n“H2: Heading” lines, bullet lists, HTML <h2> tags, CSV (Level, Heading, Keywords) and JSON work too.'}
          onChange={e => {
            setText(e.target.value);
            setFile('');
          }}
        />
        {err ? (
          <div className="chip chip-bad">Could not read this format: {err}</div>
        ) : items.length ? (
          <div className="well max-h-[220px] overflow-auto px-3 py-2.5">
            <div className="t-label mb-1.5">
              {items.length} heading{items.length === 1 ? '' : 's'} found
              {sum('keywords') ? ` · ${sum('keywords')} keywords` : ''}
              {sum('entities') ? ` · ${sum('entities')} entities` : ''}
              {sum('questions') ? ` · ${sum('questions')} questions` : ''}
            </div>
            {items.slice(0, 80).map((it, i) => (
              <div key={i} className="flex items-center gap-1.5 py-0.5 text-[13px]" style={{ paddingLeft: (it.level - 1) * 14 }}>
                <span className="chip !h-[18px] !px-1.5 !text-[10px] font-bold">H{it.level}</span>
                <span className="truncate">{it.heading}</span>
              </div>
            ))}
          </div>
        ) : (
          text.trim() && <div className="t-meta">No headings found yet. Start heading lines with # or ## or “H2:”.</div>
        )}
      </div>
    </Dialog>
  );
}

// ---------- pick from the keyword data
/** The project's keywords (plan, keyword files, Search Console) with the ones closest to this page first. */
export function PickKeywordsDialog({ page, kind, open, onOpenChange }: { page: any; kind: 'keywords' | 'questions'; open: boolean; onOpenChange: (o: boolean) => void }) {
  const pool = useDerived(keywordPool);
  const [q, setQ] = useState('');
  const [related, setRelated] = useState(true);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const list: string[][] = (page.plan[kind] ||= []);
  const have = new Set(list.map(r => normalize(r[0])));
  const mine = sigWords([page.brief['Primary keyword'], rawName(page)].filter(Boolean).join(' '));
  const needle = normalize(q);
  type Row = KwRow & { rel: number };
  const rows: Row[] = pool
    .filter(r => (kind === 'questions' ? r.question : !r.question) && !have.has(normalize(r.kw)))
    .map(r => ({ ...r, rel: [...sigWords(r.kw)].filter(w => mine.has(w)).length }))
    .filter(r => (!related || r.rel > 0) && (!needle || normalize(r.kw).includes(needle)))
    .sort((a, b) => b.rel - a.rel || (b.volume || 0) - (a.volume || 0))
    .slice(0, 300);
  const close = () => {
    onOpenChange(false);
    setSel(new Set());
    setQ('');
  };
  const add = () => {
    let n = 0;
    for (const r of rows) {
      if (!sel.has(r.kw)) continue;
      list.push(kind === 'questions' ? [r.kw, '', r.from] : [r.kw, r.volume ? String(r.volume) : '', r.intent, r.from]);
      n++;
    }
    commit();
    toast(`${n} ${kind === 'questions' ? 'question' : 'keyword'}${n === 1 ? '' : 's'} added.`);
    close();
  };
  const toggle = (kw: string, v: boolean) => {
    const n = new Set(sel);
    v ? n.add(kw) : n.delete(kw);
    setSel(n);
  };
  const word = kind === 'questions' ? 'question' : 'keyword';
  return (
    <Dialog
      open={open}
      onOpenChange={o => (o ? onOpenChange(true) : close())}
      title={kind === 'questions' ? 'Pick questions from your data' : 'Pick keywords from your data'}
      description="From the plan, the keyword files you brought in and Search Console. Each row keeps where it came from."
      width={720}
      footer={
        <>
          <button className="btn btn-outline" onClick={close}>
            Cancel
          </button>
          <button className="btn" disabled={!sel.size} onClick={add}>
            Add {sel.size || ''} {word}
            {sel.size === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder={`Find a ${word}`} className="w-[240px] max-w-full" />
        <Check2 checked={related} onChange={setRelated} label="Only ones that share a word with this page" />
      </div>
      {rows.length ? (
        <div className="table-wrap" style={{ maxHeight: 380 }}>
          <table className="data" style={{ tableLayout: 'fixed' }}>
            <thead>
              <tr>
                <th style={{ width: 44 }} />
                <th>{kind === 'questions' ? 'Question' : 'Keyword'}</th>
                <th style={{ width: 92 }}>Searches</th>
                <th style={{ width: 84 }}>Position</th>
                <th style={{ width: 150 }}>From</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.kw}>
                  <td>
                    <Check2 checked={sel.has(r.kw)} onChange={v => toggle(r.kw, v)} />
                  </td>
                  <td>
                    <div className="break-words">{r.kw}</div>
                    {r.page && <div className="t-meta truncate">already on “{r.page}”</div>}
                  </td>
                  <td className="num">{r.volume ? fmt(r.volume) : '–'}</td>
                  <td className="num">{r.position != null ? r.position.toFixed(1) : '–'}</td>
                  <td className="t-meta truncate" title={r.from}>
                    {r.from}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="well hatch px-4 py-6 text-center text-[13px] text-ink-3">
          {pool.length ? `No ${word}s match. Untick “Only ones that share a word” to see every ${word}.` : 'No keyword data yet. Bring in a keyword file or Search Console data on the Keywords screen.'}
        </div>
      )}
    </Dialog>
  );
}
