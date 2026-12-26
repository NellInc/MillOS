/**
 * The valley's water birds as bodies that can move (art entry G5): a mute swan, a
 * mallard drake and hen, a white farm duck and a white goose. Each has a neck of
 * several joints, so it can dip, graze, preen and sleep, and legs to walk on.
 *
 * Metres, bill along +z. The origin is the middle of the bird on the water line;
 * `stand` is how far below it the soles are. One skin holds every bird of a water,
 * so a flock is one draw (`createFowlSkin`).
 */
import * as THREE from 'three';
import { createWhiteGooseParts } from '../gooseGeometry';

export type FowlKind = 'swan' | 'drake' | 'hen' | 'white' | 'goose';

/** Centre height, z, half width, half height, and metres off the middle line. */
type Row = readonly [y: number, z: number, wide: number, high?: number, x?: number];
type Paint = (
  along: number,
  up: number,
  x: number,
  y: number,
  z: number
) => THREE.ColorRepresentation;
/** Which bones hold a ring, `along` a loft from 0 to 1. */
type Hold = number | ((along: number) => readonly [bone: number, next: number, share: number]);

export interface FowlPlan {
  /** Joints of the neck, without the head. */
  readonly necks: number;
  /** Neck joints and last the head's, in the resting bird: y, z. */
  readonly spine: readonly (readonly [number, number])[];
  /** Turn from upright toward the bill of each length of the resting neck. */
  readonly lean: readonly number[];
  readonly stand: number;
  readonly hip: { readonly x: number; readonly y: number; readonly z: number };
  readonly tail: { readonly y: number; readonly z: number };
  readonly wing: { readonly x: number; readonly y: number; readonly z: number };
  /** Metres covered by one step of each foot. */
  readonly stride: number;
  /** Half the breast, and how far it lies before the middle: where the wake leaves. */
  readonly breast: readonly [half: number, ahead: number];
}

/** Bones of one bird, in this order; the neck's come after `body`. */
export const fowlBones = (necks: number) => ({
  body: 0,
  neck: 1,
  head: necks + 1,
  tail: necks + 2,
  wings: necks + 3,
  legs: necks + 5,
  feet: necks + 7,
  count: necks + 9,
});

const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const step = THREE.MathUtils.smoothstep;

/** A fixed speckle, so that a hen is the same hen on every page. */
const speck = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 412.7 + y * 971.3 + z * 653.9) * 43758.547;
  return s - Math.floor(s);
};

/** One value of a Catmull-Rom curve through `rows`, `at` counted in rows. */
function through(rows: readonly Row[], at: number, k: number): number {
  const i = Math.min(rows.length - 2, Math.floor(at)),
    f = at - i;
  const v = (j: number) => {
    const row = rows[clamp(j, 0, rows.length - 1)];
    return row[k] ?? (k === 3 ? row[2] : 0);
  };
  const a = v(i - 1),
    b = v(i),
    c = v(i + 1),
    d = v(i + 2);
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

class Skin {
  readonly position: number[] = [];
  readonly colour: number[] = [];
  readonly joint: number[] = [];
  readonly weight: number[] = [];
  readonly index: number[] = [];
  /** Normals that came with a finished part, by vertex: its seams are already closed. */
  readonly given = new Map<number, readonly [number, number, number]>();
  private readonly tint = new THREE.Color();
  /** Number of the first bone of the bird being made. */
  base = 0;

  point(x: number, y: number, z: number, colour: THREE.ColorRepresentation, hold: Hold, along = 0) {
    this.position.push(x, y, z);
    this.tint.set(colour).toArray(this.colour, this.colour.length);
    const [bone, next, share] = typeof hold === 'number' ? [hold, hold, 0] : hold(along);
    this.joint.push(this.base + bone, this.base + next, 0, 0);
    this.weight.push(1 - share, share, 0, 0);
    return this.position.length / 3 - 1;
  }

  /** Oval rings along a line in the bird's middle plane, smooth between the given rows. */
  loft(hold: Hold, rows: readonly Row[], paint: Paint | string, round = 10, fine = 3) {
    const rings = (rows.length - 1) * fine;
    const colour: Paint = typeof paint === 'string' ? () => paint : paint;
    const first = this.position.length / 3;
    const get = (r: number, k: number) => through(rows, (r / rings) * (rows.length - 1), k);
    for (let r = 0; r <= rings; r++) {
      const along = r / rings;
      const y = get(r, 0),
        z = get(r, 1),
        wide = Math.max(0.0008, get(r, 2)),
        high = Math.max(0.0008, get(r, 3)),
        x = get(r, 4);
      const a = Math.max(0, r - 0.5),
        b = Math.min(rings, r + 0.5);
      const dy = get(b, 0) - get(a, 0),
        dz = get(b, 1) - get(a, 1),
        long = Math.hypot(dy, dz) || 1;
      for (let k = 0; k < round; k++) {
        const turn = (k * Math.PI * 2) / round;
        const rise = (high * Math.sin(turn)) / long;
        const px = x + wide * Math.cos(turn),
          py = y + dz * rise,
          pz = z - dy * rise;
        // Along a level part `up` is towards the sky, whichever way its rows run.
        const up = Math.sin(turn) * (dz < 0 && -dz > Math.abs(dy) ? -1 : 1);
        this.point(px, py, pz, colour(along, up, px, py, pz), hold, along);
        if (!r) continue;
        const v = first + r * round + k,
          w = first + r * round + ((k + 1) % round);
        this.index.push(v - round, w - round, v, w - round, w, v);
      }
    }
    for (const [ring, flip] of [
      [0, false],
      [rings, true],
    ] as const) {
      const at = first + ring * round;
      const along = ring / rings;
      const y = get(ring, 0),
        z = get(ring, 1),
        x = get(ring, 4);
      const tip = this.point(x, y, z, colour(along, 0, x, y, z), hold, along);
      for (let k = 0; k < round; k++) {
        const v = at + k,
          w = at + ((k + 1) % round);
        if (flip) this.index.push(tip, v, w);
        else this.index.push(tip, w, v);
      }
    }
  }

  /** A finished geometry of the bird's own space, given to one hold by its `u`. */
  take(geometry: THREE.BufferGeometry, colour: string, hold: Hold) {
    const { position, normal, uv } = geometry.attributes;
    const first = this.position.length / 3;
    for (let i = 0; i < position.count; i++) {
      const v = this.point(
        position.getX(i),
        position.getY(i),
        position.getZ(i),
        colour,
        hold,
        uv ? uv.getX(i) : 0
      );
      this.given.set(v, [normal.getX(i), normal.getY(i), normal.getZ(i)]);
    }
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) this.index.push(first + (index ? index.getX(i) : i));
    geometry.dispose();
  }

  /** A shank and a webbed foot of three toes, flat on the ground. */
  leg(
    leg: number,
    foot: number,
    x: number,
    y: number,
    z: number,
    sole: number,
    size: number,
    colour: string
  ) {
    this.loft(
      leg,
      [
        [y, z, 0.019 * size, 0.026 * size, x],
        [y - (y - sole) * 0.45, z - 0.012 * size, 0.0085 * size, 0.01 * size, x],
        [sole + 0.008 * size, z, 0.008 * size, 0.009 * size, x],
      ],
      colour,
      5,
      1
    );
    const toes = [
      [-0.034, 0.066],
      [-0.017, 0.062],
      [0, 0.088],
      [0.017, 0.062],
      [0.034, 0.066],
    ] as const;
    const top = this.point(x, sole + 0.012 * size, z - 0.012 * size, colour, foot);
    const under = this.point(x, sole + 0.001 * size, z - 0.012 * size, colour, foot);
    const edge = toes.map(([tx, tz]) =>
      this.point(x + tx * size, sole + 0.002 * size, z + tz * size, colour, foot)
    );
    for (let i = 0; i + 1 < edge.length; i++) {
      this.index.push(top, edge[i], edge[i + 1]);
      this.index.push(under, edge[i + 1], edge[i]);
    }
    this.index.push(top, under, edge[0], top, edge[edge.length - 1], under);
  }

  /** An eye on each side: a dark bead with a light in it. */
  eyes(head: number, x: number, y: number, z: number, size: number, ring?: string) {
    for (const s of [-1, 1]) {
      const bead = (r: number, out: number, colour: string, up = 0, on = 0) =>
        this.loft(
          head,
          [
            [y + up, z - r + on, 0.0006, 0.0006, s * (x + out)],
            [y + up, z + on, r * 0.6, r, s * (x + out)],
            [y + up, z + r + on, 0.0006, 0.0006, s * (x + out)],
          ],
          colour,
          6,
          2
        );
      if (ring) bead(size * 1.35, -size * 0.2, ring);
      bead(size, 0, '#0d0f12');
      bead(size * 0.3, size * 0.5, '#fff8e6', size * 0.35, size * 0.25);
    }
  }
}

/** Holds a ring of the neck by the two joints beside it. */
const neckHold =
  (necks: number): Hold =>
  (along) => {
    // Middle of a length: all its own bone's. At a joint: half of each neighbour's.
    const s = along * necks;
    // The lowest ring stays with the body.
    if (s < 0.5) return [0, 1, step(s, 0, 0.5)];
    const low = Math.floor(s + 0.5);
    return [low, low + 1, s + 0.5 - low];
  };

/** Where the joints of a neck lie on its middle line, and how its lengths lean at rest. */
function joints(rows: readonly Row[], necks: number) {
  const spine: [number, number][] = [];
  for (let i = 0; i <= necks; i++) {
    const at = (i / necks) * (rows.length - 1);
    spine.push([through(rows, at, 0), through(rows, at, 1)]);
  }
  const lean = spine.slice(1).map(([y, z], i) => Math.atan2(z - spine[i][1], y - spine[i][0]));
  return { spine, lean };
}

const SWAN_NECK: readonly Row[] = [
  [0.09, 0.235, 0.135, 0.125],
  [0.21, 0.337, 0.106, 0.097],
  [0.315, 0.366, 0.075, 0.073],
  [0.43, 0.33, 0.055, 0.056],
  [0.555, 0.273, 0.046, 0.047],
  [0.672, 0.256, 0.043, 0.043],
  [0.76, 0.284, 0.043, 0.043],
  [0.802, 0.341, 0.047, 0.046],
];
const DUCK_NECK: readonly Row[] = [
  [0.07, 0.115, 0.078, 0.07],
  [0.13, 0.142, 0.062, 0.058],
  [0.18, 0.156, 0.053, 0.05],
  [0.225, 0.166, 0.051, 0.048],
];
/** The white goose's own neck (`createWhiteGooseParts`), base to head. */
const GOOSE_NECK: readonly Row[] = [
  [0.17, 0.25, 0.07],
  [0.27, 0.335, 0.06],
  [0.38, 0.366, 0.05],
  [0.5, 0.355, 0.045],
  [0.6, 0.36, 0.043],
  [0.648, 0.37, 0.043],
];

const plan = (
  neck: readonly Row[],
  necks: number,
  rest: Omit<FowlPlan, 'necks' | 'spine' | 'lean'>
): FowlPlan => ({ necks, ...joints(neck, necks), ...rest });

const DUCK = plan(DUCK_NECK, 3, {
  stand: 0.142,
  hip: { x: 0.052, y: -0.005, z: -0.02 },
  tail: { y: 0.1, z: -0.2 },
  wing: { x: 0.1, y: 0.13, z: 0.09 },
  stride: 0.17,
  breast: [0.1, 0.13],
});
export const FOWL_PLANS: Readonly<Record<FowlKind, FowlPlan>> = {
  swan: plan(SWAN_NECK, 6, {
    stand: 0.29,
    hip: { x: 0.1, y: -0.02, z: -0.12 },
    tail: { y: 0.18, z: -0.4 },
    wing: { x: 0.17, y: 0.25, z: 0.2 },
    stride: 0.36,
    breast: [0.2, 0.34],
  }),
  drake: DUCK,
  hen: DUCK,
  white: DUCK,
  goose: plan(GOOSE_NECK, 4, {
    stand: 0.235,
    hip: { x: 0.085, y: 0.03, z: -0.02 },
    tail: { y: 0.2, z: -0.3 },
    wing: { x: 0.16, y: 0.22, z: 0.2 },
    stride: 0.3,
    breast: [0.17, 0.3],
  }),
};

function swan(skin: Skin) {
  const b = fowlBones(6);
  const white = '#fbf6ea';
  // Snow on the top, a little warm on the neck, blue-grey and wet below.
  const coat: Paint = (_along, up, _x, y) =>
    new THREE.Color('#aeb6b4').lerp(new THREE.Color('#f6f3ea'), step(y + up * 0.03, -0.06, 0.12));
  skin.loft(
    (along) => [b.body, b.tail, 1 - step(along, 0.08, 0.3)],
    [
      [0.235, -0.635, 0.03, 0.01],
      [0.205, -0.54, 0.085, 0.028],
      [0.16, -0.42, 0.135, 0.075],
      [0.118, -0.27, 0.197, 0.148],
      [0.1, -0.07, 0.236, 0.186],
      [0.1, 0.12, 0.238, 0.19],
      [0.118, 0.275, 0.2, 0.168],
      [0.146, 0.39, 0.126, 0.118],
      [0.165, 0.448, 0.03, 0.035],
    ],
    coat,
    14,
    2
  );
  for (const s of [-1, 1]) {
    const wing = b.wings + (s < 0 ? 0 : 1);
    // The shoulder and the coverts, rounded; the long feathers lie over each other behind.
    skin.loft(
      wing,
      [
        [0.18, 0.29, 0.02, 0.03, s * 0.13],
        [0.2, 0.2, 0.066, 0.078, s * 0.165],
        [0.232, 0.03, 0.093, 0.125, s * 0.178],
        [0.282, -0.16, 0.098, 0.128, s * 0.158],
        [0.327, -0.32, 0.07, 0.075, s * 0.122],
        [0.352, -0.45, 0.028, 0.02, s * 0.09],
      ],
      (_a, up) => (up < -0.4 ? '#d9d8d0' : '#f7f3ea'),
      10,
      2
    );
    for (let f = 0; f < 6; f++) {
      const q = f / 5;
      // From the arched ones by the back to the low ones that reach the tail.
      const rise = 0.445 - 0.21 * q,
        back = -0.36 - 0.17 * Math.sin(q * 2.2),
        out = 0.075 + 0.125 * q;
      const edge = f % 2 ? '#e7e6de' : '#fdf9ee';
      skin.loft(
        wing,
        [
          [rise, back, 0.012, 0.007, s * out],
          [rise - 0.014, back + 0.075, 0.034, 0.024, s * (out + 0.02)],
          [rise - 0.052, back + 0.2, 0.047, 0.045, s * (out + 0.036)],
          [rise - 0.1, back + 0.34, 0.044, 0.05, s * (out + 0.03)],
          [0.225, back + 0.47, 0.022, 0.022, s * 0.165],
        ],
        (along, up) => (up < -0.3 || along < 0.08 ? '#cfd2cc' : edge),
        6,
        2
      );
    }
    skin.leg(
      b.legs + (s < 0 ? 0 : 1),
      b.feet + (s < 0 ? 0 : 1),
      s * 0.1,
      -0.02,
      -0.12,
      -0.29,
      1.75,
      '#23262a'
    );
  }
  skin.loft(
    neckHold(6),
    SWAN_NECK,
    (along) => new THREE.Color(white).lerp(new THREE.Color('#f1e4c8'), step(along, 0.45, 1) * 0.6),
    10,
    3
  );
  const cream = '#f6ecd6';
  skin.loft(
    b.head,
    [
      [0.799, 0.31, 0.03, 0.034],
      [0.821, 0.352, 0.05, 0.051],
      [0.824, 0.4, 0.054, 0.055],
      [0.811, 0.45, 0.045, 0.047],
      [0.794, 0.493, 0.033, 0.035],
    ],
    cream,
    10,
    2
  );
  // Black skin from the eye to the bill, the knob over it, then the orange bill.
  skin.loft(
    b.head,
    [
      [0.807, 0.456, 0.0445, 0.024],
      [0.802, 0.476, 0.0405, 0.037],
      [0.793, 0.499, 0.035, 0.037],
      [0.788, 0.513, 0.032, 0.03],
    ],
    '#15171a',
    12,
    2
  );
  skin.loft(
    b.head,
    [
      [0.827, 0.476, 0.004, 0.004],
      [0.827, 0.492, 0.0165, 0.017],
      [0.817, 0.512, 0.0145, 0.013],
      [0.807, 0.526, 0.003, 0.003],
    ],
    '#121416',
    8,
    2
  );
  skin.loft(
    b.head,
    [
      [0.787, 0.505, 0.031, 0.029],
      [0.777, 0.54, 0.031, 0.024],
      [0.763, 0.578, 0.03, 0.0165],
      [0.755, 0.612, 0.026, 0.011],
      [0.749, 0.63, 0.012, 0.006],
    ],
    (along, up) => (along > 0.86 ? '#1a1a1b' : up < -0.55 ? '#a94a1a' : '#e2712a'),
    8,
    2
  );
  skin.eyes(b.head, 0.0465, 0.825, 0.432, 0.0085);
}

interface DuckCoat {
  readonly breast: string;
  readonly side: string;
  readonly back: string;
  readonly stern: string;
  readonly tail: string;
  readonly wing: string;
  readonly head: string;
  readonly cap: string;
  readonly bill: string;
  readonly nail: string;
  readonly leg: string;
  readonly spots: number;
  readonly collar?: string;
  readonly mirror?: string;
  readonly curl?: string;
}
const DUCK_COATS: Record<'drake' | 'hen' | 'white', DuckCoat> = {
  drake: {
    breast: '#5b2c1d',
    side: '#b7b0a2',
    back: '#8d8373',
    stern: '#14181d',
    tail: '#ded8ca',
    wing: '#76695a',
    head: '#0a4d3e',
    cap: '#0c5c49',
    bill: '#d9b13a',
    nail: '#24261f',
    leg: '#d8691f',
    spots: 0.05,
    collar: '#f5efe2',
    mirror: '#2f3d9a',
    curl: '#12161c',
  },
  hen: {
    breast: '#80664a',
    side: '#957d5e',
    back: '#64503b',
    stern: '#7b674e',
    tail: '#b7a588',
    wing: '#5d4c3b',
    head: '#a48c6c',
    cap: '#4b3c2d',
    bill: '#b8702f',
    nail: '#3a2b1c',
    leg: '#d06a28',
    spots: 0.34,
    mirror: '#37459a',
  },
  white: {
    breast: '#f7f2e4',
    side: '#f1ede0',
    back: '#fbf7eb',
    stern: '#eeeade',
    tail: '#fbf7ec',
    wing: '#f3efe3',
    head: '#fbf6e8',
    cap: '#fbf6e8',
    bill: '#eb9a35',
    nail: '#d98a2c',
    leg: '#ea8a2c',
    spots: 0.02,
    curl: '#fbf7ec',
  },
};

function duck(skin: Skin, kind: 'drake' | 'hen' | 'white') {
  const b = fowlBones(3);
  const coat = DUCK_COATS[kind];
  const c = (hex: string) => new THREE.Color(hex);
  const mottle = (colour: THREE.Color, x: number, y: number, z: number) =>
    colour.multiplyScalar(1 + coat.spots * (speck(x, y, z) * 2.3 - 1.25));
  skin.loft(
    (along) => [b.body, b.tail, 1 - step(along, 0.1, 0.3)],
    [
      [0.142, -0.335, 0.022, 0.006],
      [0.126, -0.285, 0.044, 0.018],
      [0.1, -0.225, 0.075, 0.042],
      [0.075, -0.15, 0.112, 0.08],
      [0.06, -0.05, 0.14, 0.108],
      [0.06, 0.05, 0.141, 0.112],
      [0.072, 0.13, 0.118, 0.104],
      [0.084, 0.19, 0.082, 0.078],
      [0.094, 0.226, 0.018, 0.02],
    ],
    (_along, up, x, y, z) => {
      const flank = c(coat.side).lerp(c(coat.back), step(up, 0.25, 0.75));
      flank.lerp(c(coat.breast), step(z, 0.035, 0.07));
      flank.lerp(c(coat.stern), 1 - step(z, -0.225, -0.185));
      flank.lerp(c(coat.tail), 1 - step(z, -0.3, -0.27));
      // Wet and in its own shade below the water line.
      flank.multiplyScalar(0.72 + 0.28 * step(y, -0.03, 0.04));
      return mottle(flank, x, y, z);
    },
    12,
    3
  );
  for (const s of [-1, 1]) {
    const wing = b.wings + (s < 0 ? 0 : 1);
    skin.loft(
      wing,
      [
        [0.158, -0.262, 0.006, 0.005, s * 0.036],
        [0.146, -0.2, 0.025, 0.021, s * 0.062],
        [0.128, -0.11, 0.045, 0.047, s * 0.091],
        [0.118, -0.01, 0.042, 0.06, s * 0.106],
        [0.114, 0.07, 0.03, 0.05, s * 0.104],
        [0.108, 0.125, 0.008, 0.016, s * 0.092],
      ],
      (_a, up, x, y, z) =>
        mottle(c(coat.wing).lerp(c(coat.back), step(up, 0.2, 0.9) * 0.6), x, y, z),
      8,
      2
    );
    // The pale long feathers over the back edge of the wing.
    skin.loft(
      wing,
      [
        [0.166, -0.205, 0.006, 0.004, s * 0.046],
        [0.168, -0.13, 0.017, 0.012, s * 0.062],
        [0.163, -0.03, 0.02, 0.016, s * 0.07],
        [0.15, 0.05, 0.007, 0.007, s * 0.072],
      ],
      (_a, _up, x, y, z) => mottle(c(coat.side).lerp(c(coat.back), 0.3), x, y, z),
      8,
      2
    );
    if (coat.mirror)
      skin.loft(
        wing,
        [
          [0.128, -0.196, 0.004, 0.008, s * 0.085],
          [0.12, -0.165, 0.008, 0.017, s * 0.103],
          [0.107, -0.115, 0.01, 0.023, s * 0.127],
          [0.1, -0.075, 0.005, 0.016, s * 0.137],
        ],
        (along) => (along < 0.2 || along > 0.82 ? '#efe9db' : coat.mirror!),
        6,
        3
      );
    skin.leg(
      b.legs + (s < 0 ? 0 : 1),
      b.feet + (s < 0 ? 0 : 1),
      s * 0.052,
      -0.005,
      -0.02,
      -0.142,
      0.88,
      coat.leg
    );
  }
  if (coat.curl)
    for (const s of [-0.4, 0.4])
      skin.loft(
        b.tail,
        [
          [0.13, -0.255, 0.012, 0.008, s * 0.016],
          [0.156, -0.29, 0.009, 0.006, s * 0.016],
          [0.178, -0.29, 0.007, 0.005, s * 0.016],
          [0.18, -0.268, 0.003, 0.003, s * 0.016],
        ],
        coat.curl,
        5,
        2
      );
  skin.loft(
    neckHold(3),
    DUCK_NECK,
    (along, up, x, y, z) => {
      if (coat.collar) {
        if (along < 0.3) return mottle(c(coat.breast), x, y, z);
        return along < 0.45 ? coat.collar : coat.head;
      }
      const colour = c(coat.breast).lerp(c(coat.head), step(along, 0.15, 0.6));
      return mottle(colour.lerp(c(coat.cap), step(-up, 0.4, 0.95) * 0.3), x, y, z);
    },
    10,
    3
  );
  skin.loft(
    b.head,
    [
      [0.225, 0.095, 0.026, 0.028],
      [0.246, 0.118, 0.05, 0.05],
      [0.254, 0.158, 0.0585, 0.0585],
      [0.249, 0.2, 0.053, 0.053],
      [0.239, 0.235, 0.036, 0.038],
      [0.232, 0.254, 0.024, 0.026],
    ],
    (_along, up, x, y, z) => {
      const colour = c(coat.head).lerp(c(coat.cap), step(up, 0.45, 0.85));
      // A hen's dark line through the eye, under a pale brow.
      if (kind === 'hen' && Math.abs(up - 0.22) < 0.2 && z > 0.12) colour.set(coat.cap);
      return mottle(colour, x, y, z);
    },
    11,
    2
  );
  skin.loft(
    b.head,
    [
      [0.236, 0.238, 0.027, 0.028],
      [0.227, 0.262, 0.0265, 0.019],
      [0.219, 0.29, 0.0285, 0.0115],
      [0.216, 0.315, 0.029, 0.008],
      [0.216, 0.332, 0.017, 0.005],
    ],
    (along, up) => (along > 0.93 ? coat.nail : up < -0.5 ? coat.nail : coat.bill),
    8,
    2
  );
  skin.eyes(b.head, 0.0525, 0.264, 0.186, 0.0078);
}

function goose(skin: Skin) {
  const b = fowlBones(4);
  const parts = createWhiteGooseParts();
  // In the order `createWhiteGooseParts` returns them: hull, neck, head, the two
  // wings with their edges, bill, nail and eyes.
  parts.forEach(({ geometry, colour }, i) => {
    const hold: Hold =
      i === 0
        ? (along) => [b.body, b.tail, step(along, 0.72, 0.95)]
        : i === 1
          ? neckHold(4)
          : i >= 3 && i <= 6
            ? b.wings + (i < 5 ? 1 : 0)
            : b.head;
    skin.take(geometry, colour, hold);
  });
  // A farm goose carries a deep keel between its legs.
  skin.loft(
    b.body,
    [
      [0.06, 0.29, 0.05, 0.045],
      [0.012, 0.15, 0.15, 0.09],
      [-0.012, -0.02, 0.182, 0.105],
      [0.004, -0.18, 0.156, 0.098],
      [0.09, -0.33, 0.06, 0.05],
    ],
    '#dcd6c9',
    12,
    2
  );
  for (const s of [-1, 1])
    skin.leg(
      b.legs + (s < 0 ? 0 : 1),
      b.feet + (s < 0 ? 0 : 1),
      s * 0.085,
      0.03,
      -0.02,
      -0.235,
      1.35,
      '#dd7a2b'
    );
}

const MAKE: Record<FowlKind, (skin: Skin) => void> = {
  swan,
  goose,
  drake: (skin) => duck(skin, 'drake'),
  hen: (skin) => duck(skin, 'hen'),
  white: (skin) => duck(skin, 'white'),
};

/** The bones of one bird. `root` stands on the water line or carries it ashore. */
export interface FowlRig {
  readonly kind: FowlKind;
  readonly plan: FowlPlan;
  readonly root: THREE.Bone;
  readonly body: THREE.Bone;
  readonly neck: readonly THREE.Bone[];
  readonly head: THREE.Bone;
  readonly tail: THREE.Bone;
  readonly wings: readonly THREE.Bone[];
  readonly legs: readonly THREE.Bone[];
  readonly feet: readonly THREE.Bone[];
}

function rig(kind: FowlKind, out: THREE.Bone[], inverses: THREE.Matrix4[]): FowlRig {
  const p = FOWL_PLANS[kind];
  const root = new THREE.Bone();
  const bone = (parent: THREE.Bone, from: THREE.Vector3Tuple, at: THREE.Vector3Tuple) => {
    const b = new THREE.Bone();
    b.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    parent.add(b);
    out.push(b);
    inverses.push(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]));
    return b;
  };
  const zero: THREE.Vector3Tuple = [0, 0, 0];
  const body = bone(root, zero, zero);
  const neck: THREE.Bone[] = [];
  let from = zero,
    last = body;
  for (const [y, z] of p.spine) {
    const at: THREE.Vector3Tuple = [0, y, z];
    last = bone(last, from, at);
    neck.push(last);
    from = at;
  }
  const head = neck.pop()!;
  const tail = bone(body, zero, [0, p.tail.y, p.tail.z]);
  const wings = [-1, 1].map((s) => bone(body, zero, [s * p.wing.x, p.wing.y, p.wing.z]));
  const hips = [-1, 1].map((s): THREE.Vector3Tuple => [s * p.hip.x, p.hip.y, p.hip.z]);
  const legs = hips.map((hip) => bone(body, zero, hip));
  const feet = hips.map((hip, i) => bone(legs[i], hip, [hip[0], -p.stand, hip[2]]));
  return { kind, plan: p, root, body, neck, head, tail, wings, legs, feet };
}

/** A little raft that floats with them, in the skin's own space. */
export interface FowlRaft {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Half its length and width, and its top. */
  readonly long: number;
  readonly wide: number;
  readonly top: number;
}

/** Five planks on two logs, and a cleated board down into the water at each end. */
function raft(skin: Skin, { x, z, yaw, long, wide, top }: FowlRaft) {
  const put = (geometry: THREE.BufferGeometry, colour: string) =>
    skin.take(geometry.rotateY(yaw).translate(x, 0, z), colour, 0);
  const box = (w: number, h: number, l: number, at: THREE.Vector3Tuple, colour: string, tip = 0) =>
    put(new THREE.BoxGeometry(w, h, l).rotateX(tip).translate(...at), colour);
  const plank = (2 * wide) / 5;
  for (let i = 0; i < 5; i++) {
    const w = -wide + plank * (i + 0.5);
    // Each sawn to its own length and weathered in its own way.
    const l = 2 * long - 0.05 * ((i * 2) % 3);
    box(plank - 0.014, 0.032, l, [w, top - 0.016, 0], ['#9a8567', '#8a765a', '#a08c6e'][i % 3]);
  }
  for (const s of [-1, 1]) {
    put(
      new THREE.CylinderGeometry(0.062, 0.062, 2 * wide + 0.12, 9)
        .rotateZ(Math.PI / 2)
        .translate(0, top - 0.09, s * long * 0.66),
      '#5b4936'
    );
    box(0.3, 0.022, 0.44, [0, top - 0.125, s * (long + 0.17)], '#8a765a', s * 0.56);
    for (let c = 0; c < 3; c++) {
      const down = 0.05 + c * 0.11;
      box(
        0.26,
        0.016,
        0.024,
        [0, top - 0.014 - down * 0.62, s * (long + down)],
        '#6d5a43',
        s * 0.56
      );
    }
  }
  // The rope that holds it: two turns round a staple in the end plank, and slack to a stake
  // that stands in the water beside the board.
  const [sx, sz] = [0.06 - wide, 0.08 - long];
  const stake = [-wide - 0.12, -long - 0.42] as const;
  put(new THREE.CylinderGeometry(0.022, 0.024, 0.03, 7).translate(sx, top + 0.014, sz), '#a8946c');
  put(
    new THREE.CylinderGeometry(0.03, 0.034, 0.62, 7).translate(stake[0], top, stake[1]),
    '#5b4936'
  );
  put(
    new THREE.CylinderGeometry(0.036, 0.036, 0.035, 7).translate(stake[0], top + 0.2, stake[1]),
    '#a8946c'
  );
  const rope = new THREE.CatmullRomCurve3([
    new THREE.Vector3(sx, top + 0.02, sz),
    new THREE.Vector3(sx + (stake[0] - sx) * 0.4, top + 0.012, sz + (stake[1] - sz) * 0.4),
    new THREE.Vector3(stake[0], top + 0.2, stake[1]),
  ]);
  put(new THREE.TubeGeometry(rope, 7, 0.009, 4), '#a8946c');
}

/** All birds of one water in one skin, one material and one draw. */
export function createFowlSkin(kinds: readonly FowlKind[], floating?: FowlRaft) {
  const skin = new Skin();
  const bones: THREE.Bone[] = [],
    inverses: THREE.Matrix4[] = [];
  const rigs = kinds.map((kind) => {
    skin.base = bones.length;
    MAKE[kind](skin);
    return rig(kind, bones, inverses);
  });
  const deck = floating && new THREE.Bone();
  if (deck) {
    skin.base = bones.length;
    bones.push(deck);
    inverses.push(new THREE.Matrix4());
    raft(skin, floating);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(skin.position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(skin.colour, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin.joint, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skin.weight, 4));
  geometry.setIndex(skin.index);
  geometry.computeVertexNormals();
  for (const [v, [x, y, z]] of skin.given) geometry.attributes.normal.setXYZ(v, x, y, z);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  for (const { root } of rigs) mesh.add(root);
  if (deck) mesh.add(deck);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  return {
    mesh,
    rigs,
    dispose() {
      mesh.skeleton.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

const _parent = new THREE.Quaternion(),
  _own = new THREE.Quaternion(),
  _turn = new THREE.Quaternion();
const SIDE = new THREE.Vector3(1, 0, 0);

/**
 * How a bird holds its neck: for each length, and last for the head, `pitch` from
 * upright toward the bill (the head: from level, down) and `side`, the way it is
 * turned about the upright, 0 ahead and pi over its back. Both blend plainly from
 * one posture to another, as a bird turns its head round before it lays it down.
 */
export interface NeckPose {
  readonly pitch: Float64Array;
  readonly side: Float64Array;
}
export const createNeckPose = (necks: number): NeckPose => ({
  pitch: new Float64Array(necks + 1),
  side: new Float64Array(necks + 1),
});

/** Turns the neck's bones to `pose`; `reach` draws the neck out of the feathers, 1 at rest. */
export function setNeck({ plan: p, neck, head }: FowlRig, pose: NeckPose, reach = 1): void {
  _parent.identity();
  for (let i = 0; i <= p.necks; i++) {
    const bone = i < p.necks ? neck[i] : head;
    const rest = i < p.necks ? p.lean[i] : 0;
    // The bone's turn in the body's own space, then as its parent sees it.
    _own.setFromAxisAngle(UP, pose.side[i]);
    _own.multiply(_turn.setFromAxisAngle(SIDE, pose.pitch[i] - rest));
    bone.quaternion.copy(_parent).invert().multiply(_own);
    _parent.copy(_own);
    if (i > 0) {
      const [y, z] = p.spine[i],
        [y0, z0] = p.spine[i - 1];
      bone.position.set(0, (y - y0) * reach, (z - z0) * reach);
    }
  }
}
