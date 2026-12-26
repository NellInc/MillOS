import * as THREE from 'three';
import { RailwayGeometry } from '../railwayGeometry';
import { COACH } from './coachLayout';
import { onSide, paintedWords } from './paintedLetters';

/**
 * A coach's outside (D15): a shell with real openings, its running gear, and the
 * panes that fill the openings. 14.5 m over buffers, as before.
 */
const C = {
  black: '#1c1e1f',
  steel: '#3a3d3f',
  maroon: '#78242b',
  maroonDark: '#4a1317',
  teak: '#6e3f22',
  gold: '#d8ab3f',
  cream: '#eadfc6',
  roof: '#74777a',
  brass: '#c9a14a',
  bellows: '#2c2f31',
} as const;

/** Shape axes for a sheet that faces sideways: u is backwards, v is up, thickness goes to +x. */
const sideways = (x: number) =>
  new THREE.Matrix4()
    .makeTranslation(x, 0, 0)
    .multiply(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(1, 0, 0)
      )
    );

/** A rectangle with rounded corners. Written either way round, as a hole needs. */
function rounded<T extends THREE.Path>(
  into: T,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number
): T {
  into.moveTo(x0 + r, y0);
  into.lineTo(x1 - r, y0);
  into.quadraticCurveTo(x1, y0, x1, y0 + r);
  into.lineTo(x1, y1 - r);
  into.quadraticCurveTo(x1, y1, x1 - r, y1);
  into.lineTo(x0 + r, y1);
  into.quadraticCurveTo(x0, y1, x0, y1 - r);
  into.lineTo(x0, y0 + r);
  into.quadraticCurveTo(x0, y0, x0 + r, y0);
  return into;
}

interface Opening {
  z: number;
  half: number;
  sill: number;
  head: number;
}
/** Every opening down one side; the other side has the same. */
export const COACH_OPENINGS: readonly Opening[] = [
  ...COACH.bays.map((z) => ({
    z,
    half: COACH.window.half,
    sill: COACH.window.sill,
    head: COACH.window.head,
  })),
  ...[-1, 1].map((e) => ({
    z: e * COACH.door.z,
    half: COACH.door.light,
    sill: COACH.door.sill,
    head: COACH.door.head,
  })),
];

const sheet = (shape: THREE.Shape, depth: number) =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 4 });

/** The gold line of a panel, with round corners, 5 mm proud of `x`. */
function lining(b: RailwayGeometry, x: number, y0: number, y1: number, z0: number, z1: number) {
  const frame = rounded(new THREE.Shape(), z0, y0, z1, y1, 0.07);
  frame.holes.push(
    rounded(new THREE.Path(), z0 + 0.016, y0 + 0.016, z1 - 0.016, y1 - 0.016, 0.056)
  );
  const side = Math.sign(x);
  b.add(
    new THREE.ShapeGeometry(frame, 2)
      .rotateY((side * Math.PI) / 2)
      .translate(x + side * 0.005, 0, 0),
    C.gold
  );
}

export function buildPanelledCoach(): {
  body: THREE.BufferGeometry;
  /** Mouldings, lining and brass: finer than a pixel from across the valley. */
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
} {
  const body = new RailwayGeometry();
  const fine = new RailwayGeometry();
  const glass = new RailwayGeometry();
  const { end, side: X, wall, floor, waist, cornice, door, gangway, window: w } = COACH;

  // Frames, bogies, and the gear hung between them.
  body.span([-1.2, 0.82, -end], [1.2, 1.1, end], C.black);
  body.span([-wall, 1.1, -end + 0.07], [wall, floor - 0.02, end - 0.07], C.black);
  for (const pivot of [-4.9, 4.9])
    for (const side of [-1, 1]) {
      body.span(
        [side * 0.94 - 0.06, 0.32, pivot - 1.7],
        [side * 0.94 + 0.06, 0.72, pivot + 1.7],
        C.black
      );
      for (const z of [-1.15, 1.15])
        fine.span(
          [side * 1.0, 0.34, pivot + z - 0.13],
          [side * 1.09, 0.6, pivot + z + 0.13],
          C.steel
        );
      fine.span([side * 1.0, 0.5, pivot - 0.42], [side * 1.07, 0.66, pivot + 0.42], C.steel);
    }
  for (const side of [-1, 1]) {
    body.span([side * 0.72, 0.42, -1.5], [side * 1.16, 0.819, 0.1], C.black);
    body.cylinder(0.17, 0.17, 1.3, [side * 0.9, 0.62, 1.4], C.black, 10, 'z');
  }

  for (const sign of [-1, 1] as const) {
    const at = (a: number, c: number): [number, number] => [
      Math.min(sign * a, sign * c),
      Math.max(sign * a, sign * c),
    ];
    const [b0, b1] = at(end - 0.1, end + 0.02);
    body.span([-1.25, 0.95, b0], [1.25, 1.3, b1], C.black);
    for (const x of [-0.85, 0.85]) {
      body.cylinder(0.09, 0.09, 0.3, [x, 1.1, sign * (end + 0.15)], C.black, 10, 'z');
      body.cylinder(0.2, 0.2, 0.05, [x, 1.1, sign * (end + 0.3)], C.steel, 14, 'z');
    }
    // The end wall round the way through, and the bellows on it.
    const wallShape = new THREE.Shape([
      new THREE.Vector2(-wall, 1.1),
      new THREE.Vector2(wall, 1.1),
      new THREE.Vector2(wall, cornice),
      new THREE.Vector2(-wall, cornice),
    ]);
    wallShape.holes.push(
      new THREE.Path([
        new THREE.Vector2(-gangway, 1.31),
        new THREE.Vector2(gangway, 1.31),
        new THREE.Vector2(gangway, 3.12),
        new THREE.Vector2(-gangway, 3.12),
      ])
    );
    body.add(sheet(wallShape, 0.06).translate(0, 0, sign > 0 ? end - 0.06 : -end), C.maroon);
    const [z0, z1] = at(end, end + 0.37);
    for (const x of [-1, 1])
      body.span([x * (gangway + 0.002), 1.1, z0], [x * 0.5, 3.25, z1], C.bellows);
    body.span([-gangway, 3.12, z0], [gangway, 3.249, z1], C.bellows);
    body.span([-gangway, 1.101, z0], [gangway, 1.3, z1], C.bellows);
    for (const x of [-0.5, 0.5])
      for (let k = 1; k <= 4; k++) {
        const z = sign * (end + k * 0.08);
        fine.span([x - 0.012, 1.11, z - 0.012], [x + 0.012, 3.24, z + 0.012], C.steel);
      }
    // The end door, with a light in it.
    const [d0, d1] = at(end + 0.35, end + 0.385);
    body.span([-gangway, 1.3, d0], [gangway, 2.45, d1], C.maroonDark);
    body.span([-gangway, 3.02, d0], [gangway, 3.12, d1], C.maroonDark);
    for (const x of [-1, 1]) body.span([x * 0.25, 2.45, d0], [x * gangway, 3.02, d1], C.maroonDark);
    glass.add(
      new THREE.PlaneGeometry(0.52, 0.6)
        .rotateY(sign > 0 ? 0 : Math.PI)
        .translate(0, 2.735, sign * (end + 0.367)),
      '#ffffff',
      false
    );
  }

  for (const side of [-1, 1]) {
    const face = side * X;
    const out = (a: number) => face + side * a;
    // Maroon panels below the waist, one to a bay, with a gold line in each.
    body.span([side * wall, 1.1, -end + 0.001], [out(0.02), waist, end - 0.001], C.maroon);
    for (const [z0, z1] of [
      [-5.59, -3.91],
      [-3.69, -2.01],
      [-1.79, 1.79],
      [2.01, 3.69],
      [3.91, 5.59],
    ])
      lining(fine, out(0.02), 1.42, waist - 0.09, z0, z1);
    body.span(
      [side * (wall + 0.02), waist - 0.01, -end - 0.004],
      [out(0.03), waist + 0.03, end + 0.004],
      C.gold
    );
    fine.add(onSide(paintedWords('RIVERSIDE', 0.17, 60), out(0.026), 1.68), C.gold);
    // The cream side, cut for the windows and the lights of the doors.
    const upper = new THREE.Shape([
      new THREE.Vector2(-end, waist + 0.02),
      new THREE.Vector2(end, waist + 0.02),
      new THREE.Vector2(end, cornice),
      new THREE.Vector2(-end, cornice),
    ]);
    for (const o of COACH_OPENINGS)
      upper.holes.push(rounded(new THREE.Path(), o.z - o.half, o.sill, o.z + o.half, o.head, 0.07));
    body.add(sheet(upper, X - wall).applyMatrix4(sideways(side > 0 ? wall : -X)), C.cream);
    for (const o of COACH_OPENINGS) {
      // A teak frame round each opening, standing proud; glass in the depth of the wall.
      const frame = rounded(
        new THREE.Shape(),
        o.z - o.half - 0.05,
        o.sill - 0.05,
        o.z + o.half + 0.05,
        o.head + 0.05,
        0.1
      );
      frame.holes.push(rounded(new THREE.Path(), o.z - o.half, o.sill, o.z + o.half, o.head, 0.07));
      fine.add(sheet(frame, 0.024).applyMatrix4(sideways(side > 0 ? X : -X - 0.024)), C.teak);
      glass.add(
        new THREE.PlaneGeometry(2 * o.half + 0.05, o.head - o.sill + 0.05)
          .rotateY((side * Math.PI) / 2)
          .translate(side * (wall + 0.028), (o.sill + o.head) / 2, o.z),
        '#ffffff',
        false
      );
    }
    // The ventilators over the big panes slide behind this rail.
    for (const z of COACH.bays)
      fine.span(
        [side * (wall + 0.012), w.bar - 0.018, z - w.half - 0.01],
        [side * (wall + 0.048), w.bar + 0.018, z + w.half + 0.01],
        C.teak
      );
    // Doors: their edges, hinges, handle and grab rails.
    for (const e of [-1, 1]) {
      for (const z of [door.z - door.half, door.z + door.half]) {
        fine.span(
          [out(0.016), 1.13, e * z - 0.011],
          [out(0.026), waist - 0.012, e * z + 0.011],
          C.maroonDark
        );
        fine.span(
          [out(-0.004), waist + 0.032, e * z - 0.011],
          [out(0.006), cornice, e * z + 0.011],
          C.teak
        );
      }
      const hinge = e * (door.z - door.half);
      for (const y of [1.3, 1.85, 2.72])
        fine.span([out(0), y - 0.05, hinge - 0.02], [out(0.04), y + 0.05, hinge + 0.02], C.brass);
      const handle = e * (door.z + door.half - 0.09);
      fine.span([out(0.02), 1.86, handle - 0.09], [out(0.055), 1.89, handle + 0.03], C.brass);
      const rail = e * (door.z + door.half + 0.07);
      fine.cylinder(0.016, 0.016, 1.15, [out(0.055), 2.1, rail], C.brass, 6);
      for (const y of [1.56, 2.64])
        fine.span([out(0), y, rail - 0.013], [out(0.055), y + 0.026, rail + 0.013], C.brass);
    }
    // Footboards on iron brackets, and the cornice with its gutter.
    body.span([side * 1.24, 0.98, -end + 0.2], [side * 1.41, 1.02, end - 0.2], C.black);
    body.span(
      [side * (wall + 0.02), cornice - 0.02, -end - 0.01],
      [out(0.035), cornice + 0.08, end + 0.01],
      C.maroon
    );
  }
  for (const sign of [-1, 1])
    body.span(
      [-(wall + 0.02), cornice, sign * (end - 0.062)],
      [wall + 0.02, cornice + 0.079, sign * (end + 0.01)],
      C.maroon
    );
  // Elliptical roof, 0.41 m of rise over the cornice, with torpedo vents.
  body.add(
    new THREE.CylinderGeometry(1.38, 1.38, end * 2 + 0.04, 24, 1, false, Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2)
      .scale(1, 0.3, 1)
      .translate(0, 3.4, 0),
    C.roof
  );
  for (const z of COACH.bays) body.cylinder(0.07, 0.09, 0.16, [0, 3.86, z], C.black, 8);
  return {
    body: body.finish('railway-coach-body'),
    trim: fine.finish('railway-coach-trim'),
    glass: glass.finish('railway-coach-glass'),
  };
}
