// The app's view of the engine. The workspace is one mutable document (S.ws); screens edit it in place
// and call commit(), which saves it and re-renders whoever is subscribed.
import { useMemo, useSyncExternalStore } from 'react';
import { S } from '@/engine/state.js';
import { getDataVersion, getVersion, save, subscribe } from '@/engine/host.js';
import { cur, pages } from '@/engine/model.js';

export { S };

export function useEngine() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return S;
}

/** A value worked out from the workspace, recomputed only when the workspace (or a listed input) changes. */
export function useDerived<T>(fn: () => T, deps: unknown[] = []): T {
  useEngine();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(fn, [getDataVersion(), ...deps]);
}

export const commit = () => save();

/** Run an edit on the workspace, then save. */
export function edit<T>(fn: () => T): T {
  const out = fn();
  save();
  return out;
}

export const current = () => cur() as { client: any; project: any };
export const allPages = () => pages() as PageEntry[];
export const findPage = (id: string) => allPages().find(e => e.page.id === id) || null;

export interface PageEntry {
  page: any;
  type: 'Pillar' | 'Cluster' | 'Supporting topic' | 'Site page';
  cluster?: any;
  parent?: any;
  chain: any[];
  /** How many steps a page sits below its cluster (a sub-page is 1 or more) or below the site root. */
  depth?: number;
}

/** Settings that belong to one project (WordPress site, competitors, brand, tasks…). Created on first use. */
export function projectExtras(project = current().project) {
  project.extras ||= {};
  const x = project.extras;
  x.tasks ||= [];
  x.competitors ||= [];
  x.entities ||= [];
  x.tests ||= [];
  x.wp ||= {};
  x.brand ||= {};
  return x;
}
