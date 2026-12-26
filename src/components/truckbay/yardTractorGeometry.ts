/**
 * THE YARD TRACTOR (art entry D5): a low terminal tractor in the mill's
 * colours, with one seat, big windows and a plate that lifts trailers.
 *
 * Its own metres: origin on the ground under the drive axle, nose towards +z.
 * The cab stands on the driver's side (-x) with the engine beside it, as on
 * any such machine, so the driver sees straight back along the trailer. The
 * tail behind the drive wheels is under half a metre high, because it goes in
 * beneath a trailer whose bed is lower than its own tyres; `yardShunt.ts` has
 * the running gear's numbers.
 *
 * Shapes only, each built once and shared; never dispose. `YARD_TRACTOR_BADGE`
 * is the clear panel on the bonnet's side for the mill's mark.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bodySkin,
  openingReveal,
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
import type { DrivingStation } from '../scenery/DrivingSeat';
import { YARD_TRACTOR } from './yardShunt';

const { wheelbase, wheelRadius, hitch } = YARD_TRACTOR;
const HALF_PI = Math.PI / 2;

/** The cab's middle line. */
const CAB_X = -0.52;
const CAB = { back: 0.82, front: 2.5, sill: 0.98, waist: 1.56, head: 2.62, roof: 2.86 } as const;
const cabRings: readonly BodyRing[] = [
  { y: CAB.sill, w: 0.6, f: 2.46, b: CAB.back, rf: 0.16, rb: 0.08, bow: 0.03 },
  { y: 1.04, w: 0.625, f: CAB.front, b: CAB.back - 0.02, rf: 0.17, rb: 0.09, bow: 0.04 },
  { y: 1.5, w: 0.63, f: CAB.front, b: CAB.back - 0.02, rf: 0.17, rb: 0.09, bow: 0.04 },
  { y: CAB.waist, w: 0.622, f: 2.48, b: CAB.back - 0.015, rf: 0.17, rb: 0.09, bow: 0.04 },
  { y: CAB.head, w: 0.585, f: 2.24, b: CAB.back + 0.01, rf: 0.18, rb: 0.1, bow: 0.04 },
  { y: 2.7, w: 0.6, f: 2.27, b: CAB.back - 0.01, rf: 0.18, rb: 0.1, bow: 0.03 },
  { y: 2.78, w: 0.585, f: 2.24, b: CAB.back + 0.01, rf: 0.19, rb: 0.12, bow: 0.02 },
  { y: 2.83, w: 0.53, f: 2.15, b: CAB.back + 0.07, rf: 0.2, rb: 0.14, bow: 0 },
];

export const YARD_TRACTOR_DRIVER: DrivingStation = {
  seat: [CAB_X, 1.5, 1.36],
  scale: 0.94,
  wheel: [CAB_X, 1.76, 1.86],
  tilt: 0.6,
  radius: 0.19,
  tube: 0.014,
};

/** The bonnet's outer side, clear of its louvres: a flat panel facing +x. */
export const YARD_TRACTOR_BADGE = { x: 1.156, y: 1.2, z: 1.56, width: 0.74, height: 0.36 } as const;
/** The headlamps' rims: how far ahead of the drive axle they stand. */
export const LAMP_Z = 3.41;
/** The middle of the beacon's lens. */
export const YARD_TRACTOR_BEACON = [CAB_X + 0.3, 2.94, 1.08] as const;

const RUBBER = '#15181a';
const FRAME = '#262c2f';
const DARK = '#1a1f21';
const LINING = '#39423f';
const HIDE = '#4b3b30';
const SAFETY = '#d79c14';
/** Galvanised and brushed metal on a machine that works outdoors. */
const steel = '#8b9593';
/** The wheels' cream, never quite clean. */
const RIM = '#cfc4a4';

/** Air, air and light: where each hangs on the rail behind the cab. */
const LINES = [
  [-0.74, '#b3281f'],
  [-0.5, '#d6a21c'],
  [-0.26, '#22282a'],
] as const;
/** Where the lines leave the rail for a trailer's nose. */
export const YARD_TRACTOR_LINES = { x: -0.5, y: 1.5, z: 0.2 } as const;

const lens = (b: PlotGeometry, at: readonly [number, number, number], r: number, colour: string) =>
  b.add(
    turned(
      [
        [r, -0.01],
        [r, 0],
        [r * 0.8, r * 0.16],
        [r * 0.4, r * 0.26],
        [0.001, r * 0.28],
      ],
      18
    )
      .rotateY(-HALF_PI)
      .translate(...at),
    colour
  );

/** A bent sheet between two edges, shaded as one curve; it faces as `strip` does. */
function bentSheet(a: readonly THREE.Vector3[], b: readonly THREE.Vector3[]): THREE.BufferGeometry {
  const sheet = new THREE.BufferGeometry().setFromPoints(a.flatMap((p, i) => [p, b[i]]));
  const uv = new Float32Array(a.length * 4);
  sheet.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  sheet.setIndex(
    a.slice(1).flatMap((_, i) => {
      const at = i * 2;
      return [at, at + 1, at + 2, at + 1, at + 3, at + 2];
    })
  );
  sheet.computeVertexNormals();
  return sheet;
}

function build() {
  const paint = new PlotGeometry();
  const matt = new PlotGeometry();
  const { green, greenDeep, cream, gold } = MILL_LIVERY;
  const cab = (geometry: THREE.BufferGeometry) => geometry.translate(CAB_X, 0, 0);

  // ---- Cab: one skin with real windows on all four sides ----
  const skin = bodySkin(cabRings);
  const low = 1.62;
  const high = CAB.head - 0.03;
  const side = (s: -1 | 1) => {
    const ends = [skin.side(s, 1.02, low), skin.side(s, 2.25, low)].sort((a, b) => a - b);
    return skinOpening(skin, ends[0], ends[1], low, high, 0.07);
  };
  const screen = skinOpening(skin, 1.46, 3.54, low, high, 0.08);
  const rear = skinOpening(skin, 6.02, 6.98, low, high, 0.06);
  const openings = [screen, side(1), side(-1), rear];
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.sill, high: CAB.waist }))
    paint.add(cab(g), green);
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.waist, high: 2.83, openings }))
    paint.add(cab(g), cream);
  paint.add(cab(skinCap(skin, 2.83, 0.03)), cream);
  paint.add(cab(skinBead(skin, skinLevel(0, 8, CAB.waist), 0.03, 0.011)), gold);
  for (const g of skinPanels(skin, {
    from: 0,
    to: 8,
    low: CAB.sill + 0.02,
    high: 2.7,
    openings,
    out: -0.04,
    inside: true,
  }))
    matt.add(cab(g), LINING);
  for (const opening of openings) {
    paint.add(cab(openingReveal(skin, opening.loop, 0.04)), greenDeep);
    matt.add(cab(skinBead(skin, opening.loop, 0.05, 0.014, { closed: true })), RUBBER);
  }
  matt.add(cab(skinCap(skin, CAB.sill + 0.005, 0, true)), DARK);
  // The driver's door: shut lines, a handle and a grab rail.
  const doorU = (z: number, y: number) => skin.side(-1, z, y);
  for (const z of [0.95, 2.22]) {
    const line = Array.from({ length: 17 }, (_, i): SkinPoint => {
      const y = 1.03 + (i / 16) * 1.62;
      return [doorU(z, y), y];
    });
    matt.add(cab(skinBead(skin, line, 0.011, 0.006)), RUBBER);
  }
  paint.box([0.026, 0.028, 0.15], [CAB_X - 0.642, 1.46, 1.08], steel);
  matt.beam([CAB_X - 0.67, 1.12, 0.87], [CAB_X - 0.66, 2.1, 0.87], 0.026, SAFETY);
  for (const y of [1.14, 2.08]) matt.box([0.07, 0.022, 0.022], [CAB_X - 0.64, y, 0.87], SAFETY);
  // Mirrors on arms, both sides; the far one stands out past the bonnet.
  for (const [root, out] of [
    [CAB_X - 0.6, -1.36],
    [CAB_X + 0.6, 0.42],
  ] as const) {
    matt.beam([root, 2.42, 2.2], [out, 2.36, 2.34], 0.022, RUBBER);
    matt.beam([root, 1.78, 2.34], [out, 1.86, 2.36], 0.022, RUBBER);
    matt.rolled([0.17, 0.42, 0.055], [out, 2.1, 2.36], RUBBER, 0.022);
    paint.box([0.135, 0.36, 0.005], [out, 2.1, 2.33], '#a6bac1');
  }
  // Two wipers at rest and a sun visor's lip.
  for (const x of [-0.34, 0.14]) {
    const foot = skin.at(skin.front(x, 1.635), 1.635, 0.024);
    const tip = skin.at(skin.front(x + 0.36, 1.67), 1.67, 0.022);
    matt.beam([foot.x + CAB_X, foot.y, foot.z], [tip.x + CAB_X, tip.y, tip.z], 0.013, RUBBER);
  }

  // ---- Inside: floor, seat, dash, wheel, lever ----
  matt.box([1.12, 0.03, 1.5], [CAB_X, 1.03, 1.65], '#2a302e');
  const [sx, sy, sz] = YARD_TRACTOR_DRIVER.seat;
  matt.box([0.3, 0.3, 0.3], [sx, 1.2, sz], '#20272a');
  matt.rolled([0.5, 0.13, 0.48], [sx, sy - 0.065, sz], HIDE, 0.05);
  matt.rolled([0.48, 0.64, 0.12], [sx, sy + 0.34, sz - 0.29], HIDE, 0.05);
  matt.rolled([0.25, 0.17, 0.09], [sx, sy + 0.79, sz - 0.31], HIDE, 0.035);
  matt.rolled([1.06, 0.13, 0.26], [CAB_X, 1.56, 2.24], '#39443f', 0.04);
  matt.box([1.02, 0.44, 0.1], [CAB_X, 1.3, 2.33], '#2b3432');
  matt.rolled([0.34, 0.11, 0.05], [CAB_X, 1.64, 2.12], DARK, 0.02);
  for (const x of [-0.09, 0.03, 0.12])
    paint.add(
      new THREE.CircleGeometry(0.032, 14).rotateY(Math.PI).translate(CAB_X + x, 1.65, 2.093),
      '#d8d3bf'
    );
  const { wheel, tilt, radius } = YARD_TRACTOR_DRIVER;
  matt.add(new THREE.TorusGeometry(radius, 0.014, 6, 24).rotateX(tilt).translate(...wheel), RUBBER);
  matt.beam([...wheel], [wheel[0], 1.42, 2.2], 0.045, RUBBER);
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3])
    matt.beam(
      [...wheel],
      [
        wheel[0] + radius * Math.sin(a),
        wheel[1] + radius * Math.cos(a) * Math.cos(tilt),
        wheel[2] + radius * Math.cos(a) * Math.sin(tilt),
      ],
      0.02,
      RUBBER
    );
  // The lever that lifts the plate, by the driver's left hand.
  matt.box([0.13, 0.34, 0.42], [CAB_X + 0.42, 1.36, 1.5], '#2a3230');
  matt.beam([CAB_X + 0.42, 1.52, 1.52], [CAB_X + 0.41, 1.7, 1.55], 0.016, steel);
  matt.round([CAB_X + 0.41, 1.72, 1.553], [0.03, 0.03, 0.03], '#a3201b');

  // ---- Bonnet: beside the cab, sloping to the grille ----
  const hood: readonly BodyRing[] = [
    { y: 0.86, w: 0.5, f: 3.36, b: 0.92, rf: 0.12, rb: 0.05, bow: 0.02 },
    { y: 1.3, w: 0.5, f: 3.36, b: 0.92, rf: 0.12, rb: 0.05, bow: 0.02 },
    { y: 1.44, w: 0.49, f: 3.31, b: 0.93, rf: 0.13, rb: 0.06, bow: 0.02 },
    { y: 1.51, w: 0.45, f: 3.2, b: 0.97, rf: 0.14, rb: 0.08, bow: 0.01 },
  ];
  const hoodX = 0.645;
  const bonnet = bodySkin(hood);
  const lay = (g: THREE.BufferGeometry) => g.translate(hoodX, 0, 0);
  for (const g of skinPanels(bonnet, { from: 0, to: 8, low: 0.86, high: 1.51 }))
    paint.add(lay(g), green);
  paint.add(lay(skinCap(bonnet, 1.51, 0.02)), green);
  paint.add(lay(skinBead(bonnet, skinLevel(0, 8, 1.4), 0.026, 0.009)), gold);
  // Louvres along the outer side, and shut lines round the lid.
  for (let i = 0; i < 9; i += 1)
    matt.box([0.012, 0.2, 0.026], [hoodX + 0.5, 1.13, 2.3 + i * 0.066], DARK);
  matt.add(lay(skinBead(bonnet, skinLevel(0.02, 7.98, 1.02), 0.012, 0.005)), RUBBER);
  for (const z of [1.1, 2.12]) matt.box([0.014, 0.07, 0.05], [hoodX + 0.505, 1.36, z], steel);
  // Exhaust stack in its perforated guard, with a rain flap; the air cleaner beside it.
  const stackAt = [0.34, 0.68] as const;
  const pipe = (r: number, y0: number, y1: number, x: number, z: number, n = 16) =>
    new THREE.CylinderGeometry(r, r, y1 - y0, n).translate(x, (y0 + y1) / 2, z);
  paint.add(pipe(0.05, 0.9, 2.98, ...stackAt), steel);
  matt.add(pipe(0.085, 1.2, 2.3, ...stackAt), '#5b6468');
  for (let i = 0; i < 9; i += 1)
    matt.add(
      new THREE.TorusGeometry(0.086, 0.007, 4, 14)
        .rotateX(HALF_PI)
        .translate(stackAt[0], 1.26 + i * 0.12, stackAt[1]),
      DARK
    );
  matt.add(
    new THREE.CylinderGeometry(0.056, 0.056, 0.012, 14)
      .rotateX(-0.5)
      .translate(stackAt[0], 3.0, stackAt[1] - 0.02),
    DARK
  );
  matt.add(pipe(0.15, 1.12, 1.72, 0.78, 0.68, 18), DARK);
  paint.add(pipe(0.156, 1.2, 1.24, 0.78, 0.68, 18), steel);
  paint.add(pipe(0.156, 1.6, 1.64, 0.78, 0.68, 18), steel);
  matt.add(pipe(0.1, 1.72, 1.84, 0.78, 0.68, 14), DARK);

  // ---- Face: grille, lamps, a bumper that can take a knock ----
  const grilleX = 0.5;
  matt.rolled([0.58, 0.42, 0.06], [grilleX, 1.12, 3.36], DARK, 0.02);
  for (let i = 0; i < 6; i += 1)
    paint.rolled([0.54, 0.024, 0.03], [grilleX, 0.96 + i * 0.066, 3.395], steel, 0.009, 0.3);
  // A low step deck before the cab, over the front axle, and the plate beneath it.
  paint.rolled([1.26, 0.13, 0.98], [CAB_X, 0.9, 2.88], green, 0.03);
  matt.box([1.1, 0.012, 0.8], [CAB_X, 0.972, 2.94], '#4a5356');
  paint.rolled([2.36, 0.34, 0.16], [0, 0.68, 3.42], cream, 0.04);
  for (let i = 0; i < 6; i += 1) {
    // Hazard bars, leaning, on the bumper's face.
    const x = -1.055 + i * 0.372;
    matt.add(
      strip(
        [
          [x - 0.02, 0.56, 3.503],
          [x + 0.12, 0.8, 3.503],
        ],
        [
          [x + 0.13, 0.56, 3.503],
          [x + 0.27, 0.8, 3.503],
        ]
      ),
      i % 2 ? DARK : SAFETY
    );
  }
  matt.rolled([2.4, 0.1, 0.1], [0, 0.5, 3.4], DARK, 0.03);
  for (const s of [-1, 1]) {
    const x = s * 0.96;
    matt.rolled([0.27, 0.27, 0.12], [x, 1.08, LAMP_Z - 0.045], DARK, 0.03);
    paint.add(
      turned(
        [
          [0.098, -0.02],
          [0.1, 0.02],
          [0.088, 0.028],
          [0.078, 0.006],
        ],
        20
      )
        .rotateY(-HALF_PI)
        .translate(x, 1.11, LAMP_Z),
      steel
    );
    lens(paint, [x, 1.11, LAMP_Z + 0.007], 0.08, '#f4f1e2');
    paint.box([0.17, 0.045, 0.02], [x, 0.978, LAMP_Z + 0.012], '#dd861b');
  }
  // The lamp bracket on the cab's side stands on the step deck.
  matt.box([0.06, 0.2, 0.06], [-0.96, 0.9, LAMP_Z - 0.05], FRAME);
  // Tow eye.
  matt.add(new THREE.TorusGeometry(0.055, 0.016, 7, 16).translate(-0.4, 0.6, 3.53), steel);

  // ---- Chassis ----
  for (const s of [-1, 1]) {
    matt.box([0.1, 0.2, 3.75], [s * 0.42, 0.72, 1.5], FRAME);
    // The frame drops behind the drive axle to pass beneath a trailer.
    matt.beam([s * 0.42, 0.74, -0.3], [s * 0.42, 0.29, -0.72], 0.12, FRAME);
    matt.box([0.1, 0.11, 1.98], [s * 0.42, 0.275, -1.68], FRAME);
  }
  for (const z of [-0.22, 0.85, 2.05]) matt.box([0.84, 0.12, 0.1], [0, 0.72, z], FRAME);
  for (const z of [-0.78, -2.58]) matt.box([0.86, 0.09, 0.1], [0, 0.275, z], FRAME);
  // Runners at the tail lead a trailer's nose up; hazard-painted ends.
  for (const s of [-1, 1]) {
    matt.beam([s * 0.42, 0.31, -2.3], [s * 0.42, 0.235, -2.7], 0.09, SAFETY);
    matt.box([0.16, 0.1, 0.05], [s * 0.62, 0.3, -2.62], DARK);
    paint.box([0.075, 0.07, 0.02], [s * 0.66, 0.3, -2.652], '#a81f1b');
  }
  // Axles, the drive's casing and shaft, springs.
  const across = (r: number, w: number, x: number, y: number, z: number, n = 12) =>
    new THREE.CylinderGeometry(r, r, w, n).rotateZ(HALF_PI).translate(x, y, z);
  matt.add(across(0.085, 1.5, 0, wheelRadius, 0), FRAME);
  matt.round([0, wheelRadius, 0], [0.23, 0.22, 0.24], FRAME);
  matt.add(across(0.07, 1.6, 0, wheelRadius, wheelbase), FRAME);
  matt.beam([0, 0.54, 0.2], [0.18, 0.72, 1.5], 0.07, '#51595c');
  for (const s of [-1, 1]) matt.box([0.08, 0.06, 1.05], [s * 0.52, 0.6, wheelbase], FRAME);
  // Mudguards over the drive wheels: a rolled sheet, its flap, and a bracket.
  for (const s of [-1, 1]) {
    const arc = Array.from({ length: 15 }, (_, i) => {
      const a = 0.12 + (i / 14) * (Math.PI - 0.5);
      return [wheelRadius + 0.6 * Math.sin(a), 0.6 * Math.cos(a)] as const;
    });
    const edge = (x: number, lift = 0) => arc.map(([y, z]) => new THREE.Vector3(x, y + lift, z));
    const [inner, outer] = [s * 0.56, s * 1.2];
    const [a, b] = s > 0 ? [outer, inner] : [inner, outer];
    paint.add(bentSheet(edge(b, 0.012), edge(a, 0.012)), green);
    matt.add(bentSheet(edge(a), edge(b)), RUBBER);
    matt.beam([s * 0.44, 0.78, 0], [s * 0.62, 1.1, 0], 0.05, FRAME);
    // Front guards hug the wheel under the step deck.
    const front = Array.from({ length: 9 }, (_, i) => {
      const t = 0.5 + (i / 8) * (Math.PI - 1);
      return [wheelRadius + 0.565 * Math.sin(t), wheelbase + 0.565 * Math.cos(t)] as const;
    });
    const line = (x: number, lift = 0) =>
      front.map(([y, z]) => new THREE.Vector3(x, Math.min(y, 1.02) + lift, z));
    const [fi, fo] = [s * 0.8, s * 1.23];
    const [p, q] = s > 0 ? [fo, fi] : [fi, fo];
    paint.add(bentSheet(line(q, 0.01), line(p, 0.01)), green);
    matt.add(bentSheet(line(p), line(q)), RUBBER);
  }
  // Fuel tank and steps under the driver's door; the battery box opposite.
  paint.add(
    turned(
      [
        [0.001, -0.36],
        [0.19, -0.36],
        [0.22, -0.32],
        [0.22, 0.32],
        [0.19, 0.36],
        [0.001, 0.36],
      ],
      20
    )
      .rotateY(HALF_PI)
      .translate(0.86, 0.58, 1.28),
    steel
  );
  for (const z of [1.08, 1.48])
    matt.add(new THREE.TorusGeometry(0.224, 0.012, 5, 20).translate(0.86, 0.58, z), DARK);
  for (const [y, x] of [
    [0.4, -1.0],
    [0.7, -0.98],
  ] as const) {
    matt.box([0.34, 0.035, 0.62], [x, y, 1.34], '#596367');
    for (const z of [1.03, 1.65]) matt.box([0.03, 0.44, 0.03], [x - 0.12, 0.66, z], FRAME);
  }
  matt.rolled([0.34, 0.3, 0.5], [-0.72, 0.62, 1.34], DARK, 0.03);

  // ---- Behind the cab: a walkway, the rail, and the trailer's air and light lines ----
  matt.box([1.5, 0.03, 0.62], [-0.1, 0.86, 0.5], '#4d5659');
  for (let i = 0; i < 9; i += 1)
    matt.box([1.46, 0.008, 0.016], [-0.1, 0.879, 0.26 + i * 0.06], '#737d80');
  // The rail's outer post stands on the mudguard, the inner one on the walkway.
  for (const [x, foot] of [
    [-0.98, 1.05],
    [0.1, 0.87],
  ] as const) {
    matt.beam([x, foot, 0.24], [x, 1.62, 0.24], 0.032, SAFETY);
    matt.box([0.09, 0.03, 0.09], [x, foot + 0.015, 0.24], SAFETY);
  }
  matt.beam([-0.98, 1.6, 0.24], [0.1, 1.6, 0.24], 0.032, SAFETY);
  matt.beam([-0.98, 1.26, 0.24], [0.1, 1.26, 0.24], 0.024, SAFETY);
  for (const [x] of LINES) matt.box([0.06, 0.06, 0.08], [x, 1.608, 0.28], '#596367');
  // On the roof: a work lamp each side facing the trailer, a horn, the beacon's foot.
  for (const x of [CAB_X - 0.42, CAB_X + 0.42]) {
    matt.rolled([0.17, 0.13, 0.09], [x, 2.92, 0.95], DARK, 0.025);
    paint.box([0.135, 0.095, 0.01], [x, 2.92, 0.902], '#eeece0');
  }
  const [bx, by, bz] = YARD_TRACTOR_BEACON;
  matt.add(new THREE.CylinderGeometry(0.07, 0.08, 0.05, 16).translate(bx, by - 0.075, bz), DARK);
  paint.add(
    turned(
      [
        [0.02, -0.16],
        [0.022, 0.06],
        [0.055, 0.14],
      ],
      14
    )
      .rotateY(-HALF_PI)
      .translate(CAB_X - 0.18, 2.9, 1.7),
    steel
  );

  // ---- Glass, a hair inside its rubber ----
  const glass = new PlotGeometry();
  for (const opening of openings)
    glass.add(
      cab(
        skinPatch(skin, {
          from: opening.from,
          to: opening.to,
          low: opening.bottom,
          high: opening.top,
          columns: opening.columns,
          out: -0.012,
        })
      ),
      '#ffffff'
    );
  return {
    paint: paint.finish({ keepIndices: true }),
    matt: matt.finish({ keepIndices: true }),
    glass: glass.finish({ keepIndices: true }),
  };
}

/** The lifting boom, from its hinge (its origin) back to under the plate. */
function buildBoom() {
  const g = new PlotGeometry();
  const reach = -(hitch - 0.78);
  for (const s of [-1, 1]) g.box([0.09, 0.09, -reach + 0.1], [s * 0.24, 0, reach / 2], '#3a4245');
  g.box([0.56, 0.08, 0.12], [0, 0, reach], '#3a4245');
  g.add(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 12).rotateZ(HALF_PI), '#70797c');
  // The ram that lifts it.
  g.add(
    new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10)
      .rotateX(HALF_PI - 0.12)
      .translate(0, 0.0, -0.35),
    '#b9c2c3'
  );
  return g.finish({ keepIndices: true });
}
/** Where the boom is hinged, tractor-local. */
export const YARD_TRACTOR_BOOM = { y: 0.28, z: -0.78, reach: hitch - 0.78 } as const;

/** The coupling plate, its origin at the jaw on its top face, the slot open to the tail. */
function buildPlate() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.46, 0.18);
  shape.quadraticCurveTo(-0.44, 0.42, -0.2, 0.46);
  shape.lineTo(0.2, 0.46);
  shape.quadraticCurveTo(0.44, 0.42, 0.46, 0.18);
  shape.lineTo(0.44, -0.3);
  shape.lineTo(0.3, -0.55);
  shape.lineTo(0.17, -0.55);
  shape.lineTo(0.055, -0.16);
  shape.absarc(0, 0, 0.06, -0.2, Math.PI + 0.2, false);
  shape.lineTo(-0.055, -0.16);
  shape.lineTo(-0.17, -0.55);
  shape.lineTo(-0.3, -0.55);
  shape.lineTo(-0.44, -0.3);
  shape.closePath();
  const g = new PlotGeometry();
  // Drawn in x and y; laid flat, y becomes forwards.
  g.add(
    new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false, curveSegments: 10 })
      .rotateX(HALF_PI)
      .scale(1, 1, 1),
    '#8b9294'
  );
  for (const s of [-1, 1]) g.box([0.05, 0.05, 0.3], [s * 0.33, -0.055, 0.02], '#3a4245');
  return g.finish();
}

/** The same lines hung up on the rail, from its brackets (its origin) down. */
function buildStowedLines() {
  const g = new PlotGeometry();
  for (const [x, colour] of LINES) {
    const points = Array.from({ length: 73 }, (_, i) => {
      const t = i / 72;
      const a = t * 9 * Math.PI * 2;
      return new THREE.Vector3(
        x + 0.062 * Math.cos(a),
        -0.52 * t,
        0.062 * Math.sin(a) - 0.03 * Math.sin(Math.PI * t)
      );
    });
    g.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 76, 0.013, 4), colour);
  }
  return g.finish({ keepIndices: true });
}
/** Where the hung-up lines hang from, tractor-local. */
export const YARD_TRACTOR_STOWED = [0, 1.56, 0.31] as const;

/**
 * The lines run out to a trailer: a metre of them along +z from their place on
 * the rail, coiled and hanging, to be stretched to whatever the gap is.
 */
function buildLines() {
  const g = new PlotGeometry();
  for (const [x, colour] of LINES) {
    const points = Array.from({ length: 97 }, (_, i) => {
      const t = i / 96;
      const a = t * 12 * Math.PI * 2;
      const wind = 0.045 * Math.min(1, 8 * t, 8 * (1 - t));
      return new THREE.Vector3(
        // Run out backwards, so left and right change places.
        (YARD_TRACTOR_LINES.x - x) * (1 - 0.45 * t) + wind * Math.cos(a),
        wind * Math.sin(a) - 0.16 * Math.sin(Math.PI * t),
        t
      );
    });
    g.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 100, 0.013, 4), colour);
  }
  return g.finish({ keepIndices: true });
}

/** One wheel, hub to +x. */
function buildWheel() {
  const parts = wheelParts(wheelRadius, 0.29, 28);
  const wheel = new PlotGeometry();
  parts.tyre.forEach((g) => wheel.add(g, '#16191a'));
  parts.disc.forEach((g) => wheel.add(g, RIM));
  parts.bright.forEach((g) => wheel.add(g, steel));
  return wheel.finish({ keepIndices: true });
}

/** A seated figure of a few hundred triangles, for when the real driver is too far to draw. */
function buildStandIn() {
  const g = new PlotGeometry();
  const [x, y, z] = YARD_TRACTOR_DRIVER.seat;
  const vest = '#c8541c';
  g.rolled([0.4, 0.5, 0.24], [x, y + 0.29, z - 0.08], vest, 0.08);
  g.round([x, y + 0.72, z - 0.04], [0.1, 0.13, 0.115], '#a9765a');
  g.round([x, y + 0.79, z - 0.06], [0.115, 0.08, 0.13], '#3a2d26');
  for (const s of [-1, 1]) {
    g.beam([x + s * 0.23, y + 0.46, z - 0.06], [x + s * 0.24, y + 0.18, z + 0.1], 0.1, vest);
    g.beam([x + s * 0.24, y + 0.19, z + 0.1], [x + s * 0.15, y + 0.28, z + 0.44], 0.08, vest);
    g.beam([x + s * 0.1, y + 0.05, z - 0.05], [x + s * 0.12, y + 0.05, z + 0.4], 0.15, '#2d3a46');
  }
  return g.finish({ keepIndices: true });
}

/** The whole tractor in a few hundred triangles, for an eye across the yard or behind glass. */
function buildFar() {
  const g = new PlotGeometry();
  const { green, cream } = MILL_LIVERY;
  g.box([1.24, 0.58, 1.68], [CAB_X, 1.27, 1.66], green);
  g.box([1.14, 1.0, 1.44], [CAB_X, 2.1, 1.6], '#46565a');
  for (const x of [-0.56, 0.56])
    for (const z of [0.86, 2.3])
      g.beam([CAB_X + x, 1.56, z], [CAB_X + x, 2.62, z - 0.02], 0.1, cream);
  g.box([1.2, 0.2, 1.46], [CAB_X, 2.71, 1.52], cream);
  g.box([1.0, 0.65, 2.42], [0.645, 1.185, 2.14], green);
  g.box([0.58, 0.42, 0.06], [0.5, 1.12, 3.37], DARK);
  g.box([1.26, 0.13, 0.98], [CAB_X, 0.9, 2.88], green);
  g.box([2.36, 0.34, 0.16], [0, 0.68, 3.42], cream);
  g.box([0.12, 1.9, 0.12], [0.34, 2.03, 0.68], '#5b6468');
  g.box([0.28, 0.7, 0.28], [0.78, 1.47, 0.68], DARK);
  g.box([0.95, 0.2, 3.75], [0, 0.72, 1.5], FRAME);
  g.box([0.95, 0.11, 2.2], [0, 0.29, -1.6], FRAME);
  for (const s of [-1, 1]) {
    g.box([0.64, 0.06, 0.9], [s * 0.88, 1.1, 0], green);
    g.box([0.42, 0.06, 0.8], [s * 1.02, 1.04, wheelbase], green);
    for (const [x, w, z] of [
      [0.9, 0.62, 0],
      [1.03, 0.29, wheelbase],
    ] as const) {
      const wheel = (r: number, wide: number, colour: string) =>
        g.add(
          new THREE.CylinderGeometry(r, r, wide, 12)
            .rotateZ(HALF_PI)
            .translate(s * x, wheelRadius, z),
          colour
        );
      wheel(wheelRadius, w, '#16191a');
      wheel(0.29, w + 0.02, RIM);
    }
  }
  return g.finish({ keepIndices: true });
}

const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};
export const yardTractorBody = once(build);
export const yardTractorBoom = once(buildBoom);
export const yardTractorPlate = once(buildPlate);
export const yardTractorWheel = once(buildWheel);
export const yardTractorLines = once(buildLines);
export const yardTractorStowedLines = once(buildStowedLines);
export const yardDriverStandIn = once(buildStandIn);
export const yardTractorFar = once(buildFar);

/** The six wheels: [x, z, which way its hub faces, whether it steers]. */
export const YARD_TRACTOR_WHEELS = [
  [1.03, wheelbase, 1, true],
  [-1.03, wheelbase, -1, true],
  [1.06, 0, 1, false],
  [0.745, 0, 1, false],
  [-1.06, 0, -1, false],
  [-0.745, 0, -1, false],
] as const;
