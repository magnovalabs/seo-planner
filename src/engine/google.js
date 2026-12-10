import { S } from './state.js';
import { loadGis, save } from './host.js';
import { proj } from './model.js';
import { addDays, round2, today, uid } from './utils.js';

export const noWebOrigin = () => location.origin === 'null' || /^(file|data|blob):$/.test(location.protocol);

export const GOOGLE_SCOPES =
  'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/drive.appdata';

export async function googleToken(force) {
  if (!force && S.gToken && Date.now() < S.gTokenExp - 60000) return S.gToken;
  if (noWebOrigin())
    throw new Error(
      'Google sign-in only works when the planner is opened from a web address (your hosted site or http://localhost). CSV upload works everywhere.'
    );
  const id = (S.ws.settings.googleClientId || '').trim();
  if (!id) throw new Error('Add your Google OAuth Client ID first (see “How to set up”).');
  await loadGis();
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: GOOGLE_SCOPES,
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        S.gToken = r.access_token;
        S.gTokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        res(S.gToken);
      },
      error_callback: e =>
        rej(
          new Error(e?.type === 'popup_closed' ? 'Google sign-in was closed.' : e?.message || 'Google sign-in failed.')
        )
    });
    client.requestAccessToken({ prompt: force || !S.gToken ? 'consent' : '' });
  });
}

export async function gapi(url, body) {
  const tok = await googleToken();
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + tok, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) {
    S.gToken = null;
    throw new Error('Google session expired. Click Connect again.');
  }
  if (!r.ok) throw new Error(j.error?.message || 'Google API error ' + r.status);
  return j;
}

export async function fetchLive() {
  const p = proj(),
    t = p.tracking;
  if (!t.gscSite && !t.ga4Property) throw new Error('Choose a Search Console or GA4 property first.');
  const N = Number(t.range) || 28,
    end = addDays(today(), -3),
    start = addDays(end, -(N - 1)); // Search Console data lags 2–3 days
  const periods = [{ start, end }];
  if (t.compare === 'previous') periods.push({ start: addDays(start, -N), end: addDays(start, -1) });
  if (t.compare === 'year') periods.push({ start: addDays(start, -364), end: addDays(end, -364) });
  const fresh = [];
  const mk = (source, kind, cols, rows, per, extra = {}) => ({
    id: uid(),
    name: extra.name || `${source} ${per.start} → ${per.end}`,
    source,
    kind,
    fileName: '',
    importedAt: new Date().toISOString(),
    start: per.start,
    end: per.end,
    role: extra.role || '',
    cols,
    rows
  });
  if (t.gscSite) {
    const q = body =>
      gapi(
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(t.gscSite)}/searchAnalytics/query`,
        body
      );
    for (const per of periods) {
      const daily = await q({ startDate: per.start, endDate: per.end, dimensions: ['date'], rowLimit: 1000 });
      const qp = await q({ startDate: per.start, endDate: per.end, dimensions: ['query', 'page'], rowLimit: 10000 });
      fresh.push(
        mk(
          'GSC (live)',
          'performance',
          ['date', 'query', 'page', 'clicks', 'impressions', 'ctr', 'position'],
          [
            ...(daily.rows || []).map(r => [
              r.keys[0],
              '',
              '',
              r.clicks,
              r.impressions,
              round2(r.ctr * 100),
              round2(r.position)
            ]),
            ...(qp.rows || []).map(r => [
              '',
              r.keys[0],
              r.keys[1],
              r.clicks,
              r.impressions,
              round2(r.ctr * 100),
              round2(r.position)
            ])
          ],
          per
        )
      );
    }
    const tracked = t.tracked.map(x => x.q).filter(Boolean);
    if (tracked.length) {
      const hs = addDays(end, -89),
        esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const res = await q({
        startDate: hs,
        endDate: end,
        dimensions: ['date', 'query'],
        rowLimit: 25000,
        dimensionFilterGroups: [
          {
            filters: [
              { dimension: 'query', operator: 'includingRegex', expression: '^(' + tracked.map(esc).join('|') + ')$' }
            ]
          }
        ]
      });
      fresh.push(
        mk(
          'GSC (live)',
          'performance',
          ['date', 'query', 'clicks', 'impressions', 'ctr', 'position'],
          (res.rows || []).map(r => [
            r.keys[0],
            r.keys[1],
            r.clicks,
            r.impressions,
            round2(r.ctr * 100),
            round2(r.position)
          ]),
          { start: hs, end },
          { role: 'history', name: 'Tracked keywords · daily (90 days)' }
        )
      );
    }
  }
  if (t.ga4Property) {
    for (const per of periods) {
      const body = metric => ({
        dateRanges: [{ startDate: per.start, endDate: per.end }],
        dimensions: [{ name: 'pagePath' }],
        metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'engagementRate' }, { name: metric }],
        limit: 10000
      });
      let rep;
      try {
        rep = await gapi(`https://analyticsdata.googleapis.com/v1beta/${t.ga4Property}:runReport`, body('keyEvents'));
      } catch {
        rep = await gapi(`https://analyticsdata.googleapis.com/v1beta/${t.ga4Property}:runReport`, body('conversions'));
      }
      fresh.push(
        mk(
          'GA4 (live)',
          'analytics',
          ['page', 'sessions', 'users', 'engagement', 'conversions'],
          (rep.rows || []).map(r => [
            r.dimensionValues[0].value,
            ...r.metricValues.map((m, i) => (i === 2 ? round2(Number(m.value) * 100) : Number(m.value)))
          ]),
          per
        )
      );
    }
  }
  // replace older syncs of the same period instead of piling up copies
  p.datasets = p.datasets.filter(
    d =>
      !fresh.some(
        f =>
          f.source === d.source &&
          f.kind === d.kind &&
          (f.role === 'history' ? d.role === 'history' : d.role !== 'history' && d.start === f.start && d.end === f.end)
      )
  );
  p.datasets.push(...fresh);
  t.lastFetch = new Date().toISOString();
  t.a = start + '|' + end;
  t.b = periods[1] ? periods[1].start + '|' + periods[1].end : 'none';
  S.perfMemo = null;
  save();
  return fresh.reduce((n, d) => n + d.rows.length, 0);
}

export async function inspectUrls(rowsToCheck, onProgress) {
  const t = proj().tracking,
    p = proj();
  if (!t.gscSite) throw new Error('Choose your Search Console property in Settings, Google, first.');
  p.inspections ??= {};
  let done = 0;
  for (const r of rowsToCheck) {
    const url = /^https?:/i.test(r.url) ? r.url : (S.map.brief['Site origin'] || '') + r.key;
    const j = await gapi('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
      inspectionUrl: url,
      siteUrl: t.gscSite
    });
    const ir = j.inspectionResult?.indexStatusResult || {};
    p.inspections[r.key] = {
      verdict: ir.verdict || '',
      coverage: ir.coverageState || '',
      lastCrawl: (ir.lastCrawlTime || '').slice(0, 10),
      googleCanonical: ir.googleCanonical || '',
      userCanonical: ir.userCanonical || '',
      robots: ir.robotsTxtState || '',
      indexing: ir.indexingState || '',
      checkedAt: today()
    };
    onProgress?.(++done);
  }
  save();
  return done;
}

export async function checkCwv(rowsToCheck, onProgress) {
  const key = (S.ws.settings.googleApiKey || '').trim(),
    p = proj();
  if (!key) throw new Error('Add a Google API key with the Chrome UX Report API enabled (Settings, Google).');
  p.cwv ??= {};
  let done = 0;
  for (const r of rowsToCheck) {
    const url = /^https?:/i.test(r.url) ? r.url : (S.map.brief['Site origin'] || '') + r.key;
    let res;
    try {
      res = await fetch('https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
    } catch {
      throw new Error('Could not reach the CrUX API.');
    }
    const j = await res.json().catch(() => ({}));
    if (res.status === 404) p.cwv[r.key] = { none: true, checkedAt: today() };
    else if (!res.ok) throw new Error(j.error?.message || 'CrUX error ' + res.status);
    else {
      const m = j.record?.metrics || {},
        p75 = n => m[n]?.percentiles?.p75;
      p.cwv[r.key] = {
        lcp: p75('largest_contentful_paint'),
        inp: p75('interaction_to_next_paint'),
        cls: p75('cumulative_layout_shift'),
        checkedAt: today()
      };
    }
    onProgress?.(++done);
  }
  save();
  return done;
}

export const cwvVerdict = c =>
  !c
    ? ''
    : c.none
      ? 'no data'
      : Number(c.lcp) <= 2500 && Number(c.inp) <= 200 && Number(c.cls) <= 0.1
        ? 'good'
        : Number(c.lcp) > 4000 || Number(c.inp) > 500 || Number(c.cls) > 0.25
          ? 'poor'
          : 'needs work';
