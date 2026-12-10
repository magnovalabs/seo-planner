// Internal linking for one page: what it should link to, where the draft already names another
// page of the project without linking it, and which other drafts should link here.
import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight, LinkSimple, MagicWand, Sparkle } from '@phosphor-icons/react';
import { kwRegex } from '@/engine/content.js';
import { destructive, toast } from '@/engine/host.js';
import { pageUrl, suggestLinks } from '@/engine/seo.js';
import { nameOf, normalize, pathKey, rawName } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { analyzeContent } from '@/lib/content';
import { allPages, commit, type PageEntry } from '@/store';
import { StatTile, Tile, Tip } from '@/ui/kit';
import { RowsEditor } from './parts';

/** First place in a Markdown draft where a phrase stands as plain text: not in a heading, not already inside a link. */
export function findUnlinked(md: string, phrase: string) {
  if (!md || phrase.trim().length < 4) return null;
  const spans: [number, number][] = [];
  for (const m of md.matchAll(/!?\[[^\]]*\]\([^)]*\)/g)) spans.push([m.index!, m.index! + m[0].length]);
  for (const m of md.matchAll(/^#{1,6}\s.*$/gm)) spans.push([m.index!, m.index! + m[0].length]);
  let re: RegExp;
  try {
    re = kwRegex(phrase.trim());
  } catch {
    return null;
  }
  for (const m of md.matchAll(re)) {
    const i = m.index!;
    if (spans.some(([s, e]) => i >= s && i < e)) continue;
    const from = Math.max(0, i - 50),
      to = Math.min(md.length, i + m[0].length + 50);
    return { index: i, text: m[0], before: (from ? '…' : '') + md.slice(from, i).replace(/\s+/g, ' '), after: md.slice(i + m[0].length, to).replace(/\s+/g, ' ') + (to < md.length ? '…' : '') };
  }
  return null;
}
const phraseOf = (page: any) => ((page.brief?.['Primary keyword'] || '').trim() || rawName(page).trim()) as string;

export default function LinksTab({ e }: { e: PageEntry }) {
  const p = e.page;
  const md: string = p.brief['Content'] || '';
  const a = useMemo(() => analyzeContent(e, md), [e.page, md]); // eslint-disable-line react-hooks/exhaustive-deps
  const myUrl = pageUrl(p);
  const myPhrase = phraseOf(p);
  const others = allPages().filter(o => o.page !== p);

  const linked = new Set(a.internal.map(l => pathKey(l.url)));
  const out = others
    .map(o => {
      const url = pageUrl(o.page);
      if (url && linked.has(pathKey(url))) return null;
      const hit = findUnlinked(md, phraseOf(o.page));
      return hit ? { o, url, hit } : null;
    })
    .filter(Boolean) as { o: PageEntry; url: string; hit: NonNullable<ReturnType<typeof findUnlinked>> }[];

  const inbound = others
    .map(o => {
      const omd: string = o.page.brief?.['Content'] || '';
      if (!omd.trim()) return null;
      if (myUrl && new RegExp(`\\]\\([^)]*${pathKey(myUrl).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?\\)`).test(omd)) return null;
      const planned = (o.page.plan?.links || []).some((r: string[]) => (myUrl && pathKey(r[0] || '') === pathKey(myUrl)) || normalize(r[0]) === normalize(rawName(p)));
      const hit = findUnlinked(omd, myPhrase);
      return hit ? { o, hit, planned } : null;
    })
    .filter(Boolean) as { o: PageEntry; hit: NonNullable<ReturnType<typeof findUnlinked>>; planned: boolean }[];

  const placed = a.linkTargets.filter(x => x.ok).length;

  const insert = (x: (typeof out)[number]) => {
    destructive(`Linked “${x.hit.text}” to ${nameOf(x.o.page)}`, () => {
      p.brief['Content'] = md.slice(0, x.hit.index) + `[${x.hit.text}](${x.url})` + md.slice(x.hit.index + x.hit.text.length);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile accent label="Internal links in the draft" value={a.internal.length} note={`${a.external.length} to other sites`} info="Links in the draft that point to pages on your own site." />
        <StatTile label="Planned links placed" value={a.linkTargets.length ? placed : '–'} unit={a.linkTargets.length ? `of ${a.linkTargets.length}` : undefined} info="Links listed in the plan below that are already in the draft." />
        <StatTile label="Drafts that should link here" value={inbound.length} info="Other drafts in this project that name this page's main keyword in plain text and do not link to it yet." />
      </div>

      <Tile
        title="Links this page should carry"
        info="Target page and the words to link. Link up to the pillar or cluster page, and across to sibling topics."
        action={
          <>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                const n = suggestLinks(e) as number;
                toast(n ? `${n} link${n === 1 ? '' : 's'} added from the map: parent, pillar and sibling pages.` : 'The plan already has the parent, pillar and sibling pages.');
              }}
            >
              <MagicWand size={14} /> Suggest from the map
            </button>
            <button className="btn btn-soft btn-sm" onClick={() => openClaudeDesk('links', p.id)}>
              <Sparkle size={14} /> Ask Claude
            </button>
          </>
        }
      >
        <RowsEditor page={p} fieldKey="links" emptyText="No planned links yet. “Suggest from the map” adds the parent, the pillar and up to three sibling pages." />
        {a.linkTargets.length > 0 && md.trim() && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {a.linkTargets.map((x, i) => (
              <span key={i} className={x.ok ? 'chip chip-good' : 'chip chip-warn'}>
                {x.ok ? 'In the draft' : 'Not placed'}: {x.anchor || x.target}
              </span>
            ))}
          </div>
        )}
      </Tile>

      <Tile title="Ready to link in this draft" sub="The draft names another page of the project in plain text." info="Each row is a phrase in this draft that matches the main keyword of another page. One click turns the phrase into a link. It can be undone.">
        {out.length ? (
          <div className="flex flex-col">
            {out.map((x, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0">
                <div className="min-w-0 flex-1 basis-[300px]">
                  <div className="text-[13px] text-ink-2">
                    {x.hit.before}
                    <mark className="rounded bg-magenta-wash px-0.5 font-semibold text-ink">{x.hit.text}</mark>
                    {x.hit.after}
                  </div>
                  <div className="t-meta mt-1 flex items-center gap-1.5">
                    <ArrowRight size={12} />
                    <Link to={`/page/${encodeURIComponent(x.o.page.id)}`} className="font-medium text-link hover:underline">
                      {nameOf(x.o.page)}
                    </Link>
                    <span className="truncate">{x.url || 'no address yet'}</span>
                  </div>
                </div>
                <Tip content={x.url ? '' : 'Give that page an address (folder and slug) in its brief first.'}>
                  <span>
                    <button className="btn btn-outline btn-sm" disabled={!x.url} onClick={() => insert(x)}>
                      <LinkSimple size={13} /> Insert link
                    </button>
                  </span>
                </Tip>
              </div>
            ))}
          </div>
        ) : (
          <div className="well hatch px-4 py-5 text-center text-[13px] text-ink-3">{md.trim() ? 'Nothing found: the draft does not name another page of the project in plain text.' : 'Write or paste the draft first (Write tab).'}</div>
        )}
      </Tile>

      <Tile title="Drafts that should link here" sub={myPhrase ? `They name “${myPhrase}” without linking it.` : undefined} info="Add the link to that page's plan, then open it to place the link in its draft.">
        {inbound.length ? (
          <div className="flex flex-col">
            {inbound.map((x, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0">
                <div className="min-w-0 flex-1 basis-[300px]">
                  <Link to={`/page/${encodeURIComponent(x.o.page.id)}/links`} className="text-[13.5px] font-semibold text-link hover:underline">
                    {nameOf(x.o.page)}
                  </Link>
                  <div className="mt-0.5 text-[13px] text-ink-2">
                    {x.hit.before}
                    <mark className="rounded bg-magenta-wash px-0.5 font-semibold text-ink">{x.hit.text}</mark>
                    {x.hit.after}
                  </div>
                </div>
                {x.planned ? (
                  <span className="chip chip-good">In its plan</span>
                ) : (
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      (x.o.page.plan.links ||= []).push([myUrl || rawName(p).trim(), x.hit.text]);
                      commit();
                      toast(`Added to the link plan of “${nameOf(x.o.page)}”.`);
                    }}
                  >
                    Add to its plan
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="well hatch px-4 py-5 text-center text-[13px] text-ink-3">No other draft names this page's main keyword without linking it.</div>
        )}
      </Tile>

      <Tile title="Links to other sites" info="Sources worth citing: studies, official pages, original data. They back the claims on the page.">
        <RowsEditor page={p} fieldKey="externalLinks" emptyText="No outside sources listed yet." />
      </Tile>
    </div>
  );
}
