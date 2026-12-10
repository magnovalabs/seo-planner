import { describe, expect, it } from 'vitest';
import { S } from './state.js';
import { loadDemo, removeDemo, wantsDemo } from './host.js';
import { cur, fixWorkspace, newClient, newProject, pages, starter } from './model.js';
import { readability, slugify } from './utils.js';
import { audit, classifyIntent, issuesFor, jsonLd, keywordIndex, suggestMeta, suggestTitle } from './seo.js';
import { parseDelimited } from './files.js';
import { clusterBySerp, keywordPool, serpIndex } from './clustering.js';
import { linkGraph } from './links.js';
import { perfIndex } from './performance.js';
import { siteRows } from './site.js';
import { exportableWorkspace } from './storage.js';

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
