/**
 * THE MILL'S OWN LORRY (art entry D8): a small rigid box lorry in green and
 * cream, the vehicle that goes through the truck wash.
 *
 * Its own metres: origin on the ground under its middle, nose towards +z. The
 * body is one skin (`coachwork.ts`) with real windows, so the seats and the
 * driver are seen through glass. `LORRY_PROFILE` is its outline from the side,
 * which the wash's top brush follows, and `LORRY_SIDE_PANEL` is the clear part
 * of each side for a painted mark.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  archWell,
  bodySkin,
  openingReveal,
  skinArch,
  skinBead,
  skinCap,
  skinLevel,
  skinOpening,
  skinPanels,
  skinPatch,
  strip,
  lampBowl,
  turned,
  wheelParts,
  type BodyRing,
  type SkinOpening,
  type SkinPoint,
} from '../../utils/coachwork';
import type { DrivingStation } from '../scenery/DrivingSeat';

export const LORRY = {
  /** Overall, the mirrors apart. */
  length: 7,
  halfLength: 3.5,
  halfWidth: 1.15,
  mirrorHalfWidth: 1.27,
  height: 3.34,
  wheelRadius: 0.41,
  wheelWidth: 0.24,
  frontAxleZ: 2.5,
  rearAxleZ: -1.75,
  /** Middle of the outer tyre at each axle. */
  frontTrack: 0.9,
  rearTrack: 0.99,
} as const;

const BOX = { front: 1.6, back: -3.4, floor: 0.98, top: 3.3 } as const;
const CAB = { back: 1.72, front: 3.44, sill: 0.5, waist: 1.42, head: 2.2, top: 2.56 } as const;

/** The clear part of each side of the box, for the mill's mark. */
export const LORRY_SIDE_PANEL = {
  x: LORRY.halfWidth,
  minZ: -2.95,
  maxZ: 1.15,
  minY: 1.72,
  maxY: 2.98,
} as const;

/** Top of the lorry by z, back to front: what the top brush has to clear. */
export const LORRY_PROFILE: readonly (readonly [z: number, y: number])[] = [
  [BOX.back - 0.02, BOX.top],
  [BOX.front, BOX.top],
  [BOX.front + 0.12, CAB.top],
  [2.75, CAB.top - 0.02],
  [3.1, CAB.head],
  [CAB.front, CAB.waist],
];

export const LORRY_DRIVER: DrivingStation = {
  seat: [0.5, 1.12, 2.2],
  scale: 0.96,
  wheel: [0.5, 1.42, 2.72],
  tilt: 0.72,
  radius: 0.2,
  tube: 0.015,
};

const cabRings: readonly BodyRing[] = [
  { y: 0.5, w: 1.0, f: 3.36, b: CAB.back, rf: 0.3, rb: 0.05, bow: 0.05 },
  { y: 0.56, w: 1.035, f: 3.42, b: CAB.back, rf: 0.3, rb: 0.05, bow: 0.05 },
  { y: 0.68, w: 1.05, f: CAB.front, b: CAB.back, rf: 0.3, rb: 0.05, bow: 0.06 },
  { y: 1.36, w: 1.055, f: 3.43, b: CAB.back, rf: 0.31, rb: 0.05, bow: 0.06 },
  { y: 1.42, w: 1.04, f: 3.41, b: CAB.back, rf: 0.31, rb: 0.05, bow: 0.06 },
  { y: 2.2, w: 0.985, f: 3.16, b: CAB.back, rf: 0.32, rb: 0.06, bow: 0.06 },
  { y: 2.32, w: 0.965, f: 3.09, b: CAB.back + 0.01, rf: 0.32, rb: 0.07, bow: 0.05 },
  { y: 2.42, w: 0.92, f: 3.0, b: CAB.back + 0.03, rf: 0.32, rb: 0.1, bow: 0.04 },
  { y: 2.49, w: 0.84, f: 2.88, b: CAB.back + 0.08, rf: 0.3, rb: 0.14, bow: 0.02 },
  { y: 2.525, w: 0.74, f: 2.74, b: CAB.back + 0.16, rf: 0.28, rb: 0.16, bow: 0 },
];

const boxRings: readonly BodyRing[] = [
  { y: BOX.floor, w: 1.15, f: BOX.front, b: BOX.back, rf: 0.05, rb: 0.05 },
  { y: 3.2, w: 1.15, f: BOX.front, b: BOX.back, rf: 0.05, rb: 0.05 },
  { y: 3.235, w: 1.143, f: BOX.front - 0.007, b: BOX.back + 0.007, rf: 0.05, rb: 0.05 },
  { y: 3.265, w: 1.12, f: BOX.front - 0.03, b: BOX.back + 0.03, rf: 0.05, rb: 0.05 },
  { y: 3.28, w: 1.08, f: BOX.front - 0.07, b: BOX.back + 0.07, rf: 0.05, rb: 0.05 },
];

const RUBBER = '#15191a';
const FRAME = '#22282a';
const LINING = '#3a4543';
const HIDE = '#5a3a28';

const lens = (
  b: PlotGeometry,
  x: number,
  y: number,
  z: number,
  r: number,
  colour: string,
  behind = false
) =>
  b.add(
    turned(
      [
        [r, 0],
        [r * 0.94, r * 0.12],
        [r * 0.78, r * 0.22],
        [r * 0.5, r * 0.31],
        [r * 0.24, r * 0.345],
        [0.001, r * 0.35],
      ],
      20
    )
      .rotateY(behind ? Math.PI / 2 : -Math.PI / 2)
      .translate(x, y, z),
    colour
  );

function windows() {
  const skin = bodySkin(cabRings);
  const low = 1.5;
  const high = CAB.head - 0.02;
  const screen = skinOpening(skin, 1.62, 3.38, low, high, 0.09);
  const door = (side: -1 | 1) => {
    const ends = [skin.side(side, 1.94, low), skin.side(side, 3.02, low)].sort((a, b) => a - b);
    return skinOpening(skin, ends[0], ends[1], low, high, 0.08);
  };
  return { skin, screen, doors: [door(1), door(-1)] as const, low, high };
}

/** Enamelled panels, bright metal and lamps; and everything matt, in one shape each. */
function buildLorry() {
  const paint = new PlotGeometry();
  const matt = new PlotGeometry();
  const glass = new PlotGeometry();
  const { green, greenDeep, cream, gold, steel } = MILL_LIVERY;

  // ---- Cab ----
  const { skin, screen, doors } = windows();
  const arches = ([1, -1] as const).map((side) =>
    skinArch(skin, side, LORRY.frontAxleZ, LORRY.wheelRadius, 0.52, CAB.sill)
  );
  const openings: SkinOpening[] = [screen, ...doors];
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.sill, high: CAB.waist, arches }))
    paint.add(g, green);
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.waist, high: 2.525, openings }))
    paint.add(g, cream);
  paint.add(skinCap(skin, 2.525, 0.03), cream);
  // The gold line at the waist, and the drip rail over the doors.
  paint.add(skinBead(skin, skinLevel(-0.98, 5.98, CAB.waist), 0.034, 0.012), gold);
  paint.add(skinBead(skin, skinLevel(0.1, 4.9, 2.27), 0.03, 0.022), cream);
  for (const g of skinPanels(skin, {
    from: 0,
    to: 8,
    low: CAB.waist - 0.5,
    high: 2.4,
    openings,
    out: -0.045,
    inside: true,
  }))
    matt.add(g, LINING);
  for (const opening of openings) {
    paint.add(openingReveal(skin, opening.loop, 0.045), greenDeep);
    matt.add(skinBead(skin, opening.loop, 0.055, 0.016, { closed: true }), RUBBER);
  }
  // Wheel arches: a rolled lip, and a dark box behind it.
  for (const arch of arches) {
    paint.add(skinBead(skin, arch.loop, 0.05, 0.03), greenDeep);
    archWell(skin, arch, 0.72).forEach((g) => matt.add(g, RUBBER));
  }
  matt.add(skinCap(skin, CAB.sill + 0.01, 0, true), FRAME);
  // Doors: shut lines, handles and hinges.
  for (const side of [-1, 1] as const) {
    const u = (z: number, y: number) => skin.side(side, z, y);
    for (const z of [1.86, 3.08]) {
      const from = z > 2 ? 1.02 : 0.62;
      const line = Array.from({ length: 25 }, (_, i): SkinPoint => {
        const y = from + ((CAB.head + 0.03 - from) * i) / 24;
        return [u(z, y), y];
      });
      matt.add(skinBead(skin, line, 0.012, 0.007), RUBBER);
    }
    paint.box([0.03, 0.03, 0.17], [side * 1.075, 1.3, 1.99], steel);
    matt.box([0.02, 0.06, 0.2], [side * 1.056, 1.3, 1.99], RUBBER);
    // The step behind the front wheel, and its tread.
    paint.box([0.2, 0.05, 0.3], [side * 0.98, 0.47, 1.86], greenDeep);
    matt.box([0.17, 0.012, 0.26], [side * 0.985, 0.5, 1.86], steel);
    // Mirror on two stays.
    const m = side * 1.17;
    matt.beam([side * 0.99, 2.12, 3.02], [m, 2.08, 3.13], 0.022, RUBBER);
    matt.beam([side * 1.03, 1.62, 3.06], [m, 1.72, 3.13], 0.022, RUBBER);
    matt.rolled([0.19, 0.4, 0.06], [m, 1.9, 3.14], RUBBER, 0.025);
    paint.box([0.15, 0.34, 0.006], [m, 1.9, 3.107], '#9fb3ba');
  }

  // ---- Face ----
  const face = CAB.front + 0.082;
  matt.rolled([1.02, 0.4, 0.09], [0, 0.99, face - 0.048], RUBBER, 0.02);
  for (let i = 0; i < 6; i += 1)
    paint.rolled([0.97, 0.026, 0.035], [0, 0.83 + i * 0.062, face - 0.002], steel, 0.01, 0.3);
  paint.rolled([1.06, 0.036, 0.05], [0, 1.2, face - 0.008], gold, 0.014);
  paint.rolled([1.06, 0.03, 0.05], [0, 0.785, face - 0.008], steel, 0.012);
  // A round boss on the grille, where a mark can go.
  for (const [r, z, colour] of [
    [0.125, 0.016, gold],
    [0.108, 0.026, green],
  ] as const)
    paint.add(
      turned(
        [
          [r, -0.02],
          [r, z],
          [r * 0.94, z + 0.01],
          [0.001, z + 0.012],
        ],
        28
      )
        .rotateY(-Math.PI / 2)
        .translate(0, 0.99, face + 0.01),
      colour
    );
  for (const side of [-1, 1]) {
    // Round lamps in bright rings, set in the rounded corners.
    const lampAt: [number, number, number] = [side * 0.72, 0.96, CAB.front - 0.01];
    paint.add(
      turned(
        [
          [0.145, -0.06],
          [0.152, 0.0],
          [0.142, 0.03],
          [0.118, 0.034],
          [0.108, 0.01],
        ],
        28
      )
        .rotateY(-Math.PI / 2)
        .translate(...lampAt),
      steel
    );
    paint.add(lampBowl(0.112).translate(lampAt[0], lampAt[1], lampAt[2] + 0.012), '#b9c2c4');
    paint.add(
      new THREE.SphereGeometry(0.03, 10, 8).translate(lampAt[0], lampAt[1], lampAt[2] - 0.012),
      '#fff2c8'
    );
    lens(glass, lampAt[0], lampAt[1], lampAt[2] + 0.012, 0.112, '#ffffff');
    lens(paint, side * 0.72, 1.24, CAB.front + 0.012, 0.042, '#e28a1c');
  }
  // The bumper wraps the corners and ends at the arches.
  const bumper = skinLevel(1.0, 4.0, 0.55);
  paint.add(skinBead(skin, bumper, 0.2, 0.075), cream);
  matt.add(
    skinBead(
      skin,
      bumper.map(([u]): SkinPoint => [u, 0.555]),
      0.05,
      0.092
    ),
    RUBBER
  );
  paint.box([0.5, 0.11, 0.012], [0, 0.66, face + 0.005], '#e9e6d8');
  matt.box([0.52, 0.13, 0.012], [0, 0.66, face], RUBBER);
  // Wipers rest along the foot of the screen.
  for (const x of [-0.62, 0.08]) {
    const y = 1.51;
    const foot = skin.at(skin.front(x, y), y, 0.03);
    const tip = skin.at(skin.front(x + 0.5, y + 0.05), y + 0.05, 0.026);
    matt.beam([foot.x, foot.y, foot.z], [tip.x, tip.y, tip.z], 0.014, RUBBER);
  }

  // ---- Inside the cab ----
  matt.box([1.94, 0.04, 1.5], [0, 0.95, 2.5], '#2c3230');
  matt.box([1.8, 0.24, 0.3], [0, 1.36, 3.12], '#2b3634');
  matt.rolled([1.8, 0.06, 0.4], [0, 1.47, 3.1], '#394643', 0.025);
  for (const [x, width] of [
    [0.5, 0.5],
    [-0.4, 0.84],
  ] as const) {
    matt.rolled([width, 0.14, 0.48], [x, 1.05, 2.18], HIDE, 0.05);
    matt.rolled([width, 0.66, 0.12], [x, 1.42, 1.9], HIDE, 0.05);
    matt.box([width * 0.8, 0.12, 0.34], [x, 0.97, 2.18], '#20282a');
  }
  for (const x of [0.5, -0.2, -0.6]) matt.rolled([0.26, 0.16, 0.09], [x, 1.85, 1.9], HIDE, 0.035);
  const { wheel, tilt, radius } = LORRY_DRIVER;
  matt.add(new THREE.TorusGeometry(radius, 0.015, 8, 28).rotateX(tilt).translate(...wheel), RUBBER);
  matt.beam([wheel[0], wheel[1], wheel[2]], [wheel[0], 1.2, 3.02], 0.05, RUBBER);

  // ---- Box body ----
  const box = bodySkin(boxRings);
  const band = 1.55;
  for (const g of skinPanels(box, { from: 0, to: 8, low: BOX.floor, high: band }))
    paint.add(g, green);
  for (const g of skinPanels(box, { from: 0, to: 8, low: band, high: 3.28 })) paint.add(g, cream);
  paint.add(skinCap(box, 3.28, 0.02), '#e6dec4');
  matt.add(skinCap(box, BOX.floor, 0, true), FRAME);
  paint.add(skinBead(box, skinLevel(0, 8, band), 0.04, 0.012, { closed: false }), gold);
  paint.add(skinBead(box, skinLevel(0, 8, BOX.floor + 0.03), 0.07, 0.02), steel);
  paint.add(skinBead(box, skinLevel(0, 8, 3.17), 0.06, 0.018), steel);
  for (const u of [0.5, 0.5 + 1, 3.5, 4.5, 5.5, 7.5]) {
    if (u === 0.5 || u === 4.5) continue;
    paint.add(
      skinBead(
        box,
        [
          [u, BOX.floor],
          [u, 2],
          [u, 3.2],
        ],
        0.09,
        0.012
      ),
      steel
    );
  }
  // A raised frame round each side's clear panel.
  const { minZ, maxZ, minY, maxY } = LORRY_SIDE_PANEL;
  for (const side of [-1, 1] as const) {
    const pane = skinOpening(
      box,
      ...([box.side(side, minZ, 2), box.side(side, maxZ, 2)].sort((a, b) => a - b) as [
        number,
        number,
      ]),
      minY,
      maxY,
      0.12
    );
    paint.add(skinBead(box, pane.loop, 0.028, 0.01, { closed: true }), gold);
  }
  // Rear doors: the seam, hinges and two locking bars with handles.
  const rear = BOX.back - 0.004;
  matt.box([0.012, 2.1, 0.012], [0, 2.1, rear], RUBBER);
  for (const side of [-1, 1]) {
    for (const x of [0.16, 0.72]) {
      paint.box([0.028, 2.08, 0.028], [side * x, 2.1, rear - 0.03], steel);
      for (const y of [1.12, 3.08])
        paint.box([0.07, 0.07, 0.05], [side * x, y, rear - 0.02], steel);
      paint.box([0.2, 0.036, 0.02], [side * (x + 0.08), 1.78, rear - 0.055], steel);
    }
    for (const y of [1.25, 1.95, 2.65, 3.02])
      paint.box([0.12, 0.05, 0.03], [side * 1.08, y, rear - 0.012], steel);
    // Tail lamps under the floor, in one dark housing.
    matt.rolled([0.42, 0.14, 0.07], [side * 0.86, 0.8, BOX.back + 0.03], RUBBER, 0.02);
    lens(paint, side * 0.98, 0.8, BOX.back - 0.006, 0.052, '#b3221d', true);
    lens(paint, side * 0.85, 0.8, BOX.back - 0.006, 0.052, '#d9821a', true);
    lens(paint, side * 0.73, 0.8, BOX.back - 0.006, 0.042, '#eceade', true);
    // Marker lamps at the top corners.
    paint.box([0.09, 0.035, 0.03], [side * 0.95, 3.24, BOX.front], '#e28a1c');
  }
  paint.box([0.46, 0.11, 0.012], [0, 0.8, BOX.back - 0.01], '#e2c23c');
  matt.box([0.48, 0.13, 0.012], [0, 0.8, BOX.back - 0.002], RUBBER);

  // ---- Chassis ----
  for (const side of [-1, 1]) {
    matt.box([0.09, 0.2, 5.6], [side * 0.42, 0.8, -0.55], FRAME);
    for (const z of [-2.8, -0.9, 0.4]) matt.box([0.62, 0.08, 0.08], [side * 0.72, 0.93, z], FRAME);
    // Rear mudguards: a rolled sheet over each pair of tyres, and a flap.
    const sheet = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * Math.PI;
      return [
        LORRY.wheelRadius + 0.5 * Math.sin(a) - 0.005,
        LORRY.rearAxleZ + 0.5 * Math.cos(a),
      ] as const;
    });
    const edge = (x: number) => sheet.map(([y, z]) => new THREE.Vector3(x, y, z));
    matt.add(strip(edge(side * 1.13), edge(side * 0.62)), FRAME);
    matt.add(strip(edge(side * 0.62), edge(side * 1.13)), RUBBER);
    matt.box([0.46, 0.34, 0.016], [side * 0.88, 0.36, LORRY.rearAxleZ - 0.56], RUBBER);
    matt.beam(
      [side * 0.7, 0.8, LORRY.rearAxleZ - 0.56],
      [side * 0.42, 0.8, LORRY.rearAxleZ - 0.56],
      0.03,
      FRAME
    );
  }
  // Side guards between the axles, the fuel tank and the battery box.
  for (const side of [-1, 1]) {
    for (const y of [0.58, 0.82]) paint.box([0.03, 0.1, 2.0], [side * 1.08, y, 0.28], steel);
    for (const z of [-0.5, 0.35, 1.1]) matt.box([0.05, 0.44, 0.05], [side * 1.05, 0.76, z], FRAME);
  }
  paint.add(
    turned(
      [
        [0.001, -0.42],
        [0.2, -0.42],
        [0.235, -0.38],
        [0.235, 0.38],
        [0.2, 0.42],
        [0.001, 0.42],
      ],
      20
    )
      .rotateY(Math.PI / 2)
      .translate(0.74, 0.66, 0.35),
    steel
  );
  matt.box([0.4, 0.34, 0.5], [-0.76, 0.66, 0.5], FRAME);
  matt.add(
    turned(
      [
        [0.09, -1.55],
        [0.09, 1.55],
      ],
      10
    )
      .translate(0, LORRY.wheelRadius, 0)
      .scale(0.55, 1, 1)
      .translate(0, 0, LORRY.rearAxleZ),
    FRAME
  );
  matt.rolled([1.9, 0.12, 0.08], [0, 0.6, BOX.back + 0.06], FRAME, 0.02);
  for (const x of [-0.5, 0.5]) matt.box([0.07, 0.3, 0.07], [x, 0.74, BOX.back + 0.1], FRAME);

  // ---- Glass, a hair inside its rubber ----
  for (const opening of openings)
    glass.add(
      skinPatch(skin, {
        from: opening.from,
        to: opening.to,
        low: opening.bottom,
        high: opening.top,
        columns: opening.columns,
        out: -0.012,
      }),
      '#ffffff'
    );
  return {
    paint: paint.finish({ keepIndices: true }),
    matt: matt.finish({ keepIndices: true }),
    glass: glass.finish({ keepIndices: true }),
  };
}

/** One wheel, hub to +x; the lorry has six, turned round for the other side. */
function buildWheel() {
  const parts = wheelParts(LORRY.wheelRadius, LORRY.wheelWidth, 28);
  const wheel = new PlotGeometry();
  parts.tyre.forEach((g) => wheel.add(g, '#16191a'));
  parts.disc.forEach((g) => wheel.add(g, MILL_LIVERY.cream));
  parts.bright.forEach((g) => wheel.add(g, MILL_LIVERY.steel));
  return wheel.finish({ keepIndices: true });
}

/** Where the six wheels stand: [x, z, faces +x]. */
export const LORRY_WHEELS: readonly (readonly [x: number, z: number, side: -1 | 1])[] = (
  [1, -1] as const
).flatMap((side) => [
  [side * LORRY.frontTrack, LORRY.frontAxleZ, side] as const,
  [side * LORRY.rearTrack, LORRY.rearAxleZ, side] as const,
  [side * (LORRY.rearTrack - 0.28), LORRY.rearAxleZ, side] as const,
]);

/** The lorry from across the yard, wheels and all, in one plain shape. */
function buildFarLorry() {
  const b = new PlotGeometry();
  const { green, cream, steel } = MILL_LIVERY;
  const { skin, screen, doors } = windows();
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.sill, high: CAB.waist }))
    b.add(g, green);
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.waist, high: 2.525 }))
    b.add(g, cream);
  b.add(skinCap(skin, 2.525, 0.03), cream);
  for (const pane of [screen, ...doors])
    b.add(
      skinPatch(skin, {
        from: pane.from,
        to: pane.to,
        low: pane.bottom,
        high: pane.top,
        out: 0.012,
      }),
      '#2b3a40'
    );
  b.box([1.02, 0.4, 0.05], [0, 0.99, CAB.front + 0.05], '#3b4445');
  for (const side of [-1, 1]) {
    b.box([0.24, 0.24, 0.06], [side * 0.72, 0.96, CAB.front], '#e6e4d8');
    b.box([0.19, 0.4, 0.06], [side * 1.17, 1.9, 3.14], RUBBER);
  }
  b.box([2.08, 0.18, 0.1], [0, 0.55, CAB.front], cream);
  const long = BOX.front - BOX.back;
  const middle = (BOX.front + BOX.back) / 2;
  b.box([2.3, 0.57, long], [0, BOX.floor + 0.285, middle], green);
  b.box([2.3, 1.73, long], [0, 2.415, middle], cream);
  b.box([2.33, 0.05, long + 0.03], [0, 1.55, middle], MILL_LIVERY.gold);
  b.box([2.34, 0.06, long + 0.04], [0, 3.17, middle], steel);
  b.box([1.0, 0.3, long], [0, 0.82, middle], FRAME);
  for (const z of [LORRY.frontAxleZ, LORRY.rearAxleZ])
    for (const side of [-1, 1])
      for (const [r, x, colour] of [
        [LORRY.wheelRadius, side * LORRY.rearTrack - side * 0.1, '#1b1e1f'],
        [LORRY.wheelRadius * 0.55, side * LORRY.rearTrack - side * 0.09, '#cfc8b2'],
      ] as const)
        b.add(
          new THREE.CylinderGeometry(r, r, 0.3, 14)
            .rotateZ(Math.PI / 2)
            .translate(x, LORRY.wheelRadius, z),
          colour
        );
  return b.finish({ keepIndices: true });
}

/** Lamp glass that lights: the two headlamps ahead, or the two white lamps behind. */
function buildLampGlass(ahead: boolean) {
  const b = new PlotGeometry();
  for (const side of [-1, 1])
    if (ahead) lens(b, side * 0.72, 0.96, CAB.front + 0.004, 0.114, '#ffffff');
    else
      b.add(
        new THREE.CircleGeometry(0.046, 16)
          .rotateY(Math.PI)
          .translate(side * 0.73, 0.8, BOX.back - 0.03),
        '#ffffff'
      );
  return b.finish({ keepIndices: true });
}

let far: THREE.BufferGeometry | null = null;
const lampGlass: Partial<Record<'ahead' | 'behind', THREE.BufferGeometry>> = {};
export const millLorryFar = () => (far ??= buildFarLorry());
export const millLorryLamps = (end: 'ahead' | 'behind') =>
  (lampGlass[end] ??= buildLampGlass(end === 'ahead'));

let body: ReturnType<typeof buildLorry> | null = null;
let wheel: THREE.BufferGeometry | null = null;
/** Shared; never dispose. */
export const millLorryBody = () => (body ??= buildLorry());
export const millLorryWheel = () => (wheel ??= buildWheel());
