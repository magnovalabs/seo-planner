// The entity map of one page: the named things it has to cover, whether the draft covers them,
// and the reference link that tells a search engine which thing is meant.
import { useState } from 'react';
import { ArrowSquareOut, LinkSimple, MagnifyingGlass, Plus, Sparkle, Trash, UsersThree } from '@phosphor-icons/react';
import { competitorModel } from '@/engine/competitor.js';
import { extractEntities, schemaEntities } from '@/engine/entities.js';
import { toast } from '@/engine/host.js';
import { wikidataLookup } from '@/engine/integrations.js';
import { normalize, writingText } from '@/engine/utils.js';
import { openClaudeDesk } from '@/features/ClaudeBridge';
import { ENTITY_TYPES, entityCoverage, outlineEntities, pageEntities, type Entity } from '@/lib/entities';
import { commit, type PageEntry } from '@/store';
import { Check2, CodeBlock, Empty, Select, StatTile, Tile, Tip, cn } from '@/ui/kit';

const WEIGHTS = [
  { value: '90', label: 'Core' },
  { value: '60', label: 'Important' },
  { value: '30', label: 'Supporting' }
];
const weightOf = (s: number) => (s >= 75 ? '90' : s >= 45 ? '60' : '30');
const TYPE_MAP: Record<string, string> = { 'Product / brand': 'Product', 'Concept / thing': 'Concept' };

interface Candidate {
  name: string;
  type: string;
  count: number;
  from: string;
}

export default function EntitiesTab({ e }: { e: PageEntry }) {
  const p = e.page;
  const list = pageEntities(p);
  const cov = entityCoverage(p);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [candFrom, setCandFrom] = useState('');
  const [busy, setBusy] = useState('');
  const have = new Set(list.map(x => normalize(x.name)));
  const fromOutline = outlineEntities(p);
  const model = competitorModel(p) as any;
  const linked = list.filter(x => x.sameAs).length;

  const add = (c: Partial<Entity> & { name: string }) => {
    if (have.has(normalize(c.name))) return;
    list.push({ name: c.name.trim(), type: c.type || 'Concept', salience: c.salience ?? 60, section: c.section || '', why: c.why || '', sameAs: c.sameAs || '', source: c.source || 'Manual' });
    have.add(normalize(c.name));
  };
  const collect = (text: string, from: string, min = 1) => {
    const found = [...(extractEntities(text) as Map<string, { name: string; type: string; count: number }>).values()]
      .filter(x => x.type !== 'Number / price' && x.count >= min && !have.has(normalize(x.name)))
      .sort((x, y) => y.count - x.count)
      .slice(0, 40)
      .map(x => ({ name: x.name, type: TYPE_MAP[x.type] || x.type, count: x.count, from }));
    setCands(found);
    setCandFrom(from);
    if (!found.length) toast(from === 'the draft' ? 'No new named things found in the draft.' : 'No new named things found on the competitor pages.');
  };
  const fromDraft = () => {
    const text = writingText(p.brief);
    if (!text.trim()) return toast('Write or paste the draft first (Write tab).');
    collect(text, 'the draft');
  };
  const fromCompetitors = () => {
    if (!model) return toast('Add competitor pages first (Competitors tab).');
    // an entity counts once per competitor page, so the number reads "used by n pages"
    const per = new Map<string, { name: string; type: string; count: number }>();
    for (const it of model.items)
      for (const x of (extractEntities(it.ex.text) as Map<string, any>).values()) {
        const k = x.name.toLowerCase();
        const hit = per.get(k) || { name: x.name, type: x.type, count: 0 };
        hit.count++;
        per.set(k, hit);
      }
    const min = model.n > 1 ? 2 : 1;
    const found = [...per.values()]
      .filter(x => x.type !== 'Number / price' && x.count >= min && !have.has(normalize(x.name)))
      .sort((x, y) => y.count - x.count)
      .slice(0, 40)
      .map(x => ({ name: x.name, type: TYPE_MAP[x.type] || x.type, count: x.count, from: 'competitors' }));
    setCands(found);
    setCandFrom('competitors');
    if (!found.length) toast('No shared named things found on the competitor pages.');
  };
  const findRef = async (x: Entity) => {
    setBusy(x.name);
    try {
      const hit = await wikidataLookup(x.name);
      if (hit) {
        x.sameAs = hit.url;
        commit();
        toast(`Linked “${x.name}” to Wikidata: ${hit.label}${hit.desc ? ' (' + hit.desc + ')' : ''}. Check it is the right one.`);
      } else toast(`No Wikidata entry found for “${x.name}”.`);
    } catch {
      toast('Wikidata could not be reached.');
    } finally {
      setBusy('');
    }
  };
  const findAll = async () => {
    const todo = list.filter(x => !x.sameAs && !x.skip);
    if (!todo.length) return toast('Every entity already has a reference.');
    setBusy('__all');
    let n = 0;
    for (const x of todo) {
      try {
        const hit = await wikidataLookup(x.name);
        if (hit) {
          x.sameAs = hit.url;
          n++;
        }
      } catch {
        break;
      }
    }
    commit();
    setBusy('');
    toast(`${n} of ${todo.length} entities linked to Wikidata. Check each link opens the right thing.`);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile accent label="Entities on this page's map" value={list.length} info="Named things (people, places, organisations, products, concepts) this page should cover to be complete on its topic." />
        <StatTile
          label="Covered in the draft"
          value={cov.hasText && cov.total ? cov.covered : '–'}
          unit={cov.hasText && cov.total ? `of ${cov.total}` : undefined}
          note={!cov.total ? 'Nothing on the map yet' : cov.hasText ? `${cov.score}% by importance` : 'No draft yet'}
          info="Entities whose name appears in the draft. The percentage weighs core entities more than supporting ones."
        />
        <StatTile label="With a reference link" value={list.length ? linked : '–'} unit={list.length ? `of ${list.length}` : undefined} info="Entities linked to their Wikidata or Wikipedia page. The link goes into the schema as sameAs, so a search engine knows exactly which thing is meant." />
      </div>

      <Tile
        title="Entity map"
        info="Add entities by hand, pull them from the draft or the competitor pages, or ask Claude. Core entities weigh most in the coverage score and come first in the schema."
        action={
          <>
            <button className="btn btn-outline btn-sm" onClick={fromDraft}>
              <MagnifyingGlass size={14} /> Find in the draft
            </button>
            <button className="btn btn-outline btn-sm" onClick={fromCompetitors}>
              <UsersThree size={14} /> From competitors
            </button>
            <button className="btn btn-soft btn-sm" onClick={() => openClaudeDesk('entities', p.id)}>
              <Sparkle size={14} /> Ask Claude
            </button>
          </>
        }
      >
        {fromOutline.length > 0 && (
          <div className="well mb-3 flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]">
            <span className="text-ink-2">
              {fromOutline.length} entit{fromOutline.length === 1 ? 'y' : 'ies'} typed into the outline sections {fromOutline.length === 1 ? 'is' : 'are'} not on the map yet.
            </span>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                fromOutline.forEach(name => add({ name, source: 'Outline' }));
                commit();
              }}
            >
              Bring them in
            </button>
          </div>
        )}
        {list.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th style={{ width: '24%' }}>Entity</th>
                  <th style={{ width: 150 }}>Type</th>
                  <th style={{ width: 140 }}>Importance</th>
                  <th style={{ width: 90 }}>In draft</th>
                  <th>Section or note</th>
                  <th style={{ width: 150 }}>Reference</th>
                  <th style={{ width: 96 }}>In schema</th>
                  <th style={{ width: 40 }} />
                </tr>
              </thead>
              <tbody>
                {list.map((x, i) => {
                  const count = cov.rows.find(r => r.e === x)?.count ?? 0;
                  return (
                    <tr key={i} className={cn(x.skip && 'opacity-60')}>
                      <td className="!py-1">
                        <input
                          className="input input-sm input-bare font-medium"
                          value={x.name}
                          aria-label="Entity name"
                          onChange={ev => {
                            x.name = ev.target.value;
                            commit();
                          }}
                        />
                      </td>
                      <td className="!py-1">
                        <Select
                          bare
                          size="sm"
                          ariaLabel="Type"
                          value={ENTITY_TYPES.includes(x.type) ? x.type : 'Other'}
                          options={ENTITY_TYPES}
                          onChange={v => {
                            x.type = v;
                            commit();
                          }}
                        />
                      </td>
                      <td className="!py-1">
                        <Select
                          bare
                          size="sm"
                          ariaLabel="Importance"
                          value={weightOf(x.salience)}
                          options={WEIGHTS}
                          onChange={v => {
                            x.salience = Number(v);
                            commit();
                          }}
                        />
                      </td>
                      <td>{!cov.hasText ? <span className="text-ink-3">–</span> : count ? <span className="chip chip-good">{count}×</span> : <span className="chip chip-warn">missing</span>}</td>
                      <td className="!py-1">
                        <Tip content={x.why || ''}>
                          <input
                            className="input input-sm input-bare"
                            value={x.section || ''}
                            placeholder={x.why || 'Where it belongs'}
                            aria-label="Section or note"
                            onChange={ev => {
                              x.section = ev.target.value;
                              commit();
                            }}
                          />
                        </Tip>
                      </td>
                      <td>
                        {x.sameAs ? (
                          <span className="flex items-center gap-1">
                            <a href={x.sameAs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-link hover:underline">
                              {/wikidata/.test(x.sameAs) ? 'Wikidata' : /wikipedia/.test(x.sameAs) ? 'Wikipedia' : 'Link'} <ArrowSquareOut size={12} />
                            </a>
                            <button
                              className="btn btn-ghost btn-sm btn-icon !h-6 !w-6"
                              aria-label="Remove the reference"
                              onClick={() => {
                                x.sameAs = '';
                                commit();
                              }}
                            >
                              <Trash size={12} />
                            </button>
                          </span>
                        ) : (
                          <button className="btn btn-outline btn-sm" disabled={!!busy || !x.name.trim()} onClick={() => findRef(x)}>
                            <LinkSimple size={13} /> {busy === x.name ? 'Looking…' : 'Find'}
                          </button>
                        )}
                      </td>
                      <td>
                        <Check2
                          checked={!x.skip}
                          onChange={v => {
                            x.skip = !v;
                            commit();
                          }}
                        />
                      </td>
                      <td>
                        <button
                          className="btn btn-ghost btn-sm btn-icon"
                          aria-label="Remove this entity"
                          onClick={() => {
                            list.splice(i, 1);
                            commit();
                          }}
                        >
                          <Trash size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={<UsersThree size={22} />}
            title="No entities on the map yet"
            text="An entity is a named thing a search engine can recognise: a person, a place, an organisation, a product, a core concept. Pages that cover the right ones read as complete on their topic."
          />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              list.push({ name: '', type: 'Concept', salience: 60, source: 'Manual' });
              commit();
            }}
          >
            <Plus size={13} /> Add an entity
          </button>
          {list.length > 0 && (
            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={findAll}>
              <LinkSimple size={13} /> {busy === '__all' ? 'Looking up…' : 'Find references for all'}
            </button>
          )}
        </div>
      </Tile>

      {cands && cands.length > 0 && (
        <Tile
          title={`Found in ${candFrom}`}
          sub={candFrom === 'competitors' ? 'The number is how many competitor pages name it.' : 'The number is how often the draft names it.'}
          info="Capitalised names picked out of the text. Add the ones that matter; ignore the rest."
          action={
            <>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => {
                  cands.forEach(c => add({ name: c.name, type: ENTITY_TYPES.includes(c.type) ? c.type : 'Concept', source: c.from === 'competitors' ? 'Competitors' : 'Draft' }));
                  commit();
                  setCands(null);
                }}
              >
                Add all {cands.length}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setCands(null)}>
                Close
              </button>
            </>
          }
        >
          <div className="flex flex-wrap gap-2">
            {cands.map(c => (
              <button
                key={c.name}
                className="chip cursor-pointer !h-[30px] hover:!bg-magenta-wash"
                onClick={() => {
                  add({ name: c.name, type: ENTITY_TYPES.includes(c.type) ? c.type : 'Concept', source: c.from === 'competitors' ? 'Competitors' : 'Draft' });
                  commit();
                  setCands(cands.filter(x => x !== c));
                }}
              >
                <Plus size={12} /> {c.name} <span className="text-ink-3">{c.count}</span>
              </button>
            ))}
          </div>
        </Tile>
      )}

      {list.some(x => !x.skip && x.name.trim()) && (
        <Tile title="What goes into the schema" info="The main keyword becomes “about”, the entities become “mentions”, most important first. The Publish tab puts this inside the page's full schema code.">
          <CodeBlock text={JSON.stringify(schemaEntities(p), null, 2)} maxHeight={260} />
        </Tile>
      )}
    </div>
  );
}
