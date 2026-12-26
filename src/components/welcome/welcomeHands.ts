/**
 * What the welcomer's hands say (art entry C16): a wave, a hand held out along
 * the way, the door kept open, the mill shown, a hand up to somebody they know.
 * Open hands throughout: a flat palm shows a place, it does not order anybody.
 *
 * Plain numbers in their own frame, as `marketHands.ts` has them: +z ahead, +x to
 * their left, y from the ground. A pose follows from the seconds into the
 * gesture alone.
 */
import type { Gesture } from '../../simulation/welcome/welcomer';
import { SIDE, bump, ease, mirror, put, wave, type Grip } from '../market/marketHands';
import type { FlourTestState } from '../workers/flourTest';

/** Waiting: one hand over the other in front of the coat. */
const FOLD_RIGHT: Grip = [-0.035, 1.03, 0.235, 0.86, -0.42, 0.12, 0.1, -0.1, -1, 0.34];
const FOLD_LEFT: Grip = [0.045, 1.0, 0.2, -0.86, -0.42, 0.1, -0.1, -0.1, -1, 0.42];
const LEFT_SIDE = mirror(SIDE);
const HELLO: Grip = [-0.36, 1.45, 0.3, 0.02, 0.99, 0.12, 0.12, 0, 0.99, 0.1];
/** "In you come": the free hand open beside them, palm up. */
const COME_IN: Grip = [-0.36, 1.12, 0.4, -0.5, 0.12, 0.85, 0.12, 0.98, 0, 0.12];

const row: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const reach = row as unknown as Grip;
/** An open hand held out toward a yaw of their own frame, `up` for how high. */
function toward(yaw: number, up: number, far: number): 1 | -1 {
  const side = yaw >= 0 ? 1 : -1;
  const [x, z] = [Math.sin(yaw), Math.cos(yaw)];
  const flat = Math.sqrt(1 - up * up);
  row[0] = side * 0.18 + x * flat * far;
  row[1] = 1.42 + up * far;
  row[2] = 0.02 + z * flat * far;
  row[3] = x * flat;
  row[4] = up;
  row[5] = z * flat;
  // The palm half up, half toward the middle.
  row[6] = -side * z * 0.6;
  row[7] = 0.78;
  row[8] = side * x * 0.6;
  row[9] = 0.08;
  return side;
}

export interface Seen {
  /** The newcomer, seen from them: a yaw of their own frame, and the eyes' fall to theirs. */
  yaw: number;
  pitch: number;
  watching: boolean;
}

const FURTHEST = 1.95;
const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));

/** `leaf`: where the door's edge is in their own frame, while they hold it. */
export function welcomeHands(
  out: FlourTestState,
  gesture: Gesture,
  t: number,
  /** Where the gesture goes, radians from ahead: `Welcomer.gestureTurn`. */
  turn: number,
  seen: Seen,
  leaf: readonly [number, number, number] | null
) {
  put(out.right, FOLD_RIGHT, FOLD_RIGHT, 0);
  put(out.left, FOLD_LEFT, FOLD_LEFT, 0);
  out.lean = 0;
  out.twist = 0;
  out.lookYaw = seen.watching ? clamp(seen.yaw, 0.88) : 0;
  out.lookPitch = seen.watching ? seen.pitch : 0;
  if (gesture === 'none') return;

  if (gesture === 'wave') {
    const up = bump(t, 0, 2.9, 0.5);
    ease(out.left, LEFT_SIDE, bump(t, 0, 2.9, 0.4));
    // The whole forearm goes, not the fingers: it has to be seen from the road.
    const swing = wave(t - 0.35, 0.72);
    row[0] = -0.4 + 0.11 * swing;
    row[1] = 1.88 - 0.02 * swing * swing;
    row[2] = 0.14;
    row[3] = 0.42 * swing - 0.06;
    row[4] = 0.95;
    row[5] = 0.06;
    row[6] = 0;
    row[7] = 0;
    row[8] = 1;
    row[9] = 0.04;
    ease(out.right, reach, up);
    out.twist = 0.05 * swing * up;
    out.lookPitch += 0.09 * bump(t, 0.3, 0.9, 0.28);
    return;
  }
  if (gesture === 'hello') {
    ease(out.right, HELLO, bump(t, 0.1, 2, 0.45));
    out.right.x += 0.02 * bump(t, 0.4, 1.7, 0.3) * wave(t, 0.7);
    // The nod.
    out.lookPitch += 0.17 * bump(t, 0.25, 0.85, 0.27);
    return;
  }
  if (gesture === 'door') {
    const on = Math.min(1, t / 0.7);
    if (leaf) {
      row[0] = leaf[0];
      row[1] = leaf[1];
      row[2] = leaf[2];
      // Fingers round the leaf's edge, the palm against it.
      row[3] = 0.12;
      row[4] = 0.55;
      row[5] = 0.82;
      row[6] = 0.94;
      row[7] = 0;
      row[8] = -0.2;
      row[9] = 0.3;
      ease(out.left, reach, bump(on, 0, 9, 1));
    } else ease(out.left, LEFT_SIDE, bump(on, 0, 9, 1));
    // In you come: the open hand goes from the doorstep to the hall, and again.
    const asks = 0.5 - 0.5 * Math.cos(Math.max(0, t - 0.5) * 2.1);
    ease(out.right, COME_IN, bump(on, 0, 9, 1));
    out.right.x += 0.16 * asks;
    out.right.z -= 0.12 * asks;
    out.right.y += 0.05 * asks;
    out.lean = 0.04;
    return;
  }
  const way = clamp(turn, FURTHEST);
  const long = gesture === 'mill' ? 4.6 : 2.5;
  const held = bump(t, 0, long, 0.55);
  const side = toward(way, gesture === 'mill' ? -0.12 : 0.02, 0.6);
  ease(side > 0 ? out.left : out.right, reach, held);
  ease(side > 0 ? out.right : out.left, side > 0 ? SIDE : LEFT_SIDE, held);
  out.twist = clamp(way * 0.22, 0.32) * held;
  // Eyes to the place first, then back to see that it was understood.
  const there = bump(t, 0.05, gesture === 'mill' ? 2.3 : 1.35, 0.35);
  out.lookYaw += (clamp(way, 0.95) - out.lookYaw) * there;
  out.lookPitch += (0.02 - out.lookPitch) * there;
  out.lookPitch += 0.12 * bump(t, long - 1.5, long - 0.9, 0.26);
}
