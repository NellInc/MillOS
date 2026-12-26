/**
 * HANDS AT WORK ROUND THE VALLEY (art entry C10): a cook at the taco truck, a
 * server at the kiosk, a smith, a teacher, a lock keeper, a castle keeper and
 * people waiting for a train. Each is a short round of keyed poses read off the hour, in the same
 * frame as the market's (`marketHands.ts`), so nothing here keeps any state.
 */
import type { FlourTestState } from '../workers/flourTest';
import {
  SIDE,
  bump,
  ease,
  follow,
  look,
  mirror,
  put,
  telling,
  wave,
  type Grip,
  type Look,
  type Row,
} from './marketHands';

const LEFT_SIDE = mirror(SIDE);

// ---- The taco truck: 14 s to a taco, on a board 0.73 m above her floor ----------
const BOWL: Grip = [-0.3, 0.92, 0.5, -0.1, -0.7, 0.7, 0.2, -0.75, -0.6, 0.6];
const FILL: Grip = [-0.03, 0.96, 0.46, 0.3, -0.75, 0.6, 0.2, -0.7, -0.68, 0.6];
const BOARD: Grip = [-0.1, 0.87, 0.44, 0.35, -0.3, 0.88, 0.75, -0.6, 0, 0.42];
const LIFT: Grip = [-0.08, 1.05, 0.5, 0.2, 0, 0.98, 0.7, 0.7, 0, 0.5];
const HATCH: Grip = [-0.04, 0.82, 0.92, 0.05, -0.05, 0.99, 0.6, 0.78, 0, 0.45];
const REST: Grip = [-0.2, 0.86, 0.36, 0.2, -0.2, 0.95, 0, -1, -0.1, 0.2];
const COOK_RIGHT: readonly Row[] = [
  [0, BOARD],
  [1.1, BOWL],
  [1.9, FILL],
  [2.9, BOWL],
  [3.7, FILL],
  [4.8, BOWL],
  [5.6, FILL],
  [6.5, BOARD],
  [7.4, LIFT],
  [8.5, HATCH],
  [9.1, HATCH],
  [10.9, REST],
  [13, REST],
  [14, BOARD],
];
const COOK_LEFT: readonly Row[] = [
  [0, mirror(BOARD)],
  [6.5, mirror(BOARD)],
  [7.4, mirror(LIFT)],
  [8.4, mirror(REST)],
  [12.8, mirror(REST)],
  [14, mirror(BOARD)],
];
const COOK_LOOK: readonly Look[] = [
  [0, 0.12, 0, 0, 0.44],
  [1.1, 0.1, -0.06, -0.24, 0.4],
  [1.9, 0.12, 0, 0, 0.46],
  [2.9, 0.1, -0.06, -0.24, 0.4],
  [3.7, 0.12, 0, 0, 0.46],
  [6.4, 0.12, 0, 0, 0.4],
  [7.6, 0.06, 0, 0, 0.12],
  [8.5, 0.7, 0.42, -0.25, 0.1],
  [9.2, 0.7, 0.42, -0.25, 0],
  [11, 0.03, 0, 0.35, 0.06],
  [12.4, 0.03, 0, -0.35, 0.06],
  [14, 0.12, 0, 0, 0.44],
];
/** One taco in 28 s where somebody is waiting for it; then the board is wiped. */
export const TACO = {
  seconds: 28,
  lifted: 7.1,
  down: 8.9,
  given: 9.7,
  eaten: 24,
  bites: [12.2, 16, 20.2],
} as const;
export function cookHands(out: FlourTestState, seconds: number, wanted: boolean) {
  const t = seconds % TACO.seconds;
  if (wanted && t < 13) {
    follow(out.right, COOK_RIGHT, t);
    follow(out.left, COOK_LEFT, t);
    look(out, COOK_LOOK, t);
    return;
  }
  put(out.right, REST, REST, 0);
  put(out.left, LEFT_REST, LEFT_REST, 0);
  const wiping = bump(t, wanted ? 14 : 2, 21, 1);
  out.right.x += wiping * 0.14 * wave(t, 2.1);
  out.right.z += wiping * (0.08 + 0.05 * wave(t, 4.2));
  out.lean = 0.03 + 0.09 * wiping;
  out.twist = 0.06 * wiping * wave(t, 2.1);
  out.lookYaw = 0.5 * bump(t, 21, 24.4, 0.9) - 0.5 * bump(t, 24.4, 27.6, 0.9);
  out.lookPitch = 0.08 + 0.34 * wiping;
}
const LEFT_REST = mirror(REST);

/** Whoever ordered it, on the pavement: the shelf is at chest height from there. */
const REACH_UP: Grip = [-0.02, 1.42, 0.7, 0.04, 0.12, 0.98, 0.5, 0.85, 0, 0.45];
const HELD: Grip = [-0.08, 1.24, 0.3, 0.6, 0.2, 0.76, 0.4, 0.72, -0.5, 0.55];
const TO_MOUTH: Grip = [-0.05, 1.5, 0.2, 0.7, 0.42, 0.2, 0.3, 0.5, -0.8, 0.6];
export function guestHands(out: FlourTestState, seconds: number) {
  const t = seconds % TACO.seconds;
  put(out.right, SIDE, SIDE, 0);
  put(out.left, LEFT_SIDE, LEFT_SIDE, 0);
  const holding = bump(t, 9.4, 25, 0.9);
  ease(out.right, HELD, holding);
  ease(out.right, REACH_UP, bump(t, 8.7, 10.8, 0.7));
  let bite = 0;
  for (const at of TACO.bites) bite += bump(t, at, at + 1.7, 0.5);
  ease(out.right, TO_MOUTH, bite);
  out.lean = 0.02 + 0.07 * bite + 0.16 * bump(t, 8.7, 10.8, 0.7);
  out.twist = 0.2 * bump(t, 8.7, 10.8, 0.7);
  out.lookYaw = 0.45 * bump(t, 13.8, 16, 0.6) - 0.4 * bump(t, 24, 27.8, 0.9);
  out.lookPitch = -0.1 * (1 - holding) + 0.24 * bump(t, 10.6, 12.4, 0.6);
}

// ---- The kiosk: a cup dried, looked at and set down ------------------------------
const CUP: Grip = [0.07, 1.23, 0.31, -0.55, 0.3, 0.78, -0.75, 0, -0.66, 0.7];
const CLOTH: Grip = [-0.06, 1.25, 0.34, 0.5, 0.1, 0.86, 0.8, -0.2, -0.5, 0.65];
const CUP_DOWN: Grip = [0.21, 1.12, 0.47, -0.1, -0.35, 0.93, -0.9, -0.2, 0, 0.6];
const LEAN_ON: Grip = [-0.26, 1.04, 0.44, 0.2, -0.12, 0.97, 0, -1, -0.1, 0.16];
export const CUP_ROUND = 18;
export function serverHands(out: FlourTestState, seconds: number) {
  const t = seconds % CUP_ROUND;
  put(out.right, LEAN_ON, LEAN_ON, 0);
  put(out.left, LEFT_LEAN, LEFT_LEAN, 0);
  const drying = bump(t, 0, 9.6, 0.9);
  ease(out.left, CUP, drying);
  ease(out.right, CLOTH, drying);
  out.right.x += drying * 0.022 * wave(t, 1.2);
  out.right.y += drying * 0.026 * Math.cos((t / 1.2) * 2 * Math.PI);
  ease(out.left, CUP_DOWN, bump(t, 9.2, 11.6, 0.7));
  out.lean = 0.05 + 0.12 * bump(t, 9.4, 17.6, 1.2);
  out.twist = 0;
  // Along the path, at the pond, and at the cup.
  out.lookYaw = -0.5 * bump(t, 3.6, 7, 1) + 0.42 * bump(t, 12, 16, 1.1);
  out.lookPitch = 0.05 + 0.3 * (bump(t, 0, 3.8, 0.8) + bump(t, 7, 11.4, 0.8));
}
const LEFT_LEAN = mirror(LEAN_ON);

// ---- The forge: five blows, the bar turned, a breath. The anvil's face is at 1.14 m --
/** The hammer's handle runs along the thumb: `up` turns it from level to upright. */
const hammer = (x: number, y: number, z: number, up: number): Grip => {
  const [s, c] = [Math.sin(up), Math.cos(up)];
  return [x, y, z, 0, -c, s, 1, 0, 0, 0.95];
};
const STRUCK = hammer(-0.05, 1.23, 0.4, 0.02);
const RAISED = hammer(-0.24, 1.55, 0.2, 1.25);
const LOWERED = hammer(-0.27, 1.06, 0.22, -0.5);
/** On the tongs. */
const TONGS: Grip = [0.23, 1.17, 0.31, 0, -1, 0, -0.86, 0, -0.51, 0.95];
export const HEAT = { seconds: 12, blow: 1.15, blows: 6 } as const;
export function smithHands(out: FlourTestState, seconds: number) {
  const t = seconds % HEAT.seconds;
  put(out.left, TONGS, TONGS, 0);
  put(out.right, LOWERED, LOWERED, 0);
  const until = HEAT.blow * HEAT.blows;
  const working = bump(t, 0, until + 0.5, 0.6);
  // Up slowly, down fast, and a small bounce off the iron.
  const u = (t % HEAT.blow) / HEAT.blow;
  const up =
    u < 0.62
      ? Math.sin((u / 0.62) * (Math.PI / 2)) ** 1.3
      : Math.max(0, 1 - ((u - 0.62) / 0.17) ** 2);
  const bounce = u > 0.79 ? 0.12 * Math.sin(((u - 0.79) / 0.21) * Math.PI) : 0;
  const s = t < until ? Math.max(up, bounce) : 0;
  ease(out.right, STRUCK, working);
  ease(out.right, RAISED, working * s);
  // The bar is turned over on the anvil and looked along.
  const turning = bump(t, until + 0.4, 10.6, 0.7);
  out.left.y += 0.07 * turning;
  out.left.x -= 0.03 * turning;
  out.lean = 0.12 + 0.07 * working * (1 - s) - 0.05 * turning;
  out.twist = 0.12 * working * (1 - s) - 0.1 * working * s;
  out.lookYaw = 0.55 * bump(t, 10, 12, 0.6);
  out.lookPitch = 0.42 - 0.14 * turning - 0.36 * bump(t, 10, 12, 0.6);
}

// ---- The school door: an armful of exercise books, a wave to the lane ------------
const BOOKS: Grip = [0.13, 1.02, 0.23, -0.85, 0.12, 0.42, 0, 0.75, -0.65, 0.45];
const ON_BOOKS: Grip = [-0.05, 1.19, 0.27, 0.86, -0.1, 0.4, 0.1, -0.9, -0.4, 0.25];
const HAIL: Grip = [-0.33, 1.52, 0.27, 0.02, 0.98, 0.1, 0, -0.1, 0.99, 0.08];
export function teacherHands(out: FlourTestState, seconds: number) {
  const t = seconds % 21;
  put(out.left, BOOKS, BOOKS, 0);
  put(out.right, SIDE, SIDE, 0);
  ease(out.right, ON_BOOKS, bump(t, 7, 19.5, 1));
  const hailing = bump(t, 1, 4.6, 0.7);
  ease(out.right, HAIL, hailing);
  out.right.x += hailing * 0.07 * wave(t, 0.95);
  out.lean = 0.02;
  out.twist = 0;
  out.lookYaw = 0.5 * bump(t, 0.4, 5.6, 0.8) - 0.55 * bump(t, 13, 18, 1);
  out.lookPitch = 0.34 * bump(t, 8, 12, 0.8);
}

// ---- The lock: a windlass in one hand, an eye on the water, a hand to the sun ----
const WINDLASS: Grip = [-0.26, 0.85, 0.1, 0, -0.97, 0.2, 1, 0, 0, 0.9];
const BROW: Grip = [0.09, 1.555, 0.17, -0.95, 0.12, 0.24, 0, -0.9, 0.35, 0.12];
const ON_HIP: Grip = [0.24, 1.02, 0.06, -0.6, -0.45, 0.62, -0.8, 0, -0.5, 0.35];
export function lockHands(out: FlourTestState, seconds: number) {
  const t = seconds % 24;
  put(out.right, WINDLASS, WINDLASS, 0);
  put(out.left, ON_HIP, ON_HIP, 0);
  ease(out.left, BROW, bump(t, 3, 9, 1));
  out.right.z += 0.03 * wave(t, 3) * bump(t, 11, 20, 1);
  out.lean = 0.02 + 0.1 * bump(t, 12, 20, 1.2);
  out.twist = 0;
  out.lookYaw = -0.6 * bump(t, 2.4, 9.6, 1.1) + 0.25 * bump(t, 12, 20, 1.2);
  out.lookPitch = 0.02 + 0.34 * bump(t, 12, 20, 1.2);
}

// ---- The castle gate: a ring of keys gone through one by one, a welcome ------------
const RING: Grip = [0.07, 1.2, 0.29, -0.6, 0.35, 0.7, -0.7, 0, -0.7, 0.75];
const RING_DOWN: Grip = [0.27, 0.86, 0.09, 0.05, -0.97, 0.2, -1, 0, 0, 0.8];
const PICK: Grip = [-0.03, 1.13, 0.33, 0.75, 0.15, 0.6, 0.6, -0.3, -0.7, 0.7];
const WELCOME: Grip = [-0.4, 1.14, 0.36, -0.4, 0.05, 0.9, 0.35, 0.9, 0, 0.1];
export function castleHands(out: FlourTestState, seconds: number) {
  const t = seconds % 23;
  put(out.left, RING_DOWN, RING_DOWN, 0);
  put(out.right, SIDE, SIDE, 0);
  const looking = bump(t, 9, 22, 1);
  ease(out.left, RING, looking);
  ease(out.right, PICK, bump(t, 9.6, 21.4, 0.9));
  // One key after another goes past the thumb.
  const next = looking * Math.max(0, wave(t, 1.7)) ** 3;
  out.right.x -= 0.035 * next;
  out.right.y += 0.02 * next;
  ease(out.right, WELCOME, bump(t, 2, 6, 0.8));
  out.lean = 0.02 + 0.04 * bump(t, 1.8, 6.2, 0.9);
  out.twist = -0.12 * bump(t, 2, 6, 0.9);
  out.lookYaw = 0.3 * bump(t, 6.2, 9.4, 0.8);
  out.lookPitch = 0.04 + 0.4 * looking;
}

// ---- The platform ------------------------------------------------------------------
const HANDLE: Grip = [0.31, 0.94, 0.02, 0.1, -0.75, 0.64, 0, -0.65, -0.75, 0.8];
const WATCH: Grip = [-0.02, 1.2, 0.29, 0.94, 0.06, 0.2, 0, -0.6, -0.8, 0.35];
/** With a case: one hand on its handle, the time looked at, then the line. */
export function waitingHands(out: FlourTestState, seconds: number) {
  const t = seconds % 19;
  put(out.left, HANDLE, HANDLE, 0);
  put(out.right, SIDE, SIDE, 0);
  const reading = bump(t, 2, 6, 0.8);
  ease(out.right, WATCH, reading);
  out.lean = 0.02 + 0.03 * reading;
  out.twist = 0;
  out.lookYaw = 0.75 * bump(t, 7, 14, 1.2) - 0.14 * reading;
  out.lookPitch = 0.42 * reading;
}
export function talkingHands(out: FlourTestState, seconds: number, first: boolean) {
  put(out.left, first ? LEFT_SIDE : ON_HIP, LEFT_SIDE, 0);
  put(out.right, SIDE, SIDE, 0);
  out.lean = out.twist = 0;
  telling(out, seconds, first);
}
