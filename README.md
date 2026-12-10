# SEO Planner

Plan, write and measure SEO work for several clients in one place: topical maps, keyword clustering, briefs, a scoring editor, entities, internal links, a site audit, Search Console performance, AI search visibility, tasks and client reports.

It runs in the browser. There is no server and no sign-up. Your work is saved in the browser you use, and every connection uses your own key.

**Open it: https://magnovalabs.github.io/seo-planner/**

The first visit opens on a demo: two sample clients (a dental clinic and a nutrition shop) with every screen filled, so you can see how each part works before you add your own. **Remove the demo** on Clients & projects takes it away, and **Load the demo** brings it back. Your own projects are not touched either way.

## What is in it

| Area | Screen | What it does |
| --- | --- | --- |
| Plan | Overview | Where the project stands, the search numbers, and the next useful jobs. |
| | Topical map | One or more pillar pages, each with its clusters, topics and sub-pages at any depth. Every page has a kind: blog post, money page, location page, product page and more. Shown as a map, table, board, calendar, tree graph or entity map. Filter by writer, status or a search word. Imported lists go under the pillar you choose. |
| | Keywords | Every keyword file you bring in, in one table, with the page that already targets each term. |
| | Clustering | Groups search terms that share Google results, names the page each group needs, ranks the ideas, and adds them to the map. |
| | Site structure | The site's page tree, categories and tags, each also as a tree graph. Reads the existing pages and posts from WordPress. |
| | Titles & meta | Every title and description with length bars and the fixes still open. |
| Page | Brief, Write, Entities, Links, Competitors, Publish | The brief (an outline with the keywords, questions, entities, links and AI queries of each heading, a structure graph, outlines imported from ChatGPT, Claude, Surfer or a document, keyword mapping, Google Autocomplete ideas, AI coverage and custom fields), a draft editor with a live score, the entities the page should cover, the internal links it should carry and receive, a competitor gap, then **Save to WordPress as a draft**. The competitor gap sets the page next to the pages that rank (found on Google, typed in, pasted, or uploaded as saved pages) in eight views: scores, terms, entities, headings, questions, links, titles and tone, and an expert checklist. |
| Measure | Performance | Clicks, impressions, click rate and position against a comparison period, with notes on the chart, a rank tracker, quick wins and a change log. |
| | Site audit | Issues from a crawl export, the sitemap and Search Console, most serious first, each with what to do and why. |
| | AI visibility | The prompts people ask ChatGPT, Gemini, Perplexity and Google's AI answers, whether you are cited, and who is cited instead. |
| Deliver | Tasks | Jobs with an owner, a due date and a priority, linked to their page. |
| | Reports | A branded client report (logo, colour, summary, goals) to download or print as PDF. Also the plan as CSV and a content calendar (.ics). |
| General | Clients & projects, Settings | Several clients and projects, backups, and the connections below. |

Files it reads: Search Console exports (ZIP or CSV, one or two periods), GA4 pages, Semrush, Ahrefs, Google Keyword Planner, People Also Ask and AlsoAsked, a crawl export (Screaming Frog or similar), a sitemap, a SERP export, and topical maps written by Claude or ChatGPT (Markdown, CSV or JSON).

## Connections

All optional. Each one uses your own account and key.

- **Google Search Console and GA4.** Live sync through Google sign-in. Create an OAuth Client ID in Google Cloud and add the address you open the planner from as an Authorized JavaScript origin. Uploading the exports works without it.
- **Google results (SERP).** A Serper or DataForSEO key. Clustering and competitor discovery use it. Each lookup is paid by your account, so clustering asks before it reads a batch.
- **WordPress.** Your site address, user name and an Application Password (WordPress → Users → Profile). It can test the login, save a page as a draft, update that same post later, and read the site's pages and posts into the plan. A page goes in as a draft unless you choose another status. An update keeps the status the post has in WordPress, and the planner asks before it changes a live page or publishes one.
- **Claude.** Your own API key from the Claude Console. The **Claude desk** runs ten jobs on the project's own data: find missing topics, fill a brief, plan an outline, map the entities, suggest internal links, write the missing titles and descriptions, list the questions AI search will ask, write a first draft, plan how to beat the competitor pages, and find the entities on them. Without a key, copy the prompt into Claude and paste the answer back. You can also download one file with the whole project and add it to a Claude project or open it in Claude Code.
- **Reading other sites' pages.** Browsers block most cross-site reads. Settings holds the code for a small relay you can deploy free on Cloudflare Workers. Without it, paste a competitor page's source or text, or upload the page saved from the browser (.html or single-file .mhtml).

## Your data

- Everything is stored in this browser (IndexedDB). Nothing is sent anywhere except to the services you connect.
- Keys and passwords stay in this browser too. For WordPress, use an Application Password, never your main login.
- Clearing the browser's site data deletes the work. Download a backup from **Clients & projects** now and then, and open it on another computer to move your work there. A single project can also be shared as a file.

## Run it on your computer

Needs Node.js 22.12 or newer.

```sh
npm install
npm run dev       # opens on http://localhost:5173
npm test          # engine tests
npm run build     # type-check, then build to dist/
```

The build uses relative paths and hash links, so `dist/` runs from any folder or static host.

`scripts/walk.cjs` clicks through the main flows in a real browser: the demo, WordPress (test, draft, update, a page that went live, a deleted post, reading the site back), tasks, AI prompts, clustering, the competitor gap (a page added by hand, every view, the CSV), the map's pillars, sub-pages and kinds of page, the tree graphs, the brief's outline tools, the report and a reload. WordPress there is a pretend site inside the script, and every other outside request is blocked. How to run it is at the top of the file. It needs Playwright, so it is not part of `npm test`.

## Deploy

Every push to `main` runs [`.github/workflows/pages.yml`](.github/workflows/pages.yml): install, test, build, then publish `dist/` to GitHub Pages.

## How the code is laid out

```
src/
  engine/     the planning logic in plain JavaScript: state, saving, undo, importers,
              clustering, audit, links, entities, reports, Google, demo data
  lib/        typed helpers: Claude client, WordPress client, draft scoring, tasks
  features/   the Claude desk and its ten jobs
  screens/    one file per screen; page/ holds the six page tabs, map/ the map views,
              structure/ the site graphs
  ui/         kit.tsx (shared parts), viz.tsx (charts, drawn in SVG) and TreeGraph.tsx
              (the tree graph the map, the site and the outline share)
  store.ts    React hooks over the engine state
  index.css   design tokens, light and dark
```

Stack: React 19, TypeScript, Vite, Tailwind CSS 4, Radix primitives, Phosphor icons, Inter Tight.

## Rules that keep it stable

- The engine keeps one workspace object (`S.ws`, `S.map`). Change it in place, then call `commit()` to save and refresh. Read it in screens with `useEngine()` or `useDerived()`.
- Anything that deletes or replaces work goes through `destructive()` or `wsDestructive()`, which shows an Undo button. Undo swaps the whole map, so look a page up by its id on each render instead of keeping a reference.
- Render lists with plain functions and keys. A component declared inside another component remounts on every change and drops the text cursor.
- Charts use the `--viz-*` colours in `src/index.css`. Both modes were checked for colour-blind separation and contrast.
- Keep the first load small. Large libraries load on first use, as the Claude library and the demo data already do.
- Test WordPress against a copy or the pretend site in `scripts/walk.cjs`, never a live client site. Run the walk-through before a release.

## Research

[docs/RESEARCH.md](docs/RESEARCH.md) covers what the first version had, what SEO teams need, what the leading tools offer, and where each borrowed idea lives in this app.
