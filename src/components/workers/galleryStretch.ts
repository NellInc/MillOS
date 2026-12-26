/**
 * THE GALLERY STAFF ON THEIR FEET (art entry C1): once every two hours of play each of the two
 * pushes the chair back, stands up, stretches, and leans on the desk to look down over the
 * hall for a while. One of them is always still at the screens.
 *
 * The chair and the body go back and forward on `rise`; the hands leave the desk's edge
 * only once the body is up, and are back on it before the body goes down. So an alarm
 * needs nothing of its own: `up` goes false and the same steps run the other way.
 */
import { CONTROL_ROOM as room } from '../../constants/galleryLayout';
import {
  bump,
  ease,
  follow,
  look,
  mirror,
  wave,
  type Grip,
  type Look,
  type Row,
} from '../market/marketHands';
import { createFlourTestState, type FlourTestCue } from './flourTest';
import type { WorkerSeatCue } from './workerTypes';

/** Seconds, at standard pace: one round for the two of them, and when each is up. */
export const STRETCH_ROUND = 240;
export const STRETCH_FROM = { 1: 24, [-1]: 144 } as const;
/** From the first push at the desk until the hands are back on its edge. */
export const STRETCH_FOR = 46;
/** How far the chair rolls back, metres. */
export const CHAIR_BACK = 0.34;

const REACH = 0.8;
const STAND_UP = 2.6;
const LET_GO = 1.1;

const mix = (a: number, b: number, s: number) => a + (b - a) * s;
const smooth = (s: number, from = 0, to = 1) => {
  const t = Math.max(0, Math.min(1, (s - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The desk's lip from the feet, once the chair is back: boards at 0.85 m. */
const LIP = room.deskFront + 0.045 - (room.seatZ - CHAIR_BACK);
const EDGE_R: Grip = [-0.31, 0.885, LIP, 0.1, -0.12, 0.98, 0, -1, -0.1, 0.24];
const EDGE_L = mirror(EDGE_R);
const SIDE: Grip = [-0.25, 0.8, 0.3, 0.02, -0.98, 0.16, 1, 0, 0, 0.26];
const SIDE_L = mirror(SIDE);
/** Both arms straight up, the fingers of one hand in the other's, palms to the ceiling. */
const HIGH: Grip = [-0.07, 2.02, 0.26, 0.96, 0.1, 0.06, 0, 1, 0.1, 0.5];
const WIDE: Grip = [-0.62, 1.62, 0.24, -0.86, 0.5, 0.04, 0.1, 0.1, 1, 0.12];
/** A hand laid across to the far side of the neck, and one in the small of the back. */
const NAPE: Grip = [0.07, 1.44, 0.3, 0.75, 0.15, -0.62, 0, -0.75, -0.65, 0.4];
const WAIST_L: Grip = [0.19, 1.03, 0.19, -0.5, -0.72, -0.3, -0.5, 0, 0.85, 0.3];
const POINT: Grip = [-0.28, 1.3, 0.78, -0.12, -0.12, 0.98, 0.6, -0.75, 0, 0.12];

const RIGHT: readonly Row[] = [
  [0, EDGE_R],
  [1.6, SIDE],
  [2.2, SIDE],
  [4, HIGH],
  [8.2, HIGH],
  [9.6, WIDE],
  [10.2, WIDE],
  [11.8, NAPE],
  [16.4, NAPE],
  [18.2, EDGE_R],
  [28, EDGE_R],
  [29.4, POINT],
  [32, POINT],
  [33.4, EDGE_R],
  [60, EDGE_R],
];
const LEFT: readonly Row[] = [
  [0, EDGE_L],
  [1.6, SIDE_L],
  [2.2, SIDE_L],
  [4, mirror(HIGH)],
  [8.2, mirror(HIGH)],
  [9.6, mirror(WIDE)],
  [10.2, mirror(WIDE)],
  [11.8, WAIST_L],
  [16.4, WAIST_L],
  [18, EDGE_L],
  [60, EDGE_L],
];
const EYES: readonly Look[] = [
  [0, 0.1, 0, 0, 0.1],
  [2.2, 0, 0, 0, 0],
  [4, -0.09, 0, 0, -0.3],
  [8.2, -0.1, 0, 0, -0.32],
  [10, -0.05, 0, 0, -0.06],
  [11.8, 0, 0, 0.1, 0.22],
  [13.6, 0, 0.05, 0.36, 0.2],
  [15.6, 0, -0.05, -0.36, 0.2],
  [18.2, 0.2, 0, 0, 0.3],
  [21, 0.26, 0.04, 0.34, 0.36],
  [24.6, 0.26, 0.04, 0.38, 0.34],
  [27, 0.26, -0.04, -0.3, 0.36],
  [32, 0.2, -0.08, -0.34, 0.34],
  [35, 0.26, 0, 0.1, 0.38],
  [60, 0.24, 0, 0.1, 0.36],
];

export interface GalleryStretch {
  /** Hands taken from the keys, chair back and body up, hands free of the desk. */
  taken: number;
  rise: number;
  free: number;
  readonly seat: WorkerSeatCue;
  readonly hands: FlourTestCue;
  /** How far back chair and person are now, metres. */
  back: number;
  /** The turn's second: it stands still while the hands go back to the desk. */
  at: number;
}
export const createGalleryStretch = (): GalleryStretch => ({
  taken: 0,
  rise: 0,
  free: 0,
  seat: { amount: 1, support: 1, x: 0, z: 0, yaw: 0 },
  hands: { state: createFlourTestState(), seconds: 0, weight: 0, fromBody: true, bare: true },
  back: 0,
  at: 0,
});

/** Seconds since this one's turn began, or -1. `second` counts real seconds at standard pace. */
export function stretchSecond(side: 1 | -1, second: number): number {
  const at = (((second - STRETCH_FROM[side]) % STRETCH_ROUND) + STRETCH_ROUND) % STRETCH_ROUND;
  return at < STRETCH_FOR ? at : -1;
}

const toward = (from: number, to: number, step: number) =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** One frame. True while the person is anywhere but plainly at the keys. */
export function stepGalleryStretch(
  s: GalleryStretch,
  side: 1 | -1,
  second: number,
  allowed: boolean,
  delta: number,
  cut: boolean
): boolean {
  const at = allowed ? stretchSecond(side, second) : -1;
  const up = at >= 0;
  if (cut) s.taken = s.rise = s.free = up ? 1 : 0;
  else if (up) {
    s.taken = toward(s.taken, 1, delta / REACH);
    if (s.taken === 1) s.rise = toward(s.rise, 1, delta / STAND_UP);
    if (s.rise === 1) s.free = toward(s.free, 1, delta / LET_GO);
  } else {
    s.free = toward(s.free, 0, delta / LET_GO);
    if (s.free === 0) s.rise = toward(s.rise, 0, delta / STAND_UP);
    if (s.rise === 0) s.taken = toward(s.taken, 0, delta / REACH);
  }
  s.hands.weight = s.taken;
  s.back = CHAIR_BACK * smooth(s.rise, 0, 0.45);
  s.seat.amount = 1 - smooth(s.rise, 0.3, 1);
  if (s.taken === 0) return false;

  const { state } = s.hands;
  if (up) s.at = at;
  const t = s.at - REACH - STAND_UP;
  const now = Math.max(0, Math.min(59.9, t));
  follow(state.right, RIGHT, now);
  follow(state.left, LEFT, now);
  look(state, EYES, now);
  // Up on the toes of it, with a slow breath.
  const reach = bump(now, 4, 8.4, 0.8);
  state.right.y += 0.018 * reach * wave(now, 2.6);
  state.left.y += 0.018 * reach * wave(now, 2.6);
  // Held on the lip while the body is not up, wherever the chair is by then.
  const held = 1 - smooth(s.free);
  if (held > 0) {
    ease(state.right, EDGE_R, held);
    ease(state.left, EDGE_L, held);
    const near = (CHAIR_BACK - s.back) * held;
    state.right.z -= near;
    state.left.z -= near;
    state.lean = mix(state.lean, 0.16 * bump(s.rise, 0.05, 0.98, 0.4), held);
    state.twist = mix(state.twist, 0, held);
    state.lookYaw = mix(state.lookYaw, 0, held);
    state.lookPitch = mix(state.lookPitch, 0.14, held);
  }
  return true;
}
