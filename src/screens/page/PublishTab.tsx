// Getting the page out: straight into WordPress as a draft, or as HTML / Markdown, with its schema code.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowSquareOut, CheckCircle, Copy, DownloadSimple, PlugsConnected, WarningCircle } from '@phosphor-icons/react';
import { mdToHtml } from '@/engine/content.js';
import { copyText, download, toast } from '@/engine/host.js';
import { audit, jsonLd, keywordIndex, pageUrl } from '@/engine/seo.js';
import { filledRows, nameOf, rawName, slugify } from '@/engine/utils.js';
import { analyzeContent, contentScore } from '@/lib/content';
import { wpReady, wpSave, wpStatus, type WpConnection } from '@/lib/wordpress';
import { allPages, commit, projectExtras, type PageEntry } from '@/store';
import { Check2, CodeBlock, Field, Select, Tile, confirmDialog, niceDate } from '@/ui/kit';

const STATUSES = ['draft', 'pending', 'publish'] as const;
const known = (s?: string): s is (typeof STATUSES)[number] => !!s && (STATUSES as readonly string[]).includes(s);

const escape = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export default function PublishTab({ e }: { e: PageEntry }) {
  const nav = useNavigate();
  const p = e.page,
    b = p.brief;
  const md: string = b['Content'] || '';
  const wp = projectExtras().wp as WpConnection;
  const ready = wpReady(wp);
  const sent = p.meta.wp as { id: number; type: 'posts' | 'pages'; link: string; editLink: string; status: string; at: string; site?: string } | undefined;
  const [type, setType] = useState<'posts' | 'pages'>(sent?.type || (e.type === 'Site page' ? 'pages' : wp.postType || 'posts'));
  const [status, setStatus] = useState<'draft' | 'pending' | 'publish'>(known(sent?.status) ? sent.status : wp.status || 'draft');
  // false until a status is chosen here: an update then keeps the status the post has in WordPress
  const [picked, setPicked] = useState(false);
  const [withFaq, setWithFaq] = useState(false);
  const [withSchema, setWithSchema] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const idx = keywordIndex(allPages());
  // the brief counts words too; once there is a draft, the draft's own count is the one to show
  const checks = [...(audit(e, idx) as any).checks.filter((c: any) => !(md.trim() && /^Word count/.test(c.label))), ...(md.trim() ? contentScore(e, analyzeContent(e, md)).checks : [])];
  const fails = checks.filter(c => c.state === 'fail');
  const warns = checks.filter(c => c.state === 'warn');
  const faqs = (filledRows(p, 'questions') as string[][]).filter(r => (r[1] || '').trim());
  const schema = jsonLd(e) as string;

  const h1 = md.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const title = h1 || (b.outline?.heading || '').trim() || rawName(p).trim();
  const bodyHtml = () => {
    let html = mdToHtml(md).replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/i, '');
    if (withFaq && faqs.length) html += '\n<h2>Frequently asked questions</h2>\n' + faqs.map(r => `<h3>${escape(r[0].trim())}</h3>\n<p>${escape(r[1].trim())}</p>`).join('\n');
    if (withSchema) html += '\n' + schema;
    return html;
  };
  const fullHtml = () => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escape((b['SEO title'] || title).trim())}</title>\n<meta name="description" content="${escape((b['Meta description'] || '').trim()).replace(/"/g, '&quot;')}">\n${pageUrl(p, true) ? `<link rel="canonical" href="${(b['Canonical URL'] || '').trim() || pageUrl(p, true)}">\n` : ''}${schema}\n</head>\n<body>\n<article>\n<h1>${escape(title)}</h1>\n${bodyHtml()}\n</article>\n</body>\n</html>\n`;
  const file = slugify(nameOf(p)) || 'page';

  const host = String(wp.url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const send = async () => {
    if (!md.trim()) return toast('There is no draft to send yet (Write tab).');
    setBusy(true);
    setError('');
    try {
      let id = sent && (!sent.site || sent.site === wp.url) && sent.type === type ? sent.id : undefined;
      // read what the post is in WordPress now: an editor may have published or deleted it since
      let now = id ? await wpStatus(wp, type, id) : '';
      // the status to send; none on a plain update, so WordPress keeps the post's own
      let to: 'draft' | 'pending' | 'publish' | undefined = id && !picked ? undefined : status;
      let asked = false;
      if (now === 'gone') {
        // a new copy goes in as a draft unless a status was chosen here
        to = picked ? status : 'draft';
        const live = to === 'publish';
        if (!(await confirmDialog({ title: 'The WordPress copy is gone', text: `WordPress id ${id} is no longer on ${host}. It was deleted or moved to the bin. ${live ? 'Publish this page again as a new one? It goes live straight away.' : 'Save this page as a new draft instead?'}`, okLabel: live ? 'Publish as a new one' : 'Save as a new draft' }))) return;
        id = undefined;
        now = '';
        asked = true;
      }
      const next = to ?? now;
      const ask = asked
        ? null
        : now === 'publish' && next === 'publish'
          ? { title: 'This page is live', text: `It is published on ${host}. The update shows to visitors straight away.`, okLabel: 'Update the live page' }
          : now === 'publish'
            ? { title: 'Take this page off the site?', text: `It is published on ${host}. Saving it as ${next === 'pending' ? 'pending review' : 'a draft'} removes it from the site until someone publishes it again.`, okLabel: 'Take it off the site', danger: true }
            : next === 'publish'
              ? { title: 'Publish this page live?', text: `It goes live on ${host} straight away, visible to everyone. Choose “Draft” to check it in WordPress first.`, okLabel: 'Publish live' }
              : null;
      if (ask && !(await confirmDialog(ask))) return;
      const r = await wpSave(wp, {
        id,
        type,
        status: to,
        title,
        content: bodyHtml(),
        slug: (b['URL slug'] || '').trim() || undefined,
        excerpt: (b['Meta description'] || '').trim() || undefined,
        seoTitle: (b['SEO title'] || '').trim() || undefined,
        seoDescription: (b['Meta description'] || '').trim() || undefined,
        focusKeyword: (b['Primary keyword'] || '').trim() || undefined
      });
      p.meta.wp = { id: r.id, type: r.type, link: r.link, editLink: r.editLink, status: r.status, at: new Date().toISOString().slice(0, 10), site: wp.url };
      if (r.status === 'publish') p.meta.status = 'Published';
      commit();
      if (known(r.status)) setStatus(r.status);
      setPicked(false);
      toast(id ? 'The WordPress copy is updated.' : r.status === 'publish' ? 'Published on WordPress.' : 'Saved in WordPress as a draft.');
    } catch (err: any) {
      setError(err.message || 'WordPress did not accept the page.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="tile tile-dark">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="t-title">Send to WordPress</h2>
              <p className="mt-1 max-w-[62ch] text-[13px] text-white/75">
                {ready
                  ? `Connected to ${String(wp.url).replace(/^https?:\/\//, '')} as ${wp.user}. The page goes in as a draft unless you choose otherwise.`
                  : 'Connect this project to its WordPress site once, with an application password. After that every page goes in as a draft with one click.'}
              </p>
            </div>
            {!ready && (
              <button className="btn btn-white" onClick={() => nav('/settings?tab=wordpress')}>
                <PlugsConnected size={15} /> Connect WordPress
              </button>
            )}
          </div>
          {ready && (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label={<span className="text-white/80">Save as</span>}>
                  <Select
                    value={type}
                    onChange={v => setType(v as any)}
                    options={[
                      { value: 'posts', label: 'Post (blog article)' },
                      { value: 'pages', label: 'Page' }
                    ]}
                  />
                </Field>
                <Field label={<span className="text-white/80">Status in WordPress</span>}>
                  <Select
                    value={status}
                    onChange={v => {
                      setStatus(v as any);
                      setPicked(true);
                    }}
                    options={[
                      { value: 'draft', label: 'Draft' },
                      { value: 'pending', label: 'Pending review' },
                      { value: 'publish', label: 'Published (live)' }
                    ]}
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-white/90">
                {faqs.length > 0 && <Check2 checked={withFaq} onChange={setWithFaq} label={`Add the ${faqs.length} answered question${faqs.length === 1 ? '' : 's'} as an FAQ section`} />}
                <Check2 checked={withSchema} onChange={setWithSchema} label="Add the schema code at the end (administrator accounts only)" />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button className="btn btn-white" disabled={busy} onClick={send}>
                  {busy ? 'Sending…' : sent && sent.type === type ? 'Update the WordPress copy' : status === 'publish' ? 'Publish on WordPress' : 'Save to WordPress as a draft'}
                </button>
                {sent && (
                  <>
                    <a className="btn btn-white" href={sent.editLink} target="_blank" rel="noreferrer">
                      Open in the WordPress editor <ArrowSquareOut size={14} />
                    </a>
                    {sent.link && (
                      <a className="btn btn-white" href={sent.link} target="_blank" rel="noreferrer">
                        View <ArrowSquareOut size={14} />
                      </a>
                    )}
                  </>
                )}
              </div>
              {sent && (
                <div className="mt-3 text-[12.5px] text-white/70">
                  Last sent {niceDate(sent.at)} as a {sent.type === 'pages' ? 'page' : 'post'}, status “{sent.status}”, WordPress id {sent.id}. An update keeps the status the post has in WordPress unless you choose another one above.
                </div>
              )}
              {error && <div className="mt-3 rounded-[10px] bg-white/10 px-3 py-2 text-[13px]">{error}</div>}
              <div className="mt-3 text-[12.5px] text-white/60">
                Sends the heading as the title, the draft as the content, the slug, and the meta description as the excerpt.
                {wp.seoPlugin ? ` The SEO title, description and main keyword go to ${wp.seoPlugin === 'yoast' ? 'Yoast' : 'Rank Math'} when the site lets the REST API write those fields.` : ''}
              </div>
            </>
          )}
        </section>

        <Tile title="Schema code" info="Structured data for this page: its type, the FAQ questions, the entities and the breadcrumb. Paste it into the page head, or let your SEO plugin carry it.">
          <CodeBlock text={schema} maxHeight={340} />
          <div className="t-meta mt-2">Replace the placeholder image, author and brand before it goes live. Test it with Google's Rich Results Test.</div>
        </Tile>

        <Tile title="Take the page out by hand" info="For any site that is not WordPress, or to hand the page to a developer.">
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-outline" disabled={!md.trim()} onClick={() => copyText(bodyHtml())}>
              <Copy size={15} /> Copy as HTML
            </button>
            <button className="btn btn-outline" disabled={!md.trim()} onClick={() => download(file + '.html', fullHtml(), 'text/html')}>
              <DownloadSimple size={15} /> Download .html
            </button>
            <button className="btn btn-outline" disabled={!md.trim()} onClick={() => copyText(md)}>
              <Copy size={15} /> Copy as Markdown
            </button>
            <button className="btn btn-outline" disabled={!md.trim()} onClick={() => download(file + '.md', md, 'text/markdown')}>
              <DownloadSimple size={15} /> Download .md
            </button>
          </div>
          {!md.trim() && <div className="t-meta mt-2">There is no draft yet. Write or paste it in the Write tab.</div>}
        </Tile>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Tile title="Before it goes out" info="Checks from the brief and the draft that are not passed yet. Red ones are worth fixing first.">
          {fails.length + warns.length === 0 ? (
            <div className="flex items-center gap-2 text-[13.5px]">
              <CheckCircle size={18} weight="fill" style={{ color: 'var(--rag-green)' }} /> Every check is passed.
            </div>
          ) : (
            <>
              <div className="mb-3 flex gap-2">
                <span className="chip chip-bad">{fails.length} to fix</span>
                <span className="chip chip-warn">{warns.length} to improve</span>
              </div>
              <div className="flex flex-col gap-2">
                {[...fails, ...warns].slice(0, 12).map((c, i) => (
                  <div key={i} className="flex gap-2">
                    <WarningCircle size={16} weight="fill" className="mt-[1px] flex-none" style={{ color: c.state === 'fail' ? 'var(--rag-red)' : 'var(--rag-amber)' }} />
                    <div className="min-w-0">
                      <div className="text-[13px] leading-snug">{c.label}</div>
                      <div className="t-meta leading-snug">{c.tip}</div>
                    </div>
                  </div>
                ))}
                {fails.length + warns.length > 12 && <div className="t-meta">and {fails.length + warns.length - 12} more in the Brief and Write tabs</div>}
              </div>
            </>
          )}
        </Tile>
      </div>
    </div>
  );
}
