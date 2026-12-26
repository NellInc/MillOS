/**
 * THINGS OF THE TWO ROUNDS (art entry C12): the letter-carrier's handcart, what is on it,
 * and the cyclist's step-through bicycle with a basket of posies.
 *
 * Vertex colours on two materials that are drawn already. No words and no crest on anything.
 */
import * as THREE from 'three';
import { DROPS, ROUND_ITEMS } from '../../../simulation/villageRounds';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { ROUND_GRIPS } from './roundsGrips';
import { ROUND_SLOTS } from './roundsHands';

type Point = readonly [number, number, number];

const KRAFT = '#b98a55';
const KRAFT_DARK = '#a37543';
const STRING = '#ece0c4';
const PAPER = '#efe6d2';
const ZINC = '#aab2b0';
const RED = '#a3352b';
const RED_DARK = '#7f2a24';
const OAK = '#a57f56';
const IRON = '#39423f';
const BRASS = '#c9a64c';
const LEAF = '#5f8a47';
const LEAF_DARK = '#44693a';

const tube = (
  b: PlotGeometry,
  points: readonly Point[],
  radius: number,
  colour: string,
  sides = 6
) =>
  b.add(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(...p)),
        false,
        'centripetal'
      ),
      (points.length - 1) * 4,
      radius,
      sides
    ),
    colour
  );

// ---------------------------------------------------------------------------
// What she takes to a door. Each in the frame of whoever holds it: base at 0, +z
// ahead, +x to the left, so the hands (`roundsHands.ts`) close on its two ends.
// ---------------------------------------------------------------------------

/** Paper round a box, its corners a little soft, with string both ways and a stamp. */
function wrapped(
  b: PlotGeometry,
  [w, h, d]: Point,
  [x, y, z]: Point,
  paper: string,
  { knot = true, stamp = true } = {}
) {
  b.rolled([w, h, d], [x, y + h / 2, z], paper, 0.012);
  // The folded flap, one long edge of it proud of the lid.
  b.box([w * 0.96, 0.004, d * 0.4], [x, y + h + 0.001, z - d * 0.12], KRAFT_DARK);
  const s = 0.008;
  const across = x - w * 0.14;
  b.box([s, h + 0.012, d + 0.012], [across, y + h / 2, z], STRING);
  b.box([w + 0.012, h + 0.012, s], [x, y + h / 2, z + d * 0.06], STRING);
  if (knot) {
    b.round([across, y + h + 0.011, z + d * 0.06], [0.014, 0.01, 0.014], STRING);
    for (const side of [-1, 1])
      b.beam(
        [across, y + h + 0.01, z + d * 0.06],
        [across + side * 0.045, y + h + 0.007, z + d * 0.06 + 0.03],
        0.006,
        STRING
      );
  }
  if (stamp) {
    b.box([w * 0.34, 0.004, d * 0.3], [x + w * 0.22, y + h + 0.004, z - d * 0.24], PAPER);
    b.box([0.028, 0.004, 0.034], [x + w * 0.33, y + h + 0.0065, z - d * 0.3], RED);
  }
}

function parcel() {
  const b = new PlotGeometry();
  wrapped(b, [0.34, 0.22, 0.25], [0, 0, 0], KRAFT);
  return b;
}
/** Newspapers and letters for the shop, tied in one bundle. */
function papers() {
  const b = new PlotGeometry();
  const sheets = 9;
  for (let i = 0; i < sheets; i++) {
    const turn = Math.sin(i * 2.4) * 0.035;
    b.box(
      [0.292 + Math.sin(i * 1.7) * 0.006, 0.0165, 0.222],
      [Math.sin(i * 3.1) * 0.004, 0.009 + i * 0.0175, 0],
      ['#e9e2d0', '#d9d2c0', '#e3dcc9'][i % 3],
      turn
    );
  }
  const top = 0.009 + sheets * 0.0175;
  // A front page: a head, a picture, and two columns that say nothing.
  b.box([0.22, 0.002, 0.024], [0.01, top - 0.0055, -0.07], '#5a5852');
  b.box([0.11, 0.002, 0.07], [0.06, top - 0.0055, -0.012], '#8d8b82');
  for (const [x, z] of [
    [-0.06, -0.03],
    [-0.06, -0.012],
    [-0.06, 0.006],
    [-0.06, 0.024],
    [0.02, 0.05],
    [0.02, 0.066],
  ] as const)
    b.box([x < 0 ? 0.09 : 0.2, 0.002, 0.006], [x, top - 0.0055, z], '#a5a196');
  for (const [i, colour] of ['#f6f1e4', '#cfdbe2', '#f1e3c0'].entries())
    b.box(
      [0.15, 0.007, 0.095],
      [-0.05 + i * 0.03, top + i * 0.007, 0.04 - i * 0.02],
      colour,
      i * 0.2 - 0.12
    );
  b.box([0.018, 0.003, 0.022], [0.062, top + 0.0185, -0.03], RED, 0.28);
  b.box([0.009, top + 0.036, 0.236], [-0.02, (top + 0.024) / 2, 0], STRING);
  return b;
}
/** Something long for the ironmonger. */
function carton() {
  const b = new PlotGeometry();
  wrapped(b, [0.46, 0.15, 0.19], [0, 0, 0], '#c49a68', { knot: false });
  b.box([0.01, 0.162, 0.202], [0.15, 0.075, 0], STRING);
  return b;
}

/** Seven petals in a shallow cup, seen from both sides. */
function petals(size: number, turn: number) {
  const at: number[] = [];
  const point = (k: number): Point => {
    const long = k % 2 ? 0.56 : 1;
    const a = turn + (k * Math.PI) / 7;
    return [Math.cos(a) * size * long, size * (k % 2 ? 0.08 : 0.26), Math.sin(a) * size * long];
  };
  for (let k = 0; k < 14; k++) {
    at.push(0, 0, 0, ...point(k + 1), ...point(k));
    at.push(0, -0.0015, 0, ...point(k), ...point(k + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
const PETALS = [
  '#e8b23c',
  '#d8574a',
  '#f0ddc6',
  '#c9668e',
  '#e98a4e',
  '#f3e6a2',
  '#a56bb0',
] as const;
/** Flower heads and leaves in a round bunch, from its stalks up. */
function bunch(
  b: PlotGeometry,
  [x, y, z]: Point,
  radius: number,
  height: number,
  heads: number,
  seed = 0
) {
  for (let i = 0; i < heads; i++) {
    const a = i * 2.399 + seed;
    const r = radius * Math.sqrt((i + 0.4) / heads);
    const up = height * (1 - 0.32 * (r / radius) ** 2) + 0.02 * Math.sin(i * 5.1 + seed);
    const at: Point = [x + Math.cos(a) * r, y + up, z + Math.sin(a) * r];
    b.beam([x + Math.cos(a) * r * 0.3, y, z + Math.sin(a) * r * 0.3], at, 0.006, LEAF_DARK);
    const size = 0.034 + 0.007 * Math.sin(i * 3.7 + seed);
    const colour = PETALS[(i * 3 + Math.floor(seed * 2)) % PETALS.length];
    if (i % 4 === 3) {
      // A tulip, still closed.
      b.add(
        new THREE.IcosahedronGeometry(1, 1)
          .scale(size * 0.62, size * 0.95, size * 0.62)
          .translate(...at),
        colour
      );
      continue;
    }
    // An open head, turned out to the light from the middle of the bunch.
    const out = 0.25 + 0.75 * (r / radius);
    const head = (g: THREE.BufferGeometry, tone: string) =>
      b.add(
        g
          .rotateX(out)
          .rotateY(Math.PI / 2 - a)
          .translate(...at),
        tone
      );
    for (const [turn, scale, rise] of [
      [0, 1, 0],
      [0.45, 0.72, 0.006],
    ])
      head(petals(size * scale, turn).translate(0, rise, 0), colour);
    head(
      new THREE.IcosahedronGeometry(1, 0)
        .scale(size * 0.27, size * 0.2, size * 0.27)
        .translate(0, 0.006, 0),
      i % 3 ? '#e2b13a' : '#6d4a24'
    );
  }
  for (let i = 0; i < heads * 0.7; i++) {
    const a = i * 2.1 + seed + 1;
    const r = radius * 1.02;
    b.add(
      new THREE.IcosahedronGeometry(1, 0)
        .scale(0.018, 0.005, 0.05)
        .rotateX(-0.6)
        .rotateY(Math.PI / 2 - a)
        .translate(
          x + Math.cos(a) * r,
          y + height * (0.5 + 0.22 * Math.sin(i * 1.9)),
          z + Math.sin(a) * r
        ),
      i % 2 ? LEAF : LEAF_DARK
    );
  }
}
/** A zinc pail of garden flowers for the tea rooms. */
function flowers() {
  const b = new PlotGeometry();
  const h = 0.23;
  b.add(new THREE.CylinderGeometry(0.108, 0.082, h, 14, 1, false).translate(0, h / 2, 0), ZINC);
  for (const [r, y] of [
    [0.11, h],
    [0.1, h * 0.62],
    [0.086, 0.012],
  ])
    b.add(
      new THREE.TorusGeometry(r, 0.005, 4, 14).rotateX(Math.PI / 2).translate(0, y, 0),
      '#c3cac7'
    );
  b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.004, 14).translate(0, h - 0.002, 0), LEAF_DARK);
  bunch(b, [0, h - 0.03, 0], 0.135, 0.25, 17);
  return b;
}

const ITEMS = [parcel, papers, carton, flowers] as const;

/** One mesh's worth: the parts of each thing in turn, so that a draw range shows the first few. */
interface Pile {
  readonly geometry: THREE.BufferGeometry;
  /** Vertices to draw for none of the things, for one, for two and so on. */
  readonly upTo: readonly number[];
}
function pile(first: PlotGeometry | null, things: readonly PlotGeometry[]): Pile {
  const all = new PlotGeometry();
  const upTo: number[] = [];
  let count = 0;
  const take = (b: PlotGeometry) => {
    for (const part of b.parts) {
      count += part.index?.count ?? part.getAttribute('position').count;
      all.parts.push(part);
    }
  };
  if (first) take(first);
  upTo.push(count);
  for (const thing of things) {
    take(thing);
    upTo.push(count);
  }
  return { geometry: all.finish(), upTo };
}
const move = (b: PlotGeometry, turn: number, at: Point) => {
  for (const part of b.parts) part.rotateY(turn).translate(...at);
  return b;
};

/** For the streets after these: a tray of letters on edge along the far side, and small packets. */
function restOfTheRound() {
  const b = new PlotGeometry();
  const x = -0.19;
  const y = CART.deck;
  for (const side of [-1, 1]) {
    b.box([0.012, 0.09, 0.62], [x + side * 0.095, y + 0.05, 0.16], OAK);
    b.box([0.19, 0.11, 0.012], [x, y + 0.06, 0.16 + side * 0.31], OAK);
  }
  const tones = ['#f4eee0', '#e6d9bd', '#cfd9de', '#f1ead8', '#d8c39c', '#eee5d2'];
  for (let i = 0; i < 26; i++) {
    const lean = 0.16 + 0.1 * Math.sin(i * 2.7);
    const h = 0.1 + 0.022 * Math.sin(i * 4.3 + 1);
    const z = -0.12 + i * 0.0215;
    b.add(
      new THREE.BoxGeometry(
        0.155 + 0.012 * Math.sin(i * 1.3),
        h,
        0.006 + 0.004 * Math.abs(Math.sin(i * 2.2))
      )
        .translate(0, h / 2, 0)
        .rotateX(lean)
        .translate(x + 0.006 * Math.sin(i * 3.3), y + 0.012, z),
      tones[(i * 5) % tones.length]
    );
    if (i % 4 === 1)
      b.box(
        [0.02, 0.016, 0.004],
        [x + 0.055, y + h - 0.004, z + 0.02],
        i % 8 === 1 ? RED : '#4c7a8c'
      );
  }
  wrapped(b, [0.17, 0.1, 0.13], [x, y, -0.27], KRAFT_DARK, { stamp: false });
  wrapped(b, [0.13, 0.07, 0.1], [x + 0.01, y + 0.105, -0.265], '#d7cbb1', {
    knot: false,
    stamp: false,
  });
  wrapped(b, [0.16, 0.13, 0.12], [x, y, -0.42], KRAFT, { knot: false });
  return b;
}

/** Heights and halves of the cart, in its own frame: handles to -z, wheels at the middle. */
export const CART = {
  deck: 0.6,
  halfWidth: 0.33,
  halfLength: 0.56,
  rail: 0.17,
  wheel: 0.34,
  track: 0.43,
} as const;

function handcart() {
  const b = new PlotGeometry();
  const { deck, halfWidth: w, halfLength: l, rail } = CART;
  for (let i = 0; i < 4; i++)
    b.box(
      [w / 2 - 0.006, 0.026, l * 2],
      [-w + w / 4 + (i * w) / 2, deck - 0.013, 0],
      i % 2 ? OAK : '#94704a'
    );
  // Painted sides with an oak capping and a cream line, a little lower toward the house.
  for (const side of [-1, 1]) {
    b.box([0.022, rail, l * 2 + 0.04], [side * (w + 0.011), deck + rail / 2 - 0.01, 0], RED);
    b.box([0.034, 0.02, l * 2 + 0.06], [side * (w + 0.011), deck + rail, 0], OAK);
    for (const y of [0.035, rail - 0.045])
      b.box([0.004, 0.007, l * 2 - 0.1], [side * (w + 0.0235), deck + y, 0], '#ecdcb6');
    b.box([w * 2, rail, 0.022], [0, deck + rail / 2 - 0.01, side * (l + 0.011)], RED);
    b.box([w * 2 + 0.05, 0.02, 0.034], [0, deck + rail, side * (l + 0.011)], OAK);
    for (const y of [0.035, rail - 0.045])
      b.box([w * 2 - 0.08, 0.007, 0.004], [0, deck + y, side * (l + 0.0235)], '#ecdcb6');
    for (const end of [-1, 1]) {
      const at: Point = [side * (w + 0.012), deck + rail / 2 - 0.005, end * (l + 0.012)];
      b.box([0.042, rail + 0.05, 0.042], at, IRON);
      b.round([at[0], deck + rail + 0.024, at[2]], [0.02, 0.018, 0.02], BRASS);
    }
    // One long shaft each side under the deck and up to the bar.
    tube(
      b,
      [
        [side * 0.26, deck - 0.05, l - 0.06],
        [side * 0.26, deck - 0.05, -l + 0.02],
        [side * 0.26, 0.68, -0.8],
        [side * 0.255, CART_BAR.y - 0.004, CART_BAR.z + 0.02],
      ],
      0.018,
      IRON,
      7
    );
    // The leg it stands on, just clear of the ground while it is being moved.
    b.beam([side * 0.24, deck - 0.05, -0.43], [side * 0.25, 0.02, -0.5], 0.026, IRON);
    b.box([0.05, 0.016, 0.06], [side * 0.25, 0.012, -0.5], IRON);
    // A bent spring from the shaft to the axle.
    tube(
      b,
      [
        [side * 0.3, deck - 0.045, 0.27],
        [side * 0.3, CART.wheel + 0.035, 0.1],
        [side * 0.3, CART.wheel + 0.026, 0],
        [side * 0.3, CART.wheel + 0.035, -0.1],
        [side * 0.3, deck - 0.045, -0.27],
      ],
      0.012,
      IRON,
      5
    );
  }
  b.beam([-0.25, 0.24, -0.465], [0.25, 0.24, -0.465], 0.02, IRON);
  b.add(
    new THREE.CylinderGeometry(0.018, 0.018, CART.track * 2 + 0.05, 8)
      .rotateZ(Math.PI / 2)
      .translate(0, CART.wheel, 0),
    IRON
  );
  b.add(
    new THREE.CylinderGeometry(0.019, 0.019, 0.64, 10)
      .rotateZ(Math.PI / 2)
      .translate(0, CART_BAR.y, CART_BAR.z),
    '#8a6540'
  );
  for (const side of [-1, 1])
    b.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.315, CART_BAR.y, CART_BAR.z),
      BRASS
    );
  return b.finish();
}
/** The bar the hands hold, in the cart's frame while it stands on its legs. */
export const CART_BAR = { y: 0.93, z: -1.2 } as const;

function cartWheel() {
  const b = new PlotGeometry();
  const r = CART.wheel;
  b.add(new THREE.TorusGeometry(r - 0.012, 0.014, 6, 32).rotateY(Math.PI / 2), '#2b2d2b');
  b.add(
    new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.036, 32, 1, true).rotateZ(Math.PI / 2),
    RED_DARK
  );
  for (const side of [-1, 1])
    b.add(
      new THREE.RingGeometry(r - 0.062, r - 0.02, 32, 1)
        .rotateY((side * Math.PI) / 2)
        .translate(side * 0.018, 0, 0),
      RED
    );
  b.add(
    new THREE.CylinderGeometry(r - 0.062, r - 0.062, 0.036, 32, 1, true).rotateZ(Math.PI / 2),
    RED_DARK
  );
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    b.beam(
      [0, Math.sin(a) * 0.03, Math.cos(a) * 0.03],
      [0, Math.sin(a) * (r - 0.05), Math.cos(a) * (r - 0.05)],
      0.022,
      RED
    );
  }
  b.add(new THREE.CylinderGeometry(0.042, 0.042, 0.075, 12).rotateZ(Math.PI / 2), RED_DARK);
  b.add(new THREE.CylinderGeometry(0.024, 0.024, 0.092, 10).rotateZ(Math.PI / 2), BRASS);
  return b.finish();
}
export const CART_WHEELS_AT = [
  [-CART.track, CART.wheel, 0],
  [CART.track, CART.wheel, 0],
] as const;

// ---------------------------------------------------------------------------
// The bicycle
// ---------------------------------------------------------------------------

const TEAL = '#1f7f78';
const TEAL_DARK = '#17655f';
const CHROME = '#c6cbc6';
const CREAM = '#f4e4c2';
const TAN = '#8a5a37';

function basket(b: PlotGeometry) {
  // Withies in and out of the stakes: open at the top, wider there than at the bottom.
  const [cx, cz] = [0, 0.7];
  const [bottom, top] = [0.875, 1.065];
  const [w, d] = [0.155, 0.115];
  const flare = (y: number) => 1 + 0.17 * ((y - bottom) / (top - bottom));
  const round = (t: number, y: number, out: number): Point => {
    // A rounded oblong.
    const c = Math.cos(t);
    const s = Math.sin(t);
    const p = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
    const f = flare(y);
    return [cx + p(c) * (w * f + out), y, cz + p(s) * (d * f + out)];
  };
  const stakes = 18;
  const rows = 9;
  for (let row = 0; row < rows; row++) {
    const y = bottom + 0.012 + (row * (top - bottom - 0.03)) / (rows - 1);
    const points = Array.from({ length: stakes }, (_, i) => {
      const [x, , z] = round((i / stakes) * Math.PI * 2, y, (i + row) % 2 ? 0.006 : -0.004);
      return new THREE.Vector3(x, y, z);
    });
    b.add(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), stakes * 2, 0.0095, 4, true),
      ['#b98b50', '#a97a41', '#c4985c'][row % 3]
    );
  }
  for (const [y, r] of [
    [top, 0.013],
    [bottom, 0.012],
  ]) {
    const points = Array.from(
      { length: 20 },
      (_, i) => new THREE.Vector3(...round((i / 20) * Math.PI * 2, y, 0.002))
    );
    b.add(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 28, r, 5, true),
      '#8f6433'
    );
  }
  b.box([w * 1.9, 0.012, d * 1.9], [cx, bottom, cz], '#7a5530');
  for (const side of [-1, 1]) {
    b.box([0.024, 0.075, 0.008], [side * 0.07, top - 0.035, cz - d * 1.19], TAN);
    b.beam([side * 0.07, top - 0.01, cz - d * 1.2], [side * 0.07, 1.085, 0.5], 0.012, CHROME);
  }
  // Posies stood in it in paper, and a loose sprig.
  for (const [i, [x, z, lean]] of (
    [
      [-0.075, 0.71, -0.16],
      [0.07, 0.72, 0.18],
      [0.0, 0.66, 0.02],
    ] as const
  ).entries()) {
    const posy = new PlotGeometry();
    posy.add(
      new THREE.CylinderGeometry(0.066, 0.026, 0.17, 9, 1, true).translate(0, 0.085, 0),
      i === 1 ? '#dfe6dc' : PAPER
    );
    posy.add(new THREE.CylinderGeometry(0.06, 0.06, 0.003, 9).translate(0, 0.15, 0), LEAF_DARK);
    bunch(posy, [0, 0.11, 0], 0.075, 0.115, 11, 0.7 + i * 1.9);
    for (const part of posy.parts)
      part
        .rotateZ(-lean)
        .rotateX(i === 2 ? -0.08 : 0.06)
        .translate(x, 0.89, z);
    b.parts.push(...posy.parts);
  }
}

function townBicycle() {
  const b = new PlotGeometry();
  const axle: Point = [0, 0.36, 0.04];
  const seat: Point = [0, 0.78, -0.13];
  const headLow: Point = [0, 0.7, 0.475];
  const headTop: Point = [0, 0.86, 0.435];
  tube(b, [axle, seat], 0.018, TEAL, 8);
  // Two swept tubes from the head down to the bracket: nothing to swing a leg over.
  tube(b, [headTop, [0, 0.62, 0.36], [0, 0.45, 0.17], [0, 0.44, 0.02]], 0.016, TEAL, 8);
  tube(b, [headLow, [0, 0.5, 0.37], [0, 0.375, 0.2], axle], 0.018, TEAL, 8);
  tube(
    b,
    [
      [0, 0.44, 0.02],
      [0, 0.45, -0.02],
    ],
    0.016,
    TEAL,
    8
  );
  tube(b, [headLow, headTop], 0.024, TEAL_DARK, 10);
  tube(b, [headTop, [0, 1.07, 0.385]], 0.014, CHROME, 8);
  for (const side of [-1, 1]) {
    const rear: Point = [side * 0.062, 0.34, -0.58];
    tube(b, [rear, [side * 0.02, 0.72, -0.105]], 0.0105, TEAL, 6);
    tube(b, [rear, [side * 0.05, 0.36, 0.0]], 0.012, TEAL, 6);
    // A raked fork with a forward sweep at its foot.
    tube(
      b,
      [
        [side * 0.03, 0.7, 0.475],
        [side * 0.052, 0.52, 0.535],
        [side * 0.056, 0.4, 0.58],
        [side * 0.056, 0.34, 0.63],
      ],
      0.0125,
      TEAL,
      6
    );
    b.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.022, 8)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.075, 0.34, 0.63),
      CHROME
    );
    b.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.022, 8)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.08, 0.34, -0.58),
      CHROME
    );
    // The bar comes up, out and back to the hands.
    const [gx, gy, gz] = ROUND_GRIPS.at;
    const [ax, , az] = ROUND_GRIPS.along;
    const inner: Point = [side * (gx - ax * 0.075), gy, gz - az * 0.075];
    const outer: Point = [side * (gx + ax * 0.072), gy, gz + az * 0.072];
    tube(
      b,
      [[0, 1.07, 0.385], [side * 0.05, 1.085, 0.43], [side * 0.12, 1.1, 0.455], inner],
      0.011,
      CHROME,
      7
    );
    tube(b, [inner, outer], 0.0165, TAN, 9);
    b.add(new THREE.SphereGeometry(0.018, 8, 5).translate(...outer), '#5f3c24');
    // Brake levers under the grips, and their rods to the head.
    tube(
      b,
      [
        [side * 0.1, 1.075, 0.462],
        [side * 0.17, 1.066, 0.468],
        [side * 0.26, 1.058, 0.41],
      ],
      0.0055,
      CHROME,
      5
    );
    b.beam([side * 0.1, 1.075, 0.462], [side * 0.012, 0.88, 0.45], 0.006, CHROME);
    // Mudguard stays and the skirt net.
    b.beam([side * 0.066, 0.34, 0.63], [side * 0.03, 0.62, 0.89], 0.006, CHROME);
    b.beam([side * 0.07, 0.34, -0.58], [side * 0.03, 0.5, -0.92], 0.006, CHROME);
    for (let i = 0; i < 7; i++) {
      const a = 1.05 + i * 0.27;
      b.beam(
        [side * 0.062, 0.34 + 0.06 * Math.sin(a), -0.58 + 0.06 * Math.cos(a)],
        [side * 0.034, 0.34 + 0.365 * Math.sin(a), -0.58 + 0.365 * Math.cos(a)],
        0.0045,
        '#e9ddc0'
      );
    }
  }
  // Saddle: a broad tail, a narrow nose, two coil springs.
  const leather = new THREE.Shape();
  leather.moveTo(0, 0.15);
  leather.bezierCurveTo(0.035, 0.15, 0.03, 0.06, 0.05, 0.0);
  leather.bezierCurveTo(0.075, -0.045, 0.115, -0.06, 0.105, -0.105);
  leather.bezierCurveTo(0.08, -0.14, 0.03, -0.12, 0, -0.12);
  leather.bezierCurveTo(-0.03, -0.12, -0.08, -0.14, -0.105, -0.105);
  leather.bezierCurveTo(-0.115, -0.06, -0.075, -0.045, -0.05, 0.0);
  leather.bezierCurveTo(-0.03, 0.06, -0.035, 0.15, 0, 0.15);
  b.add(
    new THREE.ExtrudeGeometry(leather, {
      depth: 0.022,
      bevelSize: 0.008,
      bevelThickness: 0.01,
      bevelSegments: 2,
      curveSegments: 5,
    })
      .rotateX(Math.PI / 2)
      .translate(0, 0.866, -0.11),
    TAN
  );
  tube(b, [seat, [0, 0.83, -0.12]], 0.013, CHROME, 7);
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++)
      b.add(
        new THREE.TorusGeometry(0.015, 0.0035, 4, 8)
          .rotateX(Math.PI / 2)
          .translate(side * 0.06, 0.785 + i * 0.012, -0.185),
        CHROME
      );
  // Mudguards with a cream finish, the chain case, the rack.
  for (const [z, from, long] of [
    [-0.58, 0.05, 2.75],
    [0.63, 0.35, 2.35],
  ])
    b.add(
      new THREE.TorusGeometry(0.368, 0.017, 6, 24, long)
        .scale(1, 1, 1.5)
        .rotateZ(from)
        .rotateY(z < 0 ? Math.PI / 2 : -Math.PI / 2)
        .translate(0, 0.34, z),
      CREAM
    );
  b.rolled([0.034, 0.085, 0.58], [0.085, 0.352, -0.28], TEAL, 0.014);
  b.add(
    new THREE.CylinderGeometry(0.098, 0.098, 0.034, 20)
      .rotateZ(Math.PI / 2)
      .translate(0.085, 0.36, 0.04),
    TEAL
  );
  b.add(
    new THREE.CylinderGeometry(0.05, 0.05, 0.038, 14)
      .rotateZ(Math.PI / 2)
      .translate(0.085, 0.36, 0.04),
    CREAM
  );
  b.add(
    new THREE.CylinderGeometry(0.02, 0.02, 0.34, 10).rotateZ(Math.PI / 2).translate(...axle),
    IRON
  );
  for (const x of [-0.075, 0, 0.075])
    tube(
      b,
      [
        [x, 0.755, -0.3],
        [x, 0.755, -0.76],
      ],
      0.006,
      CHROME,
      5
    );
  for (const z of [-0.32, -0.53, -0.74]) b.box([0.17, 0.008, 0.014], [0, 0.755, z], CHROME);
  for (const side of [-1, 1])
    b.beam([side * 0.07, 0.34, -0.58], [side * 0.075, 0.75, -0.62], 0.008, CHROME);
  b.rolled([0.13, 0.055, 0.24], [0, 0.788, -0.53], '#6d7a4c', 0.02);
  for (const z of [-0.46, -0.6]) b.box([0.136, 0.06, 0.016], [0, 0.787, z], TAN);
  b.box([0.05, 0.036, 0.018], [0, 0.735, -0.775], '#c43b2b');
  // Lamp under the basket, bell by the right hand.
  b.add(
    new THREE.CylinderGeometry(0.04, 0.026, 0.075, 12)
      .rotateX(Math.PI / 2)
      .translate(0, 0.79, 0.545),
    CHROME
  );
  b.add(
    new THREE.CylinderGeometry(0.034, 0.034, 0.008, 12)
      .rotateX(Math.PI / 2)
      .translate(0, 0.79, 0.586),
    '#fff4d2'
  );
  b.add(
    new THREE.SphereGeometry(0.024, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(
      -0.1,
      1.108,
      0.452
    ),
    BRASS
  );
  for (const side of [-1, 1])
    b.beam([side * 0.05, 0.875, 0.62], [side * 0.02, 0.84, 0.44], 0.01, CHROME);
  basket(b);
  return b.finish();
}

// ---------------------------------------------------------------------------

function layThings() {
  const round = ROUND_ITEMS.length;
  return {
    cart: handcart(),
    cartWheel: cartWheel(),
    bicycle: townBicycle(),
    /** On the cart: the rest of the round, then the last to go, back to the first to go. */
    load: pile(
      restOfTheRound(),
      Array.from({ length: round }, (_, i) => {
        const item = round - 1 - i;
        const slot = ROUND_SLOTS[item];
        return move(ITEMS[item](), -Math.PI / 2, [slot.x, slot.y, slot.z]);
      })
    ),
    /** At the doors, in the world's frame, in the order they are left. */
    steps: pile(
      null,
      DROPS.map(({ step, stand, turn }, i) =>
        move(ITEMS[i](), Math.atan2(step[0] - stand[0], step[1] - stand[1]) + turn, [
          step[0],
          STEP_Y,
          step[1],
        ])
      )
    ),
    /** The one in her hands. */
    held: ITEMS.map((item) => item().finish()),
  };
}
/** Just off the paving, as everything that is put down in the street. */
export const STEP_Y = 0.012;
let things: ReturnType<typeof layThings> | undefined;
/** Built when C12 is on, by the first thing that draws one. */
export const roundsThings = () => (things ??= layThings());
