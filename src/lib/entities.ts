// A page's entity map: the named things (people, places, organisations, products, concepts) the page
// has to cover. Kept on the page as page.semantic.entities and fed into its schema markup.
import { kwRegex } from '@/engine/content.js';
import { walkOutline } from '@/engine/outline.js';
import { writingText } from '@/engine/utils.js';

export interface Entity {
  name: string;
  type: string;
  salience: number; // 1 to 100: how central it is to this page
  section?: string;
  why?: string;
  sameAs?: string; // reference page (Wikipedia / Wikidata)
  source?: string;
  skip?: boolean; // left out of the schema on purpose
}

export const ENTITY_TYPES = ['Concept', 'Person', 'Organization', 'Place', 'Product', 'Event', 'Other'];

export function pageEntities(page: any): Entity[] {
  page.semantic ||= {};
  return (page.semantic.entities ||= []);
}

/** Entities typed into outline sections in the old tool, not yet in the map. */
export function outlineEntities(page: any): string[] {
  const have = new Set((page.semantic?.entities || []).map((e: Entity) => e.name.trim().toLowerCase()));
  const out: string[] = [];
  walkOutline(page.brief?.outline, (n: any) => {
    for (const x of n.entities || []) {
      const name = String(x || '').trim();
      if (name && !have.has(name.toLowerCase())) {
        have.add(name.toLowerCase());
        out.push(name);
      }
    }
  });
  return out;
}

export function mentionCount(text: string, name: string) {
  if (!name.trim()) return 0;
  try {
    return (text.match(kwRegex(name)) || []).length;
  } catch {
    return 0;
  }
}

export function entityCoverage(page: any) {
  const text = writingText(page.brief || {});
  const list = (page.semantic?.entities || []).filter((e: Entity) => !e.skip) as Entity[];
  const rows = list.map(e => ({ e, count: mentionCount(text, e.name) }));
  const weight = rows.reduce((n, r) => n + r.e.salience, 0) || 1;
  const got = rows.filter(r => r.count > 0).reduce((n, r) => n + r.e.salience, 0);
  return { rows, total: rows.length, covered: rows.filter(r => r.count > 0).length, score: rows.length ? Math.round((got / weight) * 100) : 0, hasText: text.trim().length > 0 };
}
