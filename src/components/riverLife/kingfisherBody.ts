/**
 * The kingfisher of the river sign (art entry G6): a big head, a dagger, no neck, and a
 * blue that carries across a river. 19 cm from bill to tail, a finger's breadth over
 * life so that it reads from the bench. Modelled in level flight; it sits up in the pose.
 */
import * as THREE from 'three';
import { AnimalSkin, type Animal, type Joint, type Paint, type Place } from './animalSkin';

const B = {
  root: 0,
  body: 1,
  head: 2,
  tail: 3,
  fold: 4,
  wing: 6,
  hand: 8,
  feet: 10,
  fish: 11,
} as const;
/** Middle of the body above the soles of a bird that sits. */
const HIP = 0.044;
const JOINTS: readonly Joint[] = [
  [-1, 0, 0, 0],
  [B.root, 0, HIP, 0],
  [B.body, 0, HIP + 0.006, 0.04],
  [B.body, 0, HIP + 0.002, -0.048],
  [B.body, 0.014, HIP + 0.008, 0.028],
  [B.body, -0.014, HIP + 0.008, 0.028],
  [B.body, 0.014, HIP + 0.009, 0.02],
  [B.body, -0.014, HIP + 0.009, 0.02],
  [B.wing, 0.068, HIP + 0.009, 0.026],
  [B.wing + 1, -0.068, HIP + 0.009, 0.026],
  [B.root, 0, 0.012, 0],
  [B.head, 0, HIP + 0.004, 0.103],
];
const mix = (a: string, b: string, t: number) =>
  new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));
const step = THREE.MathUtils.smoothstep;

const SKY = '#18b4ee',
  COBALT = '#0b63c9',
  TEAL = '#0d6f86',
  RUST = '#e0691c',
  WHITE = '#f4efe2',
  INK = '#15171b';

function build(skin: AnimalSkin): AnimalSkin {
  // Electric blue down the middle of the back, orange below.
  const coat: Paint = (_along, up, out) =>
    up > 0.55 ? SKY : up > 0.05 ? TEAL : mix(RUST, '#c2551a', Math.abs(out) * 0.6);
  skin.tube(
    B.body,
    [
      [0, HIP + 0.004, -0.056, 0.006, 0.005],
      [0, HIP + 0.001, -0.034, 0.0155, 0.0145],
      [0, HIP - 0.002, -0.006, 0.0215, 0.0215],
      [0, HIP - 0.001, 0.02, 0.022, 0.0225],
      [0, HIP + 0.003, 0.04, 0.0185, 0.019],
      [0, HIP + 0.006, 0.054, 0.013, 0.014],
    ],
    coat,
    10,
    2
  );
  const hy = HIP + 0.007;
  skin.tube(
    B.head,
    [
      [0, hy - 0.002, 0.03, 0.0125, 0.013],
      [0, hy, 0.042, 0.0182, 0.018],
      [0, hy + 0.001, 0.055, 0.0178, 0.0178],
      [0, hy - 0.001, 0.067, 0.0118, 0.0122],
      [0, hy - 0.002, 0.073, 0.0068, 0.0072],
    ],
    (along, up, out) => {
      const side = Math.abs(out);
      if (up > 0.42) return Math.sin(along * 34 + out * 9) > 0.35 ? '#5fd0e8' : TEAL;
      if (side > 0.62 && along < 0.34) return WHITE;
      if (up < -0.5) return WHITE;
      if (along > 0.62 && up > 0) return INK;
      return RUST;
    },
    12,
    3
  );
  skin.tube(
    B.head,
    [
      [0, hy - 0.002, 0.07, 0.0056, 0.0058],
      [0, hy - 0.003, 0.09, 0.0035, 0.004],
      [0, hy - 0.004, 0.117, 0.0005, 0.0005],
    ],
    (along, up) => (up < -0.3 && along < 0.5 ? '#9c4a2a' : INK),
    6,
    2
  );
  skin.eyes(B.head, [0.0145, hy + 0.0035, 0.0605], 0.0031);
  skin.blade(
    B.tail,
    (u, v) => [(v - 0.5) * (0.016 + 0.012 * u), HIP + 0.004, -0.046 - u * 0.036],
    (_u, _v, face) => (face > 0 ? COBALT : INK),
    3,
    2,
    0.002
  );
  for (const [side, s] of [
    [0, 1],
    [1, -1],
  ] as const) {
    skin.tube(
      B.fold + side,
      [
        [s * 0.0125, HIP + 0.007, 0.04, 0.003, 0.007],
        [s * 0.0185, HIP + 0.005, 0.022, 0.0065, 0.0155],
        [s * 0.0195, HIP + 0.004, -0.004, 0.0062, 0.0155],
        [s * 0.0145, HIP + 0.006, -0.032, 0.0048, 0.01],
        [s * 0.007, HIP + 0.007, -0.056, 0.0006, 0.001],
      ],
      (along, up) =>
        along > 0.6
          ? TEAL
          : Math.sin(along * 40 + up * 6) > 0.55
            ? '#58cbe6'
            : mix(TEAL, COBALT, 0.45),
      8,
      3
    );
    const spread: (u: number, v: number) => Place = (u, v) => {
      const lead = 0.018 + 0.016 * Math.sin(u * 2) - 0.03 * u ** 3,
        trail = -0.032 + 0.006 * u;
      return [
        s * (0.012 + u * 0.122),
        HIP + 0.009 + 0.004 * Math.sin(u * 3),
        0.018 + lead + (trail - lead) * v,
      ];
    };
    skin.blade(
      (u) => [B.wing + side, B.hand + side, step(u, 0.36, 0.56)],
      spread,
      (u, v, face) =>
        face < 0 ? (v > 0.5 ? '#4a4038' : RUST) : v > 0.55 ? '#0b4f7c' : u < 0.7 ? '#16a0cf' : TEAL,
      7,
      3,
      0.004
    );
    for (const turn of [-0.35, 0.35])
      skin.tube(
        B.feet,
        [
          [s * 0.007, HIP - 0.018, -0.004, 0.0022, 0.0022],
          [s * 0.007, 0.004, 0.002, 0.002, 0.002],
          [s * 0.007 + turn * 0.012, 0.0015, 0.016, 0.0014, 0.0014],
        ],
        '#d4441f',
        5,
        1
      );
  }
  // A bullhead or a minnow, held across the bill; the pose hides it when there is none.
  skin.tube(
    B.fish,
    [
      [-0.026, HIP + 0.004, 0.103, 0.0008, 0.002],
      [-0.012, HIP + 0.004, 0.104, 0.0035, 0.0052],
      [0.006, HIP + 0.004, 0.104, 0.0035, 0.0055],
      [0.02, HIP + 0.004, 0.103, 0.0012, 0.002],
      [0.03, HIP + 0.004, 0.102, 0.0008, 0.0065],
    ],
    (_a, up) => (up > 0.4 ? '#7f8a80' : '#dfe6e6'),
    6,
    2
  );
  return skin;
}

export const createKingfisher = (): Animal =>
  build(new AnimalSkin()).finish('river-kingfisher', JOINTS, 0.5);

export interface KingfisherPose {
  /** Elevation of the body and, apart from it, of the bill; the head turned to its left. */
  body: number;
  head: number;
  look: number;
  tail: number;
  open: number;
  beat: number;
  hand: number;
  /** 0 feet on the perch, 1 drawn into the feathers. */
  tuck: number;
  fish: number;
}
export const kingfisherPose = (): KingfisherPose => ({
  body: 0.9,
  head: 0,
  look: 0,
  tail: 0,
  open: 0,
  beat: 0,
  hand: 0,
  tuck: 0,
  fish: 0,
});

export function poseKingfisher({ bones }: Animal, pose: KingfisherPose): void {
  bones[B.body].rotation.x = -pose.body;
  bones[B.head].rotation.set(pose.body - pose.head, pose.look, 0, 'XYZ');
  bones[B.tail].rotation.x = -pose.tail;
  const grown = Math.max(0.03, step(pose.open, 0.05, 1));
  for (const [side, s] of [
    [0, 1],
    [1, -1],
  ] as const) {
    bones[B.fold + side].scale.setScalar(Math.max(0.03, 1 - step(pose.open, 0.1, 0.6)));
    const wing = bones[B.wing + side];
    wing.scale.set(grown, grown, Math.sqrt(grown));
    wing.rotation.set(0, s * (1 - pose.open) * 1.15, s * pose.beat, 'YXZ');
    bones[B.hand + side].rotation.set(0, 0, s * pose.hand);
  }
  bones[B.feet].scale.setScalar(Math.max(0.02, 1 - pose.tuck));
  bones[B.fish].scale.setScalar(Math.max(0.001, pose.fish));
}
