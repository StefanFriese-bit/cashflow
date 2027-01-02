import { useEffect, useReducer } from 'preact/hooks';
import { merge, sameContent, upgrade } from './engine/merge';
import type { Balance, CollectionName, Goal, GroceryCat, GroceryItem, Item, Loan, Note, Occ, Override, Repayment, SavingsMove, Settings, State } from './engine/types';
import { emptyState } from './engine/types';
import { familyPage } from './mode';
import { GROCERY_REPO, readFile, writeFile, SyncError, type Conn } from './sync/github';
import { todayUK } from './engine/dates';
import { twinRepayment } from './engine/plan';

// both pages live at one address, so each keeps its own things under its own name
const K = familyPage ? 'groceries' : 'cashflow';
const K_STATE = `${K}-state-v1`;
const K_DIRTY = `${K}-dirty`;
const K_CONN = `${K}-conn`;
const K_ME = `${K}-me`;
export const DATA_PATH = 'data.json';
export const GROCERY_PATH = 'groceries.json';

function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode: keep going in memory */
  }
}

// ---------------- state ----------------

let state: State = (() => {
  const raw = lsGet(K_STATE);
  if (!raw) return emptyState(0);
  try {
    return upgrade(JSON.parse(raw));
  } catch {
    return emptyState(0);
  }
})();
let dirty = lsGet(K_DIRTY) === '1';
const listeners = new Set<() => void>();

export function getState(): State {
  return state;
}
function emit() {
  for (const l of listeners) l();
}
function save() {
  lsSet(K_STATE, JSON.stringify(state));
}

export function useStore(): State {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const force = () => bump(undefined as never);
  const drawn = state;
  useEffect(() => {
    listeners.add(force);
    if (state !== drawn) force(); // changed between drawing and listening
    return () => void listeners.delete(force);
  }, []);
  return state;
}

/** Replace the whole plan (restore from a file, or first load). */
export function replaceState(s: State, markDirty = true) {
  state = s;
  save();
  if (markDirty) touch();
  else emit();
}

let changes = 0;
function touch() {
  changes++;
  dirty = true;
  lsSet(K_DIRTY, '1');
  emit();
  scheduleSync();
}

let clock = 0;
function now(): number {
  // strictly increasing, so two changes in the same millisecond still order
  const t = Date.now();
  clock = t > clock ? t : clock + 1;
  return clock;
}

function put<C extends CollectionName>(c: C, rec: State[C][string]) {
  state = { ...state, [c]: { ...state[c], [rec.id]: { ...rec, u: now() } } };
  save();
  touch();
}

// ---------------- who is using this device ----------------

export function me(): string | null {
  return lsGet(K_ME);
}
export function setMe(id: string) {
  lsSet(K_ME, id);
  emit();
}

// ---------------- actions ----------------

export function saveItem(item: Item) {
  put('items', item);
}
export function deleteItem(id: string) {
  const it = state.items[id];
  if (it) put('items', { ...it, del: true });
}
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Change one payment of a series. Passing undefined for a field removes that change. */
export function changeOne(occ: Pick<Occ, 'key' | 'item' | 'orig'>, patch: Partial<Pick<Override, 'moveTo' | 'amount' | 'skip' | 'paid'>>) {
  const cur = state.overrides[occ.key];
  const base: Override = cur && !cur.del ? { ...cur } : { id: occ.key, item: occ.item.id, date: occ.orig, u: 0 };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === false) delete (base as any)[k];
    else (base as any)[k] = v;
  }
  const empty = base.moveTo === undefined && base.amount === undefined && !base.skip && !base.paid;
  put('overrides', empty ? { ...base, del: true } : { ...base, del: undefined });
}

export function markPaid(occ: Occ, amount: number, on: string) {
  changeOne(occ, { paid: { on, amount, by: me() || '' } });
  if (occ.item.loan) {
    const id = `rep-${occ.key}`;
    // Already entered by hand with "+ Repayment"? Replace that line, so the money is counted once
    // (and un-ticking takes it off again).
    const twin = twinRepayment(state, occ.item.loan, amount, on, id);
    if (twin && !twin.id.startsWith('rep-')) put('repayments', { ...twin, del: true });
    put('repayments', { id, loan: occ.item.loan, date: on, amount, note: occ.item.name, u: 0 });
  }
}
export function unmarkPaid(occ: Occ) {
  changeOne(occ, { paid: undefined });
  const rep = state.repayments[`rep-${occ.key}`];
  if (rep) put('repayments', { ...rep, del: true });
}

export function saveBalance(b: Balance) {
  put('balances', b);
}
export function deleteBalance(id: string) {
  const b = state.balances[id];
  if (b) put('balances', { ...b, del: true });
}
export function saveLoan(l: Loan) {
  put('loans', l);
}
export function saveRepayment(r: Repayment) {
  put('repayments', r);
}
export function deleteRepayment(id: string) {
  const r = state.repayments[id];
  if (r) put('repayments', { ...r, del: true });
}
export function saveGoal(g: Goal) {
  put('goals', g);
}
export function saveSavingsMove(m: SavingsMove) {
  put('savings', m);
}
export function deleteSavingsMove(id: string) {
  const m = state.savings[id];
  if (m) put('savings', { ...m, del: true });
}
export function saveNote(n: Note) {
  put('notes', n);
}
/** Travel & Visas records: save, or mark as deleted. */
export function saveTravel<C extends 'travellers' | 'trips' | 'dayRules' | 'travelSteps' | 'travelNotes'>(c: C, rec: State[C][string]) {
  put(c, rec);
}
export function deleteTravel(c: 'trips' | 'travelSteps' | 'travelNotes', id: string) {
  const r = state[c][id];
  if (r) put(c, { ...r, del: true } as never);
}
export function saveGrocery(x: GroceryItem) {
  put('groceries', x);
}
export function saveGroceryCat(c: GroceryCat) {
  put('groceryCats', c);
}
export function deleteGrocery(id: string) {
  const x = state.groceries[id];
  if (x) put('groceries', { ...x, del: true });
}
export function saveSettings(patch: Partial<Settings>) {
  state = { ...state, settings: { ...state.settings, ...patch, u: now() } };
  save();
  touch();
}

// ---------------- sync ----------------

export type SyncStatus =
  | { kind: 'off' }
  | { kind: 'syncing' }
  | { kind: 'ok'; at: number }
  | { kind: 'offline'; at?: number }
  | { kind: 'error'; message: string; status?: number };

let status: SyncStatus = { kind: 'off' };
const statusListeners = new Set<() => void>();
export function syncStatus(): SyncStatus {
  return status;
}
function setStatus(s: SyncStatus) {
  status = s;
  for (const l of statusListeners) l();
  emit();
}
export function useSyncStatus(): SyncStatus {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const force = () => bump(undefined as never);
  const drawn = status;
  useEffect(() => {
    statusListeners.add(force);
    if (status !== drawn) force();
    return () => void statusListeners.delete(force);
  }, []);
  return status;
}

export function getConn(): Conn | null {
  const raw = lsGet(K_CONN);
  if (!raw) return null;
  try {
    const c = JSON.parse(raw);
    return c.token ? c : null;
  } catch {
    return null;
  }
}
export function setConn(c: Conn | null) {
  lsSet(K_CONN, c ? JSON.stringify(c) : null);
  familyStore = 'unknown';
  setStatus(c ? { kind: 'syncing' } : { kind: 'off' });
  if (c) void syncNow();
}

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync(ms = 1200) {
  if (!getConn()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

let running: Promise<void> | null = null;
let again = false;
export function syncNow(fetcher: typeof fetch = fetch): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce(fetcher);
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

/** The groceries and nothing else: all that is ever written to, or taken from, the store the family can open. */
const groceriesOnly = (s: State): State => ({ ...emptyState(0), groceries: s.groceries, groceryCats: s.groceryCats });

/** One file in step with this device. False: others kept saving in between. */
async function syncFile(conn: Conn, path: string, part: (s: State) => State, text: (s: State) => string, note: string, fetcher: typeof fetch): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const remoteFile = await readFile(conn, path, fetcher);
    const remote = part(remoteFile ? upgrade(JSON.parse(remoteFile.text)) : emptyState(0));
    const mergedState = merge(state, remote);
    if (!sameContent(mergedState, state)) {
      state = mergedState;
      save();
      emit();
    }
    const mine = part(mergedState);
    if (remoteFile && sameContent(mine, remote)) return true;
    const res = await writeFile(conn, path, text(mine), remoteFile?.sha ?? null, `${note} (${todayUK()})`, fetcher);
    if (res !== 'conflict') return true;
  }
  return false;
}
const syncGroceries = (conn: Conn, fetcher: typeof fetch) =>
  syncFile(conn, GROCERY_PATH, groceriesOnly, (s) => JSON.stringify({ v: 1, groceries: s.groceries, groceryCats: s.groceryCats }, null, 1), 'Groceries', fetcher);

/** LifeLine's own key and the groceries store: unknown until tried, and not tried again all day when it cannot see it. */
let familyStore: 'unknown' | 'yes' | 'no' = 'unknown';
export const familyStoreState = () => familyStore;
export function retryFamilyStore(): Promise<void> {
  familyStore = 'unknown';
  return syncNow();
}

async function syncOnce(fetcher: typeof fetch) {
  const conn = getConn();
  if (!conn) return setStatus({ kind: 'off' });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return setStatus({ kind: 'offline', at: status.kind === 'ok' ? status.at : undefined });
  setStatus({ kind: 'syncing' });
  const before = changes;
  try {
    let ok: boolean;
    if (familyPage) ok = await syncGroceries(conn, fetcher);
    else {
      const shared = async () => {
        if (familyStore === 'no') return;
        try {
          await syncGroceries({ ...conn, repo: GROCERY_REPO }, fetcher);
          familyStore = 'yes';
        } catch (e) {
          // the plan itself is fetched and saved all the same, whatever is wrong with the family's copy; only a key that cannot see the store stops the trying
          // without a connection the plan cannot be reached either: try again later instead of waiting twice
          if (e instanceof TypeError || (e as Error)?.name === 'AbortError') throw e;
          if (e instanceof SyncError && [401, 403, 404].includes(e.status)) familyStore = 'no';
        }
      };
      await shared();
      const had = [state.groceries, state.groceryCats];
      const who = state.people[me() || '']?.name || 'someone';
      ok = await syncFile(conn, DATA_PATH, (s) => s, (s) => JSON.stringify(s, null, 1), `Update by ${who}`, fetcher);
      if (state.groceries !== had[0] || state.groceryCats !== had[1]) await shared(); // the plan brought something new: on to the family as well
    }
    if (!ok) return setStatus({ kind: 'error', message: 'Could not save after several tries — will try again shortly.' });
    if (changes === before) {
      // nothing changed here while it was saving; else the next round, already planned, saves that
      dirty = false;
      lsSet(K_DIRTY, null);
    }
    setStatus({ kind: 'ok', at: Date.now() });
  } catch (e) {
    if (e instanceof SyncError) setStatus({ kind: 'error', message: e.message, status: e.status });
    else setStatus({ kind: 'offline', at: status.kind === 'ok' ? status.at : undefined });
  }
}

export function hasUnsaved(): boolean {
  return dirty;
}

/** Keep in step while the app is open: on start, when it comes back to the front, every 30 s, when back online. */
export function startSyncLoop() {
  if (typeof window === 'undefined') return;
  void syncNow();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  window.addEventListener('online', () => void syncNow());
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 30000);
}

// test hook
export function __resetForTests(s: State = emptyState(0)) {
  state = s;
  familyStore = 'unknown';
  dirty = false;
  status = { kind: 'off' };
}
