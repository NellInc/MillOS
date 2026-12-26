/**
 * WHAT PEOPLE DO WHILE THEY WAIT (art entry C3): fold the arms, rub the back of the
 * neck, look at the watch, rock on the toes. Each person has two or three of these for
 * good, and does one of them now and then; between times they stand on one leg and
 * then the other. Seated colleagues and one-handed ones have their own (D-058).
 *
 * All of it follows from the person and the second alone, so pause, rewind and a
 * replay show the same. Hands are grips in the person's own frame, as the mill
 * posts have them, for a body of height 1: +z ahead, +x to their left, y from the
 * soles, metres.
 *
 * Working if `waitingHabits.test.ts` finds no jump in anybody's day, two people side
 * by side out of step, and every hand within reach.
 */
import {
  bump,
  follow,
  look,
  mirror,
  wave,
  type Grip,
  type Look,
  type Row,
} from '../market/marketHands';
import type { FlourTestState, TestHand } from './flourTest';

export interface Habit {
  readonly seconds: number;
  /** A hand without a track hangs or lies as it did. */
  readonly right?: readonly Row[];
  readonly left?: readonly Row[];
  readonly look: readonly Look[];
  /** Up on the toes, radians, at a second of it. */
  readonly heel?: (t: number) => number;
  readonly stir?: (out: FlourTestState, t: number) => void;
}

/** From standing hips to those on a bench or on wheels, metres. */
const SAT = 0.4;
const down = (g: Grip, by = SAT, ahead = 0): Grip => [
  g[0],
  g[1] - by,
  g[2] + ahead,
  g[3],
  g[4],
  g[5],
  g[6],
  g[7],
  g[8],
  g[9],
];
const seated = (rows: readonly Row[] | undefined, ahead = 0) =>
  rows?.map(([t, g]): Row => [t, down(g, SAT, ahead)]);
const still = (grip: Grip, seconds: number): readonly Row[] => [
  [0, grip],
  [seconds, grip],
];

// Arms folded: the right hand laid over the left arm, the left one tucked under the right.
export const FOLD_R: Grip = [0.13, 1.21, 0.155, 0.8, 0.3, -0.5, -0.25, -0.15, -1, 0.5];
export const FOLD_L: Grip = [-0.085, 1.13, 0.125, -0.84, 0.08, -0.5, 0.2, 0.1, -1, 0.4];
// Backs of the wrists on the hips, the fingers behind.
const HIP_R: Grip = [-0.215, 1.02, -0.02, 0.28, -0.3, -0.9, 0.86, -0.1, 0.34, 0.35];
// One hand round the other behind the back.
const BACK_R: Grip = [-0.05, 0.93, -0.19, 0.8, -0.58, 0.02, 0.1, 0.1, -1, 0.4];
const BACK_L: Grip = [0.05, 0.96, -0.17, -0.8, -0.58, 0.02, -0.1, 0.1, -1, 0.5];
/** A hand up behind the neck, on its own side. */
const NAPE_R: Grip = [-0.085, 1.45, -0.02, 0.6, 0.3, -0.74, 0.78, -0.1, 0.6, 0.35];
const CHIN_R: Grip = [-0.045, 1.375, 0.165, 0.34, 0.9, -0.12, 0.35, 0.1, -0.93, 0.62];
/** The other arm under that elbow. */
const PROP_L: Grip = [-0.065, 1.12, 0.165, -0.9, 0.22, -0.22, 0.1, 0.6, -0.8, 0.5];
const WATCH_L: Grip = [-0.02, 1.2, 0.3, -0.93, 0.1, 0.24, 0, -0.85, 0.5, 0.2];
const CUFF_R: Grip = [0.1, 1.215, 0.31, 0.5, -0.45, 0.6, -0.1, -0.8, -0.5, 0.6];
/** The small of the back, to lean against. */
const SMALL_R: Grip = [-0.17, 1.06, -0.1, 0.42, -0.62, -0.6, 0.7, 0.1, 0.6, 0.2];
const BRIM_R: Grip = [-0.1, 1.67, 0.17, 0.42, 0.45, -0.3, 0.5, -0.75, -0.4, 0.5];
const RUB_R: Grip = [-0.03, 1.1, 0.25, 0.5, 0.42, 0.72, 1, 0.05, -0.2, 0.12];
const FRONT_R: Grip = [-0.035, 0.94, 0.2, 0.78, -0.55, 0.1, 0.1, -0.1, -1, 0.34];
const FRONT_L: Grip = [0.05, 0.92, 0.17, -0.78, -0.55, 0.1, -0.1, -0.1, -1, 0.42];

/** Somebody with nothing in front of them looks down the hall one way, then the other. */
const about = (seconds: number, lean = 0, pitch = 0.02): readonly Look[] => [
  [0, lean, 0, 0, pitch],
  [seconds * 0.22, lean, 0.06, 0.4, pitch],
  [seconds * 0.46, lean, 0.05, 0.34, pitch + 0.02],
  [seconds * 0.62, lean, -0.07, -0.42, pitch],
  [seconds * 0.86, lean, -0.04, -0.3, pitch],
  [seconds, lean, 0, 0, pitch],
];

const rubbing = (out: FlourTestState, t: number, seconds: number, s = 1) => {
  const amount = s * bump(t, 0.7, seconds - 0.8, 0.4);
  const by = 0.03 * amount * wave(t, 0.62);
  out.right.y += by * 0.5;
  out.right.z += by;
  out.left.y -= by * 0.5;
  out.left.z -= by;
};
const kneading = (out: FlourTestState, t: number, seconds: number) => {
  const amount = bump(t, 1, seconds - 1, 0.5);
  out.right.x += 0.018 * amount * wave(t, 1.15);
  out.right.z -= 0.012 * amount * wave(t + 0.2, 1.15);
  out.lookYaw += 0.12 * amount * wave(t, 3.1);
};

const FOLDED: Habit = {
  seconds: 13,
  right: still(FOLD_R, 13),
  left: still(FOLD_L, 13),
  look: about(13, -0.03),
};
const ON_HIPS: Habit = {
  seconds: 11,
  right: still(HIP_R, 11),
  left: still(mirror(HIP_R), 11),
  look: about(11, -0.04, 0),
};
const TOES: Habit = {
  seconds: 11,
  right: still(BACK_R, 11),
  left: still(BACK_L, 11),
  look: about(11, -0.03, -0.02),
  heel: (t) =>
    0.3 * bump(t, 2.4, 4.4, 0.7) + 0.24 * bump(t, 4.9, 6.5, 0.6) + 0.27 * bump(t, 8, 9.6, 0.6),
};
const NECK_RUB: Habit = {
  seconds: 6.5,
  right: still(NAPE_R, 6.5),
  look: [
    [0, 0, 0, 0, 0.1],
    [1.2, 0.02, 0.04, 0.14, 0.24],
    [3.4, 0.02, 0.04, 0.3, 0.2],
    [5.2, 0, 0, -0.1, 0.12],
    [6.5, 0, 0, 0, 0.04],
  ],
  stir: (out, t) => kneading(out, t, 6.5),
};
const THINKING: Habit = {
  seconds: 9,
  right: still(CHIN_R, 9),
  left: still(PROP_L, 9),
  look: [
    [0, 0, 0, 0, 0.06],
    [1.4, 0.02, 0.05, 0.22, 0.06],
    [4.4, 0.02, 0.05, 0.26, 0.02],
    [5.6, 0.02, -0.04, -0.2, 0.12],
    [8, 0.02, -0.04, -0.22, 0.1],
    [9, 0, 0, 0, 0.04],
  ],
  stir(out, t) {
    out.right.y += 0.012 * bump(t, 1.2, 7.6, 0.6) * wave(t, 1.4);
  },
};
const THE_TIME: Habit = {
  seconds: 5,
  right: [
    [0, CUFF_R],
    [2, CUFF_R],
    [3.4, [0.05, 1.12, 0.26, 0.4, -0.7, 0.5, 0, -0.6, -0.7, 0.4]],
    [5, [0.05, 1.12, 0.26, 0.4, -0.7, 0.5, 0, -0.6, -0.7, 0.4]],
  ],
  left: still(WATCH_L, 5),
  look: [
    [0, 0.02, 0, 0, 0.16],
    [0.8, 0.07, 0.02, 0.1, 0.52],
    [3, 0.07, 0.02, 0.1, 0.52],
    [4.2, 0, 0, 0.46, 0],
    [5, 0, 0, 0.42, 0],
  ],
};
const STRETCH: Habit = {
  seconds: 7,
  right: still(SMALL_R, 7),
  left: still(mirror(SMALL_R), 7),
  look: [
    [0, 0, 0, 0, 0],
    [1.8, -0.17, 0, 0, -0.28],
    [3.8, -0.18, 0.05, 0.16, -0.3],
    [5, -0.12, -0.05, -0.2, -0.12],
    [7, 0, 0, 0, 0.02],
  ],
};
const BRIM: Habit = {
  seconds: 4.6,
  right: still(BRIM_R, 4.6),
  look: [
    [0, 0, 0, 0, 0.04],
    [1.2, 0.02, 0, -0.05, 0.16],
    [2.8, 0.02, 0, -0.05, 0.12],
    [4.6, 0, 0, 0.12, -0.02],
  ],
  stir(out, t) {
    const tug = bump(t, 1.1, 1.8, 0.3) + bump(t, 2.2, 2.9, 0.3);
    out.right.y -= 0.014 * tug;
    out.lookPitch += 0.05 * tug;
  },
};
const HANDS_RUB: Habit = {
  seconds: 5.5,
  right: still(RUB_R, 5.5),
  left: still(mirror(RUB_R), 5.5),
  look: [
    [0, 0, 0, 0, 0.1],
    [1.2, 0.04, 0, 0, 0.32],
    [3.2, 0.04, 0, 0.1, 0.2],
    [4.4, 0, 0, 0.32, 0.02],
    [5.5, 0, 0, 0.2, 0.02],
  ],
  stir: (out, t) => rubbing(out, t, 5.5),
};
const IN_FRONT: Habit = {
  seconds: 14,
  right: still(FRONT_R, 14),
  left: still(FRONT_L, 14),
  look: about(14),
};

export const STANDING = {
  folded: FOLDED,
  hips: ON_HIPS,
  toes: TOES,
  neck: NECK_RUB,
  chin: THINKING,
  watch: THE_TIME,
  stretch: STRETCH,
  brim: BRIM,
  rub: HANDS_RUB,
  front: IN_FRONT,
} as const satisfies Record<string, Habit>;
export type HabitName = keyof typeof STANDING;

const KNEE_R: Grip = [-0.03, 0.64, 0.45, 0.62, -0.3, 0.72, 0.7, -0.3, -0.6, 0.5];
const KNEE_L: Grip = [0.045, 0.62, 0.43, -0.62, -0.3, 0.72, -0.7, -0.3, -0.6, 0.5];
const HIGH_R: Grip = [-0.07, 1.62, 0.12, 0.96, 0.1, 0.06, 0, 1, 0.1, 0.5];
const LAP_R: Grip = [-0.03, 0.665, 0.27, 0.86, -0.2, 0.4, 0.1, -0.9, -0.3, 0.3];
const LAP_L: Grip = [0.05, 0.64, 0.25, -0.86, -0.2, 0.4, -0.1, -0.9, -0.3, 0.3];
/** The same, sitting: what a chair or a bench allows. */
const FORWARD: Habit = {
  seconds: 13,
  right: still(KNEE_R, 13),
  left: still(KNEE_L, 13),
  look: [
    [0, 0.12, 0, 0, 0.02],
    [1.6, 0.34, 0, 0.06, -0.12],
    [5, 0.35, 0.03, 0.4, -0.28],
    [8, 0.35, -0.03, -0.34, -0.24],
    [11, 0.34, 0, 0, -0.06],
    [13, 0.12, 0, 0, 0.02],
  ],
};
const ARMS_UP: Habit = {
  seconds: 6,
  right: still(HIGH_R, 6),
  left: still(mirror(HIGH_R), 6),
  look: [
    [0, 0, 0, 0, 0],
    [1.6, -0.07, 0, 0, -0.26],
    [3.4, -0.08, 0.06, 0.1, -0.28],
    [4.6, -0.05, -0.05, -0.1, -0.1],
    [6, 0, 0, 0, 0.04],
  ],
};
const IN_LAP: Habit = {
  seconds: 14,
  right: still(LAP_R, 14),
  left: still(LAP_L, 14),
  look: about(14, 0.03),
};
const sit = (habit: Habit): Habit => ({
  ...habit,
  right: seated(habit.right),
  left: seated(habit.left),
  heel: undefined,
});
export const SITTING = {
  folded: sit(FOLDED),
  forward: FORWARD,
  up: ARMS_UP,
  neck: sit(NECK_RUB),
  chin: sit(THINKING),
  watch: sit(THE_TIME),
  lap: IN_LAP,
  rub: sit(HANDS_RUB),
} as const satisfies Record<string, Habit>;

/** With a long cane in the right hand the left one does what is done. */
const leftHanded = ({ right, look: eyes, seconds }: Habit): Habit => ({
  seconds,
  left: right?.map(([t, g]): Row => [t, mirror(g)]),
  look: eyes.map(([t, lean, twist, yaw, pitch]): Look => [t, lean, -twist, -yaw, pitch]),
});
export const ONE_HANDED = {
  neck: leftHanded(NECK_RUB),
  chin: leftHanded(THINKING),
  hip: { seconds: 11, left: still(mirror(HIP_R), 11), look: about(11) },
} as const satisfies Record<string, Habit>;

export type Stance = 'standing' | 'sitting' | 'wheels' | 'cane';
/** In their own wheelchair somebody has the armrests in the way of leaning on their knees. */
const POSES: Readonly<Record<Stance, readonly Habit[]>> = {
  standing: Object.values(STANDING),
  sitting: Object.values(SITTING),
  wheels: [SITTING.folded, SITTING.neck, SITTING.chin, SITTING.lap, SITTING.up, SITTING.watch],
  cane: Object.values(ONE_HANDED),
};

/** A steady number from 0 to 1 for a person and a purpose. */
export function lot(id: string, purpose: string): number {
  let hash = 2166136261;
  const word = `${purpose}/${id}`;
  for (let i = 0; i < word.length; i += 1)
    hash = Math.imul(hash ^ word.charCodeAt(i), 16777619) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995) >>> 0;
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}
/** The same for a whole number, without a word being built. */
function die(seed: number, k: number): number {
  let h = Math.imul((seed ^ (k * 374761393)) >>> 0, 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface Ways {
  /** This person's own, for each way they may be sitting or standing. */
  readonly of: Readonly<Record<Stance, readonly Habit[]>>;
  readonly seed: number;
  /** Seconds from one habit to the next, and from one leg to the other. */
  readonly round: number;
  readonly legs: number;
  readonly ahead: number;
}
/** Those whose looks ask for one: who wears a helmet settles it, who has the shift looks at the clock. */
const CAST: Readonly<Record<string, readonly HabitName[]>> = {
  'mill-supervisor': ['folded', 'watch', 'chin'],
  'mill-engineer': ['hips', 'brim', 'neck'],
  'mill-packer': ['stretch', 'folded', 'brim'],
  'mill-quality': ['chin', 'front', 'watch'],
  'mill-operator-west': ['hips', 'neck', 'toes'],
  'mill-operator-east': ['folded', 'brim', 'stretch'],
  'village-shopkeeper': ['toes', 'front', 'rub'],
  'village-gardener': ['stretch', 'hips', 'neck'],
  'village-neighbour': ['toes', 'folded', 'chin'],
  'bus-arriving': ['watch', 'folded', 'neck'],
  'bus-departing': ['toes', 'watch', 'rub'],
};
const known = new Map<string, Ways>();
export function waysOf(id: string): Ways {
  let ways = known.get(id);
  if (!ways) {
    const deal = (stance: Stance): readonly Habit[] => {
      const all = POSES[stance];
      const first = Math.floor(lot(id, stance) * all.length);
      const step = 1 + Math.floor(lot(id, `${stance}+`) * (all.length - 1));
      const count = all.length > 3 && lot(id, `${stance}#`) > 0.4 ? 3 : 2;
      const mine = Array.from({ length: count }, (_, i) => all[(first + i * step) % all.length]);
      return [...new Set(mine)];
    };
    const cast = CAST[id]?.map((name): Habit => STANDING[name]);
    ways = {
      of: {
        standing: cast ?? deal('standing'),
        sitting: deal('sitting'),
        wheels: deal('wheels'),
        cane: deal('cane'),
      },
      seed: Math.floor(lot(id, 'seed') * 4294967296),
      round: 17 + 8 * lot(id, 'round'),
      legs: 9 + 6 * lot(id, 'legs'),
      ahead: 600 * lot(id, 'ahead'),
    };
    known.set(id, ways);
  }
  return ways;
}

const RISE = 1.15;
export interface HabitNow {
  habit: Habit | null;
  second: number;
  /** 0 to 1, evenly up over the first second and down over the last. */
  weight: number;
}
/** What somebody who waits is doing at a second of the clock. */
export function habitAt(ways: Ways, stance: Stance, clock: number, out: HabitNow): HabitNow {
  const t = clock + ways.ahead;
  const k = Math.floor(t / ways.round);
  const mine = ways.of[stance];
  out.habit = null;
  out.weight = out.second = 0;
  // Now and then nothing at all: a pause is not a beat.
  if (!mine.length || die(ways.seed, k * 3) < 0.1) return out;
  const habit = mine[(((k % mine.length) + mine.length) % mine.length) as number];
  const room = Math.max(0, ways.round - habit.seconds - 0.6);
  const second = t - k * ways.round - 0.3 - room * die(ways.seed, k * 3 + 1);
  if (second <= 0 || second >= habit.seconds) return out;
  out.habit = habit;
  out.second = second;
  out.weight = Math.min(1, second / RISE, (habit.seconds - second) / RISE);
  return out;
}

/** Which leg the weight is on, -1 (right) to 1 (left); in between, on both. */
export function legAt(ways: Ways, clock: number): number {
  const t = clock + ways.ahead;
  const k = Math.floor(t / ways.legs);
  const on = (i: number) => {
    const throwOf = die(ways.seed ^ 0x9e3779b9, i);
    return throwOf < 0.2 ? 0 : (i % 2 === 0 ? 1 : -1) * (0.7 + 0.3 * throwOf);
  };
  const into = Math.min(1, (t - k * ways.legs) / 1.5);
  const s = into * into * into * (into * (into * 6 - 15) + 10);
  return on(k - 1) + (on(k) - on(k - 1)) * s;
}

/**
 * Where somebody looks who only stands or sits there, radians to their left: ahead, then
 * at one thing or another for some seconds, the head going over and staying.
 */
export function gazeAt(ways: Ways, clock: number): number {
  const every = 0.46 * ways.legs;
  const t = clock + ways.ahead * 1.7;
  const k = Math.floor(t / every);
  const to = (i: number) => {
    const throwOf = die(ways.seed ^ 0x51ed270b, i);
    return i % 3 === 0 ? 0.2 * (throwOf - 0.5) : (i % 2 ? 1 : -1) * (0.22 + 0.42 * throwOf);
  };
  const into = Math.min(1, (t - k * every) / 0.85);
  const s = into * into * into * (into * (into * 6 - 15) + 10);
  return to(k - 1) + (to(k) - to(k - 1)) * s;
}

export function fit(hand: TestHand, tall: number, broad: number) {
  hand.x *= broad;
  hand.y *= tall;
  hand.z *= broad;
}

/** Hands and eyes of a habit, for somebody this tall and this broad. */
export function layHabit(
  { right, left, look: eyes, stir }: Habit,
  second: number,
  tall: number,
  broad: number,
  out: FlourTestState
) {
  if (right) follow(out.right, right, second);
  if (left) follow(out.left, left, second);
  look(out, eyes, second);
  stir?.(out, second);
  if (right) fit(out.right, tall, broad);
  if (left) fit(out.left, tall, broad);
}
