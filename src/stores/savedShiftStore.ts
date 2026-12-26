/**
 * What the rest of the page may know of the plant's save, and do about it. Data
 * and presses only, so the pace controls, the trouble card and the watch on the
 * 3D view can use them without loading the save code: utils/physicalSession.ts
 * fills it in. Never saved.
 */
import { create } from 'zustand';
import type { PlantClock } from '../utils/timeFormatting';
import { shiftWritesBlocked } from './storage';

export interface RefusedShift {
  /**
   * Set the refused save aside and save the mill on screen from now on. Null while
   * part of the scene is missing, when no mill can be saved.
   */
  setAside: (() => void) | null;
  /** The last good save, when the browser holds one this build can read. */
  previous: { clock: PlantClock; load: () => void } | null;
  /** A record beside the plant's, such as the Chronicle's, could not be read, with the plant or without it. */
  recordUnread?: boolean;
  /** Setting it aside, or going back from it, found no room in the browser. */
  noRoom?: boolean;
}

interface SavedShift {
  /** The ways on from a save this page could not restore, while they can be taken. */
  refused: RefusedShift | null;
  /** The plant record in the browser is one this page refused, not the mill on screen. */
  unrestored: boolean;
  /** The last save failed, or the browser allows none: what came after the one before it is unsaved. */
  failing: boolean;
  /**
   * Save the mill now. True when a reload would lose nothing: it was written, or
   * nothing has been played yet. Null where no save is kept (a benchmark, the
   * Riverside journey).
   */
  saveNow: (() => boolean) | null;
  /** Whether the plant record in the browser is the one this page read or wrote last. Null as saveNow is. */
  ownsSave: (() => boolean) | null;
}

export const useSavedShiftStore = create<SavedShift>(() => ({
  refused: null,
  unrestored: false,
  failing: false,
  saveNow: null,
  ownsSave: null,
}));

/** Whether the mill on screen is not being saved, whatever the reason. */
export const isMillUnsaved = (): boolean => {
  const { unrestored, failing } = useSavedShiftStore.getState();
  return unrestored || failing || shiftWritesBlocked();
};
