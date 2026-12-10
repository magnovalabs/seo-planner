// Shared mutable state of the planner engine. The app sets S.ws and S.map; the engine reads and edits them in place.
export const S = /** @type {any} */ ({
  toastTimer: undefined,
  ws: null,
  map: undefined,
  idbPromise: null,
  idbOk: null,
  idbTimer: 0,
  storageReady: false,
  pendingSave: false,
  refreshHook: null,
  refreshTimer: 0,
  undoState: null,
  currentHash: undefined /* was: location.hash */,
  perfMemo: null,
  gToken: null,
  gTokenExp: 0,
  gisPromise: null,
  graphMemo: null,
  compMemo: null,
  semMemo: null,
  _metaCtx: undefined,
  mapScroll: 0,
  theme: '',
  firstRun: false,
  // true while S.map points at a map that is not the open project's (the demo is being built): save() waits
  holdSave: false
});
