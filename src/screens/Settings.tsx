// Connections. Keys live in this browser only and are left out of every backup and shared file.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle, Eye, EyeSlash, GoogleLogo, MagnifyingGlass, PlugsConnected, Sparkle, WarningCircle } from '@phosphor-icons/react';
import { toast } from '@/engine/host.js';
import { googleToken } from '@/engine/google.js';
import { PROXY_WORKER } from '@/engine/integrations.js';
import { CLAUDE_MODELS, DEFAULT_MODEL, callClaude } from '@/lib/claude';
import { wpReady, wpTest, type WpConnection } from '@/lib/wordpress';
import { S, commit, current, projectExtras, useEngine } from '@/store';
import { CodeBlock, Field, PageHead, Select, TabBar, Tile, cn } from '@/ui/kit';

type Tab = 'claude' | 'wordpress' | 'search' | 'google';
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'claude', label: 'Claude', icon: <Sparkle size={15} /> },
  { id: 'wordpress', label: 'WordPress', icon: <PlugsConnected size={15} /> },
  { id: 'search', label: 'Search data', icon: <MagnifyingGlass size={15} /> },
  { id: 'google', label: 'Google', icon: <GoogleLogo size={15} /> }
];

function Secret({ obj, k, placeholder, ariaLabel }: { obj: any; k: string; placeholder?: string; ariaLabel?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        className="input !pr-11 font-mono !text-[13px]"
        type={show ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        value={obj[k] || ''}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={e => {
          obj[k] = e.target.value.trim();
          commit();
        }}
      />
      <button type="button" className="btn btn-ghost btn-sm btn-icon absolute right-1.5 top-1/2 -translate-y-1/2" aria-label={show ? 'Hide' : 'Show'} onClick={() => setShow(!show)}>
        {show ? <EyeSlash size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}
function Plain({ obj, k, placeholder, mono }: { obj: any; k: string; placeholder?: string; mono?: boolean }) {
  return (
    <input
      className={cn('input', mono && 'font-mono !text-[13px]')}
      value={obj[k] || ''}
      placeholder={placeholder}
      spellCheck={false}
      onChange={e => {
        obj[k] = e.target.value;
        commit();
      }}
    />
  );
}
function Result({ state }: { state: { ok: boolean; text: string } | null }) {
  if (!state) return null;
  return (
    <div className={cn('mt-3 flex items-start gap-2 rounded-[12px] px-3.5 py-2.5 text-[13.5px]', state.ok ? 'bg-good-bg' : 'bg-bad-bg')}>
      {state.ok ? <CheckCircle size={17} weight="fill" className="mt-[1px] flex-none" style={{ color: 'var(--rag-green)' }} /> : <WarningCircle size={17} weight="fill" className="mt-[1px] flex-none" style={{ color: 'var(--rag-red)' }} />}
      <span>{state.text}</span>
    </div>
  );
}

function ClaudeTab() {
  const s = S.ws.settings;
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const test = async () => {
    setBusy(true);
    setRes(null);
    try {
      const out = await callClaude('Reply with the single word: ready', { apiKey: s.anthropicKey, model: 'claude-haiku-5-5', maxTokens: 20 });
      setRes({ ok: true, text: `The key works. Claude answered “${out.trim().slice(0, 40)}”.` });
    } catch (e: any) {
      setRes({ ok: false, text: e.message || 'The key did not work.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Tile title="Claude API key" info="With a key, the jobs on the Claude desk run inside this tool and the answer lands in the project. The key is your own and is billed to your own Anthropic account.">
        <div className="grid gap-4">
          <Field label="API key" hint="Starts with sk-ant-. Create one at console.anthropic.com, under API keys.">
            <Secret obj={s} k="anthropicKey" placeholder="sk-ant-…" ariaLabel="Claude API key" />
          </Field>
          <Field label="Model" info="Used for every job on the Claude desk.">
            <Select
              value={s.anthropicModel || DEFAULT_MODEL}
              options={CLAUDE_MODELS.map(m => ({ value: m.id, label: `${m.label} · ${m.note}` }))}
              onChange={v => {
                s.anthropicModel = v;
                commit();
              }}
            />
          </Field>
          <div>
            <button className="btn btn-outline" disabled={busy || !s.anthropicKey} onClick={test}>
              {busy ? 'Asking Claude…' : 'Test the key'}
            </button>
            <span className="t-meta ml-3">Sends one very short message on the cheapest model.</span>
            <Result state={res} />
          </div>
        </div>
      </Tile>
      <section className="tile tile-dark self-start">
        <h2 className="t-title">No key? It still works.</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-white/80">
          Every job on the Claude desk can be copied as one prompt. Paste it into Claude (the app or claude.ai), then paste the answer back here and the tool files it into the project: clusters, briefs, outlines, entities, links, titles.
        </p>
        <p className="mt-2 text-[13.5px] leading-relaxed text-white/80">“Take the project to Claude” on the desk downloads the whole plan as one file, so Claude can work with all of it at once.</p>
      </section>
    </div>
  );
}

function WordPressTab() {
  const { project, client } = current();
  const wp = projectExtras().wp as WpConnection;
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const test = async () => {
    setBusy(true);
    setRes(null);
    try {
      const r = await wpTest(wp);
      setRes(
        r.canEdit
          ? { ok: true, text: `Connected as ${r.name}${r.roles.length ? ' (' + r.roles.join(', ') + ')' : ''}. ${r.canPublish ? 'This account can save drafts and publish.' : 'This account can save drafts; an editor has to publish them.'}` }
          : { ok: false, text: `Logged in as ${r.name}, but this account cannot write posts. Use an Author, Editor or Administrator account.` }
      );
    } catch (e: any) {
      setRes({ ok: false, text: e.message || 'The connection failed.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Tile title={`WordPress site of “${project.name}”`} sub="Each project keeps its own connection." info="Pages are sent through the WordPress REST API with an application password. Nothing is sent until you press the button on a page's Publish tab, and the default is a draft.">
        <div className="grid gap-4">
          <Field label="Site address">
            <Plain obj={wp} k="url" placeholder={client.website || 'https://your-site.com'} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="WordPress username">
              <Plain obj={wp} k="user" placeholder="e.g. editor" />
            </Field>
            <Field label="Application password" info="Not the login password. WordPress makes it for you: Users, Profile, Application Passwords.">
              <Secret obj={wp} k="appPassword" placeholder="xxxx xxxx xxxx xxxx xxxx xxxx" ariaLabel="Application password" />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Save pages as">
              <Select
                value={wp.postType || 'posts'}
                options={[
                  { value: 'posts', label: 'Posts (blog articles)' },
                  { value: 'pages', label: 'Pages' }
                ]}
                onChange={v => {
                  wp.postType = v as any;
                  commit();
                }}
              />
            </Field>
            <Field label="Status when sent">
              <Select
                value={wp.status || 'draft'}
                options={[
                  { value: 'draft', label: 'Draft' },
                  { value: 'pending', label: 'Pending review' },
                  { value: 'publish', label: 'Published (live)' }
                ]}
                onChange={v => {
                  wp.status = v as any;
                  commit();
                }}
              />
            </Field>
            <Field label="SEO plugin" info="When chosen, the SEO title, meta description and main keyword are sent to the plugin's fields too. The site has to allow those fields over the REST API.">
              <Select
                value={wp.seoPlugin || ''}
                options={[
                  { value: '', label: 'None' },
                  { value: 'yoast', label: 'Yoast SEO' },
                  { value: 'rankmath', label: 'Rank Math' }
                ]}
                onChange={v => {
                  wp.seoPlugin = v as any;
                  commit();
                }}
              />
            </Field>
          </div>
          <div>
            <button className="btn" disabled={busy || !wpReady(wp)} onClick={test}>
              {busy ? 'Checking…' : 'Test the connection'}
            </button>
            <span className="t-meta ml-3">Only reads who is logged in. Nothing is written.</span>
            <Result state={res} />
          </div>
        </div>
      </Tile>
      <Tile title="How to get the application password" className="self-start">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13.5px] leading-relaxed text-ink-2">
          <li>Log in to WordPress as the user who should own the drafts.</li>
          <li>Open Users, then Profile, and scroll to Application Passwords.</li>
          <li>Type a name such as “SEO Planner” and press Add New Application Password.</li>
          <li>Copy the password WordPress shows (it shows it once) and paste it here.</li>
        </ol>
        <p className="t-meta mt-3 leading-relaxed">The site must run on https. If the test fails with “could not be reached”, a security plugin or the host is blocking REST requests from other sites; allow this tool's address there. The password stays in this browser and is left out of backups and shared project files.</p>
      </Tile>
    </div>
  );
}

function SearchTab() {
  const s = S.ws.settings;
  const prov = s.serpProvider || (s.serperKey ? 'serper' : s.dfsLogin ? 'dataforseo' : '');
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tile title="Live search results" info="Used by “Get the top results” on a page's Competitors tab and by keyword clustering. Each lookup is one search on your own account. Without a key, add competitor pages by hand and upload search-result exports instead.">
        <div className="grid gap-4">
          <Field label="Provider">
            <Select
              value={prov}
              placeholder="None"
              options={[
                { value: '', label: 'None' },
                { value: 'serper', label: 'Serper (serper.dev)' },
                { value: 'dataforseo', label: 'DataForSEO' }
              ]}
              onChange={v => {
                s.serpProvider = v;
                commit();
              }}
            />
          </Field>
          {prov === 'serper' && (
            <Field label="Serper API key">
              <Secret obj={s} k="serperKey" ariaLabel="Serper API key" />
            </Field>
          )}
          {prov === 'dataforseo' && (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="DataForSEO login">
                <Plain obj={s} k="dfsLogin" placeholder="email" />
              </Field>
              <Field label="DataForSEO password">
                <Secret obj={s} k="dfsPassword" ariaLabel="DataForSEO password" />
              </Field>
              <Field label="Location code" info="DataForSEO's number for the country or city, such as 2840 for the United States." className="md:col-span-2">
                <Plain obj={s} k="dfsLocation" placeholder="2840" />
              </Field>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Country" info="Two-letter code: us, gb, in, au, ch…">
              <Plain obj={s} k="gl" placeholder="us" />
            </Field>
            <Field label="Language" info="Two-letter code: en, de, fr, hi…">
              <Plain obj={s} k="hl" placeholder="en" />
            </Field>
          </div>
        </div>
      </Tile>
      <Tile title="Reading other sites' pages" info="A browser may not read most other sites directly. A small relay of your own fixes that. Without it, use “Paste the page” on the Competitors tab.">
        <Field label="Relay address" hint="Leave empty to read pages directly where the site allows it.">
          <Plain obj={s} k="proxyUrl" placeholder="https://your-worker.workers.dev/?url=" mono />
        </Field>
        <div className="t-label mb-1.5 mt-4">A free relay on Cloudflare Workers</div>
        <p className="t-meta mb-2 leading-relaxed">Create a Worker, paste this code, deploy it, and put its address above followed by ?url=</p>
        <CodeBlock text={PROXY_WORKER} maxHeight={220} />
      </Tile>
    </div>
  );
}

function GoogleTab() {
  const s = S.ws.settings;
  const t = current().project.tracking;
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const signIn = async () => {
    setBusy(true);
    setRes(null);
    try {
      await googleToken(true);
      setRes({ ok: true, text: 'Signed in to Google. Open Performance and press “Fetch from Google” to read the data.' });
      toast('Signed in to Google.');
    } catch (e: any) {
      setRes({ ok: false, text: e.message || 'Google sign-in failed.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-4">
        <Tile title="Search Console and Analytics, live" info="Optional. Without it, download the Performance export from Search Console and drop the file on the Keywords screen; everything works the same.">
          <div className="grid gap-4">
            <Field label="Google OAuth client ID" hint="Ends with .apps.googleusercontent.com">
              <Plain obj={s} k="googleClientId" placeholder="1234567890-abc.apps.googleusercontent.com" mono />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Search Console property" info="Exactly as Search Console names it: https://your-site.com/ or sc-domain:your-site.com">
                <Plain obj={t} k="gscSite" placeholder="sc-domain:your-site.com" mono />
              </Field>
              <Field label="GA4 property ID" info="The number under Admin, Property details.">
                <Plain obj={t} k="ga4Property" placeholder="123456789" mono />
              </Field>
            </div>
            <div>
              <button className="btn btn-outline" disabled={busy || !s.googleClientId} onClick={signIn}>
                <GoogleLogo size={16} /> {busy ? 'Waiting for Google…' : 'Sign in to Google'}
              </button>
              <Result state={res} />
            </div>
          </div>
        </Tile>
        <Tile title="Google API key" info="For page-speed field data (Chrome UX Report) in the site audit. Optional.">
          <Field label="API key" hint="From Google Cloud, with the Chrome UX Report API switched on.">
            <Secret obj={s} k="googleApiKey" ariaLabel="Google API key" />
          </Field>
        </Tile>
      </div>
      <Tile title="How to get the client ID" className="self-start">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13.5px] leading-relaxed text-ink-2">
          <li>In Google Cloud, create a project and switch on the Search Console API and the Analytics Data API.</li>
          <li>Under Credentials, create an OAuth client ID of type “Web application”.</li>
          <li>
            Add this address as an authorised JavaScript origin: <span className="font-mono text-[12.5px] text-ink">{location.origin}</span>
          </li>
          <li>Paste the client ID here and sign in with the Google account that can see the property.</li>
        </ol>
        <p className="t-meta mt-3 leading-relaxed">The tool asks for read-only access. The sign-in lasts about an hour and is not stored.</p>
      </Tile>
    </div>
  );
}

export default function Settings() {
  useEngine();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some(t => t.id === params.get('tab')) ? params.get('tab') : 'claude') as Tab;
  return (
    <div>
      <PageHead title="Settings" lead="Connect Claude, WordPress and your data sources. Every key stays in this browser and is left out of backups and shared project files." />
      <div className="mb-4 overflow-x-auto">
        <TabBar value={tab} onChange={t => setParams(t === 'claude' ? {} : { tab: t }, { replace: true })} tabs={TABS} />
      </div>
      {tab === 'claude' && <ClaudeTab />}
      {tab === 'wordpress' && <WordPressTab />}
      {tab === 'search' && <SearchTab />}
      {tab === 'google' && <GoogleTab />}
    </div>
  );
}
