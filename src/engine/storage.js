import { S } from './state.js';

export const IDB_NAME = 'seo-planner',
  IDB_STORE = 'kv';

export function idb() {
  return (S.idbPromise ??= new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('IndexedDB is not available'));
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}

export async function idbGet(k) {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(k);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}

export async function idbSet(k, v) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(v, k);
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}

export async function storageInfo() {
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  return { usage: est?.usage || 0, quota: est?.quota || 0, persisted, idb: S.idbOk };
}

export const SECRET_KEYS = ['anthropicKey', 'serperKey', 'dfsPassword', 'googleApiKey', 'wpAppPassword'];

export function exportableWorkspace() {
  const w = JSON.parse(JSON.stringify(S.ws));
  for (const k of SECRET_KEYS) delete w.settings?.[k];
  // each project can hold its own WordPress connection; the password never leaves this browser
  for (const c of w.clients || []) for (const p of c.projects || []) delete p.extras?.wp?.appPassword;
  return w;
}
