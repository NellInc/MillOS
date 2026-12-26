import {
  VACUUM_AT,
  VACUUM_AWAY_TASK,
  VACUUM_START,
  VACUUM_TASK,
} from '../../constants/packingVacuum';
import { createFlourTestState, type FlourTestCue } from './flourTest';
import { grasp, postSecond } from './postJobs';

/**
 * PUSHING A VACUUM'S WAND (B4). Everything is a function of the game clock: the nozzle
 * goes out and back over the floor in strokes laid side by side, the wand keeps its
 * length, and the hands go where the wand is. Metres in the person's root frame: +z
 * ahead, +x to their left, y from the floor they stand on.
 */
export const WAND = {
  /** From the nozzle's joint to the end the hose goes on. */
  length: 1.5,
  /** Up from the joint: the two hands. */
  front: 1.25,
  rear: 1.43,
  joint: 0.075,
} as const;
export type Spot = { x: number; y: number; z: number };

const STROKE = 2.2;
const LANES = 5;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Where the nozzle's joint and the wand's upper end are at a second of the work. */
export function sampleWand(seconds: number, working: boolean, nozzle: Spot, end: Spot): void {
  const beat = seconds / STROKE;
  const lap = Math.floor(beat);
  const t = beat - lap;
  // Out for a little less than half of it, then drawn slowly back.
  const out = working ? (t < 0.42 ? smooth(t / 0.42) : 1 - smooth((t - 0.42) / 0.58)) : 0.35;
  const lane = (n: number) => {
    const m = ((n % (2 * LANES - 2)) + 2 * LANES - 2) % (2 * LANES - 2);
    return (m < LANES ? m : 2 * LANES - 2 - m) / (LANES - 1) - 0.5;
  };
  // It moves over to the next strip as it comes back to the feet.
  const across = working
    ? lane(lap) + (lane(lap + 1) - lane(lap)) * smooth(clamp((t - 0.8) / 0.2))
    : 0;
  nozzle.x = 0.1 + across * 0.62;
  nozzle.y = WAND.joint;
  nozzle.z = 1.01 + 0.24 * out;
  end.x = -0.1 + across * 0.05;
  end.y = 1.29 - 0.03 * out;
  const dx = end.x - nozzle.x;
  const dy = end.y - nozzle.y;
  end.z = nozzle.z - Math.sqrt(Math.max(0, WAND.length ** 2 - dx * dx - dy * dy));
}

export interface VacuumCue extends FlourTestCue {
  /** The wand in the person's own frame, and whether it is in use at all. */
  readonly nozzle: Spot;
  readonly end: Spot;
}
export const createVacuumCue = (): VacuumCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 0,
  carries: true,
  fromBody: true,
  bare: true,
  nozzle: { x: 0, y: 0, z: 0 },
  end: { x: 0, y: 0, z: 0 },
});

const TAKE_UP = 1.1;

/** Hands, back and eyes for the wand where it is now. Allocates little: two short grips. */
function holdWand(cue: VacuumCue): void {
  const { state, nozzle, end } = cue;
  const dx = (nozzle.x - end.x) / WAND.length;
  const dy = (nozzle.y - end.y) / WAND.length;
  const dz = (nozzle.z - end.z) / WAND.length;
  const at = (up: number): [number, number, number] => [
    nozzle.x - dx * up,
    nozzle.y - dy * up,
    nozzle.z - dz * up,
  ];
  // Thumbs towards the nozzle, the right hand over the end, the left under the middle.
  const right = grasp(at(WAND.rear), [-dx, -dy, -dz], [0.82, 0.3, 0.2], 0.86);
  const left = grasp(at(WAND.front), [dx, dy, dz], [-0.75, -0.3, 0.3], 0.84);
  for (const [to, from] of [
    [state.right, right],
    [state.left, left],
  ] as const)
    [to.x, to.y, to.z, to.fx, to.fy, to.fz, to.px, to.py, to.pz, to.curl] = from;
  state.lean = 0.16 + 0.18 * clamp((nozzle.z - 1.01) / 0.24);
  state.twist = -0.3 + nozzle.x * 0.18;
  state.lookYaw = Math.atan2(nozzle.x, nozzle.z) * 0.7 + 0.2;
  state.lookPitch = 0.46;
}

/** Steps the work for whoever has the vacuum; `undefined` while it hangs on its drum. */
export function stepVacuum(
  cue: VacuumCue,
  frame: {
    readonly task: string;
    readonly x: number;
    readonly z: number;
    readonly hour: number;
    readonly walking: boolean;
    /** False while they stand still for a safety stop or have been called away. */
    readonly free: boolean;
    readonly delta: number;
    readonly cut: boolean;
  }
): VacuumCue | undefined {
  const near = Math.hypot(frame.x - VACUUM_START[0], frame.z - VACUUM_START[2]) < 0.2;
  const about = Math.hypot(frame.x - VACUUM_AT.x, frame.z - VACUUM_AT.z) < 3;
  // Taken up at the drum, kept in the hands from one place to the next, hung back at it.
  const has = frame.task === VACUUM_TASK && about && (!frame.walking || !near || cue.weight > 0);
  const away = frame.task === VACUUM_AWAY_TASK && !near;
  const held = has || away;
  if (frame.cut) cue.weight = held ? 1 : 0;
  else
    cue.weight = clamp(
      cue.weight + ((held ? 1 : -1) * Math.min(0.1, Math.max(0, frame.delta))) / TAKE_UP
    );
  if (cue.weight <= 0) return undefined;
  if (frame.free) cue.seconds = postSecond(frame.hour);
  sampleWand(cue.seconds, frame.free && !frame.walking, cue.nozzle, cue.end);
  holdWand(cue);
  return cue;
}
