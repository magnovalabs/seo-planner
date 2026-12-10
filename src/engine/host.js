// The engine's link to the app around it: saving, undo, toasts, downloads, navigation.
// Engine modules call these; the React app subscribes to them.
import { S } from './state.js';
import { KEY } from './constants.js';
import { uid } from './utils.js';
import { WS_KEY, cur, fixWorkspace, migrate, newClient, newProject, starter, valid } from './model.js';
import { idbGet, idbSet } from './storage.js';

// ---------- change notification (React reads this through useSyncExternalStore)
let version = 0;
const listeners = new Set();
export const subscribe = fn => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getVersion = () => version;
// bumps only when the workspace itself changed (not for a toast), so heavy sums can wait for it
let dataVersion = 0;
export const getDataVersion = () => dataVersion;
export function emit() {
  version++;
  for (const fn of [...listeners]) fn();
}

// ---------- save state shown in the top bar
export const saveStatus = { text: 'Loading your workspace…', bad: false, at: 0 };
export function setSave(text, bad) {
  saveStatus.text = text;
  saveStatus.bad = !!bad;
  saveStatus.at = Date.now();
}

// ---------- toasts
export const toasts = [];
export function toast(msg, actionLabel, action) {
  const t = { id: uid(), msg: String(msg), actionLabel, action };
  toasts.push(t);
  if (toasts.length > 4) toasts.shift();
  emit();
  setTimeout(
    () => {
      const i = toasts.indexOf(t);
      if (i >= 0) {
        toasts.splice(i, 1);
        emit();
      }
    },
    action ? 9000 : 4200
  );
  return t;
}
export function dismissToast(id) {
  const i = toasts.findIndex(t => t.id === id);
  if (i >= 0) {
    toasts.splice(i, 1);
    emit();
  }
}

// The app asks before it calls an engine action that replaces work, so the engine's own question is already answered.
export const confirm = () => true;

// ---------- navigation (the router registers itself here)
let navigator_ = null;
export const setNavigator = fn => {
  navigator_ = fn;
};
const LEGACY_ROUTES = { '#map': '/map', '#clients': '/', '#data': '/keywords', '#tracking': '/performance', '#website': '/structure', '#meta': '/meta', '#cluster': '/clustering', '#site': '/audit' };
export function go(hash) {
  const h = String(hash || '');
  const m = h.match(/^#(brief|write|compete)\/(.+)$/);
  const to = m ? `/page/${m[2]}${m[1] === 'write' ? '/write' : m[1] === 'compete' ? '/competitors' : ''}` : LEGACY_ROUTES[h] || h.replace(/^#/, '') || '/';
  navigator_?.(to);
}
export const openBrief = id => go('#brief/' + encodeURIComponent(id));
export const route = () => {
  dataVersion++;
  emit();
};

// ---------- storage: the whole workspace as one JSON document in IndexedDB
let writeTimer = 0;
let writing = Promise.resolve();
function persist() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    const json = JSON.stringify(S.ws);
    writing = idbSet('workspace', json)
      .then(() => {
        S.idbOk = true;
        try {
          localStorage.setItem(WS_KEY + '-big', '1');
        } catch {}
        setSave('Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        emit();
      })
      .catch(() => {
        S.idbOk = false;
        try {
          localStorage.setItem(WS_KEY, json);
          setSave('Saved in this browser (small storage)');
        } catch {
          setSave('Not saved: this browser blocks storage. Download a backup now.', true);
        }
        emit();
      });
  }, 250);
}
export const flushSave = () => writing;

export function save() {
  if (!S.ws || S.holdSave) return false;
  const c = cur();
  c.project.map = S.map;
  c.project.updatedAt = new Date().toISOString();
  S.ws.savedAt = Date.now();
  dataVersion++;
  if (S.storageReady) persist();
  else S.pendingSave = true;
  emit();
  return true;
}
export const changed = () => save();

export function destructive(msg, fn) {
  S.undoState = JSON.stringify(S.map);
  fn();
  save();
  const snap = S.undoState;
  toast(msg, 'Undo', () => {
    S.map = migrate(JSON.parse(snap));
    save();
    toast('Restored');
  });
}
export function wsDestructive(msg, fn) {
  cur().project.map = S.map;
  const snap = JSON.stringify(S.ws);
  fn();
  S.map = cur().project.map;
  save();
  toast(msg, 'Undo', () => {
    S.ws = fixWorkspace(JSON.parse(snap));
    S.map = cur().project.map;
    save();
    toast('Restored');
  });
}

// ---------- boot
function firstWorkspace() {
  let legacy = null;
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (valid(s)) legacy = s;
  } catch {}
  const c = newClient('My first client');
  c.projects.push(newProject(legacy ? 'My topic map' : 'Example project', legacy || starter()));
  return { version: 2, settings: {}, clients: [c], current: { client: c.id, project: c.projects[0].id } };
}
// The demo opens by itself for a workspace that has never had it and holds no work yet: one project,
// no imported data. Once the demo has been loaded or removed, it is never added again.
export function wantsDemo(w) {
  if (!w || w.demoSeen || w.clients.some(c => c.demo)) return false;
  const projects = w.clients.flatMap(c => c.projects);
  return projects.length === 1 && !projects[0].datasets.length;
}

export async function boot() {
  let w = null;
  try {
    const json = await idbGet('workspace');
    if (json) w = fixWorkspace(JSON.parse(json));
    S.idbOk = true;
  } catch {
    S.idbOk = false;
  }
  if (!w) {
    try {
      w = fixWorkspace(JSON.parse(localStorage.getItem(WS_KEY)));
    } catch {
      w = null;
    }
  }
  S.firstRun = !w;
  S.ws = w || firstWorkspace();
  S.map = cur().project.map;
  S.storageReady = true;
  dataVersion++;
  setSave('Changes save automatically in this browser');
  if (S.pendingSave || !w) save();
  if (wantsDemo(S.ws) && (await loadDemo())) {
    const own = S.ws.clients.find(c => !c.demo);
    toast(
      w && own
        ? `A demo client is added so every screen has something to show. Your own project is still under “${own.name}”.`
        : 'This is a demo client, so every screen has something to show. Remove it any time under Clients & projects.'
    );
    if (!location.hash || location.hash === '#' || location.hash === '#/') location.hash = '#/overview';
  }
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) navigator.storage.persist?.();
  } catch {}
  emit();
}

// ---------- projects
export function switchProject(pid) {
  for (const c of S.ws.clients)
    for (const p of c.projects)
      if (p.id === pid) {
        cur().project.map = S.map;
        S.ws.current = { client: c.id, project: p.id };
        S.map = p.map;
        S.undoState = null;
        save();
        return true;
      }
  return false;
}

// the demo data is fetched only when someone asks for it
export async function loadDemo() {
  let D;
  try {
    D = await import('./demo.js');
  } catch {
    toast('Could not load the demo. Check your connection and reload the page.');
    return false;
  }
  const { DEMO_ORIGIN, demoProject, demoRng, smallDemoProject } = D;
  const rng = demoRng(20261118);
  cur().project.map = S.map;
  S.ws.clients = S.ws.clients.filter(c => !c.demo);
  const dental = newClient('Demo · BrightSmile Dental', 'Dental clinic (implants)', DEMO_ORIGIN);
  dental.demo = true;
  dental.projects.push(
    demoProject(rng),
    smallDemoProject(
      'Local SEO: clinic pages',
      'Dental Clinic in Pune',
      'dentist in pune',
      [
        ['Treatments', ['Teeth whitening in Pune', 'Root canal treatment cost', 'Invisalign in Pune']],
        ['Locations', ['Dentist in Kothrud', 'Dentist in Baner']]
      ],
      DEMO_ORIGIN
    )
  );
  const fit = newClient('Demo · FitFuel Nutrition', 'Sports nutrition e-commerce', 'https://fitfuel.example');
  fit.demo = true;
  const fp = smallDemoProject(
    'Protein guides',
    'Protein Powder: The Complete Guide',
    'protein powder',
    [
      ['Protein types', ['Whey vs plant protein', 'Casein protein explained', 'Best vegan protein powder']],
      ['Usage', ['When to take protein powder', 'How much protein per day?']],
      ['Reviews', ['Best protein powder for beginners']]
    ],
    'https://fitfuel.example'
  );
  fp.datasets.push({
    id: uid(),
    name: 'Demo · Semrush keyword ideas',
    source: 'Semrush',
    kind: 'keywords',
    fileName: 'semrush-protein.csv',
    importedAt: new Date().toISOString(),
    start: '',
    end: '',
    role: '',
    cols: ['query', 'volume', 'difficulty', 'intent'],
    rows: [
      ['best protein powder', 74000, 82, 'commercial'],
      ['whey protein', 135000, 88, 'commercial'],
      ['plant based protein powder', 22200, 64, 'commercial'],
      ['how much protein do i need', 33100, 58, 'informational'],
      ['protein powder for weight loss', 18100, 61, 'commercial'],
      ['casein vs whey', 6600, 42, 'informational'],
      ['is protein powder safe', 9900, 47, 'informational']
    ]
  });
  fit.projects.push(fp);
  S.ws.clients.unshift(dental, fit);
  S.ws.demoSeen = true;
  S.ws.current = { client: dental.id, project: dental.projects[0].id };
  S.map = dental.projects[0].map;
  S.undoState = null;
  S.perfMemo = null;
  save();
  return true;
}
export function removeDemo() {
  wsDestructive('Demo clients removed', () => {
    S.ws.clients = S.ws.clients.filter(c => !c.demo);
    if (!S.ws.clients.length) {
      const c = newClient('My first client');
      c.projects.push(newProject('Main project', starter()));
      S.ws.clients.push(c);
    }
  });
}

// ---------- browser services
export function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export const download = (name, text, type) => downloadBlob(name, new Blob([text], { type }));
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch {
    toast('Could not copy here. Select the text and press Ctrl+C.');
  }
}
export function textPx(text, size) {
  S._metaCtx ??= document.createElement('canvas').getContext('2d');
  if (!S._metaCtx) return Math.round((text || '').length * size * 0.5);
  S._metaCtx.font = `${size}px Arial, sans-serif`;
  return Math.round(S._metaCtx.measureText(text || '').width);
}
export function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return (S.gisPromise ??= new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client';
    sc.async = true;
    sc.onload = () => res();
    sc.onerror = () => {
      S.gisPromise = null;
      rej(new Error('Could not load Google sign-in. Check your internet connection.'));
    };
    document.head.append(sc);
  }));
}
