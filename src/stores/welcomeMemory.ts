/**
 * Whether this browser's player has been shown in once (art entry C16), so that
 * the welcomer at the gate only nods from then on. One mark and nothing else: no
 * time, no name, nothing about the visit. Pages that are measured or pictured
 * neither read nor write it, so that they come out the same every time.
 */
import type { Camera } from 'three';
import { artOn } from '../runtime/artSwitches';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { ARRIVAL, WAIT } from '../simulation/welcome/welcomeWay';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { useWalkShift } from './walkShift';

const KEY = 'millos-welcomed';
let known: boolean | null = null;

export function welcomed(): boolean {
  if (known !== null) return known;
  known = false;
  if (isBenchmarkRuntime()) return false;
  try {
    known = window.localStorage.getItem(KEY) === '1';
  } catch {
    // Blocked storage: they are simply welcomed again.
  }
  return known;
}

export function rememberWelcome(): void {
  if (isBenchmarkRuntime()) return;
  known = true;
  try {
    window.localStorage.setItem(KEY, '1');
  } catch {
    // Full or blocked: known for this page only.
  }
}
export const forgetWelcome = (): void => {
  known = null;
};

/** A camera this high looks on from the air and is over no particular place. */
const FROM_THE_AIR = 16;

/**
 * The first walk of all begins on the path to the gate, facing whoever waits
 * there, when it starts from a view of the whole mill. False when the player has
 * been in before, or has brought the camera down to somewhere of their own.
 */
export function arriveAtTheGate(camera: Camera, eye: number, segments: number): boolean {
  if (!artOn('C16') || welcomed() || useWalkShift.getState().spawn) return false;
  const { x, y, z } = camera.position;
  if (y < FROM_THE_AIR || Math.abs(x) > 95 || z < 60 || z > 190) return false;
  const [atX, atZ] = ARRIVAL;
  const up = eye + sampleWalkingGroundHeight(atX, atZ, segments);
  camera.position.set(atX, up, atZ);
  camera.lookAt(WAIT[0], up - 0.12, WAIT[1]);
  return true;
}
