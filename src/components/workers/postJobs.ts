/**
 * HANDS THAT WORK (art entry C1): what each mill post does with its hands.
 *
 * A post has one real thing in reach (`constants/workPosts.ts`) and a short job of
 * a few steps on it. A job is a set of grips in the person's own frame, as the
 * flour test has them: +z ahead, +x to their left, y from the soles, metres, with
 * the way the fingers point and the way the palm faces. The body follows them
 * through `applyFlourTest`, and what a hand holds is drawn where that hand has
 * just gone (`work/PostThings.tsx`).
 *
 * Everything here is a function of the hour, so pause, rewind and a replay agree;
 * only how far the hands have been taken up (`weight`) is eased by the frame.
 *
 * Working if `postJobs.test.ts` finds each job's hands on something for more than
 * half of it, every grip within an arm's reach, and no jump anywhere in the loop.
 */
import { ROUND_LANE, ROUND_POST, roundStops, WORK_POSTS } from '../../constants/workPosts';
import { artOn } from '../../runtime/artSwitches';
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
import { createFlourTestState, type FlourTestCue, type FlourTestState } from './flourTest';

/** What a hand can carry at a post. Drawn by `work/postThingGeometry.ts`. */
export type HeldThing = 'cloth' | 'trier' | 'pencil' | 'brush';
export type PostThing = HeldThing | 'pinch' | 'emptySack' | 'scaleSack';

/** [thing, hand, from, to]: seconds of the job for which that hand has it. */
type Hold = readonly [thing: PostThing, hand: 'left' | 'right', from: number, to: number];

export interface PostJob {
  readonly seconds: number;
  readonly right: readonly Row[];
  readonly left: readonly Row[];
  readonly look: readonly Look[];
  readonly holds?: readonly Hold[];
  /** Seconds for which each hand is on its thing, for the test. */
  readonly busy: readonly (readonly [number, number])[];
  /** What the tracks cannot say: turning, rubbing, wiping. */
  readonly stir?: (out: FlourTestState, t: number) => void;
}

type V3 = readonly [number, number, number];
const unit = ([x, y, z]: V3): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
/**
 * A fist round a bar. `along` runs from the thumb out past the little finger for a
 * right hand (the other way for a left), `fingers` is roughly where the fingers go.
 */
export function grasp(at: V3, along: V3, fingers: V3, curl = 0.85): Grip {
  const a = unit(along);
  const d = a[0] * fingers[0] + a[1] * fingers[1] + a[2] * fingers[2];
  const f = unit([fingers[0] - a[0] * d, fingers[1] - a[1] * d, fingers[2] - a[2] * d]);
  // out of the back of the hand = along x fingers
  const n: V3 = [a[1] * f[2] - a[2] * f[1], a[2] * f[0] - a[0] * f[2], a[0] * f[1] - a[1] * f[0]];
  return [...at, ...f, -n[0], -n[1], -n[2], curl] as Grip;
}
/** A flat hand on a face: where, the way the fingers point, the way the palm presses. */
const flat = (at: V3, fingers: V3, palm: V3, curl = 0.1): Grip =>
  [...at, ...unit(fingers), ...unit(palm), curl] as Grip;
export { flat as flatHand };

// ---------------------------------------------------------------------------
// Grips everybody has
// ---------------------------------------------------------------------------

/** An arm at rest beside the body, and the hip pocket things come out of. */
const SIDE: Grip = [-0.25, 0.8, 0.06, 0.02, -0.98, 0.16, 1, 0, 0, 0.26];
const POCKET: Grip = [-0.2, 0.93, -0.04, 0.25, -0.9, -0.2, 0.75, 0.1, 0.6, 0.6];
const SIDE_L = mirror(SIDE);
/** For the arm that has nothing to do while the other has hold of something. */
export const RESTING_ARM = { right: SIDE, left: SIDE_L } as const;

/** One hand rubs the other, or a pinch in it, at the breast. */
const CUP_L: Grip = [0.05, 1.12, 0.3, -0.72, 0.02, 0.68, 0, 1, 0.05, 0.32];
const RUB_R: Grip = [-0.02, 1.165, 0.32, 0.72, -0.12, 0.66, 0.1, -1, 0, 0.42];

/** The hand has come to rest on what it holds; nothing jumps between two rows. */
const hold = (from: number, to: number, grip: Grip): Row[] => [
  [from, grip],
  [to, grip],
];

// ---------------------------------------------------------------------------
// The mills. The stand is 0.52 m from the doors' faces and 0.44 m from the setting
// wheel's rim; heights are from the pad, 0.16 m over the hall floor.
// ---------------------------------------------------------------------------

/** Setting wheel: 0.4 m to one side, its middle, on the near face of the rim. */
const WHEEL_Y = 1.26;
const WHEEL_Z = 0.4;
const wheelRight = (turn: number): Grip => {
  const r = 0.07;
  const a = 0.95 + turn;
  return [
    -0.4 + Math.cos(a) * r * 0.6,
    WHEEL_Y + Math.sin(a) * r * 0.55 - 0.02,
    WHEEL_Z - 0.03,
    0.34 * Math.cos(turn) - 0.5 * Math.sin(turn),
    0.7 * Math.cos(turn) + 0.34 * Math.sin(turn),
    0.6,
    -0.05,
    -0.6,
    0.8,
    0.72,
  ];
};
const ON_WHEEL = wheelRight(0);
const ON_WHEEL_L = mirror(ON_WHEEL);
/** Flat on the brass-edged pane, and on the panel over the doors. */
const paneAt = (x: number, y: number): Grip =>
  flat([x, y, 0.475], [0.3, 0.75, 0.42], [0, -0.3, 1], 0.12);
const ON_PANEL: Grip = flat([0.12, 1.24, 0.485], [-0.2, 0.9, 0.35], [0, -0.3, 1], 0.12);
/** One finger on a key: the controls hang at the middle of the bank. */
const KEY_L: Grip = [0.47, 1.5, 0.4, 0.22, 0.28, 0.93, 0, -0.96, 0.28, 0.62];
const KEY_L_NEAR: Grip = [0.46, 1.5, 0.34, 0.2, 0.32, 0.92, 0, -0.95, 0.32, 0.62];

const MILL_WEST: PostJob = {
  seconds: 27,
  right: [
    ...hold(0, 7.4, ON_WHEEL),
    [8.5, POCKET],
    [8.9, POCKET],
    [10, paneAt(-0.1, 0.99)],
    [16, paneAt(-0.1, 0.99)],
    [17.1, POCKET],
    [17.6, POCKET],
    [18.8, SIDE],
    [24.6, SIDE],
    [26, ON_WHEEL],
    [27, ON_WHEEL],
  ],
  left: [
    ...hold(0, 16.4, ON_PANEL),
    [17.8, KEY_L_NEAR],
    [18.3, KEY_L],
    [18.7, KEY_L_NEAR],
    [19.5, KEY_L_NEAR],
    [19.9, KEY_L],
    [20.3, KEY_L_NEAR],
    [23.6, KEY_L_NEAR],
    [25, ON_PANEL],
    [27, ON_PANEL],
  ],
  look: [
    [0, 0.12, -0.06, -0.1, 0.42],
    [4, 0.13, -0.06, -0.28, 0.12],
    [5.2, 0.13, -0.06, -0.28, 0.12],
    [6.4, 0.12, -0.04, -0.06, 0.44],
    [8.6, 0.04, -0.06, -0.18, 0.3],
    [10.2, 0.2, 0.02, -0.04, 0.46],
    [16, 0.2, 0.02, -0.04, 0.42],
    [17.6, 0.08, 0.14, 0.34, -0.06],
    [23.4, 0.05, 0.12, 0.34, -0.1],
    [25, 0.1, 0, 0, 0.3],
    [27, 0.12, -0.06, -0.1, 0.42],
  ],
  holds: [['cloth', 'right', 8.75, 17.3]],
  busy: [
    [0, 16.6],
    [17.8, 20.4],
    [25, 27],
  ],
  stir(out, t) {
    // The wheel gives a little either way under the hand.
    const turning = bump(t, 0.6, 3.6, 0.5) + bump(t, 5.2, 7.2, 0.4);
    if (turning > 0) set(out, 'right', wheelRight(0.34 * turning * wave(t, 1.5)));
    const wiping = bump(t, 10, 16, 0.5);
    out.right.x += 0.12 * wiping * wave(t, 1.5);
    out.right.y += wiping * (0.05 * wave(t + 0.37, 1.5) - 0.12 * bump(t, 12.4, 15.6, 1.1));
    out.twist += 0.03 * wiping * wave(t, 1.5);
  },
};

/** The controls to the right here: the wheel is the left hand's. */
const KEY_R = mirror(KEY_L);
const KEY_R_NEAR = mirror(KEY_L_NEAR);
const DOOR_R: Grip = flat([-0.14, 0.98, 0.475], [0.3, 0.8, 0.4], [0, -0.3, 1], 0.12);
const MILL_EAST: PostJob = {
  seconds: 25,
  right: [
    [0, KEY_R_NEAR],
    [0.5, KEY_R],
    [0.9, KEY_R_NEAR],
    [1.7, KEY_R_NEAR],
    [2.1, KEY_R],
    [2.5, KEY_R_NEAR],
    [6.6, KEY_R_NEAR],
    [7.8, DOOR_R],
    [15.5, DOOR_R],
    [17, RUB_R],
    [21.6, RUB_R],
    [23.2, SIDE],
    [23.6, SIDE],
    [25, KEY_R_NEAR],
  ],
  left: [
    ...hold(0, 15.2, ON_WHEEL_L),
    [16.8, CUP_L],
    [21.8, CUP_L],
    [23.4, ON_WHEEL_L],
    [25, ON_WHEEL_L],
  ],
  look: [
    [0, 0.08, -0.1, -0.34, -0.08],
    [2.6, 0.08, -0.1, -0.34, -0.1],
    [4.2, 0.1, 0.03, 0.26, 0.14],
    [6.4, 0.08, -0.08, -0.32, -0.08],
    [8, 0.18, 0, -0.06, 0.42],
    [15.2, 0.18, 0, -0.02, 0.44],
    [17, 0.08, 0, 0.02, 0.5],
    [21.6, 0.07, 0, 0.02, 0.46],
    [23, 0.08, 0, 0.1, 0.1],
    [25, 0.08, -0.1, -0.34, -0.08],
  ],
  holds: [['pinch', 'left', 16.6, 22.4]],
  busy: [
    [0, 15.4],
    [16.9, 21.7],
    [23.4, 25],
  ],
  stir(out, t) {
    const turning = bump(t, 2.8, 5.8, 0.5) + bump(t, 10.2, 13.4, 0.5);
    if (turning > 0) set(out, 'left', mirror(wheelRight(0.34 * turning * wave(t, 1.6))));
    // Feeling the door for a tremble: along it and back.
    out.right.y += 0.14 * bump(t, 8.6, 11.8, 1.3);
    rub(out, bump(t, 17.2, 21.4, 0.4), t);
  },
};

function rub(out: FlourTestState, amount: number, t: number) {
  out.right.x += 0.026 * amount * wave(t, 0.62);
  out.right.z += 0.014 * amount * wave(t + 0.15, 0.62);
}
function set(out: FlourTestState, side: 'left' | 'right', grip: Grip) {
  ease(out[side], grip, 1);
}

// The engineer: the speed dial on the bank's sloping controls, turned a little, listened to and
// turned again; between times the hand lies on the sill under the screen. The desk leans to her:
// its face looks along `DESK_OUT`, and `DESK_UP` runs up it and away from her.
const DESK_UP: V3 = [0, 0.664, 0.748];
const DESK_OUT: V3 = [0, 0.748, -0.664];
/** A place on the desk, from the middle of its screen: to her left, up the slope, off the face. */
const onDesk = (left: number, up: number, out: number): V3 => [
  left,
  1.567 + up * DESK_UP[1] + out * DESK_OUT[1],
  0.566 + up * DESK_UP[2] + out * DESK_OUT[2],
];
const PRESSED: V3 = [0, -DESK_OUT[1], -DESK_OUT[2]];
/** The finger ends round the dial's knob, the palm behind and over it. */
const DIAL: Grip = flat(onDesk(-0.335, -0.02, 0.08), [0.12, 0.56, 0.82], PRESSED, 0.5);
const DIAL_ON: Grip = flat(onDesk(-0.3, -0.015, 0.08), [-0.22, 0.56, 0.8], PRESSED, 0.5);
const DIAL_OFF: Grip = flat(onDesk(-0.35, -0.03, 0.12), [0.05, 0.62, 0.78], PRESSED, 0.4);
const SILL: Grip = flat(onDesk(-0.09, -0.25, 0.035), [0.2, 0.65, 0.75], PRESSED, 0.16);
const CLOTH_R: Grip = [-0.03, 1.12, 0.3, 0.75, -0.1, 0.62, 0.1, -0.95, 0.1, 0.5];
const ENGINEER: PostJob = {
  seconds: 31,
  right: [
    ...hold(0, 1.4, DIAL),
    [2.2, DIAL_ON],
    [2.7, DIAL_ON],
    [3.3, DIAL],
    [4.1, DIAL_ON],
    [6, DIAL_ON],
    [6.6, DIAL_OFF],
    [7.8, SILL],
    [12.2, SILL],
    [13.2, DIAL_OFF],
    [13.8, DIAL_ON],
    [15, DIAL_ON],
    [15.7, DIAL],
    [16.6, DIAL],
    [17.2, DIAL_OFF],
    [18.4, SILL],
    [21.2, SILL],
    [22.6, POCKET],
    [23.1, POCKET],
    [24.4, CLOTH_R],
    [28, CLOTH_R],
    [29, POCKET],
    [29.5, POCKET],
    [31, DIAL],
  ],
  left: [...hold(0, 22.6, SIDE_L), [24.4, CUP_L], [28, CUP_L], [29.6, SIDE_L], [31, SIDE_L]],
  look: [
    [0, 0.24, 0.32, -0.56, 0.02],
    [4.1, 0.24, 0.32, -0.54, 0.02],
    [6, 0.2, 0.28, -0.24, 0],
    [8, 0.03, 0, 0.36, 0.06],
    [11.8, 0.03, 0, 0.32, 0.02],
    [13.8, 0.24, 0.32, -0.56, 0.02],
    [16.6, 0.24, 0.32, -0.52, 0.02],
    [18.4, 0.03, 0, -0.42, 0.04],
    [21, 0.03, 0, 0, 0.08],
    [23.4, 0.04, 0, 0.3, 0],
    [24.6, 0.05, 0, 0, 0.46],
    [28, 0.05, 0, -0.2, 0.12],
    [29.4, 0.05, 0, -0.2, 0.14],
    [31, 0.24, 0.32, -0.56, 0.02],
  ],
  holds: [['cloth', 'right', 22.85, 29.25]],
  busy: [
    [0, 6],
    [7.8, 12.2],
    [13.8, 16.6],
    [18.4, 21.2],
    [24.4, 28],
  ],
  stir(out, t) {
    rub(out, bump(t, 24.5, 28, 0.4), t);
    // Her head goes with the rolls while she listens to what the dial has done.
    out.lookPitch += 0.02 * (bump(t, 8, 11.8, 0.6) + bump(t, 18.6, 21, 0.6)) * wave(t, 1.15);
  },
};

// ---------------------------------------------------------------------------
// The packing floor
// ---------------------------------------------------------------------------

/** Quality: a brass trier into the sack on the table, its flour into the palm. */
const SACK_X = -0.09;
const PROBE_Y = 1.075;
const probe = (z: number, pitch = 0): Grip =>
  // The blade lies past the thumb, straight ahead and a little down.
  grasp([SACK_X, PROBE_Y, z], [0, 0.1 + pitch, -1], [0.55, -0.8, 0], 0.88);
const IN = probe(0.4);
const OUT = probe(0.14);
const TIP: Grip = grasp([-0.24, 1.25, 0.26], [-0.72, 0.45, -0.3], [0.2, -0.3, 0.9], 0.88);
const STEADY: Grip = flat([0.13, 1.19, 0.5], [-0.15, -0.05, 1], [0, -1, 0], 0.14);
const PALM_L: Grip = [0.03, 1.13, 0.3, -0.74, 0.02, 0.66, 0, 1, 0.05, 0.26];
const NOSE_L: Grip = [0.01, 1.4, 0.24, -0.75, 0.24, 0.55, 0, 0.92, -0.38, 0.3];
const FEEL_R: Grip = [-0.03, 1.18, 0.33, 0.66, -0.2, 0.66, 0.1, -1, 0, 0.55];
const ON_TABLE_R: Grip = flat([-0.22, 1.01, 0.44], [0.12, -0.1, 0.98], [0, -1, 0], 0.16);
const QUALITY: PostJob = {
  seconds: 32,
  right: [
    [0, POCKET],
    [0.4, POCKET],
    [1.6, OUT],
    [2.7, IN],
    [4.9, IN],
    [6, OUT],
    [7.2, TIP],
    [9.4, TIP],
    [10.6, POCKET],
    [11, POCKET],
    [12.2, FEEL_R],
    [17, FEEL_R],
    [18.2, ON_TABLE_R],
    [24.4, ON_TABLE_R],
    [25.4, RUB_R],
    [28.4, RUB_R],
    [29.6, SIDE],
    [30.8, SIDE],
    [32, POCKET],
  ],
  left: [
    ...hold(0, 5.8, STEADY),
    [7.2, PALM_L],
    [17.4, PALM_L],
    [18.8, NOSE_L],
    [21.6, NOSE_L],
    [23, PALM_L],
    [25.2, PALM_L],
    [25.6, CUP_L],
    [28.4, CUP_L],
    [30, STEADY],
    [32, STEADY],
  ],
  look: [
    [0, 0.14, 0, 0.04, 0.4],
    [2.6, 0.2, 0.05, -0.04, 0.42],
    [5, 0.2, 0.05, -0.04, 0.42],
    [7.2, 0.08, 0, 0, 0.48],
    [17, 0.07, 0, 0.02, 0.5],
    [18.8, 0.02, 0, 0, 0.24],
    [21.6, 0.02, 0, 0.02, 0.16],
    [23.2, 0.04, 0.04, 0.3, 0.02],
    [25, 0.05, 0, 0, 0.42],
    [28.4, 0.06, 0, 0, 0.4],
    [30, 0.12, 0, 0.1, 0.3],
    [32, 0.14, 0, 0.04, 0.4],
  ],
  holds: [
    ['trier', 'right', 0.2, 10.8],
    ['pinch', 'left', 8, 25.6],
  ],
  busy: [
    [0, 9.6],
    [12.2, 28.4],
    [30, 32],
  ],
  stir(out, t) {
    // Two taps on the trier, a finger through the flour, and dusty hands at the end.
    const tap = bump(t, 7.7, 9.1, 0.2);
    out.right.y -= 0.012 * tap * Math.abs(wave(t, 1.1));
    const feel = bump(t, 12.4, 16.8, 0.4);
    out.right.x += 0.02 * feel * wave(t, 1.05);
    out.right.z += 0.016 * feel * wave(t + 0.26, 1.05);
    rub(out, bump(t, 25.6, 28.3, 0.3), t);
  },
};

/** The scale: a 25 kg sack stands on it, its mouth at 1.0 m, 0.4 to 0.66 m ahead. */
const FLANK: Grip = flat([-0.275, 0.86, 0.49], [0.12, 0.05, 1], [1, 0, 0], 0.24);
const MOUTH: Grip = [-0.2, 1.0, 0.42, 0.35, -0.45, 0.82, 0.55, -0.6, 0.4, 0.62];
const MOUTH_DOWN: Grip = [-0.17, 0.985, 0.46, 0.45, -0.5, 0.74, 0.3, -0.9, 0.1, 0.6];
const ALONG_FROM: Grip = flat([-0.16, 1.03, 0.47], [0.25, -0.1, 0.95], [0, -1, 0], 0.16);
const ALONG_TO: Grip = flat([0.08, 1.03, 0.47], [0.32, -0.1, 0.93], [0, -1, 0], 0.16);
const PAT: Grip = flat([-0.09, 1.07, 0.46], [0.2, 0.05, 0.98], [0, -1, 0], 0.12);
const PACKING: PostJob = {
  seconds: 26,
  right: [
    ...hold(0, 4.6, FLANK),
    [5.6, MOUTH],
    [6.4, MOUTH],
    [7.5, MOUTH_DOWN],
    [9.6, MOUTH_DOWN],
    [10.4, ALONG_FROM],
    [12, ALONG_TO],
    [12.5, ALONG_TO],
    [13.2, ALONG_FROM],
    [14.8, ALONG_TO],
    [15.8, PAT],
    // The near hand stays on top while the display is read.
    [24, PAT],
    [25.6, FLANK],
    [26, FLANK],
  ],
  left: [
    ...hold(0, 4.6, mirror(FLANK)),
    [5.6, mirror(MOUTH)],
    [6.4, mirror(MOUTH)],
    [7.5, mirror(MOUTH_DOWN)],
    [16.2, mirror(MOUTH_DOWN)],
    [17.4, mirror(FLANK)],
    [26, mirror(FLANK)],
  ],
  look: [
    [0, 0.32, 0, 0, 0.32],
    [4.6, 0.32, 0, 0, 0.34],
    [6, 0.24, 0, 0, 0.42],
    [15.6, 0.18, 0, 0, 0.44],
    [18.2, 0.13, 0.02, 0.02, -0.02],
    [23, 0.12, 0.02, 0.02, -0.04],
    [24.6, 0.16, 0, 0, 0.3],
    [26, 0.32, 0, 0, 0.32],
  ],
  holds: [['scaleSack', 'right', 0, 26]],
  busy: [[0, 26]],
  stir(out, t) {
    // Walking the sack square on the plate: one side, then the other.
    const rock = SETTLING(t);
    out.right.y += 0.025 * rock;
    out.left.y -= 0.025 * rock;
    out.right.x += 0.02 * rock;
    out.left.x += 0.02 * rock;
    out.right.y += 0.045 * bump(t, 15.9, 18, 0.15) * (0.5 + 0.5 * wave(t, 0.62));
  },
};
/** How far the sack on the scale leans under the hands, -1 to 1. */
const SETTLING = (t: number) => bump(t, 0.5, 4.3, 0.4) * wave(t, 1.9);
export const scaleSackLean = (second: number) => 0.045 * SETTLING(second);

/** The table of empty sacks: one off the pile, shaken out, looked over, laid on the other pile. */
const PILE = 0.24;
const onPile = (x: number, lift = 0): Grip => [
  x - 0.17,
  1.325 + lift,
  0.5,
  0.3,
  -0.12,
  0.94,
  0.2,
  -0.97,
  0.05,
  0.4,
];
const HUNG: Grip = [-0.2, 1.4, 0.31, 0.62, 0.2, 0.74, 0.55, -0.45, 0.7, 0.78];
const HUNG_LOW: Grip = [-0.2, 1.31, 0.33, 0.62, 0.16, 0.76, 0.55, -0.5, 0.66, 0.78];
const pair = (x: number, lift = 0) => {
  const right = onPile(x, lift);
  const left = mirror(onPile(-x, lift));
  return { right, left };
};
const TAKE = pair(-PILE);
const LAY = pair(PILE);
const SQUARE: Grip = flat([PILE - 0.2, 1.24, 0.6], [0.05, 0, 1], [1, 0, 0], 0.12);
const SQUARE_L: Grip = flat([PILE + 0.2, 1.24, 0.6], [-0.05, 0, 1], [-1, 0, 0], 0.12);
export const EMPTY_SACK = { off: 2.2, up: 3.4, down: 14.2, laid: 15.6 } as const;
const PACKING_QUIET: PostJob = {
  seconds: 24,
  right: [
    ...hold(0, 2.2, TAKE.right),
    [3.4, HUNG],
    [4, HUNG_LOW],
    [4.5, HUNG],
    [5.1, HUNG_LOW],
    [5.6, HUNG],
    [13.6, HUNG],
    [15.2, LAY.right],
    [16, LAY.right],
    [17, SQUARE],
    [21, SQUARE],
    [22.8, TAKE.right],
    [24, TAKE.right],
  ],
  left: [
    ...hold(0, 2.2, TAKE.left),
    [3.4, mirror(HUNG)],
    [4, mirror(HUNG_LOW)],
    [4.5, mirror(HUNG)],
    [5.1, mirror(HUNG_LOW)],
    [5.6, mirror(HUNG)],
    [13.6, mirror(HUNG)],
    [15.2, LAY.left],
    [16, LAY.left],
    [17, SQUARE_L],
    [21, SQUARE_L],
    [22.8, TAKE.left],
    [24, TAKE.left],
  ],
  look: [
    [0, 0.14, -0.1, -0.1, 0.24],
    [2.2, 0.14, -0.1, -0.1, 0.24],
    [3.6, 0, 0, 0, 0.16],
    [6, 0.02, 0, -0.06, 0.34],
    [9, 0.03, 0, 0.08, 0.5],
    [13, 0.02, 0, 0, 0.3],
    [15.2, 0.14, 0.1, 0.12, 0.26],
    [21, 0.15, 0.1, 0.1, 0.26],
    [22.8, 0.14, -0.1, -0.1, 0.24],
    [24, 0.14, -0.1, -0.1, 0.24],
  ],
  holds: [['emptySack', 'right', 1.6, 16]],
  busy: [[0, 24]],
  stir(out, t) {
    // Tapping the pile square from both sides.
    const tap = bump(t, 17, 20.8, 0.25) * (0.5 + 0.5 * wave(t, 0.85));
    out.right.x -= 0.035 * tap;
    out.left.x += 0.035 * tap;
  },
};

// ---------------------------------------------------------------------------
// The supervisor: the shift book, then both hands on the barrier over the mills
// ---------------------------------------------------------------------------

/** The page slopes up away from the reader: 1.03 m at the near edge, 0.24 rad. */
const page = (x: number, up: number): V3 => [x, 1.035 + up * 0.24, 0.47 + up * 0.97];
const writing = (x: number, up: number): Grip => {
  const [px, py, pz] = page(x, up);
  return [px - 0.045, py + 0.05, pz - 0.055, 0.5, -0.42, 0.75, 0.68, -0.72, 0, 0.66];
};
/** The hand at the start of a line, and the pencil's point from the middle of its palm. */
export const WRITING_GRIP = { grip: writing(0, 0), tip: [0.045, -0.05, 0.055] } as const;
const PAGE_L: Grip = flat([0.17, 1.075, 0.5], [-0.4, 0.05, 0.9], [0, -1, 0.1], 0.14);
const CHIN: Grip = [-0.05, 1.4, 0.16, 0.42, 0.85, 0.1, 0.1, 0.2, -1, 0.6];
const SHIFT_BOOK: PostJob = {
  seconds: 28,
  right: [
    [0, writing(-0.12, 0.13)],
    [2.8, writing(0.05, 0.13)],
    [3.3, writing(-0.12, 0.1)],
    [6.1, writing(0.05, 0.1)],
    [6.6, writing(-0.12, 0.07)],
    [9.4, writing(0.03, 0.07)],
    [11, CHIN],
    [16, CHIN],
    [17.4, writing(-0.12, 0.04)],
    [20.2, writing(0.05, 0.04)],
    [20.7, writing(-0.12, 0.01)],
    [22.6, writing(0, 0.01)],
    [23.6, writing(-0.02, 0.05)],
    [26.6, writing(-0.02, 0.05)],
    [28, writing(-0.12, 0.13)],
  ],
  left: hold(0, 28, PAGE_L),
  look: [
    [0, 0.14, 0, -0.04, 0.5],
    [9.4, 0.14, 0, -0.02, 0.48],
    [11.2, 0.04, 0, 0.3, 0.02],
    [15.8, 0.04, 0, 0.42, 0.02],
    [17.4, 0.13, 0, -0.04, 0.46],
    [22.6, 0.14, 0, -0.02, 0.5],
    [24, 0.06, 0, -0.42, 0.02],
    [26.4, 0.06, 0, -0.42, 0.02],
    [28, 0.14, 0, -0.04, 0.5],
  ],
  holds: [['pencil', 'right', 0, 28]],
  busy: [[0, 28]],
  stir(out, t) {
    const on =
      bump(t, 0.1, 2.8, 0.12) +
      bump(t, 3.3, 6.1, 0.12) +
      bump(t, 6.6, 9.4, 0.12) +
      bump(t, 17.5, 20.2, 0.12) +
      bump(t, 20.7, 22.6, 0.12);
    out.right.x += 0.004 * on * wave(t, 0.31);
    out.right.y += 0.004 * on * wave(t, 0.23);
    out.right.z += 0.005 * on * wave(t + 0.1, 0.27);
  },
};

/** The barrier's top is at 1.08 m, 0.36 to 0.64 m ahead. */
const RAIL_R: Grip = [-0.27, 1.115, 0.5, 0.18, -0.06, 0.98, 0, -1, -0.06, 0.34];
const RAIL_L = mirror(RAIL_R);
const RAIL_SLIP: Grip = [-0.13, 1.115, 0.49, 0.5, -0.06, 0.86, 0, -1, -0.06, 0.34];
const SHADE: Grip = [-0.1, 1.68, 0.2, 0.82, 0.14, 0.3, 0.05, -0.98, 0.1, 0.12];
const POINT: Grip = [-0.3, 1.34, 0.6, -0.2, 0.16, 0.97, 0.75, -0.6, 0.2, 0.12];
const BARRIER: PostJob = {
  seconds: 34,
  right: [
    ...hold(0, 9, RAIL_R),
    [10.2, SHADE],
    [14.6, SHADE],
    [16, RAIL_SLIP],
    [23, RAIL_SLIP],
    [24.2, POINT],
    [26.8, POINT],
    [28.2, RAIL_R],
    [34, RAIL_R],
  ],
  left: hold(0, 34, RAIL_L),
  look: [
    [0, 0.22, 0, 0.1, 0.1],
    [4, 0.24, 0.04, 0.42, 0.06],
    [8.4, 0.22, 0, -0.1, 0.08],
    [10.4, 0.1, -0.05, -0.3, -0.16],
    [14.4, 0.1, -0.05, -0.12, -0.18],
    [16.2, 0.24, 0, 0.1, 0.1],
    [22.6, 0.24, -0.05, -0.36, 0.08],
    [24.2, 0.12, -0.12, -0.36, 0.02],
    [26.8, 0.12, -0.12, -0.36, 0.02],
    [29, 0.22, 0, 0, 0.12],
    [34, 0.22, 0, 0.1, 0.1],
  ],
  busy: [[0, 34]],
};

// ---------------------------------------------------------------------------
// The rounds: a gauge, a valve and a drain on the air main, one post at each stop
// ---------------------------------------------------------------------------

/** For somebody in a wheelchair the hip pocket is a pouch on the lap, and so is the hand's rest. */
const POUCH: Grip = [-0.17, 0.7, 0.2, 0.1, -0.35, 0.93, 0.1, -0.95, 0.1, 0.55];
const LAP: Grip = [-0.17, 0.68, 0.3, 0.05, -0.12, 0.98, 0, -1, 0, 0.24];
const seated = (job: PostJob): PostJob => ({
  ...job,
  right: job.right.map(([t, g]): Row => [t, g === POCKET ? POUCH : g === SIDE ? LAP : g]),
});

/** What is where on an instrument post, from whoever stands or sits at it. */
export const ROUND_REACH = {
  gauge: [0.05, 1.27, 0.5],
  valve: [-0.17, 1.03, 0.47],
  drain: [0.2, 0.93, 0.47],
  /** From the stand to the post's foot. */
  foot: ROUND_LANE - ROUND_POST.x,
} as const;
const { gauge: G, valve: V, drain: D } = ROUND_REACH;
const TAP: Grip = [G[0] - 0.05, G[1] - 0.02, G[2] - 0.13, 0.3, 0.2, 0.93, 0.2, -0.95, 0.2, 0.68];
const VALVE: Grip = [V[0], V[1] + 0.035, V[2] - 0.02, 0.12, -0.2, 0.97, 0, -1, -0.1, 0.62];
const valve = (turn: number): Grip => {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [
    VALVE[0] + 0.012 * s,
    VALVE[1],
    VALVE[2],
    0.12 * c + 0.97 * s,
    VALVE[4],
    0.97 * c - 0.12 * s,
    VALVE[6],
    VALVE[7],
    VALVE[8],
    VALVE[9],
  ];
};
/** Round the filter's bowl, and round the riser beside the gauge. */
const DRAIN: Grip = [
  D[0] + 0.036,
  D[1] + 0.035,
  D[2] - 0.005,
  -0.3,
  0.05,
  0.95,
  -0.95,
  0,
  -0.3,
  0.72,
];
const POST_L: Grip = [D[0] + 0.002, 1.12, D[2] + 0.005, -0.2, 0.3, 0.93, -0.97, 0, -0.2, 0.72];
const WIPE: Grip = flat([G[0] - 0.02, G[1], G[2] - 0.055], [0.35, 0.75, 0.45], [0, -0.3, 1], 0.2);
const ROUND: PostJob = {
  seconds: 30,
  right: [
    ...hold(0, 3.2, TAP),
    [4.4, VALVE],
    [16, VALVE],
    [17.2, POCKET],
    [17.7, POCKET],
    [19, WIPE],
    [23.4, WIPE],
    [24.6, POCKET],
    [25.1, POCKET],
    [26.2, SIDE],
    [28.4, SIDE],
    [29.6, TAP],
    [30, TAP],
  ],
  left: [...hold(0, 7, POST_L), [8.2, DRAIN], [15, DRAIN], [16.2, POST_L], [30, POST_L]],
  look: [
    [0, 0.12, 0, 0.06, 0.15],
    [3.4, 0.12, 0, 0.06, 0.15],
    [5, 0.17, -0.04, -0.2, 0.42],
    [7.6, 0.27, -0.17, 0.2, 0.34],
    [15, 0.27, -0.17, 0.24, 0.34],
    [16.6, 0.08, 0, 0.06, 0.16],
    [23.4, 0.09, 0, 0.06, 0.18],
    [25, 0.05, 0, 0.36, 0],
    [28.2, 0.05, 0, -0.34, 0],
    [30, 0.12, 0, 0.06, 0.15],
  ],
  holds: [['cloth', 'right', 17.45, 24.85]],
  busy: [[0, 30]],
  stir(out, t) {
    const tapping = bump(t, 0.3, 2.8, 0.2);
    out.right.z += 0.03 * tapping * Math.max(0, wave(t, 0.55));
    const turning = bump(t, 5, 7.6, 0.4) + bump(t, 13, 15.6, 0.4);
    if (turning > 0) set(out, 'right', valve(0.55 * turning * wave(t, 1.3)));
    const wiping = bump(t, 19, 23.4, 0.4);
    out.right.x += 0.03 * wiping * wave(t, 0.95);
    out.right.y += 0.03 * wiping * wave(t + 0.24, 0.95);
  },
};

// ---------------------------------------------------------------------------
// The baker, while the mill's flour has not come
// ---------------------------------------------------------------------------

/** The counter's near edge is 0.41 m ahead, its boards at 0.825 m, its far rail 0.5 m on. */
const BOARD_Y = 0.825;
const sweep = (x: number, z: number): Grip =>
  grasp([x, BOARD_Y + 0.088, z], [-0.95, 0.12, -0.25], [0.05, -0.9, 0.42], 0.86);
const REST_BRUSH: Grip = grasp([-0.24, 0.92, 0.36], [-0.55, 0.45, -0.7], [0.2, -0.8, 0.5], 0.86);
const RIM_L: Grip = flat([0.27, 0.86, 0.46], [-0.1, -0.1, 1], [0, -1, 0], 0.3);
const HIP_L: Grip = [0.21, 0.98, 0.05, -0.55, -0.55, 0.6, -0.7, 0.1, -0.7, 0.35];
/** Shading the eyes, which look up the road to the left. */
const BROW_L: Grip = [0.17, 1.6, 0.14, -0.82, 0.2, 0.05, 0.05, -0.98, -0.1, 0.12];
const WAITING: PostJob = {
  seconds: 30,
  right: [
    [0, sweep(-0.22, 0.6)],
    [1.6, sweep(0.12, 0.6)],
    [2.4, sweep(-0.22, 0.68)],
    [4, sweep(0.06, 0.67)],
    [4.8, sweep(-0.22, 0.6)],
    [6.4, sweep(0.12, 0.6)],
    [7.2, sweep(-0.22, 0.54)],
    [8.8, sweep(0.12, 0.54)],
    [10.4, REST_BRUSH],
    [20, REST_BRUSH],
    [21.6, sweep(-0.22, 0.62)],
    [23.2, sweep(0.12, 0.62)],
    [24, sweep(-0.22, 0.56)],
    [25.6, sweep(0.12, 0.56)],
    [27, REST_BRUSH],
    [28.6, REST_BRUSH],
    [30, sweep(-0.22, 0.6)],
  ],
  left: [
    ...hold(0, 9.6, RIM_L),
    [11, BROW_L],
    [16.6, BROW_L],
    [18, HIP_L],
    [20.4, HIP_L],
    [21.6, RIM_L],
    [30, RIM_L],
  ],
  look: [
    [0, 0.34, 0, 0, 0.36],
    [9, 0.34, 0, 0, 0.36],
    [11, 0.02, 0.2, 0.62, -0.04],
    [16.4, 0.02, 0.22, 0.66, -0.04],
    [18.2, 0, 0, -0.1, 0.24],
    [20.4, 0.02, 0, -0.1, 0.3],
    [21.8, 0.34, 0, 0, 0.36],
    [25.8, 0.33, 0, 0, 0.36],
    [27, 0.04, -0.16, -0.6, 0],
    [28.4, 0.04, -0.16, -0.6, 0],
    [30, 0.34, 0, 0, 0.36],
  ],
  holds: [['brush', 'right', 0, 30]],
  busy: [
    [0, 9.6],
    [20.4, 30],
  ],
};
/** The flour is here: both arms up, hands together, twice. Played once, then the bread. */
const UP_R: Grip = [-0.24, 1.78, 0.2, 0.1, 0.96, 0.1, 0.3, 0, 1, 0.12];
const CLAP_R: Grip = [-0.035, 1.3, 0.34, 0.12, 0.62, 0.76, 1, 0.05, 0, 0.1];
export const CHEER_SECONDS = 5;
const CHEER: PostJob = {
  seconds: CHEER_SECONDS,
  right: [
    [0, SIDE],
    [0.8, UP_R],
    [2, UP_R],
    [2.6, CLAP_R],
    [3.9, CLAP_R],
    [5, SIDE],
  ],
  left: [
    [0, SIDE_L],
    [0.8, mirror(UP_R)],
    [2, mirror(UP_R)],
    [2.6, mirror(CLAP_R)],
    [3.9, mirror(CLAP_R)],
    [5, SIDE_L],
  ],
  look: [
    [0, 0, 0.1, 0.3, 0],
    [0.8, -0.06, 0.1, 0.4, -0.2],
    [2, -0.06, 0.1, 0.4, -0.16],
    [2.8, 0.04, 0, 0.1, 0.1],
    [5, 0, 0, 0, 0.1],
  ],
  busy: [],
  stir(out, t) {
    const waves = bump(t, 0.9, 2, 0.2);
    out.right.x += 0.06 * waves * wave(t, 0.55);
    out.left.x += 0.06 * waves * wave(t, 0.55);
    const claps = bump(t, 2.6, 3.9, 0.12) * (0.5 + 0.5 * wave(t, 0.36));
    out.right.x -= 0.09 * claps;
    out.left.x += 0.09 * claps;
  },
};

// ---------------------------------------------------------------------------
// Who does what
// ---------------------------------------------------------------------------

export const POST_JOBS = {
  millWest: MILL_WEST,
  millEast: MILL_EAST,
  engineer: ENGINEER,
  quality: QUALITY,
  packing: PACKING,
  packingQuiet: PACKING_QUIET,
  shiftDesk: SHIFT_BOOK,
  barrier: BARRIER,
  round: ROUND,
  roundSeated: seated(ROUND),
  waiting: WAITING,
  cheer: CHEER,
} as const satisfies Record<string, PostJob>;
export type PostJobName = keyof typeof POST_JOBS;

export function samplePostJob(job: PostJob, second: number, out: FlourTestState): number {
  const t = ((second % job.seconds) + job.seconds) % job.seconds;
  follow(out.right, job.right, t);
  follow(out.left, job.left, t);
  look(out, job.look, t);
  job.stir?.(out, t);
  return t;
}
/** Real seconds at standard pace for an hour of the day, as the market counts them. */
export const postSecond = (hour: number) => (((hour % 24) + 24) % 24) * 120;

export interface PostCue extends FlourTestCue {
  job: PostJobName | null;
  /** Second of the job now, for what the hands hold. */
  second: number;
}
export const createPostCue = (): PostCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 0,
  fromBody: true,
  bare: true,
  job: null,
  second: 0,
});

type Stand = readonly [x: number, z: number, job: PostJobName];
const at = (name: Exclude<PostJobName, 'round' | 'roundSeated' | 'waiting' | 'cheer'>): Stand => [
  WORK_POSTS[name].stand[0],
  WORK_POSTS[name].stand[2],
  name,
];
const STANDS: Readonly<Record<string, readonly Stand[]>> = {
  'mill-operator-west': [at('millWest')],
  'mill-operator-east': [at('millEast')],
  'mill-engineer': [at('engineer')],
  'mill-quality': [at('quality')],
  'mill-packer': [at('packing')],
  'mill-packing-quiet': [at('packingQuiet')],
  'mill-supervisor': [at('shiftDesk'), at('barrier')],
  ...Object.fromEntries(
    ['mill-west-round', 'mill-west-relief', 'mill-east-round', 'mill-east-relief'].map((id) => {
      const side = id.startsWith('mill-east') ? 1 : -1;
      const stops = roundStops(side, id.endsWith('relief'));
      return [id, stops.map((z): Stand => [side * ROUND_LANE, z, 'round'])];
    })
  ),
};
export const hasPost = (id: string) => Object.hasOwn(STANDS, id) || id === 'village-baker';

/** The job at the place somebody stands, or nothing. */
export function postJobAt(id: string, x: number, z: number, wheels = false): PostJobName | null {
  for (const [px, pz, job] of STANDS[id] ?? [])
    if (Math.hypot(x - px, z - pz) < 0.12) return wheels && job === 'round' ? 'roundSeated' : job;
  return null;
}

/** Posts whose job the right hand does alone, the left keeping its owner's tool (art entry C5). */
const TOOL_IN_HAND: ReadonlySet<PostJobName> = new Set(['shiftDesk', 'barrier', 'engineer']);
/** How far the engineer has turned the tablet up to wipe its screen, 0 to 1. */
export const wipesScreen = (cue: PostCue) =>
  cue.job === 'engineer' ? bump(cue.second, 22.8, 29.4, 1.3) * cue.weight : 0;

/** Seconds to take the work up, or to put it down. */
const TAKE_UP = 1.1;
/** Let go within the time a safety stop gives the body to settle. */
const LET_GO = 0.35;

export interface PostMoment {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly hour: number;
  readonly working: boolean;
  /** Seconds this person is ahead of the clock: no two people at one kind of post are in step. */
  readonly own: number;
  readonly delta: number;
  /** A jump, a cut or reduced motion: no easing. */
  readonly cut: boolean;
  readonly stopped: boolean;
  /** 1 once a wheelchair's rider has let go of the rims, 1 for anybody else. */
  readonly reach: number;
  readonly wheels: boolean;
  /** The baker's: what they are waiting for or glad of, if anything. */
  readonly job?: PostJobName | null;
  /** Seconds since a job that is played once began. */
  readonly since?: number;
}

export function stepPost(cue: PostCue, now: PostMoment): PostCue | undefined {
  const job =
    now.job !== undefined
      ? now.job
      : now.working && now.reach > 0.9
        ? postJobAt(now.id, now.x, now.z, now.wheels)
        : null;
  if (job) cue.job = job;
  // C5: the clipboard or the tablet stays in the left hand; the right one does the job.
  if (artOn('C5')) cue.left = cue.job && TOOL_IN_HAND.has(cue.job) ? 0 : undefined;
  const wanted = job ? 1 : 0;
  const dt = Number.isFinite(now.delta) ? Math.max(0, Math.min(0.1, now.delta)) : 0;
  if (now.cut) cue.weight = wanted;
  else {
    const step = dt / (now.stopped ? LET_GO : TAKE_UP);
    cue.weight = Math.max(0, Math.min(1, cue.weight + (wanted ? step : -step)));
  }
  if (cue.weight <= 0 || !cue.job) {
    cue.job = null;
    return undefined;
  }
  cue.second = samplePostJob(
    POST_JOBS[cue.job],
    now.since ?? postSecond(now.hour) + now.own,
    cue.state
  );
  return cue;
}

/** What each hand of a cue holds now, `[thing, hand]`. */
export function heldAt(cue: PostCue, visit: (thing: PostThing, hand: 'left' | 'right') => void) {
  if (!cue.job || cue.weight < 0.5) return;
  const { holds } = POST_JOBS[cue.job] as PostJob;
  for (const [thing, hand, from, to] of holds ?? [])
    if (cue.second >= from && cue.second < to) visit(thing, hand);
}
