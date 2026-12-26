import {
  createJSONStorage,
  type PersistStorage,
  type StateStorage,
  type StorageValue,
} from 'zustand/middleware';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { logger } from '../utils/logger';

// Provides a JSON storage implementation that falls back to in-memory storage
// when localStorage is unavailable (SSR/tests). Prevents persist() from throwing.
const createMemoryStorage = (): StateStorage => {
  const store = new Map<string, string>();
  return {
    getItem: (name) => store.get(name) ?? null,
    setItem: (name, value) => {
      store.set(name, value);
    },
    removeItem: (name) => {
      store.delete(name);
    },
  };
};

const createMemoryPersistStorage = (): PersistStorage<unknown> => {
  const store = new Map<string, StorageValue<unknown>>();
  return {
    getItem: (name) => store.get(name) ?? null,
    setItem: (name, value) => {
      store.set(name, value);
    },
    removeItem: (name) => {
      store.delete(name);
    },
  };
};

function isTestEnvironment(): boolean {
  return (
    typeof process !== 'undefined' &&
    (process.env?.NODE_ENV === 'test' || process.env?.VITEST === 'true')
  );
}

function resolveLocalStorage(): StateStorage | undefined {
  try {
    // Reading window.localStorage itself throws in sandboxed iframes and some
    // blocked-storage/private contexts.
    const candidate =
      typeof window !== 'undefined'
        ? (window.localStorage as Partial<StateStorage> | undefined)
        : undefined;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate as StateStorage;
    }
  } catch {
    // Fall through to in-memory storage.
  }
  return undefined;
}

let warnedWriteFailure = false;

function warnWriteFailure(error: unknown): void {
  if (!warnedWriteFailure) {
    warnedWriteFailure = true;
    logger.warn('[storage] Persisting state failed; continuing without saving.', error);
  }
}

// Persisted stores write synchronously inside set(), including on the 2 Hz
// simulation tick, so a QuotaExceededError must never escape: it would abort
// the rest of the tick. Failures are logged once per session.
const createGuardedStorage = (base: StateStorage): StateStorage => ({
  getItem: (name) => {
    try {
      return base.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      return base.setItem(name, value);
    } catch (error) {
      warnWriteFailure(error);
    }
  },
  removeItem: (name) => {
    try {
      return base.removeItem(name);
    } catch {
      // Ignore: nothing to clean up if storage is unavailable.
    }
  },
});

// Guards JSON.parse / JSON.stringify in Zustand's createJSONStorage as well as
// the underlying StateStorage, so corrupt localStorage entries or unserializable
// values never throw during hydration or on the 2 Hz simulation tick.
export function createSafeJSONPersistStorage(base: StateStorage): PersistStorage<unknown> {
  const jsonStorage = createJSONStorage(() => createGuardedStorage(base));
  if (!jsonStorage) return createMemoryPersistStorage();
  return {
    getItem: (name) => {
      try {
        return jsonStorage.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        return jsonStorage.setItem(name, value);
      } catch (error) {
        warnWriteFailure(error);
      }
    },
    removeItem: (name) => {
      try {
        return jsonStorage.removeItem(name);
      } catch {
        // Ignore: nothing to clean up if storage is unavailable.
      }
    },
  };
}

/** The plant's saved record (utils/physicalSession.ts). */
export const PHYSICAL_SESSION_KEY = 'millos-physical-session';
/**
 * A whole game out of the way of another (utils/gameCopy.ts storedGame), by the
 * player's own press. The next ones are numbered from 2 (setAsideKeyFor).
 */
export const SET_ASIDE_KEY = 'millos-physical-session-set-aside';
/** The whole game as it stood at the last shift's close (utils/gameCopy.ts). */
export const PREVIOUS_SAVE_KEY = 'millos-previous-save';
/** Undo information for an explicit swap or an autosave, only while writes are in flight. */
export const LOADING_UNDO_KEY = 'millos-loading-undo';
/** Stands in the plant's record while the game it belongs to is taken away. */
const GAME_GOING = '{"going":true}';

// A different tab took the physical shift. Its companion saves must not be
// overwritten by this tab's tick; personal display and audio settings still work.
// Every record of a game but the plant's is here, in gameRecordKeys' order (pinned by
// gameCopy.test.ts).
export const SHIFT_COMPANION_KEYS: ReadonlySet<string> = new Set([
  'millos-autonomous-simulation',
  'millos-autonomous-operations',
  'millos-chronicle',
  'millos-safety',
  'millos-workplace-laboratory',
  'millos-autonomous-datalinks',
  'millos-kept-chronicles',
  'millos-workplace-demo-preference',
  'millos-autonomous-narration',
  'millos-scada-setpoints',
  'millos-scada-dispositions',
]);

type RecordStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const setAsideKey = (n: number): string => (n === 1 ? SET_ASIDE_KEY : `${SET_ASIDE_KEY}-${n}`);

/**
 * The key to set `record` aside under: the first one that is free, or that holds
 * this record already. Working if no save set aside is ever written over by another.
 */
export function setAsideKeyFor(storage: Pick<Storage, 'getItem'>, record: string): string {
  for (let n = 1; ; n++) {
    const held = storage.getItem(setAsideKey(n));
    if (held === null || held === record) return setAsideKey(n);
  }
}

const setAsideNumber = (key: string): number =>
  key === SET_ASIDE_KEY ? 1 : Number(key.slice(SET_ASIDE_KEY.length + 1));
const isSetAsideKey = (key: string): boolean => {
  const n = setAsideNumber(key);
  return Number.isInteger(n) && key === setAsideKey(n);
};

/** The keys that hold a save set aside, the first one first. */
export function setAsideKeys(storage: Pick<Storage, 'key' | 'length'>): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i) ?? '');
  return keys.filter(isSetAsideKey).sort((a, b) => setAsideNumber(a) - setAsideNumber(b));
}

/** Every record of one game, the plant's first (gameCopy.ts gameRecordKeys; pinned by its test). */
const gameKeys = (): string[] => [PHYSICAL_SESSION_KEY, ...SHIFT_COMPANION_KEYS];

/** The browser has no room left for the write. */
export function isQuotaError(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function putRecord(storage: RecordStorage, key: string, value: string | null): void {
  if (value === null) storage.removeItem(key);
  else if (storage.getItem(key) !== value) storage.setItem(key, value);
}

/** A stored game's records as the browser held them (gameCopy.ts storedGame); null for any other text. */
function recordsOf(text: string | null): [string, string | null][] | null {
  try {
    const { records } = JSON.parse(text ?? '') as { records: Record<string, unknown> };
    return gameKeys().map((key) => {
      const value = records[key] ?? null;
      return [key, value === null || typeof value === 'string' ? value : JSON.stringify(value)];
    });
  } catch {
    return null;
  }
}

/** Two 32-bit lanes over the text (cyrb53's mixing). It finds damage, not forgery. */
export function textChecksum(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}

interface UndoMarker {
  aside?: unknown;
  made?: unknown;
  autosave?: unknown;
  before?: unknown;
}

function readMarker(text: string): UndoMarker {
  try {
    return (JSON.parse(text) ?? {}) as UndoMarker;
  } catch {
    return {};
  }
}

const plantId = (text: string | null) => (text === null ? null : textChecksum(text));

/** The plant is written last. While it still has its old value, undo the
 * companion writes, newest first so that even a full browser can take them back.
 * After the plant changes (including a takeover), leave the new game alone. */
function undoAutosave(storage: RecordStorage, marker: string, undo: UndoMarker): boolean {
  if (plantId(storage.getItem(PHYSICAL_SESSION_KEY)) === undo.autosave) {
    if (!Array.isArray(undo.before)) return false;
    for (const entry of undo.before.reverse()) {
      if (
        !Array.isArray(entry) ||
        !SHIFT_COMPANION_KEYS.has(entry[0]) ||
        !(entry[1] === null || typeof entry[1] === 'string')
      )
        return false;
      if (storage.getItem(LOADING_UNDO_KEY) !== marker) return false;
      putRecord(storage, entry[0], entry[1]);
    }
  }
  if (storage.getItem(LOADING_UNDO_KEY) !== marker) return false;
  storage.removeItem(LOADING_UNDO_KEY);
  return true;
}

/**
 * Set the last good save aside, once the game it belongs to is out of the way:
 * the next shift to close would write over it, and it may be the only copy of
 * that game any build can read. The copy is written before its place is given up,
 * so a page that dies here loses nothing; only a browser without room for both
 * has to do it the other way round.
 */
export function setPreviousAside(
  storage: Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>
): void {
  const previous = storage.getItem(PREVIOUS_SAVE_KEY);
  if (previous === null || !storage.removeItem) return;
  const key = setAsideKeyFor(storage, previous);
  try {
    storage.setItem(key, previous);
    storage.removeItem(PREVIOUS_SAVE_KEY);
    return;
  } catch {
    // No room for both.
  }
  storage.removeItem(PREVIOUS_SAVE_KEY);
  try {
    storage.setItem(key, previous);
  } catch (error) {
    logger.warn('[storage] the previous save stays in its place:', error);
    storage.setItem(PREVIOUS_SAVE_KEY, previous);
  }
}

/**
 * Take the game this browser holds away, and set its last good save aside. One
 * write over the plant's record, which is shorter and so fits a full storage,
 * settles that all of it goes: a page that dies after it leaves the rest to the
 * next load (undoUnfinishedLoad).
 * Working if no page that dies on the way leaves half a game behind.
 */
export function takeGameAway(storage: RecordStorage): void {
  if (storage.getItem(PHYSICAL_SESSION_KEY) !== null)
    storage.setItem(PHYSICAL_SESSION_KEY, GAME_GOING);
  for (const key of SHIFT_COMPANION_KEYS) storage.removeItem(key);
  setPreviousAside(storage);
  storage.removeItem(PHYSICAL_SESSION_KEY);
}

/**
 * Put back the game another was taking the place of when it stopped part way:
 * the storage filled up, or the page went. A game being taken away goes. True
 * when there is nothing left to do; false keeps the marker, so the next load of
 * the page finishes the job. `own` is the marker of the caller's own attempt,
 * which another tab's save may have cleared meanwhile (physicalSession.ts).
 */
export function undoUnfinishedLoad(storage: RecordStorage, own?: string): boolean {
  try {
    if (storage.getItem(PHYSICAL_SESSION_KEY) === GAME_GOING) takeGameAway(storage);
    const marker = own ?? storage.getItem(LOADING_UNDO_KEY);
    if (marker === null) return true;
    const undo = readMarker(marker);
    if (undo.autosave !== undefined) return undoAutosave(storage, marker, undo);
    const { aside, made } = undo;
    const key = typeof aside === 'string' && isSetAsideKey(aside) ? aside : null;
    const old = key === null ? null : recordsOf(storage.getItem(key));
    if (key !== null && old) {
      // Newest write first: each step is then a state the browser already held,
      // so a full storage cannot refuse it.
      for (const [name, value] of old.reverse()) putRecord(storage, name, value);
      // It is the game in its place again, not one set aside.
      if (made === true) storage.removeItem(key);
    }
    storage.removeItem(LOADING_UNDO_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Put a whole game in the place of the one this browser holds, or change
 * nothing: `records` has every record of a game, null for one it has none of.
 * `old` is the game in place now as one text (gameCopy.ts storedGame). It goes
 * under a set-aside key first, where an unfinished swap is undone from, and
 * stays there when `keep` says so. Throws when nothing was changed; the caller
 * stops the page's own saves and reloads once it returns.
 * Working if a storage that throws at any write leaves every old record as it was.
 */
export function replaceGame(
  storage: RecordStorage,
  old: string,
  records: ReadonlyMap<string, string | null>,
  keep: boolean
): void {
  const aside = setAsideKeyFor(storage, old);
  const made = storage.getItem(aside) === null;
  const marker = JSON.stringify({ aside, made });
  try {
    storage.setItem(LOADING_UNDO_KEY, marker);
    if (made) storage.setItem(aside, old);
    for (const [key, value] of records) putRecord(storage, key, value);
    // Another tab can write between two of these; a set it changed is not ours.
    for (const [key, value] of records)
      if (storage.getItem(key) !== value) throw new Error(`Record changed while loading: ${key}`);
    storage.removeItem(LOADING_UNDO_KEY);
  } catch (error) {
    undoUnfinishedLoad(storage, marker);
    throw error;
  }
  if (made && !keep)
    try {
      storage.removeItem(aside);
    } catch {
      // The other game is in place; the old one stays set aside.
    }
}

const local = isTestEnvironment() ? undefined : resolveLocalStorage();
// Recovery precedes all hydration. If it cannot finish, leave the marker for
// another reload and use memory for this page, including its physical session.
export const recoveryBlocked = !!local && !undoUnfinishedLoad(local as RecordStorage);
const browserStorage = recoveryBlocked ? undefined : local;

const baseJSONStorage: PersistStorage<unknown> = isTestEnvironment()
  ? createMemoryPersistStorage()
  : createSafeJSONPersistStorage(browserStorage ?? createMemoryStorage());

let persistenceSuspended = recoveryBlocked;
let shiftReadOnly = false;

// One game, one moment. The plant is saved every few seconds, and the other
// records of its game wait here to go into the browser with it. Written at every
// change, they ran ahead of it: a page that died left a Chronicle beside a mill
// from before it, and a page the Back button brought back to life wrote its old
// one over a newer game. It starts before any store reads its record, so nothing
// a later version wrote is written over before physicalSession.ts has seen it.
// While writes are held back the newest of each still waits, and goes in if they
// start again. A benchmark saves no plant, and its records go straight in.
// Working if the browser never holds two records of a game from two moments.
const waiting =
  browserStorage && !isBenchmarkRuntime() ? new Map<string, StorageValue<unknown> | null>() : null;

/** Keep a failed tick's staged records out of the next successful autosave. */
export function checkpointWaitingRecords(): () => void {
  if (!waiting) return () => {};
  const target = waiting;
  const saved = new Map(target);
  return () => {
    target.clear();
    for (const [name, value] of saved) target.set(name, value);
  };
}

// The same records as this page last read or wrote them. A tab left open on a build
// published up to December 2026 writes its Chronicle by itself, beside a plant that
// is this page's.
const ours = new Map<string, string | null>();
if (waiting)
  try {
    for (const key of SHIFT_COMPANION_KEYS)
      ours.set(key, (browserStorage as RecordStorage).getItem(key));
  } catch {
    // A storage that cannot be read takes no save either.
  }

/** Whether a record that waits holds anything this page has not yet read or written. */
export const hasNewRecords = (): boolean =>
  [...(waiting ?? [])].some(
    ([name, value]) => (value && JSON.stringify(value)) !== (ours.get(name) ?? null)
  );

/**
 * Journal just the changed companions, never a second plant. The existing keys
 * remain readable by earlier builds. The single plant write commits the group.
 */
export function writeWaitingRecords(
  storage: Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>,
  previous: string | null,
  plant: string
): void {
  if (!waiting || !storage.removeItem) {
    if (storage.getItem(PHYSICAL_SESSION_KEY) !== previous)
      throw new Error('Game changed during autosave');
    storage.setItem(PHYSICAL_SESSION_KEY, plant);
    return;
  }
  const browser = storage as RecordStorage;
  const records = new Map(ours);
  for (const [name, value] of waiting) records.set(name, value && JSON.stringify(value));
  const before: [string, string | null][] = [];
  for (const [name, text] of records) {
    const old = storage.getItem(name);
    if (old !== text) before.push([name, old]);
  }
  const pending = storage.getItem(LOADING_UNDO_KEY);
  if (pending !== null) {
    // A swap that got no further than setting aside this very game may
    // yield to it. Never supersede a partial swap or another writer's journal.
    const { aside } = readMarker(pending);
    const old =
      typeof aside === 'string' && isSetAsideKey(aside) && recordsOf(storage.getItem(aside));
    if (!old || !old.every(([key, value]) => storage.getItem(key) === value))
      throw new Error('Game replacement in progress');
  }
  const marker = before.length
    ? JSON.stringify({ autosave: plantId(previous), before, target: plantId(plant) })
    : null;
  const check = (expected: string | null) => {
    if (
      storage.getItem(LOADING_UNDO_KEY) !== expected ||
      storage.getItem(PHYSICAL_SESSION_KEY) !== previous
    )
      throw new Error('Game changed during autosave');
  };
  check(pending);
  if (marker !== null) storage.setItem(LOADING_UNDO_KEY, marker);
  try {
    for (const [name] of before) {
      check(marker);
      putRecord(browser, name, records.get(name)!);
    }
    for (const [name, text] of records)
      if (storage.getItem(name) !== text) throw new Error('Companion changed during autosave');
    check(marker ?? pending);
    storage.setItem(PHYSICAL_SESSION_KEY, plant);
    if (
      storage.getItem(PHYSICAL_SESSION_KEY) !== plant ||
      storage.getItem(LOADING_UNDO_KEY) !== (marker ?? pending)
    )
      throw new Error('Game changed at autosave commit');
    if (marker !== null || pending !== null) storage.removeItem(LOADING_UNDO_KEY);
  } catch (error) {
    if (
      marker !== null &&
      storage.getItem(LOADING_UNDO_KEY) === marker &&
      !undoUnfinishedLoad(browser, marker)
    )
      throw new Error('Autosave recovery pending');
    throw error;
  }
  for (const [name, text] of records) ours.set(name, text);
  waiting.clear();
}

/** A record this page could not read goes with its next save, or gives way to what is in its place by then. */
export function giveUpRecord(name: string): void {
  if (waiting && !waiting.has(name)) waiting.set(name, null);
}

export function suspendShiftWrites(): () => void {
  shiftReadOnly = true;
  return () => {
    shiftReadOnly = false;
  };
}

export function shiftWritesBlocked(): boolean {
  return persistenceSuspended || shiftReadOnly;
}

// Reset Simulation clears every millos-* key and reloads, but the old document
// keeps ticking until the navigation commits, and each tick's set() would write
// the pre-reset orders and clock straight back. Every persist() store shares
// this storage, so one flag stops them all. Working if: after
// suspendPersistence(), no persisted store writes for the rest of the page's
// life (reads and removals still work).
export function suspendPersistence(): void {
  persistenceSuspended = true;
}

export const safeJSONStorage: PersistStorage<unknown> = {
  getItem: (name) => {
    const value = waiting?.get(name);
    return value === undefined ? baseJSONStorage.getItem(name) : value;
  },
  setItem: (name, value) => {
    if (persistenceSuspended) return;
    if (!SHIFT_COMPANION_KEYS.has(name)) return baseJSONStorage.setItem(name, value);
    if (waiting) waiting.set(name, value);
    else if (!shiftReadOnly) return baseJSONStorage.setItem(name, value);
  },
  removeItem: (name) => {
    if (!SHIFT_COMPANION_KEYS.has(name)) return baseJSONStorage.removeItem(name);
    if (waiting) waiting.set(name, null);
    else if (!shiftReadOnly) return baseJSONStorage.removeItem(name);
  },
};
