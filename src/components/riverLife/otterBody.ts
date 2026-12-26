/**
 * The otter of the river sign (art entry G6): 1.15 m from nose to tail, flat-headed and
 * low, with wet fur drawn into points. Its spine is a train of eight joints that the
 * pose sets one by one along the way it swims, so a dive runs through it from the head.
 */
import * as THREE from 'three';
import { AnimalSkin, chain, type Animal, type Joint, type Paint } from './animalSkin';

/** Metres from the first joint, at the skull, back to each joint of the spine. */
export const OTTER_SPINE = [0, 0.13, 0.26, 0.39, 0.52, 0.65, 0.79, 0.92] as const;
const TIP = 1.05;
const LEG = 0.056;
const S = 1,
  SPINES = OTTER_SPINE.length,
  UPPER = S + SPINES,
  PAW = UPPER + 4,
  FISH = PAW + 4;
/** Fore legs hang from the second joint, hind legs from the fifth. */
const LEGS = [
  [1, 1],
  [1, -1],
  [4, 1],
  [4, -1],
] as const;
const JOINTS: readonly Joint[] = [
  [-1, 0, 0, 0],
  ...OTTER_SPINE.map((back): Joint => [0, 0, 0, -back]),
  ...LEGS.map(([at, s]): Joint => [S + at, s * 0.045, -0.015, -OTTER_SPINE[at] + 0.01]),
  ...LEGS.map(([at, s], i): Joint => [UPPER + i, s * 0.052, -0.015 - LEG, -OTTER_SPINE[at] + 0.01]),
  [S, 0, -0.036, 0.115],
];

const mix = (a: string, b: string, t: number) =>
  new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));
const step = THREE.MathUtils.smoothstep;
const FUR = '#4a3526',
  DARK = '#33251b',
  WET = '#6d543f',
  BIB = '#a8937a',
  NOSE = '#17130f';

function build(skin: AnimalSkin): AnimalSkin {
  // Wet fur drawn together into dark points, a little further on at every ring; a paler belly.
  const coat: Paint = (along, up, out) => {
    const streak =
      0.6 * Math.sin(along * 210 + out * 11 + up * 4) + 0.4 * Math.sin(along * 87 - out * 17);
    const back = mix(FUR, streak > 0.25 ? WET : DARK, Math.min(1, Math.abs(streak - 0.25)) * 0.6);
    return up < -0.35
      ? mix(BIB, FUR, step(along, 0.02, 0.42) * 0.85 + step(up, -0.8, -0.35) * 0.3)
      : back;
  };
  const spine = chain(S, SPINES, 0.9);
  skin.tube(
    spine,
    [
      // It begins inside the head and comes out from under it without a step.
      [0, 0.002, 0.012, 0.034, 0.028],
      [0, 0, -0.018, 0.0475, 0.041],
      [0, -0.005, -0.075, 0.053, 0.05],
      [0, -0.008, -0.13, 0.06, 0.058],
      [0, -0.008, -0.26, 0.068, 0.064],
      [0, -0.004, -0.39, 0.069, 0.066],
      [0, -0.002, -0.5, 0.062, 0.062],
      [0, 0, -0.59, 0.045, 0.044],
      [0, 0, -0.68, 0.031, 0.028],
      [0, 0, -0.8, 0.022, 0.019],
      [0, 0, -0.93, 0.0125, 0.011],
      [0, 0, -TIP, 0.002, 0.002],
    ],
    coat,
    16,
    4
  );
  // A broad flat head, a blunt muzzle, a pale chin and throat.
  skin.tube(
    S,
    [
      // Round behind, about the joint it turns on: it rolls in the neck and never stands off it.
      [0, -0.001, -0.049, 0.012, 0.01],
      [0, 0, -0.041, 0.031, 0.027],
      [0, 0.002, -0.024, 0.0465, 0.04],
      [0, 0.005, 0.0, 0.054, 0.043],
      [0, 0.007, 0.032, 0.054, 0.042],
      [0, 0.002, 0.06, 0.044, 0.036],
      [0, -0.005, 0.082, 0.039, 0.0305],
      [0, -0.007, 0.1, 0.031, 0.024],
      [0, -0.006, 0.111, 0.015, 0.013],
    ],
    (along, up, out) => {
      if (up < -0.25) return mix(mix(FUR, BIB, step(along, 0, 0.35)).getStyle(), '#c0ad92', along);
      if (along > 0.67 && Math.abs(out) > 0.55 && up < 0.25) return '#7d6650';
      return mix(FUR, DARK, step(up, 0.2, 1) * 0.6 * step(along, 0.1, 0.5));
    },
    16,
    3
  );
  skin.tube(
    S,
    [
      [0, 0.004, 0.1, 0.004, 0.003],
      [0, 0.0045, 0.11, 0.0125, 0.009],
      [0, 0.001, 0.118, 0.003, 0.002],
    ],
    NOSE,
    7,
    2
  );
  skin.eyes(S, [0.036, 0.0265, 0.054], 0.0066);
  for (const s of [-1, 1]) {
    skin.tube(
      S,
      [
        [s * 0.042, 0.018, 0.002, 0.003, 0.003],
        [s * 0.05, 0.026, 0.0, 0.0125, 0.0065],
        [s * 0.053, 0.032, -0.003, 0.003, 0.002],
      ],
      '#5a4332',
      7,
      2
    );
    // Whiskers.
    for (let i = 0; i < 4; i++)
      skin.tube(
        S,
        [
          [s * 0.026, -0.008 - i * 0.004, 0.1 - i * 0.006, 0.0011, 0.0011],
          [s * (0.062 - i * 0.003), -0.012 - i * 0.008, 0.11 - i * 0.016, 0.0004, 0.0004],
        ],
        '#d8cdb8',
        3,
        1
      );
  }
  LEGS.forEach(([at, s], i) => {
    const z = -OTTER_SPINE[at] + 0.01,
      x = s * 0.045,
      hind = i > 1;
    skin.tube(
      UPPER + i,
      [
        [x - s * 0.006, 0.02, z - 0.004, hind ? 0.034 : 0.029, hind ? 0.052 : 0.038],
        [x + s * 0.003, -0.034, z + 0.004, hind ? 0.027 : 0.024, hind ? 0.036 : 0.029],
        [x + s * 0.007, -0.015 - LEG, z, 0.019, 0.021],
      ],
      (along, up) => mix(FUR, DARK, along * 0.5 + (up > 0 ? 0.2 : 0)),
      8,
      2
    );
    // A short shin and a broad webbed foot.
    skin.tube(
      PAW + i,
      [
        [x + s * 0.007, -0.015 - LEG + 0.006, z, 0.0185, 0.0205],
        [x + s * 0.008, -0.015 - LEG - 0.034, z + 0.003, 0.016, 0.0165],
        [x + s * 0.008, -0.015 - LEG - 0.051, z + 0.014, 0.0185, 0.0095],
        [x + s * 0.009, -0.015 - LEG - 0.057, z + 0.042, 0.024, 0.0055],
        [x + s * 0.009, -0.015 - LEG - 0.058, z + 0.058, 0.016, 0.003],
      ],
      DARK,
      8,
      2
    );
  });
  // A roach held across the paws and jaws.
  skin.tube(
    FISH,
    [
      [-0.085, -0.036, 0.112, 0.002, 0.004],
      [-0.055, -0.036, 0.117, 0.009, 0.017],
      [-0.01, -0.036, 0.119, 0.011, 0.024],
      [0.04, -0.036, 0.117, 0.005, 0.01],
      [0.056, -0.036, 0.115, 0.002, 0.008],
      [0.082, -0.036, 0.112, 0.001, 0.022],
    ],
    (along, up) => (along > 0.72 ? '#b0553a' : up > 0.4 ? '#6f7d7c' : '#d5dedd'),
    8,
    2
  );
  return skin;
}

export const createOtter = (): Animal =>
  build(new AnimalSkin()).finish('river-otter', JOINTS, 0.92);

/** Sole of a standing foot below its joint of the spine. */
export const OTTER_STAND = 0.015 + LEG + 0.06;

export interface OtterPose {
  /** World place of each joint of the spine, head first: x, y, z after one another. */
  spine: Float64Array;
  /** The point the head is turned from, a little ahead of it. */
  ahead: Float64Array;
  /** The head apart from the line of the body: turned to its left and lifted. */
  look: number;
  lift: number;
  /** Rolled about its own length, in a shake. */
  roll: number;
  /** Each leg: swung forward and folded. */
  legs: Float64Array;
  folds: Float64Array;
  fish: number;
}
export const otterPose = (): OtterPose => ({
  spine: new Float64Array(SPINES * 3),
  ahead: new Float64Array(3),
  look: 0,
  lift: 0,
  roll: 0,
  legs: new Float64Array(4),
  folds: new Float64Array(4),
  fish: 0,
});

/** The bones are set in world metres, so the mesh itself stays at the origin. */
export function poseOtter({ bones }: Animal, pose: OtterPose): void {
  const { spine, ahead } = pose;
  for (let i = 0; i < SPINES; i++) {
    const bone = bones[S + i];
    const x = spine[i * 3],
      y = spine[i * 3 + 1],
      z = spine[i * 3 + 2];
    bone.position.set(x, y, z);
    // Each joint faces from the one behind it to the one before.
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(SPINES - 1, i + 1) * 3;
    const dx = (i ? spine[a] : ahead[0]) - spine[b],
      dy = (i ? spine[a + 1] : ahead[1]) - spine[b + 1],
      dz = (i ? spine[a + 2] : ahead[2]) - spine[b + 2];
    const yaw = Math.atan2(dx, dz),
      pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const held = i ? 0 : 1;
    // A shake begins at the head and is over last at the tail.
    bone.rotation.set(
      -pitch - held * pose.lift,
      yaw + held * pose.look,
      pose.roll * Math.cos(i * 0.9),
      'YXZ'
    );
  }
  for (let i = 0; i < 4; i++) {
    bones[UPPER + i].rotation.x = -pose.legs[i] - pose.folds[i];
    bones[PAW + i].rotation.x = pose.folds[i] * 1.9;
  }
  bones[FISH].scale.setScalar(Math.max(0.001, pose.fish));
}
