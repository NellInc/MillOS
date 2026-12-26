/**
 * What closes the castle's court (art entry F5): an arcade across its north end
 * with a painted wall behind it, a fountain with a gilt swan, clipped trees in
 * square tubs, a portcullis cut to its arch and battlements on the square tower.
 * Castle units, 1.5 m each, all of it in the castle's own vertex-coloured craft
 * mesh. The numbers a walker meets are in `constants/castleCourt.ts`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ARCADE,
  arcadePier,
  COURT_TREES,
  FOUNTAIN,
  HEDGE,
  TREE_TUB,
} from '../../constants/castleCourt';
import type { GardenPlot } from '../garden/gardenPlot';
import { SPECIES } from '../garden/plantMarks';
import { turned } from './castleBelvedere';

type P2 = readonly [number, number];
const F = 3.2;
const LIGHT = '#e6ebed';
const PALE = '#dde3e6';
const MID = '#c5cdd2';
const DARK = '#aab4ba';
const IRON = '#262e32';
const GOLD = '#d4a63a';
const BLUE = '#1d4f8a';
const OAK = '#785434';
const OAK_DARK = '#4e3620';

const arc = (r: number, from: number, to: number, n: number, y = 0): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [r * Math.cos(a), y + r * Math.sin(a)] as const;
  });
const shape = (points: readonly P2[]) =>
  new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
const slab = (s: THREE.Shape, deep: number, curves = 8) =>
  new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: curves });

/** Eight-pointed gilt star, a hair in front of the wall at `z`. */
const star = (b: GardenPlot, x: number, y: number, z: number, r: number) =>
  b.add(starFace(r).translate(x, y, z + 0.006), GOLD);
function starFace(r: number) {
  const points = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8 + Math.PI / 2;
    const l = i % 2 ? r * 0.36 : i % 4 ? r * 0.72 : r;
    return [l * Math.cos(a), l * Math.sin(a)] as const;
  });
  return new THREE.ShapeGeometry(shape(points));
}

function arcade(b: GardenPlot, fine: GardenPlot) {
  const { bay, bays, arch, front, thick, back, spring, wall, minX, maxX, door } = ARCADE;
  const near = front + thick / 2;
  // The wall over the arches, one piece with five round heads cut out of its foot.
  const face: P2[] = [
    [minX, wall],
    [minX, spring],
  ];
  for (let i = 0; i < bays; i++) {
    const mid = arcadePier(i) + bay / 2;
    face.push(...arc(arch, Math.PI, 0, 14).map(([x, y]) => [mid + x, spring + y] as const));
  }
  face.push([maxX, spring], [maxX, wall]);
  b.add(slab(shape(face), thick).translate(0, 0, front - thick / 2), PALE);

  for (let i = 0; i < bays; i++) {
    const mid = arcadePier(i) + bay / 2;
    // Voussoirs in two stones, the keystone the longest.
    const n = 11;
    for (let k = 0; k < n; k++) {
      const [a0, a1] = [(Math.PI * k) / n + 0.012, (Math.PI * (k + 1)) / n - 0.012];
      const key = k === (n - 1) / 2;
      const outer = arch + (key ? 0.3 : 0.17);
      const block = shape([...arc(arch - 0.02, a0, a1, 2), ...arc(outer, a1, a0, 2)]);
      const deep = key ? 0.13 : 0.075;
      b.add(slab(block, deep).translate(mid, spring, near - 0.01), k % 2 ? '#b9c6d2' : LIGHT);
    }
    // A thin roll round the voussoirs.
    b.add(
      new THREE.TorusGeometry(arch + 0.2, 0.026, 4, 9, Math.PI).translate(mid, spring, near + 0.03),
      MID
    );
  }
  for (let i = 0; i <= bays; i++) {
    const x = arcadePier(i);
    if (i > 0 && i < bays) column(b, fine, x, front, spring);
    else {
      // Half piers against the palas and the tower.
      const wide = 0.34;
      b.box([wide, spring - F, thick + 0.06], [x, (F + spring) / 2, front], PALE);
      b.box([wide + 0.1, 0.2, thick + 0.16], [x, F + 0.1, front], MID);
      b.box([wide + 0.1, 0.12, thick + 0.14], [x, spring - 0.06, front], LIGHT);
    }
    // A sunk roundel over each pier, a blue stone in it.
    fine.add(
      new THREE.TorusGeometry(0.15, 0.028, 5, 16).translate(x, spring + 0.86, near + 0.01),
      LIGHT
    );
    fine.add(
      new THREE.CircleGeometry(0.14, 16).translate(x, spring + 0.86, near + 0.006),
      '#4a6d96'
    );
  }
  // Cornice on a row of small corbels.
  const wide = maxX - minX;
  const cx = (minX + maxX) / 2;
  for (let i = 0; i < 38; i++) {
    const x = minX + ((i + 0.5) * wide) / 38;
    fine.box([0.11, 0.1, 0.12], [x, wall - 0.05, near + 0.05], i % 3 ? MID : PALE);
  }
  b.box([wide, 0.07, thick + 0.26], [cx, wall + 0.035, front + 0.06], LIGHT);
  b.box([wide, 0.06, thick + 0.36], [cx, wall + 0.1, front + 0.11], MID);

  roof(b);
  gable(b);
  hall(b, fine, door);
  void back;
}

function column(b: GardenPlot, fine: GardenPlot, x: number, z: number, top: number) {
  b.box([0.46, 0.12, 0.46], [x, F + 0.06, z], MID);
  const high = top - F;
  b.add(
    turned(
      [
        [0.21, 0.12],
        [0.22, 0.15],
        [0.21, 0.19],
        [0.165, 0.215],
        [0.175, 0.25],
        [0.14, 0.275],
        [0.146, 0.9],
        [0.132, high - 0.36],
        [0.155, high - 0.345],
        [0.155, high - 0.32],
        [0.13, high - 0.31],
        [0.15, high - 0.22],
        [0.215, high - 0.13],
      ],
      12
    ).translate(x, F, z),
    '#d6dde0'
  );
  // A cushion capital: square above, four leaves at its corners.
  b.box([0.4, 0.075, 0.4], [x, top - 0.1, z], PALE);
  b.box([0.47, 0.065, 0.47], [x, top - 0.032, z], LIGHT);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    fine.add(
      new THREE.SphereGeometry(0.06, 6, 5)
        .scale(0.8, 1.7, 0.8)
        .translate(x + Math.cos(a) * 0.19, top - 0.2, z + Math.sin(a) * 0.19),
      LIGHT
    );
  }
}

const ROOF = {
  front: -9.98,
  back: -12.2,
  low: ARCADE.wall + 0.13,
  high: ARCADE.wall + 1.2,
} as const;
/** The two faces of a slate that anybody sees: its back and its lower edge. */
function slate(wide: number, thick: number, long: number) {
  const g = new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2).translate(0, thick / 2, 0);
  const edge = new THREE.PlaneGeometry(wide, thick).translate(0, 0, long / 2);
  const both = mergeGeometries([g, edge])!;
  g.dispose();
  edge.dispose();
  return both;
}
/** Lean-to of blue slate, laid in courses that lap. */
function roof(b: GardenPlot) {
  const { minX, maxX } = ARCADE;
  const rows = 9;
  const run = (ROOF.front - ROOF.back) / rows,
    rise = (ROOF.high - ROOF.low) / rows;
  const tilt = Math.atan2(rise, run);
  const long = Math.hypot(run, rise);
  const TONES = ['#2f6094', '#36689b', '#2a5786', '#3d6f9f', '#315f8d'];
  for (let r = 0; r < rows; r++) {
    const n = 27;
    const wide = (maxX - minX) / n;
    const slip = r % 2 ? wide / 2 : 0;
    for (let i = 0; i < n + (slip ? 1 : 0); i++) {
      const x0 = Math.max(minX, minX + i * wide - slip),
        x1 = Math.min(maxX, minX + (i + 1) * wide - slip);
      b.add(
        slate(x1 - x0 - 0.012, 0.03, long + 0.07)
          .rotateX(tilt + 0.05)
          .translate(
            (x0 + x1) / 2,
            ROOF.low + (r + 0.5) * rise + 0.02,
            ROOF.front - (r + 0.5) * run
          ),
        TONES[(i * 7 + r * 3 + ((i * r) % 4)) % TONES.length]
      );
    }
  }
  b.box([maxX - minX, 0.05, 0.07], [(minX + maxX) / 2, ROOF.low - 0.03, ROOF.front + 0.03], IRON);
}

/** The stepped gable over the middle arch: the swan in a roundel, and a bell in the cote above. */
function gable(b: GardenPlot) {
  const x = ARCADE.door.x;
  const z = ARCADE.front + ARCADE.thick / 2 + 0.02;
  const y = ARCADE.wall + 0.13;
  const deep = 0.34;
  // Half of it, from the foot up: how wide, to what height.
  const steps = [
    [1.5, 0.36],
    [1.16, 0.84],
    [0.84, 1.36],
    [0.46, 2.5],
  ] as const;
  const right: P2[] = [];
  let foot = 0;
  for (const [half, top] of steps) {
    right.push([half, foot], [half, top]);
    foot = top;
  }
  const face = shape([...right.map(([px, py]) => [-px, py] as const).reverse(), ...right]);
  const bell = { half: 0.25, foot: 1.56, spring: 2.02 };
  const hole = new THREE.Path();
  hole.moveTo(-bell.half, bell.foot);
  hole.lineTo(bell.half, bell.foot);
  hole.lineTo(bell.half, bell.spring);
  hole.absarc(0, bell.spring, bell.half, 0, Math.PI, false);
  hole.closePath();
  face.holes.push(hole);
  b.add(slab(face, deep, 6).translate(x, y, z - deep), PALE);
  // Copings on the steps, a string under the cote, and the cote's own small roof.
  steps.slice(0, 3).forEach(([half, top], i) => {
    const wide = half - steps[i + 1][0];
    for (const side of [-1, 1]) {
      const cx = x + side * (half - wide / 2 + 0.03);
      b.box([wide + 0.08, 0.07, deep + 0.12], [cx, y + top + 0.035, z - deep / 2], LIGHT);
      b.box([0.1, 0.13, 0.1], [cx, y + top + 0.13, z - deep / 2], MID);
    }
  });
  b.box([1.02, 0.07, deep + 0.1], [x, y + 1.47, z - deep / 2], MID);
  b.box([1.1, 0.08, deep + 0.2], [x, y + 2.53, z - deep / 2], LIGHT);
  b.add(
    new THREE.ConeGeometry(0.78, 0.85, 4)
      .rotateY(Math.PI / 4)
      .scale(1, 1, 0.52)
      .translate(x, y + 2.99, z - deep / 2),
    '#2f6094'
  );
  for (const side of [-1, 1])
    b.box(
      [0.08, bell.spring - bell.foot, 0.06],
      [x + side * (bell.half + 0.07), y + (bell.spring + bell.foot) / 2, z + 0.02],
      LIGHT
    );
  b.add(
    new THREE.TorusGeometry(bell.half + 0.07, 0.04, 5, 12, Math.PI).translate(
      x,
      y + bell.spring,
      z + 0.02
    ),
    LIGHT
  );
  // The bell on its yoke.
  b.box([0.52, 0.06, 0.07], [x, y + 2.14, z - deep / 2], OAK_DARK);
  b.add(
    turned(
      [
        [0.17, 0],
        [0.165, 0.03],
        [0.12, 0.1],
        [0.1, 0.22],
        [0.07, 0.28],
        [0, 0.3],
      ],
      12
    ).translate(x, y + 1.82, z - deep / 2),
    GOLD
  );
  b.add(new THREE.SphereGeometry(0.035, 6, 5).translate(x, y + 1.8, z - deep / 2), IRON);
  // The roundel.
  b.add(new THREE.TorusGeometry(0.5, 0.06, 5, 24).translate(x, y + 0.76, z + 0.01), LIGHT);
  b.add(
    new THREE.CylinderGeometry(0.49, 0.49, 0.03, 28).rotateX(Math.PI / 2).translate(x, y + 0.76, z),
    BLUE
  );
  swanSign(b, x, y + 0.73, z + 0.015, 1.42);
  b.add(
    turned(
      [
        [0.05, 0],
        [0.03, 0.08],
        [0.03, 0.14],
        [0.085, 0.2],
        [0.085, 0.24],
        [0.03, 0.3],
        [0.012, 0.52],
        [0, 0.54],
      ],
      10
    ).translate(x, y + 3.36, z - deep / 2),
    GOLD
  );
}

/** A flat gilt swan for the roundel. */
function swanSign(b: GardenPlot, x: number, y: number, z: number, grow: number) {
  const s = new THREE.Shape();
  s.moveTo(-0.24, 0.02);
  s.quadraticCurveTo(-0.15, -0.15, 0.03, -0.14);
  s.quadraticCurveTo(0.2, -0.13, 0.17, 0.0);
  s.quadraticCurveTo(0.1, 0.1, 0.15, 0.17);
  s.quadraticCurveTo(0.17, 0.2, 0.2, 0.17);
  s.lineTo(0.26, 0.145);
  s.lineTo(0.22, 0.215);
  s.quadraticCurveTo(0.16, 0.27, 0.1, 0.21);
  s.quadraticCurveTo(0.05, 0.13, 0.1, 0.02);
  s.quadraticCurveTo(-0.02, 0.09, -0.14, 0.07);
  s.closePath();
  b.add(slab(s, 0.018, 5).scale(grow, grow, 1).translate(x, y, z), GOLD);
}

/** Behind the arches: flags, a painted wall with stars, a beamed ceiling and an oak door left open. */
function hall(b: GardenPlot, fine: GardenPlot, door: typeof ARCADE.door) {
  const { front, thick, back, minX, maxX, spring, wall, bays, bay } = ARCADE;
  const cx = (minX + maxX) / 2,
    wide = maxX - minX;
  const top = ROOF.high + 0.12;
  // The back wall, with the way through and two round lights.
  const s = shape([
    [minX, F],
    [door.x - door.half, F],
    [door.x - door.half, door.spring],
    ...arc(door.half, Math.PI, 0, 12).map(([x, y]) => [door.x + x, door.spring + y] as const),
    [door.x + door.half, F],
    [maxX, F],
    [maxX, top],
    [minX, top],
  ]);
  b.add(slab(s, 0.32, 10).translate(0, 0, back - 0.32), PALE);
  b.box([wide, 0.09, 0.46], [cx, top + 0.045, back - 0.16], LIGHT);
  // Painted plaster on the court side: a warm stone dado, a gilt line, blue above with stars.
  const lift = 0.012;
  const paint = (points: readonly P2[], colour: string, out = lift) =>
    b.add(slab(shape(points), out).translate(0, 0, back), colour);
  const head = wall - 0.16;
  const dado = F + 1.0;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? minX : maxX;
    const jamb = door.x + side * (door.half + 0.16);
    const flip = (points: P2[]) => (side < 0 ? points : points.slice().reverse());
    paint(
      flip([
        [edge, F],
        [jamb, F],
        [jamb, dado],
        [edge, dado],
      ]),
      '#c9ab86'
    );
    paint(
      flip([
        [edge, dado],
        [jamb, dado],
        [jamb, door.spring],
        ...arc(door.half + 0.16, side < 0 ? Math.PI : 0, Math.PI / 2, 8).map(
          ([x, y]) => [door.x + x, door.spring + y] as const
        ),
        [door.x, head],
        [edge, head],
      ]),
      '#2c5689'
    );
    const from = Math.min(edge, jamb),
      long = Math.abs(jamb - edge);
    b.box([long, 0.045, 0.03], [from + long / 2, dado, back + 0.02], GOLD);
    b.box([long, 0.02, 0.026], [from + long / 2, dado - 0.09, back + 0.018], '#8c4a34');
    b.box([long, 0.12, 0.05], [from + long / 2, F + 0.06, back + 0.03], MID);
  }
  b.box([wide, 0.05, 0.03], [cx, head - 0.03, back + 0.02], GOLD);
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 17; i++) {
      const x = minX + 0.34 + i * 0.51 + (row % 2 ? 0.255 : 0);
      const y = dado + 0.3 + row * 0.5;
      if (x > maxX - 0.2 || y > head - 0.15) continue;
      const over = Math.hypot(x - door.x, Math.max(0, y - door.spring));
      if (over < door.half + 0.32) continue;
      star(fine, x, y, back + lift, (i + row) % 3 ? 0.075 : 0.105);
    }
  // Stone round the door.
  for (const side of [-1, 1])
    b.box(
      [0.17, door.spring - F, 0.4],
      [door.x + side * (door.half + 0.075), (F + door.spring) / 2, back - 0.16],
      LIGHT
    );
  for (let k = 0; k < 9; k++) {
    const [a0, a1] = [(Math.PI * k) / 9 + 0.012, (Math.PI * (k + 1)) / 9 - 0.012];
    const block = shape([
      ...arc(door.half - 0.01, a0, a1, 2),
      ...arc(door.half + (k === 4 ? 0.26 : 0.17), a1, a0, 2),
    ]);
    b.add(slab(block, 0.4).translate(door.x, door.spring, back - 0.36), k % 2 ? '#b9c6d2' : LIGHT);
  }
  // The oak leaf stands open against the wall of the walk.
  const hinge = [door.x - door.half - 0.04, back + 0.02] as const;
  const leaf: [THREE.BufferGeometry, string][] = [];
  const planks = 5,
    broad = (2 * door.half - 0.06) / planks;
  for (let i = 0; i < planks; i++) {
    const x = 0.03 + (i + 0.5) * broad;
    const u = Math.min(1, Math.abs(x - door.half) / door.half);
    const high = door.spring - F + door.half * Math.sqrt(1 - u * u) * 0.96;
    leaf.push([
      new THREE.BoxGeometry(broad - 0.012, high, 0.06).translate(x, high / 2 + 0.03, 0),
      i % 2 ? OAK : '#6b4a2d',
    ]);
  }
  for (const y of [0.45, 1.5])
    leaf.push([new THREE.BoxGeometry(0.94, 0.07, 0.085).translate(0.49, y, 0), IRON]);
  leaf.push([new THREE.TorusGeometry(0.07, 0.014, 5, 12).translate(0.98, 1.0, 0.05), GOLD]);
  for (const [g, c] of leaf)
    b.add(g.rotateY(-Math.PI / 2 - 0.12).translate(hinge[0], F, hinge[1]), c);
  // Ceiling: dark boards on beams that rest over the piers.
  const inside = front - thick / 2;
  const deep = inside - back;
  b.box([wide, 0.06, deep], [cx, wall - 0.03, (inside + back) / 2], '#5a4430');
  for (let i = 0; i <= bays * 2; i++)
    b.box(
      [0.11, 0.15, deep],
      [Math.min(maxX - 0.06, minX + 0.3 + i * (bay / 2)), wall - 0.13, (inside + back) / 2],
      i % 2 ? OAK_DARK : OAK
    );
  // Two flags to a bay, a border along the front.
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 3; j++) {
      const w = wide / 10,
        d = (deep + thick) / 3;
      b.box(
        [w - 0.014, 0.02, d - 0.014],
        [minX + (i + 0.5) * w, F + 0.004, back + (j + 0.5) * d],
        (i + j) % 2 ? '#b8c4cc' : '#dbe0e1'
      );
    }
  // The far side, seen from the north terrace: strips, a band and small round-headed niches.
  const north = back - 0.32;
  for (let i = 0; i <= bays; i++)
    b.box([0.24, top - F - 0.1, 0.09], [arcadePier(i), (F + top) / 2 - 0.05, north - 0.04], LIGHT);
  b.box([wide, 0.09, 0.12], [cx, spring + 0.5, north - 0.05], MID);
  b.box([wide, 0.3, 0.1], [cx, F + 0.15, north - 0.05], MID);
  for (const i of [0, 1, 3, 4]) {
    const x = arcadePier(i) + bay / 2;
    b.add(
      slab(
        shape([
          [x - 0.36, F + 0.75],
          [x + 0.36, F + 0.75],
          ...arc(0.36, 0, Math.PI, 8, F + 1.75).map(([px, y]) => [px + x, y] as const),
        ]),
        0.03
      ).translate(0, 0, north - 0.03),
      '#2c5689'
    );
    fine.add(
      starFace(0.2)
        .rotateY(Math.PI)
        .translate(x, F + 1.62, north - 0.036),
      GOLD
    );
    b.add(
      new THREE.TorusGeometry(0.4, 0.045, 5, 14, Math.PI).translate(x, F + 1.75, north - 0.04),
      LIGHT
    );
    b.box([0.92, 0.08, 0.16], [x, F + 0.72, north - 0.07], LIGHT);
  }
  for (const [i, y] of ARCADE_LAMPS.map((lamp, k) => [k, lamp[1]] as const)) {
    const [x, , z] = ARCADE_LAMPS[i];
    fine.beam([x, y + 0.2, z], [x, wall - 0.06, z], 0.022, IRON);
    fine.add(new THREE.ConeGeometry(0.17, 0.14, 6).translate(x, y + 0.23, z), IRON);
    fine.add(new THREE.CylinderGeometry(0.13, 0.1, 0.03, 6).translate(x, y - 0.16, z), IRON);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      fine.beam(
        [x + Math.cos(a) * 0.1, y - 0.16, z + Math.sin(a) * 0.1],
        [x + Math.cos(a) * 0.125, y + 0.17, z + Math.sin(a) * 0.125],
        0.016,
        IRON
      );
    }
  }
}

/** Lanterns in the arcade: the middle of the glass. */
export const ARCADE_LAMPS: readonly (readonly [number, number, number])[] = [1, 3].map(
  (i) => [arcadePier(i) + ARCADE.bay / 2, F + 2.05, (ARCADE.front + ARCADE.back) / 2] as const
);
/** With them the lights of the fountain: one in each side of the basin, just over the water. */
export const arcadeLenses = () => [
  ...ARCADE_LAMPS.map(([x, y, z]) =>
    new THREE.CylinderGeometry(0.105, 0.08, 0.29, 6).translate(x, y, z)
  ),
  ...Array.from({ length: 8 }, (_, i) =>
    new THREE.SphereGeometry(0.05, 8, 4)
      .scale(1.6, 0.7, 0.6)
      .translate(0, 0, 1.08)
      .rotateY((i * Math.PI) / 4)
      .translate(FOUNTAIN.x, FOUNTAIN.water + 0.02, FOUNTAIN.z)
  ),
];

/** Lamplight on the flags: x, z, radius. */
export const COURT_POOLS = [
  [FOUNTAIN.x, FOUNTAIN.z, 2.9],
  [ARCADE.door.x, -10.2, 3.1],
] as const;

/** Where the water leaves the upper bowl, and the swan stands. */
export const BOWL = { radius: 0.66, lip: F + 1.16 } as const;
function fountain(b: GardenPlot, fine: GardenPlot) {
  const { x, z } = FOUNTAIN;
  const put = (profile: readonly P2[], sides: number, colour: string, turn = 0) =>
    b.add(turned(profile, sides).rotateY(turn).translate(x, F, z), colour);
  const EIGHTH = Math.PI / 8;
  // Lathes of eight sides, flat between their corners.
  const eight = (profile: readonly P2[], colour: string) => {
    const g = turned(profile, 8).rotateY(EIGHTH).toNonIndexed();
    g.computeVertexNormals();
    b.add(g.translate(x, F, z), colour);
  };
  eight(
    [
      [1.62, 0],
      [1.62, 0.07],
      [1.3, 0.07],
    ],
    MID
  );
  eight(
    [
      [1.42, 0.07],
      [1.42, 0.14],
      [1.35, 0.19],
      [1.3, 0.24],
      [1.3, 0.38],
      [1.35, 0.42],
    ],
    PALE
  );
  eight(
    [
      [1.35, 0.42],
      [1.42, 0.45],
      [1.44, 0.49],
      [1.41, 0.53],
      [1.24, 0.53],
      [1.2, 0.5],
      [1.17, 0.2],
    ],
    LIGHT
  );
  eight(
    [
      [1.18, 0.21],
      [0, 0.21],
    ],
    '#6d97a6'
  );
  // A blue tile sunk in each side of the basin, a gilt boss on it.
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4);
    const put8 = (g: THREE.BufferGeometry, c: string) =>
      fine.add(g.rotateY(a).translate(x, F, z), c);
    const flat = 1.3 * Math.cos(EIGHTH);
    put8(new THREE.BoxGeometry(0.62, 0.16, 0.02).translate(0, 0.31, flat + 0.006), DARK);
    put8(new THREE.BoxGeometry(0.56, 0.11, 0.02).translate(0, 0.31, flat + 0.012), '#3f6796');
    put8(
      new THREE.SphereGeometry(0.035, 8, 5).scale(1, 1, 0.5).translate(0, 0.31, flat + 0.022),
      GOLD
    );
  }
  put(
    [
      [0.34, 0.2],
      [0.34, 0.5],
      [0.3, 0.54],
      [0.2, 0.58],
      [0.15, 0.66],
      [0.19, 0.76],
      [0.23, 0.84],
      [0.17, 0.92],
      [0.2, 0.97],
      [0.42, 1.03],
      [0.62, 1.12],
      [BOWL.radius, 1.16],
      [BOWL.radius, 1.2],
      [0.6, 1.2],
      [0.5, 1.12],
      [0.2, 1.08],
    ],
    24,
    LIGHT
  );
  // Leaves under the bowl and lips where it spills.
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4) + EIGHTH;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    fine.add(
      new THREE.SphereGeometry(0.075, 6, 5)
        .scale(0.9, 0.45, 2)
        .rotateX(0.32)
        .rotateY(a)
        .translate(x + sx * 0.4, F + 1.04, z + sz * 0.4),
      PALE
    );
    fine.add(
      new THREE.BoxGeometry(0.13, 0.05, 0.12)
        .rotateY(a)
        .translate(x + sx * (BOWL.radius + 0.01), F + 1.165, z + sz * (BOWL.radius + 0.01)),
      MID
    );
  }
  put(
    [
      [0.16, 1.08],
      [0.12, 1.2],
      [0.1, 1.3],
      [0.15, 1.36],
      [0.2, 1.39],
      [0.2, 1.43],
      [0, 1.43],
    ],
    16,
    LIGHT
  );
  swan(b, x, F + 1.42, z);
}

/** Gilding with no light of its own: pale where it faces the sky, deep where it turns under. */
function gilt(b: GardenPlot, g: THREE.BufferGeometry, colour: string) {
  b.add(g, colour);
  const [n, c] = [g.getAttribute('normal'), g.getAttribute('color')];
  for (let i = 0; i < c.count; i++) {
    const up = n.getY(i);
    const by = up > 0 ? 0.74 + 0.62 * up * up : 0.74 + 0.3 * up;
    c.setXYZ(i, c.getX(i) * by, c.getY(i) * by, c.getZ(i) * (by + 0.32 * Math.max(0, up) ** 3));
  }
}

/** The swan of the castle's songs: gilt, its wings half up, looking to the gate. */
function swan(b: GardenPlot, x: number, y: number, z: number) {
  const gild = '#d9a83c',
    deep = '#b9862c',
    pale = '#e8c05a';
  const grow = 1.55;
  // It stands a hand off its pedestal, on its own two feet.
  const legs = 0.05;
  // Built facing +x, then turned to the gate, a little aside so that its neck is seen.
  const turn = -Math.PI / 2 + 0.55;
  const add = (g: THREE.BufferGeometry, c = gild, up = legs) =>
    gilt(
      b,
      g
        .scale(grow, grow, grow)
        .rotateY(turn)
        .translate(x, y + up * grow, z),
      c
    );
  // Breast deep and forward, back sloping to a lifted tail.
  const body = new THREE.SphereGeometry(1, 14, 9);
  const at = body.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
    const back = Math.max(0, -px);
    at.setXYZ(
      i,
      px * (px > 0 ? 0.21 : 0.33),
      0.17 + py * 0.145 * (1 - 0.55 * back) + 0.1 * back ** 2,
      pz * 0.15 * (1 - 0.6 * back ** 1.5)
    );
  }
  body.computeVertexNormals();
  add(body);
  const neck = new THREE.CatmullRomCurve3(
    [
      [0.13, 0.19],
      [0.235, 0.27],
      [0.265, 0.38],
      [0.2, 0.49],
      [0.155, 0.59],
      [0.195, 0.685],
      [0.28, 0.69],
    ].map(([px, py]) => new THREE.Vector3(px, py, 0))
  );
  const tube = new THREE.TubeGeometry(neck, 14, 0.034, 7, false);
  const p = tube.getAttribute('position');
  for (let i = 0; i <= 14; i++) {
    const c = neck.getPointAt(i / 14);
    // Thick where it leaves the breast, slim under the head.
    const k = 0.85 + 1.35 * Math.max(0, 1 - i / 8) ** 1.6;
    for (let j = 0; j <= 7; j++) {
      const n = i * 8 + j;
      p.setXYZ(
        n,
        c.x + (p.getX(n) - c.x) * k,
        c.y + (p.getY(n) - c.y) * k,
        c.z + (p.getZ(n) - c.z) * k
      );
    }
  }
  tube.computeVertexNormals();
  add(tube);
  add(
    new THREE.SphereGeometry(0.044, 9, 6)
      .scale(1.35, 0.95, 0.85)
      .rotateZ(-0.25)
      .translate(0.29, 0.685, 0)
  );
  add(
    new THREE.ConeGeometry(0.022, 0.1, 6).rotateZ(-Math.PI / 2 - 0.35).translate(0.375, 0.655, 0),
    deep
  );
  // A feather: a long thin almond from its root, its flat side turned to `face`.
  const basis = new THREE.Matrix4();
  const across = new THREE.Vector3();
  const feather = (
    root: THREE.Vector3,
    along: THREE.Vector3,
    face: THREE.Vector3,
    long: number,
    wide: number,
    colour: string
  ) => {
    along.normalize();
    across.crossVectors(face, along).normalize();
    face.crossVectors(along, across);
    add(
      new THREE.SphereGeometry(1, 6, 5)
        .rotateZ(Math.PI / 2)
        .scale(long / 2, 0.011, wide / 2)
        .applyMatrix4(basis.makeBasis(along, face, across))
        .translate(...root.addScaledVector(along, long / 2).toArray()),
      colour
    );
  };
  const V = (vx: number, vy: number, vz: number) => new THREE.Vector3(vx, vy, vz);
  // The tail: seven of them out of the end of the back.
  for (let i = -3; i <= 3; i++)
    feather(
      V(-0.16, 0.225 - 0.008 * Math.abs(i), i * 0.014),
      V(-1, 0.42 - 0.03 * Math.abs(i), i * 0.16),
      V(0.4, 1, i * 0.1),
      0.27 - 0.018 * Math.abs(i),
      0.085,
      i % 2 ? deep : gild
    );
  for (const side of [-1, 1]) {
    // A foot flat on the stone, three toes with the web between them, and its leg.
    add(
      new THREE.CylinderGeometry(0.016, 0.02, 0.13, 6).translate(0.02, 0.055, side * 0.07),
      deep,
      0
    );
    const web = new THREE.Shape();
    web.moveTo(-0.045, 0);
    for (const [wx, wy] of [
      [0.03, 0.055],
      [0.045, 0.028],
      [0.075, 0],
      [0.045, -0.028],
      [0.03, -0.055],
    ])
      web.lineTo(wx, wy);
    web.closePath();
    add(
      new THREE.ExtrudeGeometry(web, { depth: 0.016, bevelEnabled: false })
        .rotateX(-Math.PI / 2)
        .rotateY(-side * 0.25)
        .translate(0.03, 0, side * 0.075),
      deep,
      0
    );
    // The wing's arm, from the shoulder up and back; its feathers hang from it in three rows, the
    // long ones under, each row lying on the roots of the one before.
    const arm = new THREE.CatmullRomCurve3([
      V(0.13, 0.2, side * 0.12),
      V(0.16, 0.34, side * 0.2),
      V(0.1, 0.49, side * 0.29),
      V(-0.03, 0.59, side * 0.34),
      V(-0.14, 0.62, side * 0.35),
    ]);
    add(new THREE.TubeGeometry(arm, 8, 0.024, 6, false), pale);
    for (const [row, [count, long, wide, colour]] of (
      [
        [9, 0.36, 0.1, deep],
        [8, 0.22, 0.09, gild],
        [7, 0.12, 0.075, pale],
      ] as const
    ).entries())
      for (let i = 0; i < count; i++) {
        const t = (i + 0.3) / count;
        const root = arm.getPointAt(Math.min(1, t));
        // Outside of the wing, which looks aside, down at the shoulder and up at the tip.
        const face = V(0.05, -0.25 + 0.75 * t, side);
        root.addScaledVector(face, 0.006 + row * 0.013);
        // Level at the back, swept up toward the tip.
        const along = V(-1, -0.12 + 0.95 * t * t, side * (0.1 + 0.22 * t));
        feather(
          root,
          along,
          face,
          long * (0.72 + 0.5 * Math.sin(Math.PI * (0.2 + 0.62 * t))),
          wide,
          colour
        );
      }
  }
}

function trees(b: GardenPlot, fine: GardenPlot) {
  for (const { x, z, cone } of COURT_TREES) {
    const w = TREE_TUB,
      high = 0.5;
    // White boards in a frame, a gilt ball on each corner post.
    b.box([w - 0.08, high - 0.1, w - 0.08], [x, F + 0.08 + (high - 0.1) / 2, z], '#dfe4e4');
    for (const y of [0.11, high - 0.04])
      b.box([w - 0.03, 0.07, w - 0.03], [x, F + y, z], '#eef0ee');
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const at = [x + (sx * (w - 0.07)) / 2, z + (sz * (w - 0.07)) / 2] as const;
        b.box([0.07, high + 0.05, 0.07], [at[0], F + (high + 0.05) / 2, at[1]], '#eef0ee');
        fine.add(
          new THREE.SphereGeometry(0.042, 8, 6).translate(at[0], F + high + 0.085, at[1]),
          GOLD
        );
      }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      for (const t of [-0.12, 0.12])
        fine.box(
          [dx ? 0.012 : 0.018, high - 0.2, dz ? 0.012 : 0.018],
          [
            x + dx * (w / 2 - 0.038) + (dz ? t : 0),
            F + high / 2 + 0.03,
            z + dz * (w / 2 - 0.038) + (dx ? t : 0),
          ],
          '#b9c1c2'
        );
    b.box([w - 0.1, 0.03, w - 0.1], [x, F + high - 0.03, z], '#4a3829');
    const chance = Math.abs(Math.sin(x * 12.9 + z * 78.2));
    const green = ['#5f8c4c', '#6a9553', '#578449'][Math.floor(chance * 3)];
    if (cone) clippedCone(b, x, F + high, z, 1.62 + 0.1 * chance, green);
    else clippedBall(b, x, F + high, z, 1.02 + 0.08 * chance, green);
  }
}

/** Dark twigs within, small leaves close over them: round, but not a ball of plastic. */
function clippedCone(b: GardenPlot, x: number, y: number, z: number, high: number, green: string) {
  const wide = 0.36;
  // The clipped face itself; the sprigs only roughen it.
  const profile: P2[] = [
    [0.05, 0.03],
    [wide - 0.04, 0.07],
    [wide, 0.16],
    [wide * 0.55, high * 0.52],
    [0.05, high - 0.06],
    [0, high],
  ];
  b.add(turned(profile, 14).translate(x, y, z), '#40663a');
  // Sprigs laid by the golden angle, as close at the top as at the foot: no rows and no seams.
  const n = 132;
  for (let i = 0; i < n; i++) {
    const t = 1 - Math.sqrt(1 - (i + 0.5) / n);
    const radius = 0.035 + (wide - 0.05) * (1 - t);
    const half = 0.084 - 0.026 * t;
    const a = i * 2.39996 + x;
    b.leaves(
      [x + Math.cos(a) * radius, y + 0.12 + t * (high - 0.2), z + Math.sin(a) * radius],
      [half, half * 1.12, half],
      green,
      SPECIES.box
    );
  }
  b.leaves([x, y + high - 0.02, z], [0.05, 0.09, 0.05], green, SPECIES.box);
}
function clippedBall(b: GardenPlot, x: number, y: number, z: number, stem: number, green: string) {
  const r = 0.36;
  b.add(new THREE.CylinderGeometry(0.028, 0.038, stem, 7).translate(x, y + stem / 2, z), '#6a5238');
  b.add(new THREE.SphereGeometry(r - 0.03, 14, 10).translate(x, y + stem, z), '#40663a');
  const n = 58;
  for (let i = 0; i < n; i++) {
    const h = 1 - (2 * (i + 0.5)) / n;
    const w = Math.sqrt(1 - h * h);
    const a = i * 2.39996;
    b.leaves(
      [
        x + Math.cos(a) * w * (r - 0.045),
        y + stem + h * (r - 0.045),
        z + Math.sin(a) * w * (r - 0.045),
      ],
      [0.095, 0.095, 0.095],
      green,
      SPECIES.box
    );
  }
  // Pansies at its foot.
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + z;
    const [px, pz] = [x + Math.cos(a) * 0.17, z + Math.sin(a) * 0.17];
    b.leaves([px, y + 0.03, pz], [0.075, 0.06, 0.075], '#4d7a49', SPECIES.geranium);
    b.bloom([px, y + 0.095, pz], 0.04, i % 2 ? '#5a56a8' : '#efe9d8', [0, 1, 0.3], SPECIES.daisy);
  }
}

/** Yew clipped to a round head, in a stone kerb: the green the gilt swan is seen against. */
function hedge(b: GardenPlot) {
  const { x, z, half, deep } = HEDGE;
  const [spring, foot] = [1.55, 0.2];
  b.box([half * 2, 0.12, deep * 2], [x, F + 0.06, z], MID);
  b.box([half * 2 - 0.1, 0.1, deep * 2 - 0.08], [x, F + 0.17, z], LIGHT);
  const wide = half - 0.12;
  const thick = deep - 0.09;
  const outline = shape([[-wide, foot], [wide, foot], ...arc(wide, 0, Math.PI, 12, spring)]);
  b.add(slab(outline, thick * 2).translate(x, F, z - thick), '#40663a');
  const step = 0.185;
  for (let row = 0; row * step < spring + wide - foot; row++) {
    const y = foot + 0.05 + row * step;
    const reach = y < spring ? wide : Math.sqrt(Math.max(0, wide ** 2 - (y - spring) ** 2));
    const n = Math.max(1, Math.round((reach * 2) / step));
    for (let i = 0; i <= n; i++) {
      const dx = -reach + (i * reach * 2) / n + (row % 2 && i < n ? step / 2 : 0);
      for (const side of [-1, 1])
        b.leaves(
          [x + dx, F + y, z + side * thick],
          [0.12, 0.12, 0.08],
          (row * 5 + i * 3) % 4 ? '#5a8548' : '#66914f',
          SPECIES.box
        );
    }
  }
  // Round the edge too, up one side, over the head and down the other.
  const side = spring - foot;
  const round = Math.PI * wide;
  const n = Math.round((side * 2 + round) / 0.14);
  for (let i = 0; i <= n; i++) {
    const along = (i / n) * (side * 2 + round);
    const over = Math.min(Math.PI, Math.max(0, (along - side) / wide));
    const y =
      along < side ? foot + along : along > side + round ? foot + 2 * side + round - along : spring;
    b.leaves(
      [x + Math.cos(over) * wide, F + y + Math.sin(over) * wide, z + (i % 2 ? 0.05 : -0.05)],
      [0.1, 0.11, 0.11],
      i % 3 ? '#5a8548' : '#66914f',
      SPECIES.box
    );
  }
}

/** The raised gate, cut to the arch it hangs in: every bar ends on a rail, inside the stone. */
export function addPortcullis(b: GardenPlot) {
  const at = { x: 7.2, y: 6, r: 1.8, z: 15.4 };
  const low = 6.98;
  const roofAt = (dx: number) => at.y + Math.sqrt(Math.max(0, at.r ** 2 - dx ** 2));
  const reach = (y: number) => Math.sqrt(Math.max(0, at.r ** 2 - (y - at.y) ** 2));
  // Rails run from stone to stone.
  for (const y of [low + 0.1, low + 0.4, low + 0.7]) {
    const half = reach(y) + 0.02;
    b.box([half * 2, 0.07, 0.045], [at.x, y, at.z], IRON);
  }
  const pitch = 0.29;
  for (let i = -5; i <= 5; i++) {
    const dx = i * pitch;
    const top = roofAt(dx) + 0.02;
    if (top < low + 0.12) continue;
    b.box([0.065, top - low, 0.065], [at.x + dx, (top + low) / 2, at.z], IRON);
    // Forged points, square like the bars.
    b.add(
      new THREE.ConeGeometry(0.05, 0.2, 4)
        .rotateY(Math.PI / 4)
        .rotateX(Math.PI)
        .translate(at.x + dx, low - 0.1, at.z),
      '#39434a'
    );
    for (const y of [low + 0.1, low + 0.4, low + 0.7])
      if (y < top - 0.05)
        b.add(
          new THREE.SphereGeometry(0.034, 5, 3).translate(at.x + dx, y, at.z + 0.036),
          '#4a555c'
        );
  }
  // The groove it runs in.
  for (const s of [-1, 1]) b.box([0.05, 2.7, 0.14], [at.x + s * 1.835, F + 1.35, at.z], DARK);
}

/** Merlons round the walk of the square tower, which had a flat rim. */
function battlements(b: GardenPlot) {
  const c = { x: 12.65, z: -10.6, half: 2.75, y: 25.05 };
  const thick = 0.24;
  const n = 5;
  const wide = 0.62;
  const step = (c.half * 2 - wide) / (n - 1);
  for (let side = 0; side < 4; side++) {
    const turn = (side * Math.PI) / 2;
    for (let i = 0; i < n - 1; i++) {
      const along = -c.half + wide / 2 + i * step;
      const put = (w: number, h: number, d: number, y: number, colour: string) =>
        b.add(
          new THREE.BoxGeometry(w, h, d)
            .translate(along, c.y + y, c.half - thick / 2)
            .rotateY(turn)
            .translate(c.x, 0, c.z),
          colour
        );
      put(wide, 0.62, thick, 0.31, '#e9ecea');
      put(wide + 0.07, 0.07, thick + 0.08, 0.655, LIGHT);
      put(wide - 0.1, 0.07, thick - 0.06, 0.72, MID);
      if (i > 0) put(0.07, 0.3, thick + 0.012, 0.33, '#5d666c');
    }
  }
}

/** `fine` holds what is too small to see from the valley: it is drawn near by only. */
export function addCourtyard(b: GardenPlot, fine: GardenPlot) {
  arcade(b, fine);
  fountain(b, fine);
  trees(b, fine);
  hedge(b);
  battlements(b);
}
