/**
 * THE HARVEST SUPPER'S TABLES (art E18): trestles under linen, benches, and what the
 * valley has brought, laid once into one mesh. Village frame, metres. Every place that
 * somebody sits at has a plate with food on it; the empty ones have a clean plate.
 */
import * as THREE from 'three';
import {
  SUPPER_CASK,
  SUPPER_POLES,
  SUPPER_TABLES,
  supperSeat,
} from '../../constants/rareDayGround';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ball, bunting, chance, cord, hoop, rod, sheaf, slack, turned, type P3 } from './craft';

const { rows, long, wide, top, bench, benchWide, benchTop, seats } = SUPPER_TABLES;
/** The linen lies this much over the boards. */
export const CLOTH_TOP = top + 0.004;
const WOOD = ['#8a6440', '#7b5836', '#94704a'] as const;

/** How far the linen hangs: clear of the thighs of whoever sits at it. */
const DROP = 0.14;
/** From the table's edge down to the hem, and whether the red line is woven there. */
const HANGS: readonly (readonly [down: number, red: boolean])[] = [
  [0, false],
  [0.14, false],
  [0.55, false],
  [0.56, true],
  [0.74, true],
  [0.75, false],
  [1, false],
];

/**
 * Linen over the boards: one sheet, falling in folds along the sides and the ends alike,
 * its corners hanging lowest in a fold of their own.
 */
function linen(b: PlotGeometry, x: number, z: number, salt: number) {
  const [halfX, halfZ] = [long / 2 + 0.012, wide / 2 + 0.012];
  // Once round the table's edge: where, which way is out, and how far to the next corner.
  const edge: { x: number; z: number; outX: number; outZ: number; corner: number }[] = [];
  const corners = [
    [halfX, -halfZ],
    [halfX, halfZ],
    [-halfX, halfZ],
    [-halfX, -halfZ],
  ];
  corners.forEach(([cx, cz], k) => {
    const [nx, nz] = corners[(k + 1) % 4];
    const length = Math.hypot(nx - cx, nz - cz);
    const [dx, dz] = [(nx - cx) / length, (nz - cz) / length];
    const [outX, outZ] = [dz, -dx];
    const steps = Math.round(length / 0.062);
    // Three points at one corner turn the sheet round it.
    for (let i = 0; i <= steps; i++) {
      const at = (length * i) / steps;
      const near = Math.min(at, length - at);
      edge.push({ x: cx + dx * at, z: cz + dz * at, outX, outZ, corner: near });
      if (i === steps) {
        const [ax, az] = [outX + dx, outZ + dz];
        edge.push({ x: nx, z: nz, outX: ax * 0.72, outZ: az * 0.72, corner: 0 });
      }
    }
  });
  const position: number[] = [];
  const index: number[] = [];
  const colour: number[] = [];
  const dye = new THREE.Color();
  const point = (px: number, py: number, pz: number, red: boolean, light: number) => {
    position.push(px, py, pz);
    dye.set(red ? '#b5483c' : '#f0e8d6').multiplyScalar(light);
    colour.push(dye.r, dye.g, dye.b);
  };
  let along = 0;
  edge.forEach((here, i) => {
    const last = edge[i - 1];
    if (last) along += Math.hypot(here.x - last.x, here.z - last.z);
    // A fold stands out round and is pinched in between: never two alike.
    const wave = Math.sin(along * 15 + salt + 1.1 * Math.sin(along * 4.1 + salt * 2));
    const fold = 0.62 * (1 - 2 * Math.abs(wave) ** 1.6) + 0.3 * Math.sin(along * 7.3 + salt * 3);
    const tip = Math.exp(-((here.corner / 0.085) ** 2));
    const hem = DROP + 0.075 * tip + 0.007 * Math.sin(along * 5 + salt) - 0.006 * fold;
    HANGS.forEach(([down, red]) => {
      const out = down ? 0.004 + down * (0.016 + 0.02 * fold * (1 - tip) + 0.012 * tip) : 0;
      point(
        x + here.x + here.outX * out,
        CLOTH_TOP - down * hem - (down ? 0.004 : 0),
        z + here.z + here.outZ * out,
        red,
        down ? 0.84 + 0.17 * Math.max(-1, Math.min(1, fold)) * Math.min(1, down * 1.6) : 1
      );
    });
    const n = HANGS.length;
    const next = ((i + 1) % edge.length) * n;
    for (let k = 0; k < n - 1; k++) {
      const p = i * n + k;
      const q = next + k;
      index.push(p, q, q + 1, p, q + 1, p + 1);
    }
  });
  // The top, laid flat.
  const flat = position.length / 3;
  for (const [cx, cz] of corners) point(x + cx, CLOTH_TOP, z + cz, false, 1);
  index.push(flat, flat + 2, flat + 1, flat, flat + 3, flat + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  g.setIndex(index);
  g.computeVertexNormals();
  b.add(g, '#ffffff');
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
}

function trestle(b: PlotGeometry, x: number, z: number) {
  const spread = 0.27;
  for (const side of [-1, 1]) {
    rod(b, [x - 0.17, 0, z + side * spread], [x, top - 0.05, z + side * 0.2], 0.026, WOOD[1], 4);
    rod(b, [x + 0.17, 0, z + side * spread], [x, top - 0.05, z + side * 0.2], 0.026, WOOD[0], 4);
  }
  b.box([0.07, 0.05, 0.7], [x, top - 0.055, z], WOOD[2]);
  b.box([0.05, 0.05, 0.5], [x - 0.11, 0.25, z], WOOD[0]);
  b.box([0.05, 0.05, 0.5], [x + 0.11, 0.25, z], WOOD[0]);
}

function benchAt(b: PlotGeometry, x: number, z: number, salt: number) {
  // Two planks end to end, each on its own pair of legs.
  for (const half of [-1, 1]) {
    const middle = x + (half * long) / 4;
    b.rolled(
      [long / 2 - 0.02, 0.042, benchWide],
      [middle, benchTop - 0.021, z],
      WOOD[(salt + (half > 0 ? 1 : 0)) % 3],
      0.01
    );
    for (const end of [-1, 1]) {
      const leg = middle + end * (long / 4 - 0.3);
      b.box([0.05, benchTop - 0.04, 0.23], [leg, (benchTop - 0.04) / 2, z], WOOD[(salt + 2) % 3]);
    }
    b.box([long / 2 - 0.62, 0.05, 0.035], [middle, 0.2, z], WOOD[1]);
  }
}

// ---- What is on them -----------------------------------------------------------------
const PLATE = '#e9e4d8';
export function plate(b: PlotGeometry, [x, y, z]: P3) {
  turned(
    b,
    [
      [0.001, 0.007],
      [0.075, 0.007],
      [0.1, 0.018],
      [0.122, 0.021],
      [0.121, 0.013],
      [0.07, 0],
    ],
    [x, y, z],
    PLATE,
    16
  );
}
function helping(b: PlotGeometry, [x, y, z]: P3, salt: number) {
  const at = (i: number, r: number): P3 => {
    const a = i * 2.1 + salt;
    return [x + Math.cos(a) * r, y + 0.022, z + Math.sin(a) * r];
  };
  // A slice of pie, potatoes, something green, something red.
  const pie = at(0, 0.035);
  b.box([0.085, 0.038, 0.055], [pie[0], y + 0.028, pie[2]], '#c78a45', salt);
  b.box([0.075, 0.008, 0.045], [pie[0], y + 0.05, pie[2]], '#dda863', salt);
  for (let i = 0; i < 2; i++) ball(b, at(1 + i * 0.32, 0.05), [0.022, 0.017, 0.02], '#e6cf8e', 6);
  ball(b, at(2, 0.05), [0.034, 0.016, 0.027], '#5c8a3c', 6, salt);
  ball(b, at(2.5, 0.06), [0.016, 0.015, 0.016], '#b8402e', 6);
}
function loaf(b: PlotGeometry, [x, y, z]: P3, yaw: number, kind: number) {
  const crust = ['#b9742f', '#a8652a', '#c4853c'][kind % 3];
  const g = new THREE.SphereGeometry(1, 12, 8).scale(0.17, 0.085, 0.092);
  b.add(g.rotateY(yaw).translate(x, y + 0.07, z), crust);
  for (const k of [-1, 0, 1]) {
    const cut = new THREE.SphereGeometry(1, 7, 5).scale(0.012, 0.022, 0.066);
    cut.rotateY(0.45).translate(k * 0.07, 0.128 - Math.abs(k) * 0.016, 0);
    b.add(cut.rotateY(yaw).translate(x, y + 0.012, z), '#e6c18a');
  }
}
/** The loaf in the shape of a sheaf that every harvest supper has in the middle. */
function sheafLoaf(b: PlotGeometry, [x, y, z]: P3) {
  // It leans on a low board, so that everybody can see it.
  const tilt = (px: number, up: number, out: number): P3 => [
    x + px,
    y + 0.02 + up * 0.86 + out * 0.4,
    z - up * 0.42 + out * 0.86,
  ];
  b.box([0.5, 0.02, 0.3], [x, y + 0.01, z + 0.02], '#6f4c2c');
  rod(b, [x, y + 0.02, z - 0.2], tilt(0, 0.3, -0.03), 0.016, '#6f4c2c', 5);
  for (let i = 0; i < 15; i++) {
    const u = (i - 7) / 7;
    rod(
      b,
      tilt(u * 0.13, 0.03, 0),
      tilt(u * 0.07, 0.2, 0.01),
      0.013,
      i % 2 ? '#c07a32' : '#a9672a',
      5
    );
    rod(
      b,
      tilt(u * 0.07, 0.2, 0.01),
      tilt(u * 0.19, 0.34 - 0.05 * u * u, 0.012),
      0.012,
      '#b9742f',
      5
    );
  }
  // The ears lie over one another like tiles, each row a little further out.
  for (const [row, many] of [9, 12, 13].entries())
    for (let i = 0; i < many; i++) {
      const u = (2 * i) / (many - 1) - 1;
      const at = tilt(
        u * (0.15 + 0.045 * row),
        0.31 + 0.062 * row - 0.075 * u * u,
        0.03 - 0.008 * row
      );
      ball(b, at, [0.024, 0.045, 0.02], ['#c98a3e', '#d69b4e', '#bf7c33'][(i + row) % 3], 7);
    }
  b.box([0.2, 0.035, 0.03], tilt(0, 0.2, 0.022), '#dba55a');
}
function pie(b: PlotGeometry, [x, y, z]: P3, cut: boolean) {
  turned(
    b,
    [
      [0.1, 0],
      [0.135, 0.055],
      [0.145, 0.058],
    ],
    [x, y, z],
    '#d8d3c6',
    16
  );
  const crust = new THREE.CylinderGeometry(
    0.138,
    0.13,
    0.03,
    18,
    1,
    false,
    0,
    cut ? 4.9 : Math.PI * 2
  );
  b.add(crust.translate(x, y + 0.055, z), '#cc8f47');
  hoop(b, [x, y + 0.066, z], 0.132, 0.011, '#dba763', 18, 4);
  for (const a of [0.4, 2.2, 4])
    b.box(
      [0.05, 0.004, 0.008],
      [x + 0.05 * Math.cos(a), y + 0.072, z + 0.05 * Math.sin(a)],
      '#7d4a21',
      a
    );
}
function bowl(b: PlotGeometry, [x, y, z]: P3, fruit: readonly string[], salt: number) {
  turned(
    b,
    [
      [0.06, 0],
      [0.12, 0.045],
      [0.15, 0.09],
      [0.142, 0.092],
      [0.11, 0.05],
      [0.001, 0.03],
    ],
    [x, y, z],
    '#7a5330',
    14
  );
  for (let i = 0; i < 9; i++) {
    const r = i < 6 ? 0.085 : 0.035;
    const a = i * 1.05 + salt;
    const size = 0.037 + 0.006 * chance(i, salt);
    ball(
      b,
      [x + Math.cos(a) * r, y + (i < 6 ? 0.088 : 0.128), z + Math.sin(a) * r],
      [size, size * 0.93, size],
      fruit[i % fruit.length],
      8
    );
  }
}
function jug(b: PlotGeometry, [x, y, z]: P3, colour: string, yaw: number) {
  turned(
    b,
    [
      [0.055, 0],
      [0.078, 0.05],
      [0.074, 0.12],
      [0.046, 0.19],
      [0.05, 0.225],
      [0.043, 0.222],
      [0.04, 0.17],
    ],
    [x, y, z],
    colour,
    14
  );
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  cord(
    b,
    [
      [x + c * 0.045, y + 0.2, z + s * 0.045],
      [x + c * 0.105, y + 0.18, z + s * 0.105],
      [x + c * 0.11, y + 0.11, z + s * 0.11],
      [x + c * 0.074, y + 0.07, z + s * 0.074],
    ],
    0.009,
    colour
  );
}
function posy(b: PlotGeometry, [x, y, z]: P3, salt: number) {
  turned(
    b,
    [
      [0.036, 0],
      [0.04, 0.02],
      [0.04, 0.085],
      [0.034, 0.1],
    ],
    [x, y, z],
    '#a9c2bd',
    10
  );
  const petals = ['#e2b23b', '#c8443a', '#f0ead9', '#7d64a8', '#d97f34'];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + salt;
    const r = 0.03 + 0.05 * chance(i, salt);
    const up = 0.17 + 0.09 * chance(i, salt + 3);
    const head: P3 = [x + Math.cos(a) * r, y + up, z + Math.sin(a) * r];
    rod(
      b,
      [x + Math.cos(a) * 0.012, y + 0.08, z + Math.sin(a) * 0.012],
      head,
      0.0035,
      '#557a3a',
      3
    );
    ball(b, head, [0.022, 0.013, 0.022], petals[(i + salt) % petals.length], 7);
    ball(b, [head[0], head[1] + 0.009, head[2]], [0.008, 0.007, 0.008], '#7a4a22', 5);
  }
}
/** A glazed lantern: its glass and flame are the lamp mesh's (`supperLamps`). */
function lantern(b: PlotGeometry, [x, y, z]: P3) {
  b.box([0.13, 0.018, 0.13], [x, y + 0.009, z], '#2f3437');
  for (const i of [-1, 1])
    for (const k of [-1, 1])
      b.box([0.01, 0.17, 0.01], [x + i * 0.055, y + 0.1, z + k * 0.055], '#2f3437');
  turned(
    b,
    [
      [0.088, 0],
      [0.05, 0.035],
      [0.022, 0.05],
    ],
    [x, y + 0.185, z],
    '#2f3437',
    4
  );
  hoop(b, [x, y + 0.25, z], 0.02, 0.004, '#2f3437', 10, 4);
  turned(
    b,
    [
      [0.022, 0.018],
      [0.022, 0.075],
      [0.001, 0.078],
    ],
    [x, y, z],
    '#efe6cf',
    8
  );
}
function pumpkin(b: PlotGeometry, [x, y, z]: P3, size: number, colour: string) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ball(
      b,
      [x + Math.cos(a) * size * 0.45, y + size * 0.72, z + Math.sin(a) * size * 0.45],
      [size * 0.55, size * 0.72, size * 0.55],
      colour,
      8
    );
  }
  rod(
    b,
    [x, y + size * 1.3, z],
    [x + size * 0.12, y + size * 1.72, z + size * 0.05],
    size * 0.11,
    '#6d7a3a',
    5
  );
}

/** Where the lanterns stand on the tables, for the lamps. */
export const LANTERNS: readonly P3[] = rows.flatMap(({ x, z }) =>
  [-1.75, 0.55, 2.2].map((along): P3 => [x + along, CLOTH_TOP, z - 0.03])
);
/** What stands down the middle of each table, by its place along it. */
function middle(b: PlotGeometry, row: number) {
  const { x, z } = rows[row];
  const at = (along: number, across = 0): P3 => [x + along, CLOTH_TOP, z + across];
  const apples = ['#b9382c', '#c9a13a', '#a53a2b', '#8f9d3c'];
  const plums = ['#5a3557', '#6d3f5e', '#4b2f52'];
  if (row === 0) {
    sheafLoaf(b, at(-0.35, 0.03));
    bowl(b, at(-1.25, 0.02), apples, 1);
    pie(b, at(1.05, -0.03), true);
    jug(b, at(1.5, 0.07), '#7f5a38', 0.6);
    loaf(b, at(-2.15, 0.02), 0.5, 0);
    posy(b, at(0.2, 0.08), 2);
    loaf(b, at(1.85, -0.02), -0.7, 2);
  } else {
    pumpkin(b, at(-0.45), 0.15, '#cf7a2a');
    pumpkin(b, at(-0.05, 0.05), 0.09, '#d9a640');
    bowl(b, at(1.4, 0.01), plums, 4);
    pie(b, at(-1.25, 0.02), false);
    loaf(b, at(1.85, 0.01), 0.35, 1);
    jug(b, at(0.95, 0.06), '#d8d0bd', 2.6);
    posy(b, at(-2.15, 0.03), 5);
    loaf(b, at(0.2, -0.1), 1.2, 0);
  }
  for (const [lx, , lz] of LANTERNS.slice(row * 3, row * 3 + 3)) lantern(b, [lx, CLOTH_TOP, lz]);
}

/** Where somebody's plate and mug are, from their seat. */
const PLACE = { plate: 0.36, mug: [0.2, 0.47] } as const;
export function placeOf(row: 0 | 1, side: -1 | 1, seat: number) {
  const { x, z } = supperSeat(row, side, seat);
  return {
    plate: [x, CLOTH_TOP, z - side * PLACE.plate] as const,
    // To their left, by the hand that is free.
    mug: [x - side * PLACE.mug[0], CLOTH_TOP, z - side * PLACE.mug[1]] as const,
  };
}

const POLE = 3.35;
/** The lamps' cords: along each line of poles and once down the middle. */
const STRINGS: readonly (readonly [P3, P3, number])[] = [
  ...[0, 3].flatMap((first) =>
    [0, 1].map((k): readonly [P3, P3, number] => {
      const [ax, az] = SUPPER_POLES[first + k];
      const [bx, bz] = SUPPER_POLES[first + k + 1];
      return [[ax, POLE - 0.06, az], [bx, POLE - 0.06, bz], 0.42];
    })
  ),
  ...[
    [0, 4],
    [3, 1],
    [1, 5],
    [4, 2],
  ].map(([p, q]): readonly [P3, P3, number] => {
    const [a, c] = [SUPPER_POLES[p], SUPPER_POLES[q]];
    return [[a[0], POLE - 0.1, a[1]], [c[0], POLE - 0.1, c[1]], 0.5];
  }),
];
const BULB_DROP = 0.075;
/** Every bulb's middle: one about each metre and a half of cord. */
export const BULBS: readonly P3[] = STRINGS.flatMap(([a, c, sag]) => {
  const count = Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 1.45);
  return Array.from({ length: count }, (_, i): P3 => {
    const u = (i + 0.5) / count;
    return [
      a[0] + (c[0] - a[0]) * u,
      a[1] + (c[1] - a[1]) * u - sag * 4 * u * (1 - u) - BULB_DROP,
      a[2] + (c[2] - a[2]) * u,
    ];
  });
});

function poles(b: PlotGeometry) {
  SUPPER_POLES.forEach(([x, z], i) => {
    // A larch pole in a half cask of stones, with a sheaf tied to it.
    turned(
      b,
      [
        [0.17, 0],
        [0.2, 0.14],
        [0.19, 0.3],
        [0.175, 0.3],
        [0.17, 0.25],
        [0.001, 0.25],
      ],
      [x, 0, z],
      '#6b4a2b',
      12
    );
    hoop(b, [x, 0.07, z], 0.187, 0.008, '#3d3f40', 14, 4);
    hoop(b, [x, 0.24, z], 0.198, 0.008, '#3d3f40', 14, 4);
    rod(b, [x, 0.2, z], [x, POLE, z], 0.045, '#8d6d49', 8, 0.034);
    ball(b, [x, POLE + 0.03, z], [0.05, 0.045, 0.05], '#7a5a3a', 7);
    const inward = Math.sign(-8 - z);
    sheaf(b, [x, 0.24, z + inward * 0.13], 1.18, i, [0, 0, -inward * 0.05]);
  });
  STRINGS.forEach(([a, c, sag]) => cord(b, slack(a, c, sag, 12), 0.007, '#2c2f2e'));
  BULBS.forEach(([x, y, z]) =>
    rod(b, [x, y + 0.03, z], [x, y + BULB_DROP, z], 0.014, '#2c2f2e', 6)
  );
  // Pennants on the two short sides and along the back.
  const high = 2.72;
  const at = (i: number): P3 => [SUPPER_POLES[i][0], high, SUPPER_POLES[i][1]];
  bunting(b, at(0), at(3), 0.3, 1);
  bunting(b, at(2), at(5), 0.3, 2);
  bunting(b, at(3), at(4), 0.32, 3);
  bunting(b, at(4), at(5), 0.32, 4);
}

function cask(b: PlotGeometry) {
  const { x, z } = SUPPER_CASK;
  const y = 0.72;
  // A cider cask on its stillage, tap to the tables.
  for (const side of [-1, 1]) {
    b.box([0.6, 0.07, 0.09], [x, 0.44, z + side * 0.24], WOOD[1]);
    for (const end of [-1, 1])
      b.box([0.08, 0.44, 0.08], [x + end * 0.24, 0.22, z + side * 0.24], WOOD[0]);
  }
  const wood = new THREE.LatheGeometry(
    [
      [0.001, -0.42],
      [0.2, -0.42],
      [0.225, -0.4],
      [0.262, -0.2],
      [0.272, 0],
      [0.262, 0.2],
      [0.225, 0.4],
      [0.2, 0.42],
      [0.001, 0.42],
    ].map(([r, h]) => new THREE.Vector2(r, h)),
    16
  );
  b.add(wood.rotateZ(Math.PI / 2).translate(x, y, z), '#8a5d33');
  for (const [along, r] of [
    [-0.33, 0.245],
    [-0.14, 0.27],
    [0.14, 0.27],
    [0.33, 0.245],
  ])
    b.add(
      new THREE.TorusGeometry(r, 0.011, 4, 18).rotateY(Math.PI / 2).translate(x + along, y, z),
      '#43474a'
    );
  rod(b, [x - 0.41, y - 0.13, z], [x - 0.52, y - 0.13, z], 0.017, '#b08a3e', 6);
  rod(b, [x - 0.49, y - 0.09, z], [x - 0.49, y - 0.2, z], 0.013, '#b08a3e', 6);
  // Crates beside it, a stack of plates and more bread.
  b.rolled([0.5, 0.34, 0.4], [x + 0.02, 0.17, z + 0.62], '#8d6a42', 0.012);
  for (const up of [0.09, 0.2, 0.3])
    b.box([0.515, 0.012, 0.415], [x + 0.02, up, z + 0.62], '#5f4529');
  for (let i = 0; i < 7; i++) plate(b, [x - 0.08, 0.342 + i * 0.012, z + 0.6]);
  loaf(b, [x + 0.15, 0.34, z + 0.68], 1.4, 1);
  pumpkin(b, [x - 0.12, 0, z - 0.66], 0.19, '#c9722a');
  pumpkin(b, [x + 0.24, 0, z - 0.6], 0.13, '#d69a3c');
}

export interface TakenSeat {
  readonly row: 0 | 1;
  readonly side: -1 | 1;
  readonly seat: number;
}
export function supperSpread(taken: readonly TakenSeat[]): THREE.BufferGeometry {
  const b = new PlotGeometry();
  rows.forEach(({ x, z }, row) => {
    linen(b, x, z, row * 2.4);
    b.box([long, 0.03, wide - 0.02], [x, top - 0.018, z], WOOD[0]);
    for (const along of [-2.2, -0.72, 0.72, 2.2]) trestle(b, x + along, z);
    for (const side of [-1, 1] as const) {
      benchAt(b, x, z + side * bench, row + (side > 0 ? 1 : 0));
      for (let seat = 0; seat < seats; seat++) {
        const { plate: at } = placeOf(row as 0 | 1, side, seat);
        const sits = taken.some((s) => s.row === row && s.side === side && s.seat === seat);
        if (!sits && chance(seat + row * 9, side + 3) < 0.4) continue;
        plate(b, at);
        if (sits) helping(b, at, seat * 1.7 + row + side);
      }
    }
    middle(b, row);
  });
  poles(b);
  cask(b);
  const g = b.finish({ keepIndices: true });
  g.name = 'rare-supper-spread';
  return g;
}

/** A stoneware mug, its handle toward -z; the origin is its foot. */
export function mug(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  turned(
    b,
    [
      [0.034, 0],
      [0.038, 0.012],
      [0.037, 0.095],
      [0.04, 0.1],
      [0.034, 0.099],
      [0.032, 0.075],
      [0.001, 0.074],
    ],
    [0, 0, 0],
    '#ffffff',
    12
  );
  cord(
    b,
    [
      [0, 0.082, -0.036],
      [0, 0.08, -0.066],
      [0, 0.03, -0.066],
      [0, 0.026, -0.036],
    ],
    0.0065,
    '#ffffff'
  );
  const g = b.finish({ keepIndices: true });
  g.name = 'rare-supper-mug';
  return g;
}
/** The glass of a bulb, and of a lantern's flame. */
export function supperGlass(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.042, 10, 8).scale(1, 1.25, 1);
}
