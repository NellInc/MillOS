/**
 * A house sparrow (art entry G9), 15 cm of it, cock or hen. The shape is the bird on its
 * feet with its wings shut; every other pose is a morph target, so a whole flock is one
 * instanced draw a sex. Metres, beak along +z. On its feet the origin is the ground
 * between them, in the air the middle of its body.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AnimalSkin, type Paint, type Ring } from '../riverLife/animalSkin';

/** What each sparrow may be asked for, in the order of the morph targets. */
export const SPARROW_MORPHS = [
  /** In the air: body level, legs tucked up, wings spread. */
  'fly',
  /** On top of `fly`: wings raised, and lowered. */
  'up',
  'down',
  /** Wings held half open and drooping, as it bathes and shivers. */
  'half',
  /** Bill down at its feet. */
  'dip',
  /** Every feather on end, head between its shoulders. */
  'puff',
  /** Head turned to its left; below 0 to its right. */
  'turn',
] as const;
export type SparrowMorph = (typeof SPARROW_MORPHS)[number];
export type SparrowSex = 'cock' | 'hen';
/** Height of the middle of the body over the feet. */
export const SPARROW_MIDDLE = 0.056;

type Row = readonly [z: number, y: number, wide: number, high: number];
const STANDING: readonly Row[] = [
  [-0.037, 0.045, 0.006, 0.006],
  [-0.027, 0.049, 0.017, 0.0155],
  [-0.011, 0.0545, 0.0258, 0.0245],
  [0.007, 0.0605, 0.0292, 0.0285],
  [0.0205, 0.071, 0.0265, 0.0265],
  [0.0265, 0.083, 0.0205, 0.0205],
  [0.0285, 0.093, 0.0155, 0.0155],
];
const FLYING: readonly Row[] = [
  [-0.046, 0.002, 0.006, 0.006],
  [-0.035, 0.001, 0.0155, 0.0145],
  [-0.017, 0, 0.0235, 0.0225],
  [0.004, 0, 0.0268, 0.0258],
  [0.022, 0.001, 0.0245, 0.0238],
  [0.036, 0.004, 0.019, 0.019],
  [0.045, 0.006, 0.0145, 0.0145],
];
const DIPPING: readonly Row[] = [
  [-0.04, 0.066, 0.006, 0.006],
  [-0.029, 0.066, 0.017, 0.0155],
  [-0.011, 0.0635, 0.0258, 0.0245],
  [0.008, 0.0585, 0.0292, 0.0285],
  [0.024, 0.05, 0.0265, 0.0265],
  [0.034, 0.041, 0.0205, 0.0205],
  [0.04, 0.034, 0.0155, 0.0155],
];
type Stance = 'stand' | SparrowMorph;

const COAT = {
  cock: {
    back: '#7b573c',
    streak: '#2c2119',
    rump: '#8b8272',
    flank: '#b0a693',
    belly: '#cdc6b6',
    breast: '#b5ad9d',
    crown: '#76726c',
    brow: '#6d432e',
    cheek: '#cbc6ba',
    chin: '#1f1c1a',
    lore: '#2a2320',
    bill: '#2a2622',
    covert: '#6f452d',
    bar: '#ddd5c4',
  },
  hen: {
    back: '#94794f',
    streak: '#493926',
    rump: '#94866c',
    flank: '#ac9e84',
    belly: '#c9bea8',
    breast: '#b3a387',
    crown: '#7b684b',
    brow: '#ccb68c',
    cheek: '#a19073',
    chin: '#bbac90',
    lore: '#8e7c5e',
    bill: '#957f5d',
    covert: '#8c6c44',
    bar: '#d9ceb4',
  },
} as const;
const ROUND = 14;

/** The line of the back at `z`: height, half width, half height. */
function backAt(rows: readonly Row[], z: number): readonly [number, number, number] {
  let i = 0;
  while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
  const a = rows[i],
    b = rows[i + 1];
  const t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

const OUT = 8,
  ACROSS = 5;
/** Both wings, each with an outer and an inner face, always in the same order. */
function wings(rows: readonly Row[], stance: Stance, sex: SparrowSex): THREE.BufferGeometry {
  const coat = COAT[sex];
  const position: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const tint = new THREE.Color();
  const spread = stance === 'fly' || stance === 'up' || stance === 'down';
  const lift = stance === 'up' ? 1.02 : stance === 'down' ? -0.72 : stance === 'half' ? -0.2 : 0.06;
  const at = (s: number, c: number): readonly [number, number, number] => {
    if (!spread && stance !== 'half') {
      // Shut: laid round the flank, its point over the root of the tail.
      const z = rows[0][0] + 0.062 - s * 0.088;
      const [y, wide, high] = backAt(rows, z);
      const slim = Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * s) ** 0.8) * 0.9 + 0.1;
      const turn = 0.34 + 0.22 * s + (c - 0.5) * 1.5 * slim;
      const past = Math.max(0, rows[0][0] + 0.012 - z);
      const w = Math.max(wide, 0.0125) * 1.08 + 0.0012,
        h = Math.max(high, 0.009) * 1.08 + 0.0012;
      return [Math.cos(turn) * w - past * 0.12, y + Math.sin(turn) * h - past * 0.12, z];
    }
    const [y0] = backAt(rows, 0.02);
    const half = stance === 'half';
    const long = half ? 0.062 : 0.106;
    const lead = 0.012 * Math.sin(Math.PI * Math.min(1, s * 0.85)) - 0.032 * s * s;
    const deep = (half ? 0.04 : 0.046) * (1 - 0.62 * s ** 2.6);
    const out = s * long,
      back = lead - c * deep;
    // Drooping, it hangs away from the flank and trails behind.
    const sweep = half ? 0.72 : 0;
    const u = out * Math.cos(sweep),
      z = 0.022 + back - out * Math.sin(sweep);
    const bow = 0.006 * Math.sin(Math.PI * c) * (1 - s);
    return [
      0.018 + u * Math.cos(lift) - bow * Math.sin(lift),
      y0 + 0.008 + u * Math.sin(lift) + bow * Math.cos(lift) - (half ? 0.012 * c : 0),
      z,
    ];
  };
  for (const side of [1, -1])
    for (const outer of [true, false]) {
      const first = position.length / 3;
      for (let i = 0; i <= OUT; i++)
        for (let j = 0; j <= ACROSS; j++) {
          const s = i / OUT,
            c = j / ACROSS;
          const [x, y, z] = at(s, c);
          position.push(side * x, y, z);
          // Seen shut, `c` 0 is its lower edge: long feathers below, coverts and shoulder above.
          const quill = '#40342a',
            edge = '#968060';
          let paint: string = (i + j) % 2 ? quill : edge;
          if (!outer) paint = '#9a9184';
          else if (s < 0.42 && c > 0.72) paint = i % 2 ? coat.streak : coat.back;
          else if (s < 0.4 && c > 0.5) paint = coat.covert;
          else if (s < 0.4 && j === 2) paint = coat.bar;
          else if (s > 0.72) paint = j % 2 ? '#352b23' : '#5b4a39';
          tint.set(paint).toArray(colour, colour.length);
          if (!i || !j) continue;
          const d = first + i * (ACROSS + 1) + j,
            b = d - 1,
            q = d - (ACROSS + 1),
            a = q - 1;
          if (side > 0 === outer) index.push(a, b, d, a, d, q);
          else index.push(a, d, b, a, q, d);
        }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function body(rows: readonly Row[], stance: Stance, sex: SparrowSex): THREE.BufferGeometry {
  const coat = COAT[sex];
  const skin = new AnimalSkin();
  const fat = stance === 'puff' ? 1.24 : 1;
  const rings: Ring[] = rows.map(([z, y, w, h], i) => {
    const f = i && i < rows.length - 1 ? fat : 1;
    return [0, y + (f - 1) * 0.012, z, w * f, h * f];
  });
  const paint: Paint = (along, up, out) => {
    const streak = Math.round((Math.atan2(up, out) / (Math.PI * 2)) * ROUND) % 2;
    if (up > 0.42)
      return along < 0.24 ? coat.rump : streak ? coat.streak : along > 0.86 ? coat.brow : coat.back;
    // The cock's black bib: from the chin to the top of the breast.
    if (along > 0.74 && up < -0.1 && Math.abs(out) < 0.8) return coat.chin;
    if (along > 0.62 && up < 0.05) return coat.breast;
    return up > -0.35 ? coat.flank : coat.belly;
  };
  skin.tube(0, rings, paint, ROUND, 2);
  // The tail, a flat fan of brown feathers with a shallow notch.
  const [z, y] = rows[0];
  const fall =
    stance === 'fly' || stance === 'up' || stance === 'down' ? 0.02 : stance === 'dip' ? -0.1 : 0.3;
  const fan = stance === 'half' ? 1.5 : stance === 'fly' ? 1.15 : 1;
  const back = (l: number, w: number, h: number): Ring => [
    0,
    y + 0.002 - l * fall,
    z - l,
    w * fan,
    h,
  ];
  skin.tube(
    0,
    [
      back(-0.014, 0.007, 0.004),
      back(0.012, 0.0085, 0.003),
      back(0.034, 0.0105, 0.002),
      back(0.05, 0.012, 0.0013),
    ],
    (along, up, out) =>
      up < -0.2 ? '#8f8573' : Math.abs(out) > 0.8 ? '#87704f' : along > 0.5 ? '#43372b' : '#52422f',
    8,
    2
  );
  const legs = stance === 'fly' || stance === 'up' || stance === 'down';
  for (const side of [-1, 1]) {
    const horn = '#8f6d50';
    const from: Ring = legs
      ? [side * 0.009, -0.016, -0.004, 0.003, 0.003]
      : [side * 0.0105, 0.036, 0.001, 0.0034, 0.0034];
    const knee: Ring = legs
      ? [side * 0.009, -0.021, -0.012, 0.0016, 0.0016]
      : [side * 0.0115, 0.02, -0.0045, 0.0015, 0.0015];
    const foot: Ring = legs
      ? [side * 0.009, -0.0195, -0.021, 0.0013, 0.0013]
      : [side * 0.012, 0.0022, 0.003, 0.0013, 0.0013];
    skin.tube(0, [from, knee, foot], (along) => (along < 0.3 ? coat.belly : horn), 5, 2);
    for (const [turn, long] of [
      [0, 0.0145],
      [0.5, 0.012],
      [-0.5, 0.012],
      [Math.PI, 0.0105],
    ] as const) {
      const l = legs ? long * 0.45 : long;
      skin.tube(
        0,
        [
          [foot[0], foot[1], foot[2], 0.0012, 0.0012],
          [
            foot[0] + Math.sin(turn) * l * 0.55,
            foot[1] - (legs ? 0 : 0.0006),
            foot[2] + Math.cos(turn) * l * 0.55,
            0.0011,
            0.0011,
          ],
          [
            foot[0] + Math.sin(turn) * l,
            foot[1] - (legs ? 0.001 : 0.0014),
            foot[2] + Math.cos(turn) * l,
            0.0005,
            0.0005,
          ],
        ],
        horn,
        4,
        1
      );
    }
  }
  return skin.plain();
}

/** The head in its own frame: the joint with the neck at the origin, the bill along +z. */
function head(sex: SparrowSex): THREE.BufferGeometry {
  const coat = COAT[sex];
  const skin = new AnimalSkin();
  skin.tube(
    0,
    [
      [0, 0.002, -0.0172, 0.003, 0.004],
      [0, 0.005, -0.0135, 0.0122, 0.0126],
      [0, 0.0078, -0.004, 0.0174, 0.0172],
      [0, 0.0078, 0.0055, 0.0166, 0.0162],
      [0, 0.0055, 0.0135, 0.012, 0.0118],
      [0, 0.0038, 0.0178, 0.0068, 0.0076],
      [0, 0.0034, 0.0196, 0.0058, 0.0068],
      [0, 0.0022, 0.0258, 0.0036, 0.0042],
      [0, 0.0002, 0.0315, 0.0004, 0.0005],
    ],
    (along, up) => {
      const a = along * 8;
      if (a > 5.4) return coat.bill;
      if (up > 0.62) return coat.crown;
      if (up > 0.08) return a > 3.7 ? coat.lore : coat.brow;
      if (up < -0.6 || (a > 4.4 && up < -0.1)) return a > 1.6 ? coat.chin : coat.cheek;
      return coat.cheek;
    },
    ROUND,
    3
  );
  skin.eyes(0, [0.0151, 0.0103, 0.0082], 0.0025);
  return skin.plain();
}

const NECK: Record<string, readonly [y: number, z: number, nod: number, yaw: number]> = {
  stand: [0.0985, 0.0305, 0.06, 0],
  turn: [0.0985, 0.0305, 0.06, 1.15],
  half: [0.0945, 0.0305, 0, 0],
  puff: [0.093, 0.028, 0.05, 0],
  dip: [0.0305, 0.044, 1.02, 0],
  fly: [0.0065, 0.0495, 0.05, 0],
};

function shape(stance: Stance, sex: SparrowSex): THREE.BufferGeometry {
  const air = stance === 'fly' || stance === 'up' || stance === 'down';
  const rows = air ? FLYING : stance === 'dip' ? DIPPING : STANDING;
  const trunk = body(rows, stance, sex);
  const skull = head(sex);
  const [y, z, nod, yaw] = NECK[air ? 'fly' : stance];
  skull.applyMatrix4(
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(nod, yaw, 0, 'YXZ'))
      .setPosition(0, y, z)
  );
  const fat: readonly Row[] =
    stance === 'puff' ? rows.map(([a, b, w, h]) => [a, b + 0.003, w * 1.22, h * 1.22]) : rows;
  const sides = wings(fat, stance, sex);
  const whole = mergeGeometries([trunk, skull, sides])!;
  [trunk, skull, sides].forEach((part) => part.dispose());
  return whole;
}

export function createSparrowGeometry(sex: SparrowSex): THREE.BufferGeometry {
  const rest = shape('stand', sex);
  const air = shape('fly', sex);
  for (const name of SPARROW_MORPHS) {
    const pose = name === 'fly' ? air : shape(name, sex);
    const under = name === 'up' || name === 'down' ? air : rest;
    for (const kind of ['position', 'normal'] as const) {
      const from = under.getAttribute(kind).array,
        to = pose.getAttribute(kind).array;
      const change = new THREE.Float32BufferAttribute(
        Float32Array.from(to, (value, k) => value - from[k]),
        3
      );
      change.name = name;
      (rest.morphAttributes[kind] ??= []).push(change);
    }
    if (pose !== air) pose.dispose();
  }
  air.dispose();
  rest.morphTargetsRelative = true;
  rest.name = `sparrow-${sex}`;
  return rest;
}
