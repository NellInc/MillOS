/**
 * INSIDE THE PONDSIDE CAFE (art entry C10): the little room behind the kiosk's
 * hatch, with its shelves, its coffee machine and its lamp on. The kiosk's own
 * frame: hatch +z, ground y 0.
 *
 * A room with one lamp and no way in for the sun but a hatch under an awning, so
 * its light is drawn into its colours once, as the taco truck's kitchen has it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type V3 = [number, number, number];

/** Where the person serving stands, facing the hatch, and the bench before them. */
export const KIOSK_ROOM = {
  serve: [0.1, 0.12, 1.08] as V3,
  benchTop: 1.1,
  floor: 0.72,
  ceiling: 2.42,
  back: -0.92,
  halfWidth: 1.24,
  /** Half the back wall: the kiosk is eight-sided within too. */
  halfBack: 0.84,
  /** The wall the hatch is in, inside. */
  front: 1.9,
} as const;
const R = KIOSK_ROOM;
/** Floor and ceiling stop short of the hatch's wall, which leans in and out of true. */
const FLOOR_FRONT = 1.66;

const LAMPS: readonly { at: V3; power: number }[] = [
  { at: [0.42, 2.12, 0.72], power: 0.95 },
  { at: [-0.55, 2.3, -0.3], power: 0.8 },
];
const WARM: V3 = [1, 0.84, 0.62];

function lit(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const c = geometry.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    let light = 0.22;
    for (const { at, power } of LAMPS) {
      const [x, y, z] = [at[0] - p.getX(i), at[1] - p.getY(i), at[2] - p.getZ(i)];
      const d2 = x * x + y * y + z * z;
      const facing = (x * n.getX(i) + y * n.getY(i) + z * n.getZ(i)) / Math.sqrt(d2 + 1e-6);
      light += (power * Math.max(0, facing * 0.85 + 0.15)) / (0.3 + d2);
    }
    const soft = light / (0.72 + 0.42 * light);
    c.setXYZ(i, c.getX(i) * soft * WARM[0], c.getY(i) * soft * WARM[1], c.getZ(i) * soft * WARM[2]);
  }
  return geometry;
}

function wall(
  b: PlotGeometry,
  from: [number, number],
  to: [number, number],
  y0: number,
  y1: number
) {
  // Boards, upright, their joints dark; seen from the left of from -> to.
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const boards = Math.max(2, Math.round(long / 0.16));
  const yaw = Math.atan2(to[1] - from[1], from[0] - to[0]);
  for (let i = 0; i < boards; i++) {
    const u = (i + 0.5) / boards;
    const rail = 1.62;
    for (const [low, high, colour] of [
      [y0, rail, i % 2 ? '#5f8f8a' : '#588782'],
      [rail, y1, i % 2 ? '#efe3c8' : '#e8dabb'],
    ] as const) {
      const g = new THREE.PlaneGeometry(long / boards - 0.008, high - low, 1, 3)
        .rotateY(yaw)
        .translate(
          from[0] + (to[0] - from[0]) * u,
          (low + high) / 2,
          from[1] + (to[1] - from[1]) * u
        );
      b.add(g, colour);
    }
  }
  const mid: V3 = [(from[0] + to[0]) / 2, 1.62, (from[1] + to[1]) / 2];
  b.box([long, 0.035, 0.03], mid, '#c9a068', yaw);
}

const cylinder = (
  b: PlotGeometry,
  at: V3,
  [top, bottom, high]: V3,
  colour: string,
  sides = 12,
  open = false
) =>
  b.add(
    new THREE.CylinderGeometry(top, bottom, high, sides, 1, open).translate(at[0], at[1], at[2]),
    colour
  );

/** A cup on its saucer, or a stack of `n` cups. */
function cups(b: PlotGeometry, [x, y, z]: V3, n: number, colour: string) {
  for (let i = 0; i < n; i++)
    cylinder(b, [x, y + 0.03 + i * 0.034, z], [0.04, 0.028, 0.06], colour, 10);
}

export function kioskRoom(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const { halfWidth: w, halfBack: h, back, ceiling, floor } = R;
  // The room's walls, from its left front round to its right.
  const corners: [number, number][] = [
    [w - 0.1, 1.5],
    [w, 0.4],
    [w, -0.4],
    [h, back],
    [-h, back],
    [-w, -0.4],
    [-w, 0.4],
    [-w + 0.1, 1.5],
  ];
  corners.slice(1).forEach((to, i) => wall(b, corners[i], to, floor, ceiling));
  // Floor and ceiling keep inside the kiosk's own eight walls, in pieces small
  // enough for the lamps' light to fall off across them.
  const flat = (y: number, up: boolean, colour: string) => {
    const steps = 6;
    const deep = (FLOOR_FRONT - back) / steps;
    for (let k = 0; k < steps; k++) {
      const z = back + (k + 0.5) * deep;
      // The room narrows both ways: a row is as wide as its narrower edge.
      const out = Math.abs(z) + deep / 2;
      const half = z < -0.4 ? w - (out - 0.4) * 0.77 : z < 0.4 ? w : w - (out - 0.4) * 0.62;
      const wide = (2 * half) / steps;
      for (let i = 0; i < steps; i++)
        b.add(
          new THREE.PlaneGeometry(wide, deep)
            .rotateX(up ? -Math.PI / 2 : Math.PI / 2)
            .translate((i + 0.5 - steps / 2) * wide, y, z),
          colour
        );
    }
  };
  flat(floor + 0.012, true, '#7b5c3e');
  flat(ceiling, false, '#f1e8d2');

  // Along the back: a bench, and two shelves over it.
  const bz = back + 0.24;
  b.box([2 * h + 0.18, 0.05, 0.46], [0, R.benchTop - 0.025, bz], '#b98a55');
  b.box(
    [2 * h + 0.18, R.benchTop - floor - 0.05, 0.4],
    [0, (R.benchTop + floor) / 2, bz - 0.02],
    '#3f6d68'
  );
  for (const y of [1.6, 1.93]) {
    b.box([2 * h - 0.02, 0.03, 0.24], [0, y, back + 0.13], '#b98a55');
    for (const x of [-0.75, 0, 0.75])
      b.box([0.025, 0.11, 0.18], [x, y - 0.07, back + 0.11], '#3d3f3c');
  }
  // On the lower: cups in rows, on the upper: tins, jars and a row of plates on edge.
  for (let i = 0; i < 7; i++) {
    const x = -0.84 + i * 0.13;
    cups(
      b,
      [x, 1.615, back + 0.1],
      3 - (i % 3 === 1 ? 1 : 0),
      ['#f2ead8', '#c8573f', '#5b8f93'][i % 3]
    );
  }
  for (let i = 0; i < 6; i++) {
    const x = 0.14 + i * 0.135;
    cylinder(
      b,
      [x, 1.7, back + 0.12],
      [0.058, 0.058, 0.17],
      ['#d8b06a', '#8c4a31', '#c9c3ad'][i % 3]
    );
    cylinder(b, [x, 1.795, back + 0.12], [0.061, 0.061, 0.022], '#b7893f');
  }
  for (let i = 0; i < 7; i++) {
    const x = -0.82 + i * 0.155;
    const tall = i % 3 === 2 ? 0.15 : 0.2;
    b.rolled(
      [0.12, tall, 0.12],
      [x, 1.945 + tall / 2, back + 0.13],
      ['#b5423a', '#e1b04c', '#3f7a6d', '#e9dfc6'][i % 4],
      0.014
    );
    b.box([0.085, 0.07, 0.002], [x, 1.945 + tall / 2, back + 0.192], '#f4ecd6');
  }
  for (let i = 0; i < 9; i++)
    b.add(
      new THREE.CylinderGeometry(0.1, 0.1, 0.012, 16)
        .rotateX(Math.PI / 2 - 0.12)
        .rotateY(Math.PI / 2)
        .translate(0.38 + i * 0.045, 2.05, back + 0.13),
      i % 4 === 3 ? '#6f9ea6' : '#f3ecdb'
    );
  // The coffee machine: a boiler in red enamel and brass, with two groups and a rail of cups.
  const mx = 0.56;
  const top = R.benchTop;
  b.rolled([0.62, 0.05, 0.36], [mx, top + 0.045, bz + 0.03], '#5d6263', 0.012);
  b.rolled([0.6, 0.22, 0.26], [mx, top + 0.3, bz - 0.02], '#b83a30', 0.05);
  b.rolled([0.64, 0.03, 0.3], [mx, top + 0.42, bz - 0.02], '#d9b063', 0.01);
  for (const e of [-0.29, 0.29])
    b.box([0.03, 0.2, 0.24], [mx + e, top + 0.15, bz - 0.02], '#d9dcd6');
  for (const e of [-0.14, 0.14]) {
    cylinder(b, [mx + e, top + 0.215, bz + 0.13], [0.034, 0.04, 0.07], '#dfe2dd');
    b.beam([mx + e, top + 0.19, bz + 0.15], [mx + e, top + 0.17, bz + 0.3], 0.022, '#2f2521');
    cups(b, [mx + e, top + 0.07, bz + 0.13], 1, '#f4ecdb');
  }
  for (let i = 0; i < 5; i++) cups(b, [mx - 0.24 + i * 0.12, top + 0.435, bz - 0.02], 1, '#f4ecdb');
  // A glass dome of cakes, a kettle, and a crock of spoons.
  cylinder(b, [-0.03, top + 0.05, bz + 0.03], [0.17, 0.05, 0.02], '#f1e9d8', 20);
  cylinder(b, [-0.03, top + 0.02, bz + 0.03], [0.03, 0.07, 0.04], '#f1e9d8');
  cylinder(b, [-0.03, top + 0.105, bz + 0.03], [0.13, 0.13, 0.09], '#7a4527', 18);
  cylinder(b, [-0.03, top + 0.156, bz + 0.03], [0.132, 0.132, 0.014], '#f0dcc4', 18);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    b.round(
      [-0.03 + 0.095 * Math.cos(a), top + 0.175, bz + 0.03 + 0.095 * Math.sin(a)],
      [0.016, 0.016, 0.016],
      '#b3262d'
    );
  }
  b.add(
    new THREE.SphereGeometry(1, 14, 10)
      .scale(0.12, 0.105, 0.12)
      .translate(-0.72, top + 0.11, bz + 0.02),
    '#d5d8d3'
  );
  b.beam([-0.8, top + 0.13, bz + 0.05], [-0.92, top + 0.21, bz + 0.1], 0.03, '#d5d8d3');
  cylinder(b, [-0.36, top + 0.07, bz + 0.05], [0.055, 0.048, 0.14], '#5b8f93');
  for (let i = 0; i < 4; i++)
    b.beam(
      [-0.36, top + 0.1, bz + 0.05],
      [-0.39 + i * 0.022, top + 0.25, bz + 0.03 + (i % 2) * 0.03],
      0.01,
      '#c89a5e'
    );

  // Behind the hatch: the bench the server works at, and what waits on it.
  const front = 1.6;
  b.box([1.72, 0.045, 0.44], [0, R.benchTop - 0.022, front], '#c69a63');
  b.box([1.0, 0.04, 0.16], [0, R.benchTop - 0.022, front + 0.29], '#c69a63');
  b.box([1.72, 0.42, 0.03], [0, R.benchTop - 0.25, front - 0.2], '#3f6d68');
  // A tray of buns on the left as you come up, a till at the right, a milk jug.
  b.rolled([0.4, 0.02, 0.28], [-0.48, R.benchTop + 0.01, front + 0.02], '#cfd3cc', 0.008);
  for (let i = 0; i < 6; i++) {
    const at: V3 = [
      -0.6 + (i % 3) * 0.12,
      R.benchTop + 0.05,
      front - 0.05 + Math.floor(i / 3) * 0.13,
    ];
    const bun = (up: number, wide: number, high: number, colour: string) =>
      b.add(
        new THREE.SphereGeometry(1, 14, 9)
          .scale(wide, high, wide * 0.94)
          .translate(at[0], at[1] + up, at[2]),
        colour
      );
    bun(0, 0.056, 0.04, '#c07f38');
    bun(0.016, 0.044, 0.028, '#dca256');
  }
  b.rolled([0.2, 0.13, 0.2], [0.62, R.benchTop + 0.065, front], '#51604f', 0.018);
  b.box([0.15, 0.09, 0.012], [0.62, R.benchTop + 0.18, front - 0.03], '#d9c997');
  cylinder(b, [0.4, R.benchTop + 0.055, front + 0.08], [0.035, 0.045, 0.11], '#eee7d6');

  const room = lit(b.finish({ keepIndices: true }));
  // The two lamps themselves, brighter than anything they fall on.
  const lamps = new PlotGeometry();
  for (const { at } of LAMPS) {
    lamps.round([at[0], at[1] - 0.06, at[2]], [0.05, 0.05, 0.05], '#fff0c4');
    cylinder(lamps, [at[0], at[1] + 0.02, at[2]], [0.035, 0.13, 0.1], '#35605c', 16, true);
    cylinder(
      lamps,
      [at[0], (at[1] + 0.07 + ceiling) / 2, at[2]],
      [0.006, 0.006, ceiling - at[1] - 0.07],
      '#2b2a27',
      5
    );
  }
  return joined(room, lamps.finish({ keepIndices: true }));
}

function joined(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const out = mergeGeometries([a, b]);
  a.dispose();
  b.dispose();
  out.name = 'kiosk-room';
  out.computeBoundingSphere();
  return out;
}
