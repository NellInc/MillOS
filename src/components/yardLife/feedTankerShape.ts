/**
 * The feed merchant's bulk tanker (art entry D19): a rigid eight-wheeler with a
 * polished barrel, three lids in a row along its back, a ladder at the tail and
 * its hoses in trays along the sides. Metres from the middle of the rear bogie
 * on the ground, +z forwards, +x the driver's side.
 *
 * The barrel is bare bright metal and has a material of its own; the rest is
 * painted coachwork. Geometry only: build once, keep.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FEED_BAY, FEED_BIN, FEED_TANKER } from '../../constants/feedTankerLayout';
import {
  archWell,
  bodySkin,
  lampBowl,
  openingReveal,
  skinArch,
  skinBead,
  skinCap,
  skinLevel,
  skinOpening,
  skinPanels,
  skinPatch,
  strip,
  turned,
  wheelParts,
  type BodyRing,
  type SkinPoint,
} from '../../utils/coachwork';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { DrivingStation } from '../scenery/DrivingSeat';
import { painted } from './feedLetters';

const HALF_PI = Math.PI / 2;
const RED = '#7e2420';
const DEEP = '#541714';
const CREAM = '#ece2c6';
const RUBBER = '#141718';
const FRAME = '#24282a';
/** The bar across the tail. */
const GUARD = '#3a4346';
const STEEL = '#b9c3c6';
const BRIGHT = '#eef2f2';
const LINING = '#4a4640';
const HIDE = '#3d3a38';

/** The barrel: its middle line, how thick it is, and where its ends begin to round. */
export const BARREL = { y: 2.3, radius: 1.14, back: -1.74, front: 4.86, dish: 0.31 } as const;
/** The lid the spout comes down on, and its height. The other two stand 2.2 m either side. */
export const FILL_LID = { z: FEED_BIN.z - FEED_BAY.axleZ, y: 3.6 } as const;

export const TANKER_WHEEL = { radius: 0.5, width: 0.3 } as const;
/** Middles of the wheels on one side, and whether they steer (as a share of the lock). */
export const TANKER_WHEELS: readonly (readonly [x: number, z: number, lock: number])[] = [
  [1.02, 5.72, 1],
  [1.02, 4.34, 0.72],
  [1.06, 0.68, 0],
  [1.06, -0.68, 0],
  [0.72, 0.68, 0],
  [0.72, -0.68, 0],
];

export const TANKER_STATION: DrivingStation = {
  seat: [0.56, 1.66, 6.02],
  scale: 0.98,
  wheel: [0.56, 1.99, 6.6],
  tilt: 0.62,
  radius: 0.22,
  tube: 0.016,
};
/** The driver's door swings on this post, away from the cab. */
export const TANKER_DOOR = { x: 1.19, z: 7.0, open: 1.15 } as const;

type Lamp = readonly [x: number, y: number, z: number, w: number, h: number];
export const TANKER_LAMPS: Readonly<Record<'head' | 'tail' | 'flash' | 'back', Lamp>> = {
  head: [0.86, 0.9, 7.345, 0.095, 0.095],
  tail: [0.98, 0.86, -2.325, 0.085, 0.05],
  flash: [0.78, 0.86, -2.325, 0.06, 0.05],
  back: [0.62, 0.86, -2.325, 0.045, 0.05],
};

const CAB = { back: 5.42, front: 7.27, sill: 0.62, waist: 1.72, head: 2.66, top: 3.02 } as const;
const cabRings: readonly BodyRing[] = [
  { y: CAB.sill, w: 1.12, f: 7.19, b: CAB.back, rf: 0.3, rb: 0.06, bow: 0.05 },
  { y: 0.7, w: 1.17, f: 7.25, b: CAB.back, rf: 0.3, rb: 0.06, bow: 0.05 },
  { y: 0.84, w: 1.185, f: CAB.front, b: CAB.back, rf: 0.3, rb: 0.06, bow: 0.06 },
  { y: 1.66, w: 1.19, f: CAB.front, b: CAB.back, rf: 0.31, rb: 0.06, bow: 0.06 },
  { y: CAB.waist, w: 1.18, f: 7.255, b: CAB.back, rf: 0.31, rb: 0.06, bow: 0.06 },
  { y: CAB.head, w: 1.12, f: 7.05, b: CAB.back, rf: 0.32, rb: 0.07, bow: 0.06 },
  { y: 2.79, w: 1.1, f: 6.99, b: CAB.back + 0.01, rf: 0.32, rb: 0.08, bow: 0.05 },
  { y: 2.9, w: 1.05, f: 6.89, b: CAB.back + 0.04, rf: 0.32, rb: 0.12, bow: 0.04 },
  { y: 2.98, w: 0.95, f: 6.74, b: CAB.back + 0.1, rf: 0.31, rb: 0.16, bow: 0.02 },
  { y: CAB.top, w: 0.82, f: 6.56, b: CAB.back + 0.2, rf: 0.28, rb: 0.18, bow: 0 },
];

/** Turned about the z axis, from (radius, z) points with z rising. */
const along = (profile: readonly (readonly [number, number])[], segments: number) =>
  turned(profile, segments).rotateY(-HALF_PI);
/** Turned about the y axis, from (radius, y) points with y rising. */
const upright = (profile: readonly (readonly [number, number])[], segments: number) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
const rod = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  n = 8
) => {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  return new THREE.CylinderGeometry(r, r, way.length(), n, 1, true)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
    )
    .translate(...from.addScaledVector(way, 0.5).toArray());
};
const tube = (
  points: readonly (readonly [number, number, number])[],
  r: number,
  n = 8,
  steps = 24
) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      false,
      'centripetal'
    ),
    steps,
    r,
    n
  );

/** One bent sheet, shaded round its bend and not in flats. */
function rolled(sheet: THREE.BufferGeometry) {
  sheet.deleteAttribute('normal');
  const whole = mergeVertices(sheet, 1e-4);
  whole.computeVertexNormals();
  return whole;
}
/** Rolled sheet is never quite true: its facing wanders by a degree or so, and the sky in it with it. */
function beaten(geometry: THREE.BufferGeometry, by: number) {
  const { position: p, normal: n } = geometry.attributes;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const round = Math.atan2(y - BARREL.y, x);
    const a = Math.sin(z * 3.1 + 1.3 * Math.sin(round * 3)) + 0.6 * Math.sin(z * 7.3 + round * 4);
    const b = Math.sin(round * 5 + z * 1.7) + 0.5 * Math.sin(z * 5.1 - round * 7);
    v.set(n.getX(i), n.getY(i), n.getZ(i));
    v.x += -Math.sin(round) * b * by;
    v.y += Math.cos(round) * b * by;
    v.z += a * by;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geometry;
}

/** The barrel's outline, tail to nose, with `steps` rings between its rounded ends. */
function barrelProfile(steps: number, round: number, grow = 0): [number, number][] {
  const { radius, back, front, dish } = BARREL;
  const end = (from: number, way: -1 | 1) =>
    Array.from({ length: round + 1 }, (_, i): [number, number] => {
      const a = (i / round) * HALF_PI;
      // Flattened: a pressed end, not half a ball.
      return [
        Math.max(0.001, (radius + grow) * Math.sin(a) ** 0.72),
        from + way * dish * Math.cos(a),
      ];
    });
  const middle = Array.from({ length: steps - 1 }, (_, i): [number, number] => [
    radius + grow,
    back + ((front - back) * (i + 1)) / steps,
  ]);
  return [...end(back, -1), ...middle, ...end(front, 1).reverse()];
}

/** Bare polished metal: barrel, bands, mudguards, ladder, lids. */
function brightWork() {
  const g = new PlotGeometry();
  const { y, radius, back, front } = BARREL;
  g.add(beaten(along(barrelProfile(26, 8), 48).translate(0, y, 0), 0.011), BRIGHT);
  // Pressed bands where the plates are joined, and a bead round each end.
  const bandsAt = [back, -0.42, 3.52, front];
  for (const z of bandsAt)
    g.add(
      along(
        [
          [radius, z - 0.045],
          [radius + 0.02, z - 0.03],
          [radius + 0.026, z],
          [radius + 0.02, z + 0.03],
          [radius, z + 0.045],
        ],
        48
      ).translate(0, y, 0),
      '#dfe5e6'
    );
  // Two cones between the axles, where the load runs out, and the pipe that takes it.
  for (const z of [2.02, 3.24]) {
    g.add(
      upright(
        [
          [0.13, 0.7],
          [0.14, 0.8],
          [0.6, 1.36],
          [0.64, 1.5],
        ],
        28
      ).translate(0, 0, z),
      '#d6dcdd'
    );
    g.add(rod([0, 0.62, z], [0, 0.72, z], 0.15, 16), STEEL);
  }
  g.add(rod([0, 0.56, -2.1], [0, 0.56, 3.5], 0.075, 12), '#cdd5d7');
  g.add(
    tube(
      [
        [0, 0.56, -1.9],
        [-0.05, 0.56, -2.1],
        [-0.36, 0.62, -2.2],
        [-0.42, 0.68, -2.32],
      ],
      0.075,
      10,
      12
    ),
    '#cdd5d7'
  );
  // Guards over the wheels: quarter rolls of the same sheet, edges turned.
  for (const s of [-1, 1] as const) {
    const guard = (z: number, from: number, to: number, inner: number, outer: number) => {
      const r = TANKER_WHEEL.radius + 0.085;
      const points = Array.from({ length: 15 }, (_, i) => {
        const a = from + ((to - from) * i) / 14;
        return [TANKER_WHEEL.radius + r * Math.sin(a), z + r * Math.cos(a)] as const;
      });
      const edge = (x: number, lift = 0) =>
        points.map(([h, w]) => new THREE.Vector3(s * x, h + lift, w));
      const [a, b] = [edge(outer), edge(inner)];
      g.add(rolled(s > 0 ? strip(b, a) : strip(a, b)), BRIGHT);
      g.add(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge(outer, -0.004)), 14, 0.016, 5),
        '#d8dfe0'
      );
    };
    guard(0.68, 0.05, 2.0, 0.52, 1.25);
    guard(-0.68, 1.15, Math.PI - 0.08, 0.52, 1.25);
    guard(4.34, 0.5, Math.PI - 0.3, 0.84, 1.22);
    // Side rails between the axles.
    for (const h of [0.52, 0.8]) g.rolled([0.035, 0.13, 2.22], [s * 1.19, h, 2.52], BRIGHT, 0.014);
  }
  // Along the back: a tread to walk on, its folded handrail, and the three lids.
  g.box([0.78, 0.026, 6.1], [0, y + radius + 0.035, 1.6], '#c3cbcc');
  for (let i = 0; i < 30; i += 1)
    g.box([0.72, 0.008, 0.022], [0, y + radius + 0.052, -1.32 + i * 0.2], '#e6ebeb');
  for (const x of [-0.44, 0.44]) g.add(rod([x, 3.53, -1.44], [x, 3.53, 4.64], 0.019), BRIGHT);
  for (let i = 0; i < 6; i += 1)
    for (const x of [-0.44, 0.44])
      g.add(rod([x * 0.9, 3.4, -1.34 + i * 1.18], [x, 3.53, -1.34 + i * 1.18], 0.013, 6), BRIGHT);
  for (const z of [FILL_LID.z - 2.2, FILL_LID.z, FILL_LID.z + 2.2]) {
    g.add(
      upright(
        [
          [0.27, 3.44],
          [0.27, 3.52],
          [0.31, 3.53],
          [0.31, 3.565],
          [0.25, 3.59],
          [0.12, FILL_LID.y],
          [0.001, FILL_LID.y + 0.002],
        ].filter((_, i) => i < 5 || z !== FILL_LID.z) as [number, number][],
        26
      ).translate(0, 0, z),
      '#dce2e3'
    );
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      g.round(
        [0.325 * Math.cos(a), 3.55, z + 0.325 * Math.sin(a)],
        [0.026, 0.045, 0.026],
        '#a9b3b6'
      );
    }
  }
  // The ladder at the tail, over the top and on to the tread.
  for (const x of [-0.19, 0.19])
    g.add(
      tube(
        [
          [x, 0.72, -2.26],
          [x, 1.6, -2.26],
          [x, 2.75, -2.25],
          [x, 3.32, -2.1],
          [x, 3.72, -1.72],
          [x, 3.7, -1.42],
          [x, 3.46, -1.3],
        ],
        0.019,
        7,
        20
      ),
      BRIGHT
    );
  for (let i = 0; i < 9; i += 1)
    g.add(rod([-0.19, 0.86 + i * 0.27, -2.26], [0.19, 0.86 + i * 0.27, -2.26], 0.015, 6), BRIGHT);
  for (const h of [1.2, 2.3])
    for (const x of [-0.19, 0.19]) g.add(rod([x, h, -2.26], [x, h, -1.93], 0.013, 6), STEEL);
  // The driver's grab rails, the stack and the air horns.
  for (const s of [-1, 1]) g.add(rod([s * 1.235, 1.3, 5.6], [s * 1.2, 2.42, 5.56], 0.016), BRIGHT);
  g.add(rod([-0.86, 0.95, 5.27], [-0.86, 3.3, 5.27], 0.06, 14), BRIGHT);
  g.add(rod([-0.86, 1.3, 5.27], [-0.86, 2.4, 5.27], 0.09, 14), '#c9d0d2');
  for (const x of [-0.5, -0.36])
    g.add(
      along(
        [
          [0.018, -0.2],
          [0.02, 0.05],
          [0.055, 0.14],
        ],
        12
      ).translate(x, 3.08, 6.45),
      BRIGHT
    );
  // Fuel tank on the driver's side.
  g.add(
    along(
      [
        [0.001, -0.3],
        [0.2, -0.3],
        [0.24, -0.26],
        [0.24, 0.26],
        [0.2, 0.3],
        [0.001, 0.3],
      ],
      20
    ).translate(0.9, 0.72, 1.62),
    BRIGHT
  );
  return g.finish({ keepIndices: true });
}

const lens = (
  g: PlotGeometry,
  at: readonly [number, number, number],
  r: number,
  colour: string,
  behind = false
) =>
  g.add(
    turned(
      [
        [r, 0],
        [r * 0.92, r * 0.14],
        [r * 0.6, r * 0.29],
        [0.001, r * 0.35],
      ],
      18
    )
      .rotateY(behind ? HALF_PI : -HALF_PI)
      .translate(...at),
    colour
  );

/** A flat shape cut until no face of it is taller than `most`, so that it can lie on a curve. */
function shortStrokes(flat: THREE.BufferGeometry, most: number): THREE.BufferGeometry {
  const { position: p } = flat.attributes;
  const corner = (i: number) => new THREE.Vector2(p.getX(i), p.getY(i));
  const out: number[] = [];
  const cut = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2) => {
    const tall = [Math.abs(a.y - b.y), Math.abs(b.y - c.y), Math.abs(c.y - a.y)];
    const worst = tall.indexOf(Math.max(...tall));
    if (tall[worst] <= most) {
      for (const v of [a, b, c]) out.push(v.x, v.y, 0);
      return;
    }
    const [from, to, off] = [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ][worst];
    const half = from.clone().lerp(to, 0.5);
    cut(from, half, off);
    cut(half, to, off);
  };
  const index = flat.index!;
  for (let i = 0; i < index.count; i += 3)
    cut(corner(index.getX(i)), corner(index.getX(i + 1)), corner(index.getX(i + 2)));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(out.length), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((out.length / 3) * 2), 2));
  flat.dispose();
  return g;
}

/** Letters painted on the barrel's flank, `up` radians above its middle line. */
function onBarrel(
  words: string,
  height: number,
  up: number,
  side: -1 | 1,
  z: number,
  weight: number,
  proud: number
) {
  return painted(words, height, weight).map((flat) => {
    const g = shortStrokes(flat, proud > 0.02 ? 1 : 0.09);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const r = BARREL.radius + proud;
    for (let i = 0; i < p.count; i += 1) {
      const angle = up + p.getY(i) / BARREL.radius;
      const way = p.getX(i);
      p.setXYZ(i, side * r * Math.cos(angle), BARREL.y + r * Math.sin(angle), z - side * way);
      n.setXYZ(i, side * Math.cos(angle), Math.sin(angle), 0);
    }
    return g;
  });
}

function cabShapes() {
  const paint = new PlotGeometry();
  const glass = new PlotGeometry();
  const door = new PlotGeometry();
  const pane = new PlotGeometry();
  const skin = bodySkin(cabRings);
  const low = 1.86;
  const high = CAB.head - 0.03;
  const span = (side: -1 | 1, a: number, b: number, y: number) =>
    [skin.side(side, a, y), skin.side(side, b, y)].sort((p, q) => p - q) as [number, number];
  const screen = skinOpening(skin, 1.56, 3.44, low - 0.06, high, 0.1);
  const window = (side: -1 | 1) =>
    skinOpening(skin, ...span(side, 5.86, 6.9, low), low, high, 0.08);
  const doorway = skinOpening(
    skin,
    ...span(1, 5.74, TANKER_DOOR.z, 1.5),
    1.18,
    CAB.head + 0.05,
    0.05
  );
  const windows = [window(1), window(-1)] as const;
  const openings = [screen, doorway, windows[1]];
  const arches = ([1, -1] as const).map((side) =>
    skinArch(skin, side, TANKER_WHEELS[0][1], TANKER_WHEEL.radius, 0.6, CAB.sill)
  );
  const bands = [CAB.sill, CAB.waist, CAB.head + 0.12, CAB.top];
  for (let i = 1; i < bands.length; i += 1)
    for (const g of skinPanels(skin, {
      from: 0,
      to: 8,
      low: bands[i - 1],
      high: bands[i],
      // Only the bands an opening is in: laid round one it does not meet, a strip folds back.
      openings: i === 2 ? openings : i === 1 ? [doorway] : [],
      arches: i === 1 ? arches : [],
    }))
      paint.add(g, i < 3 ? RED : CREAM);
  paint.add(skinCap(skin, CAB.top, 0.03), CREAM);
  paint.add(skinBead(skin, skinLevel(-0.98, 0.3, CAB.waist), 0.045, 0.012), CREAM);
  paint.add(skinBead(skin, skinLevel(1.0, 5.98, CAB.waist), 0.045, 0.012), CREAM);
  paint.add(skinBead(skin, skinLevel(0.05, 4.95, CAB.head + 0.12), 0.034, 0.026), CREAM);
  for (const g of skinPanels(skin, {
    from: 0,
    to: 8,
    low: 1.2,
    high: 2.9,
    openings,
    out: -0.045,
    inside: true,
  }))
    paint.add(g, LINING);
  for (const opening of openings) paint.add(openingReveal(skin, opening.loop, 0.045), DEEP);
  for (const opening of [screen, windows[1]])
    paint.add(skinBead(skin, opening.loop, 0.055, 0.015, { closed: true }), RUBBER);
  for (const arch of arches) {
    paint.add(skinBead(skin, arch.loop, 0.055, 0.032), DEEP);
    archWell(skin, arch, 0.78).forEach((g) => paint.add(g, RUBBER));
  }
  paint.add(skinCap(skin, CAB.sill + 0.01, 0, true), FRAME);

  // The driver's door, with its own glass; the other side's is only drawn on.
  const leaf = { from: doorway.from, to: doorway.to, low: 1.19, high: CAB.head + 0.04 };
  for (const g of skinPanels(skin, { ...leaf, openings: [windows[0]] })) door.add(g, RED);
  for (const g of skinPanels(skin, { ...leaf, openings: [windows[0]], out: -0.05, inside: true }))
    door.add(g, LINING);
  door.add(openingReveal(skin, windows[0].loop, 0.05), DEEP);
  door.add(skinBead(skin, windows[0].loop, 0.055, 0.015, { closed: true }), RUBBER);
  door.add(
    skinBead(skin, skinLevel(doorway.from + 0.004, doorway.to - 0.004, CAB.waist), 0.045, 0.012),
    CREAM
  );
  door.box([0.03, 0.032, 0.18], [1.205, 1.52, 5.9], STEEL);
  door.box([0.05, 0.03, 0.5], [1.12, 1.62, 6.4], HIDE);
  const seam = (z: number): SkinPoint[] =>
    Array.from({ length: 19 }, (_, i): SkinPoint => {
      const y = 1.19 + ((CAB.head + 0.04 - 1.19) * i) / 18;
      return [skin.side(-1, z, y), y];
    });
  for (const z of [5.74, 7.0]) paint.add(skinBead(skin, seam(z), 0.012, 0.006), RUBBER);
  paint.box([0.03, 0.032, 0.18], [-1.205, 1.52, 5.9], STEEL);
  for (const s of [-1, 1]) {
    // Two steps before the wheel, and the mirrors on their arms.
    for (const [y, out] of [
      [0.44, 1.08],
      [0.82, 1.17],
    ] as const) {
      paint.box([0.26, 0.05, 0.42], [s * (out - 0.09), y, 6.66], FRAME);
      paint.box([0.22, 0.012, 0.38], [s * (out - 0.08), y + 0.03, 6.66], STEEL);
    }
    for (const z of [6.46, 6.86]) paint.box([0.03, 0.5, 0.03], [s * 0.95, 0.62, z], FRAME);
    const m = s * 1.38;
    for (const [y, y2] of [
      [2.55, 2.5],
      [1.95, 2.0],
    ] as const)
      paint.beam([s * 1.13, y, 6.98], [m, y2, 7.16], 0.024, RUBBER);
    paint.rolled([0.23, 0.56, 0.08], [m, 2.24, 7.16], RUBBER, 0.03);
    paint.box([0.18, 0.48, 0.006], [m, 2.24, 7.118], '#a9bcc3');
  }

  // ---- Face ----
  const face = CAB.front + 0.055;
  paint.rolled([1.3, 0.5, 0.11], [0, 1.22, face - 0.022], RUBBER, 0.03);
  for (let i = 0; i < 6; i += 1)
    paint.rolled([1.24, 0.034, 0.045], [0, 1.02 + i * 0.08, face + 0.03], STEEL, 0.012, 0.3);
  paint.rolled([1.36, 0.045, 0.06], [0, 1.49, face + 0.014], CREAM, 0.018);
  for (const flat of painted('HOLLOWAY', 0.1, 40)) {
    // On the bowed front, so that no letter sinks into it.
    const { position: p } = flat.attributes;
    for (let i = 0; i < p.count; i += 1) {
      const y = 1.6 + p.getY(i);
      const at = skin.at(skin.front(p.getX(i), y), y, 0.006);
      p.setXYZ(i, at.x, at.y, at.z);
    }
    paint.add(flat, CREAM);
  }
  paint.add(skinBead(skin, skinLevel(1.0, 4.0, 0.72), 0.24, 0.085), CREAM);
  paint.box([0.52, 0.115, 0.014], [0, 0.72, face + 0.05], '#e9e6d8');
  paint.box([0.55, 0.14, 0.014], [0, 0.72, face + 0.042], RUBBER);
  const [hx, hy] = TANKER_LAMPS.head;
  for (const s of [-1, 1]) {
    paint.rolled([0.3, 0.27, 0.1], [s * hx, hy, 7.27], DEEP, 0.04);
    paint.add(
      along(
        [
          [0.118, -0.05],
          [0.124, 0.01],
          [0.112, 0.034],
          [0.094, 0.036],
          [0.088, 0.012],
        ],
        24
      ).translate(s * hx, hy, 7.305),
      STEEL
    );
    paint.add(lampBowl(0.094).translate(s * hx, hy, 7.32), '#c3cccd');
    lens(glass, [s * hx, hy, 7.318], 0.094, '#ffffff');
    lens(paint, [s * 1.0, 1.13, 7.2], 0.045, '#dd861b');
    // Little lamps along the brow.
    paint.box([0.1, 0.04, 0.05], [s * 0.72, 2.93, 6.84], '#e0912a');
  }
  paint.box([0.1, 0.04, 0.05], [0, 2.95, 6.9], '#e0912a');
  for (const x of [-0.72, 0.1]) {
    const foot = skin.at(skin.front(x, 1.84), 1.84, 0.032);
    const tip = skin.at(skin.front(x + 0.58, 1.9), 1.9, 0.028);
    paint.beam([foot.x, foot.y, foot.z], [tip.x, tip.y, tip.z], 0.016, RUBBER);
  }

  // ---- Inside ----
  paint.box([2.2, 0.04, 1.7], [0, 1.18, 6.3], '#2a2d2d');
  paint.box([2.1, 0.44, 0.3], [0, 1.62, 6.96], '#2d2f2f');
  paint.rolled([2.12, 0.07, 0.42], [0, 1.83, 6.94], '#3d4040', 0.03);
  for (const x of [TANKER_STATION.seat[0], -TANKER_STATION.seat[0]]) {
    paint.box([0.42, 0.3, 0.4], [x, 1.35, 6.0], '#1f2223');
    paint.rolled([0.52, 0.14, 0.5], [x, 1.59, 6.0], HIDE, 0.05);
    paint.rolled([0.5, 0.7, 0.13], [x, 1.98, 5.68], HIDE, 0.05);
    paint.rolled([0.28, 0.18, 0.1], [x, 2.44, 5.67], HIDE, 0.035);
  }
  const { wheel, tilt, radius } = TANKER_STATION;
  paint.add(
    new THREE.TorusGeometry(radius, 0.016, 7, 26).rotateX(tilt).translate(...wheel),
    RUBBER
  );
  paint.beam([...wheel], [wheel[0], 1.5, 6.9], 0.05, RUBBER);

  glass.add(skinPatch(skin, paneOf(screen)), '#ffffff');
  glass.add(skinPatch(skin, paneOf(windows[1])), '#ffffff');
  pane.add(skinPatch(skin, paneOf(windows[0])), '#ffffff');
  for (const part of [door, pane])
    part.parts.forEach((g) => g.translate(-TANKER_DOOR.x, 0, -TANKER_DOOR.z));
  return { paint, glass, door, pane };
}
const paneOf = (opening: ReturnType<typeof skinOpening>) => ({
  from: opening.from,
  to: opening.to,
  low: opening.bottom,
  high: opening.top,
  columns: opening.columns,
  out: -0.022,
});

/**
 * A hose coupling in worn steel, its mouth at `at` and facing `end` along z: a short
 * tube with a flange at its back, a cap held by two cam levers, and the cap's chain.
 */
function coupling(
  g: PlotGeometry,
  [x, y, z]: readonly [number, number, number],
  end: 1 | -1,
  r: number
) {
  // Each stretch on its own, so that every edge stays sharp.
  const lathe = (profile: readonly (readonly [number, number])[], tone: string) => {
    const line = profile.map(([radius, back]): [number, number] => [radius, z - end * back]);
    if (end > 0) line.reverse();
    for (let i = 1; i < line.length; i += 1)
      g.add(along([line[i - 1], line[i]], 12).translate(x, y, 0), tone);
  };
  lathe(
    [
      [0.001, 0.02],
      [r * 0.62, 0.02],
      [r * 0.7, 0],
      [r, 0],
      [r, 0.05],
    ],
    '#7d8182'
  );
  lathe(
    [
      [r * 0.86, 0.05],
      [r * 0.86, 0.14],
      [r * 1.36, 0.14],
      [r * 1.36, 0.17],
      [r * 0.9, 0.17],
    ],
    '#94999a'
  );
  for (const s of [-1, 1]) {
    // The lever lies back along the tube from its cam.
    g.box([0.02, 0.05, 0.04], [x + s * (r + 0.006), y, z - end * 0.04], '#5d6264');
    g.box([0.012, 0.026, 0.13], [x + s * (r + 0.02), y + 0.012, z - end * 0.09], STEEL);
  }
  // Three links' worth of chain, hanging from the cap to the flange.
  const chain: readonly [number, number][] = [
    [0.012, 0.6],
    [0.05, 1.5],
    [0.11, 1.62],
    [0.155, 1.2],
  ];
  for (let i = 1; i < chain.length; i += 1) {
    const [a, b] = [chain[i - 1], chain[i]].map(([back, drop]): [number, number, number] => [
      x + r * 0.2,
      y - r * drop,
      z - end * back,
    ]);
    g.add(rod(a, b, 0.007, 4), '#6d7274');
  }
}

function chassis(g: PlotGeometry) {
  for (const s of [-1, 1] as const) {
    g.box([0.1, 0.24, 7.5], [s * 0.44, 0.92, 1.55], FRAME);
    for (const z of [-1.4, 0, 1.4, 2.6, 3.8]) g.box([0.1, 0.34, 0.34], [s * 0.46, 1.17, z], DEEP);
    // Hoses: black ribbed rubber in an open tray, a bright coupling at each end.
    const x = s * 1.0;
    g.box([0.3, 0.02, 4.7], [x, 1.2, 1.15], FRAME);
    for (const e of [-0.15, 0.15]) g.box([0.014, 0.09, 4.7], [x + e, 1.24, 1.15], RED);
    const ribs: [number, number][] = [];
    for (let i = 0; i <= 74; i += 1) ribs.push([i % 2 ? 0.098 : 0.088, -1.1 + i * 0.06]);
    g.add(along(ribs, 10).translate(x, 1.31, 0), RUBBER);
    coupling(g, [x, 1.31, -1.26], -1, 0.082);
    coupling(g, [x, 1.31, 3.5], 1, 0.082);
    for (const z of [-0.4, 1.0, 2.5]) g.box([0.3, 0.03, 0.07], [x, 1.415, z], STEEL);
    // Tail lamps in one housing under the bar.
    g.rolled([0.62, 0.15, 0.07], [s * 0.82, 0.86, -2.28], RUBBER, 0.02);
    for (const [key, tone] of [
      ['tail', '#a81f1b'],
      ['flash', '#d9821a'],
      ['back', '#eceade'],
    ] as const) {
      const [lx, ly] = TANKER_LAMPS[key];
      lens(g, [s * lx, ly, -2.316], key === 'back' ? 0.045 : 0.056, tone, true);
    }
    // Striped boards at the tail's corners, on the beam that carries lamps and bumper.
    for (let i = 0; i < 5; i += 1)
      g.box(
        [0.5, 0.045, 0.014],
        [s * 0.86, 0.985 + i * 0.045, -2.27],
        i % 2 ? '#a8231d' : '#e2b739'
      );
    g.box([0.05, 0.62, 0.05], [s * 0.86, 0.9, -2.235], FRAME);
    // Flaps behind the bogie and the second axle, hung from the rear edge of each guard.
    g.box([0.66, 0.36, 0.016], [s * 0.9, 0.4, -1.27], RUBBER);
    g.box([0.34, 0.42, 0.016], [s * 1.02, 0.48, 3.776], RUBBER);
    g.box([0.3, 0.07, 1.1], [s * 0.62, 0.62, 0], FRAME);
  }
  // The battery box opposite the fuel tank, and the blower behind the cab.
  g.rolled([0.44, 0.42, 0.62], [-0.92, 0.72, 1.62], FRAME, 0.03);
  g.rolled([0.62, 0.5, 0.3], [0.3, 1.32, 5.2], '#3a5a72', 0.05);
  g.add(rod([-0.1, 1.3, 5.22], [0.7, 1.3, 5.22], 0.15, 14), '#33505f');
  g.box([2.3, 0.1, 0.1], [0, 0.93, -2.19], FRAME);
  // The bar a car runs up against: square steel, marked in red and white.
  g.rolled([2.3, 0.13, 0.1], [0, 0.66, -2.24], GUARD, 0.012);
  for (let i = 0; i < 12; i += 1)
    g.box([0.18, 0.085, 0.008], [-1.034 + i * 0.188, 0.66, -2.292], i % 2 ? '#a8231d' : '#e6e3d8');
  g.box([0.54, 0.13, 0.012], [0, 0.82, -2.31], RUBBER);
  g.box([0.5, 0.11, 0.012], [0, 0.82, -2.318], '#dcb53c');
  for (const z of [-0.68, 0.68, 4.34, 5.72]) {
    g.add(rod([-0.9, 0.5, z], [0.9, 0.5, z], 0.075, 10), FRAME);
    if (z < 1) g.round([0, 0.5, z], [0.2, 0.2, 0.22], FRAME);
  }
  g.add(rod([0, 0.62, 0.7], [0, 0.95, 5.3], 0.05, 8), '#4b5254');
  // Valves under the cones, each with its red wheel.
  for (const z of [2.02, 3.24]) {
    g.add(rod([0, 0.62, z], [0.62, 0.62, z], 0.018, 6), STEEL);
    g.add(
      new THREE.TorusGeometry(0.1, 0.014, 5, 16).rotateY(HALF_PI).translate(0.62, 0.62, z),
      '#a3201b'
    );
  }
  // The outlet at the tail, under a cap of the same kind: below the guard and short of its face.
  g.add(rod([-0.42, 0.45, -0.9], [-0.42, 0.45, -2.04], 0.06, 12), '#4b5254');
  g.box([0.04, 0.34, 0.05], [-0.42, 0.63, -1.75], FRAME);
  coupling(g, [-0.42, 0.45, -2.2], -1, 0.085);
}

/** One wheel at the origin, axle along x, its outer face toward +x. */
export function tankerWheel(): THREE.BufferGeometry {
  const { tyre, disc, bright } = wheelParts(TANKER_WHEEL.radius, TANKER_WHEEL.width, 22);
  const g = new PlotGeometry();
  tyre.forEach((part) => g.add(part, RUBBER));
  disc.forEach((part) => g.add(part, RED));
  bright.forEach((part) => g.add(part, STEEL));
  const whole = g.finish({ keepIndices: true });
  whole.name = 'feed-tanker-wheel';
  return whole;
}

/** The merchant's name on both flanks. */
function names(g: PlotGeometry, near: boolean) {
  for (const s of [-1, 1] as const)
    for (const [words, height, up, weight] of [
      ['HOLLOWAY', 0.5, 0.1, 36],
      ['FARM FEEDS', 0.18, -0.29, 26],
    ] as const)
      if (near || height > 0.3)
        for (const letter of onBarrel(words, height, up, s, 1.55, weight, near ? 0.012 : 0.03))
          g.add(letter, RED);
}

/** The whole of it but the bare metal in a few hundred faces, from the same cab and the same plan. */
function farBody(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const skin = bodySkin(cabRings);
  for (const [low, high, colour] of [
    [CAB.sill, CAB.waist, RED],
    [CAB.waist, CAB.head + 0.12, RED],
    [CAB.head + 0.12, CAB.top, CREAM],
  ] as const)
    g.add(skinPatch(skin, { from: 0, to: 8, low, high }), colour);
  g.add(skinCap(skin, CAB.top, 0.03), CREAM);
  const pane = (from: number, to: number, low: number) =>
    g.add(skinPatch(skin, { from, to, low, high: CAB.head - 0.03, out: 0.012 }), '#38444a');
  pane(1.6, 3.4, 1.82);
  pane(skin.side(1, 5.86, 2), skin.side(1, 6.9, 2), 1.88);
  pane(skin.side(-1, 6.9, 2), skin.side(-1, 5.86, 2), 1.88);
  g.box([1.28, 0.48, 0.1], [0, 1.22, CAB.front + 0.04], '#4a5254');
  g.box([2.3, 0.24, 0.2], [0, 0.72, CAB.front - 0.03], CREAM);
  g.box([0.94, 0.24, 7.4], [0, 0.92, 1.5], FRAME);
  g.box([2.3, 0.15, 0.12], [0, 0.66, -2.24], GUARD);
  for (const s of [-1, 1]) {
    g.box([0.23, 0.56, 0.08], [s * 1.38, 2.24, 7.16], RUBBER);
    g.box([0.3, 0.2, 4.6], [s * 1.0, 1.29, 1.13], RUBBER);
    g.box([0.02, 0.1, 4.7], [s * 1.155, 1.24, 1.15], RED);
    g.box([0.5, 0.22, 0.02], [s * 0.86, 1.07, -2.27], '#c9742c');
    g.box([0.03, 0.4, 2.2], [s * 1.19, 0.66, 2.52], STEEL);
    for (const [x, z] of TANKER_WHEELS.slice(0, 4)) {
      const { radius, width } = TANKER_WHEEL;
      const outer = s * (x + width / 2);
      g.add(
        new THREE.CylinderGeometry(radius, radius, width, 12)
          .rotateZ(HALF_PI)
          .translate(s * x, radius, z),
        RUBBER
      );
      g.add(
        new THREE.CircleGeometry(radius * 0.6, 10)
          .rotateY(s * HALF_PI)
          .translate(outer + s * 0.006, radius, z),
        '#a4564f'
      );
    }
  }
  names(g, false);
  return g.finish({ keepIndices: true });
}

export interface FeedTankerShapes {
  /** Bare metal, and its few faces for far away. */
  readonly bright: THREE.BufferGeometry;
  readonly brightFar: THREE.BufferGeometry;
  /** Paint, rubber, lamps and the inside of the cab. */
  readonly body: THREE.BufferGeometry;
  readonly bodyFar: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  /** The driver's door about its hinge, and the glass in it. */
  readonly door: THREE.BufferGeometry;
  readonly pane: THREE.BufferGeometry;
  readonly wheel: THREE.BufferGeometry;
}

export function feedTankerShapes(): FeedTankerShapes {
  const { paint, glass, door, pane } = cabShapes();
  chassis(paint);
  names(paint, true);
  const named = (g: THREE.BufferGeometry, part: string) => {
    g.name = `feed-tanker-${part}`;
    return g;
  };
  const far = new PlotGeometry();
  far.add(beaten(along(barrelProfile(6, 3), 22).translate(0, BARREL.y, 0), 0.006), BRIGHT);
  far.box([0.72, 0.1, 6.0], [0, 3.47, 1.6], '#cdd4d5');
  for (const s of [-1, 1])
    for (const z of [0, 4.34]) far.box([0.4, 0.05, z ? 0.9 : 2.3], [s * 1.04, 1.08, z], BRIGHT);
  return {
    bright: named(brightWork(), 'bright'),
    brightFar: named(far.finish({ keepIndices: true }), 'bright-far'),
    body: named(paint.finish({ keepIndices: true }), 'body'),
    bodyFar: named(farBody(), 'body-far'),
    glass: named(glass.finish({ keepIndices: true }), 'glass'),
    door: named(door.finish({ keepIndices: true }), 'door'),
    pane: named(pane.finish({ keepIndices: true }), 'pane'),
    wheel: tankerWheel(),
  };
}

/** For whoever checks that the shape and the plan agree. */
export const TANKER_PLAN = { front: FEED_TANKER.front, back: FEED_TANKER.back } as const;
