// Edits to the topical map. Anything that deletes goes through an undo toast.
import { S } from '@/engine/state.js';
import { destructive } from '@/engine/host.js';
import { newCluster, newPillar, newTopic, pillarOfCluster, pillarsOf, topicDescendants, topicKids, topicParentId } from '@/engine/model.js';
import { nameOf, setName } from '@/engine/utils.js';
import { commit, type PageEntry } from '@/store';

/** A new pillar of its own, with no clusters yet. */
export function addPillar(name: string) {
  const P = newPillar(name.trim());
  (S.map.pillars ||= []).push(P);
  commit();
  return P;
}

/** A new cluster under a pillar (the first pillar when none is given). */
export function addCluster(name: string, pillar: any = S.map) {
  const c = newCluster(name.trim());
  pillar.clusters.push(c);
  commit();
  return c;
}

/** A new topic in a cluster; with a parent topic it becomes a sub-page of that topic. */
export function addTopic(cluster: any, name: string, parentId = '', pageType = '') {
  const t = newTopic(name.trim(), parentId);
  if (pageType) t.meta.pageType = pageType;
  cluster.topics.push(t);
  commit();
  return t;
}

export function renamePage(page: any, name: string) {
  setName(page, name);
  commit();
}

export function setMeta(page: any, key: string, value: unknown) {
  page.meta[key] = value;
  if (key === 'status' && value === 'Published' && !page.meta.updated) page.meta.updated = new Date().toISOString().slice(0, 10);
  commit();
}

/** Can this page be deleted? The first pillar holds the project together and stays. */
export const canRemove = (e: PageEntry) => !(e.type === 'Pillar' && e.page === S.map);

export function removePage(e: PageEntry) {
  if (!canRemove(e)) return;
  destructive(`“${nameOf(e.page)}” deleted`, () => {
    if (e.type === 'Pillar') S.map.pillars = (S.map.pillars || []).filter((P: any) => P !== e.page);
    else if (e.type === 'Cluster') {
      const P = pillarOfCluster(S.map, e.page);
      P.clusters = P.clusters.filter((c: any) => c !== e.page);
    } else if (e.type === 'Supporting topic') {
      // its sub-pages move up to where it was
      const c = e.cluster,
        up = topicParentId(c, e.page);
      for (const x of c.topics) if (x.parentId === e.page.id) x.parentId = up;
      c.topics = c.topics.filter((t: any) => t !== e.page);
    } else {
      // a site page: its children move up to its parent
      for (const x of S.map.sitePages) if (x.parentId === e.page.id) x.parentId = e.page.parentId || '';
      S.map.sitePages = S.map.sitePages.filter((x: any) => x !== e.page);
    }
  });
}

/** Swap a pillar with the one before or after it. The first pillar keeps its place. */
export function movePillar(P: any, dir: -1 | 1) {
  const list: any[] = S.map.pillars || [];
  const i = list.indexOf(P),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  commit();
}

export function moveCluster(cluster: any, dir: -1 | 1) {
  const list: any[] = pillarOfCluster(S.map, cluster).clusters;
  const i = list.indexOf(cluster),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  commit();
}

/** Moves a cluster, with all its topics, under another pillar. */
export function moveClusterTo(cluster: any, pillar: any) {
  const from = pillarOfCluster(S.map, cluster);
  if (from === pillar) return;
  from.clusters = from.clusters.filter((c: any) => c !== cluster);
  pillar.clusters.push(cluster);
  commit();
}

/**
 * Moves a topic to another cluster, together with its sub-pages. It lands at the top level of the new cluster;
 * its sub-pages stay under it.
 */
export function moveTopic(topic: any, from: any, to: any, index?: number) {
  if (from === to) return;
  const sub = topicDescendants(from, topic);
  const going = new Set([topic, ...sub]);
  from.topics = from.topics.filter((t: any) => !going.has(t));
  topic.parentId = '';
  if (index == null || index < 0 || index > to.topics.length) to.topics.push(topic);
  else to.topics.splice(index, 0, topic);
  to.topics.push(...sub);
  commit();
}

/** Moves a topic one place up or down among the topics beside it (same cluster, same parent). */
export function moveTopicBy(topic: any, cluster: any, dir: -1 | 1) {
  const parent = cluster.topics.find((x: any) => x.id === topicParentId(cluster, topic)) || null;
  const sibs: any[] = topicKids(cluster, parent);
  const i = sibs.indexOf(topic),
    j = i + dir;
  if (i < 0 || j < 0 || j >= sibs.length) return;
  const list: any[] = cluster.topics,
    a = list.indexOf(topic),
    b = list.indexOf(sibs[j]);
  [list[a], list[b]] = [list[b], list[a]];
  commit();
}

/** Puts a topic under another topic of the same cluster ('' = back to the top). Refuses a loop. */
export function setTopicParent(cluster: any, topic: any, parentId: string) {
  if (parentId === topic.id) return false;
  if (parentId && !cluster.topics.some((x: any) => x.id === parentId)) return false;
  if (parentId && topicDescendants(cluster, topic).some((x: any) => x.id === parentId)) return false;
  topic.parentId = parentId;
  commit();
  return true;
}

/** The topic just above this one at the same level: the one it would sit under when moved in a step. */
export function topicAbove(cluster: any, topic: any) {
  const parent = cluster.topics.find((x: any) => x.id === topicParentId(cluster, topic)) || null;
  const sibs: any[] = topicKids(cluster, parent);
  const i = sibs.indexOf(topic);
  return i > 0 ? sibs[i - 1] : null;
}

/** Makes a topic a sub-page of the topic above it. */
export function indentTopic(cluster: any, topic: any) {
  const above = topicAbove(cluster, topic);
  return above ? setTopicParent(cluster, topic, above.id) : false;
}

/** Moves a sub-page up one level, next to the topic it was under. */
export function outdentTopic(cluster: any, topic: any) {
  const pid = topicParentId(cluster, topic);
  if (!pid) return false;
  const parent = cluster.topics.find((x: any) => x.id === pid);
  return setTopicParent(cluster, topic, topicParentId(cluster, parent));
}

/** Every pillar with a display name, for pickers. */
export const pillarChoices = () => pillarsOf(S.map).map((P: any, i: number) => ({ P, label: nameOf(P), first: i === 0 }));

/** Every writer named on a page in this project. */
export function writersOf(list: PageEntry[]) {
  return [...new Set(list.map(e => (e.page.meta?.owner || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export const initials = (name: string) =>
  name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]!.toUpperCase())
    .join('') || '?';
