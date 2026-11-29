import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { supabase } from './supabase';
import { type ThemeName, applyTheme } from './theme';
import type { Account, Category, Data, Profile, Table, Txn, TxnType } from './types';

// One in-memory copy of everything, mirrored to the phone's storage so the app opens instantly
// and works offline. Changes are applied locally first, then sent to Supabase from a queue.

type Op = { table: Table; kind: 'upsert'; row: { id: string } } | { table: Table; kind: 'delete'; id: string };

export type State = {
  auth: 'loading' | 'out' | 'in';
  userId: string | null;
  email: string | null;
  data: Data;
  activeProfileId: string | null;
  outbox: Op[];
  syncing: boolean;
  lastSync: number | null;
  syncError: string | null;
  // Time stamp (from the server) of the newest change this phone has downloaded. The next
  // sync asks only for what changed after it.
  cursor: string | null;
  // When, on this phone's clock, the cursor last moved.
  cursorAt: number | null;
  // False for a minute after the cursor moves: during that time syncs look a little further
  // back, in case another change was being saved at the same moment and arrived late.
  settled: boolean;
  // When everything was last downloaded in full, as a safety net.
  lastFull: number | null;
  // True when the database has not had its "faster sync" update, so every sync downloads all.
  slowSync: boolean;
  // Light or dark colors, remembered on this phone only.
  theme: ThemeName;
  // Current time, so that labels such as "Today" stay right while the app is left open.
  now: number;
};

const EMPTY: Data = { profiles: [], accounts: [], categories: [], transactions: [] };

const COLUMNS: Record<Table, string> = {
  profiles: 'id,name,currency,created_at',
  accounts: 'id,profile_id,name,start_balance,color,sort_order,created_at',
  categories: 'id,profile_id,name,type,color,created_at',
  transactions:
    'id,profile_id,account_id,type,amount,category_id,memo,occurs_at,done_at,created_at',
};
// Parents first, so a queued account is saved before its transactions.
const TABLES: Table[] = ['profiles', 'accounts', 'categories', 'transactions'];

let state: State = {
  auth: 'loading',
  userId: null,
  email: null,
  data: EMPTY,
  activeProfileId: null,
  outbox: [],
  syncing: false,
  lastSync: null,
  syncError: null,
  cursor: null,
  cursorAt: null,
  settled: false,
  lastFull: null,
  slowSync: false,
  theme: 'light',
  now: Date.now(),
};

const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function getState(): State {
  return state;
}

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}

// ---- local storage ---------------------------------------------------------------------------

function kvGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function kvSet(key: string, value: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Storage full or unavailable: the app still works, it just won't open offline.
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!state.userId) return;
    kvSet(
      `pb:cache:${state.userId}`,
      JSON.stringify({
        data: state.data,
        outbox: state.outbox,
        activeProfileId: state.activeProfileId,
        cursor: state.cursor,
        cursorAt: state.cursorAt,
        settled: state.settled,
        lastFull: state.lastFull,
      })
    );
  }, 250);
}

// ---- theme ----------------------------------------------------------------------------------

export function setTheme(theme: ThemeName) {
  applyTheme(theme);
  kvSet('pb:theme', theme);
  set({ theme });
}

// Runs once when the app starts, before the first screen is drawn.
if (kvGet('pb:theme') === 'dark') {
  applyTheme('dark');
  state = { ...state, theme: 'dark' };
}

// ---- ids -------------------------------------------------------------------------------------

export function uuid(): string {
  const b = new Uint8Array(16);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---- applying changes ------------------------------------------------------------------------

function applyOp(data: Data, op: Op): Data {
  if (op.kind === 'upsert') {
    const rows = data[op.table] as { id: string }[];
    const exists = rows.some((r) => r.id === op.row.id);
    const next = exists ? rows.map((r) => (r.id === op.row.id ? op.row : r)) : [...rows, op.row];
    return { ...data, [op.table]: next };
  }
  const id = op.id;
  const next: Data = { ...data, [op.table]: (data[op.table] as { id: string }[]).filter((r) => r.id !== id) };
  // Mirror the database's cascade rules locally.
  if (op.table === 'profiles') {
    next.accounts = next.accounts.filter((r) => r.profile_id !== id);
    next.categories = next.categories.filter((r) => r.profile_id !== id);
    next.transactions = next.transactions.filter((r) => r.profile_id !== id);
  } else if (op.table === 'accounts') {
    next.transactions = next.transactions.filter((r) => r.account_id !== id);
  } else if (op.table === 'categories') {
    next.transactions = next.transactions.map((r) => (r.category_id === id ? { ...r, category_id: null } : r));
  }
  return next;
}

function enqueue(ops: Op[]) {
  let data = state.data;
  for (const op of ops) data = applyOp(data, op);
  set({ data, outbox: [...state.outbox, ...ops], now: Date.now() });
  save();
  scheduleSync(400);
}

export function put<T extends Table>(table: T, row: Data[T][number]) {
  enqueue([{ table, kind: 'upsert', row }]);
}

export function remove(table: Table, id: string) {
  enqueue([{ table, kind: 'delete', id }]);
}

// ---- sync ------------------------------------------------------------------------------------

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSync(ms: number) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void sync(), ms);
}

class RetryLater extends Error {}
// The database is missing a table or column this version of the app uses.
class NeedsSetup extends Error {}

const SETUP_CODES = ['42703', '42P01', 'PGRST204', 'PGRST205'];
const SETUP_MESSAGE =
  'The database needs an update before this version of the app can sync. In Supabase, open SQL Editor and run supabase/schema.sql again.';

// Sorts a failed request into: try again later, database not updated, or a real refusal.
function failure(error: { message: string; code?: string }, status: number): Error {
  if (SETUP_CODES.includes(error.code ?? '')) return new NeedsSetup(error.message);
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return new RetryLater(error.message);
  return new Error(error.message);
}

// Only the columns the database knows are sent; rows kept on the phone can carry extras.
function clean(table: Table, row: { id: string }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const column of COLUMNS[table].split(',')) {
    const value = (row as Record<string, unknown>)[column];
    if (value !== undefined) out[column] = value;
  }
  return out;
}

// Sends the change at the front of the queue and returns how many queued changes it covered.
// New or edited rows of one table go together in a single request, which keeps big jobs
// (such as restoring a backup) fast.
async function sendNext(): Promise<number> {
  const first = state.outbox[0];
  if (first.kind === 'delete') {
    const res = await supabase.from(first.table).delete().eq('id', first.id);
    if (res.error) refuse(res.error, res.status);
    return 1;
  }
  // Rows must have the same set of columns to share a request.
  const shape = (row: Record<string, unknown>) => Object.keys(row).join();
  const rows = new Map<string, Record<string, unknown>>();
  const wanted = shape(clean(first.table, first.row));
  let count = 0;
  for (const op of state.outbox.slice(0, 200)) {
    if (op.kind !== 'upsert' || op.table !== first.table) break;
    const row = clean(op.table, op.row);
    if (shape(row) !== wanted) break;
    // A row changed twice in a row is sent once, in its latest form.
    rows.set(op.row.id, row);
    count++;
  }
  const res = await supabase.from(first.table).upsert([...rows.values()]);
  if (!res.error) return count;
  const problem = failure(res.error, res.status);
  if (problem instanceof RetryLater || problem instanceof NeedsSetup) throw problem;
  if (count === 1) {
    refuse(res.error, res.status);
    return 1;
  }
  // One bad row must not sink the others: send the first alone and carry on from there.
  const single = await supabase.from(first.table).upsert(clean(first.table, first.row));
  if (single.error) refuse(single.error, single.status);
  return 1;
}

// Decides what to do with a change the server did not accept.
function refuse(error: { message: string; code?: string }, status: number) {
  const problem = failure(error, status);
  // No connection, expired login, or a database that still needs its update: keep the change.
  if (problem instanceof RetryLater || problem instanceof NeedsSetup) throw problem;
  // The server refused this change for good; drop it so the queue doesn't get stuck.
  set({ syncError: `A change could not be saved: ${error.message}` });
}

type Stamped = { id: string; updated_at?: string };
type Deletion = { table_name: string; row_id: string; deleted_at: string };

// Reads every matching row, a thousand at a time.
async function fetchPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status: number }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error, status } = await page(from, from + 999);
    if (error) throw failure(error, status);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

// Rows of one table. With `since`, only those added or changed after that moment.
function fetchRows(table: Table, since: string | null, stamped: boolean): Promise<Stamped[]> {
  return fetchPages<Stamped>((from, to) => {
    let query = supabase.from(table).select(stamped ? `${COLUMNS[table]},updated_at` : COLUMNS[table]);
    if (since) query = query.gt('updated_at', since);
    return query.order('created_at').order('id').range(from, to);
  });
}

function normalize(tables: Stamped[][]): Data {
  const [profiles, accounts, categories, transactions] = tables;
  return {
    profiles,
    accounts: (accounts as Account[]).map((a) => ({ ...a, start_balance: Number(a.start_balance) })),
    categories,
    transactions: (transactions as Txn[]).map((t) => ({ ...t, amount: Number(t.amount) })),
  } as Data;
}

const time = (stamp: string | null | undefined) => (stamp ? Date.parse(stamp) : 0);

// The later of two server time stamps. They can differ by less than a millisecond, which
// Date cannot tell apart, so equal milliseconds are settled by comparing the text.
function later(a: string | null, b: string | null | undefined): string | null {
  if (!b) return a;
  if (!a) return b;
  const ta = time(a);
  const tb = time(b);
  return tb > ta || (tb === ta && b > a) ? b : a;
}

const OVERLAP = 60 * 1000;
const FULL_EVERY = 24 * 60 * 60 * 1000;

type Pulled = Pick<State, 'data' | 'cursor' | 'cursorAt' | 'settled' | 'lastFull' | 'slowSync'>;

// Brings this phone up to date. Normally downloads only what changed since the last sync;
// `full` (and the first sync, and once a day) downloads everything.
async function pull(full: boolean): Promise<Pulled> {
  // A full sync also re-checks whether the database has had its update in the meantime.
  if (!state.slowSync || full) {
    try {
      return await pullChanges(full || state.cursor == null);
    } catch (e) {
      // The database has no "faster sync" update yet: fall back to downloading everything.
      if (!(e instanceof NeedsSetup)) throw e;
    }
  }
  const data = normalize(await Promise.all(TABLES.map((t) => fetchRows(t, null, false))));
  return { data, cursor: null, cursorAt: null, settled: false, lastFull: Date.now(), slowSync: true };
}

async function pullChanges(full: boolean): Promise<Pulled> {
  // Normally: everything after the cursor. For a minute after the cursor moved: from one
  // minute before it, so a change that was still being saved at that moment is not missed.
  // Reading a change twice does no harm.
  const since = full
    ? null
    : state.settled
      ? state.cursor
      : new Date(time(state.cursor) - OVERLAP).toISOString();
  const deletionsQuery = fetchPages<Deletion>((from, to) => {
    let query = supabase.from('deletions').select('table_name,row_id,deleted_at');
    // A full download needs no deletion notes; one row is read just to check the table exists.
    query = since ? query.gt('deleted_at', since) : query.limit(1);
    return query.order('id').range(from, since ? to : 0);
  });
  const [deletions, ...tables] = await Promise.all([deletionsQuery, ...TABLES.map((t) => fetchRows(t, since, true))]);
  const fresh = normalize(tables as Stamped[][]);

  let cursor = state.cursor;
  for (const rows of tables as Stamped[][]) for (const row of rows) cursor = later(cursor, row.updated_at);
  for (const d of deletions as Deletion[]) cursor = later(cursor, d.deleted_at);
  const now = Date.now();
  const moved = cursor !== state.cursor;
  const position = {
    cursor,
    cursorAt: moved ? now : state.cursorAt,
    // Settled once a look-back sync has run a full minute after the cursor last moved.
    settled: !moved && (state.settled || (since != null && now - (state.cursorAt ?? now) >= OVERLAP)),
  };

  if (since == null) return { data: fresh, ...position, lastFull: now, slowSync: false };

  // Lay the changed rows over what this phone already has.
  let data = state.data;
  for (const table of TABLES) {
    const changed = fresh[table] as Stamped[];
    if (changed.length === 0) continue;
    const byId = new Map((data[table] as Stamped[]).map((r) => [r.id, r]));
    for (const row of changed) byId.set(row.id, row);
    data = { ...data, [table]: [...byId.values()] };
  }
  // Then remove what was deleted elsewhere, unless the row was brought back afterwards
  // (for example by restoring a backup).
  for (const d of deletions as Deletion[]) {
    const table = d.table_name as Table;
    if (!TABLES.includes(table)) continue;
    const row = (data[table] as Stamped[]).find((r) => r.id === d.row_id);
    if (row && time(row.updated_at) <= time(d.deleted_at)) data = applyOp(data, { table, kind: 'delete', id: d.row_id });
  }
  return { data, ...position, lastFull: state.lastFull, slowSync: false };
}

// Resolves when a sync has finished, including one that was already running.
// `full` downloads everything again instead of only the latest changes.
export async function sync(options: { full?: boolean } = {}) {
  if (state.auth !== 'in') return;
  if (state.syncing) {
    await new Promise<void>((resolve) => {
      const stop = subscribe(() => {
        if (!state.syncing) {
          stop();
          resolve();
        }
      });
    });
    return;
  }
  const userId = state.userId;
  set({ syncing: true });
  try {
    while (state.outbox.length > 0) {
      const sent = await sendNext();
      set({ outbox: state.outbox.slice(sent) });
      save();
    }
    const due = state.lastFull == null || Date.now() - state.lastFull > FULL_EVERY;
    const pulled = await pull(Boolean(options.full) || due);
    if (state.userId !== userId) return;
    let data = pulled.data;
    // Changes made while we were downloading are still queued; keep them visible.
    for (const op of state.outbox) data = applyOp(data, op);
    set({ ...pulled, data, lastSync: Date.now(), syncError: null });
    ensureProfile();
    save();
  } catch (e) {
    if (e instanceof NeedsSetup) set({ syncError: SETUP_MESSAGE });
    else if (e instanceof RetryLater) set({ syncError: 'Could not reach the server. Check the internet connection.' });
    else set({ syncError: `Sync failed: ${String((e as Error)?.message ?? e)}` });
  } finally {
    set({ syncing: false });
    if (state.outbox.length > 0) scheduleSync(state.syncError ? 15000 : 0);
  }
}

// ---- profiles --------------------------------------------------------------------------------

const DEFAULT_CATEGORIES: { name: string; type: TxnType; color: string }[] = [
  { name: 'Food', type: 'expense', color: '#EA580C' },
  { name: 'Transport', type: 'expense', color: '#2563EB' },
  { name: 'Shopping', type: 'expense', color: '#DB2777' },
  { name: 'Bills', type: 'expense', color: '#D97706' },
  { name: 'Health', type: 'expense', color: '#0891B2' },
  { name: 'Other', type: 'expense', color: '#6B7280' },
  { name: 'Salary', type: 'income', color: '#0F7B5F' },
  { name: 'Business', type: 'income', color: '#65A30D' },
  { name: 'Other', type: 'income', color: '#6B7280' },
];

export function createProfile(name: string, currency = 'INR'): string {
  const now = new Date().toISOString();
  const profile: Profile = { id: uuid(), name, currency, created_at: now };
  const ops: Op[] = [{ table: 'profiles', kind: 'upsert', row: profile }];
  const account: Account = {
    id: uuid(),
    profile_id: profile.id,
    name: 'Cash',
    start_balance: 0,
    color: '#7C3AED',
    sort_order: 0,
    created_at: now,
  };
  ops.push({ table: 'accounts', kind: 'upsert', row: account });
  for (const c of DEFAULT_CATEGORIES) {
    const row: Category = { id: uuid(), profile_id: profile.id, created_at: now, ...c };
    ops.push({ table: 'categories', kind: 'upsert', row });
  }
  enqueue(ops);
  setActiveProfile(profile.id);
  return profile.id;
}

export function setActiveProfile(id: string) {
  set({ activeProfileId: id });
  save();
}

// Called after a successful download: guarantees there is a profile and that one is selected.
function ensureProfile() {
  const { profiles } = state.data;
  if (profiles.length === 0) {
    createProfile('Personal');
  } else if (!profiles.some((p) => p.id === state.activeProfileId)) {
    set({ activeProfileId: profiles[0].id });
  }
}

// ---- accounts ----------------------------------------------------------------------------------

// Saves a new order for the accounts list. `ids` is every account of the profile, top to bottom.
export function reorderAccounts(ids: string[]) {
  const ops: Op[] = [];
  ids.forEach((id, index) => {
    const account = state.data.accounts.find((a) => a.id === id);
    if (account && account.sort_order !== index) {
      const row: Account = { ...account, sort_order: index };
      ops.push({ table: 'accounts', kind: 'upsert', row });
    }
  });
  if (ops.length > 0) enqueue(ops);
}

// ---- backup ---------------------------------------------------------------------------------

export type Backup = { app: 'PaisaBook'; kind: 'backup'; version: 1; created_at: string; email: string | null; data: Data };

// Everything of this login (all profiles), as one object that can be saved to a file.
export function makeBackup(): Backup {
  return {
    app: 'PaisaBook',
    kind: 'backup',
    version: 1,
    created_at: new Date().toISOString(),
    email: state.email,
    data: state.data,
  };
}

// Checks that a file's contents really are a PaisaBook backup. Returns null when they are not.
export function readBackup(text: string): Backup | null {
  try {
    const b = JSON.parse(text) as Backup;
    const ok =
      b?.app === 'PaisaBook' &&
      b.kind === 'backup' &&
      TABLES.every((t) => Array.isArray(b.data?.[t]) && b.data[t].every((r) => typeof r?.id === 'string'));
    return ok ? b : null;
  } catch {
    return null;
  }
}

// Puts back everything in the backup. Entries that still exist are returned to how they were
// in the backup; entries made after the backup are left alone. Nothing is deleted.
export function restoreBackup(backup: Backup): number {
  const ops: Op[] = [];
  for (const table of TABLES) {
    for (const row of backup.data[table] as { id: string }[]) {
      ops.push({ table, kind: 'upsert', row: clean(table, row) as { id: string } });
    }
  }
  if (ops.length > 0) enqueue(ops);
  return ops.length;
}

// ---- auth ------------------------------------------------------------------------------------

function signedIn(userId: string, email: string | null) {
  if (state.userId === userId && state.auth === 'in') return;
  let cached: Partial<Pick<State, 'data' | 'outbox' | 'activeProfileId' | 'cursor' | 'cursorAt' | 'settled' | 'lastFull'>> = {};
  try {
    cached = JSON.parse(kvGet(`pb:cache:${userId}`) ?? '{}');
  } catch {
    // Unreadable cache: start empty and download again.
  }
  set({
    auth: 'in',
    userId,
    email,
    data: { ...EMPTY, ...cached.data },
    outbox: cached.outbox ?? [],
    activeProfileId: cached.activeProfileId ?? null,
    // Older versions of the app stored the cursor as a number; start afresh from those.
    cursor: typeof cached.cursor === 'string' ? cached.cursor : null,
    cursorAt: cached.cursorAt ?? null,
    settled: cached.settled ?? false,
    lastFull: cached.lastFull ?? null,
    lastSync: null,
    syncError: null,
  });
  void sync();
}

function signedOut() {
  set({ auth: 'out', userId: null, email: null, data: EMPTY, outbox: [], activeProfileId: null, cursor: null, cursorAt: null, settled: false, lastFull: null });
}

let started = false;

export function startStore() {
  if (started) return;
  started = true;

  supabase.auth.getSession().then(({ data }) => {
    const user = data.session?.user;
    if (user) signedIn(user.id, user.email ?? null);
    else signedOut();
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    // Deferred: Supabase must not be called from inside this callback.
    setTimeout(() => {
      const user = session?.user;
      if (user) signedIn(user.id, user.email ?? null);
      else signedOut();
    }, 0);
  });

  AppState.addEventListener('change', (s) => {
    if (s === 'active') {
      set({ now: Date.now() });
      supabase.auth.startAutoRefresh();
      void sync();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
  setInterval(() => {
    if (AppState.currentState === 'active') void sync();
  }, 60000);
  setInterval(() => {
    if (AppState.currentState === 'active') set({ now: Date.now() });
  }, 15000);
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => void sync());
  }
}

export async function signOut() {
  await supabase.auth.signOut();
}

// ---- derived data ----------------------------------------------------------------------------

export type ProfileData = {
  profile: Profile | null;
  currency: string;
  accounts: Account[];
  categories: Category[];
  txns: Txn[];
};

let memo: { data: Data; id: string | null; value: ProfileData } | null = null;

function profileData(data: Data, id: string | null): ProfileData {
  if (memo && memo.data === data && memo.id === id) return memo.value;
  const profile = data.profiles.find((p) => p.id === id) ?? null;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const time = (t: Txn) => new Date(t.occurs_at).getTime();
  const value: ProfileData = {
    profile,
    currency: profile?.currency ?? 'INR',
    // In the order the user arranged them; accounts never moved keep the order they were made in.
    accounts: data.accounts
      .filter((r) => r.profile_id === id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.created_at.localeCompare(b.created_at)),
    categories: data.categories.filter((r) => r.profile_id === id).sort(byName),
    // Newest first.
    txns: data.transactions.filter((r) => r.profile_id === id).sort((a, b) => time(b) - time(a)),
  };
  memo = { data, id, value };
  return value;
}

// Everything that belongs to the profile currently selected on this phone.
export function useProfileData(): ProfileData {
  const s = useStore();
  return profileData(s.data, s.activeProfileId);
}

// Current time, refreshed every few seconds and after every change.
export function useNow(): number {
  return useStore().now;
}

export function signed(t: Txn): number {
  return t.type === 'income' ? t.amount : -t.amount;
}
