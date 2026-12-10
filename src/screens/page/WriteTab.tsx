// The draft: a Markdown editor on the left, a live content score on the right.
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Eye, LinkSimple, ListBullets, ListNumbers, PencilSimple, Quotes, Sparkle, TextB, TextItalic } from '@phosphor-icons/react';
import { htmlToMd, mdToHtml } from '@/engine/content.js';
import { toast } from '@/engine/host.js';
import { walkOutline } from '@/engine/outline.js';
import { escRe } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { analyzeContent, contentScore } from '@/lib/content';
import { commit, type PageEntry } from '@/store';
import { Seg, Tile, Tip, cn } from '@/ui/kit';
import { HalfGauge, Meter, fmt } from '@/ui/viz';
import { Checklist } from './parts';

function outlineMd(page: any) {
  const out: string[] = [];
  walkOutline(page.brief.outline, (n: any, lvl: number) => {
    if (!n.heading.trim()) return;
    out.push('#'.repeat(lvl) + ' ' + n.heading.trim(), '');
    if (n.suggestions.trim()) out.push('> ' + n.suggestions.trim().replace(/\n+/g, ' '), '');
  });
  return out.join('\n');
}

export default function WriteTab({ e }: { e: PageEntry }) {
  const p = e.page,
    b = p.brief;
  const md: string = b['Content'] || '';
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [marks, setMarks] = useState(true);
  const ref = useRef<HTMLTextAreaElement>(null);
  const slow = useDeferredValue(md);
  const a = useMemo(() => analyzeContent(e, slow), [e.page, slow]); // eslint-disable-line react-hooks/exhaustive-deps
  const cs = contentScore(e, a);
  const target = Number(p.meta.wordTarget) || 0;

  const set = (v: string) => {
    b['Content'] = v;
    p.meta.contentUpdated = new Date().toISOString().slice(0, 10);
    commit();
  };
  /** Wrap the selection, or put a prefix at the start of each selected line. */
  const edit = (kind: 'wrap' | 'line', x: string, y = x) => {
    const t = ref.current;
    if (!t) return;
    const s = t.selectionStart,
      en = t.selectionEnd;
    let next: string, ns: number, ne: number;
    if (kind === 'wrap') {
      const sel = md.slice(s, en) || 'text';
      next = md.slice(0, s) + x + sel + y + md.slice(en);
      ns = s + x.length;
      ne = ns + sel.length;
    } else {
      const ls = md.lastIndexOf('\n', s - 1) + 1;
      const block = md.slice(ls, en) || '';
      const lines = block.split('\n').map((l, i) => (x === '1. ' ? `${i + 1}. ` : x) + l.replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s+)/, ''));
      next = md.slice(0, ls) + lines.join('\n') + md.slice(en);
      ns = ls;
      ne = ls + lines.join('\n').length;
    }
    set(next);
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(ns, ne);
    });
  };
  const onPaste = (ev: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = ev.clipboardData.getData('text/html');
    if (!html || !/<(h[1-6]|a|strong|b|em|li|table|blockquote)\b/i.test(html)) return;
    ev.preventDefault();
    const t = ev.currentTarget;
    const piece = htmlToMd(html).trim();
    set(md.slice(0, t.selectionStart) + piece + md.slice(t.selectionEnd));
    toast('Pasted with its headings, links and lists kept.');
  };

  const previewHtml = useMemo(() => {
    let html = mdToHtml(slow);
    if (marks && a.kws.length) {
      const div = document.createElement('div');
      div.innerHTML = html;
      const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      const re = new RegExp(`(?<![\\p{L}\\p{N}])(${a.kws.map(k => escRe(k.kw)).sort((x, y) => y.length - x.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
      for (const n of nodes) {
        const txt = n.nodeValue || '';
        if (!re.test(txt)) continue;
        re.lastIndex = 0;
        const span = document.createElement('span');
        span.innerHTML = txt.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(re, '<mark>$1</mark>');
        n.replaceWith(...span.childNodes);
      }
      html = div.innerHTML;
    }
    return html;
  }, [slow, marks, a.kws]);

  const tools: { label: string; icon: React.ReactNode; run: () => void }[] = [
    { label: 'Heading (H2)', icon: <span className="text-[12px] font-bold">H2</span>, run: () => edit('line', '## ') },
    { label: 'Sub-heading (H3)', icon: <span className="text-[12px] font-bold">H3</span>, run: () => edit('line', '### ') },
    { label: 'Bold', icon: <TextB size={15} />, run: () => edit('wrap', '**') },
    { label: 'Italic', icon: <TextItalic size={15} />, run: () => edit('wrap', '*') },
    { label: 'Link', icon: <LinkSimple size={15} />, run: () => edit('wrap', '[', '](https://)') },
    { label: 'Bulleted list', icon: <ListBullets size={15} />, run: () => edit('line', '- ') },
    { label: 'Numbered list', icon: <ListNumbers size={15} />, run: () => edit('line', '1. ') },
    { label: 'Quote', icon: <Quotes size={15} />, run: () => edit('line', '> ') }
  ];
  const oldDraft = (b['Blog draft'] || '').trim();

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="tile min-w-0 self-start">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Seg
            value={mode}
            onChange={setMode}
            ariaLabel="Write or preview"
            options={[
              { value: 'write', label: 'Write', icon: <PencilSimple size={14} /> },
              { value: 'preview', label: 'Preview', icon: <Eye size={14} /> }
            ]}
          />
          {mode === 'write' ? (
            <div className="flex flex-wrap items-center gap-0.5">
              {tools.map(t => (
                <Tip key={t.label} content={t.label}>
                  <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t.label} onClick={t.run}>
                    {t.icon}
                  </button>
                </Tip>
              ))}
            </div>
          ) : (
            <button type="button" className={cn('btn btn-sm', marks ? 'btn-soft' : 'btn-outline')} aria-pressed={marks} onClick={() => setMarks(!marks)}>
              Keywords marked: {marks ? 'on' : 'off'}
            </button>
          )}
          <button className="btn btn-soft btn-sm ml-auto" onClick={() => openClaudeDesk('draft', p.id)}>
            <Sparkle size={14} /> Ask Claude for a first draft
          </button>
        </div>

        {!md.trim() && mode === 'write' && (
          <div className="well mb-3 flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="text-[13.5px] text-ink-2">The draft is empty. Start from what the brief already has:</span>
            {b.outline && (
              <button className="btn btn-outline btn-sm" onClick={() => set(outlineMd(p))}>
                Put in the outline headings
              </button>
            )}
            {oldDraft && (
              <button className="btn btn-outline btn-sm" onClick={() => set(oldDraft)}>
                Bring in the old draft field
              </button>
            )}
          </div>
        )}

        {mode === 'write' ? (
          <textarea
            ref={ref}
            className="textarea prose-editor min-h-[72vh] font-mono"
            value={md}
            spellCheck
            aria-label="Draft in Markdown"
            placeholder={'# Page heading\n\nOpen with the answer in two or three sentences.\n\n## First section\n\nWrite in Markdown: ## for headings, **bold**, [link text](https://address), - for lists.'}
            onChange={ev => set(ev.target.value)}
            onPaste={onPaste}
          />
        ) : md.trim() ? (
          <div className="prose-preview well min-h-[620px] px-6 py-5" dangerouslySetInnerHTML={{ __html: previewHtml }} />
        ) : (
          <div className="well hatch flex min-h-[300px] items-center justify-center text-[13.5px] text-ink-3">Nothing to preview yet.</div>
        )}
        <div className="t-meta mt-2">
          Paste from Google Docs or Word and the headings, links and lists stay. The draft is saved with the project as you type.
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        <Tile title="Content score" info="Every check on the draft counts once; a half-pass counts half. It compares the draft with the brief: length, structure, keywords, questions, links, readability.">
          <div className="flex justify-center">
            <HalfGauge value={md.trim() ? cs.score : 0} size={200} sub={!md.trim() ? 'No draft yet' : cs.score >= 80 ? 'Ready for review' : cs.score >= 50 ? 'Getting there' : 'Early draft'} />
          </div>
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[13px]">
              <span className="font-semibold">{fmt(a.words)} words</span>
              <span className="flex items-center gap-1.5 text-ink-3">
                target
                <input
                  className="input input-sm !w-[84px] text-right"
                  inputMode="numeric"
                  aria-label="Target word count"
                  value={p.meta.wordTarget || ''}
                  placeholder="none"
                  onChange={ev => {
                    p.meta.wordTarget = ev.target.value.replace(/\D/g, '');
                    commit();
                  }}
                />
              </span>
            </div>
            <Meter value={a.words} max={target || Math.max(800, a.words)} />
          </div>
          <div className="mt-4">
            <Checklist checks={cs.checks} />
          </div>
        </Tile>

        <Tile title="Keywords in the draft" info="How many times each target keyword appears. The main keyword should be in the first 100 words and in a heading.">
          {a.kws.length ? (
            <div className="flex flex-col gap-1.5">
              {a.kws.slice(0, 16).map(k => (
                <div key={k.kw} className="flex items-center gap-2 text-[13px]">
                  <span className={cn('dot flex-none', k.count ? '' : 'opacity-30')} style={{ background: k.count ? 'var(--rag-green)' : 'var(--ink-3)' }} />
                  <span className={cn('min-w-0 flex-1 truncate', k.primary && 'font-semibold')}>{k.kw}</span>
                  {k.primary && <span className="chip chip-magenta !h-[18px] !px-1.5 !text-[10.5px]">main</span>}
                  <span className="w-7 text-right tabular-nums text-ink-2">{k.count}</span>
                </div>
              ))}
              {a.kws.length > 16 && <div className="t-meta">and {a.kws.length - 16} more in the brief</div>}
            </div>
          ) : (
            <div className="t-meta">No target keywords in the brief yet.</div>
          )}
        </Tile>

        {(a.plan.length > 0 || a.entities.length > 0) && (
          <Tile title="Promised in the brief" info="Sections from the outline and entities from the entity map, ticked when the draft covers them.">
            {a.plan.length > 0 && (
              <>
                <div className="t-label mb-1.5">Sections</div>
                <div className="flex flex-col gap-1">
                  {a.plan.map((x, i) => (
                    <div key={i} className={cn('flex items-center gap-2 text-[13px]', x.ok && 'text-ink-3')}>
                      <span className="dot flex-none" style={{ background: x.ok ? 'var(--rag-green)' : 'var(--rag-amber)' }} />
                      <span className="truncate" style={{ paddingLeft: (x.level - 2) * 10 }}>
                        {x.text}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
            {a.entities.length > 0 && (
              <>
                <div className="t-label mb-1.5 mt-4">Entities</div>
                <div className="flex flex-wrap gap-1.5">
                  {a.entities.map(x => (
                    <span key={x.name} className={cn('chip', x.ok ? 'chip-good' : '')}>
                      {x.name}
                    </span>
                  ))}
                </div>
                <Link to={`/page/${encodeURIComponent(p.id)}/entities`} className="mt-3 inline-block text-[12.5px] font-semibold text-link hover:underline">
                  Open the entity map
                </Link>
              </>
            )}
          </Tile>
        )}
      </div>
    </div>
  );
}
