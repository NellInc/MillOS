/**
 * The grey heron of the river sign (art entry G6), modelled here: all neck and
 * patience. 0.95 m tall with its neck in an S, 1.7 m across the wings. It rests in
 * the file as if stretched out in flight; `poseHeron` stands it up.
 */
import * as THREE from 'three';
import { AnimalSkin, chain, type Animal, type Joint, type Paint, type Place } from './animalSkin';

export const HERON_NECK = 6;
/** Metres: hip above the sole, one length of the neck, shank and foot of the leg, one step. */
const HIP = 0.47,
  LINK = 0.074,
  SHANK = 0.24,
  FOOT = 0.23;
export const HERON_STEP = 0.23;

const B = {
  root: 0,
  body: 1,
  neck: 2,
  head: 8,
  fold: 9,
  wing: 11,
  fore: 13,
  hand: 15,
  shank: 17,
  foot: 19,
  toes: 21,
  fish: 23,
} as const;
/** Rings of skin along the neck: two keys to a joint, two rings to a key. */
const NECK_RINGS = HERON_NECK * 4;
const NECK_Z = 0.15,
  NECK_Y = 0.48;
const HEAD_Z = NECK_Z + HERON_NECK * LINK;

const JOINTS: readonly Joint[] = [
  [-1, 0, 0, 0],
  [B.root, 0, HIP, 0],
  ...Array.from(
    { length: HERON_NECK },
    (_, i): Joint => [i ? B.neck + i - 1 : B.body, 0, NECK_Y, NECK_Z + i * LINK]
  ),
  [B.neck + HERON_NECK - 1, 0, NECK_Y, HEAD_Z],
  // Left (+x), then right, of each pair.
  [B.body, 0.045, HIP + 0.03, 0.1],
  [B.body, -0.045, HIP + 0.03, 0.1],
  [B.body, 0.045, HIP + 0.045, 0.05],
  [B.body, -0.045, HIP + 0.045, 0.05],
  [B.wing, 0.24, HIP + 0.045, 0.08],
  [B.wing + 1, -0.24, HIP + 0.045, 0.08],
  [B.fore, 0.47, HIP + 0.045, 0.1],
  [B.fore + 1, -0.47, HIP + 0.045, 0.1],
  [B.root, 0.042, HIP, 0],
  [B.root, -0.042, HIP, 0],
  [B.shank, 0.042, HIP - SHANK, 0],
  [B.shank + 1, -0.042, HIP - SHANK, 0],
  [B.foot, 0.042, 0, 0],
  [B.foot + 1, -0.042, 0, 0],
  [B.head, 0, NECK_Y, HEAD_Z + 0.19],
];

const mix = (a: string, b: string, t: number) =>
  new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));
const step = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

const GREY = '#66727d',
  PALE = '#b3babf',
  WHITE = '#d9d6cb',
  INK = '#191c21',
  SLATE = '#2a3036',
  BILL = '#d99a33',
  LEG = '#6e6440';

/** Leading and trailing edge of the open wing by metres from the shoulder. */
const WING = [
  [0, 0.085, -0.13],
  [0.2, 0.125, -0.2],
  [0.42, 0.155, -0.2],
  [0.58, 0.12, -0.2],
  [0.7, 0.045, -0.19],
  [0.8, -0.07, -0.17],
] as const;
function wingAt(out: number, k: 1 | 2): number {
  let i = 0;
  while (i < WING.length - 2 && out > WING[i + 1][0]) i++;
  const [a, b] = [WING[i], WING[i + 1]];
  return lerp(a[k], b[k], (out - a[0]) / (b[0] - a[0]));
}

function buildHeron(skin: AnimalSkin): AnimalSkin {
  const coat: Paint = (along, up) => {
    const back = mix(PALE, GREY, step(up, -0.35, 0.25));
    return along > 0.72 ? mix('#' + back.getHexString(), WHITE, (along - 0.72) * 3) : back;
  };
  // Tail to breast.
  skin.tube(
    B.body,
    [
      [0, HIP + 0.006, -0.285, 0.022, 0.006],
      [0, HIP + 0.008, -0.22, 0.036, 0.014],
      [0, HIP + 0.004, -0.14, 0.05, 0.042],
      [0, HIP - 0.002, -0.04, 0.068, 0.07],
      [0, HIP - 0.002, 0.05, 0.07, 0.08],
      [0, HIP + 0.002, 0.12, 0.054, 0.066],
      [0, HIP + 0.008, 0.17, 0.034, 0.042],
      [0, HIP + 0.01, 0.2, 0.022, 0.026],
    ],
    coat,
    12,
    2
  );
  // Neck: grey-white, a broken black line down each side of its front.
  skin.tube(
    chain(B.neck, HERON_NECK),
    Array.from({ length: HERON_NECK * 2 + 1 }, (_, i) => {
      const t = i / (HERON_NECK * 2);
      const thick = 0.0172 + 0.021 * (1 - t) ** 2.6;
      return [0, NECK_Y, NECK_Z + t * HERON_NECK * LINK, thick, thick * 1.12] as const;
    }),
    (along, up, out) => {
      // To the sides of the front, clear of its outline, and every third ring of the skin.
      const dash = Math.round(along * NECK_RINGS) % 3 === 1 && Math.abs(out) > 0.7 && up < -0.4;
      if (dash && along > 0.08 && along < 0.86) return INK;
      return mix(WHITE, '#9ea5a9', step(up, -0.3, 0.7) * 0.85);
    },
    10,
    2
  );
  // Head: white, a black band over the eye that runs out into two long plumes.
  const hz = HEAD_Z,
    hy = NECK_Y;
  skin.tube(
    B.head,
    [
      [0, hy, hz - 0.02, 0.015, 0.016],
      [0, hy + 0.003, hz + 0.012, 0.0215, 0.0225],
      [0, hy + 0.004, hz + 0.044, 0.0215, 0.0225],
      [0, hy + 0.001, hz + 0.074, 0.015, 0.0165],
      [0, hy - 0.001, hz + 0.09, 0.0105, 0.012],
    ],
    (along, up, out) =>
      up > 0.15 && Math.abs(out) > 0.3 && along > 0.12 && along < 0.86 ? INK : WHITE,
    10,
    2
  );
  for (const s of [-1, 1])
    skin.tube(
      B.head,
      [
        [s * 0.016, hy + 0.017, hz + 0.03, 0.004, 0.005],
        [s * 0.015, hy + 0.02, hz - 0.03, 0.0045, 0.004],
        [s * 0.017, hy + 0.008, hz - 0.1, 0.003, 0.0025],
        [s * 0.021, hy - 0.022, hz - 0.17, 0.001, 0.001],
      ],
      INK,
      5,
      2
    );
  // The dagger: two mandibles that meet in one point.
  skin.tube(
    B.head,
    [
      [0, hy + 0.0015, hz + 0.078, 0.0105, 0.0085],
      [0, hy, hz + 0.13, 0.0068, 0.0068],
      [0, hy - 0.003, hz + 0.18, 0.0038, 0.0045],
      [0, hy - 0.006, hz + 0.222, 0.0008, 0.0008],
    ],
    (along, up) => mix(up > 0.3 ? '#8a6a38' : BILL, '#6f5a35', step(along, 0.6, 1) * 0.6),
    7,
    2
  );
  skin.eyes(B.head, [0.0185, hy + 0.0085, hz + 0.052], 0.0042, '#f2c62e');
  // Fine pale plumes from the foot of the neck, laid along the breast to their loose tips.
  for (let i = 0; i < 7; i++) {
    const q = i / 6 - 0.5,
      long = 0.13 - Math.abs(q) * 0.07;
    skin.tube(
      B.body,
      [
        [q * 0.045, HIP - 0.026, 0.182, 0.0045, 0.004],
        [q * 0.062, HIP - 0.058, 0.128, 0.0046, 0.0036],
        [q * 0.07, HIP - 0.08, 0.066, 0.0034, 0.0026],
        [q * 0.064, HIP - 0.086 - long * 0.1, 0.05 - long * 0.42, 0.0007, 0.0007],
      ],
      i % 2 ? WHITE : PALE,
      5,
      1
    );
  }
  for (const [side, s] of [
    [0, 1],
    [1, -1],
  ] as const) {
    // The folded wing: a black shoulder, grey coverts, dark flight feathers below and behind.
    skin.tube(
      B.fold + side,
      [
        [s * 0.04, HIP + 0.02, 0.15, 0.012, 0.022],
        [s * 0.062, HIP + 0.018, 0.1, 0.02, 0.05],
        [s * 0.069, HIP + 0.016, 0.02, 0.021, 0.062],
        [s * 0.06, HIP + 0.018, -0.08, 0.019, 0.056],
        [s * 0.042, HIP + 0.016, -0.18, 0.014, 0.036],
        [s * 0.02, HIP + 0.012, -0.265, 0.008, 0.014],
        [s * 0.012, HIP + 0.01, -0.305, 0.001, 0.002],
      ],
      (along, up) => {
        if (along < 0.16) return up > -0.5 ? INK : WHITE;
        if (up < -0.35 || along > 0.76) return SLATE;
        return mix('#7d8993', GREY, step(up, -0.2, 0.9));
      },
      9,
      3
    );
    // Pale streamers laid over the back.
    for (let i = 0; i < 4; i++)
      skin.tube(
        B.fold + side,
        [
          [s * (0.02 + i * 0.013), HIP + 0.082 - i * 0.007, 0.06 - i * 0.012, 0.006, 0.004],
          [s * (0.03 + i * 0.014), HIP + 0.076 - i * 0.012, -0.06 - i * 0.012, 0.0085, 0.004],
          [s * (0.03 + i * 0.012), HIP + 0.04 - i * 0.012, -0.2 - i * 0.012, 0.001, 0.001],
        ],
        i % 2 ? PALE : '#949fa7',
        5,
        2
      );
    // The open wing, bowed: arm, forearm and hand, with the primaries as separate fingers.
    const spread: (u: number, v: number) => Place = (u, v) => {
      const out = u * WING[WING.length - 1][0];
      const notch = v === 1 ? 0.018 * Math.abs(Math.sin(u * 26)) * step(u, 0.3, 0.8) : 0;
      return [
        s * (0.045 + out),
        HIP + 0.045 + 0.03 * Math.sin(u * Math.PI) - 0.022 * v * v,
        0.05 + lerp(wingAt(out, 1), wingAt(out, 2) + notch, v),
      ];
    };
    const inArm = 0.195 / 0.8,
      inFore = 0.425 / 0.8;
    skin.blade(
      (u) =>
        u < (inArm + inFore) / 2
          ? [B.wing + side, B.fore + side, step(u, inArm - 0.06, inArm + 0.06)]
          : [B.fore + side, B.hand + side, step(u, inFore - 0.06, inFore + 0.06)],
      spread,
      (u, v, face) => {
        if (face < 0) return v > 0.5 || u > 0.6 ? '#474e55' : '#7a858d';
        if (v < 0.12 && u > 0.3 && u < 0.62) return WHITE;
        return v > 0.45 || u > 0.66 ? SLATE : mix('#7f8b95', GREY, v * 2);
      },
      14,
      4,
      0.012
    );
    // Leg: feathered thigh, knobbed joint, long shank, three toes ahead and one behind.
    const x = s * 0.042;
    skin.tube(
      B.shank + side,
      [
        [x, HIP + 0.02, 0, 0.022, 0.026],
        [x, HIP - 0.055, 0, 0.0145, 0.017],
        [x, HIP - 0.11, 0, 0.0068, 0.0074],
        [x, HIP - SHANK + 0.012, 0, 0.0062, 0.0066],
        [x, HIP - SHANK, 0, 0.0088, 0.0092],
      ],
      (along) => (along < 0.42 ? PALE : LEG),
      7,
      2
    );
    skin.tube(
      B.foot + side,
      [
        [x, HIP - SHANK + 0.004, 0, 0.0086, 0.009],
        [x, HIP - SHANK - 0.02, 0, 0.0058, 0.0062],
        [x, 0.03, 0, 0.0052, 0.0056],
        [x, 0.006, 0, 0.007, 0.0076],
      ],
      LEG,
      6,
      1
    );
    for (const [turn, long] of [
      [-0.42, 0.078],
      [0, 0.09],
      [0.42, 0.076],
      [Math.PI, 0.05],
    ] as const)
      skin.tube(
        B.toes + side,
        [
          [x, 0.007, 0, 0.0056, 0.006],
          [x + Math.sin(turn) * long * 0.6, 0.0055, Math.cos(turn) * long * 0.6, 0.0036, 0.004],
          [x + Math.sin(turn) * long, 0.002, Math.cos(turn) * long, 0.0008, 0.0008],
        ],
        LEG,
        5,
        1
      );
  }
  // A silver fish held across the bill; the pose hides it when there is none.
  skin.tube(
    B.fish,
    [
      [-0.062, hy - 0.004, hz + 0.188, 0.001, 0.004],
      [-0.03, hy - 0.004, hz + 0.19, 0.006, 0.012],
      [0.01, hy - 0.004, hz + 0.19, 0.0065, 0.0125],
      [0.045, hy - 0.004, hz + 0.189, 0.002, 0.004],
      [0.068, hy - 0.004, hz + 0.188, 0.001, 0.014],
    ],
    (_along, up) => (up > 0.4 ? '#76847f' : '#dfe6e4'),
    7,
    2
  );
  return skin;
}

export const createHeron = (): Animal =>
  buildHeron(new AnimalSkin()).finish('river-heron', JOINTS, 0.78);

/** How it holds itself; everything here blends plainly from one posture to another. */
export interface HeronPose {
  /** Elevation of the body and of each length of the neck above level, then the head's; radians. */
  body: number;
  neck: Float64Array;
  head: number;
  /** The head turned to its left. */
  look: number;
  /** The neck turned to its left at its foot. */
  aside: number;
  /** Metres the hips are let down. */
  crouch: number;
  /** 0 folded, 1 spread; and the arm's elevation in a wing beat with the hand behind it. */
  open: number;
  beat: number;
  hand: number;
  /** 0 on its feet, 1 legs trailing behind. */
  trail: number;
  /** Each foot, in its own frame: metres ahead of the hips and lifted. */
  footL: number;
  footR: number;
  liftL: number;
  liftR: number;
  /** 0 to 1: a fish in the bill. */
  fish: number;
}
export const heronPose = (): HeronPose => ({
  body: 0.6,
  neck: new Float64Array(HERON_NECK),
  head: 0,
  look: 0,
  aside: 0,
  crouch: 0,
  open: 0,
  beat: 0,
  hand: 0,
  trail: 0,
  footL: 0,
  footR: 0,
  liftL: 0,
  liftR: 0,
  fish: 0,
});

/** Bends a leg so that its sole stands `ahead` and `lift` from under the hips. */
function setLeg(
  bones: readonly THREE.Bone[],
  side: number,
  hip: number,
  ahead: number,
  lift: number,
  trail: number
) {
  const reach = Math.min(SHANK + FOOT - 0.002, Math.max(0.16, Math.hypot(ahead, hip - lift)));
  const lean = Math.atan2(ahead, hip - lift);
  const knee = Math.acos((SHANK ** 2 + reach ** 2 - FOOT ** 2) / (2 * SHANK * reach));
  const bend = Math.PI - Math.acos((SHANK ** 2 + FOOT ** 2 - reach ** 2) / (2 * SHANK * FOOT));
  // A bird's ankle folds backwards: the upper length leans back, the lower one comes forward.
  const upper = lerp(-lean + knee, 1.52, trail),
    lower = lerp(-bend, 0.06, trail);
  bones[B.shank + side].rotation.x = upper;
  bones[B.foot + side].rotation.x = lower;
  bones[B.toes + side].rotation.x = lerp(
    -(upper + lower),
    1.3,
    Math.max(trail, step(lift, 0.02, 0.1))
  );
}

export function poseHeron({ bones }: Animal, pose: HeronPose): void {
  const hip = HIP - pose.crouch;
  const body = bones[B.body];
  body.position.y = hip;
  body.rotation.x = -pose.body;
  let before = pose.body;
  for (let i = 0; i < HERON_NECK; i++) {
    const link = bones[B.neck + i];
    link.rotation.set(-(pose.neck[i] - before), i ? 0 : pose.aside, 0, 'YXZ');
    before = pose.neck[i];
  }
  bones[B.head].rotation.set(-(pose.head - before), pose.look, 0, 'XYZ');
  bones[B.fish].scale.setScalar(Math.max(0.001, pose.fish));
  const { open, beat, hand } = pose;
  for (const [side, s] of [
    [0, 1],
    [1, -1],
  ] as const) {
    // The folded wing sinks into the body as the open one grows out of the shoulder.
    bones[B.fold + side].scale.setScalar(Math.max(0.02, 1 - step(open, 0.1, 0.55)));
    const wing = bones[B.wing + side];
    const grown = Math.max(0.02, step(open, 0.05, 1));
    wing.scale.set(grown, Math.max(0.05, grown), Math.max(0.05, Math.sqrt(grown)));
    wing.rotation.set(0, s * (1 - open) * 1.1, s * beat, 'YXZ');
    bones[B.fore + side].rotation.set(0, s * (1 - open) * -0.8, s * (hand * 0.45 - 0.1));
    bones[B.hand + side].rotation.set(0, s * (1 - open) * 0.9, s * (hand - 0.12));
    const shank = bones[B.shank + side];
    shank.position.y = hip - 0.004;
    setLeg(
      bones,
      side,
      hip,
      side ? pose.footR : pose.footL,
      side ? pose.liftR : pose.liftL,
      pose.trail
    );
  }
}

/** Where the point of the bill is, in the bird's own frame, for a pose with its neck straight ahead. */
export function heronBill(pose: HeronPose): { ahead: number; up: number } {
  const c = Math.cos(pose.body),
    s = Math.sin(pose.body);
  const dy = NECK_Y - HIP;
  let ahead = NECK_Z * c - dy * s,
    up = HIP - pose.crouch + NECK_Z * s + dy * c;
  for (const lean of pose.neck) {
    ahead += LINK * Math.cos(lean);
    up += LINK * Math.sin(lean);
  }
  return { ahead: ahead + 0.222 * Math.cos(pose.head), up: up + 0.222 * Math.sin(pose.head) };
}
