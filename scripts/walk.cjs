// Browser walk-through of the main flows, WordPress above all. Every request outside the app is blocked, except a
// pretend WordPress site that exists only inside this script, so no real site is touched.
//
// Needs Playwright, installed globally:  npm i -g playwright && npx playwright install chromium
// Run against a local build:  npm run build && npx vite preview --port 4317 --strictPort --host 127.0.0.1
//                             NODE_PATH="$(npm root -g)" node scripts/walk.cjs
// Run against another address:  APP_URL=https://magnovalabs.github.io/seo-planner/ NODE_PATH=... node scripts/walk.cjs
const { chromium } = require('playwright');
const base = process.env.APP_URL || 'http://127.0.0.1:4317/';
const WP = 'https://wp-mock.test';
const wpState = {}; // id -> status in the pretend WordPress ('deleted' = gone)
let nextId = 321;
const results = [];
const ok = (name, pass, extra = '') => { results.push([pass ? 'PASS' : 'FAIL', name, extra]); console.log((pass ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  · ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [], blocked = [], wpCalls = [];
  // the pretend WordPress answers 404 for a deleted post on purpose; the browser logs that, the app does not
  page.on('console', m => m.type() === 'error' && !String(m.location()?.url || '').startsWith(WP) && errors.push(m.text().slice(0, 200)));
  page.on('pageerror', e => errors.push('pageerror: ' + String(e.message).slice(0, 300)));
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'X-WP-Total' };
  await ctx.route('**/*', async route => {
    const req = route.request(), url = req.url();
    if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    if (url.startsWith(WP)) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const path = url.slice(WP.length);
      wpCalls.push({ method: req.method(), path, auth: req.headers()['authorization'] || '', body: req.postData() });
      const json = (o, extra = {}) => route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(o) });
      if (path.startsWith('/wp-json/wp/v2/users/me')) return json({ id: 1, name: 'Test Editor', slug: 'tester', roles: ['editor'], capabilities: { edit_posts: true, publish_posts: true } });
      const one = path.match(/^\/wp-json\/wp\/v2\/posts\/(\d+)(\?|$)/);
      if (req.method() === 'GET' && one) {
        const st = wpState[one[1]];
        if (!st || st === 'deleted') return route.fulfill({ status: 404, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'rest_post_invalid_id', message: 'Invalid post ID.' }) });
        return json({ id: Number(one[1]), status: st });
      }
      if (req.method() === 'POST' && /^\/wp-json\/wp\/v2\/posts(\/\d+)?$/.test(path)) {
        const b = JSON.parse(req.postData());
        const id = one ? Number(one[1]) : nextId++;
        // like WordPress: an update without a status keeps the post's own
        wpState[id] = b.status || wpState[id] || 'draft';
        return json({ id, link: WP + '/?p=' + id, status: wpState[id] });
      }
      if (path.startsWith('/wp-json/wp/v2/pages?')) return json([
        { id: 11, title: { raw: 'Sedation dentistry' }, slug: 'sedation-dentistry', link: WP + '/services/sedation-dentistry/', status: 'publish', modified: '2026-11-02T10:00:00', excerpt: { raw: 'Calm, pain-free visits.' } },
        { id: 12, title: { raw: 'Emergency dentist' }, slug: 'emergency-dentist', link: WP + '/services/emergency-dentist/', status: 'draft', modified: '2026-11-20T10:00:00', excerpt: { raw: '' } }
      ], { 'X-WP-Total': '2' });
      if (path.startsWith('/wp-json/wp/v2/posts?')) return json([
        { id: 21, title: { raw: 'How long do veneers last?' }, slug: 'how-long-do-veneers-last', link: WP + '/blog/how-long-do-veneers-last/', status: 'publish', modified: '2026-10-12T10:00:00', excerpt: { raw: 'Ten to fifteen years with care.' } }
      ], { 'X-WP-Total': '1' });
      return route.fulfill({ status: 404, headers: cors, body: '{}' });
    }
    blocked.push(url.slice(0, 90));
    return route.abort();
  });

  const go = async r => { await page.goto(base + '#/' + r); await page.waitForTimeout(700); };

  // a first visit opens with the demo already loaded, on its overview
  await page.goto(base + '#/');
  await page.waitForSelector('h1');
  await page.waitForTimeout(900);
  ok('a first visit opens on the demo overview', /#\/overview$/.test(page.url()) && /Dental implants hub/.test(await page.locator('h1').first().innerText()), page.url().replace(base, ''));
  const pageId = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('seo-planner', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('workspace'); g.onsuccess = () => { const ws = JSON.parse(g.result); const c = ws.clients.find(x => x.id === ws.current?.client) || ws.clients[0]; const pr = c.projects.find(x => x.id === ws.current?.project) || c.projects[0]; res(pr.map.clusters[0].topics[0].id); }; }; }));
  ok('demo loads', !!pageId);
  await go('');
  ok('Clients & projects has a visible demo button', (await page.getByRole('button', { name: 'Remove the demo' }).count()) === 1);
  const own = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('seo-planner', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('workspace'); g.onsuccess = () => { const ws = JSON.parse(g.result); const c = ws.clients.find(x => !x.demo); res(c ? c.projects[0].map.pillar : ''); }; }; }));
  ok('the demo leaves your own project alone', own === 'Complete Guide to SEO', own);

  // ---- WordPress: connect, test, save a draft, update it, read the site's pages
  await go('settings?tab=wordpress');
  await page.getByPlaceholder(/your-site|brightsmile/).first().fill(WP);
  await page.getByPlaceholder('e.g. editor').fill('tester');
  await page.getByLabel('Application password').fill('abcd efgh ijkl mnop qrst uvwx');
  await page.getByRole('button', { name: 'Test the connection' }).click();
  await page.waitForTimeout(800);
  const t1 = await page.locator('body').innerText();
  ok('WordPress test shows who is logged in', /Test Editor/.test(t1), (t1.match(/[^\n]*Test Editor[^\n]*/) || [''])[0].slice(0, 110));
  ok('test call was read-only', wpCalls.length === 1 && wpCalls[0].method === 'GET');
  ok('login is sent as Basic auth without spaces in the password', wpCalls[0].auth === 'Basic ' + Buffer.from('tester:abcdefghijklmnopqrstuvwx').toString('base64'));

  await go('page/' + encodeURIComponent(pageId) + '/publish');
  const sendBtn = page.getByRole('button', { name: 'Save to WordPress as a draft' });
  ok('publish tab offers "Save to WordPress as a draft"', (await sendBtn.count()) === 1);
  await sendBtn.click();
  await page.waitForTimeout(900);
  const post = wpCalls.find(c => c.method === 'POST');
  const body = post ? JSON.parse(post.body) : {};
  ok('draft is POSTed to /posts', !!post && post.path === '/wp-json/wp/v2/posts', post?.path);
  ok('status is draft, never publish', body.status === 'draft', body.status);
  ok('title, slug, excerpt and HTML body are sent', !!body.title && !!body.slug && !!body.excerpt && /<h2/.test(body.content || ''), `title="${body.title}" slug=${body.slug} html=${(body.content || '').length} chars`);
  ok('body has no second H1', !/<h1/.test(body.content || ''));
  ok('after sending: link to the WordPress editor', (await page.getByRole('link', { name: /Open in the WordPress editor/ }).count()) === 1);
  const upd = page.getByRole('button', { name: 'Update the WordPress copy' });
  ok('button turns into "Update the WordPress copy"', (await upd.count()) === 1);
  await upd.click();
  await page.waitForTimeout(800);
  const post2 = wpCalls.filter(c => c.method === 'POST')[1];
  ok('second send updates the same post (id 321)', !!post2 && post2.path === '/wp-json/wp/v2/posts/321', post2?.path);
  const readFirst = wpCalls.findIndex(c => c.method === 'GET' && /\/posts\/321\?context=edit/.test(c.path));
  ok('before updating, it reads the post\'s status in WordPress', readFirst > -1 && readFirst < wpCalls.indexOf(post2));
  ok('an update to a draft sends no status, so WordPress keeps its own', !!post2 && !('status' in JSON.parse(post2.body)), post2 && post2.body.slice(0, 0));

  // an editor publishes the post in WordPress; the next update must ask and must not unpublish it
  wpState[321] = 'publish';
  const postsBefore = wpCalls.filter(c => c.method === 'POST').length;
  await upd.click();
  await page.waitForTimeout(700);
  const liveAsk = await page.getByText('This page is live').count();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(400);
  ok('updating a page that went live asks first', liveAsk > 0);
  ok('cancelling sends nothing', wpCalls.filter(c => c.method === 'POST').length === postsBefore);
  await upd.click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Update the live page' }).click();
  await page.waitForTimeout(900);
  const post3 = wpCalls.filter(c => c.method === 'POST')[postsBefore];
  ok('the live page is updated in place and stays published', !!post3 && post3.path === '/wp-json/wp/v2/posts/321' && !('status' in JSON.parse(post3.body)) && wpState[321] === 'publish', 'status now ' + wpState[321]);

  // the post is deleted in WordPress; the next send offers a new copy instead of failing
  wpState[321] = 'deleted';
  await upd.click();
  await page.waitForTimeout(700);
  const goneAsk = await page.getByText('The WordPress copy is gone').count();
  await page.getByRole('button', { name: 'Save as a new draft' }).click();
  await page.waitForTimeout(900);
  const post4 = wpCalls.filter(c => c.method === 'POST').pop();
  ok('a deleted post is noticed and sent as a new draft', goneAsk > 0 && post4.path === '/wp-json/wp/v2/posts' && JSON.parse(post4.body).status === 'draft', post4.path);

  await go('structure');
  const before = await page.locator('.tile-accent').first().innerText();
  await page.getByRole('button', { name: /Read pages from WordPress/ }).click();
  await page.waitForTimeout(1500);
  const after = await page.locator('.tile-accent').first().innerText();
  const n0 = Number((before.match(/\n(\d+)/) || [])[1]), n1 = Number((after.match(/\n(\d+)/) || [])[1]);
  ok('reading WordPress adds its 3 posts and pages to the plan', n1 - n0 === 3, `${n0} -> ${n1}`);
  ok('the imported pages are listed', (await page.getByText('Sedation dentistry').count()) > 0 && (await page.getByText('Emergency dentist').count()) > 0);
  ok('listing used GET only', wpCalls.filter(c => /\?per_page/.test(c.path)).every(c => c.method === 'GET'));

  // ---- Tasks
  await go('tasks');
  await page.getByPlaceholder('e.g. Redirect the old pricing page').fill('Check the walk-through task');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.waitForTimeout(400);
  ok('a new task shows in the list', (await page.locator('input[value="Check the walk-through task"]').count()) + (await page.getByText('Check the walk-through task').count()) > 0);

  // ---- AI visibility: add a prompt
  await go('ai');
  await page.getByPlaceholder(/best way to replace/).fill('is a dental implant painful');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.waitForTimeout(400);
  ok('a new AI prompt shows in the list', (await page.getByText('is a dental implant painful').count()) > 0);

  // ---- Clustering: open a row
  await go('clustering');
  await page.getByRole('button', { name: /^dental implant cost$/ }).first().click();
  await page.waitForTimeout(300);
  ok('a clustering row opens with its terms', (await page.getByText('Search terms for this one page').count()) === 1);

  // ---- Competitor gap: add a page by hand (pasted, so nothing is fetched), every view, CSV, paste again, remove
  await go('page/' + encodeURIComponent(pageId) + '/competitors');
  const cards = () => page.locator('[aria-label^="Remove "]').count();
  const c0 = await cards();
  ok('the demo page compares with five pages', c0 === 5, String(c0));
  ok('the add-by-hand form is on the page', (await page.getByRole('heading', { name: 'Add a competitor by hand' }).count()) === 1);
  await page.getByLabel('Competitor page address').fill('https://rival-clinic.example/implants');
  await page.getByLabel('Competitor page source or text').fill('<html><head><title>Rival implants guide</title><meta name="description" content="Implant prices and steps."></head><body><article><h1>Implants</h1><h2>Dental implant cost</h2><p>Dental implant cost depends on the bone graft and the crown.</p><h2>Dental implant procedure</h2><p>The dental implant procedure takes two visits.</p><a href="/booking">Book</a><a href="https://www.ada.org/implants">ADA</a></article></body></html>');
  await page.getByRole('button', { name: 'Add the competitor' }).click();
  await page.waitForTimeout(500);
  ok('a pasted competitor is added', (await cards()) === c0 + 1 && (await page.getByText('Rival implants guide').count()) > 0);
  ok('the form is cleared after adding', (await page.getByLabel('Competitor page address').inputValue()) === '');
  const views = [
    ['Overview and scores', /Scoreboard[\s\S]*Top fixes for your page/],
    ['Keywords and terms', /Your target keywords on each page/],
    ['Entities and semantics', /Entity coverage[\s\S]*Groups of related terms/],
    ['Headings', /Heading outlines side by side/],
    ['Questions', /Add every open question to the brief/],
    ['Linking', /Sources they cite[\s\S]*Their internal links/],
    ['Title, meta and tone', /Tone and readability/],
    ['Expert checklist', /Checklist score/]
  ];
  const gapTab = name => page.getByRole('tablist', { name: 'Gap views' }).getByRole('tab', { name, exact: true });
  const missingViews = [];
  for (const [name, re] of views) {
    await gapTab(name).click();
    await page.waitForTimeout(250);
    if (!re.test(await page.locator('[role="tabpanel"]').innerText())) missingViews.push(name);
  }
  ok('every gap view opens with its content', missingViews.length === 0, missingViews.join(', '));
  ok('the open view is kept in the address', /[?&]gap=checklist/.test(page.url()), page.url().replace(base, ''));
  await gapTab('Keywords and terms').click();
  await page.waitForTimeout(250);
  const kwBefore = await page.getByText('In the keywords', { exact: true }).count();
  await page.getByRole('tabpanel').getByRole('button', { name: 'Keyword', exact: true }).first().click();
  await page.waitForTimeout(300);
  ok('a missing term can be added to the keywords', (await page.getByText('In the keywords', { exact: true }).count()) === kwBefore + 1);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  ok('the gap downloads as CSV', /-competitor-gap\.csv$/.test(csv.suggestedFilename()), csv.suggestedFilename());
  const rival = page.locator('.well', { hasText: 'Rival implants guide' }).first();
  await rival.getByRole('button', { name: 'Paste the page' }).click();
  await page.getByLabel('Pasted page').fill('<html><head><title>Rival implants guide</title></head><body><article><h2>Implant cost in 2026</h2><p>Prices changed this year for every dental implant.</p></article></body></html>');
  await page.getByRole('button', { name: 'Use this page' }).click();
  await page.waitForTimeout(400);
  ok('pasting a page again replaces what was read', (await page.getByRole('dialog').count()) === 0 && /\b1[0-9] words\b|\b[0-9] words\b/.test(await rival.innerText()), (await rival.innerText()).split('\n').find(l => /words/.test(l)));
  await page.getByRole('button', { name: 'Remove rival-clinic.example' }).click();
  await page.waitForTimeout(400);
  ok('a competitor can be removed, with Undo offered', (await cards()) === c0 && (await page.getByRole('button', { name: 'Undo' }).count()) > 0);

  // ---- Map: pillars, sub-pages and kinds of page
  await go('map');
  const mapText0 = await page.locator('main').innerText().catch(() => '');
  ok('map renders both demo pillars', /Dental Implants/i.test(mapText0) && /Dental Clinic in Pune/.test(mapText0) && (await page.getByText('Pillar page 2 of 2').count()) === 1);
  await page.getByRole('button', { name: 'More for Dentist in Kothrud' }).click();
  await page.getByRole('menuitem', { name: 'Add a sub-page under it' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Dentist near Kothrud depot');
  await page.getByRole('button', { name: 'Add sub-page' }).click();
  await page.waitForTimeout(400);
  const subRow = page.locator('[data-depth="1"]').filter({ has: page.locator('input[value="Dentist near Kothrud depot"]') });
  ok('a sub-page goes under its topic and takes its kind of page', (await subRow.count()) === 1 && /Location/.test(await subRow.first().innerText()));
  await page.getByRole('button', { name: 'More for Dentist in Baner' }).click();
  await page.getByRole('menuitem', { name: /Kind of page/ }).hover();
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: /^Money page/ }).click();
  await page.waitForTimeout(300);
  const baner = page.locator('[data-depth]').filter({ has: page.locator('input[value="Dentist in Baner"]') });
  ok('the kind of page can be changed from the menu', /Money page/.test(await baner.first().innerText()));
  await page.getByRole('button', { name: 'New pillar' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Cosmetic dentistry in Pune');
  await page.getByRole('button', { name: 'Add pillar' }).click();
  await page.waitForTimeout(400);
  ok('a new pillar can be added', (await page.getByText('Pillar page 3 of 3').count()) === 1);

  // ---- the tree graphs: map, website, categories, outline
  await go('map?view=graph');
  await page.getByRole('button', { name: 'Close to the first level' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Dental Clinic in Pune, closed/ }).click();
  await page.waitForTimeout(300);
  ok('a closed branch of the map graph opens, with its details card', (await page.getByRole('button', { name: /^Dental Clinic in Pune, open/ }).count()) === 1 && (await page.getByRole('dialog', { name: 'Details' }).count()) === 1);
  await page.getByPlaceholder('Find in the graph').fill('viman');
  await page.waitForTimeout(300);
  ok('a search opens the branch that holds the match', (await page.getByRole('button', { name: /^Dentist in Viman Nagar/ }).count()) === 1);
  const [graphSvg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG', exact: true }).click()]);
  ok('the graph downloads as SVG', /topical-map-graph\.svg$/.test(graphSvg.suggestedFilename()), graphSvg.suggestedFilename());
  await go('structure?view=graph');
  ok('the website graph starts with the blog plan closed', (await page.getByRole('button', { name: /^Dental Implants: The Complete Guide, closed/ }).count()) === 1 && (await page.getByRole('button', { name: /^Services, open/ }).count()) === 1);
  await go('structure?tab=taxonomy');
  ok('the categories graph shows the blog, its categories and the posts without one', (await page.getByRole('button', { name: /^Blog, open/ }).count()) === 1 && (await page.getByRole('button', { name: /^No category yet/ }).count()) === 1);

  // ---- brief: section details, outline graph, keyword mapping, import (previewed, not applied), keyword picker
  await go('page/' + encodeURIComponent(pageId));
  const outlineTile = page.locator('section.tile', { has: page.locator('h2', { hasText: /^Outline$/ }) });
  await outlineTile.getByRole('button', { name: 'Show the section details' }).nth(1).click();
  await outlineTile.getByRole('tab', { name: /Entities/ }).click();
  ok('a heading opens with its keywords, questions and entities', (await outlineTile.getByLabel('Entities in this section').inputValue()).length > 0);
  const graphTile = page.locator('section.tile', { has: page.locator('h2', { hasText: 'Structure graph' }) });
  await graphTile.locator('[data-node][aria-label^="Full mouth dental implants cost"]').click();
  await graphTile.getByRole('button', { name: 'Edit the heading' }).click();
  await page.waitForTimeout(600);
  ok('the outline graph jumps to the heading', (await page.evaluate(() => document.activeElement && document.activeElement.value)) === 'Full mouth dental implants cost');
  ok('keyword mapping lists every keyword with its heading', /of \d+ keywords placed/.test(await page.locator('section.tile', { has: page.locator('h2', { hasText: 'Keyword mapping' }) }).innerText()));
  for (const t of ['Google Autocomplete ideas', 'AI coverage', 'Custom fields']) ok(`the brief has “${t}”`, (await page.locator('h2', { hasText: t }).count()) === 1);
  await outlineTile.getByRole('button', { name: 'Import an outline' }).click();
  await page.getByLabel('The outline to import').fill('# Test\n## Section A\nKeywords: alpha, beta\n### Sub A1\n## Section B');
  await page.waitForTimeout(300);
  ok('a pasted outline is previewed', /4 headings found · 2 keywords/i.test(await page.getByRole('dialog').innerText()));
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  const kwTile = page.locator('section.tile', { has: page.locator('h2', { hasText: /^Keywords$/ }) });
  const kwRows0 = await kwTile.locator('tbody tr').count();
  await kwTile.getByRole('button', { name: 'Pick from your data' }).click();
  await page.getByRole('dialog').locator('tbody tr').first().getByRole('checkbox').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Add 1 keyword$/ }).click();
  await page.waitForTimeout(300);
  ok('a keyword can be picked from the keyword data', (await kwTile.locator('tbody tr').count()) === kwRows0 + 1);

  // ---- Reports: preview is built
  await go('reports');
  const src = await page.locator('iframe[title="Report preview"]').getAttribute('srcdoc');
  ok('report preview holds the report', !!src && /Search performance/.test(src) && /Top pages/.test(src), `${(src || '').length} chars`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download the report/ }).click()]);
  ok('report downloads as .html', /\.html$/.test(dl.suggestedFilename()), dl.suggestedFilename());

  // ---- Keywords: the table is filled
  await go('keywords');
  ok('keywords table has rows', (await page.locator('table.data tbody tr').count()) > 5);

  // ---- persistence: reload keeps the WordPress link and the new task
  await page.reload();
  await page.waitForSelector('h1');
  await go('page/' + encodeURIComponent(pageId) + '/publish');
  ok('after a reload the page still knows its WordPress copy', (await page.getByRole('button', { name: 'Update the WordPress copy' }).count()) === 1);

  ok('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' || '));
  ok('no request went outside the app and the pretend WordPress', blocked.length === 0, [...new Set(blocked)].slice(0, 4).join(' , '));
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  await browser.close();
  if (failed) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e.message.slice(0, 600)); process.exit(1); });
