/**
 * One whole game as one piece of text: the plant's record and every record that
 * goes with it. The same text is the file 'Save a copy' downloads, the previous
 * good save the browser keeps (PREVIOUS_SAVE_KEY) and a game set aside.
 *
 * The text names its format, version and build and ends with a checksum of
 * everything before it, so a cut-off or edited copy is refused. A copy that is
 * whole is still read, record by record, by the reader that guards that record
 * on a reload, before anything is written: those readers replace what they
 * cannot read with a blank, so a record that comes out blank is a refusal here.
 *
 * GAME_RECORDS is a list, never a sweep of millos-* keys: keys to a provider,
 * AI settings, graphics, sound, language and anything about the device stay out.
 * gameCopy.test.ts fails on a saved store that is on neither of its lists.
 */
import {
  PHYSICAL_SESSION_KEY,
  PREVIOUS_SAVE_KEY,
  isQuotaError,
  replaceGame,
  safeJSONStorage,
  suspendPersistence,
  textChecksum,
  undoUnfinishedLoad,
} from '../stores/storage';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useSafetyStore } from '../stores/safetyStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import { useKnowledgeStore } from '../stores/knowledgeStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { CURRENT_RELEASE_VERSION } from '../config/releaseVersions';
import { APP_BUILD_ID } from './serviceWorkerRegistration';
import { logger } from './logger';
import type { PlantClock } from './timeFormatting';

export const GAME_COPY_FORMAT = 'millos-game-copy';
const GAME_COPY_FORMAT_VERSION = 1;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const listLength = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** The part of zustand's persist API a copy uses. */
interface SavedStore {
  getState: () => unknown;
  getInitialState: () => unknown;
  persist: {
    getOptions: () => {
      version?: number;
      partialize?: (state: never) => unknown;
      migrate?: (state: unknown, version: number) => unknown;
      merge?: (state: unknown, current: never) => unknown;
    };
  };
}

interface GameRecord {
  key: string;
  store: SavedStore;
  /** True when the store's own reader kept what the record held. */
  kept: (saved: Json, read: Json) => boolean;
}

/** The saved stores of a game besides the plant. A function: the stores import each other. */
const gameRecords = (): GameRecord[] => [
  {
    key: 'millos-autonomous-simulation',
    store: useGameSimulationStore as unknown as SavedStore,
    // The reader wraps the hour into a day, which can move its last digits.
    kept: (saved, read) =>
      saved.gameDay === read.gameDay &&
      Math.abs(Number(saved.gameTime) - Number(read.gameTime)) < 1e-6,
  },
  {
    key: 'millos-autonomous-operations',
    store: useOperationsCampaignStore as unknown as SavedStore,
    kept: (saved, read) =>
      Array.isArray(saved.orders) &&
      saved.orders.length === listLength(read.orders) &&
      saved.elapsedMinutes === read.elapsedMinutes &&
      saved.sequence === read.sequence &&
      isRecord(saved.economics) &&
      isRecord(read.economics) &&
      saved.economics.revenue === read.economics.revenue,
  },
  {
    key: 'millos-chronicle',
    store: useChronicleStore as unknown as SavedStore,
    kept: (saved, read) =>
      isRecord(saved.chronicle) &&
      isRecord(read.chronicle) &&
      saved.chronicle.status === read.chronicle.status &&
      saved.chronicle.shift === read.chronicle.shift,
  },
  {
    key: 'millos-safety',
    store: useSafetyStore as unknown as SavedStore,
    kept: (saved) => isRecord(saved.safetyConfig) && Array.isArray(saved.speedZones),
  },
  {
    key: 'millos-workplace-laboratory',
    store: useWorkplaceStore as unknown as SavedStore,
    kept: (saved, read) =>
      isRecord(saved.workplace) &&
      isRecord(read.workplace) &&
      isRecord(saved.workplace.campaign) === isRecord(read.workplace.campaign) &&
      isRecord(saved.workplace.improvement) === isRecord(read.workplace.improvement) &&
      listLength(saved.completedCampaigns) === listLength(read.completedCampaigns) &&
      listLength(saved.leftCampaigns) === listLength(read.leftCampaigns),
  },
  {
    key: 'millos-autonomous-datalinks',
    store: useKnowledgeStore as unknown as SavedStore,
    // Notes another version no longer has are dropped, as on a reload.
    kept: (saved, read) => Array.isArray(saved.readEntries) && read.readEntries instanceof Set,
  },
];

/**
 * Small records the game writes only once there is something to keep. Their
 * readers take any object of their version and drop what they do not know.
 */
const KEPT_CHRONICLES = 'millos-kept-chronicles';
const OPTIONAL_RECORDS: Readonly<Record<string, number>> = {
  [KEPT_CHRONICLES]: 1,
  'millos-workplace-demo-preference': 1,
  'millos-autonomous-narration': 2,
  'millos-scada-setpoints': 1,
  'millos-scada-dispositions': 1,
};

export const gameRecordKeys = (): string[] => [
  PHYSICAL_SESSION_KEY,
  ...gameRecords().map((record) => record.key),
  ...Object.keys(OPTIONAL_RECORDS),
];

/** Whether this browser holds any record of a game. */
export const holdsGame = (storage: Pick<Storage, 'getItem'>): boolean =>
  gameRecordKeys().some((key) => storage.getItem(key) !== null);

export { textChecksum };

function gameText(records: Json, savedAt?: string): string {
  const text = JSON.stringify({
    format: GAME_COPY_FORMAT,
    formatVersion: GAME_COPY_FORMAT_VERSION,
    version: CURRENT_RELEASE_VERSION,
    build: APP_BUILD_ID,
    savedAt,
    records,
  });
  return `${text.slice(0, -1)},"checksum":"${textChecksum(text)}"}`;
}

/** The game on screen now, around the plant record `plant` (encodePhysicalSession's text). */
export function writeGameCopy(plant: string): string {
  const records: Json = { [PHYSICAL_SESSION_KEY]: JSON.parse(plant) as unknown };
  for (const { key, store } of gameRecords()) {
    const { partialize, version = 0 } = store.persist.getOptions();
    const state = store.getState();
    records[key] = { state: partialize ? partialize(state as never) : state, version };
  }
  for (const key of Object.keys(OPTIONAL_RECORDS)) {
    const saved = safeJSONStorage.getItem(key) as unknown;
    if (isRecord(saved) && isRecord(saved.state)) records[key] = saved;
  }
  return gameText(records, new Date().toISOString());
}

/**
 * The game this browser holds, as its records stand and whoever wrote them last:
 * this page, another tab, or a page before it. A record never written is null; one
 * that is not plain JSON, as a save cut short, is kept letter for letter. No time
 * is written in, so a game set aside twice is one text.
 * Working if the records put back from it are the ones it was made of.
 */
export function storedGame(storage: Pick<Storage, 'getItem'>): string {
  const records: Json = {};
  for (const key of gameRecordKeys()) {
    const text = storage.getItem(key);
    records[key] = text;
    try {
      const value = JSON.parse(text ?? 'null') as unknown;
      if (isRecord(value) && JSON.stringify(value) === text) records[key] = value;
    } catch {
      // Kept as its text.
    }
  }
  return gameText(records);
}

/**
 * Why a copy was refused: not one of ours, damaged or edited, or written by a
 * version whose records this one cannot read (`version` names it).
 */
export class GameCopyError extends Error {
  constructor(
    readonly reason: 'notACopy' | 'damaged' | 'otherVersion',
    readonly version = ''
  ) {
    super(`Game copy refused: ${reason}`);
    this.name = 'GameCopyError';
  }
}

export interface GameCopy {
  /**
   * Every record of a game by its storage key; null for one the game has none
   * of. The plant is first: another tab stops writing when it sees it change.
   */
  records: Map<string, string | null>;
  /** The plant clock the copy stands at. */
  day: number;
  hour: number;
  /** The Chronicle's shift, or null with no charter signed. */
  chronicleShift: number | null;
  /** False when a small record of a later version is left out of `records`. */
  whole: boolean;
}

/** A small record's reader takes any object of its version. */
function checkOptional(key: string, value: unknown): void {
  if (
    !isRecord(value) ||
    !isRecord(value.state) ||
    !(Number(value.version) <= OPTIONAL_RECORDS[key])
  )
    throw new Error('Not a saved record');
}

function checkRecord({ store, kept }: GameRecord, value: unknown): void {
  const { version = 0, migrate, merge } = store.persist.getOptions();
  if (!isRecord(value) || !isRecord(value.state) || !Number.isInteger(value.version))
    throw new Error('Not a saved record');
  const written = value.version as number;
  // zustand passes over a record of another version unless the store can migrate it.
  if (written > version || (written < version && !migrate)) throw new Error('Other version');
  let saved = structuredClone(value.state);
  // Reading a chronicle unlocks its notes in the Datalinks of the game now running.
  if (isRecord(saved.chronicle)) saved.chronicle.unlockedNotes = [];
  if (written !== version && migrate) {
    const migrated = migrate(saved, written);
    if (!isRecord(migrated)) throw new Error('Not migrated');
    saved = migrated;
  }
  const before = structuredClone(saved);
  const read = merge ? merge(saved, store.getInitialState() as never) : saved;
  if (!isRecord(read) || !kept(before, read)) throw new Error('Not read');
}

/**
 * The records in the browser that this build's stores open blank: damaged, or
 * from a version they cannot read. What a player set by the way is not worth
 * stopping a game for; the list of finished Chronicles is.
 */
export function unreadRecords(storage: Pick<Storage, 'getItem'>): string[] {
  const checks: [string, (value: unknown) => void][] = [
    ...gameRecords().map((record): [string, (value: unknown) => void] => [
      record.key,
      (value) => checkRecord(record, value),
    ]),
    [KEPT_CHRONICLES, (value) => checkOptional(KEPT_CHRONICLES, value)],
  ];
  return checks.flatMap(([key, check]) => {
    const text = storage.getItem(key);
    try {
      if (text !== null) check(JSON.parse(text));
      return [];
    } catch (error) {
      logger.warn(`[gameCopy] ${key} was not read:`, error);
      return [key];
    }
  });
}

/**
 * Read and check a whole copy; nothing is written. `readPlant` is
 * decodePhysicalSession, handed in because that module also writes copies.
 * Throws GameCopyError with the reason to show.
 */
export function readGameCopy(text: string, readPlant: (raw: string) => unknown): GameCopy {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    // A cut-off copy still starts as one.
    throw new GameCopyError(text.includes(GAME_COPY_FORMAT) ? 'damaged' : 'notACopy');
  }
  if (!isRecord(file) || file.format !== GAME_COPY_FORMAT) throw new GameCopyError('notACopy');
  const { checksum, ...content } = file;
  if (checksum !== textChecksum(JSON.stringify(content))) throw new GameCopyError('damaged');
  const version = typeof content.version === 'string' ? content.version : '';
  try {
    if (content.formatVersion !== GAME_COPY_FORMAT_VERSION || !isRecord(content.records))
      throw new Error('Other format');
    const keys = gameRecordKeys();
    if (Object.keys(content.records).some((key) => !keys.includes(key)))
      throw new Error('Unknown record');
    // storedGame keeps some records as their text.
    const records = Object.fromEntries(
      Object.entries(content.records).map(([key, value]) => [
        key,
        typeof value === 'string' ? (JSON.parse(value) as unknown) : value,
      ])
    );
    const plant = records[PHYSICAL_SESSION_KEY];
    readPlant(JSON.stringify(plant) ?? '');
    // Null is a record the game never wrote; one that is not there at all was taken out.
    for (const record of gameRecords())
      if (records[record.key] !== null) checkRecord(record, records[record.key]);
    let whole = true;
    for (const key of Object.keys(OPTIONAL_RECORDS))
      if ((records[key] ?? null) !== null)
        try {
          checkOptional(key, records[key]);
        } catch (error) {
          // The rest of these are left out, as a reload leaves them (unreadRecords).
          if (key === KEPT_CHRONICLES) throw error;
          records[key] = null;
          whole = false;
        }
    const game = (plant as { game: { gameDay: number; gameTime: number } }).game;
    const signed = records['millos-chronicle'] as { state: { chronicle: Json } } | null;
    const chronicle = signed?.state.chronicle;
    return {
      records: new Map(
        keys.map((key) => [key, records[key] ? JSON.stringify(records[key]) : null])
      ),
      day: game.gameDay,
      hour: game.gameTime,
      chronicleShift:
        !chronicle || chronicle.status === 'unsigned' ? null : (chronicle.shift as number),
      whole,
    };
  } catch (error) {
    logger.warn('[gameCopy] refused:', error);
    // The text is whole, so what this build cannot read another build wrote.
    throw new GameCopyError(
      version === CURRENT_RELEASE_VERSION && content.build === APP_BUILD_ID
        ? 'damaged'
        : 'otherVersion',
      version
    );
  }
}

export type BrowserStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export const isWholeStorage = (storage: object): storage is BrowserStorage =>
  typeof (storage as Partial<Storage>).removeItem === 'function' &&
  typeof (storage as Partial<Storage>).key === 'function' &&
  typeof (storage as Partial<Storage>).length === 'number';

/**
 * All the browser may hold with a previous save in it, in UTF-16 bytes. Browsers
 * allow a site about 5,000,000; the rest is room for the game to grow until the
 * next shift closes. A full storage also gives the previous save up first
 * (physicalSession save()).
 */
export const PREVIOUS_SAVE_ROOM_BYTES = 4_000_000;

/** Keep `copy` as the previous good save if it fits; otherwise keep none. */
export function keepPreviousSave(storage: BrowserStorage, copy: string): boolean {
  let used = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && key !== PREVIOUS_SAVE_KEY)
      used += key.length + (storage.getItem(key)?.length ?? 0);
  }
  try {
    if ((used + PREVIOUS_SAVE_KEY.length + copy.length) * 2 <= PREVIOUS_SAVE_ROOM_BYTES) {
      storage.setItem(PREVIOUS_SAVE_KEY, copy);
      return true;
    }
  } catch {
    // No room after all.
  }
  storage.removeItem(PREVIOUS_SAVE_KEY);
  return false;
}

/** No game at all: every record of one, taken away. */
export const noGame = (): Map<string, null> => new Map(gameRecordKeys().map((key) => [key, null]));

/**
 * Put a whole game in the place of the one this browser holds, or change
 * nothing. The game it holds goes aside whole, or, with `keep` false, only until
 * the other is in place. `good` says it is one the player can go back to; then,
 * in a full browser, its previous save, the one record it can do without, gives
 * its room up.
 * 'done': the caller must reload. 'reload': nothing changed, but the old records
 * go back only as the page reloads. Either way nothing on this page writes again.
 * 'no': nothing changed and play goes on.
 */
export function swapGame(
  storage: BrowserStorage,
  records: ReadonlyMap<string, string | null>,
  { keep, good }: { keep: boolean; good: boolean }
): 'done' | 'reload' | 'no' {
  const old = storedGame(storage);
  // Another tab may have taken the game away: nothing is then kept of it.
  const kept = keep && holdsGame(storage);
  const attempt = (): unknown => {
    try {
      replaceGame(storage, old, records, kept);
      return null;
    } catch (error) {
      logger.warn('[gameCopy] the game was not replaced:', error);
      return error;
    }
  };
  let failure = attempt();
  const previous = good && isQuotaError(failure) ? storage.getItem(PREVIOUS_SAVE_KEY) : null;
  if (previous !== null && undoUnfinishedLoad(storage)) {
    storage.removeItem(PREVIOUS_SAVE_KEY);
    failure = attempt();
    if (failure !== null)
      try {
        storage.setItem(PREVIOUS_SAVE_KEY, previous);
      } catch {
        // Another tab has taken the room meanwhile.
      }
  }
  if (failure !== null && undoUnfinishedLoad(storage)) return 'no';
  suspendPersistence();
  return failure === null ? 'done' : 'reload';
}

/**
 * The way back to the last good save, when this build reads one: the game in its
 * place goes aside whole, unless `keep` is false. The save itself stays where it
 * is, so it can be gone back to again. `take` returns true when the page must reload.
 */
export function previousGame(
  storage: BrowserStorage,
  readPlant: (raw: string) => unknown
): { clock: PlantClock; take: (keep?: boolean) => boolean } | null {
  try {
    const text = storage.getItem(PREVIOUS_SAVE_KEY) ?? '';
    const { records, day, hour } = readGameCopy(text, readPlant);
    return {
      clock: { day, hour },
      take: (keep = true) => swapGame(storage, records, { keep, good: false }) !== 'no',
    };
  } catch {
    return null;
  }
}
