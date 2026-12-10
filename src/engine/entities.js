import { S } from './state.js';
import { termCounts } from './competitor.js';
import { kwRegex } from './content.js';
import { changed, toast } from './host.js';
import { askClaude, wikidataLookup } from './integrations.js';
import { walkOutline } from './outline.js';
import { tokensOf } from './site.js';
import { rawName, titleCase } from './utils.js';

export async function linkEntities(p, after) {
  const names = [p.brief['Primary keyword'] || rawName(p)];
  walkOutline(p.brief.outline, n => n.entities.filter(x => x.trim()).forEach(x => names.push(x.trim())));
  const uniq = [...new Set(names.map(x => x.trim()).filter(Boolean))].slice(0, 25);
  p.brief.entityLinks ??= {};
  let found = 0;
  try {
    for (const nm of uniq) {
      if (p.brief.entityLinks[nm]) continue;
      const e = await wikidataLookup(nm);
      if (e) {
        p.brief.entityLinks[nm] = e;
        found++;
      } else p.brief.entityLinks[nm] = null;
    }
  } catch {
    return toast('Wikidata could not be reached. Check your internet connection.');
  }
  changed();
  toast(`Linked ${found} entit${found === 1 ? 'y' : 'ies'} to Wikidata. Check them below; remove wrong matches.`);
  after?.();
}

export function schemaEntities(p) {
  const links = p.brief.entityLinks || {},
    prim = (p.brief['Primary keyword'] || '').trim();
  // the page's entity map (Entities tab) carries its own reference links
  const mapped = new Map((p.semantic?.entities || []).filter(x => x?.name?.trim()).map(x => [x.name.trim(), x]));
  const thing = nm => {
    const e = links[nm],
      m = mapped.get(nm);
    if (m?.sameAs) return { '@type': 'Thing', name: nm, sameAs: m.sameAs };
    return e ? { '@type': 'Thing', name: e.label || nm, sameAs: e.url } : { '@type': 'Thing', name: nm };
  };
  const ents = [...mapped.values()]
    .filter(x => !x.skip)
    .sort((a, b) => (b.salience || 0) - (a.salience || 0))
    .map(x => x.name.trim());
  walkOutline(p.brief.outline, n =>
    n.entities
      .filter(x => x.trim())
      .forEach(x => {
        if (!ents.includes(x.trim())) ents.push(x.trim());
      })
  );
  return { about: prim ? thing(prim) : undefined, mentions: ents.length ? ents.slice(0, 20).map(thing) : undefined };
}

export const CAP_STOP = new Set(
  'The This That These Those A An And Or But If In On At For To Of By With From As Is Are Was Were Be It Its Our Your You We They He She His Her Their There Here When Where Why How What Which Who Whom Whose Do Does Did Can Could Should Would Will May Might Must Not No Yes All Any Each Every Some Most Many More Less Other Another Such First Second Third Next Last Step Steps Also However Therefore So Then Because While Although Before After During Read Learn Click See Find Get Make Take Use Ask Call Book Contact Home Menu Search Share Image Photo Source Sources Table Note Tip Tips FAQ FAQs Q A Yes Overview Summary Conclusion Introduction Updated Published January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(
    ' '
  )
);

export const PLACE_WORDS = new Set(
  'USA United States America Canada Mexico Brazil UK England London Scotland Ireland Europe Germany France Spain Italy Turkey Hungary Poland India Pakistan Bangladesh Dubai UAE China Japan Korea Thailand Vietnam Australia Sydney Melbourne Singapore Malaysia Indonesia Philippines Africa Nigeria Kenya Egypt California Texas Florida New York Chicago Toronto Mumbai Delhi Pune Bangalore Hyderabad Chennai Kolkata'.split(
    ' '
  )
);

export const ORG_RE =
  /\b(Inc|LLC|Ltd|Limited|Corp|Corporation|Company|Co|Association|Institute|University|College|Clinic|Hospital|Academy|Foundation|Society|Council|Agency|Administration|Organization|Organisation|Group|Bank|Insurance|Board|Department|Center|Centre|Journal|Google|Microsoft|Amazon|Apple|Meta|Facebook)\b/;

export function guessEntityType(name, ctx) {
  if (/^\$|\d/.test(name) && /(%|\$|percent|years?|months?|days?|weeks?|hours?|mg|ml|kg|mm|cm)/i.test(name))
    return 'Number / price';
  if (/^(Dr|Mr|Mrs|Ms|Prof)\.?\s/.test(name) || /\b(DDS|DMD|MD|PhD|RN)\b/.test(name)) return 'Person';
  if (name.split(/\s+/).some(w => PLACE_WORDS.has(w)) || /\b(in|near|from)\s$/i.test(ctx || '')) return 'Place';
  if (ORG_RE.test(name) || /^[A-Z]{2,6}s?$/.test(name)) return 'Organization';
  if (/[™®]|\d/.test(name) || /^[A-Z][a-z]+[A-Z]/.test(name)) return 'Product / brand';
  return 'Concept / thing';
}

export function extractEntities(text) {
  const ents = new Map(),
    add = (name, type) => {
      const k = name.toLowerCase();
      const e = ents.get(k) || { name, type, count: 0 };
      e.count++;
      ents.set(k, e);
    };
  const sentences = String(text).split(/(?<=[.!?])\s+|\n+/);
  for (const s of sentences) {
    const re =
      /(?:^|[^\p{L}])((?:(?:Dr|Mr|Mrs|Ms|Prof)\.\s)?[A-Z][\p{L}0-9'’&-]*(?:\s+(?:of|and|&|de|du|la|for|the|on)\s+[A-Z][\p{L}0-9'’&-]*|\s+[A-Z][\p{L}0-9'’&-]*)*)/gu;
    let m;
    while ((m = re.exec(s))) {
      let name = m[1].trim().replace(/['’]s$/, '');
      const words = name.split(/\s+/);
      while (words.length && CAP_STOP.has(words[0])) words.shift();
      while (words.length && /^(of|and|&|de|for|the|on)$/i.test(words[words.length - 1])) words.pop();
      name = words.join(' ');
      if (!name || name.length < 2) continue;
      const atStart = s.trim().indexOf(m[1].trim()) === 0;
      if (words.length === 1 && (CAP_STOP.has(name) || (atStart && !/^[A-Z]{2,}/.test(name) && !PLACE_WORDS.has(name))))
        continue;
      add(name, guessEntityType(name, s.slice(Math.max(0, m.index - 6), m.index + 1)));
    }
    for (const n of s.match(
      /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:–|-|to)\s?\$?\d[\d,]*)?|\b\d+(?:\.\d+)?\s?(?:%|percent|years?|months?|weeks?|days?|hours?|mg|ml|kg|mm|cm)\b/gi
    ) || [])
      add(n.replace(/\s+/g, ' '), 'Number / price');
  }
  return ents;
}

export function contextTerms(texts, entity, terms) {
  const counts = new Map(),
    re = kwRegex(entity);
  for (const t of texts)
    for (const s of t.split(/(?<=[.!?])\s+|\n+/)) {
      if (!re.test(s)) continue;
      const low = s.toLowerCase();
      for (const term of terms)
        if (term !== entity.toLowerCase() && low.includes(term)) counts.set(term, (counts.get(term) || 0) + 1);
    }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(x => x[0]);
}

export function semanticModel(p, model, own) {
  const sig = (S.compMemo?.sig || '') + own.text.length + JSON.stringify(p.competitors?.aiEntities || []).length;
  if (S.semMemo?.sig === sig) return S.semMemo.data;
  const docs = model.items.map(x => x.ex),
    n = docs.length;
  const per = docs.map(ex => extractEntities(ex.text + '\n' + ex.headings.map(hd => hd.text).join('\n')));
  const agg = new Map();
  per.forEach((m, i) =>
    m.forEach((e, k) => {
      const a = agg.get(k) || { name: e.name, type: e.type, df: 0, total: 0, counts: [], inHead: 0, source: 'Text' };
      a.df++;
      a.total += e.count;
      a.counts.push(e.count);
      if (docs[i].headings.some(hd => kwRegex(e.name).test(hd.text))) a.inHead++;
      agg.set(k, a);
    })
  );
  for (const ae of p.competitors?.aiEntities || []) {
    const k = ae.name.toLowerCase();
    const a = agg.get(k);
    if (a) {
      a.type = ae.type || a.type;
      a.salience = ae.salience;
      a.source = ae.source;
    } else {
      const counts = docs.map(ex => (ex.text.match(kwRegex(ae.name)) || []).length);
      const df = counts.filter(Boolean).length;
      agg.set(k, {
        name: ae.name,
        type: ae.type || 'Concept / thing',
        df,
        total: counts.reduce((x, y) => x + y, 0),
        counts: counts.filter(Boolean),
        inHead: docs.filter(ex => ex.headings.some(hd => kwRegex(ae.name).test(hd.text))).length,
        salience: ae.salience,
        source: ae.source
      });
    }
  }
  // semantic concept terms (multi-word terms most competitors use) count as concept entities too
  for (const t of model.terms.filter(t => t.term.includes(' ')).slice(0, 25))
    if (!agg.has(t.term))
      agg.set(t.term, {
        name: t.term,
        type: 'Topic term',
        df: t.df,
        total: Math.round(t.med * t.df),
        counts: [t.min, t.max],
        inHead: docs.filter(ex => ex.headings.some(hd => hd.text.toLowerCase().includes(t.term))).length,
        source: 'Term model'
      });
  const minDf = n === 1 ? 1 : Math.max(2, Math.ceil(n * 0.4));
  const ownLow = own.text.toLowerCase(),
    ownHeads = own.headings.map(hd => hd.text).join('\n');
  const termList = model.terms.map(t => t.term);
  const ents = [...agg.values()]
    .filter(a => a.df >= minDf || a.salience >= 0.05 || (a.source !== 'Text' && a.source !== 'Term model'))
    .map(a => {
      const you = (own.text.match(kwRegex(a.name)) || []).length;
      const base =
        (a.salience ? a.salience * 4 : 0) +
        (a.df / n) * 2 +
        a.inHead / n +
        Math.log2(1 + a.total / Math.max(1, a.df)) * 0.3;
      const imp = a.type === 'Topic term' ? base * 0.55 : a.type === 'Number / price' ? base * 0.7 : base + 0.6; // real named entities first, then concept terms
      return { ...a, you, inYourHeads: kwRegex(a.name).test(ownHeads), imp, status: you ? 'covered' : 'missing' };
    })
    .sort((a, b) => b.imp - a.imp)
    .slice(0, 80);
  for (const e of ents.slice(0, 25)) {
    e.context = contextTerms(
      docs.map(d => d.text),
      e.name,
      termList
    );
    e.yourContext = e.context.filter(t => {
      const ownCtx = contextTerms([own.text], e.name, [t]);
      return ownCtx.length > 0;
    });
  }
  const numbers = ents.filter(e => e.type === 'Number / price');
  const named = ents.filter(e => e.type !== 'Number / price');
  const covW = named.reduce((s, e) => s + e.imp, 0) || 1,
    gotW = named.filter(e => e.you).reduce((s, e) => s + e.imp, 0);
  const data = {
    ents,
    named,
    numbers,
    coverage: Math.round((gotW / covW) * 100),
    ownNumbers: (own.text.match(/\$\s?\d|\b\d+(?:\.\d+)?\s?(?:%|percent|years?|months?)/gi) || []).length,
    byType: named.reduce((m, e) => ((m[e.type] = (m[e.type] || 0) + 1), m), {}),
    perDoc: per.map(m => m.size)
  };
  S.semMemo = { sig, data };
  return data;
}

export async function aiExtractEntities(p, model) {
  const sample = model.items
    .map((x, i) => `### Competitor ${i + 1}: ${x.ex.title}\n${x.ex.text.slice(0, 6000)}`)
    .join('\n\n');
  const out = await askClaude(
    `Extract the important named entities and key concepts that these competitor pages use to cover the topic "${p.competitors.keyword || p.brief['Primary keyword']}". Include people, organizations, products/brands, places, medical/technical concepts, procedures and important attributes. Return ONLY a JSON array like [{"name":"bone graft","type":"Concept","salience":0.8}] with up to 60 items, salience 0–1 = importance for the topic.\n\n${sample}`,
    { maxTokens: 6000 }
  );
  const m = out.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('Claude did not return a JSON list.');
  const arr = JSON.parse(m[0])
    .filter(x => x && x.name)
    .map(x => ({
      name: String(x.name).trim(),
      type: String(x.type || 'Concept'),
      salience: Number(x.salience) || 0.3,
      source: 'Claude'
    }));
  p.competitors.aiEntities = mergeAiEntities(p.competitors.aiEntities, arr);
  changed();
  return arr.length;
}

export async function googleNlpEntities(p, model) {
  const key = (S.ws.settings.googleApiKey || '').trim();
  if (!key)
    throw new Error('Add a Google API key with the Cloud Natural Language API enabled (Settings, Google).');
  const found = [];
  for (const x of model.items) {
    let r;
    try {
      r = await fetch('https://language.googleapis.com/v1/documents:analyzeEntities?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: { type: 'PLAIN_TEXT', content: x.ex.text.slice(0, 20000) },
          encodingType: 'UTF8'
        })
      });
    } catch {
      throw new Error('Could not reach the Google Natural Language API.');
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || 'Google NLP error ' + r.status);
    for (const e of j.entities || [])
      if (e.salience >= 0.004 && e.name.length > 2)
        found.push({
          name: e.name,
          type:
            {
              PERSON: 'Person',
              LOCATION: 'Place',
              ORGANIZATION: 'Organization',
              CONSUMER_GOOD: 'Product / brand',
              WORK_OF_ART: 'Concept / thing',
              EVENT: 'Concept / thing',
              NUMBER: 'Number / price',
              PRICE: 'Number / price'
            }[e.type] || 'Concept / thing',
          salience: e.salience,
          source: 'Google NLP',
          wiki: e.metadata?.wikipedia_url || ''
        });
  }
  p.competitors.aiEntities = mergeAiEntities(p.competitors.aiEntities, found);
  changed();
  return found.length;
}

export function mergeAiEntities(old = [], add = []) {
  const m = new Map(old.map(e => [e.name.toLowerCase(), e]));
  for (const e of add) {
    const k = e.name.toLowerCase(),
      x = m.get(k);
    m.set(
      k,
      x
        ? {
            ...x,
            salience: Math.max(x.salience || 0, e.salience || 0),
            source: x.source === e.source ? x.source : x.source + ' + ' + e.source,
            wiki: x.wiki || e.wiki
          }
        : e
    );
  }
  return [...m.values()];
}

export function termGroups(model, own) {
  const oc = termCounts(own.text),
    groups = [];
  for (const t of model.terms) {
    const toks = tokensOf(t.term);
    let g = groups.find(x => [...toks].some(w => x.key.has(w)));
    if (!g) {
      g = { key: new Set(toks), terms: [], score: 0 };
      groups.push(g);
    }
    g.terms.push({ term: t.term, you: !!oc.get(t.term) });
    g.score += t.imp;
    toks.forEach(w => g.key.add(w));
  }
  return groups
    .filter(g => g.terms.length >= 2)
    .sort((a, b) => b.score - a.score)
    .map(g => ({
      ...g,
      name: titleCase(g.terms.slice().sort((a, b) => a.term.split(' ').length - b.term.split(' ').length)[0].term)
    }));
}
