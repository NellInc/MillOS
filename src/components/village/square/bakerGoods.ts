/**
 * What the baker has made (finShops): five kinds of loaf, none quite like the next, each
 * with a pale top where the flour lay and a dark side. In the window they stand on cloths
 * in uneven heaps, with a gap where one has been sold and a ticket before each kind.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';
import type { House } from './squareJoinery';
import { layLoaf } from './bakedLoaves';
import { END_SQUARE } from './endSquare';
import { chip, crustUv, type Swatch } from './squarePrint';

export type Loaf = 'cob' | 'tin' | 'bloomer' | 'bun' | 'baguette';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);

interface Lie {
  /** Radians: turned on the shelf, and tipped on to its neighbour. */
  readonly turn?: number;
  readonly tip?: number;
  readonly roll?: number;
  readonly size?: number;
  /** 0 pale, 1 well baked. */
  readonly bake?: number;
}

/** Vertex greys over the sheet's colours: how dark a crust came out. */
const grey = (k: number) => {
  const v = Math.round(255 * Math.max(0, Math.min(1, k)))
    .toString(16)
    .padStart(2, '0');
  return `#${v}${v}${v}`;
};

/** One loaf standing on `at`, in the mesh's own frame. `at` is the middle of its underside. */
export function loaf(m: HouseMesh, kind: Loaf, at: V3, lie: Lie = {}) {
  const { turn = 0, tip = 0, roll = 0, size = 1, bake = 0.5 } = lie;
  const before = m.frame.clone();
  _q.setFromEuler(_e.set(tip, turn, roll, 'YXZ'));
  m.frame.multiply(_m.compose(new THREE.Vector3(...at), _q, ONE.clone().multiplyScalar(size)));
  if (END_SQUARE) {
    // Every third round one was proved in a basket, which leaves rings of flour.
    const baked = kind === 'cob' && Math.floor((at[0] + 9) * 37 + turn * 5) % 3 === 0;
    const which = baked ? 'ringed' : kind;
    const around = kind === 'bun' ? 8 : kind === 'baguette' ? 7 : 12;
    layLoaf(m, which, null, 1, bake, around, crustUv(which));
    m.frame.copy(before);
    return;
  }
  // ART endSquare: the rest goes when it is on for good.
  const put = (g: THREE.BufferGeometry, name: Swatch, shade = 1) =>
    m.add(g, grey(shade), chip(name));
  const side = 0.86 - 0.22 * bake,
    top = 1 - 0.2 * bake;
  /** The upper half of an egg in two bands: a dark side, a lighter crown. */
  const dome = (x: number, y: number, z: number, around = 9) => {
    const band = (from: number, to: number, name: Swatch, shade: number, rows: number) =>
      put(
        new THREE.SphereGeometry(1, around, rows, 0, Math.PI * 2, from, to - from)
          .scale(x, y, z)
          .translate(0, y * 0.12, 0),
        name,
        shade
      );
    band(0, 0.86, 'crust', top, 2);
    band(0.86, 1.72, 'loaf', side, 1);
  };
  /** A slash that has opened: pale crumb with the floured lip beside it. */
  const slash = (
    x: number,
    y: number,
    z: number,
    long: number,
    wide: number,
    slant: number,
    lean = 0
  ) =>
    put(
      new THREE.CapsuleGeometry(wide, long, 1, 5)
        .scale(1, 1, 0.3)
        .rotateX(-Math.PI / 2)
        .rotateZ(lean)
        .rotateY(slant)
        .translate(x, y, z),
      'flour',
      0.94
    );
  if (kind === 'cob') {
    dome(0.112, 0.088, 0.108, 10);
    slash(0, 0.0965, 0, 0.1, 0.011, 0.5);
    slash(0, 0.0955, 0, 0.1, 0.011, 0.5 + Math.PI / 2);
  } else if (kind === 'bun') {
    dome(0.052, 0.042, 0.052, 7);
    // Dusted.
    put(
      new THREE.CircleGeometry(0.02, 6).rotateX(-Math.PI / 2).translate(0, 0.0485, 0),
      'flour',
      0.9
    );
  } else if (kind === 'bloomer') {
    dome(0.078, 0.078, 0.158, 9);
    for (const k of [-1, 0, 1]) slash(0, 0.0865 - 0.008 * k * k, k * 0.075, 0.07, 0.0105, 1.05, 0);
  } else if (kind === 'baguette') {
    for (const [from, name, shade] of [
      [0, 'crust', top],
      [Math.PI, 'loaf', side],
    ] as const)
      put(
        new THREE.CapsuleGeometry(0.034, 0.44, 2, 4)
          .rotateX(Math.PI / 2)
          .scale(1, from ? 0.75 : 1, 1)
          .translate(0, from ? 0.028 : 0.036, 0),
        name,
        shade
      );
    for (const k of [-2, -1, 0, 1, 2]) slash(0, 0.069, k * 0.088, 0.05, 0.0065, 0.55);
  } else {
    // Out of a tin: straight sides, and a top that rose over the rim and split.
    put(new THREE.BoxGeometry(0.105, 0.075, 0.19).translate(0, 0.0375, 0), 'loaf', side);
    put(
      new THREE.SphereGeometry(1, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(0.066, 0.052, 0.108)
        .translate(0, 0.072, 0),
      'crust',
      top
    );
    slash(0, 0.1225, 0, 0.12, 0.0125, 0);
  }
  m.frame.copy(before);
}

/** The five trays of the window, from the door to the far end: what is on each, and where. */
type Laid = readonly [x: number, y: number, z: number, turn: number, tip?: number];
const TRAYS: readonly { readonly kind: Loaf; readonly lies: readonly Laid[] }[] = [
  {
    kind: 'cob',
    lies: [
      [-0.13, 0, -0.1, 0.3],
      [0.12, 0, -0.12, 1.1],
      [-0.02, 0, 0.11, 0.7],
      [0, 0.1, -0.08, 2, 0.12],
    ],
  },
  {
    kind: 'bloomer',
    lies: [
      [-0.16, 0, 0, 0.06],
      [0.02, 0, 0.01, -0.05],
      [-0.07, 0.083, -0.03, 0.42],
    ],
  },
  {
    kind: 'bun',
    lies: [
      [-0.16, 0, -0.12, 0],
      [-0.05, 0, -0.13, 1],
      [0.07, 0, -0.11, 2],
      [0.17, 0, -0.13, 3],
      [-0.12, 0, -0.01, 2],
      [0, 0, -0.02, 0],
      [0.11, 0, 0, 1],
      [-0.17, 0, 0.1, 1],
      [-0.05, 0, 0.11, 3],
      [-0.1, 0.048, -0.07, 1],
      [0.01, 0.048, -0.075, 2],
      [0.12, 0.048, -0.06, 0],
      [-0.03, 0.094, -0.07, 0],
    ],
  },
  {
    kind: 'tin',
    lies: [
      [-0.17, 0, -0.02, 0.05],
      [-0.045, 0, -0.03, -0.04],
      [0.17, 0, 0.01, 0.3],
      [-0.11, 0.122, -0.04, 0.12],
    ],
  },
  {
    kind: 'cob',
    lies: [
      [-0.13, 0, -0.09, 0.9],
      [0.11, 0, -0.1, 0.2],
      [0.13, 0, 0.12, 1.6],
    ],
  },
];

export function bakerWindow(house: House, x0: number, x1: number, shelf: number) {
  const m = house.print;
  const z = -0.38;
  const w = x1 - x0;
  const slab = (
    x: number,
    y: number,
    deep: number,
    size: V3,
    name: Swatch,
    shade: string,
    pitch = 0
  ) =>
    m.add(new THREE.BoxGeometry(...size).rotateX(pitch).translate(x, y, deep), shade, chip(name));
  slab((x0 + x1) / 2, shelf - 0.025, z, [w - 0.02, 0.05, 0.6], 'wood', '#b4b4b4');
  const PITCH = 0.2;
  TRAYS.forEach(({ kind, lies }, i) => {
    const x = x0 + 0.16 + ((w - 0.32) * (i + 0.5)) / TRAYS.length;
    const back = i % 2 ? 0.02 : 0;
    // A board on a block, and a cloth over it that does not lie quite straight.
    slab(x, shelf + 0.07, z - back, [0.52, 0.022, 0.44], 'wood', '#cfcfcf', PITCH);
    slab(x, shelf + 0.035, z - 0.14 - back, [0.42, 0.07, 0.05], 'dark', '#dddddd');
    slab(
      x + 0.01,
      shelf + 0.083,
      z - back,
      [0.45, 0.004, 0.46],
      i % 2 ? 'linen' : 'white',
      '#c6c6c6',
      PITCH
    );
    const before = m.frame.clone();
    m.frame.multiply(
      new THREE.Matrix4().makeRotationX(PITCH).setPosition(x, shelf + 0.085, z - back)
    );
    lies.forEach(([lx, y, lz, turn, tip = 0], k) =>
      loaf(m, kind, [lx, y, lz], {
        turn: turn + 0.12 * (chance(k, i) - 0.5),
        tip,
        size: 0.94 + 0.14 * chance(k, i + 7),
        bake: chance(k * 3 + 1, i + 19),
      })
    );
    m.frame.copy(before);
    ticket(m, x + (i % 2 ? 0.1 : -0.12), shelf + 0.035, z + 0.265, 0.2 * (chance(i, 5) - 0.5));
  });
  // Sticks standing in a basket behind the first tray, and a cake on its stand at the far end.
  const [bx, bz] = [x0 + 0.24, -0.79];
  for (const [r0, r1, h, y, name, shade] of [
    [0.15, 0.115, 0.34, 0.17, 'string', '#e6e6e6'],
    [0.16, 0.158, 0.035, 0.335, 'wood', '#ffffff'],
    [0.146, 0.142, 0.03, 0.2, 'wood', '#e0e0e0'],
    [0.128, 0.124, 0.03, 0.06, 'wood', '#e0e0e0'],
  ] as const)
    m.add(
      new THREE.CylinderGeometry(r0, r1, h, 11, 1, true).translate(bx, shelf + y, bz),
      shade,
      chip(name)
    );
  m.add(
    new THREE.CylinderGeometry(0.147, 0.147, 0.01, 11).translate(bx, shelf + 0.31, bz),
    '#707070',
    chip('dark')
  );
  for (const [i, [dx, dz]] of [
    [-0.07, 0.04],
    [0.0, 0.075],
    [0.075, 0.03],
    [-0.03, -0.05],
    [0.05, -0.06],
  ].entries())
    loaf(m, 'baguette', [bx + dx, shelf + 0.42 + 0.05 * chance(i, 3), bz + dz], {
      tip: Math.PI / 2 - 0.18 * (dz * 9) - 0.05,
      roll: 0,
      turn: dx * 2.4,
      bake: chance(i, 8),
    });
  const cake = x1 - 0.24;
  for (const [r0, r1, h, y, name, shade] of [
    [0.03, 0.075, 0.12, 0.06, 'white', '#d8d8d8'],
    [0.165, 0.15, 0.016, 0.126, 'white', '#f4f4f4'],
    [0.125, 0.127, 0.085, 0.177, 'cream', '#d0d0d0'],
    [0.127, 0.127, 0.014, 0.178, 'red', '#e8e8e8'],
    [0.12, 0.13, 0.014, 0.226, 'white', '#ffffff'],
  ] as const)
    m.add(
      new THREE.CylinderGeometry(r0, r1, h, 14).translate(cake, shelf + y, z - 0.33),
      shade,
      chip(name)
    );
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    m.add(
      new THREE.OctahedronGeometry(0.017).translate(
        cake + 0.085 * Math.cos(a),
        shelf + 0.242,
        z - 0.33 + 0.085 * Math.sin(a)
      ),
      '#ffffff',
      chip('red')
    );
  }
}

/** A price written on card, stood against the front of a tray. */
function ticket(m: HouseMesh, x: number, y: number, z: number, turn: number) {
  const before = m.frame.clone();
  m.frame.multiply(
    new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.3, turn, 0)).setPosition(x, y, z)
  );
  const card = (x0: number, x1: number, y0: number, y1: number, d: number, name: Swatch) => {
    const [u, v] = chip(name);
    m.quad([x0, y0, d], [x1, y0, d], [x1, y1, d], [x0, y1, d], '#ffffff', 1, [u, v, u, v]);
  };
  card(-0.05, 0.05, 0, 0.062, 0, 'cream');
  card(-0.036, 0.03, 0.04, 0.05, 0.001, 'dark');
  card(-0.012, 0.036, 0.013, 0.031, 0.001, 'red');
  m.frame.copy(before);
}

/** A tall rack of what came out of the oven: five trays, a kind to each, seen end on. */
export function breadRack(m: HouseMesh, x0: number, x1: number, back: number) {
  const front = back + 0.4;
  const piece = (
    box: readonly [number, number, number, number, number, number],
    name: Swatch,
    shade: string
  ) => {
    const [u, v] = chip(name);
    m.block(...box, shade, 'k', [u, v, u, v]);
  };
  for (const x of [x0, x1 - 0.035])
    for (const z of [back, front - 0.035])
      piece([x, x + 0.035, 0, 1.86, z, z + 0.035], 'wood', '#e0e0e0');
  const kinds: readonly Loaf[] = ['cob', 'tin', 'bloomer', 'cob', 'tin'];
  for (const [i, kind] of kinds.entries()) {
    const y = 0.24 + i * 0.34;
    piece([x0, x1, y - 0.02, y, back, front], 'crust', '#d8d8d8');
    piece([x0, x1, y - 0.02, y + 0.025, front - 0.015, front], 'wood', '#ffffff');
    const across = kind === 'cob' ? 3 : 4;
    for (let k = 0; k < across; k++) {
      if (chance(k, i + 60) < 0.16) continue;
      const x = x0 + 0.03 + ((x1 - x0 - 0.06) * (k + 0.5)) / across;
      loaf(m, kind, [x, y, front - 0.17 + 0.03 * chance(k, i + 61)], {
        turn: 0.3 * (chance(k, i + 62) - 0.5),
        size: 0.96 + 0.1 * chance(k, i + 63),
        bake: chance(k, i + 64),
      });
    }
  }
}
