/**
 * HANDS AT THE HARVEST SUPPER (art E18): eating, drinking, talking across the table,
 * keeping time with the fiddle. Each is a pose read off the second, in the frame of the
 * person's own root (`marketHands.ts`), so nothing here keeps any state.
 */
import type { FlourTestState } from '../workers/flourTest';
import { SIDE, bump, ease, mirror, put, wave, type Grip } from '../market/marketHands';

/** Seated: the plate is 0.36 m ahead on linen 0.744 m up. */
const FORK: Grip = [-0.11, 0.835, 0.33, 0.35, -0.42, 0.84, 0.25, -0.86, -0.4, 0.62];
const DIP: Grip = [-0.045, 0.82, 0.37, 0.35, -0.5, 0.8, 0.25, -0.84, -0.42, 0.62];
const MOUTH: Grip = [-0.04, 1.155, 0.215, 0.62, 0.42, 0.1, 0.25, 0.15, -0.95, 0.62];
const BY_PLATE: Grip = [0.19, 0.8, 0.31, -0.55, -0.1, 0.82, 0, -1, -0.05, 0.25];
const AT_MUG: Grip = [0.205, 0.805, 0.44, -0.18, -0.05, 0.98, -1, 0, -0.1, 0.72];
const MUG_UP: Grip = [0.065, 1.15, 0.225, -0.5, 0.32, 0.55, -0.85, 0.1, -0.5, 0.72];
const TOAST: Grip = [0.17, 1.24, 0.5, -0.15, 0.25, 0.95, -1, 0, -0.1, 0.72];
const TELLS: Grip = [-0.22, 0.99, 0.36, 0.05, 0.3, 0.95, 0.5, 0.82, 0, 0.2];
const CLAP: Grip = [-0.045, 1.02, 0.34, 0.2, 0.55, 0.8, 1, 0, 0, 0.06];
const LAP: Grip = [-0.12, 0.79, 0.27, 0.6, -0.15, 0.75, 0, -1, -0.1, 0.25];
const CLAP_TOO = mirror(CLAP);
const LAP_TOO = mirror(LAP);

/** Seconds of one round of eating, and of the round in which the whole table drinks a health. */
const ROUND = 37;
const HEALTH = 95;
const BITES = [2.2, 6.9, 11.4, 22.6, 27.1] as const;
/** Beats of the fiddle's tune, seconds. */
export const BEAT = 0.56;

export interface Diner {
  /** 0 to 1: where in the round they are. */
  readonly own: number;
  /** Which neighbour they turn to: 1 on their left, -1 on their right, 0 across the table. */
  readonly talksTo: -1 | 0 | 1;
  /** Has finished, and claps along. */
  readonly claps?: boolean;
}

/** How far the mug is in the hand, 0 on the table to 1. */
export function mugHeld(seconds: number, { own, claps }: Diner): number {
  const t = (seconds + own * ROUND) % ROUND;
  const toast = bump(seconds % HEALTH, 40.9, 48.6, 0.35);
  return Math.max(toast, claps ? 0 : bump(t, 15, 20.6, 0.35));
}

export function dinerHands(out: FlourTestState, seconds: number, who: Diner) {
  const t = (seconds + who.own * ROUND) % ROUND;
  const wide = 0.62 + 0.25 * who.own;
  const health = bump(seconds % HEALTH, 40, 49.4, 0.8);
  const up = bump(seconds % HEALTH, 41.6 + who.own * 0.5, 45 + who.own * 0.4, 0.7);
  const sip = bump(seconds % HEALTH, 45.3 + who.own * 0.3, 47.6, 0.6);
  let bite = 0;
  if (who.claps) {
    put(out.right, CLAP, CLAP, 0);
    put(out.left, CLAP_TOO, CLAP_TOO, 0);
    // The hands part quickly and come together on the beat.
    const apart = Math.abs(Math.sin((Math.PI * seconds) / BEAT)) ** 0.8;
    out.right.x -= 0.1 * apart;
    out.left.x += 0.1 * apart;
    const resting = bump(t, 24, 36, 1);
    ease(out.right, LAP, resting);
    ease(out.left, LAP_TOO, resting);
  } else {
    put(out.right, FORK, FORK, 0);
    put(out.left, BY_PLATE, BY_PLATE, 0);
    for (const at of BITES) {
      ease(out.right, DIP, bump(t, at - 1.3, at + 0.3, 0.45));
      const one = bump(t, at, at + 1.6, 0.6);
      ease(out.right, MOUTH, one);
      bite += one;
    }
    ease(out.left, AT_MUG, bump(t, 14.2, 21.4, 0.8));
    ease(out.left, MUG_UP, bump(t, 15.8, 19.4, 0.8));
  }
  const talking = bump(t, 29.6, 36.4, 0.9) * (1 - health);
  ease(out.right, TELLS, talking * (who.own > 0.4 ? 1 : 0.25));
  out.right.y += talking * 0.03 * wave(t, 1.6);
  if (health > 0) {
    ease(out.left, AT_MUG, health);
    ease(out.left, TOAST, up);
    ease(out.left, MUG_UP, sip);
  }
  const drink = Math.max(bump(t, 15.8, 19.4, 0.8) * (who.claps ? 0 : 1), sip);
  const listens = bump(t, 7.9, 10.4, 0.7) + bump(t, 23.8, 26.4, 0.7);
  out.lean = 0.07 + 0.1 * bite * (1 - health) - 0.05 * drink - (who.claps ? 0.04 : 0);
  out.twist = who.talksTo * 0.16 * talking;
  out.lookYaw =
    who.talksTo * wide * Math.max(talking, listens * 0.8) * (1 - drink) * (1 - health) +
    0.12 * wave(seconds + who.own * 9, 11);
  out.lookPitch =
    0.24 * (1 - Math.min(1, talking + listens + health + (who.claps ? 0.8 : 0))) +
    0.1 * bite -
    0.16 * drink +
    0.05 * talking * wave(t, 2.3);
}

// ---- The fiddler, standing at the end of the tables ----------------------------------
/** The fiddle lies on the collar bone and points ahead to the left. */
export const FIDDLE = {
  chin: [0.085, 1.425, 0.1],
  along: [0.6, -0.09, 0.795],
  /** Where the bow crosses the strings, from the chin. */
  bridge: 0.225,
} as const;
const NECK_AT = 0.5;
const [cx, cy, cz] = FIDDLE.chin;
const [ax, ay, az] = FIDDLE.along;
const ON_NECK: Grip = [
  cx + ax * NECK_AT + 0.03,
  cy + ay * NECK_AT - 0.03,
  cz + az * NECK_AT - 0.02,
  -0.35,
  0.86,
  -0.15,
  -0.72,
  0.2,
  0.62,
  0.55,
];
/** Across the strings, from the bridge to the hand that has the bow. */
const BOW: readonly [number, number, number] = [-0.77, -0.24, 0.59];
export const STRINGS_AT = [
  cx + ax * FIDDLE.bridge,
  cy + ay * FIDDLE.bridge + 0.055,
  cz + az * FIDDLE.bridge,
] as const;
const FROG: Grip = [0, 0, 0, 0.55, -0.35, 0.72, 0.1, -0.95, -0.2, 0.5];
export function fiddlerHands(out: FlourTestState, seconds: number) {
  put(out.left, ON_NECK, ON_NECK, 0);
  put(out.right, FROG, FROG, 0);
  // Long bow, two short ones: a jig. The stroke eases at each end.
  const bar = (seconds / (BEAT * 2)) % 2;
  const stroke =
    bar < 1
      ? -Math.cos(Math.PI * bar)
      : bar < 1.5
        ? Math.cos(Math.PI * (bar - 1) * 2) * 0.55 + 0.45
        : -Math.cos(Math.PI * (bar - 1.5) * 2) * 0.05 - 0.05 - 0.9 * ((bar - 1.5) * 2);
  const away = 0.36 + 0.15 * stroke;
  out.right.x = STRINGS_AT[0] + BOW[0] * away;
  out.right.y = STRINGS_AT[1] + BOW[1] * away;
  out.right.z = STRINGS_AT[2] + BOW[2] * away;
  // Fingers on the strings, and a foot's worth of sway.
  out.left.y += 0.004 * wave(seconds, 0.31);
  out.lean = 0.05 + 0.025 * wave(seconds, BEAT * 4);
  out.twist = 0.09 * wave(seconds, BEAT * 8);
  out.lookYaw = 0.34 + 0.05 * wave(seconds, 7);
  out.lookPitch = 0.24 + 0.05 * wave(seconds, BEAT * 2);
}

/** Beside the cask with a jug in the left hand, a word for whoever is nearest. */
const SAYS: Grip = [-0.24, 1.12, 0.34, 0.1, 0.25, 0.95, 0.5, 0.82, 0, 0.2];
const JUG: Grip = [0.2, 1.02, 0.27, -0.2, -0.2, 0.95, -1, 0, -0.1, 0.8];
export function pourerHands(out: FlourTestState, seconds: number) {
  const t = seconds % 23;
  put(out.left, JUG, JUG, 0);
  put(out.right, SIDE, SIDE, 0);
  const talks = bump(t, 3, 11, 1);
  ease(out.right, SAYS, talks);
  out.right.y += 0.04 * talks * wave(t, 1.8);
  out.lean = 0.03;
  out.twist = 0;
  out.lookYaw = 0.3 * bump(t, 2, 12, 1) - 0.4 * bump(t, 14, 21, 1.1);
  out.lookPitch = 0.12 + 0.05 * talks * wave(t, 2.1);
}
