/**
 * THE HAULIERS' LORRY CAB (art entry D4): a cab-over sleeper with real windows.
 *
 * In the tractor's own metres, as `truckController.ts` has them: origin on the
 * ground between the rails, nose towards +z, steer axle at z 3.7 and drive axle
 * at 0.4. The body is one skin (`coachwork.ts`), so the seats, the wheel and the
 * driver are seen through glass; it keeps to the old cab's envelope (5.05 m
 * ahead, 1.3 m either side, the mirrors apart), which is what every clearance
 * in the yard was measured with.
 *
 * `tipper` is the grain lorry's cab (D6): the same cab with a bare roof and
 * nothing behind it, since that lorry's frame and body are its own.
 *
 * Geometry only: build once for each colour, keep.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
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
  type BodyRing,
  type SkinOpening,
  type SkinPoint,
} from '../../utils/coachwork';
import type { DrivingStation } from '../scenery/DrivingSeat';

export const LORRY_CAB = {
  front: 4.84,
  back: 1.56,
  sill: 0.5,
  waist: 1.9,
  top: 3.62,
  steerZ: 3.7,
  driveZ: 0.4,
  wheelY: 0.58,
  /** Middle of the outer tyres: inside the body, where a lorry's are. */
  track: 1.045,
  innerTrack: 0.665,
} as const;
const CAB = LORRY_CAB;

/** How far the air and light lines reach: to the neck of the trailer (`trailerNeck.ts`). */
const NECKED = artOn('endCars');
const LINES = NECKED ? 0.68 : 1.68;

/** Left-hand drive, as every vehicle here: the valley keeps right (D-023), and the booth is on that side. */
const DRIVER_X = 0.55;
export const LORRY_CAB_DRIVER: DrivingStation = {
  seat: [DRIVER_X, 1.94, 3.42],
  scale: 0.98,
  wheel: [DRIVER_X, 2.24, 3.93],
  tilt: 0.66,
  radius: 0.225,
  tube: 0.016,
};

/** Mouth of the exhaust, up the near side behind the cab. */
export const LORRY_STACKS = [[1.0, 3.7, 1.27]] as const;
/** The big lamps: middle of the glass. */
export const LORRY_LAMPS = { x: 0.77, y: 0.82, z: 4.985, radius: 0.135 } as const;
const SMALL_LAMP = { x: 0.46, y: 0.82, z: 4.985, radius: 0.1 } as const;
/** Where the front number plate goes; it is drawn by the lorry, which knows the number. */
export const LORRY_PLATE = { y: 0.575, z: 5.034, width: 0.56, height: 0.125 } as const;

const rings: readonly BodyRing[] = [
  { y: 0.5, w: 1.17, f: 4.78, b: CAB.back, rf: 0.34, rb: 0.05, bow: 0.05 },
  { y: 0.6, w: 1.215, f: CAB.front, b: CAB.back, rf: 0.34, rb: 0.05, bow: 0.06 },
  { y: 1.84, w: 1.235, f: CAB.front, b: CAB.back, rf: 0.35, rb: 0.06, bow: 0.06 },
  { y: 1.9, w: 1.225, f: 4.82, b: CAB.back, rf: 0.35, rb: 0.06, bow: 0.06 },
  { y: 2.02, w: 1.222, f: 4.79, b: CAB.back, rf: 0.36, rb: 0.06, bow: 0.06 },
  { y: 3.12, w: 1.17, f: 4.5, b: CAB.back, rf: 0.36, rb: 0.07, bow: 0.06 },
  { y: 3.3, w: 1.15, f: 4.43, b: CAB.back + 0.01, rf: 0.36, rb: 0.08, bow: 0.05 },
  { y: 3.45, w: 1.09, f: 4.31, b: CAB.back + 0.03, rf: 0.36, rb: 0.12, bow: 0.04 },
  { y: 3.55, w: 1.0, f: 4.15, b: CAB.back + 0.08, rf: 0.34, rb: 0.16, bow: 0.02 },
  { y: CAB.top, w: 0.86, f: 3.93, b: CAB.back + 0.17, rf: 0.3, rb: 0.18, bow: 0 },
];

const RUBBER = '#15191a';
const FRAME = '#23292b';
const LINING = '#58605a';
const HIDE = '#6b4630';
const CREAM = '#e7ddc2';
const STEEL = '#cfd6d6';

const shade = (colour: string, by: number) =>
  `#${new THREE.Color(colour).multiplyScalar(by).getHexString()}`;

/** A round glass, domed, facing +z. */
const dome = (r: number) =>
  turned(
    [
      [r, 0],
      [r * 0.94, r * 0.1],
      [r * 0.78, r * 0.19],
      [r * 0.5, r * 0.27],
      [r * 0.24, r * 0.3],
      [0.001, r * 0.31],
    ],
    22
  ).rotateY(-Math.PI / 2);

function windows() {
  const skin = bodySkin(rings);
  const low = 2.05;
  const high = 3.1;
  const between = (side: -1 | 1, a: number, b: number, y: number, top: number, r: number) => {
    const ends = [skin.side(side, a, y), skin.side(side, b, y)].sort((p, q) => p - q);
    return skinOpening(skin, ends[0], ends[1], y, top, r);
  };
  return {
    skin,
    screen: skinOpening(skin, 1.34, 3.66, low, high, 0.12),
    doors: [between(1, 3.12, 4.31, low, 3.06, 0.1), between(-1, 3.12, 4.31, low, 3.06, 0.1)],
    // The bunk's own small windows.
    bunks: [between(1, 1.98, 2.6, 2.42, 2.92, 0.12), between(-1, 1.98, 2.6, 2.42, 2.92, 0.12)],
  };
}

/** A head of wheat in relief, for the badge, standing on z 0. */
function wheat(add: (g: THREE.BufferGeometry) => void) {
  const grain = (x: number, y: number, turn: number) =>
    add(
      new THREE.SphereGeometry(1, 6, 5)
        .scale(0.013, 0.027, 0.01)
        .rotateZ(turn)
        .translate(x, y, 0.002)
    );
  for (let i = 0; i < 4; i += 1)
    for (const s of [-1, 1]) grain(s * 0.02, -0.02 + i * 0.03, s * -0.5);
  grain(0, 0.105, 0);
  add(new THREE.BoxGeometry(0.007, 0.09, 0.008).translate(0, -0.055, 0));
}

export interface LorryCabGeometry {
  /** Enamel, in the haulier's colour and cream. */
  readonly paint: THREE.BufferGeometry;
  /** Everything matt: rubber, frame, and the whole inside. */
  readonly matt: THREE.BufferGeometry;
  /** Plated and bare metal. */
  readonly bright: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  /** The four headlamps' bowls, which glow after dark. */
  readonly lamps: THREE.BufferGeometry;
  readonly left: THREE.BufferGeometry;
  readonly right: THREE.BufferGeometry;
}

export function buildLorryCab(colour: string, tipper: boolean): LorryCabGeometry {
  const paint = new PlotGeometry();
  const matt = new PlotGeometry();
  const bright = new PlotGeometry();
  const glass = new PlotGeometry();
  const lamps = new PlotGeometry();
  const signals = { left: new PlotGeometry(), right: new PlotGeometry() };
  const deep = shade(colour, 0.45);
  const { gold } = MILL_LIVERY;

  // ---- Body ----
  const { skin, screen, doors, bunks } = windows();
  const arches = ([1, -1] as const).map((side) =>
    skinArch(skin, side, CAB.steerZ, CAB.wheelY, 0.66, CAB.sill)
  );
  const openings: SkinOpening[] = [screen, ...doors, ...bunks];
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.sill, high: CAB.waist, arches }))
    paint.add(g, colour);
  for (const g of skinPanels(skin, { from: 0, to: 8, low: CAB.waist, high: CAB.top, openings }))
    paint.add(g, CREAM);
  paint.add(skinCap(skin, CAB.top, 0.03), CREAM);
  matt.add(skinCap(skin, CAB.sill + 0.01, 0, true), FRAME);
  paint.add(skinBead(skin, skinLevel(-0.98, 5.98, CAB.waist), 0.036, 0.013), gold);
  paint.add(skinBead(skin, skinLevel(0.05, 4.95, 3.19), 0.035, 0.024), CREAM);
  for (const g of skinPanels(skin, {
    from: 0,
    to: 8,
    low: 1.3,
    high: 3.4,
    openings,
    out: -0.05,
    inside: true,
  }))
    matt.add(g, LINING);
  for (const opening of openings) {
    paint.add(openingReveal(skin, opening.loop, 0.05), deep);
    matt.add(skinBead(skin, opening.loop, 0.06, 0.017, { closed: true }), RUBBER);
    const { from, to, bottom, top, columns } = opening;
    glass.add(
      skinPatch(skin, { from, to, low: bottom, high: top, columns, out: -0.018 }),
      '#ffffff'
    );
  }
  for (const arch of arches) {
    matt.add(skinBead(skin, arch.loop, 0.07, 0.045), RUBBER);
    archWell(skin, arch, 0.62).forEach((g) => matt.add(g, RUBBER));
  }

  // ---- Sides: doors, steps, locker, mirrors ----
  for (const side of [-1, 1] as const) {
    const u = (z: number, y: number) => skin.side(side, z, y);
    const x = (y: number) => skin.ring(y).w;
    const seam = (points: readonly (readonly [number, number])[]) =>
      matt.add(
        skinBead(
          skin,
          points.map(([z, y]): SkinPoint => [u(z, y), y]),
          0.013,
          0.006
        ),
        RUBBER
      );
    const rise = (z: number, from: number, to: number) =>
      Array.from({ length: 13 }, (_, i) => [z, from + ((to - from) * i) / 12] as const);
    // The door comes down to the arch at its front and to the step behind it.
    seam(rise(4.4, 1.3, 3.14));
    seam(rise(3.0, 0.98, 3.14));
    seam([
      [3.0, 3.14],
      [3.7, 3.14],
      [4.4, 3.14],
    ]);
    // Handle in its cup, and a grab rail behind the door.
    matt.box([0.012, 0.09, 0.24], [side * (x(1.72) + 0.003), 1.72, 3.2], RUBBER);
    bright.rolled([0.03, 0.028, 0.2], [side * (x(1.72) + 0.024), 1.73, 3.2], STEEL, 0.01);
    for (const y of [1.5, 2.36])
      bright.beam([side * (x(y) - 0.02), y, 2.86], [side * (x(y) + 0.06), y, 2.86], 0.022, STEEL);
    bright.beam(
      [side * (x(1.5) + 0.06), 1.48, 2.86],
      [side * (x(2.36) + 0.06), 2.38, 2.86],
      0.026,
      STEEL
    );
    // Two steps let into the panel behind the wheel.
    for (const y of [0.63, 0.96]) {
      matt.box([0.014, 0.24, 0.5], [side * (x(y + 0.1) + 0.001), y + 0.1, 2.66], '#0d1011');
      bright.box([0.07, 0.022, 0.46], [side * (x(y) + 0.012), y, 2.66], STEEL);
    }
    // The locker, its shut line and its catch.
    seam([...rise(2.24, 0.62, 1.2), ...rise(1.68, 1.2, 0.62), [2.24, 0.62]]);
    bright.box([0.02, 0.05, 0.09], [side * (x(0.9) + 0.008), 0.92, 2.17], STEEL);
    // Mirrors on a bracket at the front of the door.
    const m = side * 1.5;
    for (const [y, z] of [
      [2.86, 4.5],
      [2.14, 4.62],
    ] as const)
      matt.beam([side * (x(y) - 0.08), y, z], [m, y - 0.03, 4.6], 0.03, RUBBER);
    matt.beam([m, 2.1, 4.6], [m, 2.84, 4.6], 0.028, RUBBER);
    matt.rolled([0.2, 0.42, 0.09], [m, 2.6, 4.63], colour, 0.04);
    matt.rolled([0.2, 0.18, 0.09], [m, 2.25, 4.63], colour, 0.04);
    bright.box([0.16, 0.37, 0.006], [m, 2.6, 4.582], '#aebfc6');
    bright.box([0.16, 0.14, 0.006], [m, 2.25, 4.582], '#aebfc6');
  }

  // ---- Face ----
  const face = CAB.front + 0.06;
  // The dark band the lamps stand in, wrapped round both corners.
  matt.add(skinPatch(skin, { from: 1.35, to: 3.65, low: 0.665, high: 0.975, out: 0.012 }), FRAME);
  matt.rolled([1.42, 0.62, 0.06], [0, 1.41, face - 0.005], RUBBER, 0.03);
  for (let i = 0; i < 7; i += 1)
    bright.rolled([1.34, 0.03, 0.03], [0, 1.17 + i * 0.081, face + 0.032], STEEL, 0.01, 0.3);
  paint.rolled([1.48, 0.045, 0.06], [0, 1.735, face + 0.012], gold, 0.016);
  paint.rolled([1.48, 0.035, 0.06], [0, 1.09, face + 0.012], colour, 0.014);
  for (const s of [-1, 1])
    paint.rolled([0.045, 0.62, 0.06], [s * 0.72, 1.41, face + 0.008], colour, 0.016);
  // The badge: a round boss with a head of wheat on it.
  for (const [r, z, tone] of [
    [0.142, 0.03, gold],
    [0.122, 0.038, colour],
  ] as const)
    paint.add(
      turned(
        [
          [r, -0.03],
          [r, z],
          [r * 0.94, z + 0.008],
          [0.001, z + 0.012],
        ],
        30
      )
        .rotateY(-Math.PI / 2)
        .translate(0, 1.41, face + 0.052),
      tone
    );
  wheat((g) => paint.add(g.translate(0, 1.39, face + 0.052 + 0.048), CREAM));
  // Round lamps: a dark cup standing out of the band, a bright ring, the bowl, the glass.
  for (const s of [-1, 1])
    for (const { x, y, z, radius: r } of [LORRY_LAMPS, SMALL_LAMP]) {
      const at = [s * x, y, z] as const;
      matt.add(
        turned(
          [
            [r * 1.12, -0.12],
            [r * 1.12, -0.012],
          ],
          26
        )
          .rotateY(-Math.PI / 2)
          .translate(...at),
        RUBBER
      );
      bright.add(
        turned(
          [
            [r * 1.14, -0.02],
            [r * 1.17, 0],
            [r * 1.1, 0.02],
            [r * 0.98, 0.014],
            [r * 0.96, -0.012],
          ],
          26
        )
          .rotateY(-Math.PI / 2)
          .translate(...at),
        STEEL
      );
      lamps.add(lampBowl(r * 0.98).translate(...at), '#ffffff');
      lamps.add(
        new THREE.SphereGeometry(r * 0.2, 10, 8).translate(at[0], y, z - r * 0.26),
        '#ffffff'
      );
      glass.add(dome(r * 0.98).translate(...at), '#ffffff');
    }
  // Indicators on the corners, with a repeater on each side. The left is +x.
  for (const s of [-1, 1] as const) {
    const lamp = (u: number, y: number, r: number) => {
      const n = skin.normal(u, y);
      const p = skin.at(u, y, 0.016);
      signals[s > 0 ? 'left' : 'right'].add(
        dome(r)
          .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n))
          .translate(p.x, p.y, p.z),
        '#ffffff'
      );
    };
    lamp(s > 0 ? 1.62 : 3.38, 0.82, 0.062);
    lamp(skin.side(s, 4.4, 1.5), 1.5, 0.035);
  }
  // The bumper, in the haulier's colour over a rubber lip, and the plate's backing.
  const bumper = skinLevel(1.02, 3.98, 0.58);
  paint.add(skinBead(skin, bumper, 0.17, 0.085), colour);
  matt.add(
    skinBead(
      skin,
      bumper.map(([u]): SkinPoint => [u, 0.505]),
      0.05,
      0.1
    ),
    RUBBER
  );
  matt.box(
    [LORRY_PLATE.width + 0.03, LORRY_PLATE.height + 0.03, 0.05],
    [0, LORRY_PLATE.y, LORRY_PLATE.z - 0.028],
    RUBBER
  );
  // Wipers parked along the foot of the screen, each with its arm.
  for (const x of [-0.78, 0.02]) {
    const y = 2.0;
    const at = (dx: number, dy: number, out: number) =>
      skin.at(skin.front(x + dx, y + dy), y + dy, out).toArray();
    matt.beam(at(0, 0, 0.02), at(0.36, 0.085, 0.045), 0.02, RUBBER);
    matt.beam(at(0.06, 0.085, 0.028), at(0.72, 0.1, 0.03), 0.016, RUBBER);
  }
  // The visor over the screen, and a small white lamp at each corner of the roof.
  const visor = skinLevel(1.54, 3.46, 3.21);
  matt.add(
    strip(
      visor.map(([u]) => skin.at(u, 3.22, 0.005)),
      visor.map(([u]) => skin.at(u, 3.12, 0.19))
    ),
    deep
  );
  matt.add(
    strip(
      visor.map(([u]) => skin.at(u, 3.11, 0.185)),
      visor.map(([u]) => skin.at(u, 3.2, 0.005))
    ),
    deep
  );
  for (const x of [-0.78, 0.78]) {
    const p = skin.at(skin.front(x, 3.36), 3.36, 0.012);
    lamps.add(
      new THREE.CapsuleGeometry(0.022, 0.07, 3, 8).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z),
      '#ffffff'
    );
  }

  // ---- Inside ----
  matt.box([2.3, 0.05, 1.75], [0, 1.27, 3.78], '#262c2b');
  matt.rolled([2.24, 0.34, 0.34], [0, 1.78, 4.5], '#36403e', 0.06);
  matt.rolled([2.2, 0.05, 0.46], [0, 1.975, 4.48], '#475250', 0.022);
  matt.rolled([0.5, 0.2, 0.14], [DRIVER_X, 1.98, 4.35], '#2c3433', 0.05);
  matt.box([0.36, 0.1, 0.01], [DRIVER_X, 2.02, 4.277], '#d8d2ba');
  for (const x of [-0.55, 0.55]) {
    matt.box([0.46, 0.54, 0.44], [x, 1.55, 3.36], '#20282a');
    matt.rolled([0.54, 0.15, 0.54], [x, 1.87, 3.4], HIDE, 0.05);
    matt.rolled([0.52, 0.76, 0.13], [x, 2.26, 3.09], HIDE, 0.05);
    matt.rolled([0.28, 0.18, 0.09], [x, 2.74, 3.08], HIDE, 0.035);
  }
  // The bunk behind a drawn curtain.
  matt.box([2.28, 0.44, 1.2], [0, 1.6, 2.24], '#3a423f');
  matt.rolled([2.2, 0.16, 0.86], [0, 1.9, 2.1], '#c9bfa4', 0.05);
  for (let i = 0; i < 15; i += 1) {
    const x = -1.05 + i * 0.15;
    matt.add(
      new THREE.CylinderGeometry(0.085, 0.09, 1.25, 7, 1, true)
        .scale(1, 1, 0.42)
        .translate(x, 2.68, 2.92),
      i % 2 ? '#8b4a32' : '#7e412c'
    );
  }
  const { wheel, tilt, radius } = LORRY_CAB_DRIVER;
  matt.add(new THREE.TorusGeometry(radius, 0.016, 8, 30).rotateX(tilt).translate(...wheel), RUBBER);
  for (const s of [-1, 1])
    matt.beam(
      [wheel[0], wheel[1] - 0.01, wheel[2]],
      [wheel[0] + s * radius, wheel[1], wheel[2]],
      0.024,
      RUBBER
    );
  matt.beam([wheel[0], wheel[1], wheel[2]], [wheel[0], 1.86, 4.36], 0.055, RUBBER);

  // ---- Roof and frame ----
  if (!tipper) {
    // The air deflector: a raked shell up to the trailer's height.
    const line: readonly (readonly [z: number, y: number, w: number])[] = [
      [3.74, 3.6, 0.72],
      [3.62, 3.73, 0.84],
      [3.2, 3.98, 0.97],
      [2.7, 4.2, 1.05],
      [2.2, 4.34, 1.09],
      [1.7, 4.4, 1.1],
      [1.42, 4.4, 1.1],
    ];
    const cross = ([z, y, w]: readonly [number, number, number]) =>
      [
        [-w - 0.02, 3.5],
        [-w, Math.max(3.55, y - 0.2)],
        [-w + 0.025, y - 0.1],
        [-w + 0.09, y - 0.03],
        [-w + 0.2, y],
        [0, y + 0.02],
        [w - 0.2, y],
        [w - 0.09, y - 0.03],
        [w - 0.025, y - 0.1],
        [w, Math.max(3.55, y - 0.2)],
        [w + 0.02, 3.5],
      ].map(([x, h]) => new THREE.Vector3(x, h, z));
    const grid = line.map(cross);
    const across = grid[0].length;
    const shell = new THREE.BufferGeometry();
    shell.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        grid.flat().flatMap((p) => p.toArray()),
        3
      )
    );
    shell.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(grid.length * across * 2), 2)
    );
    const index: number[] = [];
    for (let i = 0; i + 1 < grid.length; i += 1)
      for (let j = 0; j + 1 < across; j += 1) {
        const a = i * across + j;
        index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
      }
    shell.setIndex(index);
    shell.computeVertexNormals();
    paint.add(shell, colour);
    paint.box([2.16, 0.86, 0.03], [0, 3.95, 1.44], deep);
    // Frame, deck plate and the wheel under the trailer's nose.
    for (const s of [-1, 1]) {
      matt.box([0.1, 0.26, NECKED ? 2.75 : 3.2], [s * 0.43, 0.84, NECKED ? 0.625 : 0.4], FRAME);
      if (NECKED) {
        // The drive tyres' flaps, on an arm off the frame.
        matt.box([0.8, 0.06, 0.06], [s * 0.86, 0.8, -0.33], FRAME);
        matt.box([0.78, 0.55, 0.025], [s * 0.86, 0.5, -0.33], RUBBER);
      }
      // Guards over the drive tyres, open at the front and back.
      const arc = (x: number, r: number) =>
        Array.from({ length: 11 }, (_, i) => {
          const a = 0.42 + (i / 10) * (Math.PI - 0.84);
          return [s * x, CAB.wheelY + r * Math.sin(a), CAB.driveZ + r * Math.cos(a)] as const;
        });
      const [inner, outer] = [0.46, 1.25];
      const top = strip(arc(s > 0 ? inner : outer, 0.635), arc(s > 0 ? outer : inner, 0.635));
      const under = strip(arc(s > 0 ? outer : inner, 0.62), arc(s > 0 ? inner : outer, 0.62));
      matt.add(top, RUBBER);
      matt.add(under, RUBBER);
      matt.add(strip(arc(outer, s > 0 ? 0.635 : 0.58), arc(outer, s > 0 ? 0.58 : 0.635)), RUBBER);
    }
    // The exhaust, up the near side behind the cab: a plain pipe in a slotted shield.
    for (const [x, y, z] of LORRY_STACKS) {
      matt.add(
        new THREE.CylinderGeometry(0.055, 0.055, 2.6, 14, 1, true).translate(x, y - 1.3, z),
        '#6a6d68'
      );
      matt.add(
        new THREE.CircleGeometry(0.05, 14).rotateX(-Math.PI / 2).translate(x, y - 0.03, z),
        '#0b0c0c'
      );
      matt.add(new THREE.CylinderGeometry(0.1, 0.1, 1.3, 16).translate(x, 2.45, z), '#3c4344');
      for (let i = 0; i < 8; i += 1)
        matt.add(
          new THREE.CylinderGeometry(0.1015, 0.1015, 0.05, 16, 1, true).translate(
            x,
            1.95 + i * 0.145,
            z
          ),
          '#1d2224'
        );
      for (const h of [1.5, 3.2]) matt.box([0.16, 0.05, 0.3], [x - 0.12, h, z + 0.14], FRAME);
    }
    for (const z of [NECKED ? -0.68 : -0.9, 1.1]) matt.box([0.84, 0.18, 0.1], [0, 0.84, z], FRAME);
    bright.box([0.98, 0.02, 0.72], [0, 1.0, 1.12], '#a9b2b2');
    matt.box([0.92, 0.06, 0.86], [0, 1.02, 0.05], '#2c3133');
    // Coiled air and light lines from the cab's back to the trailer's nose.
    for (const [x, tone] of [
      [-0.24, '#b52a20'],
      [0, '#d8ab22'],
      [0.24, '#1d2123'],
    ] as const) {
      const coil = Array.from({ length: 85 }, (_, i) => {
        const t = i / 84;
        const a = t * Math.PI * 2 * 9;
        const r = 0.052 * Math.min(1, t * 12, (1 - t) * 12);
        return new THREE.Vector3(
          x + Math.cos(a) * r,
          1.78 - 0.3 * Math.sin(Math.PI * t) + Math.sin(a) * r,
          CAB.back - 0.02 - t * LINES
        );
      });
      matt.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 84, 0.011, 4), tone);
    }
  }
  const done = (g: PlotGeometry) => g.finish({ keepIndices: true });
  return {
    paint: done(paint),
    matt: done(matt),
    bright: done(bright),
    glass: done(glass),
    lamps: done(lamps),
    left: done(signals.left),
    right: done(signals.right),
  };
}

const built = new Map<string, LorryCabGeometry>();
export function lorryCab(colour: string, tipper: boolean): LorryCabGeometry {
  const key = `${colour}:${tipper}`;
  let cab = built.get(key);
  if (!cab) built.set(key, (cab = buildLorryCab(colour, tipper)));
  return cab;
}

let sitter: THREE.BufferGeometry | null = null;
/** The driver in a few triangles, for an eye across the yard. */
export function lorryDriverFar(): THREE.BufferGeometry {
  if (sitter) return sitter;
  const g = new PlotGeometry();
  const [x, y, z] = LORRY_CAB_DRIVER.seat;
  const shirt = LORRY_DRIVER_SHIRT;
  g.rolled([0.42, 0.52, 0.25], [x, y + 0.3, z - 0.1], shirt, 0.08);
  g.round([x, y + 0.74, z - 0.06], [0.1, 0.13, 0.115], '#a9765a');
  g.round([x, y + 0.81, z - 0.08], [0.115, 0.08, 0.13], '#3a2d26');
  for (const s of [-1, 1]) {
    g.beam([x + s * 0.23, y + 0.48, z - 0.08], [x + s * 0.25, y + 0.2, z + 0.12], 0.1, shirt);
    g.beam([x + s * 0.25, y + 0.21, z + 0.12], [x + s * 0.17, y + 0.32, z + 0.46], 0.08, shirt);
    g.beam([x + s * 0.1, y + 0.05, z - 0.05], [x + s * 0.12, y + 0.05, z + 0.4], 0.15, '#2d3a46');
  }
  return (sitter = g.finish({ keepIndices: true }));
}
export const LORRY_DRIVER_SHIRT = '#4f7391';

type WheelSpot = readonly [
  x: number,
  y: number,
  z: number,
  isTrailer: boolean,
  isSteer: boolean,
  hasHub: boolean,
];
/** The tractor's own wheels brought in under its body; a trailer's stay as they are. */
export function tuckedWheels(layout: readonly WheelSpot[]): WheelSpot[] {
  return layout.map(([x, y, z, isTrailer, isSteer, hasHub]) => {
    const across = Math.abs(x) > 1.2 ? CAB.track : CAB.innerTrack;
    return isTrailer
      ? [x, y, z, isTrailer, isSteer, hasHub]
      : [Math.sign(x) * across, y, z, isTrailer, isSteer, hasHub];
  });
}
