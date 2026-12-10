import { S } from './state.js';
import { googleToken } from './google.js';
import { confirm, route, save, wsDestructive } from './host.js';
import { cur, fixWorkspace } from './model.js';
import { SECRET_KEYS, exportableWorkspace } from './storage.js';
import { rawName, today } from './utils.js';
import { DEFAULT_MODEL, callClaude } from '../lib/claude.ts';

export async function askClaude(prompt, { system = '', maxTokens = 16000 } = {}) {
  const s = S.ws.settings,
    key = (s.anthropicKey || '').trim();
  if (!key) throw new Error('Add your Claude API key in Settings first, or use “Work with Claude” to copy the prompt.');
  return callClaude(prompt, { apiKey: key, model: s.anthropicModel || DEFAULT_MODEL, system, maxTokens });
}

export const CORS_HELP =
  'The browser blocked this request (the service does not allow calls from web pages). Add a fetch proxy in Settings, or paste the page in by hand.';

export async function fetchSerp(keyword) {
  const s = S.ws.settings,
    prov = s.serpProvider || (s.serperKey ? 'serper' : s.dfsLogin ? 'dataforseo' : '');
  if (!prov) throw new Error('Add a Serper or DataForSEO key in Settings to read live results, or add the competitor addresses by hand.');
  let r, j;
  try {
    if (prov === 'serper')
      r = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': (s.serperKey || '').trim(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: keyword, gl: s.gl || 'us', hl: s.hl || 'en', num: 10 })
      });
    else
      r = await fetch('https://api.dataforseo.com/v3/serp/google/organic/live/advanced', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa((s.dfsLogin || '').trim() + ':' + (s.dfsPassword || '').trim()),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([
          { keyword, location_name: s.dfsLocation || 'United States', language_code: s.hl || 'en', depth: 10 }
        ])
      });
  } catch {
    throw new Error(CORS_HELP);
  }
  j = await r.json().catch(() => ({}));
  if (prov === 'serper') {
    if (!r.ok) throw new Error(j.message || 'Serper error ' + r.status);
    const ai = j.aiOverview || j.ai_overview;
    return {
      keyword,
      source: 'Serper',
      fetchedAt: today(),
      results: (j.organic || [])
        .slice(0, 10)
        .map((o, i) => ({
          position: o.position || i + 1,
          url: o.link,
          title: o.title || '',
          snippet: o.snippet || ''
        })),
      features: [
        j.answerBox && 'featured snippet',
        j.peopleAlsoAsk?.length && 'people also ask',
        j.knowledgeGraph && 'knowledge panel',
        j.videos?.length && 'videos',
        j.images?.length && 'images',
        j.topStories?.length && 'top stories',
        ai && 'AI overview'
      ].filter(Boolean),
      paa: (j.peopleAlsoAsk || []).map(x => x.question).filter(Boolean),
      related: (j.relatedSearches || []).map(x => x.query).filter(Boolean),
      ai: ai ? { refs: (ai.references || ai.sources || []).map(x => x.link || x.url).filter(Boolean) } : null
    };
  }
  const t = j.tasks?.[0];
  if (!r.ok || !t || t.status_code >= 40000)
    throw new Error(t?.status_message || j.status_message || 'DataForSEO error ' + r.status);
  const items = t.result?.[0]?.items || [],
    ai = items.find(i => i.type === 'ai_overview');
  return {
    keyword,
    source: 'DataForSEO',
    fetchedAt: today(),
    results: items
      .filter(i => i.type === 'organic')
      .slice(0, 10)
      .map(o => ({ position: o.rank_group, url: o.url, title: o.title || '', snippet: o.description || '' })),
    features: [
      ...new Set(
        items
          .map(i => i.type)
          .filter(x => x !== 'organic')
          .map(x => x.replace(/_/g, ' '))
      )
    ],
    paa: items
      .filter(i => i.type === 'people_also_ask')
      .flatMap(i => (i.items || []).map(x => x.title))
      .filter(Boolean),
    related: [],
    ai: ai ? { refs: (ai.references || []).map(x => x.url).filter(Boolean) } : null
  };
}

export async function fetchPage(url) {
  const s = S.ws.settings;
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (r.ok) return await r.text();
  } catch {}
  if (!s.proxyUrl) throw new Error(CORS_HELP);
  const p = s.proxyUrl.trim(),
    enc = encodeURIComponent(url);
  const target = p.includes('{url}')
    ? p.replace('{url}', enc)
    : /[=]$/.test(p)
      ? p + enc
      : p + (p.includes('?') ? '&url=' : '?url=') + enc;
  const r = await fetch(target);
  if (!r.ok) throw new Error('Proxy returned ' + r.status);
  return r.text();
}

export const PROXY_WORKER = `// Cloudflare Worker: tiny fetch proxy for SEO Planner (free plan is enough)
const ALLOWED = ['https://your-site.com', 'http://localhost:5173']; // where you open the planner
export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const url = new URL(req.url).searchParams.get('url') || '';
    if (!ALLOWED.includes(origin)) return new Response('Forbidden', {status: 403});
    if (!/^https?:\\/\\//.test(url)) return new Response('Missing ?url=', {status: 400});
    const host = new URL(url).hostname;
    if (/^(localhost|127\\.|10\\.|192\\.168\\.|169\\.254\\.|0\\.)/.test(host)) return new Response('Blocked', {status: 403});
    const r = await fetch(url, {headers: {'User-Agent': 'Mozilla/5.0 (compatible; SEO-Planner)'}, redirect: 'follow'});
    return new Response(await r.text(), {status: r.status, headers: {'Access-Control-Allow-Origin': origin, 'Content-Type': 'text/plain; charset=utf-8'}});
  }
};`;

export async function wikidataLookup(name) {
  const r = await fetch(
    'https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&limit=1&language=en&search=' +
      encodeURIComponent(name)
  );
  const j = await r.json();
  const e = j.search?.[0];
  return e
    ? { id: e.id, label: e.label, desc: e.description || '', url: 'https://www.wikidata.org/wiki/' + e.id }
    : null;
}

export async function publishToWordPress(p, html) {
  const s = S.ws.settings,
    site = (s.wpUrl || cur().client.website || '').trim().replace(/\/+$/, '');
  if (!site || !s.wpUser || !s.wpAppPassword)
    throw new Error('Add the WordPress site, username and application password in Settings.');
  let r;
  try {
    r = await fetch(site + '/wp-json/wp/v2/posts', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + btoa(s.wpUser.trim() + ':' + s.wpAppPassword.replace(/\s+/g, '')),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: p.brief['SEO title'] || rawName(p),
        content: html,
        status: 'draft',
        slug: p.brief['URL slug'] || undefined,
        excerpt: p.brief['Meta description'] || ''
      })
    });
  } catch {
    throw new Error(
      'WordPress could not be reached from the browser. Your host may block cross-site requests or strip the Authorization header.'
    );
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'WordPress error ' + r.status);
  return j;
}

export async function driveFile() {
  const tok = await googleToken();
  const r = await fetch(
    "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,modifiedTime,size)&q=name%3D'seo-planner-workspace.json'",
    { headers: { Authorization: 'Bearer ' + tok } }
  );
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'Google Drive error ' + r.status);
  return { tok, file: j.files?.[0] || null };
}

export async function driveSave() {
  save();
  const { tok, file } = await driveFile(),
    json = JSON.stringify(exportableWorkspace());
  let r;
  if (file)
    r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${file.id}?uploadType=media`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: json
    });
  else {
    const fd = new FormData();
    fd.append(
      'metadata',
      new Blob([JSON.stringify({ name: 'seo-planner-workspace.json', parents: ['appDataFolder'] })], {
        type: 'application/json'
      })
    );
    fd.append('file', new Blob([json], { type: 'application/json' }));
    r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tok },
      body: fd
    });
  }
  if (!r.ok) throw new Error('Google Drive upload failed (' + r.status + ')');
}

export async function driveLoad() {
  const { tok, file } = await driveFile();
  if (!file) throw new Error('No backup found in Google Drive yet. Save one first.');
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
    headers: { Authorization: 'Bearer ' + tok }
  });
  const data = await r.json();
  const w = fixWorkspace(data);
  if (!w) throw new Error('The Drive backup is not a valid workspace.');
  if (
    !confirm(
      `Replace this browser’s workspace with the Drive copy from ${new Date(file.modifiedTime).toLocaleString()}? You can undo right after.`
    )
  )
    return;
  const keep = Object.fromEntries(SECRET_KEYS.map(k => [k, S.ws.settings[k]]));
  wsDestructive('Workspace loaded from Google Drive', () => {
    S.ws.clients = w.clients;
    S.ws.current = w.current;
    S.ws.settings = { ...w.settings, ...keep };
  });
  route();
}
