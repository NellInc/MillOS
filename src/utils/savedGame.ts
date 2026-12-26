/**
 * The saved game as the player handles it: a copy to keep as a file, a copy to
 * load, the games that were set aside, and the way back from a page that keeps
 * failing. gameCopy.ts holds the format, the checks and the all-or-nothing
 * write; physicalSession.ts holds the plant's record. Every action that writes
 * returns true when the page must reload.
 *
 * Whatever the player presses here, the game that gives way is the whole one the
 * browser holds, not this page's idea of it: another tab may have saved since,
 * and a page that failed holds nothing worth keeping. Only a mill still being
 * played whose saves fail goes as it stands on screen (wayBack).
 * Working if every record held before a press is still held after it, under its
 * own key or inside a game set aside, but for a game the player chose to replace
 * (savedGame.reload.test.ts presses each button on each kind of page).
 */
import {
  LOADING_UNDO_KEY,
  PHYSICAL_SESSION_KEY,
  setAsideKeyFor,
  setAsideKeys,
  setPreviousAside,
  shiftWritesBlocked,
  suspendPersistence,
  takeGameAway,
} from '../stores/storage';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useSavedShiftStore } from '../stores/savedShiftStore';
import {
  isWorkplaceReplayActive,
  missingReplayParticipants,
} from '../simulation/workplaceReplayRuntime';
import { peekSCADAService } from '../scada/SCADAService';
import { getStartupSnapshot } from './startupReadiness';
import { logger } from './logger';
import type { PlantClock } from './timeFormatting';
import {
  holdsGame,
  isWholeStorage,
  noGame,
  previousGame,
  readGameCopy,
  storedGame,
  swapGame,
  writeGameCopy,
  type BrowserStorage,
  type GameCopy,
} from './gameCopy';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
  isPhysicalSessionRestoring,
} from './physicalSession';

/** The browser's storage, or null where this page may not use it. */
export function usableStorage(): BrowserStorage | null {
  try {
    const storage = window.localStorage;
    // Only recovery can finish an interrupted replacement.
    if (storage.getItem(LOADING_UNDO_KEY) !== null) return null;
    storage.getItem(PHYSICAL_SESSION_KEY);
    return isWholeStorage(storage) ? storage : null;
  } catch {
    return null;
  }
}

/**
 * The plant on screen as its record, or null when it cannot be taken whole: a
 * save still being restored or refused, a replay on, part of the scene gone, a
 * live SCADA link in charge, or a record past the save's size.
 */
function thisPlant(): string | null {
  const startup = getStartupSnapshot();
  const service = peekSCADAService();
  if (
    !(startup.opened || startup.ready) ||
    isPhysicalSessionRestoring() ||
    isWorkplaceReplayActive() ||
    missingReplayParticipants().length > 0 ||
    (service && service.getState().mode !== 'simulation') ||
    useGameSimulationStore.getState().clockHolds.some((hold) => hold.holder === 'restoreFailed')
  )
    return null;
  try {
    return encodePhysicalSession(capturePhysicalSession());
  } catch (error) {
    logger.error('[savedGame] could not take this mill:', error);
    return null;
  }
}

/**
 * The game on screen as a copy's text, or null when it cannot be copied whole.
 * The text is read back before it is handed over, so a copy that could not be
 * loaded is never given to the player.
 */
export function copyThisGame(): string | null {
  const plant = thisPlant();
  if (plant === null) return null;
  try {
    const text = writeGameCopy(plant);
    readCopy(text);
    return text;
  } catch (error) {
    logger.error('[savedGame] could not copy this game:', error);
    return null;
  }
}

/** Hand the player a copy's text as a file. */
export function downloadCopy(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `millos-game-${new Date().toISOString().slice(0, 16).replaceAll(':', '-')}.json`;
  anchor.style.display = 'none';
  // Revoked on the next tick: a synchronous revoke cancels the download in
  // Firefox and some Safari versions (as the diagnostic export does).
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 0);
  }
}

/** Read and check a file's text; throws GameCopyError. Nothing is written. */
export const readCopy = (text: string): GameCopy => readGameCopy(text, decodePhysicalSession);

/**
 * Put another game in the place of the one the browser holds. The mill on screen
 * is saved first, and a save this page refused goes under a key of its own, so
 * that what gives way is a game that can be read back. Where that cannot be done,
 * the last good save, which may be the only one of it any build can read, goes
 * aside too. On file replacement, only a game that is not this page's is kept: one it
 * could not read, or another tab's. 'no' changes nothing of the game.
 */
function replaceThisGame(
  storage: BrowserStorage,
  records: ReadonlyMap<string, string | null>,
  action: 'replace' | 'preserve' | 'acceptLoss'
): ReturnType<typeof swapGame> | 'warn' {
  const { refused } = useSavedShiftStore.getState();
  if (refused?.setAside) refused.setAside();
  const { refused: still, saveNow } = useSavedShiftStore.getState();
  if (still?.setAside) return 'no';
  // A refused save's setAside also tries to save, but returns no result.
  // Recheck the visible mill and its owner before relying on either promise.
  const saved = refused?.setAside && action !== 'preserve' ? undefined : saveNow?.();
  // The save itself can have left an unfinished rollback in the journal.
  if (!usableStorage()) return 'no';
  const { unrestored, ownsSave } = useSavedShiftStore.getState();
  if (action === 'preserve' && (!saved || !ownsSave?.())) return 'warn';
  const swap = swapGame(storage, records, {
    keep: action !== 'replace' || unrestored || shiftWritesBlocked(),
    good: !unrestored,
  });
  if (swap === 'done' && unrestored) setPreviousAside(storage);
  return swap;
}

/** Put a checked copy in the place of this game. */
export function loadCopy(copy: GameCopy): boolean {
  const storage = usableStorage();
  return storage !== null && replaceThisGame(storage, copy.records, 'replace') !== 'no';
}

/** A game that was set aside and that this build can read. Its text is what tells it from another. */
export interface SetAsideSave {
  key: string;
  clock: PlantClock;
  text: string;
}

export function readableSetAsides(): SetAsideSave[] {
  const storage = usableStorage();
  return (storage ? setAsideKeys(storage) : []).flatMap((key): SetAsideSave[] => {
    try {
      const text = storage?.getItem(key) ?? '';
      const { day, hour } = readCopy(text);
      return [{ key, clock: { day, hour }, text }];
    } catch {
      return [];
    }
  });
}

/** Save the mill on screen. False when what came after its last save would be lost. */
export function saveThisMill(): boolean {
  const { refused, saveNow } = useSavedShiftStore.getState();
  // replaceThisGame sets a refused save aside and saves this mill first.
  return Boolean(refused?.setAside) || saveNow?.() === true;
}

/**
 * Trade places: the game set aside runs again, and the one in the browser goes
 * aside. Another tab may have brought it back since it was listed, and set
 * another game aside under its key: false then. It stays set aside when this
 * build leaves a record of it out. A failed promise to preserve progress
 * returns 'warn' so the player can cancel or accept the loss explicitly.
 */
export function bringBackSetAside({
  text,
  saved = true,
}: Pick<SetAsideSave, 'text'> & { saved?: boolean }): boolean | 'warn' {
  const storage = usableStorage();
  const key = storage && setAsideKeys(storage).find((held) => storage.getItem(held) === text);
  if (!storage || !key) return false;
  try {
    const { records, whole } = readCopy(text);
    const swap = replaceThisGame(storage, records, saved ? 'preserve' : 'acceptLoss');
    if (swap === 'warn') return 'warn';
    if (swap === 'done' && whole) storage.removeItem(key);
    return swap !== 'no';
  } catch (error) {
    logger.error('[savedGame] could not bring the game back:', error);
    return false;
  }
}

/** The ways on from a game that keeps failing however often the page reloads. */
export interface WayBack {
  /** Whether either way loses what came after the last save, which the player is told first. */
  losing: () => boolean;
  /** Back to the last good save, the Chronicle too, when this build reads one. */
  previous: { clock: PlantClock; take: () => boolean } | null;
  /** Open a new game. It reads no record of the old one, so nothing in them can stop it. */
  startAgain: () => boolean;
  /**
   * For a browser with no room for a second game: the old one as a copy's text,
   * for a file, and a new game that keeps nothing of it here. That is false, and
   * changes nothing, when another tab has saved since and its game is in no file:
   * the next `copy` is that one.
   */
  copy: () => string;
  startWithout: () => boolean;
}

/**
 * Both ways set the whole failing game aside, and starting again the last good
 * save with it. Going back leaves that save where it is, so a fault met again on
 * the way leaves both ways open. `onScreen` says the mill is still being played
 * and only its saves fail: then the game set aside, or put in the file, is the
 * one on screen, and not the older one the browser holds of it.
 * Null when the browser holds no game to go back from.
 */
export function wayBack(onScreen = false): WayBack | null {
  const storage = usableStorage();
  if (!storage || !holdsGame(storage)) return null;
  const ownsSave = () => useSavedShiftStore.getState().ownsSave?.() ?? false;
  const unsaved = () => onScreen && !useSavedShiftStore.getState().saveNow?.();
  const leave = (go: (keep: boolean) => boolean): boolean => {
    const mill = unsaved() ? copyThisGame() : null;
    if (mill === null) return go(true);
    const key = setAsideKeyFor(storage, mill);
    try {
      storage.setItem(key, mill);
    } catch {
      return false;
    }
    if (go(!ownsSave())) return true;
    storage.removeItem(key);
    return false;
  };
  const previous = previousGame(storage, decodePhysicalSession);
  // The stored game as the last file has it, and whether the next file is to have it.
  let filed: string | null = null;
  let fileStored = false;
  return {
    losing: () => unsaved() && copyThisGame() === null,
    previous: previous && { clock: previous.clock, take: () => leave(previous.take) },
    startAgain: () =>
      leave((keep) => {
        const swap = swapGame(storage, noGame(), { keep, good: false });
        if (swap === 'done') setPreviousAside(storage);
        return swap !== 'no';
      }),
    copy: () => {
      const mill = !fileStored && unsaved() ? copyThisGame() : null;
      return mill ?? (filed = storedGame(storage));
    },
    startWithout: () => {
      fileStored = !ownsSave() && holdsGame(storage) && storedGame(storage) !== filed;
      if (fileStored) return false;
      suspendPersistence();
      takeGameAway(storage);
      return true;
    },
  };
}
