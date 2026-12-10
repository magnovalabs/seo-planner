// Jobs Claude can do for a project. Each job builds one prompt from the project's data and knows how to
// put Claude's answer back into the project. The same prompt works two ways: run here with the user's own
// API key, or copied into any Claude chat and the answer pasted back.
import { S } from '@/engine/state.js';
import { competitorModel, gapReport, ownPageData } from '@/engine/competitor.js';
import { mergeAiEntities } from '@/engine/entities.js';
import { destructive } from '@/engine/host.js';
import { applyStructure, parseStructure } from '@/engine/importers.js';
import { clustersOf, newCluster, newTopic, pillarsOf, topicKids } from '@/engine/model.js';
import { fixOutline, makeNode } from '@/engine/outline.js';
import { WRITER_SYSTEM, briefContext } from '@/engine/report.js';
import { pageUrl } from '@/engine/seo.js';
import { filledRows, nameOf, normalize, rawName, today } from '@/engine/utils.js';
import { parseJsonAnswer } from '@/lib/claude';
import { allPages, current, findPage, type PageEntry } from '@/store';

export interface Job {
  id: string;
  label: string;
  what: string;
  needsPage?: boolean;
  answer: 'json' | 'markdown';
  maxTokens?: number;
  system?: string;
  build: (page?: PageEntry | null, note?: string) => string;
  /** Applies the answer and returns one line saying what changed. */
  apply: (answer: string, page?: PageEntry | null) => string;
}

const STRATEGIST =
  'You are a senior SEO strategist. You plan topical maps, briefs, internal links and entity coverage for real client websites. Be specific to the niche, never generic. Do not invent search volumes, statistics or facts.';

const JSON_ONLY = 'Answer with one JSON object only, no text before or after it.';

export function projectContext() {
  const { client, project } = current();
  const m = S.map;
  const lines = [
    `Client: ${client.name}${client.niche ? ' (' + client.niche + ')' : ''}`,
    client.website ? `Website: ${client.website}` : '',
    `Project: ${project.name}`
  ].filter(Boolean);
  const kw = (p: any) => (p.brief?.['Primary keyword']?.trim() ? ' [keyword: ' + p.brief['Primary keyword'].trim() + ']' : '');
  const kind = (p: any) => (p.meta?.pageType ? ' {' + p.meta.pageType + '}' : '');
  for (const P of pillarsOf(m)) {
    lines.push('', `Pillar page: ${nameOf(P)}${kw(P)}`);
    for (const c of P.clusters) {
      lines.push(`- Cluster: ${nameOf(c)}${kw(c)}`);
      // sub-pages sit one step deeper under the topic they belong to
      const walk = (parent: any, depth: number) => {
        for (const t of topicKids(c, parent)) {
          lines.push(`${'  '.repeat(depth + 1)}- ${nameOf(t)}${kw(t)}${kind(t)} (${t.meta?.status || 'Idea'})`);
          walk(t, depth + 1);
        }
      };
      walk(null, 0);
    }
  }
  const site = (m.sitePages || []).map((x: any) => `- ${nameOf(x)} (${x.meta?.pageType || 'page'})`);
  if (site.length) lines.push('', 'Other website pages:', ...site.slice(0, 80));
  return lines.join('\n');
}

function pageList() {
  return allPages()
    .map(e => `- ${nameOf(e.page)} | ${pageUrl(e.page) || 'no URL yet'} | keyword: ${(e.page.brief?.['Primary keyword'] || '—').trim()}`)
    .join('\n');
}

const need = (page?: PageEntry | null) => {
  if (!page) throw new Error('Choose a page for this job first.');
  return page;
};

export const JOBS: Job[] = [
  {
    id: 'gaps',
    label: 'Find missing topics in the map',
    what: 'Claude reads the whole topical map and proposes the supporting topics and clusters that are missing.',
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 8000,
    build: (_p, note) =>
      `Here is a topical map for a client website.\n\n${projectContext()}\n\nFind the gaps: topics a searcher in this niche expects that the map does not cover yet. Propose 10 to 20 new supporting topics. Put each one in an existing cluster when it fits, or in a new cluster when it truly needs one. Give each topic one main keyword phrased the way people search, and its search intent (Informational, Commercial, Transactional or Navigational). Do not repeat a topic that is already there.${pillarsOf(S.map).length > 1 ? ' The map has more than one pillar: name the pillar each topic belongs under.' : ''}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\n${JSON_ONLY} Shape:\n{"type":"topics","add":[{${pillarsOf(S.map).length > 1 ? '"pillar":"pillar name",' : ''}"cluster":"cluster name","topic":"page title","keyword":"main keyword","intent":"Informational"}]}`,
    apply: answer => {
      const data = parseJsonAnswer<{ add?: { pillar?: string; cluster?: string; topic?: string; keyword?: string; intent?: string }[] }>(answer);
      const rows = (data.add || []).filter(r => r?.topic && String(r.topic).trim());
      if (!rows.length) throw new Error('No topics found in this answer.');
      let topics = 0,
        clusters = 0;
      destructive('Topics from Claude added', () => {
        for (const r of rows) {
          const cname = String(r.cluster || 'New ideas').trim();
          const P = r.pillar ? pillarsOf(S.map).find((x: any) => normalize(rawName(x)) === normalize(r.pillar)) : null;
          let c = (P ? P.clusters : clustersOf(S.map)).find((x: any) => normalize(x.name) === normalize(cname));
          if (!c) {
            c = newCluster(cname);
            (P || S.map).clusters.push(c);
            clusters++;
          }
          if (c.topics.some((t: any) => normalize(t.name) === normalize(r.topic))) continue;
          const t = newTopic(String(r.topic).trim());
          if (r.keyword) t.brief['Primary keyword'] = String(r.keyword).trim();
          if (r.intent) t.brief['Page intent'] = String(r.intent).trim();
          t.meta.source = 'Claude · ' + today();
          c.topics.push(t);
          topics++;
        }
      });
      return `${topics} topic${topics === 1 ? '' : 's'} added${clusters ? `, ${clusters} new cluster${clusters === 1 ? '' : 's'}` : ''}.`;
    }
  },
  {
    id: 'brief',
    label: 'Fill in the brief for a page',
    what: 'Claude proposes the main keyword, intent, audience, angle, title, meta description, slug and the questions to answer.',
    needsPage: true,
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 6000,
    build: (page, note) => {
      const e = need(page);
      return `Fill in the content brief for one page of this website.\n\n${projectContext()}\n\nThe page: ${nameOf(e.page)} (${e.type}${e.parent ? ', under ' + nameOf(e.parent) : ''})\nWhat is already decided:\n${briefContext(e.page) || '(nothing yet)'}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\nRules: SEO title 30 to 60 characters with the keyword near the start. Meta description 120 to 160 characters with a clear benefit. URL slug short, lowercase, hyphenated. 5 to 8 real questions people ask, each with a two-sentence answer. Up to 12 secondary keywords, no volumes.\n\n${JSON_ONLY} Shape:\n{"type":"brief","fields":{"Primary keyword":"","Page intent":"","Audience":"","Tone of voice":"","Content goal":"","Call to action":"","Content angle":"","SEO title":"","Meta description":"","URL slug":""},"keywords":["",""],"questions":[["question","short answer"]]}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const data = parseJsonAnswer<{ fields?: Record<string, string>; keywords?: string[]; questions?: [string, string][] }>(answer);
      if (!data.fields && !data.keywords && !data.questions) throw new Error('This answer has no brief in it.');
      const allowed = ['Primary keyword', 'Page intent', 'Audience', 'Tone of voice', 'Content goal', 'Call to action', 'Content angle', 'SEO title', 'Meta description', 'URL slug'];
      let n = 0;
      destructive('Brief from Claude applied', () => {
        const p = e.page;
        for (const k of allowed) {
          const v = String(data.fields?.[k] ?? '').trim();
          if (v && !(p.brief[k] || '').trim()) {
            p.brief[k] = v;
            n++;
          }
        }
        const have = new Set(p.plan.keywords.map((r: string[]) => normalize(r[0])));
        for (const kw of data.keywords || []) {
          const k = String(kw || '').trim();
          if (k && !have.has(normalize(k))) {
            p.plan.keywords.push([k, '', '', 'Claude']);
            have.add(normalize(k));
            n++;
          }
        }
        const haveQ = new Set(p.plan.questions.map((r: string[]) => normalize(r[0])));
        for (const q of data.questions || []) {
          const text = String(q?.[0] || '').trim();
          if (text && !haveQ.has(normalize(text))) {
            p.plan.questions.push([text, String(q?.[1] || '').trim(), 'Claude']);
            n++;
          }
        }
      });
      return `${n} brief item${n === 1 ? '' : 's'} filled. Fields you had already written were left alone.`;
    }
  },
  {
    id: 'outline',
    label: 'Plan the outline for a page',
    what: 'Claude plans the H2 and H3 structure with the keywords and notes for each section.',
    needsPage: true,
    answer: 'markdown',
    system: STRATEGIST,
    maxTokens: 6000,
    build: (page, note) => {
      const e = need(page);
      return `Create an SEO content outline for this page. Use Markdown headings (# for H1, ## H2, ### H3). Under each heading add a line "Keywords: …" (2–4 keywords from the list that fit that section) and, where useful, "Notes: …" with what the section must cover. Include a "## Frequently asked questions" section with ### questions. Match the search intent; 6–10 H2s. Output the outline only.${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\n${briefContext(e.page)}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const items = parseStructure(answer, 'outline.md');
      if (!items.length) throw new Error('No headings found in this answer.');
      let count = 0;
      destructive('Outline from Claude applied', () => {
        const root = fixOutline((e.page.brief.outline ??= makeNode(rawName(e.page))));
        count = applyStructure(root, items, { mode: 'replace', source: 'Claude' });
      });
      return `Outline replaced with ${count} headings.`;
    }
  },
  {
    id: 'entities',
    label: 'Map the entities for a page',
    what: 'Claude lists the people, places, organisations, products and concepts this page must mention to be complete.',
    needsPage: true,
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 5000,
    build: (page, note) => {
      const e = need(page);
      const have = (e.page.semantic?.entities || []).map((x: any) => x.name).filter(Boolean);
      return `List the entities a complete, trustworthy page on this topic covers. An entity is a named thing a search engine can recognise: a person, organisation, place, product, medical or technical term, law, standard, event, or a core concept of the field.\n\n${briefContext(e.page)}\n\nAlready listed: ${have.join(', ') || 'none'}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\nGive 15 to 30 entities, most important first. For each: its name as normally written, its type (Person, Organization, Place, Product, Concept, Event or Other), a salience from 1 to 100 for this page, the H2 section where it belongs, and one line on why it matters here. Add a Wikipedia URL only when you are sure it exists.\n\n${JSON_ONLY} Shape:\n{"type":"entities","entities":[{"name":"","type":"Concept","salience":80,"section":"","why":"","sameAs":""}]}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const data = parseJsonAnswer<{ entities?: any[] }>(answer);
      const rows = (data.entities || []).filter(x => x?.name && String(x.name).trim());
      if (!rows.length) throw new Error('No entities found in this answer.');
      let n = 0;
      destructive('Entities from Claude added', () => {
        const sem = (e.page.semantic ||= {});
        const list: any[] = (sem.entities ||= []);
        for (const r of rows) {
          const name = String(r.name).trim();
          const hit = list.find(x => normalize(x.name) === normalize(name));
          const row = {
            name,
            type: String(r.type || 'Concept'),
            salience: Math.max(1, Math.min(100, Number(r.salience) || 50)),
            section: String(r.section || ''),
            why: String(r.why || ''),
            sameAs: /^https?:\/\//.test(String(r.sameAs || '')) ? String(r.sameAs) : '',
            source: 'Claude'
          };
          if (hit) Object.assign(hit, { ...row, sameAs: hit.sameAs || row.sameAs, done: hit.done });
          else {
            list.push(row);
            n++;
          }
        }
      });
      return `${n} new entit${n === 1 ? 'y' : 'ies'} added to this page's map.`;
    }
  },
  {
    id: 'links',
    label: 'Suggest internal links for a page',
    what: 'Claude picks the pages this one should link to, with natural anchor text.',
    needsPage: true,
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 4000,
    build: (page, note) => {
      const e = need(page);
      const have = filledRows(e.page, 'links').map((r: string[]) => r[0]);
      return `Choose internal links for one page of this website.\n\nThe page: ${nameOf(e.page)} | keyword: ${(e.page.brief?.['Primary keyword'] || '—').trim()}\nAlready links to: ${have.join(', ') || 'nothing'}\n\nEvery page on the site (name | URL | keyword):\n${pageList()}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\nPick 4 to 8 pages this page should link to. Always include its parent and the pillar when they are not linked yet. Anchor text must read naturally in a sentence, describe the target page, and vary: never "click here", never the same anchor twice. Use the exact page name from the list as the target.\n\n${JSON_ONLY} Shape:\n{"type":"links","links":[{"target":"page name from the list","anchor":"anchor text","where":"which section of this page the link fits"}]}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const data = parseJsonAnswer<{ links?: { target?: string; anchor?: string }[] }>(answer);
      const rows = (data.links || []).filter(r => r?.target);
      if (!rows.length) throw new Error('No links found in this answer.');
      const byName = new Map(allPages().map(x => [normalize(rawName(x.page)), x]));
      let n = 0;
      destructive('Links from Claude added', () => {
        const list: string[][] = e.page.plan.links;
        const have = new Set(list.map(r => normalize(r[0])));
        for (const r of rows) {
          const hit = byName.get(normalize(r.target));
          if (hit?.page === e.page) continue;
          const target = hit ? pageUrl(hit.page) || rawName(hit.page).trim() : String(r.target).trim();
          if (have.has(normalize(target))) continue;
          list.push([target, String(r.anchor || '').trim()]);
          have.add(normalize(target));
          n++;
        }
      });
      return `${n} internal link${n === 1 ? '' : 's'} added to the plan.`;
    }
  },
  {
    id: 'meta',
    label: 'Write the missing titles and meta descriptions',
    what: 'Claude writes an SEO title and meta description for every page that has none.',
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 12000,
    build: (_p, note) => {
      const todo = allPages()
        .filter(e => !(e.page.brief?.['SEO title'] || '').trim() || !(e.page.brief?.['Meta description'] || '').trim())
        .slice(0, 60);
      if (!todo.length) throw new Error('Every page already has a title and a meta description.');
      return `Write search result titles and meta descriptions for these pages of one website.\n\nClient: ${current().client.name}${current().client.niche ? ' (' + current().client.niche + ')' : ''}\n\nPages (id | page name | main keyword | intent):\n${todo.map(e => `${e.page.id} | ${nameOf(e.page)} | ${(e.page.brief?.['Primary keyword'] || '—').trim()} | ${(e.page.brief?.['Page intent'] || '—').trim()}`).join('\n')}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\nRules: title 30 to 60 characters, keyword near the start, no two titles alike. Description 120 to 160 characters, one clear benefit and a reason to click, no quotation marks. Do not invent prices, numbers or awards.\n\n${JSON_ONLY} Shape:\n{"type":"meta","rows":[{"id":"page id from the list","title":"","description":""}]}`;
    },
    apply: answer => {
      const data = parseJsonAnswer<{ rows?: { id?: string; title?: string; description?: string }[] }>(answer);
      const rows = (data.rows || []).filter(r => r?.id);
      if (!rows.length) throw new Error('No titles found in this answer.');
      let n = 0;
      destructive('Titles and descriptions from Claude applied', () => {
        for (const r of rows) {
          const e = findPage(String(r.id));
          if (!e) continue;
          const b = e.page.brief;
          if (r.title && !(b['SEO title'] || '').trim()) {
            b['SEO title'] = String(r.title).trim();
            n++;
          }
          if (r.description && !(b['Meta description'] || '').trim()) {
            b['Meta description'] = String(r.description).trim();
            n++;
          }
        }
      });
      return `${n} empty title and description field${n === 1 ? '' : 's'} filled.`;
    }
  },
  {
    id: 'fanout',
    label: 'List the questions AI search will ask',
    what: 'Claude lists the follow-up questions an AI assistant breaks this topic into, so the page can answer each one.',
    needsPage: true,
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 3000,
    build: (page, note) => {
      const e = need(page);
      return `When someone asks an AI assistant (ChatGPT, Gemini, Perplexity, Google AI Mode) about a topic, the assistant splits the request into several narrower searches and reads the pages that answer them. List those narrower searches for this page.\n\n${briefContext(e.page)}${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\nGive 10 to 15 prompts a real person would type into an AI assistant about this topic, from first question to ready-to-buy. Mix intents. Write them as full natural questions.\n\n${JSON_ONLY} Shape:\n{"type":"prompts","prompts":[{"prompt":"","intent":"Informational"}]}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const data = parseJsonAnswer<{ prompts?: ({ prompt?: string; intent?: string } | string)[] }>(answer);
      const rows = (data.prompts || []).map(r => (typeof r === 'string' ? { prompt: r, intent: '' } : r)).filter(r => r?.prompt);
      if (!rows.length) throw new Error('No prompts found in this answer.');
      let n = 0;
      destructive('AI prompts from Claude added', () => {
        const list: string[][] = e.page.plan.aiCoverage;
        const have = new Set(list.map(r => normalize(r[0])));
        for (const r of rows) {
          const p = String(r.prompt).trim();
          if (have.has(normalize(p))) continue;
          list.push([p, '', String(r.intent || ''), '', '', '']);
          have.add(normalize(p));
          n++;
        }
      });
      return `${n} prompt${n === 1 ? '' : 's'} added to this page's AI tracking list.`;
    }
  },
  {
    id: 'draft',
    label: 'Write the first draft of a page',
    what: 'Claude writes the article from the brief, outline, keywords and links already planned.',
    needsPage: true,
    answer: 'markdown',
    system: WRITER_SYSTEM,
    maxTokens: 16000,
    build: (page, note) => {
      const e = need(page);
      return `Write the full article for this page, following the planned structure. Start with the H1. Answer the search query in the first two sentences. Place each internal link where it reads naturally.${note ? '\n\nExtra direction from the editor: ' + note : ''}\n\n${briefContext(e.page)}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const text = answer.replace(/^```(?:markdown|md)?\s*/i, '').replace(/```\s*$/, '').trim();
      if (text.length < 200) throw new Error('This answer is too short to be a draft.');
      destructive('Draft from Claude placed in the editor', () => {
        e.page.brief['Content'] = text;
        if (['Idea', 'Researching', 'Brief ready'].includes(e.page.meta.status)) e.page.meta.status = 'Writing';
      });
      return 'Draft placed in the Write tab. The page status is now “Writing”.';
    }
  },
  {
    id: 'gapplan',
    label: 'Plan how to beat the competitor pages',
    what: 'Claude reads this page’s competitor gap (terms, sections, questions, titles) and writes a short plan to outrank the compared pages. The plan is kept on the Competitors tab.',
    needsPage: true,
    answer: 'markdown',
    system: STRATEGIST,
    maxTokens: 4000,
    build: (page, note) => {
      const e = need(page);
      const model = gapModel(e);
      return `Based on this competitor gap analysis for the keyword "${gapKeyword(e)}", write a prioritised action plan of at most 12 bullet points to improve our page so it can outrank the compared pages. Be specific: which sections to add, which terms and questions to cover, internal and outside links, the title and meta description, and trust signals (E-E-A-T). Plain Markdown.${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\n${gapReport(e.page, model, ownPageData(e.page))}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const text = answer.replace(/^```(?:markdown|md)?\s*/i, '').replace(/```\s*$/, '').trim();
      if (!text) throw new Error('This answer is empty.');
      destructive('Action plan from Claude saved', () => {
        (e.page.competitors ||= { keyword: '', items: [], serp: null }).plan = { text, at: today() };
      });
      return 'Action plan saved. It shows under “Overview and scores” on the Competitors tab.';
    }
  },
  {
    id: 'gapentities',
    label: 'Find the entities on the competitor pages',
    what: 'Claude reads the compared pages and lists the named things and key concepts they use for this topic, with how important each one is. They join the entity table on the Competitors tab.',
    needsPage: true,
    answer: 'json',
    system: STRATEGIST,
    maxTokens: 6000,
    build: (page, note) => {
      const e = need(page);
      const model = gapModel(e);
      const sample = model.items.map((x: any, i: number) => `### Competitor ${i + 1}: ${x.ex.title}\n${x.ex.text.slice(0, 6000)}`).join('\n\n');
      return `Extract the important named entities and key concepts these competitor pages use to cover the topic "${gapKeyword(e)}". Include people, organisations, products and brands, places, medical or technical concepts, procedures and important attributes. Give up to 60, most important first, each with a salience from 0 to 1 for how important it is to the topic.${note ? '\n\nExtra direction from the SEO: ' + note : ''}\n\n${JSON_ONLY} Shape:\n{"type":"entities","entities":[{"name":"bone graft","type":"Concept","salience":0.8}]}\n\n${sample}`;
    },
    apply: (answer, page) => {
      const e = need(page);
      const data = parseJsonAnswer<any>(answer);
      const rows = (Array.isArray(data) ? data : data?.entities || []).filter((x: any) => x?.name && String(x.name).trim());
      if (!rows.length) throw new Error('No entities found in this answer.');
      destructive('Entities from Claude added to the competitor analysis', () => {
        const C = (e.page.competitors ||= { keyword: '', items: [], serp: null });
        C.aiEntities = mergeAiEntities(
          C.aiEntities,
          rows.map((x: any) => ({ name: String(x.name).trim(), type: entityTypeOf(x.type), salience: Math.max(0, Math.min(1, Number(x.salience) || 0.3)), source: 'Claude' }))
        );
      });
      S.semMemo = null;
      return `${rows.length} entities from Claude added to the entity table on the Competitors tab.`;
    }
  }
];

// the competitor jobs need loaded competitor pages
function gapModel(e: PageEntry): any {
  const model = competitorModel(e.page);
  if (!model) throw new Error('This page has no competitor pages with content yet. Add them on its Competitors tab first.');
  return model;
}
const gapKeyword = (e: PageEntry) => (e.page.competitors?.keyword || e.page.brief?.['Primary keyword'] || nameOf(e.page)).trim();
// Claude's entity types, in the names the entity table uses
function entityTypeOf(t: unknown) {
  const s = String(t || '').toLowerCase();
  if (/person|people/.test(s)) return 'Person';
  if (/organi[sz]ation|company|brand/.test(s)) return /brand/.test(s) ? 'Product / brand' : 'Organization';
  if (/place|location|city|country/.test(s)) return 'Place';
  if (/product/.test(s)) return 'Product / brand';
  return 'Concept / thing';
}

export const jobById = (id: string) => JOBS.find(j => j.id === id)!;

/** Everything Claude needs to work on the project outside this app, as one Markdown file. */
export function contextPack() {
  const { client, project } = current();
  const out = [`# ${client.name}: ${project.name}`, '', 'Exported from SEO Planner on ' + today() + '.', '', '## Topical map', '', '```', projectContext(), '```', '', '## Pages', ''];
  for (const e of allPages()) {
    const b = e.page.brief || {};
    out.push(`### ${nameOf(e.page)}`, '', `- id: ${e.page.id}`, `- type: ${e.page.meta?.pageType || e.type}`, `- status: ${e.page.meta?.status || 'Idea'}`);
    for (const k of ['Primary keyword', 'Page intent', 'Audience', 'SEO title', 'Meta description', 'URL slug']) if ((b[k] || '').trim()) out.push(`- ${k}: ${b[k].trim()}`);
    const url = pageUrl(e.page);
    if (url) out.push(`- URL: ${url}`);
    const kws = filledRows(e.page, 'keywords').map((r: string[]) => r[0].trim());
    if (kws.length) out.push(`- keywords: ${kws.slice(0, 25).join(', ')}`);
    const links = filledRows(e.page, 'links').map((r: string[]) => `${r[1] || '(no anchor)'} → ${r[0]}`);
    if (links.length) out.push(`- internal links: ${links.join('; ')}`);
    const ents = (e.page.semantic?.entities || []).map((x: any) => x.name).filter(Boolean);
    if (ents.length) out.push(`- entities: ${ents.join(', ')}`);
    out.push('');
  }
  out.push(
    '## How to send work back',
    '',
    'Answer with one JSON object in one of these shapes and it can be pasted into SEO Planner (Claude desk → Paste an answer):',
    '',
    '```json',
    '{"type":"topics","add":[{"cluster":"","topic":"","keyword":"","intent":""}]}',
    '{"type":"meta","rows":[{"id":"page id","title":"","description":""}]}',
    '```'
  );
  return out.join('\n');
}
