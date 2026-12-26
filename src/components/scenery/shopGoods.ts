/**
 * What the four Meadow shops sell, laid out in their windows (F10, and the bread of F7). Each
 * takes the window's middle along z; `d` below is metres out from the brick, `u` along z, which
 * runs to the left for somebody in the street.
 */
import * as THREE from 'three';
import { SHOP_CASE } from '../../constants/meadowBakery';
import { MEADOW_ROW } from '../../constants/meadowWay';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { fruit, ripened } from '../village/square/fruitCrate';
import { chance } from '../village/square/houseMesh';
import { bread, type Bread } from './breadShapes';
import { COMMUNITY_BICYCLE_GEOMETRY as bike, BICYCLE_WHEELS } from './commuterBicycle';
import { Faces, pendant, type Lamp, type V3 } from './shopLight';

const X = MEADOW_ROW.front;
const { board } = SHOP_CASE;
const oak = '#a5683a',
  dark = '#4b2f1f',
  pine = '#c29a60',
  brass = '#d9a24a',
  iron = '#2f3535',
  steel = '#aeb4b1',
  paper = '#f3e9cf';

/** Two lamps in each window, over the goods. */
export const caseLamps = (m: number, stall = false): Lamp[] =>
  [-0.95, 0.95].map((u) => ({
    at: [X + (stall ? 0.42 : 0.34), 2.24, m + u],
    power: 0.62,
    bulb: 0.11,
  }));
const SHADES = ['#19534c', '#6a3230', '#314a62', '#47634f'] as const;
export function caseLights(b: PlotGeometry, i: number, m: number) {
  for (const { at } of caseLamps(m, i === 2))
    pendant(b, at as V3, i === 2 ? 2.72 : 2.52, SHADES[i], 0.62);
}

/** A price on a card, stuck in on a pin or stood against a tray. */
function ticket(b: PlotGeometry, x: number, y: number, z: number, seed: number) {
  const from = b.parts.length;
  b.box([0.004, 0.062, 0.1], [0, 0.031, 0], paper);
  b.box([0.002, 0.01, 0.066], [0.003, 0.047, 0.004], '#4a3b2f');
  b.box([0.002, 0.02, 0.05], [0.003, 0.02, -0.01 + 0.02 * chance(seed, 3)], '#9e3220');
  const place = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0, 0.3 * (chance(seed, 4) - 0.5), -0.22))
    .setPosition(x, y, z);
  for (const g of b.parts.slice(from)) g.applyMatrix4(place);
}

/** Put what `lay` makes in its own frame (x to the street, z to the left) where it belongs. */
function on(b: PlotGeometry, at: V3, tip: number, turn: number, lay: () => void) {
  const from = b.parts.length;
  lay();
  const place = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0, turn, -tip, 'YZX'))
    .setPosition(...at);
  for (const g of b.parts.slice(from)) g.applyMatrix4(place);
}

// --- The baker ---------------------------------------------------------------------------------

type Laid = readonly [kind: Bread, x: number, z: number, turn: number, y?: number, tip?: number];
const side = Math.PI / 2;
const TRAYS: readonly (readonly Laid[])[] = [
  [
    ['cob', 0.06, -0.24, 0.3],
    ['cob', 0.07, 0.0, 1.1],
    ['cob', 0.05, 0.25, 2.2],
    ['cob', -0.12, -0.12, 0.7],
    ['cob', -0.13, 0.13, 1.9],
    ['cob', -0.03, 0.01, 0.4, 0.085],
  ],
  [
    ['bloomer', 0.09, -0.18, 0.06],
    ['bloomer', 0.09, 0.19, -0.05],
    ['bloomer', -0.09, -0.17, -0.08],
    ['bloomer', -0.08, 0.2, 0.1],
    ['bloomer', -0.0, 0.0, 0.16, 0.088],
  ],
  [
    ...Array.from(
      { length: 15 },
      (_, k): Laid => [
        'bun',
        0.12 - 0.115 * Math.floor(k / 6),
        -0.28 + 0.112 * (k % 6) + 0.05 * (Math.floor(k / 6) % 2),
        k,
      ]
    ),
    ...Array.from(
      { length: 5 },
      (_, k): Laid => ['bun', 0.05 - 0.1 * Math.floor(k / 3), -0.13 + 0.115 * (k % 3), k * 2, 0.044]
    ),
  ],
  [
    ['tin', 0.03, -0.3, 0.05 + side],
    ['tin', 0.02, -0.16, -0.04 + side],
    ['tin', 0.03, -0.02, 0.03 + side],
    ['tin', 0.02, 0.24, side - 0.35],
    ['tin', -0.02, -0.09, side + 0.1, 0.142],
  ],
];

export function breadWindow(b: PlotGeometry, m: number, shelves: boolean) {
  // Boards on blocks tip the bread towards the street, over linen that hangs a little.
  TRAYS.forEach((lies, i) => {
    const u = 1.24 - i * 0.83;
    b.box([0.05, 0.075, 0.6], [X + 0.36, board + 0.0375, m + u], dark);
    on(b, [X + 0.515, board + 0.068, m + u], 0.2, 0.02 * (i % 2 ? 1 : -1), () => {
      b.box([0.4, 0.02, 0.76], [0, 0, 0], oak);
      b.box([0.415, 0.006, 0.6], [0.002, 0.013, 0.01], i % 2 ? '#e6dcc2' : '#f2ede0');
      lies.forEach(([kind, x, z, turn, y = 0, tip = 0], k) =>
        bread(b, kind, [x, 0.016 + y, z], {
          turn,
          tip,
          bake: chance(k, i + 20),
          seed: k + 9 * i,
          size: 0.95 + 0.12 * chance(k, i + 30),
        })
      );
    });
    ticket(b, X + 0.7, board + 0.012, m + u + (i % 2 ? 0.2 : -0.24), i);
  });
  // A step behind: cottage loaves and plaits, sticks in a basket at one end, a cake at the other.
  b.box([0.24, 0.03, 2.3], [X + 0.25, board + 0.23, m + 0.1], oak);
  for (const u of [-0.95, 0.1, 1.15])
    b.box([0.2, 0.215, 0.03], [X + 0.25, board + 0.108, m + u], dark);
  const step = board + 0.245;
  for (const [i, u] of [0.98, 0.68].entries())
    bread(b, 'cottage', [X + 0.25, step, m + u], {
      turn: i,
      bake: 0.5 + 0.3 * i,
      seed: i,
      size: 1.05,
    });
  bread(b, 'plait', [X + 0.27, step, m + 0.26], { turn: 0.1, bake: 0.5, seed: 3, size: 1.12 });
  bread(b, 'plait', [X + 0.25, step, m - 0.16], { turn: -0.06, bake: 0.75, seed: 5, size: 1.12 });
  bread(b, 'cottage', [X + 0.25, step, m - 0.56], { turn: 0.5, bake: 0.4, seed: 7 });
  bread(b, 'cottage', [X + 0.25, step, m - 0.86], { turn: 2.5, bake: 0.7, seed: 8, size: 1.06 });
  const basket = [X + 0.29, m + 1.56] as const;
  for (const [r0, r1, h, y, colour] of [
    [0.165, 0.125, 0.36, 0.18, '#b98a50'],
    [0.176, 0.172, 0.04, 0.355, '#d0a467'],
    [0.162, 0.158, 0.03, 0.22, '#96693a'],
    [0.142, 0.138, 0.03, 0.08, '#96693a'],
  ] as const)
    b.add(
      new THREE.CylinderGeometry(r0, r1, h, 14, 1, true).translate(basket[0], board + y, basket[1]),
      colour
    );
  b.add(
    new THREE.CylinderGeometry(0.158, 0.158, 0.01, 14).translate(
      basket[0],
      board + 0.32,
      basket[1]
    ),
    '#3b2718'
  );
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    const [dx, dz] = k ? [0.092 * Math.cos(a), 0.092 * Math.sin(a)] : [0, 0];
    bread(b, 'baguette', [basket[0] + dx, board + 0.37 + 0.04 * chance(k, 6), basket[1] + dz], {
      tip: side - 0.12,
      turn: a,
      bake: chance(k, 7),
      seed: k,
      size: 0.92,
    });
  }
  const cake = [X + 0.3, m - 1.52] as const;
  for (const [r0, r1, h, y, colour] of [
    [0.03, 0.085, 0.2, 0.1, '#eee9dc'],
    [0.18, 0.16, 0.016, 0.208, '#f6f2e8'],
    [0.135, 0.137, 0.09, 0.261, '#e8c98a'],
    [0.138, 0.138, 0.016, 0.262, '#a5333a'],
    [0.13, 0.139, 0.016, 0.313, '#fffaf0'],
  ] as const)
    b.add(new THREE.CylinderGeometry(r0, r1, h, 20).translate(cake[0], board + y, cake[1]), colour);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    b.add(
      new THREE.IcosahedronGeometry(0.016, 1).translate(
        cake[0] + 0.095 * Math.cos(a),
        board + 0.333,
        cake[1] + 0.095 * Math.sin(a)
      ),
      '#b3262c'
    );
  }
  if (!shelves) return;
  // With no room behind the glass yet, shelves of bread close the window.
  for (const [row, y] of [1.2, 1.6].entries()) {
    b.box([0.2, 0.026, 3.66], [X + 0.22, y, m], oak);
    b.box([0.012, 0.05, 3.66], [X + 0.32, y - 0.004, m], dark);
    const kinds: readonly Bread[] = row
      ? ['cob', 'plait', 'bloomer', 'cob']
      : ['tin', 'bloomer', 'cob', 'tin'];
    let u = 1.72;
    for (let k = 0; u > -1.7; k++) {
      const kind = kinds[Math.floor(k / 4) % 4];
      const w = { cob: 0.235, bloomer: 0.35, tin: 0.155, plait: 0.35 }[kind as 'cob'];
      if (chance(k, row + 40) > 0.12)
        bread(b, kind, [X + 0.21, y + 0.013, m + u - w / 2], {
          turn: (kind === 'tin' ? side : 0) + 0.2 * (chance(k, 41) - 0.5),
          bake: chance(k, row + 42),
          seed: k + 30 * row,
        });
      u -= w + 0.03 + 0.05 * chance(k, 43);
    }
  }
}

// --- The cheesemonger --------------------------------------------------------------------------

const RINDS = [
  '#b48a4e',
  '#d6903a',
  '#8f8168',
  '#c9a45e',
  '#a63a2c',
  '#e0c890',
  '#5e5246',
] as const;
const PASTES = [
  '#efcf7c',
  '#f2b64c',
  '#efe6c4',
  '#ecc870',
  '#f3cf6a',
  '#f7efd6',
  '#e9ddb0',
] as const;

/** A round cheese on `at`; `gone` is the angle somebody has bought, open towards the street. */
export function cheese(
  b: PlotGeometry,
  at: V3,
  r: number,
  h: number,
  kind: number,
  gone = 0,
  turn = 0
) {
  const soft = Math.min(0.02, h * 0.2);
  const line = [
    [0.001, 0],
    [r - soft, 0],
    [r, soft],
    [r * 1.012, h / 2],
    [r, h - soft],
    [r - soft, h],
    [0.001, h],
  ].map(([a, y]) => new THREE.Vector2(a, y));
  const start = Math.PI / 2 + gone / 2 + turn;
  const g = new THREE.LatheGeometry(
    line,
    Math.max(6, Math.round(18 * (1 - gone / 6.3))),
    start,
    Math.PI * 2 - gone
  );
  b.add(g.translate(...at), RINDS[kind]);
  // Cloth marks and bloom: the rind is never one colour.
  const c = g.attributes.color,
    p = g.attributes.position;
  for (let i = 0; i < c.count; i++) {
    // The flat of the top and the bottom is one colour, or each slice of it would show.
    const flat = Math.hypot(p.getX(i) - at[0], p.getZ(i) - at[2]) < r - soft * 1.5;
    const k = flat ? 1.04 : 0.86 + 0.22 * chance(i, kind + 11);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  if (!gone) return;
  const f = new Faces();
  for (const [a, s] of [
    [start, -1],
    [start + Math.PI * 2 - gone, 1],
  ] as const) {
    const [dx, dz] = [Math.sin(a), Math.cos(a)];
    const at2 = (k: number, y: number): V3 => [at[0] + dx * k, at[1] + y, at[2] + dz * k];
    const lay = (q: readonly [V3, V3, V3, V3], colour: string) =>
      s < 0 ? f.quad(q[0], q[1], q[2], q[3], colour) : f.quad(q[1], q[0], q[3], q[2], colour);
    // Right up to the rind, all the way round its edge.
    for (let i = 1; i < line.length - 2; i++) {
      const [low, high] = [line[i], line[i + 1]];
      lay([at2(0, low.y), at2(low.x, low.y), at2(high.x, high.y), at2(0, high.y)], PASTES[kind]);
    }
    if (kind === 2)
      for (let k = 0; k < 9; k++) {
        // Blue veins, a hair in front of the paste.
        const [u, v] = [0.02 + (r - 0.05) * chance(k, 71), 0.02 + (h - 0.05) * chance(k, 72)];
        const off = 0.0015 * s;
        const push = (q: V3): V3 => [q[0] + dz * off, q[1], q[2] - dx * off];
        const [w, t, lean] = [0.012 + 0.02 * chance(k, 73), 0.005, 0.012 * (chance(k, 74) - 0.5)];
        lay(
          [
            push(at2(u, v)),
            push(at2(u + w, v + lean)),
            push(at2(u + w, v + lean + t)),
            push(at2(u, v + t)),
          ],
          '#4c6272'
        );
      }
  }
  f.into(b);
}

/** A slice as it comes away: its point to the street. */
function wedge(
  b: PlotGeometry,
  at: V3,
  r: number,
  h: number,
  angle: number,
  turn: number,
  kind: number
) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  for (let i = 0; i <= 4; i++) {
    const a = -angle / 2 + (angle * i) / 4;
    s.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  s.lineTo(0, 0);
  b.add(
    new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .rotateY(turn)
      .translate(...at),
    PASTES[kind]
  );
  const rim = new THREE.CylinderGeometry(
    r + 0.004,
    r + 0.004,
    h + 0.004,
    4,
    1,
    true,
    Math.PI / 2 - angle / 2,
    angle
  );
  b.add(rim.rotateY(turn).translate(at[0], at[1] + h / 2, at[2]), RINDS[kind]);
}

export const CLOCHE = { d: 0.5, u: -0.62, r: 0.2, h: 0.17 } as const;

export function cheeseWindow(b: PlotGeometry, m: number) {
  b.rolled([0.6, 0.035, 3.62], [X + 0.4, board + 0.018, m], '#eae6da', 0.01);
  const top = board + 0.036;
  // From the left: red Edams with one cut, the great cheddar and its slice, a Stilton, a Brie
  // under glass, and goat's cheeses on straw.
  const ball = (d: number, y: number, u: number) => {
    b.add(
      new THREE.SphereGeometry(0.078, 14, 9).scale(1, 0.9, 1).translate(X + d, y + 0.07, m + u),
      '#a8281f'
    );
    b.add(
      new THREE.CylinderGeometry(0.018, 0.024, 0.004, 8).translate(X + d, y + 0.1405, m + u),
      '#d8b45a'
    );
  };
  for (let k = 0; k < 6; k++) ball(0.33 + 0.16 * Math.floor(k / 3), top, 1.62 - 0.163 * (k % 3));
  ball(0.41, top + 0.118, 1.54);
  ball(0.41, top + 0.118, 1.38);
  b.add(
    new THREE.CylinderGeometry(0.27, 0.27, 0.022, 24).translate(X + 0.42, top + 0.011, m + 0.76),
    oak
  );
  cheese(b, [X + 0.4, top + 0.022, m + 0.78], 0.215, 0.19, 0, 0.95, 0.15);
  wedge(b, [X + 0.6, top + 0.002, m + 0.42], 0.19, 0.085, 0.42, 2.5, 0);
  b.add(
    new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20).translate(X + 0.4, top + 0.01, m + 0.06),
    '#6f8d8b'
  );
  cheese(b, [X + 0.38, top + 0.02, m + 0.08], 0.105, 0.24, 2, 1.7, -0.1);
  wedge(b, [X + 0.6, top + 0.002, m - 0.02], 0.1, 0.07, 0.7, 2.9, 2);
  const { d, u, r } = CLOCHE;
  b.add(
    new THREE.CylinderGeometry(r + 0.03, r + 0.02, 0.024, 26).translate(X + d, top + 0.012, m + u),
    '#d8c08c'
  );
  cheese(b, [X + d, top + 0.024, m + u], 0.15, 0.042, 5, 0.8, 0.1);
  b.add(
    new THREE.SphereGeometry(0.018, 8, 6).translate(X + d, top + 0.05 + CLOCHE.h + 0.075, m + u),
    '#dfe8e6'
  );
  // Straw, laid criss-cross, with the small ones in rows.
  for (let k = 0; k < 40; k++) {
    const g = new THREE.BoxGeometry(0.22, 0.004, 0.005)
      .rotateY(3.1 * chance(k, 61))
      .rotateZ(0.05 * (chance(k, 62) - 0.5));
    b.add(
      g.translate(
        X + 0.36 + 0.24 * chance(k, 63),
        top + 0.004 + 0.01 * chance(k, 64),
        m - 1.38 + 0.5 * (chance(k, 65) - 0.5)
      ),
      ['#d9bd72', '#c9a758', '#e4cd8c'][k % 3]
    );
  }
  for (let k = 0; k < 9; k++) {
    const [a, z] = [0.29 + 0.14 * Math.floor(k / 3), -1.21 - 0.155 * (k % 3)];
    if (k % 3 === 1)
      b.add(
        new THREE.CylinderGeometry(0.018, 0.05, 0.075, 4)
          .rotateY(0.6 + k)
          .translate(X + a, top + 0.05, m + z),
        k === 4 ? '#5f5e5a' : '#f4efe0'
      );
    else cheese(b, [X + a, top + 0.013, m + z], 0.05, 0.045, k % 2 ? 5 : 6);
  }
  for (const [k, z] of [1.05, 0.28, -0.32, -0.98].entries())
    ticket(b, X + 0.68, top, m + z, k + 10);
  // Two shelves of whole cheeses behind, in ones and twos.
  for (const [row, y] of [1.12, 1.62].entries()) {
    b.box([0.36, 0.034, 3.68], [X + 0.29, y, m], oak);
    b.box([0.014, 0.05, 3.68], [X + 0.475, y - 0.006, m], dark);
    for (const z of [-0.62, 0.62]) b.box([0.3, 0.12, 0.03], [X + 0.25, y - 0.075, m + z], dark);
    let z = 1.68;
    for (let k = 0; z > -1.6; k++) {
      const n = chance(k, row + 50);
      const wide = 0.115 + 0.055 * n;
      const kind = [0, 3, 4, 2, 1, 6, 0, 5][(k + row * 3) % 8];
      const tall = 0.075 + 0.075 * chance(k, row + 51);
      if (z - wide < -1.74) break;
      cheese(
        b,
        [X + 0.29 + 0.02 * (n - 0.5), y + 0.017, m + z - wide],
        wide,
        tall,
        kind,
        k % 5 === 3 ? 0.9 : 0,
        0.3 * (n - 0.5)
      );
      if (k % 3 === 0 && tall < 0.13)
        cheese(b, [X + 0.285, y + 0.017 + tall, m + z - wide], wide * 0.94, tall * 0.95, kind);
      z -= 2 * wide + 0.025 + 0.05 * chance(k, 52);
    }
  }
}

// --- The cycle shop ----------------------------------------------------------------------------

export function cycleWindow(b: PlotGeometry, m: number) {
  // The roadster on its repair stand, where it has always been but for a step to the left.
  const [stand, roadster] = [X + 0.38, m + 0.62];
  for (const [dx, dy, dz] of BICYCLE_WHEELS)
    b.parts.push(bike.wheel.clone().translate(stand + dx, board + dy, roadster + dz));
  b.parts.push(bike.frame.clone().translate(stand, board, roadster));
  b.beam([stand, board, roadster - 0.29], [stand, 1.28, roadster - 0.16], 0.044, '#24322f');
  // Tyres and a wheel hang on the wall; a frame waits for them on its hooks.
  const tyre = (d: number, y: number, u: number, r = 0.31, colour = '#24262a') => {
    b.add(
      new THREE.TorusGeometry(r, 0.021, 6, 26).rotateY(Math.PI / 2).translate(X + d, y, m + u),
      colour
    );
  };
  b.box([0.05, 0.05, 3.6], [X + 0.14, 2.06, m], dark);
  for (const [k, u] of [-0.5, -0.66, -0.82].entries())
    tyre(0.21 + 0.035 * k, 1.75, u, 0.31, k === 1 ? '#7b5a3c' : '#24262a');
  const spare = bike.wheel.clone();
  spare.computeBoundingBox();
  const centre = spare.boundingBox!.getCenter(new THREE.Vector3());
  b.parts.push(spare.translate(X + 0.24 - centre.x, 1.76 - centre.y, m - 1.42 - centre.z));
  const red = '#b23327';
  // Beside the roadster's basket, not over it: off the rail on two hooks.
  const at = (y: number, u: number): V3 => [X + 0.2, y, m + u - 0.84];
  for (const u of [1.06, 1.4]) {
    b.beam([X + 0.14, 2.075, m + u - 0.84], [X + 0.225, 2.085, m + u - 0.84], 0.016, steel);
    b.beam([X + 0.225, 2.09, m + u - 0.84], [X + 0.225, 1.965, m + u - 0.84], 0.016, steel);
    b.beam([X + 0.23, 1.97, m + u - 0.84], [X + 0.17, 1.968, m + u - 0.84], 0.016, steel);
  }
  const [seat, headTop, headLow, foot, hub] = [
    at(2.0, 0.98),
    at(1.99, 1.5),
    at(1.87, 1.53),
    at(1.55, 1.1),
    at(1.6, 0.66),
  ];
  for (const [p, q, w] of [
    [seat, headTop, 0.028],
    [foot, headLow, 0.032],
    [seat, foot, 0.03],
    [seat, hub, 0.018],
    [foot, hub, 0.022],
    [at(2.05, 1.49), at(1.84, 1.54), 0.036],
  ] as const)
    b.beam(p, q, w, red);
  for (const [p, r] of [
    [foot, 0.03],
    [hub, 0.02],
  ] as const)
    b.add(new THREE.CylinderGeometry(r, r, 0.05, 10).rotateZ(Math.PI / 2).translate(...p), steel);
  // The bench on the right: oil and patches, a tool box, pumps in a stand, lamps and bells.
  b.box([0.3, 0.04, 1.42], [X + 0.3, board + 0.34, m - 1.08], oak);
  for (const u of [-0.42, -1.74]) b.box([0.26, 0.32, 0.04], [X + 0.3, board + 0.16, m + u], dark);
  const top = board + 0.36;
  const tin = (d: number, y: number, u: number, h: number, r: number, colour: string) => {
    b.add(new THREE.CylinderGeometry(r, r, h, 12).translate(X + d, y + h / 2, m + u), colour);
    b.add(
      new THREE.CylinderGeometry(r * 0.96, r, 0.006, 12).translate(X + d, y + h + 0.003, m + u),
      steel
    );
    b.add(
      new THREE.CylinderGeometry(r + 0.001, r + 0.001, h * 0.42, 12, 1, true).translate(
        X + d,
        y + h * 0.5,
        m + u
      ),
      paper
    );
  };
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 3 - row; k++)
      tin(
        0.3,
        top + row * 0.106,
        -0.55 - 0.05 * row - 0.1 * k,
        0.1,
        0.046,
        k % 2 ? '#2c5a78' : '#b8872e'
      );
  b.add(
    new THREE.CylinderGeometry(0.03, 0.05, 0.09, 12).translate(X + 0.38, top + 0.045, m - 0.98),
    '#3a6b4c'
  );
  b.beam([X + 0.38, top + 0.085, m - 0.98], [X + 0.44, top + 0.19, m - 0.94], 0.009, brass);
  b.box([0.18, 0.1, 0.32], [X + 0.29, top + 0.05, m - 1.26], '#8f2f28');
  b.box([0.185, 0.02, 0.33], [X + 0.29, top + 0.108, m - 1.26], '#a8392f');
  b.beam([X + 0.29, top + 0.15, m - 1.36], [X + 0.29, top + 0.15, m - 1.16], 0.014, steel);
  for (const s of [-1, 1])
    b.beam(
      [X + 0.29, top + 0.115, m - 1.26 + s * 0.1],
      [X + 0.29, top + 0.15, m - 1.26 + s * 0.1],
      0.012,
      steel
    );
  for (let k = 0; k < 4; k++) {
    const u = -1.5 - 0.06 * k;
    b.add(
      new THREE.CylinderGeometry(0.012, 0.012, 0.36, 8).translate(X + 0.27, top + 0.18, m + u),
      k % 2 ? '#1f2224' : steel
    );
    b.add(
      new THREE.CylinderGeometry(0.018, 0.015, 0.06, 8).translate(X + 0.27, top + 0.385, m + u),
      '#2a2422'
    );
  }
  b.box([0.07, 0.09, 0.27], [X + 0.27, top + 0.045, m - 1.59], oak);
  // On the board before it, saddles on their posts, a coil of chain and a roll of spanners.
  for (const [k, u] of [-0.62, -0.92].entries()) {
    b.add(
      new THREE.CylinderGeometry(0.012, 0.012, 0.15, 8).translate(X + 0.58, board + 0.09, m + u),
      steel
    );
    b.add(
      new THREE.CylinderGeometry(0.05, 0.06, 0.02, 12).translate(X + 0.58, board + 0.01, m + u),
      dark
    );
    b.add(
      new THREE.SphereGeometry(1, 12, 7)
        .scale(0.075, 0.028, 0.075)
        .translate(X + 0.58, board + 0.18, m + u - 0.04),
      k ? '#2a2220' : '#7a4526'
    );
    b.add(
      new THREE.SphereGeometry(1, 10, 6)
        .scale(0.032, 0.022, 0.09)
        .translate(X + 0.58, board + 0.178, m + u + 0.06),
      k ? '#2a2220' : '#7a4526'
    );
  }
  for (const [r, y] of [
    [0.075, 0.012],
    [0.068, 0.03],
    [0.074, 0.046],
  ] as const)
    b.add(
      new THREE.TorusGeometry(r, 0.01, 4, 20)
        .rotateX(Math.PI / 2)
        .translate(X + 0.6, board + y, m - 1.18),
      '#6f7473'
    );
  on(b, [X + 0.59, board + 0.008, m - 1.55], 0.12, 0.05, () => {
    b.box([0.24, 0.008, 0.4], [0, 0, 0], '#7c5230');
    for (let k = 0; k < 6; k++) {
      const [z, l] = [-0.16 + 0.064 * k, 0.2 - 0.016 * k];
      b.box([l, 0.008, 0.013], [0, 0.009, z], '#c2c7c4');
      for (const s of [-1, 1])
        b.add(
          new THREE.CylinderGeometry(0.017, 0.017, 0.009, 8).translate((s * l) / 2, 0.009, z),
          '#c2c7c4'
        );
      b.box([0.02, 0.01, 0.4], [0.045 * (k % 2 ? 1 : -1), 0.008, 0], '#5f3d23');
    }
  });
  for (let k = 0; k < 5; k++) {
    const [d, u] = [0.6 - 0.02 * (k % 2), -0.1 - 0.085 * k];
    b.add(
      new THREE.SphereGeometry(0.03, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(
        X + d,
        board + 0.012,
        m + u
      ),
      k % 3 ? brass : steel
    );
    b.add(
      new THREE.CylinderGeometry(0.031, 0.031, 0.012, 12).translate(X + d, board + 0.006, m + u),
      iron
    );
  }
  for (const [k, u] of [1.66, 1.5].entries()) {
    b.add(
      new THREE.CylinderGeometry(0.05, 0.036, 0.08, 14)
        .rotateZ(-Math.PI / 2)
        .translate(X + 0.62, board + 0.055, m + u),
      k ? '#22272a' : steel
    );
    b.add(
      new THREE.CylinderGeometry(0.044, 0.044, 0.006, 14)
        .rotateZ(-Math.PI / 2)
        .translate(X + 0.663, board + 0.055, m + u),
      '#fff1c9'
    );
  }
  ticket(b, X + 0.68, board, m + 0.6, 21);
  ticket(b, X + 0.68, board, m - 0.76, 22);
}

// --- The fruiterer -----------------------------------------------------------------------------

type Crop = 'apple' | 'orange' | 'pear' | 'lemon' | 'plum' | 'carrot' | 'cabbage' | 'leek';
const PEAR = [
  [0.62, -0.7],
  [1, -0.15],
  [0.7, 0.55],
  [0.4, 1.15],
  [0.001, 1.28],
].map(([x, y]) => new THREE.Vector2(x, y));

function crop(b: PlotGeometry, kind: Crop, colour: string, at: V3, k: number, seed: number) {
  const n = seed * 40 + k;
  const [a, c, e] = [chance(n, 81), chance(n, 82), chance(n, 83)];
  const put = (g: THREE.BufferGeometry, tint: string) => b.add(g.translate(...at), tint);
  const lean = (g: THREE.BufferGeometry) =>
    g
      .rotateX(0.9 * (a - 0.5))
      .rotateZ(0.9 * (c - 0.5))
      .rotateY(6 * e);
  if (kind === 'apple' || kind === 'orange') {
    const r = (kind === 'apple' ? 0.047 : 0.05) * (0.92 + 0.14 * a);
    const from = b.parts.length;
    b.add(
      kind === 'apple' ? fruit('apple', r, 8) : new THREE.SphereGeometry(r, 9, 6),
      ripened(colour, n)
    );
    // A stalk to every apple, a leaf to some, and the green button of an orange.
    if (kind === 'apple')
      b.add(
        new THREE.CylinderGeometry(0.0035, 0.0025, 0.03, 3, 1, true).translate(
          0.003,
          r * 0.72 + 0.012,
          0
        ),
        '#4a3420'
      );
    if (k % (kind === 'apple' ? 4 : 5) === 1) leaf(b, [0.004, r * 0.78 + 0.008, 0], 0.052);
    if (kind === 'orange')
      b.add(new THREE.CylinderGeometry(0.006, 0.007, 0.004, 5).translate(0, r, 0), '#5e7a35');
    const place = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0.9 * (a - 0.5), 6 * e, 0.9 * (c - 0.5)))
      .setPosition(...at);
    for (const g of b.parts.slice(from)) g.applyMatrix4(place);
  } else if (kind === 'pear') {
    put(
      lean(new THREE.LatheGeometry(PEAR, 8).scale(0.04, 0.043, 0.04)).rotateX(0.5),
      ripened(colour, n)
    );
  } else if (kind === 'lemon') {
    put(lean(new THREE.SphereGeometry(0.036, 8, 6).scale(1, 1, 1.35)), ripened(colour, n, 0.4));
  } else if (kind === 'plum') {
    put(lean(new THREE.SphereGeometry(0.031, 7, 5).scale(1, 0.9, 1.15)), ripened(colour, n, 0.6));
  } else if (kind === 'carrot') {
    put(
      new THREE.ConeGeometry(0.02, 0.2, 6)
        .rotateX(Math.PI / 2 + 0.16 * (a - 0.5))
        .rotateY(side + 0.2 * (c - 0.5)),
      ripened(colour, n, 0.4)
    );
  } else if (kind === 'leek') {
    put(new THREE.CylinderGeometry(0.018, 0.02, 0.2, 7).rotateZ(side + 0.1 * (a - 0.5)), '#eef0d8');
    put(
      new THREE.CylinderGeometry(0.036, 0.018, 0.14, 6).rotateZ(side).translate(-0.16, 0.006, 0),
      ripened(colour, n, 0.5)
    );
  } else {
    // A cabbage is its leaves: a tight heart and an outer few lying open.
    put(new THREE.SphereGeometry(0.066, 9, 6), ripened('#a9c07a', n, 0.4));
    for (let j = 0; j < 5; j++) {
      const t = (j * Math.PI * 2) / 5 + e * 6;
      const g = new THREE.SphereGeometry(0.083, 5, 4, -0.62, 1.24, 0.75, 1.3).rotateY(t);
      put(g.scale(1, 0.92, 1), ripened(j % 2 ? '#5d8a48' : colour, n + j, 0.4));
    }
  }
}

function leaf(b: PlotGeometry, [x, y, z]: V3, long: number) {
  const f = new Faces();
  // Two halves that fold along the rib, both ways up.
  const [w, h] = [long * 0.27, long * 0.12];
  const [root, tip, rib]: V3[] = [
    [x, y, z],
    [x + long, y + h, z],
    [x + long * 0.5, y + h * 1.2, z],
  ];
  for (const s of [-1, 1]) {
    const edge: V3 = [x + long * 0.48, y + h * 1.7, z + s * w];
    const tint = s > 0 ? '#5f8f3c' : '#4a7a30';
    if (s > 0) f.quad(root, edge, tip, rib, tint);
    else f.quad(root, rib, tip, edge, tint);
    if (s > 0) f.quad(root, rib, tip, edge, '#7da050');
    else f.quad(root, edge, tip, rib, '#7da050');
  }
  f.into(b);
}

interface Bed {
  readonly kind: Crop;
  readonly colour: string;
  readonly across: number;
  readonly deep: number;
  /** How many more lie on top. */
  readonly heap: number;
}
const FRONT: readonly Bed[] = [
  { kind: 'plum', colour: '#5b2b4a', across: 11, deep: 4, heap: 14 },
  { kind: 'orange', colour: '#df7d22', across: 8, deep: 3, heap: 8 },
  { kind: 'apple', colour: '#8fae42', across: 8, deep: 3, heap: 9 },
  { kind: 'apple', colour: '#b0302a', across: 8, deep: 3, heap: 9 },
];
const BACK: readonly Bed[] = [
  { kind: 'cabbage', colour: '#6f9a55', across: 4, deep: 1, heap: 0 },
  { kind: 'carrot', colour: '#d9742a', across: 13, deep: 1, heap: 9 },
  { kind: 'pear', colour: '#b7ab45', across: 8, deep: 3, heap: 6 },
  { kind: 'lemon', colour: '#e8c53a', across: 9, deep: 3, heap: 7 },
];

/** A slatted crate, its front to the street, with a gap between its boards and a bed inside. */
function crate(
  b: PlotGeometry,
  at: V3,
  tip: number,
  { kind, colour, across, deep, heap }: Bed,
  seed: number
) {
  const [w, d, h] = [0.41, 0.155, 0.125];
  on(b, at, tip, 0.03 * (chance(seed, 90) - 0.5), () => {
    const wood = (n: number) =>
      ['#c29a60', '#b48a52', '#a87d48'][Math.floor(3 * chance(n, seed + 91))];
    for (const [k, y] of [0.03, 0.095].entries())
      for (const s of [-1, 1]) {
        b.box([0.012, 0.055, 2 * w], [s * d, y, 0], wood(k + s));
        b.box([2 * d, 0.055, 0.012], [0, y, s * w], wood(k + 5 * s));
      }
    for (const s of [-1, 1])
      for (const e of [-1, 1])
        b.box([0.022, h, 0.022], [s * (d - 0.017), h / 2, e * (w - 0.017)], '#8f6a3e');
    b.box([2 * d - 0.02, 0.012, 2 * w - 0.02], [0, h - 0.058, 0], '#4a5d43');
    let k = 0;
    const lay = (n: number, rows: number, y: number, gone: number) => {
      const [stepZ, stepX] = [
        (2 * (w - 0.055)) / Math.max(1, n - 1),
        rows > 1 ? (2 * (d - 0.055)) / (rows - 1) : 0,
      ];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < n; i++, k++) {
          if (chance(k, seed + 93) < gone) continue;
          crop(
            b,
            kind,
            colour,
            [
              rows > 1 ? d - 0.055 - j * stepX : 0,
              h - 0.035 + y + 0.012 * chance(k, seed + 94),
              -w + 0.055 + i * stepZ + 0.018 * (chance(k, seed + 95) - 0.5) + (j % 2) * 0.012,
            ],
            k,
            seed
          );
        }
    };
    lay(across, deep, 0, 0.03);
    // What was tipped in last lies on top, towards the back.
    for (let i = 0; i < heap; i++, k++)
      crop(
        b,
        kind,
        colour,
        [
          -0.05 + 0.09 * chance(i, seed + 96),
          h + 0.022 + 0.012 * chance(i, seed + 97),
          ((i + 0.5) / heap - 0.5) * 1.5 * w,
        ],
        k,
        seed
      );
  });
}

export function fruitStall(b: PlotGeometry, m: number) {
  b.box([0.29, 0.3, 3.62], [X + 0.27, board + 0.15, m], dark);
  b.box([0.31, 0.02, 3.66], [X + 0.27, board + 0.31, m], pine);
  FRONT.forEach((bed, i) => {
    const u = 1.32 - 0.88 * i;
    crate(b, [X + 0.565, board + 0.052, m + u], 0.27, bed, i + 1);
    ticket(b, X + 0.735, board + 0.02, m + u + 0.2 * (chance(i, 2) - 0.5), i + 30);
  });
  BACK.forEach((bed, i) => {
    const u = 1.32 - 0.88 * i;
    crate(b, [X + 0.29, board + 0.362, m + u], 0.24, bed, i + 6);
  });
  // An iron rail under the awning: scales, two hands of bananas, strings of onions.
  const rail = 2.3;
  b.beam([X + 0.42, rail, m - 1.8], [X + 0.42, rail, m + 1.8], 0.02, iron);
  for (const u of [-1.7, 0, 1.7]) {
    b.beam([X + 0.42, rail, m + u], [X + 0.42, 2.76, m + u], 0.014, iron);
    b.beam([X + 0.1, rail + 0.02, m + u], [X + 0.42, rail, m + u], 0.014, iron);
  }
  const [sx, su] = [X + 0.42, 0.36];
  const dial = rail - 0.2;
  b.beam([sx, rail, m + su], [sx, dial + 0.1, m + su], 0.012, brass);
  b.add(
    new THREE.CylinderGeometry(0.105, 0.105, 0.06, 22)
      .rotateZ(Math.PI / 2)
      .translate(sx, dial, m + su),
    '#2f5a4c'
  );
  b.add(
    new THREE.CylinderGeometry(0.111, 0.111, 0.012, 22)
      .rotateZ(Math.PI / 2)
      .translate(sx + 0.03, dial, m + su),
    brass
  );
  b.add(
    new THREE.CylinderGeometry(0.095, 0.095, 0.006, 22)
      .rotateZ(Math.PI / 2)
      .translate(sx + 0.036, dial, m + su),
    '#f6efd9'
  );
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    b.add(
      new THREE.BoxGeometry(0.003, k % 3 ? 0.014 : 0.024, 0.005)
        .translate(0, 0.08, 0)
        .rotateX(a)
        .translate(sx + 0.04, dial, m + su),
      '#33291f'
    );
  }
  b.add(
    new THREE.BoxGeometry(0.003, 0.082, 0.007)
      .translate(0, 0.034, 0)
      .rotateX(0.5)
      .translate(sx + 0.042, dial, m + su),
    '#a02a1e'
  );
  const pan = dial - 0.42;
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + 0.4;
    b.beam(
      [sx, dial - 0.1, m + su],
      [sx + 0.135 * Math.cos(a), pan + 0.03, m + su + 0.135 * Math.sin(a)],
      0.006,
      brass
    );
  }
  b.add(new THREE.CylinderGeometry(0.15, 0.08, 0.05, 20).translate(sx, pan + 0.01, m + su), brass);
  b.add(
    new THREE.CylinderGeometry(0.138, 0.138, 0.002, 20).translate(sx, pan + 0.0365, m + su),
    '#8a6428'
  );
  for (let k = 0; k < 4; k++)
    crop(
      b,
      'apple',
      '#b0302a',
      [sx + 0.05 * Math.cos(k * 1.6), pan + 0.065, m + su + 0.055 * Math.sin(k * 1.6)],
      k * 2,
      17
    );
  for (const [n, u] of [-0.42, -0.74].entries()) {
    b.beam([X + 0.42, rail, m + u], [X + 0.42, rail - 0.12, m + u], 0.012, iron);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI * 2) / 8 + n;
      const bend = new THREE.CatmullRomCurve3(
        [
          [0, 0],
          [0.055, -0.03],
          [0.085, -0.095],
          [0.074, -0.165],
        ].map(([r, y]) => new THREE.Vector3(r * Math.cos(a), y - 0.03 * (k % 2), r * Math.sin(a)))
      );
      b.add(
        new THREE.TubeGeometry(bend, 5, 0.0165, 6).translate(X + 0.42, rail - 0.12, m + u),
        ripened('#e3bd3c', k + 9 * n, 0.4)
      );
    }
    b.add(
      new THREE.CylinderGeometry(0.014, 0.022, 0.04, 6).translate(X + 0.42, rail - 0.125, m + u),
      '#6b6a2e'
    );
  }
  for (const [n, u] of [-1.3, -1.52, 1.2, 1.46].entries()) {
    const garlic = n > 1;
    // The dry stalks plaited together, down to the lowest three and no further.
    const drop = garlic ? 0.052 : 0.074;
    b.beam([X + 0.42, rail, m + u], [X + 0.42, rail - 0.13 - 4 * drop, m + u], 0.014, '#b59a5c');
    for (let k = 0; k < 5; k++)
      b.add(
        new THREE.SphereGeometry(0.017, 6, 4)
          .scale(0.9, 1.15, 1)
          .translate(X + 0.42, rail - 0.015 - k * 0.021, m + u + (k % 2 ? 0.008 : -0.008)),
        k % 2 ? '#c4aa6a' : '#a98d50'
      );
    // Threes that touch one another round it, each three turned into the gaps of the last.
    for (let k = 0; k < 15; k++) {
      const a = (k % 3) * 2.094 + Math.floor(k / 3) * 1.05 + n;
      const r = garlic ? 0.029 : 0.041 + 0.006 * chance(k, n);
      const out = r * 1.08;
      const [bx, bz] = [X + 0.42 + out * Math.cos(a), m + u + out * Math.sin(a)];
      const y = rail - 0.15 - Math.floor(k / 3) * drop - 0.006 * (k % 3);
      const skin = garlic ? ripened('#efe6d2', k, 0.2) : ripened('#85552f', k + 20 * n, 0.32);
      b.add(new THREE.SphereGeometry(r, 7, 5).scale(1, 0.9, 1).translate(bx, y, bz), skin);
      // The dry neck goes in to the plait.
      b.beam(
        [bx, y + r * 0.72, bz],
        [X + 0.42 + 0.3 * out * Math.cos(a), y + r * 1.5, m + u + 0.3 * out * Math.sin(a)],
        r * 0.36,
        garlic ? '#d8ccb0' : '#c09a5a'
      );
    }
  }
}
