import * as THREE from 'three';
import { HallParts } from '../stationHallLight';
import { CEILING_LAMPS, lightInside, saloonLight } from './coachLight';
import { COACH } from './coachLayout';
import { FORECOURT_FINISH } from '../../exterior/forecourtFinish';

/**
 * The one inside all three coaches share (D15): teak below, cream above, bottle
 * green seats face to face across a table under each window, a lamp on every
 * table and a rack over it. Built once and lit once; what people have brought
 * with them is `passengers.ts`.
 */
const C = {
  teak: '#8a5430',
  teakDark: '#5c341c',
  cream: '#f0e4c8',
  moquette: '#2f5c49',
  moquetteLight: '#3f7159',
  piping: '#c9a14a',
  linen: '#f1ead8',
  brass: '#d9b05c',
  // ART finForecourt: the orange cloth goes when finForecourt is on for good.
  shade: FORECOURT_FINISH.lanterns ? '#d9b98a' : '#f3c778',
  bulb: '#fff0cf',
  net: '#a98a55',
  floor: '#6b4a32',
  runner: '#7a2b2e',
  curtain: '#8d3130',
  tie: '#d8ab3f',
  black: '#26211d',
} as const;

const { floor: F } = COACH;

/** A gathered curtain: folds along z, drawn in at the tie. */
function curtain(b: HallParts, side: number, z: number, toMiddle: number) {
  const { sill, head } = COACH.window;
  const g = new THREE.PlaneGeometry(1, 1, 8, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const v = p.getY(i) + 0.5;
    // Widest at the pole, pinched a third of the way up, loose at the hem.
    const wide = 0.07 + 0.11 * Math.abs(v - 0.34) ** 1.2;
    p.setXYZ(
      i,
      side * (1.215 - 0.022 * Math.cos(u * Math.PI * 7) * (0.4 + 0.6 * Math.abs(v - 0.34))),
      sill - 0.06 + v * (head - sill + 0.09),
      z + toMiddle * (0.03 + u * wide)
    );
  }
  g.computeVertexNormals();
  // Drawn so that its face looks into the coach, and a second one so that it has a back.
  const back = g.clone();
  const order = back.index!;
  for (let i = 0; i < order.count; i += 3) {
    const keep = order.getX(i);
    order.setX(i, order.getX(i + 1));
    order.setX(i + 1, keep);
  }
  back.computeVertexNormals();
  b.add(g, C.curtain);
  b.add(back, C.curtain);
  const tie = sill - 0.06 + 0.34 * (head - sill + 0.09);
  const [a, c] = [z + toMiddle * 0.02, z + toMiddle * 0.115].sort((q, r) => q - r);
  b.slab([side * 1.215 - 0.028, tie - 0.02, a], [side * 1.215 + 0.028, tie + 0.02, c], C.tie, 9);
}

/** One seat for two, its back at `z`, looking `ahead`. */
function seat(b: HallParts, side: number, z: number, ahead: 1 | -1) {
  const { x0, x1, height, depth } = COACH.seat;
  const [a, c] = side > 0 ? [x0, x1] : [-x1, -x0];
  const along = (p: number, q: number) => [z + ahead * p, z + ahead * q].sort((m, n) => m - n);
  const [s0, s1] = along(0.05, 0.05 + depth);
  b.slab([a + 0.03, F, s0 + 0.03], [c, F + 0.28, s1 - 0.05], C.teakDark, 0.4);
  const cushion = (y0: number, y1: number, p: number, q: number, colour: string, r: number) => {
    const [z0, z1] = along(p, q);
    b.rolled([c - a, y1 - y0, z1 - z0], [(a + c) / 2, (y0 + y1) / 2, (z0 + z1) / 2], colour, r);
  };
  cushion(F + 0.28, F + height, 0.07, 0.05 + depth, C.moquette, 0.045);
  cushion(F + height - 0.02, F + 1.02, 0.03, 0.145, C.moquette, 0.04);
  // A fold down the middle parts the two places; piping along the front edge.
  const [p0, p1] = along(0.145, 0.152);
  b.slab([(a + c) / 2 - 0.006, F + height, p0], [(a + c) / 2 + 0.006, F + 0.98, p1], C.piping, 9);
  // White cloths where heads rest, one to a place.
  for (const half of [-1, 1]) {
    const x = (a + c) / 2 + half * (c - a) * 0.25;
    const [h0, h1] = along(0.02, 0.153);
    b.rolled([0.3, 0.2, h1 - h0], [x, F + 0.94, (h0 + h1) / 2], C.linen, 0.02);
  }
  // The end on the gangway: a teak board with a rounded arm.
  const aisle = side * x0;
  const [e0, e1] = along(0, 0.5);
  b.slab([aisle - 0.018, F, e0], [aisle + 0.018, F + 0.62, e1], C.teak, 0.35);
  b.rolled([0.06, 0.05, 0.44], [aisle, F + 0.64, z + ahead * 0.28], C.teak, 0.02);
}

function table(b: HallParts, side: number, z: number) {
  const { x0, x1, half, top } = COACH.table;
  const middle = side * ((x0 + x1) / 2);
  b.rolled([x1 - x0, 0.035, 2 * half], [middle, top - 0.0175, z], C.teak, 0.012);
  // A white cloth, falling a little over the end and the two long edges.
  b.rolled([x1 - x0 - 0.05, 0.012, 2 * half - 0.02], [middle, top + 0.004, z], C.linen, 0.005);
  b.cylinder(
    0.022,
    0.022,
    top - F - 0.03,
    [side * (x0 + 0.16), (F + top) / 2 - 0.015, z],
    C.brass,
    8
  );
  b.cylinder(0.07, 0.1, 0.03, [side * (x0 + 0.16), F + 0.015, z], C.brass, 10);
  // The lamp: a turned brass foot, a lit shade with its bulb showing under it.
  const { x, y } = COACH.lamp;
  b.turned(
    [
      [0.055, 0],
      [0.055, 0.012],
      [0.02, 0.03],
      [0.012, 0.09],
      [0.02, 0.11],
      [0.01, 0.135],
      [0.01, 0.2],
    ],
    [side * x, y + 0.01, z],
    C.brass,
    8
  );
  b.glow = 0.86;
  const shade = new THREE.CylinderGeometry(0.052, 0.1, 0.12, 12, 1, true);
  b.add(shade.translate(side * x, y + 0.27, z), C.shade);
  b.glow = 1;
  b.ball(0.028, [side * x, y + 0.215, z], C.bulb, [1, 1, 1], 8);
  b.glow = 0;
}

function rack(b: HallParts, side: number, z0: number, z1: number) {
  const y = COACH.rack;
  for (const x of [0.86, 0.95, 1.04, 1.13, 1.22])
    b.slab([side * x - 0.006, y, z0], [side * x + 0.006, y + 0.012, z1], C.net, 1.9);
  b.cylinder(0.013, 0.013, z1 - z0, [side * 0.84, y + 0.055, (z0 + z1) / 2], C.brass, 6, 'z');
  for (let z = z0; z <= z1 + 0.01; z += COACH.bay) {
    const at = Math.min(z1 - 0.02, Math.max(z0 + 0.02, z));
    b.slab(
      [side > 0 ? 0.83 : -1.27, y - 0.02, at - 0.012],
      [side > 0 ? 1.27 : -0.83, y, at + 0.012],
      C.brass,
      9
    );
    b.beam([side * 1.26, y - 0.2, at], [side * 0.9, y - 0.02, at], 0.018, C.brass);
  }
}

export function buildSaloon(): THREE.BufferGeometry {
  const b = new HallParts();
  const { end, bays, window: w, partition, wall, cornice, gangway, ceiling, door } = COACH;
  const inner = end - 0.07;

  // Floor, with a red runner down the gangway.
  b.slab([-wall, F - 0.03, -inner], [wall, F, inner], C.floor, 0.5);
  b.slab([-0.27, F, -inner + 0.02], [0.27, F + 0.008, inner - 0.02], C.runner, 0.7);
  // The ceiling: cream boards between teak ribs, following the roof.
  const vault = new THREE.CylinderGeometry(
    wall,
    wall,
    2 * inner,
    14,
    14,
    true,
    Math.PI / 2,
    Math.PI
  )
    .rotateX(Math.PI / 2)
    .scale(-1, (ceiling - cornice) / wall, 1)
    .translate(0, cornice, 0);
  // Seen from below: mirrored across, its faces already look inwards.
  vault.computeVertexNormals();
  b.add(vault, C.cream);
  for (const z of [-partition, ...bays.slice(1).map((v) => v - COACH.bay / 2), partition]) {
    const rib = new THREE.TorusGeometry(wall - 0.03, 0.03, 4, 14, Math.PI)
      .scale(1, (ceiling - cornice) / wall, 1)
      .translate(0, cornice, z);
    b.add(rib, C.teak);
  }
  for (const z of CEILING_LAMPS) {
    b.cylinder(0.15, 0.15, 0.03, [0, ceiling - 0.03, z], C.brass, 14);
    b.glow = 0.95;
    b.ball(0.125, [0, ceiling - 0.05, z], C.bulb, [1, 0.62, 1], 12);
    b.glow = 0;
  }

  for (const side of [-1, 1]) {
    const x = (depth: number) => [side * wall, side * (wall - depth)].sort((p, q) => p - q);
    const [p0, p1] = x(0.022);
    // Teak below the windows, between them and over them.
    b.slab([p0, F, -inner], [p1, w.sill - 0.03, inner], C.teak, 0.5);
    b.slab([p0, w.head + 0.03, -inner], [p1, cornice + 0.03, inner], C.cream, 0.6);
    const edges = [
      -inner,
      -door.z - door.light,
      -door.z + door.light,
      ...bays.flatMap((z) => [z - w.half, z + w.half]),
      door.z - door.light,
      door.z + door.light,
      inner,
    ];
    for (let i = 0; i < edges.length; i += 2)
      b.slab([p0, w.sill - 0.03, edges[i]], [p1, w.head + 0.03, edges[i + 1]], C.teak, 0.4);
    // Sills and the moulding under the rack.
    const [s0, s1] = x(0.07);
    b.slab([s0, w.sill - 0.05, -partition], [s1, w.sill - 0.02, partition], C.teakDark, 0.95);
    const [m0, m1] = x(0.04);
    b.slab([m0, w.head + 0.02, -partition], [m1, w.head + 0.05, partition], C.piping, 1.9);
    for (const z of bays) {
      seat(b, side, z - COACH.bay / 2, 1);
      seat(b, side, z + COACH.bay / 2, -1);
      table(b, side, z);
      for (const e of [-1, 1]) curtain(b, side, z + e * (w.half + 0.04), -e);
    }
    rack(b, side, -partition + 0.05, partition - 0.05);
  }

  // A partition at each end, with a glazed doorway to the vestibule beyond.
  for (const e of [-1, 1]) {
    const [z0, z1] = [e * partition - 0.02, e * partition + 0.02];
    for (const side of [-1, 1]) {
      const [x0, x1] = [side * gangway, side * wall].sort((p, q) => p - q);
      b.slab([x0, F, z0], [x1, cornice + 0.02, z1], C.teak, 0.5);
      // A framed print of the line, high on the panel.
      b.slab(
        [side * 0.83 - 0.2, 2.5, e * partition - e * 0.045 - 0.012],
        [side * 0.83 + 0.2, 2.82, e * partition - e * 0.045 + 0.012],
        C.black,
        9
      );
      b.slab(
        [side * 0.83 - 0.17, 2.53, e * partition - e * 0.055 - 0.006],
        [side * 0.83 + 0.17, 2.79, e * partition - e * 0.055 + 0.006],
        '#c8c39a',
        9
      );
    }
    b.slab([-gangway, 3.12, z0], [gangway, 3.6, z1], C.teak, 0.5);
    // The end wall behind the bellows.
    for (const side of [-1, 1]) {
      const [x0, x1] = [side * gangway, side * wall].sort((p, q) => p - q);
      const [e0, e1] = [e * inner - 0.01, e * inner + 0.01];
      b.slab([x0, F, e0], [x1, cornice + 0.02, e1], C.teakDark, 0.6);
    }
  }
  return lightInside(b, saloonLight, 'railway-coach-saloon');
}
