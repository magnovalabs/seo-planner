// The brief: what the page is for, how it shows in search, what it must cover.
import { Copy, DownloadSimple, MagicWand, Sparkle } from '@phosphor-icons/react';
import { INTENTS, SCHEMAS } from '@/engine/constants.js';
import { copyText, download, textPx, toast } from '@/engine/host.js';
import { TITLE_PX } from '@/engine/meta.js';
import { audit, briefMarkdown, classifyIntent, keywordIndex, pageUrl, suggestMeta, suggestTitle } from '@/engine/seo.js';
import { nameOf, rawName, slugify } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { S, allPages, commit, type PageEntry } from '@/store';
import { Field, Select, Tile } from '@/ui/kit';
import { HalfGauge } from '@/ui/viz';
import { BText, Checklist, LengthHint, OutlineEditor, RowsEditor } from './parts';

function SerpPreview({ page }: { page: any }) {
  const b = page.brief;
  const url = pageUrl(page) || 'https://your-site.com/page-address';
  const host = url.replace(/^https?:\/\//, '').split('/')[0] || 'your-site.com';
  const path = url.replace(/^https?:\/\/[^/]+/, '').split('/').filter(Boolean);
  return (
    <div className="well px-4 py-3.5">
      <div className="t-meta mb-2">How it may look on Google</div>
      <div className="text-[12.5px] text-ink-2">
        {host}
        {path.map((x: string, i: number) => (
          <span key={i}> › {x}</span>
        ))}
      </div>
      <div className="mt-0.5 truncate text-[18px] leading-snug text-link">{(b['SEO title'] || '').trim() || rawName(page) || 'Page title'}</div>
      <div className="truncate-2 mt-0.5 text-[13.5px] leading-snug text-ink-2">{(b['Meta description'] || '').trim() || 'The meta description shows here. Write one or two lines that say what the reader gets.'}</div>
    </div>
  );
}

export default function BriefTab({ e }: { e: PageEntry }) {
  const p = e.page,
    b = p.brief;
  const idx = keywordIndex(allPages());
  const a = audit(e, idx) as { checks: any[]; score: number; words: number };
  const title = (b['SEO title'] || '').trim(),
    meta = (b['Meta description'] || '').trim();
  const titlePx = title ? Math.round(textPx(title, 20)) : 0;
  const isPillar = e.type === 'Pillar';
  const mapBrief = (S.map.brief ||= {});

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Tile title="Search target" info="The one search this page is built to win, and who it is written for.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Main keyword" info="The one search query this page should rank for. The star in the keyword table below sets it too.">
              <BText
                obj={b}
                k="Primary keyword"
                placeholder="e.g. dental implant cost"
                onAfter={v => {
                  if (!b['Page intent'] && v.trim().split(' ').length > 1) b['Page intent'] = classifyIntent(v) || '';
                }}
              />
            </Field>
            <Field label="What the searcher wants" info="Learn something, compare options, buy, or find a place. The page format has to match it.">
              <Select
                value={b['Page intent'] || ''}
                placeholder="Choose the intent"
                options={INTENTS as string[]}
                onChange={v => {
                  b['Page intent'] = v;
                  commit();
                }}
              />
            </Field>
            <Field label="Reader">
              <BText obj={b} k="Audience" placeholder="Who is this for, and what do they already know?" />
            </Field>
            <Field label="Tone of voice">
              <BText obj={b} k="Tone of voice" placeholder="e.g. plain, warm, no jargon" />
            </Field>
            <Field label="Goal of the page">
              <BText obj={b} k="Content goal" placeholder="e.g. book a consultation" />
            </Field>
            <Field label="Call to action">
              <BText obj={b} k="Call to action" placeholder="e.g. Book a free 15-minute call" />
            </Field>
            <Field label="Angle" className="md:col-span-2" info="What makes this page better or different from what ranks today.">
              <BText obj={b} k="Content angle" placeholder="What will this page do that the top results do not?" />
            </Field>
          </div>
        </Tile>

        <Tile
          title="How it shows in search"
          info="The title, description and address Google shows. The bars turn green inside the safe length."
          action={
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                if (!title) b['SEO title'] = suggestTitle(e);
                if (!meta) b['Meta description'] = suggestMeta(e);
                if (!(b['URL slug'] || '').trim()) b['URL slug'] = slugify(b['Primary keyword'] || rawName(p));
                commit();
                toast(title && meta && b['URL slug'] ? 'Title, description and address are already filled in.' : 'Filled in the empty fields from the keyword.');
              }}
            >
              <MagicWand size={14} /> Fill the empty ones
            </button>
          }
        >
          <div className="grid gap-4">
            <Field label="SEO title">
              <BText obj={b} k="SEO title" placeholder={suggestTitle(e)} />
              <LengthHint value={title.length} min={30} max={60} />
              {titlePx > TITLE_PX && <div className="t-meta mt-1 text-warn">About {titlePx} px wide. Google cuts titles at roughly {TITLE_PX} px.</div>}
            </Field>
            <Field label="Meta description">
              <BText obj={b} k="Meta description" area rows={2} placeholder={suggestMeta(e)} />
              <LengthHint value={meta.length} min={120} max={160} />
            </Field>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Website address" info="Set once for the whole project. Every page address starts with it.">
                <BText obj={mapBrief} k="Site origin" placeholder="https://your-site.com" />
              </Field>
              <Field label="Folder" info="The part of the address before the page, such as blog or services. Leave empty for a top-level page.">
                <BText obj={b} k="Parent path" placeholder={isPillar ? '' : 'blog'} />
              </Field>
              <Field label="Page address (slug)">
                <BText obj={b} k="URL slug" placeholder={slugify(b['Primary keyword'] || rawName(p)) || 'page-address'} />
              </Field>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Schema type" info="The kind of structured data this page gets. The Publish tab builds the code.">
                <Select
                  value={b['Schema type'] || ''}
                  placeholder="Chosen from the page type"
                  options={[{ value: '', label: 'Chosen from the page type' }, ...(SCHEMAS as string[])]}
                  onChange={v => {
                    b['Schema type'] = v;
                    commit();
                  }}
                />
              </Field>
              <Field label="Canonical address" info="Only when this page should point to another address as the original. Leave empty otherwise.">
                <BText obj={b} k="Canonical URL" placeholder="Leave empty to use the page's own address" />
              </Field>
            </div>
            <SerpPreview page={p} />
          </div>
        </Tile>

        <Tile
          title="Outline"
          info="The headings of the page, in order. Open a heading to add notes for the writer."
          action={
            <button className="btn btn-soft btn-sm" onClick={() => openClaudeDesk('outline', p.id)}>
              <Sparkle size={14} /> Ask Claude for an outline
            </button>
          }
        >
          <OutlineEditor page={p} />
        </Tile>

        <Tile title="Keywords" info="Every search term this page should cover, with monthly volume from your keyword tool. The star marks the main one.">
          <RowsEditor
            page={p}
            fieldKey="keywords"
            primary={b['Primary keyword'] || ''}
            onPrimary={kw => {
              b['Primary keyword'] = kw;
              commit();
            }}
            emptyText="No keywords yet. Add them here, or bring them in from the Keywords screen."
          />
        </Tile>

        <Tile title="Questions to answer" info="Real questions people ask. Short answers feed the FAQ part of the page and its schema.">
          <RowsEditor page={p} fieldKey="questions" emptyText="No questions yet. People Also Ask boxes and competitor pages are good sources." />
        </Tile>

        <Tile title="Notes for the writer" info="Anything the writer needs that is not a heading: the opening answer, proof to use, how to close.">
          <div className="grid gap-4">
            <Field label="Opening answer" hint="Answer the search in the first two or three sentences.">
              <BText obj={b} k="Introduction and quick answer" area rows={3} />
            </Field>
            <Field label="Proof and examples" hint="Data, cases, quotes, screenshots.">
              <BText obj={b} k="Examples and evidence" area rows={3} />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="How to close">
                <BText obj={b} k="Conclusion and next step" area rows={3} />
              </Field>
              <Field label="Pictures and alt text">
                <BText obj={b} k="Image and alt text notes" area rows={3} />
              </Field>
            </div>
            <Field label="Review notes">
              <BText obj={b} k="Editorial review notes" area rows={2} placeholder="Fact checks, tone, compliance." />
            </Field>
          </div>
        </Tile>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Tile title="Brief quality" info="Share of the on-page checklist this page passes. A half-done check counts half.">
          <div className="flex justify-center">
            <HalfGauge value={a.score} size={200} sub={a.score >= 80 ? 'Ready to write' : a.score >= 50 ? 'Getting there' : 'Needs work'} />
          </div>
          <div className="mt-4">
            <Checklist checks={a.checks} />
          </div>
        </Tile>
        <section className="tile tile-dark">
          <h2 className="t-title">Hand the brief over</h2>
          <p className="mt-1 text-[13px] text-white/75">One Markdown file with the target, the outline, the keywords and the checklist. Send it to {(p.meta.owner || '').trim() || 'the writer'}.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-white btn-sm" onClick={() => copyText(briefMarkdown(e, idx))}>
              <Copy size={14} /> Copy
            </button>
            <button className="btn btn-white btn-sm" onClick={() => download((slugify(nameOf(p)) || 'brief') + '.md', briefMarkdown(e, idx), 'text/markdown')}>
              <DownloadSimple size={14} /> Download .md
            </button>
            <button className="btn btn-white btn-sm" onClick={() => openClaudeDesk('brief', p.id)}>
              <Sparkle size={14} /> Let Claude fill it
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
