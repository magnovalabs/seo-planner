import { S } from './state.js';
import { BRIEF_LABELS, KEYWORD_TYPES, STATUSES } from './constants.js';
import { looksDelimited, looksJson, parseDelimited, pick, rowsToObjects } from './files.js';
import { destructive, save } from './host.js';
import { newCluster, newPillar, newTopic, pillarsOf } from './model.js';
import { makeNode } from './outline.js';
import { matchIntent, parseVolume } from './seo.js';
import { normalize, rawName, setName } from './utils.js';

export function stripMarkup(t) {
  return t
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*["“]|["”]\s*$/g, '')
    .trim();
}

export function parseClusters(text, name = '') {
  const out = { pillar: '', clusters: [] };
  const clusterNamed = n => {
    let c = out.clusters.find(x => normalize(x.name) === normalize(n));
    if (!c) {
      c = { name: n, keyword: '', topics: [] };
      out.clusters.push(c);
    }
    return c;
  };
  if (looksJson(text, name)) {
    let data = JSON.parse(text);
    const topicOf = t =>
      typeof t === 'string'
        ? { name: t }
        : {
            name:
              pick(t, ['name', 'title', 'topic', 'article', 'heading']) ||
              pick(lowerKeys(t), ['name', 'title', 'topic']),
            keyword: pick(lowerKeys(t), [
              'keyword',
              'primary_keyword',
              'primarykeyword',
              'primary keyword',
              'focus_keyword',
              'target_keyword'
            ]),
            volume: pick(lowerKeys(t), ['volume', 'search_volume', 'searchvolume']),
            intent: pick(lowerKeys(t), ['intent', 'search_intent'])
          };
    if (!Array.isArray(data)) {
      const d = lowerKeys(data);
      out.pillar = pick(d, ['pillar', 'pillar_page', 'title', 'topic', 'name']);
      data = d.clusters || d.topic_clusters || d.hubs || d.topics || [];
    }
    for (const c of data) {
      if (typeof c === 'string') {
        clusterNamed(c);
        continue;
      }
      const lc = lowerKeys(c);
      const flatTopic = pick(lc, ['topic', 'supporting_topic', 'subtopic', 'article']);
      const cl = clusterNamed(pick(lc, ['cluster', 'name', 'title', 'cluster_name', 'hub']) || 'Imported cluster');
      if (!cl.keyword) cl.keyword = flatTopic ? '' : pick(lc, ['keyword', 'primary_keyword', 'primary keyword']);
      const kids =
        lc.topics ||
        lc.subtopics ||
        lc.supporting ||
        lc.supporting_topics ||
        lc.articles ||
        lc.children ||
        lc.pages ||
        [];
      for (const t of kids) cl.topics.push(topicOf(t));
      if (flatTopic) cl.topics.push(topicOf(c.topic ? { ...c, name: flatTopic } : { name: flatTopic, ...c }));
    }
    return out;
  }
  if (looksDelimited(text, name)) {
    const rows = parseDelimited(text);
    const objs = rowsToObjects(rows);
    if (objs.length && 'page type' in objs[0] && 'title' in objs[0] && 'parent page' in objs[0])
      return parsePlannerCsv(objs, out, clusterNamed);
    for (const o of objs) {
      const cn = pick(o, ['cluster', 'cluster name', 'topic cluster', 'category', 'hub', 'pillar cluster']);
      const tn = pick(o, [
        'topic',
        'supporting topic',
        'sub topic',
        'subtopic',
        'sub-topic',
        'article',
        'title',
        'blog title',
        'page',
        'supporting article'
      ]);
      const kw = pick(o, ['keyword', 'primary keyword', 'focus keyword', 'target keyword', 'main keyword']);
      if (!out.pillar) out.pillar = pick(o, ['pillar', 'pillar page', 'pillar topic']);
      if (!cn && !tn) continue;
      const cl = clusterNamed(cn || 'Imported topics');
      if (tn)
        cl.topics.push({
          name: tn,
          keyword: kw,
          volume: pick(o, ['volume', 'search volume', 'monthly volume', 'avg. monthly searches']),
          intent: pick(o, ['intent', 'search intent'])
        });
      else if (kw && !cl.keyword) cl.keyword = kw;
    }
    return out;
  }
  // Free text: Markdown headings, indented or bulleted lists, "Pillar: / Cluster: / Supporting:" labels.
  const items = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const md = raw.match(/^\s*(#{1,6})\s+(.*)$/);
    const indent = (raw.match(/^[ \t]*/)[0] || '').replace(/\t/g, '    ').length;
    const bullet = /^\s*(?:[-*•+]|\d+[.)])\s+/.test(raw);
    let t = stripMarkup((md ? md[2] : raw).trim().replace(/^(?:[-*•+]|\d+[.)])\s+/, ''));
    const attr = t.match(
      /^(primary |focus |target |main )?(keyword|kw|intent|search intent|volume|search volume)\s*[:=]\s*(.+)$/i
    );
    if (attr && items.length) {
      const k = attr[2].toLowerCase();
      items[items.length - 1][/intent/.test(k) ? 'intent' : /volume/.test(k) ? 'volume' : 'keyword'] = attr[3].trim();
      continue;
    }
    let role = '';
    const rm = t.match(
      /^(pillar(?:\s+page)?|cluster(?:\s+page)?|hub|supporting(?:\s+(?:article|topic|page|post|content))?|sub-?topics?|spoke|topic|article|blog(?:\s+post)?)\s*#?\d*\s*[:\-–—]\s*(.+)$/i
    );
    if (rm) {
      const r = rm[1].toLowerCase();
      role = /pillar/.test(r) ? 'pillar' : /cluster|hub/.test(r) ? 'cluster' : 'topic';
      t = rm[2].trim();
    }
    let keyword = '';
    const km =
      t.match(
        /\s*[\(\[]\s*(?:primary\s+|focus\s+|target\s+|main\s+)?(?:keyword|kw)s?\s*[:=–-]\s*([^\)\]]+)[\)\]]\s*$/i
      ) || t.match(/\s+[|–—-]\s+(?:primary\s+|focus\s+|target\s+|main\s+)?(?:keyword|kw)\s*[:=]\s*(.+)$/i);
    if (km) {
      keyword = km[1].trim();
      t = t.slice(0, km.index).trim();
    }
    if (!md && !bullet && !role && /:\s*$/.test(t) && t.split(/\s+/).length > 3) continue; // intro sentence like "Here is your topic cluster:"
    t = t.replace(/:\s*$/, '').trim();
    if (!t) continue;
    items.push({ rank: md ? md[1].length : 10 + indent + (bullet ? 0.5 : 0), role, name: t, keyword });
  }
  // A single, unlabeled top-level item above at least two other levels is the pillar.
  const ranks = [...new Set(items.map(i => i.rank))].sort((a, b) => a - b);
  const hasPillarRole = items.some(i => i.role === 'pillar');
  const top = items.filter(i => i.rank === ranks[0]);
  const pillarRank = !hasPillarRole && ranks.length >= 3 && top.length === 1 && !top[0].role ? ranks[0] : null;
  const clusterRank = ranks.filter(r => r !== pillarRank)[0];
  let current = null;
  for (const it of items) {
    const role = it.role || (it.rank === pillarRank ? 'pillar' : it.rank === clusterRank ? 'cluster' : 'topic');
    if (role === 'pillar') {
      out.pillar = it.name;
      if (it.keyword) out.pillarKeyword = it.keyword;
    } else if (role === 'cluster') {
      current = clusterNamed(it.name);
      if (it.keyword) current.keyword = it.keyword;
    } else {
      if (!current) current = clusterNamed('Imported topics');
      current.topics.push({ name: it.name, keyword: it.keyword, volume: it.volume, intent: it.intent });
    }
  }
  return out;
}

export function parsePlannerCsv(objs, out, clusterNamed) {
  const pagesBy = new Map(),
    key = (type, title, parent) => type + '|' + normalize(title) + '|' + normalize(parent);
  const kind = t =>
    /pillar/i.test(t)
      ? 'pillar'
      : /cluster/i.test(t)
        ? 'cluster'
        : /blog|supporting|topic|post|sub-?page/i.test(t)
          ? 'topic'
          : '';
  let pillarRec = null;
  // a plan with several pillars: the first is the map's own, the others keep their clusters apart
  out.extraPillars = [];
  const extraNamed = n => out.extraPillars.find(P => normalize(P.name) === normalize(n));
  const clusterFor = (title, parent) => {
    const P = parent && extraNamed(parent);
    if (!P) return clusterNamed(title);
    let c = P.clusters.find(x => normalize(x.name) === normalize(title));
    if (!c) P.clusters.push((c = { name: title, keyword: '', topics: [] }));
    return c;
  };
  const allClusters = () => [...out.clusters, ...out.extraPillars.flatMap(P => P.clusters)];
  const topicHome = new Map(); // a topic's title → the cluster it went into, for sub-pages under it
  for (const o of objs) {
    const k = 'map level' in o ? (/^site/i.test(o['map level']) ? '' : kind(o['map level'])) : kind(o['page type']),
      title = String(o['title'] || '').trim();
    if (!k || (!title && k !== 'pillar')) continue;
    const id = key(k, title, o['parent page']);
    let rec = pagesBy.get(id);
    if (!rec) {
      rec = {
        name: title,
        brief: {},
        meta: {},
        keywords: [],
        questions: [],
        suggestions: [],
        links: [],
        externalLinks: [],
        aiCoverage: [],
        customColumns: []
      };
      pagesBy.set(id, rec);
      const parent = String(o['parent page'] || '').trim();
      if (k === 'pillar') {
        if (!pillarRec) {
          out.pillar = title;
          pillarRec = rec;
        } else if (!extraNamed(title)) out.extraPillars.push({ name: title, rec, clusters: [] });
      } else if (k === 'cluster') {
        const c = clusterFor(title, parent);
        Object.assign(c, rec, { name: c.name, topics: c.topics });
        pagesBy.set(id, c);
        rec = c;
      } else {
        // the Pillar column (newer exports) keeps clusters of the same name apart
        const pil = String(o['pillar'] || '').trim(),
          XP = pil ? extraNamed(pil) : null,
          pool = XP ? XP.clusters : pil ? out.clusters : allClusters(),
          homeKey = n => normalize(pil) + '|' + normalize(n);
        // a sub-page names its parent topic; it goes into that topic's cluster
        const home = topicHome.get(homeKey(parent));
        const named = pool.find(c => normalize(c.name) === normalize(parent));
        if (home && !named) {
          rec.parentName = parent;
          home.topics.push(rec);
          topicHome.set(homeKey(title), home);
        } else {
          const c =
            named || (XP ? clusterFor(parent || 'Imported topics', XP.name) : clusterNamed(parent || 'Imported topics'));
          c.topics.push(rec);
          topicHome.set(homeKey(title), c);
        }
      }
    }
    if (o['status']) {
      for (const l of BRIEF_LABELS) {
        const v = o[normalize(l)];
        if (v != null && String(v).trim()) rec.brief[l] = String(v);
      }
      for (const [f, c] of [
        ['status', 'status'],
        ['priority', 'priority'],
        ['wordTarget', 'target word count'],
        ['owner', 'owner'],
        ['due', 'due date']
      ])
        if (String(o[c] ?? '').trim()) rec.meta[f] = String(o[c]).trim();
      if (STATUSES.indexOf(rec.meta.status) < 0) delete rec.meta.status;
      rec.keyword = rec.brief['Primary keyword'] || rec.keyword || '';
      continue;
    }
    if (o['keyword'])
      rec.keywords.push([
        o['keyword'],
        parseVolume(o['monthly volume'] || ''),
        matchIntent(o['intent'] || ''),
        o['data source'] || ''
      ]);
    if (o['question']) rec.questions.push([o['question'], o['answer'] || '', o['data source'] || '']);
    if (o['google suggestion']) rec.suggestions.push([o['google suggestion'], o['data source'] || '']);
    if (o['internal link target']) rec.links.push([o['internal link target'], o['anchor text'] || '']);
    if (o['external link url']) rec.externalLinks.push([o['external link url'], o['external anchor text'] || '']);
    if (o['ai query'])
      rec.aiCoverage.push([o['ai query'], o['ai model'] || '', o['ai intent'] || '', o['cited in ai answer'] || '']);
    if (o['custom column name'] || o['custom column value'])
      rec.customColumns.push([o['custom column name'] || '', o['custom column value'] || '']);
  }
  if (pillarRec) {
    out.pillarKeyword = pillarRec.brief['Primary keyword'] || '';
    out.pillarRec = pillarRec;
  }
  out.fromPlanner = true;
  return out;
}

export function fillFromRecord(p, rec, tag) {
  if (!rec) return;
  for (const [k, v] of Object.entries(rec.brief || {})) if (!String(p.brief[k] ?? '').trim()) p.brief[k] = v;
  for (const [k, v] of Object.entries(rec.meta || {}))
    if (k === 'status' ? p.meta.status === 'Idea' : !String(p.meta[k] ?? '').trim()) p.meta[k] = v;
  for (const f of ['keywords', 'questions', 'suggestions', 'links', 'externalLinks', 'aiCoverage', 'customColumns']) {
    const have = new Set(p.plan[f].map(r => normalize(r[0] + '|' + (f === 'customColumns' ? r[1] : ''))));
    for (const r of rec[f] || []) {
      const id = normalize(r[0] + '|' + (f === 'customColumns' ? r[1] : ''));
      if (have.has(id)) continue;
      have.add(id);
      const row = r.map(x => String(x ?? ''));
      if (f === 'keywords' && !row[3]) row[3] = tag;
      p.plan[f].push(row);
    }
  }
}

export function lowerKeys(o) {
  return o && typeof o === 'object' && !Array.isArray(o)
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase().trim(), v]))
    : {};
}

/**
 * Puts parsed clusters and topics into the map. `pillarId` picks the pillar they go under (the first one by
 * default); `asNewPillar` makes a new pillar from the imported pillar name instead.
 */
export function applyClusterImport(parsed, { mode, source, usePillar, pillarId = '', asNewPillar = false }) {
  const tag = source + ' · ' + new Date().toISOString().slice(0, 10);
  const seed = (p, kw, vol, intent) => {
    p.meta.source = source;
    if (kw) {
      p.brief['Primary keyword'] ||= kw;
      if (!p.plan.keywords.some(r => normalize(r[0]) === normalize(kw)))
        p.plan.keywords.push([kw, parseVolume(vol || ''), matchIntent(intent || ''), tag]);
    }
  };
  let clusters = 0,
    topics = 0,
    pillars = 0;
  const fill = (P, list) => {
    for (const c of list) {
      if (!c.name.trim()) continue;
      let cl = P.clusters.find(x => normalize(x.name) === normalize(c.name));
      if (!cl) {
        cl = newCluster(c.name.trim());
        P.clusters.push(cl);
        clusters++;
        seed(cl, c.keyword);
      }
      if (parsed.fromPlanner) fillFromRecord(cl, c, tag);
      for (const t of c.topics) {
        if (!t.name?.trim()) continue;
        const old = cl.topics.find(x => normalize(x.name) === normalize(t.name));
        if (old) {
          if (parsed.fromPlanner) fillFromRecord(old, t, tag);
          continue;
        }
        const parent = t.parentName ? cl.topics.find(x => normalize(x.name) === normalize(t.parentName)) : null;
        const tp = newTopic(t.name.trim(), parent?.id || '');
        seed(tp, t.keyword, t.volume, t.intent);
        if (parsed.fromPlanner) fillFromRecord(tp, t, tag);
        cl.topics.push(tp);
        topics++;
      }
    }
  };
  const run = () => {
    S.map.pillars ||= [];
    let P = pillarsOf(S.map).find(x => x.id === pillarId) || S.map;
    if (asNewPillar) {
      P = newPillar(String(parsed.pillar || source || 'New pillar').trim());
      S.map.pillars.push(P);
      pillars++;
      if (parsed.pillarKeyword) seed(P, parsed.pillarKeyword);
      fillFromRecord(P, parsed.pillarRec, tag);
    } else {
      if (mode === 'replace') P.clusters = [];
      if (usePillar && parsed.pillar) {
        setName(P, parsed.pillar);
        if (parsed.pillarKeyword) seed(P, parsed.pillarKeyword);
        fillFromRecord(P, parsed.pillarRec, tag);
      }
    }
    fill(P, parsed.clusters);
    // a planner export with more pillars brings them back as pillars of their own
    for (const X of parsed.extraPillars || []) {
      let Q = pillarsOf(S.map).find(x => normalize(rawName(x)) === normalize(X.name));
      if (!Q) {
        Q = newPillar(X.name);
        S.map.pillars.push(Q);
        pillars++;
      }
      fillFromRecord(Q, X.rec, tag);
      fill(Q, X.clusters);
    }
  };
  if (mode === 'replace' && !asNewPillar) destructive('Clusters replaced', run);
  else {
    run();
    save();
  }
  return { clusters, topics, pillars };
}

export function parseStructure(text, name = '') {
  const items = [];
  const add = (level, heading) => {
    const it = { level, heading: stripMarkup(heading), notes: [], keywords: [], entities: [], questions: [] };
    items.push(it);
    return it;
  };
  const list = v =>
    String(v ?? '')
      .split(/\s*[,;|]\s*/)
      .map(x => x.trim())
      .filter(Boolean);
  const attach = (it, key, val) => {
    if (!it) return false;
    const k = key.toLowerCase();
    if (/entit/.test(k)) it.entities.push(...list(val));
    else if (/question|faq/.test(k))
      it.questions.push(
        ...String(val)
          .split(/\s*(?:\?\s*|[;|])\s*/)
          .map(x => x.trim())
          .filter(Boolean)
          .map(x => (/\?$/.test(x) ? x : x + '?'))
      );
    else if (/keyword|lsi|long|related|term/.test(k)) {
      const type = /long/.test(k) ? KEYWORD_TYPES[1] : /lsi|related|term/.test(k) ? KEYWORD_TYPES[2] : KEYWORD_TYPES[0];
      it.keywords.push(...list(val).map(x => [x, type]));
    } else it.notes.push((key ? key + ': ' : '') + val);
    return true;
  };
  if (looksJson(text, name)) {
    let data = JSON.parse(text);
    const walk = (arr, lvl) => {
      for (const n of arr || []) {
        if (typeof n === 'string') {
          add(lvl, n);
          continue;
        }
        const o = lowerKeys(n);
        const lv = Number(String(o.level ?? o.tag ?? '').replace(/\D/g, '')) || lvl;
        const it = add(lv, pick(o, ['heading', 'title', 'text', 'name', 'h']));
        for (const k of ['keywords', 'secondary_keywords', 'lsi', 'entities', 'questions', 'notes', 'note'])
          if (o[k]) attach(it, k, Array.isArray(o[k]) ? o[k].join(', ') : o[k]);
        walk(o.children || o.subheadings || o.sections, lv + 1);
      }
    };
    if (!Array.isArray(data)) {
      const d = lowerKeys(data);
      const h1 = pick(d, ['h1', 'title', 'heading']);
      if (h1) add(1, h1);
      data = d.outline || d.headings || d.sections || d.structure || [];
    }
    walk(data, 2);
  } else if (looksDelimited(text, name) && /level|heading/i.test(text.split(/\r?\n/)[0])) {
    for (const o of rowsToObjects(parseDelimited(text))) {
      const lv = Number(pick(o, ['level', 'tag', 'heading level']).replace(/\D/g, '')) || 2;
      const it = add(lv, pick(o, ['heading', 'title', 'text', 'h']));
      for (const k of ['keywords', 'secondary keywords', 'lsi', 'entities', 'questions', 'notes'])
        if (o[k]) attach(it, k, o[k]);
    }
  } else if (/<h[1-6][\s>]/i.test(text)) {
    for (const m of text.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi))
      add(
        Number(m[1]),
        m[2]
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      );
  } else {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    const explicit = lines.some(l => /^\s*#{1,6}\s+\S/.test(l) || /^\s*(?:[-*•]\s*)?H[1-6]\s*[:.)\-–—]\s*\S/i.test(l));
    let last = null;
    for (const raw of lines) {
      const md = raw.match(/^\s*(#{1,6})\s+(.*)$/),
        hx = raw.match(/^\s*(?:[-*•]\s*)?\**H([1-6])\**\s*[:.)\-–—]\s*(.*)$/i);
      const t = stripMarkup(raw.trim().replace(/^(?:[-*•+]|\d+[.)])\s+/, ''));
      const am = t.match(
        /^(primary keyword|secondary keywords?|keywords?|lsi(?: keywords)?|long-?tail(?: keywords)?|related (?:terms|keywords)|nlp terms|entities|questions?|faqs?|notes?|word count|intent|search intent)\s*[:=–-]\s*(.*)$/i
      );
      if (md) last = add(md[1].length, md[2]);
      else if (hx) last = add(Number(hx[1]), hx[2]);
      else if (am && last) attach(last, am[1], am[2]);
      else if ((!explicit && /^\s*(?:[-*•+]|\d+[.)])\s+/.test(raw)) || (!explicit && /^\s+/.test(raw))) {
        const depth = Math.floor(raw.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length / 2);
        last = add(Math.min(6, 2 + depth), t);
      } else if (!explicit && !last) last = add(1, t);
      else if (last) last.notes.push(t);
    }
  }
  return items.filter(i => i.heading);
}

export function applyStructure(root, items, { mode, source }) {
  const tag = source + ' · ' + new Date().toISOString().slice(0, 10);
  const fill = (node, it) => {
    for (const [kw, type] of it.keywords)
      if (!node.plan.keywords.some(r => normalize(r[0]) === normalize(kw)))
        node.plan.keywords.push([kw, '', '', type, tag]);
    node.entities.push(...it.entities.filter(x => !node.entities.includes(x)));
    for (const q of it.questions) node.plan.questions.push([q, '', tag]);
    if (it.notes.length) node.suggestions = [node.suggestions, ...it.notes].filter(Boolean).join('\n');
  };
  if (mode === 'replace') {
    root.children = [];
  }
  const stack = [{ node: root, level: 1 }];
  let headings = 0;
  for (const it of items) {
    if (it.level === 1) {
      if (mode === 'replace' || !root.heading.trim()) root.heading = it.heading;
      fill(root, it);
      stack.length = 1;
      continue;
    }
    while (stack.length > 1 && stack[stack.length - 1].level >= it.level) stack.pop();
    const parent = stack[stack.length - 1];
    const node = makeNode(it.heading);
    if (it.level !== parent.level + 1) node.level = it.level;
    fill(node, it);
    parent.node.children.push(node);
    stack.push({ node, level: it.level });
    headings++;
  }
  return headings;
}
