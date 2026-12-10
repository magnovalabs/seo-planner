// Edits to the topical map. Anything that deletes goes through an undo toast.
import { S } from '@/engine/state.js';
import { destructive } from '@/engine/host.js';
import { newCluster, newTopic } from '@/engine/model.js';
import { nameOf, setName } from '@/engine/utils.js';
import { commit, type PageEntry } from '@/store';

export function addCluster(name: string) {
  const c = newCluster(name.trim());
  S.map.clusters.push(c);
  commit();
  return c;
}

export function addTopic(cluster: any, name: string) {
  const t = newTopic(name.trim());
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

export function removePage(e: PageEntry) {
  if (e.type === 'Pillar') return;
  destructive(`“${nameOf(e.page)}” deleted`, () => {
    if (e.type === 'Cluster') S.map.clusters = S.map.clusters.filter((c: any) => c !== e.page);
    else if (e.type === 'Supporting topic') e.cluster.topics = e.cluster.topics.filter((t: any) => t !== e.page);
    else {
      // a site page: its children move up to its parent
      for (const x of S.map.sitePages) if (x.parentId === e.page.id) x.parentId = e.page.parentId || '';
      S.map.sitePages = S.map.sitePages.filter((x: any) => x !== e.page);
    }
  });
}

export function moveCluster(cluster: any, dir: -1 | 1) {
  const list: any[] = S.map.clusters;
  const i = list.indexOf(cluster),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  commit();
}

export function moveTopic(topic: any, from: any, to: any, index?: number) {
  from.topics = from.topics.filter((t: any) => t !== topic);
  if (index == null || index < 0 || index > to.topics.length) to.topics.push(topic);
  else to.topics.splice(index, 0, topic);
  commit();
}

export function moveTopicBy(topic: any, cluster: any, dir: -1 | 1) {
  const list: any[] = cluster.topics;
  const i = list.indexOf(topic),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  commit();
}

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
