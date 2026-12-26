/**
 * Who has the mouse on a walk. Captured, it looks; freed by Escape or by
 * leaving the window, the player stands where they were with a cursor and drag
 * controls (useDragLook) until a click on the floor captures it again.
 */
import { useUIStore } from '../stores/uiStore';
import { lessonOpen } from './useWalkLesson';

/** A browser that also hands the page the Escape that freed the mouse sends it at once. */
const SAME_PRESS_MS = 250;
let freedAt = -Infinity;
export const noteMouseFreed = (): void => {
  freedAt = performance.now();
};
/** True when an Escape arriving now is the press that freed the mouse, not a second one. */
export const escapeJustFreedMouse = (): boolean => performance.now() - freedAt < SAME_PRESS_MS;

let claimed: HTMLCanvasElement | null = null;
/** True while a click on the floor is asking for this canvas's capture back. */
export const isClaimingMouse = (canvas: HTMLCanvasElement): boolean => claimed === canvas;

/** The browser may answer neither way (an embed); the drag controls go on meanwhile. */
const CLAIM_LIMIT_MS = 1600;

/**
 * Ask for the mouse back. Drag controls stay until the browser grants it, so a
 * refusal (Chrome refuses for about a second after Escape) changes nothing.
 * True when a request was made.
 */
export function claimMouse(canvas: HTMLCanvasElement, onGranted: () => void): boolean {
  if (claimed || typeof canvas.requestPointerLock !== 'function') return false;
  claimed = canvas;
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    claimed = null;
    clearTimeout(timer);
    document.removeEventListener('pointerlockchange', settle);
    document.removeEventListener('pointerlockerror', settle);
    if (document.pointerLockElement !== canvas) return;
    // A grant can outlive the walk, or arrive behind a lesson.
    if (useUIStore.getState().fpsMode && !lessonOpen()) onGranted();
    else document.exitPointerLock();
  };
  const timer = setTimeout(settle, CLAIM_LIMIT_MS);
  document.addEventListener('pointerlockchange', settle);
  document.addEventListener('pointerlockerror', settle);
  try {
    const request: Promise<void> | void = canvas.requestPointerLock();
    if (request) void request.then(settle, settle);
  } catch {
    settle();
  }
  return true;
}
