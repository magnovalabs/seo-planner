# Research notes

Why SEO Planner has the screens it has. These notes were written in December 2026, when the first version, a single-file planner, was rebuilt as this app.

Contents:

1. The first version: what it had and what it lacked
2. What SEO teams need
3. What the leading tools offer
4. Where each idea lives in this app
5. What is not in yet
6. Sources

## 1. The first version

### What it had

- **One 665 KB HTML file** with about 280 functions. No build step and no tests. It opened with a double-click and worked offline.
- **11 screens:**
  - clients and projects
  - topical map (tree, table, graph, board, calendar)
  - brief
  - content editor
  - keyword clustering by shared Google results
  - a data library for keyword files
  - live site audit (sitemap, crawl export, link graph, orphan pages, a hub-and-spoke check, link opportunities)
  - website structure (architecture, page inventory, categories and tags)
  - titles and meta
  - competitor analysis
  - rank tracker (Search Console and GA4 by upload or live sync, notes and goals, AI Overview checks, quick wins)
- **Entities:**
  - entity fields under each heading of a page's outline
  - entity extraction from competitor pages through Google's Natural Language API
- **Integrations, set up under Clients:**
  - Claude for drafting
  - a SERP API
  - Google: Search Console, GA4, URL Inspection, Drive backup and Core Web Vitals
  - WordPress drafts from the content editor
  - a fetch proxy
- **A branded client report** (agency name, logo link, colour, summary, next steps), JSON backup and restore, CSV exports and demo data.

Most of its logic was sound, and it was kept. The planning code was split out of the single file into 21 engine modules (`src/engine/`), then given new screens.

### What it lacked

From using it, and from the team that works with it:

- **No writer on a page.** There was no way to filter the plan by writer, and no task list.
- **No project-wide entity map.** Entities lived inside each page's outline. Nothing showed which entities the whole site covers.
- **Internal links came too late.** They were found after publishing, from the crawl. Nothing suggested them while the page was being written.
- **WordPress ran one way only.** The editor could push a draft. Nothing read the site's existing pages back into the plan.
- **Claude worked one field at a time.** It never saw the whole project.
- **AI visibility meant Google AI Overviews only.** ChatGPT, Gemini and Perplexity were not covered.
- **The code was hard to change safely.** One file, no tests, and settings were buried under Clients.

## 2. What SEO teams need

| Finding | Source |
| --- | --- |
| Content creation takes more time than any other SEO task (over 40% say so). | Search Engine Journal, State of SEO 2026 [1] |
| Algorithm change is the biggest challenge (59%). | Digital Information World's summary of the same survey [2] |
| Budget limits are the number one barrier (19.4%). | Search Engine Journal, State of SEO 2025 [3] |
| 55% say the biggest hurdle is a lack of SEO resources. | seoClarity [4] |
| SEO is slow, takes months to show results, and usually involves several people. | Forrester [5] |
| Moving a page between separate tools (brief, writing, publishing) adds 2 to 4 hours per article. This is a vendor's claim. | averi.ai [6] |
| Spreadsheets are still the default way to plan and track pages. | Siege Media [7] |
| Client reports work best under the agency's own brand, opening with a summary that answers "so what?". | Vendasta [8], AgencyAnalytics [9] |

What this asks of the tool:

- **One place from keyword to published draft,** so no time goes into moving work between tools.
- **Low cost.** It runs in the browser on your own keys, with no subscription.
- **Room for several people:** a writer on every page, tasks with owners, and a filter by writer.
- **Change over time made visible:** comparison periods, notes on the chart, a change log, and pages losing clicks.
- **Reports a client will read:** summary first, in the agency's colours.

## 3. What the leading tools offer

Read in December 2026 from each vendor's own feature pages, with third-party reviews where noted.

**Keyword Insights** [10]
- Clustering by shared Google results, with intent per cluster.
- Topical clusters: how similar the clusters are to each other.
- Briefs built around "information gain".
- A writer assistant and an AI writer agent.
- Search Console and WordPress integrations, and an API.

**Surfer** [11][12]
- A Content Editor that scores a draft as you write.
- A Topical Map built from Search Console that refreshes every 14 days and turns a topic into an outline.
- Content audit, auto-optimise and automatic internal links.
- An AI Tracker for ChatGPT, Perplexity, Gemini and Google, with fan-out queries, mention gap, sentiment and owned-content citations.
- Its WordPress plugin gained the full Content Editor in October 2026. Its MCP server left beta the same month.

**Frase** [13]
- Briefs from the top results.
- Topic clusters that turn missing subtopics into briefs.
- Two draft scores, one for search and one for AI answers (GEO), plus AI visibility tracking.
- A site audit, and publishing to WordPress, Webflow and others.
- Content Guard watches pages for decay.
- One ranked list of opportunities.
- An MCP server and an API.

**SEOTesting** [14][15]
- Time-based and split SEO tests, plus LLM traffic tests.
- A monthly report, click-rate reports and keyword cannibalisation.
- A zero-click report and a query fan-out generator.
- Content groups.
- Sitemap and robots.txt monitoring.
- Rank tracking from Search Console data.
- Striking distance (positions 11 to 30) and a 12-month content decay report.
- An API and an MCP server.

**Sitebulb** [16][17]
- Crawl findings arrive as prioritised hints in 15 categories, not raw rows.
- Each hint has an importance (Critical, High, Medium, Low, Insight) and a type (Issue, Opportunity, Potential Issue).
- Each hint shows how many URLs it affects and what share of the site that is.
- Screaming Frog is the more configurable, scriptable crawler. Sitebulb is the more guided one.

**Ahrefs** [18][19]
- Site Explorer, Keywords Explorer and Content Gap.
- Rank Tracker (190 locations) and Site Audit (170+ checks).
- Brand Radar for AI visibility.
- Its 2026 updates add grouping keywords by entity (brand, product or person).

**Semrush** [20][21]
- Position tracking for keywords and for AI prompts.
- Prompt research.
- Share of voice and sentiment across AI platforms.
- An AI-readiness site audit.

**AI visibility trackers** [22][23]
- **Peec AI** (from about $95 a month) shows the source URLs behind each answer.
- **Profound** is the enterprise option.
- **Otterly** (from $29 a month) exports raw answers on every plan.
- Across the category, the useful parts are multi-assistant coverage, the cited sources, and share of voice against competitors.

Prices come from third-party reviews and change often. Check them with each vendor.

## 4. Where each idea lives in this app

| Idea | Seen in | In SEO Planner |
| --- | --- | --- |
| Group keywords by shared Google results, with intent | Keyword Insights | **Clustering.** Choose 2 to 6 shared results in the top 10, soft or hard. Each idea has a priority score, the position you already hold, and a warning when your own pages compete. |
| A topic becomes a brief, then a draft | Surfer, Frase | **Topical map**, then the page's **Brief** and **Write** tabs |
| Score the draft while writing | Surfer, Frase | **Write** tab, with a live score and checks |
| Suggest internal links while writing | Surfer | **Links** tab: links this page should carry, ready to place, and drafts that should link here |
| Entities per page and across the site | Ahrefs, Keyword Insights briefs | **Entities** tab, plus the **Entities** view of the topical map |
| Prioritised audit findings with the fix | Sitebulb | **Site audit**: most serious first, what to do and why, one click to a task |
| Striking distance, low click rate, cannibalisation, decay | SEOTesting | **Performance → Quick wins**: positions 4 to 20 with demand, low click rate, two pages on one query, and pages that lost a quarter or more of their clicks |
| Notes and a change log on the trend | SEOTesting | **Performance**: notes on the chart and a change log |
| Track prompts across AI assistants and who is cited | Semrush, Peec AI, Otterly, Surfer | **AI visibility**: by assistant, cited or mentioned or not, and the sites cited instead |
| Query fan-out | SEOTesting, Surfer | **Claude desk** job "List the questions AI search will ask" and **AI visibility → Ask Claude for prompts** |
| Publish to WordPress | Frase, Surfer, Keyword Insights | **Publish** tab: draft by default. An update keeps WordPress's status and asks before changing a live page. **Site structure** reads the site's pages and posts back. |
| AI assistants working on the project's data | Surfer MCP, Frase MCP, SEOTesting MCP | **Claude desk** (eight jobs on your own key), plus one downloadable file with the whole project for a Claude project or Claude Code |
| Branded report, summary first | AgencyAnalytics, Vendasta | **Reports**: logo, colour, summary, goals, sections, a live preview, download or print to PDF |
| Writers, tasks and owners | the team's own request | Writer on every page and a writer filter on the map. **Tasks** with owner, due date and priority. |

## 5. What is not in yet

- **No MCP server or public API.** Claude works through the Claude desk on your key, or through the project file.
- **No split testing.** SEOTesting-style test and control groups are not built.
- **No daily rank tracker.** Positions are Search Console averages.
- **AI checks are manual.** You open each prompt in the assistant and record who was cited. Nothing runs prompts automatically, because that needs paid API access to each assistant.
- **No crawler.** The audit reads a crawl export (Screaming Frog or similar), the sitemap and Search Console.
- **No shared login.** The work lives in one browser. A project moves between people as a file.

## 6. Sources

1. Search Engine Journal, State of SEO 2026: https://www.searchenginejournal.com/the-state-of-seo-2026-how-to-survive/555368/
2. Digital Information World, SEO in 2026: https://www.digitalinformationworld.com/2025/09/seo-in-2026-content-ai-and-authority.html
3. Search Engine Journal, State of SEO report: https://www.searchenginejournal.com/state-of-seo-report
4. seoClarity, biggest challenges for SEOs: https://seoclarity.net/research/biggest-challenges-for-seos
5. Forrester, SEO must solve its marketing problem: https://www.forrester.com/blogs/seo-must-solve-its-marketing-problem
6. averi.ai, keyword to brief to draft to publish: https://www.averi.ai/guides/keyword-brief-draft-publish-modern-seo-content-workflow
7. Siege Media, organisation tips for SEOs: https://www.siegemedia.com/seo/organization-tips-for-seos
8. Vendasta, white-label SEO reports: https://www.vendasta.com/blog/white-label-seo-reports/
9. AgencyAnalytics, branded SEO reports: https://agencyanalytics.com/blog/branded-seo-reports
10. Keyword Insights features: https://www.keywordinsights.ai/features/
11. Surfer Topical Map: https://surfer.ai/topical-map/
12. Surfer updates: https://surfer.ai/updates/
13. Frase features: https://www.frase.io/features
14. SEOTesting features: https://seotesting.com/features/
15. SEOTesting content decay report: https://seotesting.com/?p=2539
16. Sitebulb hints: https://sitebulb.com/hints/
17. Screaming Frog vs Sitebulb: https://www.madx.digital/learn/screaming-frog-vs-sitebulb
18. What is Ahrefs: https://help.ahrefs.com/getting-started-with-ahrefs/ahrefs-explained/what-is-ahrefscom
19. Ahrefs, new in July and August 2026: https://ahrefs.com/blog/new-features-july-august-2026/
20. Semrush AI visibility features: https://www.semrush.com/kb/1626-ai-visibility-features
21. Semrush, getting started with the AI Visibility Toolkit: https://www.semrush.com/kb/1496-getting-started-with-ai-visibility-toolkit
22. Clearscope, best AI search visibility tools for 2026: https://www.clearscope.io/blog/Best-AI-Search-Visibility-Tools-for-2026
23. SE Ranking, Peec AI alternatives: https://visible.seranking.com/blog/peec-ai-alternatives/
