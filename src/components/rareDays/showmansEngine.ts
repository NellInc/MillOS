/**
 * THE VISITING ENGINE (art E18): a showman's road engine, which has drawn the fair here
 * and now stands to drive its dynamo. It is an old one, so everything on it is polished.
 * Built looking along +z, its flywheel on its left (+x), wheels on the ground at y 0.
 */
import * as THREE from 'three';
import { FAIR_ENGINE } from '../../constants/rareDayGround';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ball, rod, turned, type P3 } from './craft';
import { BRASS, twist } from './fairShapes';

const PAINT = '#6e1723';
const LINE = '#e0b545';
const BLACK = '#25262a';
const WHEEL = '#a8291f';
const COPPER = '#d98a57';
const RUBBER = '#2c2a29';

/** The flywheel's hub, and the pulley of the dynamo that its belt goes to. */
const HUB: P3 = [0.62, 1.93, -0.2];
const FLY = 0.64;
const PULLEY: P3 = [0.62, 1.52, 2.12];
const [ROOF, FRONT, REAR, HALF] = [2.9, 2.5, -2.15, 0.92];
/** The chimney's mouth and the footplate, in the village's frame. */
const placed = ([x, y, z]: P3): P3 => [FAIR_ENGINE.x - z, y, FAIR_ENGINE.z + x];
export const CHIMNEY = placed([0, 3.42, 1.62]);
export const FOOTPLATE = placed([0, 0.66, -1.2]);
export const FLYWHEEL = placed(HUB);

/** Something round across the engine, from `x` outward. */
const across = (r: number, wide: number, sides: number, end = r) =>
  new THREE.CylinderGeometry(end, r, wide, sides).rotateZ(-Math.PI / 2);
const along = (r: number, long: number, sides: number, end = r) =>
  new THREE.CylinderGeometry(end, r, long, sides).rotateX(Math.PI / 2);

function wheel(
  b: PlotGeometry,
  brass: PlotGeometry,
  at: P3,
  radius: number,
  wide: number,
  spokes: number,
  side: number
) {
  const [x, y, z] = at;
  const rim = (r: number, tall: number, w: number, dye: string) => {
    const g = new THREE.LatheGeometry(
      [
        new THREE.Vector2(r - tall, -w / 2),
        new THREE.Vector2(r, -w / 2),
        new THREE.Vector2(r, w / 2),
        new THREE.Vector2(r - tall, w / 2),
        new THREE.Vector2(r - tall, -w / 2),
      ],
      34
    );
    // Flat faces: a rim is not a tyre.
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    b.add(flat.rotateZ(-Math.PI / 2).translate(x, y, z), dye);
  };
  rim(radius, 0.055, wide, RUBBER);
  rim(radius - 0.055, 0.05, wide * 0.8, WHEEL);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    // They go by turns to one flange of the hub and to the other.
    const lean = i % 2 ? 0.3 : -0.3;
    const g = new THREE.BoxGeometry(0.018, radius - 0.16, 0.07);
    g.translate(0, (radius - 0.16) / 2 + 0.07, 0)
      .rotateZ(lean * 0.35)
      .translate(lean * wide * 0.3, 0, 0);
    b.add(g.rotateX(a).translate(x, y, z), WHEEL);
    if (i % 2) continue;
    const line = new THREE.BoxGeometry(0.02, radius * 0.5, 0.012);
    line
      .translate(0, radius * 0.5, 0)
      .rotateZ(lean * 0.35)
      .translate(lean * wide * 0.3 + side * 0.004, 0, 0);
    b.add(line.rotateX(a).translate(x, y, z), LINE);
  }
  b.add(across(0.12, wide * 0.95, 14).translate(x, y, z), WHEEL);
  brass.add(
    across(0.085, 0.07, 14, 0.06)
      .scale(side, 1, 1)
      .translate(x + side * (wide / 2 + 0.03), y, z),
    BRASS
  );
}

function boiler(b: PlotGeometry, brass: PlotGeometry) {
  b.add(along(0.41, 1.75, 26).translate(0, 1.32, 0.52), PAINT);
  for (const z of [-0.2, 0.3, 0.85, 1.3])
    brass.add(along(0.418, 0.045, 26).translate(0, 1.32, z), BRASS);
  b.add(along(0.435, 0.5, 26).translate(0, 1.32, 1.62), BLACK);
  // The smokebox door, its ring, dogs and a star.
  b.add(along(0.35, 0.05, 24, 0.33).translate(0, 1.32, 1.89), BLACK);
  hoopFacing(brass, [0, 1.32, 1.9], 0.355, 0.018, BRASS);
  brass.add(along(0.06, 0.06, 12, 0.03).translate(0, 1.32, 1.94), BRASS);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box([0.05, 0.05, 0.03], [Math.cos(a) * 0.355, 1.32 + Math.sin(a) * 0.355, 1.915], BLACK);
  }
  // Chimney: a black barrel, a brass band, a flared copper cap.
  turned(
    b,
    [
      [0.2, 0],
      [0.15, 0.06],
      [0.125, 0.16],
      [0.118, 1.42],
    ],
    [0, 1.72, 1.62],
    BLACK,
    18
  );
  turned(
    brass,
    [
      [0.13, 0],
      [0.14, 0.03],
      [0.13, 0.06],
    ],
    [0, 2.3, 1.62],
    BRASS,
    18
  );
  turned(
    brass,
    [
      [0.12, 0],
      [0.135, 0.05],
      [0.15, 0.15],
      [0.21, 0.29],
      [0.215, 0.31],
      [0.17, 0.31],
      [0.12, 0.2],
    ],
    [0, 3.1, 1.62],
    COPPER,
    20
  );
  // Firebox, with its lagging bands, and the horn plates that carry the crank.
  b.rolled([0.84, 1.12, 0.72], [0, 1.16, -0.68], PAINT, 0.09);
  lined(b, 0.424, [1.16, -0.68], [0.92, 0.54]);
  for (const s of [-1, 1]) {
    b.box([0.035, 0.62, 0.8], [s * 0.42, 1.9, -0.42], PAINT);
    lined(b, 0.44, [1.95, -0.42], [0.46, 0.64], s);
  }
  // Cylinder block with its lagging, safety valves and a whistle.
  b.rolled([0.42, 0.36, 0.66], [0, 1.87, 1.0], PAINT, 0.05);
  for (const z of [0.72, 1.28]) brass.box([0.432, 0.372, 0.04], [0, 1.87, z], BRASS);
  turned(
    brass,
    [
      [0.07, 0],
      [0.075, 0.05],
      [0.05, 0.09],
      [0.06, 0.2],
      [0.03, 0.26],
      [0.001, 0.28],
    ],
    [-0.07, 2.05, 0.95],
    BRASS,
    12
  );
  turned(
    brass,
    [
      [0.03, 0],
      [0.018, 0.1],
      [0.032, 0.12],
      [0.032, 0.2],
      [0.001, 0.22],
    ],
    [0.1, 2.05, 1.05],
    BRASS,
    10
  );
  brass.add(along(0.022, 0.8, 8).translate(0, 1.9, 0.32), '#d5d8da');
  brass.add(across(0.045, 1.3, 12).translate(0.02, HUB[1], HUB[2]), '#c4c8ca');
  brass.add(across(0.13, 0.1, 14).translate(0, HUB[1], HUB[2] + 0.05), '#c4c8ca');
  b.box([0.05, 0.05, 0.75], [0.2, 1.78, 0.2], BLACK);
  // The governor, spinning balls and all.
  rod(brass, [0.2, 2.03, 0.78], [0.2, 2.26, 0.78], 0.012, BRASS, 6);
  for (const s of [-1, 1]) {
    rod(brass, [0.2, 2.26, 0.78], [0.2 + s * 0.08, 2.18, 0.78], 0.007, BRASS, 4);
    ball(brass, [0.2 + s * 0.09, 2.165, 0.78], [0.032, 0.032, 0.032], BRASS, 9);
  }
}
/** A brass ring standing upright, seen from the front. */
function hoopFacing(b: PlotGeometry, at: P3, radius: number, tube: number, dye: string) {
  b.add(new THREE.TorusGeometry(radius, tube, 6, 28).translate(...at), dye);
}
/** A yellow line round a panel on the side, and its corners. */
function lined(
  b: PlotGeometry,
  x: number,
  [y, z]: readonly [number, number],
  [tall, long]: readonly [number, number],
  only = 0
) {
  for (const s of only ? [only] : [-1, 1]) {
    for (const e of [-1, 1]) {
      b.box([0.006, 0.02, long], [s * x, y + (e * tall) / 2, z], LINE);
      b.box([0.006, tall, 0.02], [s * x, y, z + (e * long) / 2], LINE);
    }
  }
}

function tender(b: PlotGeometry, brass: PlotGeometry) {
  b.rolled([1.18, 0.9, 0.78], [0, 1.02, -1.78], PAINT, 0.06);
  lined(b, 0.592, [1.02, -1.78], [0.62, 0.5]);
  b.box([1.24, 0.06, 1.35], [0, 0.63, -1.5], BLACK);
  for (const s of [-1, 1]) {
    b.box([0.035, 0.62, 0.42], [s * 0.57, 1.1, -1.24], PAINT);
    lined(b, 0.589, [1.14, -1.24], [0.4, 0.24], s);
    brass.box([0.012, 0.05, 1.05], [s * 0.6, 1.49, -1.6], BRASS);
  }
  // Coal, in lumps.
  for (let i = 0; i < 26; i++) {
    const [u, v] = [((i * 7) % 9) / 8 - 0.5, ((i * 5) % 7) / 6 - 0.5];
    const g = new THREE.IcosahedronGeometry(0.075 + 0.02 * Math.sin(i * 3.3), 0);
    b.add(
      g
        .rotateY(i)
        .rotateX(i * 2)
        .translate(u * 0.92, 1.47 + 0.05 * Math.cos(u * 3 + v * 2), -1.8 + v * 0.55),
      i % 3 ? '#1c1c1f' : '#2c2c31'
    );
  }
  // Steering wheel, regulator, and the glass of the gauge.
  const steer = new THREE.TorusGeometry(0.17, 0.014, 6, 20)
    .rotateX(1.25)
    .translate(-0.28, 1.72, -1.04);
  brass.add(steer, BRASS);
  rod(b, [-0.28, 1.05, -1.16], [-0.28, 1.72, -1.04], 0.016, BLACK, 6);
  rod(brass, [0.02, 1.78, -1.06], [0.24, 1.72, -1.08], 0.012, BRASS, 6);
  brass.add(along(0.06, 0.03, 14).translate(0.02, 1.62, -1.06), BRASS);
  b.add(along(0.05, 0.034, 14).translate(0.02, 1.62, -1.062), '#f3efe2');
}

function frontEnd(b: PlotGeometry, brass: PlotGeometry) {
  b.box([0.34, 0.5, 0.42], [0, 0.82, 1.6], BLACK);
  b.add(across(0.045, 1.24, 10).translate(0, 0.55, 1.6), BLACK);
  b.box([0.1, 0.1, 0.9], [0, 0.72, 1.35], PAINT);
  for (const s of [-1, 1]) rod(b, [s * 0.5, 0.6, 1.55], [s * 0.3, 0.72, -0.55], 0.014, BLACK, 5);
  // The dynamo on its bracket before the smokebox, with its pulley.
  b.box([0.72, 0.05, 0.5], [0, 1.24, 2.14], BLACK);
  for (const s of [-1, 1]) b.beam([s * 0.3, 1.22, 2.35], [s * 0.24, 0.78, 1.82], 0.05, BLACK);
  b.add(across(0.235, 0.52, 20).translate(-0.02, 1.52, 2.14), '#2f5a46');
  for (const x of [-0.27, 0.23])
    brass.add(across(0.245, 0.035, 20).translate(x, 1.52, 2.14), BRASS);
  brass.add(across(0.08, 0.16, 12).translate(-0.34, 1.52, 2.14), COPPER);
  b.add(across(0.12, 0.13, 16).translate(...PULLEY), BLACK);
  b.add(across(0.03, 0.34, 8).translate(0.42, 1.52, 2.12), '#8d9294');
  // The belt, in two straight runs that touch both wheels.
  for (const s of [-1, 1]) {
    const a: P3 = [HUB[0], HUB[1] + s * (FLY + 0.004), HUB[2] + 0.1 * s];
    const c: P3 = [PULLEY[0], PULLEY[1] + s * 0.126, PULLEY[2] + 0.02 * s];
    const g = new THREE.BoxGeometry(0.09, 0.008, Math.hypot(c[1] - a[1], c[2] - a[2]));
    g.rotateX(-Math.atan2(c[1] - a[1], c[2] - a[2]));
    b.add(g.translate(a[0], (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), '#4a3626');
  }
}

/** The full-length roof on its barley-sugar columns, with a painted fringe. */
function roof(b: PlotGeometry, brass: PlotGeometry) {
  const long = FRONT - REAR;
  const middle = (FRONT + REAR) / 2;
  const ribs = 10;
  const bend = (u: number) => 0.13 * (1 - u * u);
  for (const [under, dye] of [
    [0, '#efe6d0'],
    [0.035, '#c8b48c'],
  ] as const) {
    const g = new THREE.PlaneGeometry(2 * HALF, long, ribs, 1).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, ROOF + bend(p.getX(i) / HALF) - under);
    if (under && g.index)
      for (let i = 0; i < g.index.count; i += 3) {
        const keep = g.index.getX(i);
        g.index.setX(i, g.index.getX(i + 2));
        g.index.setX(i + 2, keep);
      }
    g.computeVertexNormals();
    b.add(g.translate(0, 0, middle), dye);
  }
  const board = (at: P3, wide: number, yaw: number) => {
    b.box([wide, 0.2, 0.03], at, PAINT, yaw);
    b.box([wide, 0.022, 0.042], [at[0], at[1] + 0.1, at[2]], LINE, yaw);
    b.box([wide, 0.018, 0.042], [at[0], at[1] - 0.085, at[2]], LINE, yaw);
    const [c, s] = [Math.cos(yaw), -Math.sin(yaw)];
    const many = Math.round(wide / 0.2);
    for (let i = 0; i < many; i++) {
      const u = ((i + 0.5) / many - 0.5) * wide;
      const g = new THREE.CylinderGeometry(
        wide / many / 2 - 0.004,
        wide / many / 2 - 0.004,
        0.03,
        12,
        1,
        false,
        0,
        Math.PI
      );
      g.rotateZ(-Math.PI / 2)
        .rotateY(Math.PI / 2)
        .scale(1, 0.95, 1);
      b.add(
        g.rotateY(yaw).translate(at[0] + c * u, at[1] - 0.1, at[2] + s * u),
        i % 2 ? PAINT : '#efe6d0'
      );
      const boss = new THREE.SphereGeometry(0.026, 7, 5).scale(1, 1, 0.5).translate(0, 0, 0.018);
      b.add(boss.rotateY(yaw).translate(at[0] + c * u, at[1] + 0.01, at[2] + s * u), LINE);
    }
  };
  for (const s of [-1, 1]) board([s * HALF, ROOF - 0.05, middle], long, s * (Math.PI / 2));
  board([0, ROOF - 0.02, FRONT], 2 * HALF, 0);
  board([0, ROOF - 0.02, REAR], 2 * HALF, Math.PI);
  for (const [z, foot] of [
    [2.3, 1.26],
    [1.3, 1.6],
    [-0.95, 1.5],
    [-2.05, 1.46],
  ])
    for (const s of [-1, 1]) {
      const x = s * (z > 2 ? 0.34 : 0.56);
      brass.add(twist(0.024, ROOF - foot - 0.02, 15).translate(x, foot, z), BRASS);
      for (const y of [foot, ROOF - 0.16])
        turned(
          brass,
          [
            [0.045, 0],
            [0.05, 0.03],
            [0.028, 0.07],
          ],
          [x, y, z],
          BRASS,
          9
        );
      if (z > 1 && z < 2) b.beam([x, foot + 0.02, z], [s * 0.36, 1.5, z], 0.035, BLACK);
    }
  // A lamp on either side of the smokebox.
  for (const s of [-1, 1]) {
    b.rolled([0.15, 0.2, 0.15], [s * 0.55, 1.62, 1.86], BLACK, 0.02);
    rod(b, [s * 0.42, 1.5, 1.8], [s * 0.55, 1.53, 1.84], 0.018, BLACK, 5);
    brass.add(along(0.062, 0.03, 14).translate(s * 0.55, 1.62, 1.945), BRASS);
  }
}
/** Bulbs under the roof's edge, in the village's frame, and the two lamps in front. */
export const ENGINE_BULBS: readonly P3[] = [
  ...[-1, 1].flatMap((s) =>
    Array.from(
      { length: 8 },
      (_, i): P3 =>
        placed([s * (HALF + 0.045), ROOF + 0.09, REAR + 0.15 + (i * (FRONT - REAR - 0.3)) / 7])
    )
  ),
  ...[-0.5, 0, 0.5].map((x): P3 => placed([x, ROOF + 0.12, FRONT + 0.045])),
  ...[-1, 1].map((s): P3 => placed([s * 0.55, 1.62, 1.965])),
];

/** Everything of it that keeps still, already in its place in the square. */
export function engineThatStands(things: PlotGeometry, metal: PlotGeometry) {
  const b = new PlotGeometry();
  const brass = new PlotGeometry();
  for (const s of [-1, 1]) {
    wheel(b, brass, [s * 0.88, 0.92, -1.05], 0.92, 0.36, 18, s);
    wheel(b, brass, [s * 0.6, 0.55, 1.6], 0.55, 0.2, 12, s);
    // Chocks: it is not going anywhere today.
    b.box([0.3, 0.14, 0.16], [s * 0.88, 0.07, -0.36], '#7b5836');
  }
  b.add(across(0.06, 1.7, 10).translate(0, 0.92, -1.05), BLACK);
  boiler(b, brass);
  tender(b, brass);
  frontEnd(b, brass);
  roof(b, brass);
  for (const [from, into] of [
    [b, things],
    [brass, metal],
  ] as const)
    for (const part of from.parts) {
      part.rotateY(-Math.PI / 2).translate(FAIR_ENGINE.x, 0, FAIR_ENGINE.z);
      into.parts.push(part);
    }
}
/** The flywheel about its own hub; it turns about the axis that points at the square, +z. */
export function flywheel(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const disc = (r: number, inner: number, wide: number, dye: string) => {
    const g = new THREE.LatheGeometry(
      [
        [inner, -wide / 2],
        [r, -wide / 2],
        [r, wide / 2],
        [inner, wide / 2],
        [inner, -wide / 2],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      40
    ).toNonIndexed();
    g.computeVertexNormals();
    b.add(g.rotateX(Math.PI / 2), dye);
  };
  disc(FLY, FLY - 0.1, 0.13, PAINT);
  disc(FLY - 0.03, FLY - 0.05, 0.136, LINE);
  for (let i = 0; i < 6; i++) {
    const g = new THREE.BoxGeometry(0.07, FLY - 0.12, 0.05).translate(0, FLY / 2, 0);
    b.add(g.rotateZ((i / 6) * Math.PI * 2 + 0.2), WHEEL);
  }
  b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 16).rotateX(Math.PI / 2), WHEEL);
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 12).rotateX(Math.PI / 2), LINE);
  return b.finish({ keepIndices: true });
}
