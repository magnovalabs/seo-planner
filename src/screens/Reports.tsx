// Reports: a client-ready report built from the numbers already in the project, and exports of the plan.
import { useDeferredValue } from 'react';
import { ArrowSquareOut, CalendarBlank, DownloadSimple, Image as ImageIcon, Table, Trash } from '@phosphor-icons/react';
import { download, toast } from '@/engine/host.js';
import { perfIndex } from '@/engine/performance.js';
import { buildReport, exportCsv, icsFor } from '@/engine/report.js';
import { slugify, today } from '@/engine/utils.js';
import { allPages, commit, current, projectExtras, useDerived } from '@/store';
import { Check2, Field, FileButton, PageHead, Tile, cn } from '@/ui/kit';

const SECTIONS: { key: string; label: string; needs?: string }[] = [
  { key: 'kpis', label: 'Search performance (clicks, impressions, click rate, position)' },
  { key: 'pages', label: 'Top pages' },
  { key: 'queries', label: 'Top search queries' },
  { key: 'tracked', label: 'Keyword rankings (the tracked keywords)' },
  { key: 'content', label: 'Content plan progress' },
  { key: 'clusters', label: 'Topic clusters' },
  { key: 'ai', label: 'AI search visibility' },
  { key: 'notes', label: 'What we did (the change log)' }
];
const COLOURS = ['#3c1834', '#b5397f', '#5b4bd1', '#1f5f8b', '#2f7a45', '#a8402f', '#1f2937'];

export default function Reports() {
  const { client, project } = current();
  const brand = projectExtras().brand as Record<string, any>;
  brand.sections ||= Object.fromEntries(SECTIONS.map(s => [s.key, true]));
  brand.color ||= COLOURS[0];
  const t = project.tracking;
  t.goals ||= {};
  const title = brand.title ?? `SEO report · ${client.name}`;
  const set = (k: string, v: any) => {
    brand[k] = v;
    commit();
  };

  const html = useDerived(() => buildReport({ title, agency: brand.agency || '', logo: brand.logo || '', color: brand.color, summary: brand.summary || '', next: brand.next || '', sections: brand.sections, internal: false }) as string);
  const preview = useDeferredValue(html);
  const hasPerf = !!(perfIndex() as any).a;
  const due = allPages().filter(e => e.page.meta.due).length;
  const fileBase = slugify(title, false) || 'seo-report';

  const openReport = () => {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const pickLogo = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > 300_000) return toast('That picture is over 300 KB. Use a smaller logo file so the report stays light.');
    const r = new FileReader();
    r.onload = () => set('logo', String(r.result));
    r.readAsDataURL(f);
  };

  return (
    <div>
      <PageHead
        title="Reports"
        lead="A report the client can read in five minutes, built from the Search Console numbers, the plan and the change log already in this project."
        actions={
          <>
            <button className="btn btn-outline" onClick={() => download(`${fileBase}-${today()}.html`, html, 'text/html')}>
              <DownloadSimple size={16} /> Download the report
            </button>
            <button className="btn" onClick={openReport}>
              <ArrowSquareOut size={16} /> Open it to print or save as PDF
            </button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Tile title="What the report says">
            <div className="grid gap-4">
              <Field label="Report title">
                <input className="input" value={title} onChange={e => set('title', e.target.value)} />
              </Field>
              <Field label="Prepared by" hint="Your name or agency, shown at the top and in the footer.">
                <input className="input" value={brand.agency || ''} placeholder="e.g. Northlight SEO" onChange={e => set('agency', e.target.value)} />
              </Field>
              <Field label="Summary" hint="Two or three plain sentences: what moved and why. Markdown works.">
                <textarea className="input min-h-[110px]" value={brand.summary || ''} placeholder="Clicks rose 18% after the pricing guide went live…" onChange={e => set('summary', e.target.value)} />
              </Field>
              <Field label="Next steps" hint="What you will do next month. One per line reads best.">
                <textarea className="input min-h-[90px]" value={brand.next || ''} placeholder={'- Publish the two location pages\n- Refresh the implant cost guide'} onChange={e => set('next', e.target.value)} />
              </Field>
            </div>
          </Tile>

          <Tile title="What goes in" info="Sections with nothing to show are left out by themselves.">
            <div className="flex flex-col gap-2.5">
              {SECTIONS.map(s => (
                <Check2
                  key={s.key}
                  checked={!!brand.sections[s.key]}
                  onChange={v => {
                    brand.sections[s.key] = v;
                    commit();
                  }}
                  label={s.label}
                />
              ))}
            </div>
            {!hasPerf && <div className="well hatch mt-4 px-4 py-3 text-[13px] text-ink-3">No Search Console numbers in this project yet, so the performance sections stay empty. Bring a file in under Keywords.</div>}
          </Tile>

          <Tile title="Goals and look">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Clicks goal for the period" info="Shown as a progress bar under Clicks.">
                <input
                  className="input"
                  inputMode="numeric"
                  value={t.goals.clicks || ''}
                  placeholder="e.g. 5000"
                  onChange={e => {
                    t.goals.clicks = e.target.value.replace(/[^\d]/g, '');
                    commit();
                  }}
                />
              </Field>
              <Field label="Published pages goal" info="Shown as a progress bar under Published.">
                <input
                  className="input"
                  inputMode="numeric"
                  value={t.goals.published || ''}
                  placeholder="e.g. 24"
                  onChange={e => {
                    t.goals.published = e.target.value.replace(/[^\d]/g, '');
                    commit();
                  }}
                />
              </Field>
            </div>
            <div className="mt-4">
              <div className="t-label mb-2">Report colour</div>
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Report colour">
                {COLOURS.map(c => (
                  <button key={c} role="radio" aria-checked={brand.color === c} aria-label={c} onClick={() => set('color', c)} className={cn('h-8 w-8 rounded-full border-2 transition-transform hover:scale-105', brand.color === c ? 'border-ink' : 'border-transparent')} style={{ background: c, boxShadow: 'inset 0 0 0 2px var(--tile)' }} />
                ))}
                <input className="input input-sm !w-[110px] font-mono" aria-label="Colour as a hex code" value={brand.color} onChange={e => /^#?[0-9a-fA-F]{0,6}$/.test(e.target.value) && set('color', e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value)} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {brand.logo ? <img src={brand.logo} alt="Logo on the report" className="h-9 max-w-[140px] rounded-[6px] bg-well object-contain p-1" /> : null}
              <FileButton accept="image/png,image/jpeg,image/svg+xml,image/webp" onFiles={pickLogo} className="btn btn-outline btn-sm">
                <ImageIcon size={14} /> {brand.logo ? 'Change the logo' : 'Add a logo'}
              </FileButton>
              {brand.logo && (
                <button className="btn btn-ghost btn-sm" onClick={() => set('logo', '')}>
                  <Trash size={14} /> Remove
                </button>
              )}
            </div>
          </Tile>

          <section className="tile tile-dark">
            <div className="t-tile">Take the plan out</div>
            <p className="mt-1 text-[13.5px] opacity-80">For a spreadsheet, a calendar, or a colleague who does not use this tool.</p>
            <div className="mt-4 flex flex-col gap-2">
              <button className="btn btn-white justify-start" onClick={() => exportCsv()}>
                <Table size={16} /> The whole plan as a spreadsheet (.csv)
              </button>
              <button
                className="btn btn-white justify-start"
                disabled={!due}
                onClick={() => {
                  download(`content-calendar-${today()}.ics`, icsFor(allPages()), 'text/calendar');
                  toast(`${due} dated page${due === 1 ? '' : 's'} saved as a calendar file. Open it in Google Calendar, Outlook or Apple Calendar.`);
                }}
              >
                <CalendarBlank size={16} /> Due dates as a calendar file (.ics){due ? '' : ' · no due dates set'}
              </button>
            </div>
          </section>
        </div>

        <Tile title="Preview" sub="This is the report as the client will see it." pad={false} className="self-start xl:sticky xl:top-4">
          <div className="p-3 pt-0">
            <iframe title="Report preview" srcDoc={preview} sandbox="allow-modals allow-scripts" className="h-[78vh] w-full rounded-[14px] border border-line bg-white" />
          </div>
        </Tile>
      </div>
    </div>
  );
}
