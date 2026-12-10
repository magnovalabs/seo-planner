import { describe, expect, it } from 'vitest';
import { S } from './state.js';
import { loadDemo, removeDemo, wantsDemo } from './host.js';
import { clustersOf, cur, fixWorkspace, migrate, newClient, newCluster, newPillar, newProject, newTopic, pages, pagesOf, starter, topicKids } from './model.js';
import { applyClusterImport, applyStructure, parseClusters, parseStructure } from './importers.js';
import { assignKeyword, autoMapKeywords, keywordMapping, makeNode } from './outline.js';
import { readability, slugify } from './utils.js';
import { audit, classifyIntent, issuesFor, jsonLd, keywordIndex, suggestLinks, suggestMeta, suggestTitle } from './seo.js';
import { parseDelimited } from './files.js';
import { clusterBySerp, keywordPool, serpIndex } from './clustering.js';
import { linkGraph } from './links.js';
import { perfIndex } from './performance.js';
import { siteRows } from './site.js';
import { exportableWorkspace } from './storage.js';
import { competitorModel, coverageScore, extractPage, gapCsv, gapReport, ownPageData, pageAddress, savedPageHtml, termCounts } from './competitor.js';

function freshWorkspace() {
  const c = newClient('Test client');
  c.projects.push(newProject('Test project', starter()));
  S.ws = { version: 2, settings: {}, clients: [c], current: { client: c.id, project: c.projects[0].id } };
  S.map = cur().project.map;
  S.storageReady = false;
}

describe('engine basics', () => {
  it('slugifies and scores readability', () => {
    expect(slugify('The Best Guide to Dental Implants!')).toBe('best-guide-dental-implants');
    expect(readability('The cat sat on the mat. It was a warm day. The sun was out.')).toBeGreaterThan(80);
  });
  it('labels search intent', () => {
    expect(classifyIntent('buy running shoes near me')).toBe('Transactional');
    expect(classifyIntent('best crm for small business')).toBe('Commercial');
    expect(classifyIntent('what is a topical map')).toBe('Informational');
  });
  it('parses quoted CSV', () => {
    const rows = parseDelimited('Query,Clicks\n"dental implants, cost",12\nveneers,3\n');
    expect(rows[1][0]).toBe('dental implants, cost');
    expect(rows.length).toBe(3);
  });
});

describe('a starter project', () => {
  it('builds pages, audits them and suggests metadata', () => {
    freshWorkspace();
    const list = pages();
    expect(list[0].type).toBe('Pillar');
    expect(list.length).toBeGreaterThan(5);
    const idx = keywordIndex(list);
    const a = audit(list[0], idx);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.checks.length).toBeGreaterThan(10);
    list[0].page.brief['Primary keyword'] = 'seo guide';
    expect(suggestTitle(list[0])).toMatch(/Seo Guide/);
    expect(suggestMeta(list[0]).length).toBeLessThanOrEqual(160);
    expect(Array.isArray(issuesFor(list, keywordIndex(list)))).toBe(true);
    expect(jsonLd(list[0])).toContain('schema.org');
  });
});

describe('the demo workspace', () => {
  it('loads with datasets, performance data, clusters and a link graph', async () => {
    freshWorkspace();
    await loadDemo();
    const { client, project } = cur();
    expect(client.demo).toBe(true);
    expect(project.datasets.length).toBeGreaterThan(5);
    const list = pages();
    expect(list.length).toBeGreaterThan(30);
    const perf = perfIndex();
    expect(perf.a).toBeTruthy();
    const idx = serpIndex();
    expect(idx.size).toBeGreaterThan(0);
    const { clusters } = clusterBySerp(keywordPool({ type: 'map' }), idx, { n: 3 });
    expect(clusters.length).toBeGreaterThan(0);
    const g = linkGraph();
    expect(g === null || g.nodes.size > 0).toBe(true);
    expect(siteRows().length).toBeGreaterThan(10);
  });
  it('leaves the open project alone when it is loaded', async () => {
    freshWorkspace();
    const own = cur().project;
    own.map.pillar = 'My own pillar';
    const before = JSON.stringify(own.map);
    await loadDemo();
    expect(JSON.stringify(own.map)).toBe(before);
    expect(own.map).not.toBe(cur().project.map);
    expect(S.holdSave).toBe(false);
  });
  it('survives a backup round trip without API keys', () => {
    S.ws.settings.anthropicKey = 'sk-ant-test';
    const out = exportableWorkspace();
    expect(out.settings.anthropicKey).toBeUndefined();
    const back = fixWorkspace(JSON.parse(JSON.stringify(out)));
    expect(back.clients.length).toBe(S.ws.clients.length);
  });
});

describe('the demo on first open', () => {
  it('is added once, and never again after it is removed', async () => {
    freshWorkspace();
    expect(wantsDemo(S.ws)).toBe(true);
    await loadDemo();
    expect(S.ws.demoSeen).toBe(true);
    expect(wantsDemo(S.ws)).toBe(false);
    removeDemo();
    expect(S.ws.clients.some(c => c.demo)).toBe(false);
    expect(wantsDemo(S.ws)).toBe(false);
  });
  it('is not added to a workspace that holds work', () => {
    freshWorkspace();
    cur().project.datasets.push({ id: 'd1', name: 'Keywords', cols: ['query'], rows: [['dentist']] });
    expect(wantsDemo(S.ws)).toBe(false);
    freshWorkspace();
    S.ws.clients[0].projects.push(newProject('Second project', starter()));
    expect(wantsDemo(S.ws)).toBe(false);
  });
});

describe('pillars and sub-pages', () => {
  it('lists every pillar, its clusters and the sub-pages in tree order', () => {
    freshWorkspace();
    const c = S.map.clusters[0];
    const parent = c.topics[0];
    const sub = newTopic('A sub-page', parent.id);
    c.topics.push(sub);
    const P2 = newPillar('Dental Clinic in Pune');
    const c2 = newCluster('Areas we serve');
    c2.topics.push(newTopic('Dentist in Kothrud'));
    P2.clusters.push(c2);
    S.map.pillars = [P2];
    const list = pages();
    const i = list.findIndex(e => e.page === parent);
    expect(list[i + 1].page).toBe(sub);
    expect(list[i + 1].depth).toBe(1);
    expect(list[i + 1].parent).toBe(parent);
    expect(list.filter(e => e.type === 'Pillar').map(e => e.page)).toEqual([S.map, P2]);
    expect(list.find(e => e.page.name === 'Dentist in Kothrud').chain[0]).toBe(P2);
    expect(clustersOf(S.map)).toContain(c2);
    expect(topicKids(c, parent)).toEqual([sub]);
  });
  it('drops a parent that loops or is missing when a map is loaded', () => {
    const m = migrate({
      pillar: 'P',
      clusters: [
        {
          name: 'C',
          topics: [
            { id: 'a', name: 'A', parentId: 'b' },
            { id: 'b', name: 'B', parentId: 'a' },
            { id: 'c', name: 'C', parentId: 'gone' },
            { id: 'd', name: 'D', parentId: 'b' }
          ]
        }
      ],
      pillars: [{ id: 'pillar', name: 'Second', clusters: [] }, null]
    });
    const [a, b, c, d] = m.clusters[0].topics;
    expect([a.parentId, b.parentId, c.parentId, d.parentId]).toEqual(['', 'a', '', 'b']);
    expect(m.pillars.length).toBe(1);
    expect(m.pillars[0].id).not.toBe('pillar');
    expect(pagesOf(m).filter(e => e.type === 'Supporting topic').map(e => e.page.id)).toEqual(['a', 'b', 'd', 'c']);
  });
  it('reads a plan export with sub-pages and a second pillar back in', () => {
    const csv = [
      'Page type,Map level,Title,Parent page,Pillar,Status',
      'Pillar page,Pillar,Main pillar,,Main pillar,Idea',
      'Cluster page,Cluster,Costs,Main pillar,Main pillar,Idea',
      'Blog post,Supporting topic,Implant cost,Costs,Main pillar,Idea',
      'Blog post,Sub-page,Implant cost in Pune,Implant cost,Main pillar,Idea',
      'Pillar page,Pillar,Dental Clinic in Pune,,Dental Clinic in Pune,Idea',
      'Location page,Cluster,Areas,Dental Clinic in Pune,Dental Clinic in Pune,Idea',
      'Location page,Supporting topic,Dentist in Kothrud,Areas,Dental Clinic in Pune,Idea'
    ].join('\n');
    const parsed = parseClusters(csv, 'plan.csv');
    expect(parsed.pillar).toBe('Main pillar');
    expect(parsed.extraPillars.map(P => P.name)).toEqual(['Dental Clinic in Pune']);
    freshWorkspace();
    const r = applyClusterImport(parsed, { mode: 'merge', source: 'Test', usePillar: false });
    expect(r.pillars).toBe(1);
    const costs = S.map.clusters.find(c => c.name === 'Costs');
    const sub = costs.topics.find(t => t.name === 'Implant cost in Pune');
    expect(sub.parentId).toBe(costs.topics.find(t => t.name === 'Implant cost').id);
    expect(S.map.pillars[0].name).toBe('Dental Clinic in Pune');
    expect(S.map.pillars[0].clusters[0].topics.map(t => t.name)).toEqual(['Dentist in Kothrud']);
  });
  it('puts an imported list under the chosen pillar, or under a new one', () => {
    freshWorkspace();
    const P2 = newPillar('Second');
    S.map.pillars = [P2];
    applyClusterImport(parseClusters('Areas\n  Dentist in Baner\n', 'list.txt'), { mode: 'merge', source: 'Test', usePillar: false, pillarId: P2.id });
    expect(P2.clusters.map(c => c.name)).toEqual(['Areas']);
    const r = applyClusterImport(parseClusters('Areas\n  Dentist in Aundh\n', 'list.txt'), { mode: 'merge', source: 'Test', usePillar: false, asNewPillar: true });
    expect(r.pillars).toBe(1);
    expect(S.map.pillars.length).toBe(2);
  });
  it('suggests links up to the parent topic and down to the sub-pages', () => {
    freshWorkspace();
    const c = S.map.clusters[0];
    const parent = c.topics[0];
    const sub = newTopic('Implant cost in Pune', parent.id);
    c.topics.push(sub);
    const list = pages();
    suggestLinks(list.find(e => e.page === sub));
    expect(sub.plan.links.map(r => r[0])).toContain(parent.name);
    suggestLinks(list.find(e => e.page === parent));
    expect(parent.plan.links.map(r => r[0])).toContain('Implant cost in Pune');
  });
  it('the demo has two pillars, money and location pages, and sub-pages', async () => {
    freshWorkspace();
    await loadDemo();
    const list = pages();
    expect(list.filter(e => e.type === 'Pillar').length).toBe(2);
    expect(list.filter(e => e.depth).length).toBeGreaterThanOrEqual(3);
    expect(list.some(e => e.type === 'Supporting topic' && e.page.meta.pageType === 'Location page')).toBe(true);
    expect(list.some(e => e.type === 'Supporting topic' && e.page.meta.pageType === 'Money page (service)')).toBe(true);
    // the first pillar's demo data is unchanged: its first topic still leads the map
    expect(cur().project.map.clusters[0].topics[0].name).toMatch(/How much do dental implants cost/);
  });
});

describe('the outline', () => {
  it('reads a pasted outline and gives each keyword one home heading', () => {
    const p = { brief: { 'Primary keyword': 'dental implants' }, plan: { keywords: [], suggestions: [] } };
    p.brief.outline = makeNode('Dental implants');
    const items = parseStructure('# Dental implants\n## How much implants cost\nKeywords: implant price\n## How long implants last\n### Caring for an implant', 'outline.md');
    expect(items.map(i => i.level)).toEqual([1, 2, 2, 3]);
    expect(applyStructure(p.brief.outline, items, { mode: 'replace', source: 'Test' })).toBe(3);
    p.plan.keywords.push(['dental implants', '', '', ''], ['dental implant cost', '', '', ''], ['how long do implants last', '', '', ''], ['implant aftercare tips', '', '', '']);
    p.plan.suggestions.push(['implant cost per tooth', '']);
    const { done, missed } = autoMapKeywords(p);
    const home = kw => keywordMapping(p).find(r => r.kw === kw)?.node?.heading;
    expect(home('dental implants')).toBe('Dental implants');
    expect(home('dental implant cost')).toBe('How much implants cost');
    expect(home('implant cost per tooth')).toBe('How much implants cost');
    expect(home('how long do implants last')).toBe('How long implants last');
    expect(home('implant aftercare tips')).toBeUndefined();
    expect(done).toBe(4);
    expect(missed).toBe(1);
    // moving a keyword by hand takes it off its old heading
    const r = keywordMapping(p).find(x => x.kw === 'dental implant cost');
    assignKeyword(p.brief.outline, r, p.brief.outline.children[1]);
    expect(home('dental implant cost')).toBe('How long implants last');
    expect(p.brief.outline.children[0].plan.keywords.some(x => x[0] === 'dental implant cost')).toBe(false);
  });
});

describe('the competitor gap', () => {
  it('keeps web and e-mail addresses out of the topic terms', () => {
    const t = termCounts('Read https://www.healthline.com/dental/implants and mail info@clinic.com about dental implants.');
    expect(t.get('dental implants')).toBe(1);
    expect([...t.keys()].some(k => /https|healthline|www|clinic com/.test(k))).toBe(false);
  });
  it('finds where a pasted or saved page came from', () => {
    expect(pageAddress('<html><head><link rel="canonical" href="https://a-site.com/implants"></head></html>')).toBe('https://a-site.com/implants');
    expect(pageAddress('<meta content="https://b-site.com/x" property="og:url">')).toBe('https://b-site.com/x');
    expect(pageAddress('<!-- saved from url=(0024)https://c-site.com/page -->\n<html></html>')).toBe('https://c-site.com/page');
    expect(pageAddress('just some text about implants')).toBe('');
  });
  it('opens a single-file page saved from the browser', () => {
    const mhtml = [
      'From: <Saved by Blink>',
      'Snapshot-Content-Location: https://d-site.com/guide',
      'MIME-Version: 1.0',
      'Content-Type: multipart/related;',
      '\ttype="text/html";',
      '\tboundary="----MultipartBoundary--x1----"',
      '',
      '',
      '------MultipartBoundary--x1----',
      'Content-Type: text/html',
      'Content-Transfer-Encoding: quoted-printable',
      'Content-Location: https://d-site.com/guide',
      '',
      '<html><head><title>Implant guide</title></head><body><article><h2 class=3D"x">Costs</h2><p>Caf=C3=A9 pri=',
      'ces and dental implants.</p></article></body></html>',
      '------MultipartBoundary--x1------',
      ''
    ].join('\r\n');
    expect(pageAddress(mhtml)).toBe('https://d-site.com/guide');
    const html = savedPageHtml(mhtml, 'guide.mhtml');
    const ex = extractPage(html, 'https://d-site.com/guide');
    expect(ex.title).toBe('Implant guide');
    expect(ex.headings[0].text).toBe('Costs');
    expect(ex.text).toContain('Café prices and dental implants.');
    expect(savedPageHtml('<html><body>plain</body></html>', 'page.html')).toBe('<html><body>plain</body></html>');
  });
  it('compares the demo page with its competitors', async () => {
    freshWorkspace();
    await loadDemo();
    const e = pages().find(x => x.page.competitors?.items?.length);
    expect(e).toBeTruthy();
    S.compMemo = null;
    const model = competitorModel(e.page);
    expect(model.n).toBe(5);
    expect(model.terms.length).toBeGreaterThan(10);
    const own = ownPageData(e.page);
    const score = coverageScore(own, model).score;
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
    expect(gapReport(e.page, model, own)).toContain('## Missing topic terms');
    expect(gapCsv(e.page, model, own).split('\r\n')[0]).toContain('Topic coverage %');
    // leaving a page out changes the comparison
    e.page.competitors.items[0].include = false;
    S.compMemo = null;
    expect(competitorModel(e.page).n).toBe(4);
  });
});
