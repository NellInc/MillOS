/**
 * The bin the mill's bran and shorts leave from (art entry D19): a small steel
 * bin on four legs over a lane in the front yard, blown full through one pipe
 * from the hall, with a sleeve that comes down on the tanker's lid.
 *
 * Metres from the middle of the bin on the ground, +z to the gate. Geometry
 * only: build once, keep.
 */
import * as THREE from 'three';
import {
  FEED_BAY,
  FEED_BAY_RECT,
  FEED_BIN,
  FEED_POST,
  FEED_TANKER,
} from '../../constants/feedTankerLayout';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { painted } from './feedLetters';
import { FILL_LID } from './feedTankerShape';
import { Paint } from './yardPaint';

const { green, greenDeep, cream, gold } = MILL_LIVERY;
const ZINC = '#a3adab';
const ZINC_DARK = '#7f8a89';
const DARK = '#22282a';
const YELLOW = '#d8a62c';
export const BRAN = '#b98d58';

const { postX: PX, postZ: PZ, radius: R } = FEED_BIN;
/** Heights: the ring beam, the bin's straight part and its lid, the gate, the sleeve's collar. */
const Y = { beam: 5.72, low: 6.0, high: 8.45, roof: 8.95, gate: 5.08, collar: 4.66 } as const;
/** Where the sleeve's foot hangs when it is drawn up; down, it sits on the tanker's lid. */
export const SLEEVE = { top: Y.collar, up: 4.42, down: FILL_LID.y + 0.02 } as const;
/** A length of glass pipe between the gate and the sleeve, where the bran is seen to fall. */
export const SIGHT_GLASS = { top: 5.02, bottom: 4.7, radius: 0.15 } as const;
/** The gauge in the bin's side: a slot with a glass in it, facing the gate. */
export const BIN_GAUGE = { x: 0, z: R + 0.05, low: 6.06, high: 8.3, wide: 0.2 } as const;
/** The dial of what is on board, on the post by the driver's stand. */
export const LOAD_DIAL = {
  x: PX,
  y: 3.55,
  z: PZ + 0.21,
  radius: 0.36,
  /** Radians either side of straight up. */
  sweep: 2.2,
} as const;
/** The two lamps that tell the driver to come on or to stay. */
export const BAY_LAMPS = { x: -PX, y: 3.75, z: PZ + 0.21, apart: 0.3, radius: 0.105 } as const;
/** Two strip lamps between the frame's cross beams, for the lids after dark. */
export const NIGHT_LAMPS = { x: 1.6, y: 5.46, length: 2.66 } as const;
/** The pipe leaves the hall through a brick pier, 0.9 m east of the bin's middle. */
const PIER = { x: -16.58 - FEED_BIN.x, y: 7.0, z: 50.72 - FEED_BIN.z } as const;

const upright = (profile: readonly (readonly [number, number])[], segments: number) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
const pipe = (
  points: readonly (readonly [number, number, number])[],
  r: number,
  n: number,
  steps: number
) => {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const at = points.map((p) => new THREE.Vector3(...p));
  let from = at[0];
  for (let i = 1; i < at.length; i += 1) {
    if (i === at.length - 1) {
      path.add(new THREE.LineCurve3(from, at[i]));
      break;
    }
    // A long-radius bend: grain and bran wear a tight one through.
    const back = at[i - 1].clone().sub(at[i]).setLength(0.75).add(at[i]);
    const on = at[i + 1].clone().sub(at[i]).setLength(0.75).add(at[i]);
    path.add(new THREE.LineCurve3(from, back));
    path.add(new THREE.QuadraticBezierCurve3(back, at[i], on));
    from = on;
  }
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, steps, r, n);
};
const rod = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  n = 6
) => {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  return new THREE.CylinderGeometry(r, r, way.length(), n, 1, true)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
    )
    .translate(...from.addScaledVector(way, 0.5).toArray());
};
/** Years of rain down the bare sheet: runs from under the roof, darker at the foot and round the seams. */
function weathered(whole: THREE.BufferGeometry) {
  const { position: p, color: c } = whole.attributes;
  for (let i = 0; i < p.count; i += 1) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = Math.hypot(x, z);
    if (y < Y.gate || y > Y.high - 0.2 || out > R + 0.045 || (y > Y.low && out < R - 0.03))
      continue;
    const a = Math.atan2(x, z);
    const down = (Y.high - y) / (Y.high - Y.low);
    const run = 0.5 + 0.3 * Math.sin(a * 11 + 1.3) + 0.2 * Math.sin(a * 23 + y * 0.6);
    const wear = 1 - 0.24 * run * (0.45 + 0.55 * down) - 0.12 * Math.max(0, down - 0.72) - 0.06;
    c.setXYZ(i, c.getX(i) * wear, c.getY(i) * wear * 0.995, c.getZ(i) * wear * 0.97);
  }
  return whole;
}

/** An I-section post or beam along y, `h` long from `y`. */
function girder(g: PlotGeometry, x: number, z: number, y: number, h: number, tone: string) {
  g.box([0.26, h, 0.035], [x, y + h / 2, z - 0.11], tone);
  g.box([0.26, h, 0.035], [x, y + h / 2, z + 0.11], tone);
  g.box([0.03, h, 0.19], [x, y + h / 2, z], tone);
}

const BLOW_LINE: readonly (readonly [number, number, number])[] = [
  [PIER.x, PIER.y, PIER.z],
  [PIER.x, PIER.y, PIER.z + 1.5],
  [PIER.x * 0.62, 9.62, PIER.z + 3.7],
  [0.18, 9.62, -0.2],
];

export function feedBin(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sides = [-1, 1] as const;
  // ---- Frame ----
  for (const sx of sides)
    for (const sz of sides) {
      const [x, z] = [sx * PX, sz * PZ];
      g.box([0.48, 0.03, 0.48], [x, 0.015, z], DARK);
      girder(g, x, z, 0.03, Y.beam - 0.16, green);
      for (const bx of [-0.17, 0.17])
        for (const bz of [-0.17, 0.17]) g.box([0.045, 0.035, 0.045], [x + bx, 0.045, z + bz], ZINC);
      // A striped shoe where a wheel or a bumper would touch.
      for (let i = 0; i < 6; i += 1)
        g.box([0.3, 0.18, 0.3], [x, 0.12 + i * 0.18, z], i % 2 ? DARK : YELLOW);
      // Knees, both ways.
      g.beam([x, Y.beam - 1.0, z], [x - sx * 0.95, Y.beam - 0.12, z], 0.09, green);
      g.beam([x, Y.beam - 0.85, z], [x, Y.beam - 0.12, z - sz * 0.72], 0.08, green);
    }
  const across = (z: number) => {
    g.box([2 * PX + 0.28, 0.03, 0.24], [0, Y.beam + 0.14, z], green);
    g.box([2 * PX + 0.28, 0.03, 0.24], [0, Y.beam - 0.14, z], green);
    g.box([2 * PX + 0.26, 0.25, 0.035], [0, Y.beam, z], greenDeep);
  };
  across(PZ);
  across(-PZ);
  for (const x of [-PX, -R * 0.86, R * 0.86, PX])
    g.box([0.16, 0.26, 2 * PZ], [x, Y.beam, 0], green);
  // The sides between the posts are braced above a driver's head.
  for (const x of [-PX, PX]) {
    g.add(rod([x, 2.55, -PZ], [x, Y.beam - 0.2, PZ], 0.026), ZINC_DARK);
    g.add(rod([x, 2.55, PZ], [x, Y.beam - 0.2, -PZ], 0.026), ZINC_DARK);
    g.box([0.09, 0.09, 2 * PZ], [x, 2.5, 0], green);
  }

  // ---- Bin: rolled sheet in rings, a cone below, a low roof ----
  const wall: [number, number][] = [];
  const waves = 26;
  for (let i = 0; i <= waves * 2; i += 1)
    wall.push([R + (i % 2 ? 0.016 : 0), Y.low + ((Y.high - Y.low) * i) / (waves * 2)]);
  g.add(upright(wall, 36), ZINC);
  g.add(
    upright(
      [
        [0.19, Y.gate + 0.06],
        [0.2, Y.gate + 0.12],
        [R - 0.02, Y.low - 0.04],
        [R + 0.02, Y.low],
      ],
      36
    ),
    ZINC_DARK
  );
  g.add(
    upright(
      [
        [R + 0.07, Y.high - 0.05],
        [R + 0.09, Y.high],
        [R + 0.06, Y.high + 0.05],
        [0.34, Y.roof],
        [0.001, Y.roof + 0.01],
      ],
      36
    ),
    greenDeep
  );
  for (const [y, tone] of [
    [Y.low + 0.05, greenDeep],
    [Y.high - 0.13, green],
  ] as const)
    g.add(
      upright(
        [
          [R + 0.015, y - 0.09],
          [R + 0.05, y - 0.07],
          [R + 0.05, y + 0.07],
          [R + 0.015, y + 0.09],
        ],
        36
      ),
      tone
    );
  // Stiffeners down the sheet, and the seams of the cone.
  for (let i = 0; i < 12; i += 1) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    g.box(
      [0.07, Y.high - Y.low - 0.1, 0.045],
      [s * (R + 0.03), (Y.high + Y.low) / 2, c * (R + 0.03)],
      ZINC_DARK,
      a
    );
    if (i % 2)
      g.beam(
        [s * 0.23, Y.gate + 0.15, c * 0.23],
        [s * (R + 0.005), Y.low - 0.03, c * (R + 0.005)],
        0.03,
        ZINC
      );
  }
  // Four feet from the bin's band down on to the beams.
  for (const sx of sides)
    for (const sz of sides) {
      g.box([0.16, 0.42, 0.16], [sx * R * 0.86, Y.beam + 0.32, sz * 0.86], greenDeep);
    }

  // The gauge's slot: its frame and the marks beside it.
  const { x, z, low, high, wide } = BIN_GAUGE;
  g.box([wide + 0.1, high - low + 0.1, 0.05], [x, (low + high) / 2, z - 0.02], DARK);
  for (const s of sides)
    g.box(
      [0.045, high - low + 0.12, 0.08],
      [x + s * (wide / 2 + 0.03), (low + high) / 2, z + 0.02],
      cream
    );
  for (const end of [low - 0.04, high + 0.04])
    g.box([wide + 0.1, 0.045, 0.08], [x, end, z + 0.02], cream);
  for (let i = 0; i <= 8; i += 1)
    g.box(
      [i % 4 ? 0.09 : 0.18, 0.024, 0.02],
      [x + wide / 2 + (i % 4 ? 0.1 : 0.145), low + ((high - low) * i) / 8, z + 0.03],
      cream
    );

  // ---- What stands on the roof: the cyclone the pipe blows into, its filter, a rail ----
  g.add(
    upright(
      [
        [0.13, Y.roof - 0.06],
        [0.14, Y.roof + 0.08],
        [0.4, Y.roof + 0.52],
        [0.42, Y.roof + 0.56],
        [0.42, Y.roof + 1.0],
        [0.36, Y.roof + 1.06],
        [0.16, Y.roof + 1.08],
        [0.16, Y.roof + 1.24],
        [0.3, Y.roof + 1.25],
        [0.31, Y.roof + 1.3],
        [0.001, Y.roof + 1.44],
      ],
      22
    ),
    '#b4bdbb'
  );
  g.add(pipe(BLOW_LINE, 0.1, 10, 46), '#b0b9b8');
  const line = BLOW_LINE.map((p) => new THREE.Vector3(...p));
  for (const [i, t] of [
    [0, 0.12],
    [0, 0.42],
    [1, 0.5],
    [2, 0.24],
    [2, 0.6],
  ] as const) {
    const way = line[i + 1].clone().sub(line[i]);
    const at = line[i].clone().addScaledVector(way, t);
    g.add(
      new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
        )
        .translate(at.x, at.y, at.z),
      ZINC_DARK
    );
  }
  // Through the pier: a plate, and a stay up to the pipe where it turns.
  g.box([0.46, 0.46, 0.05], [PIER.x, PIER.y, PIER.z + 0.02], greenDeep);
  g.add(
    rod([PIER.x, PIER.y - 1.0, PIER.z + 0.03], [PIER.x, PIER.y - 0.1, PIER.z + 1.1], 0.024),
    greenDeep
  );
  g.box([0.2, 0.2, 0.05], [PIER.x, PIER.y - 1.0, PIER.z + 0.02], greenDeep);
  const rail = (y: number, r: number) =>
    g.add(
      new THREE.TorusGeometry(R - 0.02, r, 5, 36).rotateX(Math.PI / 2).translate(0, y, 0),
      YELLOW
    );
  rail(Y.high + 1.0, 0.022);
  rail(Y.high + 0.55, 0.016);
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const [px, pz] = [Math.sin(a) * (R - 0.02), Math.cos(a) * (R - 0.02)];
    g.add(rod([px, Y.high + 0.04, pz], [px, Y.high + 1.0, pz], 0.02), YELLOW);
  }
  // A caged ladder up the post at the back, by the hall, and over to the roof.
  const lx = -PX;
  const lz = -PZ - 0.38;
  for (const s of sides)
    g.add(rod([lx + s * 0.2, 0.3, lz], [lx + s * 0.2, Y.high + 0.9, lz], 0.022), ZINC);
  for (let i = 0; i < 29; i += 1)
    g.add(rod([lx - 0.2, 0.55 + i * 0.29, lz], [lx + 0.2, 0.55 + i * 0.29, lz], 0.014, 5), ZINC);
  for (const y of [1.4, 3.2, 5.0])
    for (const s of sides)
      g.add(rod([lx + s * 0.2, y, lz], [lx + s * 0.1, y, -PZ - 0.1], 0.016, 5), ZINC);
  for (let i = 0; i < 7; i += 1)
    g.add(
      new THREE.TorusGeometry(0.36, 0.014, 4, 14, Math.PI)
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI)
        .translate(lx, 2.7 + i * 0.95, lz),
      YELLOW
    );
  for (const a of [-0.9, 0, 0.9])
    g.add(
      rod(
        [lx + Math.sin(a) * 0.36, 2.7, lz - Math.cos(a) * 0.36],
        [lx + Math.sin(a) * 0.36, Y.high + 0.75, lz - Math.cos(a) * 0.36],
        0.012,
        5
      ),
      YELLOW
    );
  g.box([1.5, 0.04, 0.5], [lx + 0.86, Y.high + 0.06, lz + 0.42], '#7b8583', -0.5);
  g.beam([lx, Y.beam, -PZ], [lx + 0.6, Y.high, -PZ + 0.3], 0.07, green);

  // ---- The gate under the cone, and the sleeve's hood ----
  g.box([0.62, 0.12, 0.5], [0.06, Y.gate, 0], greenDeep);
  g.rolled([0.34, 0.22, 0.26], [0.52, Y.gate + 0.02, 0], '#3a5a72', 0.04);
  for (const s of sides)
    g.add(rod([s * 0.34, Y.collar - 0.18, 0.2], [s * 0.34, Y.beam - 0.1, 0.2], 0.012, 5), ZINC);
  g.box([0.9, 0.05, 0.1], [0, Y.collar + 0.02, 0.24], ZINC_DARK);
  // Rings above and below the glass, and four bars round it.
  for (const y of [SIGHT_GLASS.top, SIGHT_GLASS.bottom])
    g.add(
      upright(
        [
          [SIGHT_GLASS.radius, y - 0.03],
          [SIGHT_GLASS.radius + 0.07, y - 0.03],
          [SIGHT_GLASS.radius + 0.07, y + 0.03],
          [SIGHT_GLASS.radius, y + 0.03],
        ],
        18
      ),
      gold
    );
  for (let i = 0; i < 4; i += 1) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    const [x, z] = [Math.sin(a) * 0.19, Math.cos(a) * 0.19];
    g.add(rod([x, SIGHT_GLASS.bottom, z], [x, SIGHT_GLASS.top, z], 0.012, 5), ZINC);
  }

  // ---- The board: what comes out here, in the mill's own letters ----
  const board = PZ + 0.19;
  g.box([3.7, 0.62, 0.05], [0, Y.beam + 0.02, board], greenDeep);
  for (const s of sides) {
    g.box([3.62, 0.022, 0.012], [0, Y.beam + 0.02 + s * 0.265, board + 0.03], gold);
    g.box([0.022, 0.53, 0.012], [s * 1.8, Y.beam + 0.02, board + 0.03], gold);
  }
  for (const letter of painted('BRAN & SHORTS', 0.275, 30))
    g.add(letter.translate(0, Y.beam + 0.02, board + 0.032), cream);

  // ---- The dial on the dock side's post, the lamps on the other ----
  const d = LOAD_DIAL;
  const face = (r: number, depth: number, tone: string, n = 32) =>
    g.add(
      new THREE.CylinderGeometry(r, r, 0.05, n)
        .rotateX(Math.PI / 2)
        .translate(d.x, d.y, d.z + depth),
      tone
    );
  g.box([0.16, 0.5, 0.2], [d.x, d.y, d.z - 0.08], greenDeep);
  face(d.radius, 0, greenDeep);
  face(d.radius - 0.035, 0.012, '#f1ecd9');
  for (let i = 0; i <= 8; i += 1) {
    const a = -d.sweep + (2 * d.sweep * i) / 8;
    const long = i % 2 ? 0.045 : 0.085;
    const at = d.radius - 0.06 - long / 2;
    g.add(
      new THREE.BoxGeometry(i % 2 ? 0.014 : 0.024, long, 0.006)
        .rotateZ(-a)
        .translate(d.x + Math.sin(a) * at, d.y + Math.cos(a) * at, d.z + 0.04),
      '#1d2526'
    );
  }
  // The last mark is a full tanker.
  g.add(
    new THREE.RingGeometry(
      d.radius - 0.085,
      d.radius - 0.06,
      10,
      1,
      Math.PI / 2 - d.sweep,
      0.24
    ).translate(d.x, d.y, d.z + 0.039),
    '#a3201b'
  );
  const b = BAY_LAMPS;
  g.rolled([0.34, 0.68, 0.16], [b.x, b.y, b.z], DARK, 0.04);
  for (const s of sides) {
    g.add(
      new THREE.CylinderGeometry(
        b.radius + 0.02,
        b.radius + 0.02,
        0.09,
        16,
        1,
        true,
        Math.PI * 0.5,
        Math.PI
      )
        .rotateX(Math.PI / 2)
        .translate(b.x, b.y + (s * b.apart) / 2, b.z + 0.12),
      DARK
    );
    g.add(
      new THREE.CircleGeometry(b.radius, 16).translate(b.x, b.y + (s * b.apart) / 2, b.z + 0.082),
      s > 0 ? '#5a1c18' : '#1c4a32'
    );
  }
  for (const side of sides) {
    const at = side * NIGHT_LAMPS.x;
    g.box([0.2, 0.09, NIGHT_LAMPS.length], [at, NIGHT_LAMPS.y, 0], DARK);
    g.box([0.13, 0.02, NIGHT_LAMPS.length - 0.12], [at, NIGHT_LAMPS.y - 0.05, 0], '#d9d3bd');
  }

  // ---- The driver's stand: a post, a box with two buttons, a rail to stand behind ----
  const [bx, bz] = [FEED_POST.x - FEED_BIN.x, FEED_POST.z - FEED_BIN.z];
  g.box([0.28, 0.02, 0.28], [bx, 0.01, bz], DARK);
  g.box([0.08, 1.2, 0.08], [bx, 0.6, bz], YELLOW);
  g.rolled([0.12, 0.34, 0.24], [bx + 0.04, 1.26, bz], '#cfc9b8', 0.03);
  for (const [dy, tone] of [
    [0.075, '#2f7d4c'],
    [-0.075, '#a3201b'],
  ] as const)
    g.add(
      new THREE.CylinderGeometry(0.034, 0.034, 0.05, 12)
        .rotateZ(Math.PI / 2)
        .translate(bx + 0.115, 1.26 + dy, bz),
      tone
    );
  const whole = g.finish({ keepIndices: true });
  whole.name = 'feed-bin';
  return weathered(whole);
}

/** The driver at the stand from across the yard, where a jointed body costs thirty draws. */
export function driverFar(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const [shirt, trousers, skin, hair] = ['#46566a', '#2a303c', '#c99e85', '#5a3a26'];
  for (const s of [-1, 1]) {
    g.box([0.14, 0.86, 0.16], [s * 0.09, 0.45, 0], trousers);
    g.box([0.13, 0.08, 0.27], [s * 0.09, 0.04, 0.05], DARK);
    g.rolled([0.1, 0.34, 0.12], [s * 0.245, 1.25, 0], shirt, 0.03);
    g.box([0.075, 0.34, 0.08], [s * 0.25, 0.93, 0.02], skin);
  }
  g.rolled([0.4, 0.6, 0.22], [0, 1.15, 0], shirt, 0.06);
  g.box([0.11, 0.1, 0.11], [0, 1.47, 0], skin);
  g.rolled([0.16, 0.22, 0.19], [0, 1.6, 0.01], skin, 0.05);
  g.rolled([0.2, 0.2, 0.2], [0, 1.66, -0.03], hair, 0.06);
  const whole = g.finish({ keepIndices: true });
  whole.name = 'feed-driver-far';
  return whole;
}

/** The same bin in a few hundred faces, for across the yard. */
export function feedBinFar(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const sides = [-1, 1] as const;
  for (const sx of sides) {
    for (const sz of sides) {
      g.box([0.26, Y.beam - 1.1, 0.26], [sx * PX, 1.1 + (Y.beam - 1.1) / 2, sz * PZ], green);
      g.box([0.3, 1.1, 0.3], [sx * PX, 0.55, sz * PZ], '#8a7029');
    }
    g.box([0.16, 0.28, 2 * PZ], [sx * PX, Y.beam, 0], green);
    g.box([0.09, 0.09, 2 * PZ], [sx * PX, 2.5, 0], green);
    g.box([2 * PX + 0.28, 0.3, 0.22], [0, Y.beam, sx * PZ], greenDeep);
  }
  g.add(
    upright(
      [
        [0.2, Y.gate],
        [R, Y.low],
        [R, Y.high],
      ],
      16
    ),
    '#98a3a1'
  );
  g.add(
    upright(
      [
        [R + 0.09, Y.high - 0.2],
        [R + 0.09, Y.high],
        [0.42, Y.roof],
        [0.42, Y.roof + 1.05],
        [0.001, Y.roof + 1.4],
      ],
      16
    ),
    greenDeep
  );
  g.add(pipe(BLOW_LINE, 0.1, 5, 14), '#b0b9b8');
  g.add(
    new THREE.TorusGeometry(R - 0.02, 0.03, 3, 16).rotateX(Math.PI / 2).translate(0, Y.high + 1, 0),
    YELLOW
  );
  g.box([0.42, Y.high + 0.6, 0.05], [-PX, (Y.high + 1.1) / 2, -PZ - 0.38], ZINC);
  g.box([3.7, 0.62, 0.05], [0, Y.beam + 0.02, PZ + 0.19], greenDeep);
  for (const letter of painted('BRAN & SHORTS', 0.275, 30))
    g.add(letter.translate(0, Y.beam + 0.02, PZ + 0.225), cream);
  g.box(
    [BIN_GAUGE.wide + 0.14, BIN_GAUGE.high - BIN_GAUGE.low + 0.12, 0.06],
    [0, (BIN_GAUGE.high + BIN_GAUGE.low) / 2, BIN_GAUGE.z],
    cream
  );
  g.add(
    new THREE.CircleGeometry(LOAD_DIAL.radius, 14).translate(LOAD_DIAL.x, LOAD_DIAL.y, LOAD_DIAL.z),
    '#f1ecd9'
  );
  g.box([0.34, 0.68, 0.16], [BAY_LAMPS.x, BAY_LAMPS.y, BAY_LAMPS.z], DARK);
  const whole = g.finish({ keepIndices: true });
  whole.name = 'feed-bin-far';
  return weathered(whole);
}

/** The canvas sleeve in its hoops, 1 m long from y 0 down to -1: stretched to fit. */
export function fillingSleeve(): THREE.BufferGeometry {
  const profile: [number, number][] = [];
  const folds = 9;
  for (let i = folds * 2; i >= 0; i -= 1) profile.push([i % 2 ? 0.2 : 0.235, -i / (folds * 2)]);
  const g = upright(profile.reverse().reverse(), 20);
  g.name = 'feed-sleeve';
  return g;
}
/** The rubber skirt at its foot, which sits over the lid. */
export function sleeveFoot(): THREE.BufferGeometry {
  const g = upright(
    [
      [0.37, -0.02],
      [0.375, 0.03],
      [0.3, 0.12],
      [0.23, 0.16],
    ],
    24
  );
  g.name = 'feed-sleeve-foot';
  return g;
}
export function sightGlass(): THREE.BufferGeometry {
  const { top, bottom, radius } = SIGHT_GLASS;
  const g = new THREE.CylinderGeometry(radius, radius, top - bottom, 18, 1, true).translate(
    0,
    (top + bottom) / 2,
    0
  );
  g.name = 'feed-sight-glass';
  return g;
}
export function dialNeedle(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const long = LOAD_DIAL.radius - 0.08;
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.022, -0.07, 0, 0.022, -0.07, 0, 0, long, 0], 3)
  );
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.name = 'feed-dial-needle';
  return g;
}

/** What the wind and the sleeve let fall: a thin dusting that fades out, and crumbs of bran in it. */
function spilt({ position, colour, index }: Paint) {
  const { r, g, b } = new THREE.Color(BRAN);
  const put = (x: number, z: number, alpha: number) => {
    position.push(FEED_BIN.x + x, 0, FEED_BIN.z + z);
    colour.push(r, g, b, alpha);
    return position.length / 3 - 1;
  };
  const RINGS = [0.16, 0.42, 0.74, 1.12, 1.5];
  const DUST = [0.42, 0.3, 0.17, 0.07, 0];
  const round = 28;
  const middle = put(0, 0, 0.46);
  RINGS.forEach((reach, ring) => {
    for (let k = 0; k < round; k += 1) {
      const a = (k / round) * Math.PI * 2;
      // Drifted along the lane by whatever drives through it.
      const wide = reach * (1 + 0.16 * Math.sin(a * 3 + ring) + 0.1 * Math.sin(a * 7 + ring * 2.3));
      put(
        Math.cos(a) * wide * 0.8,
        Math.sin(a) * wide * 1.25,
        DUST[ring] * (0.7 + 0.45 * Math.sin(k * 2.7 + ring * 1.9) ** 2)
      );
    }
    for (let k = 0; k < round; k += 1) {
      const next = (k + 1) % round;
      const outer = middle + 1 + ring * round;
      if (ring === 0) index.push(middle, outer + next, outer + k);
      else {
        const inner = outer - round;
        index.push(inner + k, inner + next, outer + k, outer + k, inner + next, outer + next);
      }
    }
  });
  for (let i = 0; i < 80; i += 1) {
    const a = i * 2.4;
    const reach = 1.35 * ((i * 0.618 + 0.13) % 1) ** 0.8;
    const size = 0.008 + 0.017 * ((i * 0.377) % 1);
    const [cx, cz] = [Math.cos(a) * reach * 0.85, Math.sin(a) * reach * 1.3];
    const [c, s] = [Math.cos(i * 1.7) * size, Math.sin(i * 1.7) * size];
    const at = put(cx - c, cz - s, 0.85);
    put(cx - s * 0.6, cz + c * 0.6, 0.85);
    put(cx + c, cz + s, 0.85);
    put(cx + s * 0.6, cz - c * 0.6, 0.85);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
}

/** Paint on the ground: the bay's two long lines, a stop bar, the keep-clear hatching; and spilt bran. */
export function feedBayPaint(): THREE.BufferGeometry {
  const paint = new Paint();
  const { minX, maxX, minZ } = FEED_BAY_RECT;
  const front = FEED_BAY.axleZ + FEED_TANKER.front + 0.5;
  const back = minZ - 0.1;
  const long = (x: number, half: number, z0: number, z1: number, tone: string, alpha: number) =>
    paint.band(
      [
        [x + half, z0],
        [x + half, z1],
      ],
      [
        [x - half, z0],
        [x - half, z1],
      ],
      tone,
      alpha
    );
  for (const s of [-1, 1]) long(FEED_BAY.x + s * 1.72, 0.06, back, front, '#e2dcc6', 0.85);
  long(FEED_BAY.x, 1.72, back - 0.14, back + 0.02, '#e2dcc6', 0.85);
  // Diagonals either side, out to the posts' line.
  for (const [from, to] of [
    [minX - 0.3, FEED_BAY.x - 1.9],
    [FEED_BAY.x + 1.9, maxX + 0.3],
  ])
    for (let z = back + 0.2; z < front - 1.1; z += 1.05)
      paint.shape(
        [
          [from, z],
          [to, z + 0.62],
          [to, z + 0.86],
          [from, z + 0.24],
        ],
        YELLOW,
        0.62
      );
  spilt(paint);
  return paint.finish('feed-bay-paint');
}
