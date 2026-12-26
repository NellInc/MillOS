/**
 * "LA MOLINITA", BUILT (art entry D17): the taco truck as coachwork, with a
 * kitchen behind its hatch and seats behind its glass.
 *
 * The truck's own frame, as `tacoTruckSignLayout.ts` has it: hatch side -X, cab
 * +Z, ground y 0. The painted signs, the festoon and the rear hardware are the
 * ones it always had; `TACO_SIGN_RAISE` lifts the ones on the roof and awning so
 * a grown person can stand up inside and be seen from the queue.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  archWell,
  bead,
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
import { lampLitCopy } from '../../utils/lampLitCopy';
import { FORECOURT_FINISH } from './forecourtFinish';
import { TACO_BOARD, TACO_BOARD_POSTS_Z, TACO_VALANCE } from './tacoTruckSignLayout';

type V3 = [number, number, number];

/** How far the roof board, awning valance and festoon go up. */
export const TACO_SIGN_RAISE = 0.3;

export const TACO_TRUCK = {
  halfWidth: 1.35,
  back: -3.53,
  front: 2.45,
  cabFront: 4.24,
  sill: 0.42,
  roof: 2.8,
  wheelRadius: 0.46,
  wheelWidth: 0.27,
  frontAxleZ: 3.12,
  rearAxleZ: -2.1,
  track: 1.05,
} as const;

/** The serving hatch in the -X side, and the shelf under it. */
export const TACO_HATCH = {
  x: -TACO_TRUCK.halfWidth,
  minZ: -1.8,
  maxZ: 0.8,
  minY: 1.3,
  maxY: 2.34,
  shelfOut: 0.5,
} as const;

/**
 * The kitchen inside: where a person serving stands, facing -X at `serveYaw`.
 * The aisle between the two counters is open from `aisle.minX` to `aisle.maxX`.
 */
export const TACO_KITCHEN = {
  floorY: 0.62,
  ceilingY: 2.7,
  minZ: -2.85,
  maxZ: 2.3,
  halfWidth: 1.28,
  aisle: { minX: -0.86, maxX: 0.5 },
  serve: [-0.52, 0.62, -0.5] as V3,
  serveYaw: -Math.PI / 2,
  /** Working heights: the prep counter by the hatch and the range at the back. */
  prepY: 1.35,
  rangeY: 1.5,
} as const;

const RED = '#c3332b';
const RED_DEEP = '#8e211c';
const CREAM = '#f3e6c6';
const GOLD = '#eab04a';
const TEAL = '#1f7d7b';
const CHROME = '#d3d9da';
const RUBBER = '#15181a';
const FRAME = '#24292b';
const STEEL = '#aab2b3';

/** The wells over the wheels, which the floors, counters and linings keep out of. */
const WELL = { innerX: 0.86, radius: 0.6, top: 1.08 } as const;

const T = TACO_TRUCK;
/** The deep red stops at the rub rail, and the red at the cream. */
const SIDE_LINE = 0.82;
const CREAM_BAND = 2.44;
const H = TACO_HATCH;
const K = TACO_KITCHEN;

const boxRings: readonly BodyRing[] = [
  { y: T.sill, w: 1.33, f: T.front, b: T.back, rf: 0.1, rb: 0.14 },
  { y: 0.47, w: 1.35, f: T.front, b: T.back, rf: 0.1, rb: 0.14 },
  { y: 2.6, w: 1.35, f: T.front, b: T.back, rf: 0.1, rb: 0.14 },
  { y: 2.66, w: 1.342, f: T.front - 0.008, b: T.back + 0.008, rf: 0.11, rb: 0.14 },
  { y: 2.715, w: 1.316, f: T.front - 0.034, b: T.back + 0.034, rf: 0.14, rb: 0.15 },
  { y: 2.76, w: 1.27, f: T.front - 0.08, b: T.back + 0.08, rf: 0.17, rb: 0.17 },
  { y: 2.785, w: 1.2, f: T.front - 0.15, b: T.back + 0.15, rf: 0.18, rb: 0.18 },
];

const CAB_BACK = T.front - 0.06;
const cabRings: readonly BodyRing[] = [
  { y: T.sill, w: 1.13, f: 4.14, b: CAB_BACK, rf: 0.42, rb: 0.04, bow: 0.05 },
  { y: 0.5, w: 1.19, f: 4.2, b: CAB_BACK, rf: 0.42, rb: 0.04, bow: 0.06 },
  { y: 0.72, w: 1.21, f: T.cabFront, b: CAB_BACK, rf: 0.42, rb: 0.04, bow: 0.07 },
  { y: 1.3, w: 1.21, f: 4.22, b: CAB_BACK, rf: 0.42, rb: 0.04, bow: 0.07 },
  { y: 1.38, w: 1.19, f: 4.17, b: CAB_BACK, rf: 0.42, rb: 0.04, bow: 0.07 },
  { y: 2.16, w: 1.12, f: 3.84, b: CAB_BACK, rf: 0.42, rb: 0.05, bow: 0.07 },
  { y: 2.3, w: 1.09, f: 3.76, b: CAB_BACK, rf: 0.42, rb: 0.05, bow: 0.06 },
  { y: 2.41, w: 1.03, f: 3.64, b: CAB_BACK, rf: 0.42, rb: 0.06, bow: 0.05 },
  { y: 2.49, w: 0.93, f: 3.48, b: CAB_BACK, rf: 0.4, rb: 0.08, bow: 0.03 },
  { y: 2.53, w: 0.8, f: 3.32, b: CAB_BACK, rf: 0.36, rb: 0.1, bow: 0 },
];

/** The cream blaze on the nose: high at the sides, dipping between the lamps. */
const blaze = (u: number) => {
  const t = Math.min(1, Math.abs(u - 2.5) / 1.45);
  return 1.38 - 0.58 * Math.cos((t * Math.PI) / 2) ** 1.6;
};

function dome(r: number, rise: number, segments = 24) {
  return turned(
    [
      [r, 0],
      [r * 0.94, rise * 0.34],
      [r * 0.78, rise * 0.63],
      [r * 0.5, rise * 0.88],
      [r * 0.24, rise * 0.98],
      [0.001, rise],
    ],
    segments
  ).rotateY(-Math.PI / 2);
}

function buildBody() {
  const paint = new PlotGeometry();
  const matt = new PlotGeometry();
  const glass = new PlotGeometry();

  // ---- The kitchen box ----
  const box = bodySkin(boxRings);
  const sideU = (side: -1 | 1, z: number) => box.side(side, z, 1.5);
  const hatch = skinOpening(box, sideU(-1, H.maxZ), sideU(-1, H.minZ), H.minY, H.maxY, 0.07);
  const window = skinOpening(box, sideU(-1, 2.12), sideU(-1, 1.28), 1.5, 2.26, 0.12);
  const rearWindow = skinOpening(box, box.back(-0.3, 1.8), box.back(0.3, 1.8), 1.62, 2.06, 0.12);
  const boxOpenings = [hatch, window, rearWindow];
  const rearArches = ([1, -1] as const).map((side) =>
    skinArch(box, side, T.rearAxleZ, T.wheelRadius, WELL.radius, T.sill)
  );
  const line = SIDE_LINE;
  const band = CREAM_BAND;
  for (const g of skinPanels(box, { from: 0, to: 8, low: T.sill, high: line, arches: rearArches }))
    paint.add(g, RED_DEEP);
  for (const g of skinPanels(box, {
    from: 0,
    to: 8,
    low: line,
    high: band,
    openings: boxOpenings,
    arches: rearArches,
  }))
    paint.add(g, RED);
  for (const g of skinPanels(box, { from: 0, to: 8, low: band, high: 2.785 })) paint.add(g, CREAM);
  paint.add(skinCap(box, 2.785, 0.035), CREAM);
  matt.add(skinCap(box, T.sill + 0.02, 0, true), FRAME);
  // A gold line under the cream; a bright rub rail, broken for the arches.
  paint.add(skinBead(box, skinLevel(0, 8, band), 0.036, 0.014), GOLD);
  const ends = rearArches.map((arch) => {
    const half = Math.sqrt(WELL.radius ** 2 - (line - T.wheelRadius) ** 2) + 0.03;
    const side = arch.from < 1 ? 1 : -1;
    return [sideU(side, T.rearAxleZ - half), sideU(side, T.rearAxleZ + half)] as const;
  });
  for (const [from, to] of [
    [ends[0][1], ends[1][1]],
    [ends[1][0], 8 + ends[0][0]],
  ])
    paint.add(skinBead(box, skinLevel(from, to, line), 0.055, 0.024), CHROME);
  for (const opening of [window, rearWindow]) {
    paint.add(openingReveal(box, opening.loop, 0.05), RED_DEEP);
    paint.add(skinBead(box, opening.loop, 0.06, 0.022, { closed: true }), CHROME);
    glass.add(
      skinPatch(box, {
        from: opening.from,
        to: opening.to,
        low: opening.bottom,
        high: opening.top,
        columns: opening.columns,
        out: -0.014,
      }),
      '#ffffff'
    );
  }
  paint.add(openingReveal(box, hatch.loop, 0.07), CHROME);
  paint.add(skinBead(box, hatch.loop, 0.075, 0.026, { closed: true }), CHROME);

  // ---- The cab ----
  const cab = bodySkin(cabRings);
  const cabSide = (side: -1 | 1, z: number) => cab.side(side, z, 1.8);
  const screen = skinOpening(cab, 1.55, 3.45, 1.47, 2.17, 0.12);
  const doors = ([1, -1] as const).map((side) => {
    const [a, b] = [cabSide(side, 2.66), cabSide(side, 3.34)].sort((p, q) => p - q);
    return skinOpening(cab, a, b, 1.47, 2.17, 0.1);
  });
  const cabOpenings = [screen, ...doors];
  const frontArches = ([1, -1] as const).map((side) =>
    skinArch(cab, side, T.frontAxleZ, T.wheelRadius, WELL.radius, T.sill)
  );
  for (const g of skinPanels(cab, {
    from: 0,
    to: 1.05,
    low: T.sill,
    high: 1.38,
    arches: frontArches,
  }))
    paint.add(g, RED);
  for (const g of skinPanels(cab, {
    from: 3.95,
    to: 5,
    low: T.sill,
    high: 1.38,
    arches: frontArches,
  }))
    paint.add(g, RED);
  paint.add(skinPatch(cab, { from: 1.05, to: 3.95, low: T.sill, high: blaze }), RED);
  paint.add(
    skinPatch(cab, {
      from: 1.05,
      to: 3.95,
      low: blaze,
      high: 1.38,
      columns: spread(1.05, 3.95, 36),
    }),
    CREAM
  );
  for (const g of skinPanels(cab, {
    from: 0,
    to: 5,
    low: 1.38,
    high: 2.53,
    openings: cabOpenings,
    // The blaze's own columns, so the two sheets share every corner on the seam.
    columns: spread(1.05, 3.95, 36),
  }))
    paint.add(g, CREAM);
  paint.add(skinCap(cab, 2.53, 0.03), CREAM);
  matt.add(skinCap(cab, T.sill + 0.015, 0, true), FRAME);
  paint.add(
    skinBead(
      cab,
      spread(1.05, 3.95, 44).map((u): SkinPoint => [u, blaze(u)]),
      0.04,
      0.02
    ),
    CHROME
  );
  paint.add(skinBead(cab, skinLevel(0.04, 1.05, 1.38), 0.04, 0.02), CHROME);
  paint.add(skinBead(cab, skinLevel(3.95, 4.96, 1.38), 0.04, 0.02), CHROME);
  paint.add(skinBead(cab, skinLevel(0.1, 4.9, 2.27), 0.03, 0.03), CREAM);
  // Its lining, a hair inside, so the pillars have a back.
  for (const g of skinPanels(cab, {
    from: 0,
    to: 5,
    low: WELL.top,
    high: 2.49,
    openings: cabOpenings,
    out: -0.045,
    inside: true,
  }))
    matt.add(g, '#6d6253');
  for (const opening of cabOpenings) {
    paint.add(openingReveal(cab, opening.loop, 0.045), CREAM);
    matt.add(skinBead(cab, opening.loop, 0.055, 0.017, { closed: true }), RUBBER);
    glass.add(
      skinPatch(cab, {
        from: opening.from,
        to: opening.to,
        low: opening.bottom,
        high: opening.top,
        columns: opening.columns,
        out: -0.012,
      }),
      '#ffffff'
    );
  }
  // The screen's middle bar, as old vans have.
  paint.add(
    skinBead(
      cab,
      [1.47, 1.7, 1.95, 2.17].map((y): SkinPoint => [2.5, y]),
      0.04,
      0.02
    ),
    CHROME
  );

  // ---- Arches and doors ----
  const lipsAndLinings = [[box, rearArches] as const, [cab, frontArches] as const];
  for (const [skin, arches] of lipsAndLinings)
    for (const arch of arches) {
      paint.add(skinBead(skin, arch.loop, 0.07, 0.045), RED);
      archWell(skin, arch, WELL.innerX).forEach((g) => matt.add(g, RUBBER));
    }
  for (const side of [-1, 1] as const) {
    for (const z of [2.56, 3.42]) {
      const from = z > 3 ? 1.1 : 0.55;
      const points = spread(from, 2.2, 22).map((y): SkinPoint => [cab.side(side, z, y), y]);
      matt.add(skinBead(cab, points, 0.012, 0.007), RUBBER);
    }
    paint.rolled([0.035, 0.034, 0.16], [side * 1.225, 1.24, 2.68], CHROME, 0.012);
    matt.box([0.012, 0.06, 0.2], [side * 1.212, 1.24, 2.68], RUBBER);
    // Step under the door, and a mirror on two stays.
    paint.rolled([0.16, 0.05, 0.36], [side * 1.12, 0.4, 2.52], CHROME, 0.015);
    const m = side * 1.36;
    paint.beam([side * 1.1, 2.06, 3.55], [m, 2.04, 3.66], 0.02, CHROME);
    paint.beam([side * 1.15, 1.6, 3.62], [m, 1.72, 3.66], 0.02, CHROME);
    paint.add(dome(0.13, 0.05, 20).rotateY(0).translate(m, 1.88, 3.66), CHROME);
    paint.add(
      new THREE.CircleGeometry(0.118, 20).rotateY(Math.PI).translate(m, 1.88, 3.655),
      '#93a7ad'
    );
    for (const [y, dy] of [
      [2.0, 0.045],
      [1.76, -0.045],
    ])
      paint.beam([m, y + dy, 3.66], [m, y, 3.665], 0.02, CHROME);
  }
  // The back door and the service door on the far side.
  for (const x of [-0.44, 0.44]) matt.box([0.012, 1.66, 0.01], [x, 1.5, T.back - 0.003], RUBBER);
  matt.box([0.89, 0.012, 0.01], [0, 2.33, T.back - 0.003], RUBBER);
  paint.rolled([0.035, 0.18, 0.05], [0.33, 1.36, T.back - 0.025], CHROME, 0.012);
  for (const y of [1.0, 1.9]) paint.box([0.1, 0.07, 0.03], [-0.47, y, T.back - 0.012], CHROME);
  for (const z of [0.9, 1.75])
    matt.box([0.01, 1.72, 0.012], [T.halfWidth + 0.003, 1.42, z], RUBBER);
  matt.box([0.01, 0.012, 0.86], [T.halfWidth + 0.003, 2.28, 1.325], RUBBER);
  paint.rolled([0.05, 0.18, 0.035], [T.halfWidth + 0.022, 1.3, 1.02], CHROME, 0.012);
  // A painted sun on the far side, in raised gold and cream.
  const sun: V3 = [T.halfWidth + 0.004, 1.62, -0.75];
  paint.add(new THREE.CircleGeometry(0.3, 32).rotateY(Math.PI / 2).translate(...sun), GOLD);
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const long = i % 2 ? 0.52 : 0.66;
    const ray = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, Math.cos(a - 0.12) * 0.35, Math.sin(a - 0.12) * 0.35),
      new THREE.Vector3(0, Math.cos(a) * long, Math.sin(a) * long),
      new THREE.Vector3(0, Math.cos(a + 0.12) * 0.35, Math.sin(a + 0.12) * 0.35),
    ]);
    ray.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    ray.setIndex([0, 1, 2]);
    ray.computeVertexNormals();
    paint.add(ray.translate(...sun), i % 2 ? CREAM : GOLD);
  }

  // ---- The face ----
  const nose = T.cabFront + 0.07;
  const lampY = 0.98;
  // Grille: a tall arch between the lamps, dark behind upright bright bars.
  const arch = grilleOutline(0.31, 0.6, 1.02);
  matt.add(
    new THREE.ExtrudeGeometry(new THREE.Shape(arch), {
      depth: 0.09,
      bevelEnabled: false,
    }).translate(0, 0, nose - 0.07),
    '#14100f'
  );
  const rim = arch.map((p) => new THREE.Vector3(p.x, p.y, nose + 0.02));
  paint.add(
    bead(
      rim,
      rim.map(() => new THREE.Vector3(0, 0, 1)),
      0.05,
      0.03,
      true
    ),
    CHROME
  );
  for (let i = -4; i <= 4; i += 1) {
    const x = i * 0.062;
    const top = grilleTop(x, 0.31, 1.02) - 0.015;
    paint.rolled(
      [0.022, top - 0.62, 0.03],
      [x, (top + 0.62) / 2, nose + 0.024],
      CHROME,
      0.008,
      0.2
    );
  }
  // The badge: a gold sun on a teal disc, the sun of the far side.
  paint.add(dome(0.1, 0.03, 28).translate(0, 1.19, nose - 0.012), GOLD);
  paint.add(dome(0.086, 0.028, 28).translate(0, 1.19, nose - 0.002), TEAL);
  paint.add(dome(0.034, 0.022, 16).translate(0, 1.19, nose + 0.02), GOLD);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    paint.beam(
      [Math.sin(a) * 0.044, 1.19 + Math.cos(a) * 0.044, nose + 0.024],
      [Math.sin(a) * 0.064, 1.19 + Math.cos(a) * 0.064, nose + 0.02],
      0.01,
      GOLD
    );
  }
  for (const side of [-1, 1]) {
    // Round headlamps: a painted pod, a bright ring, a clear lens over a bowl.
    const x = side * 0.62;
    const z = T.cabFront + 0.075;
    paint.add(
      turned(
        [
          [0.2, -0.22],
          [0.2, 0.0],
          [0.188, 0.04],
          [0.17, 0.052],
        ],
        32
      )
        .rotateY(-Math.PI / 2)
        .translate(x, lampY, z),
      RED
    );
    paint.add(
      turned(
        [
          [0.182, 0.035],
          [0.184, 0.06],
          [0.172, 0.08],
          [0.152, 0.08],
          [0.142, 0.055],
        ],
        32
      )
        .rotateY(-Math.PI / 2)
        .translate(x, lampY, z),
      CHROME
    );
    paint.add(lampBowl(0.146, 28).translate(x, lampY, z + 0.056), '#b4bdbf');
    paint.add(new THREE.SphereGeometry(0.036, 12, 8).translate(x, lampY, z + 0.02), '#fff2c8');
    glass.add(dome(0.146, 0.045, 28).translate(x, lampY, z + 0.056), '#ffffff');
    // Amber side lamps low on the wings.
    const low = T.cabFront;
    paint.add(dome(0.062, 0.03, 20).translate(side * 0.72, 0.68, low - 0.01), CHROME);
    paint.add(dome(0.05, 0.036, 20).translate(side * 0.72, 0.68, low), '#e58a1a');
    // Bumper guards.
    paint.rolled([0.075, 0.26, 0.075], [side * 0.42, 0.52, nose + 0.075], CHROME, 0.03, 0.2);
  }
  // The bumper: a rounded blade that wraps both corners, on a rubber step.
  const blade = spread(1.02, 3.98, 40);
  paint.add(
    skinBead(
      cab,
      blade.map((u): SkinPoint => [u, 0.51]),
      0.17,
      0.11
    ),
    CHROME
  );
  matt.add(
    skinBead(
      cab,
      blade.map((u): SkinPoint => [u, 0.51]),
      0.045,
      0.122
    ),
    RUBBER
  );
  paint.box([0.5, 0.11, 0.012], [0, 0.505, nose + 0.115], '#efe9d8');
  matt.box([0.53, 0.135, 0.02], [0, 0.505, nose + 0.105], RUBBER);
  for (const x of [-0.56, 0.12]) {
    const foot = cab.at(cab.front(x, 1.48), 1.48, 0.032);
    const tip = cab.at(cab.front(x + 0.46, 1.54), 1.54, 0.026);
    matt.beam([foot.x, foot.y, foot.z], [tip.x, tip.y, tip.z], 0.014, RUBBER);
  }

  // ---- Seats and wheel ----
  matt.box([2 * WELL.innerX - 0.02, 0.04, 1.5], [0, 0.72, 3.15], '#35302b');
  for (const side of [-1, 1]) matt.box([0.34, 0.03, 1.25], [side * 1.0, WELL.top, 3.12], '#35302b');
  matt.box([2.1, 1.75, 0.03], [0, 1.6, T.front + 0.02], '#5b5145');
  matt.rolled([1.98, 0.3, 0.34], [0, 1.3, 3.86], RED_DEEP, 0.06);
  matt.rolled([1.96, 0.05, 0.42], [0, 1.45, 3.84], '#2c2623', 0.02);
  for (const x of [-0.52, 0.52]) {
    matt.rolled([0.52, 0.16, 0.5], [x, 1.02, 2.92], '#b9763f', 0.06);
    matt.rolled([0.5, 0.72, 0.13], [x, 1.42, 2.62], '#b9763f', 0.06);
    matt.rolled([0.28, 0.17, 0.1], [x, 1.87, 2.6], '#b9763f', 0.045);
    matt.box([0.42, 0.24, 0.4], [x, 0.84, 2.92], '#26221f');
    for (const dx of [-0.13, 0, 0.13])
      matt.box([0.012, 0.6, 0.006], [x + dx, 1.42, 2.688], '#8a5429');
  }
  matt.add(
    new THREE.TorusGeometry(0.21, 0.016, 8, 32).rotateX(0.62).translate(-0.52, 1.5, 3.46),
    '#f1e2bf'
  );
  matt.add(
    new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16)
      .rotateX(Math.PI / 2 + 0.62)
      .translate(-0.52, 1.5, 3.46),
    RED
  );
  for (const a of [0, 2.1, -2.1])
    matt.beam(
      [-0.52, 1.5, 3.46],
      [
        -0.52 + 0.2 * Math.sin(a),
        1.5 + 0.2 * Math.cos(a) * Math.cos(0.62),
        3.46 + 0.2 * Math.cos(a) * Math.sin(0.62),
      ],
      0.016,
      CHROME
    );
  matt.beam([-0.52, 1.5, 3.46], [-0.52, 1.28, 3.76], 0.045, RUBBER);
  // A small cactus in a pot rides on the dash.
  matt.add(
    new THREE.CylinderGeometry(0.05, 0.038, 0.07, 12).translate(0.36, 1.505, 3.8),
    '#c2683a'
  );
  matt.add(
    new THREE.SphereGeometry(1, 10, 8).scale(0.032, 0.06, 0.032).translate(0.36, 1.585, 3.8),
    '#4d8a4a'
  );

  // ---- Awning ----
  buildAwning(paint, matt);
  // Shelf under the hatch, with its brackets and what stands on it.
  const long = H.maxZ - H.minZ + 0.1;
  const middle = (H.maxZ + H.minZ) / 2;
  paint.rolled(
    [H.shelfOut + 0.04, 0.035, long],
    [H.x - H.shelfOut / 2 + 0.01, H.minY - 0.02, middle],
    STEEL,
    0.012
  );
  paint.rolled(
    [0.02, 0.07, long],
    [H.x - H.shelfOut - 0.014, H.minY - 0.032, middle],
    CHROME,
    0.008
  );
  for (const z of [H.minZ + 0.2, middle, H.maxZ - 0.2])
    paint.beam([H.x - H.shelfOut + 0.08, H.minY - 0.05, z], [H.x, H.minY - 0.34, z], 0.03, STEEL);
  const shelf = H.minY;
  for (const [z, colour, r] of [
    [-1.5, '#b3261e', 0.026],
    [-1.42, '#3f8a3c', 0.026],
    [-1.34, '#e0a63c', 0.026],
  ] as const) {
    paint.add(
      new THREE.CylinderGeometry(r, r, 0.13, 12).translate(-1.68, shelf + 0.065, z),
      colour
    );
    paint.add(new THREE.ConeGeometry(r * 0.8, 0.05, 12).translate(-1.68, shelf + 0.155, z), colour);
  }
  paint.rolled([0.12, 0.12, 0.09], [-1.62, shelf + 0.06, 0.5], TEAL, 0.012);
  paint.box([0.02, 0.1, 0.07], [-1.62, shelf + 0.12, 0.5], '#f6f1e4');
  for (let i = 0; i < 3; i += 1)
    paint.add(
      new THREE.CylinderGeometry(0.075, 0.07, 0.014, 18).translate(
        -1.6,
        shelf + 0.008 + i * 0.014,
        0.24
      ),
      CREAM
    );

  // ---- Roof ----
  for (const z of TACO_BOARD_POSTS_Z) {
    // The board's posts stand in shoes on the cant rail, braced back to the roof.
    paint.rolled([0.12, 0.2, 0.1], [TACO_BOARD.x + 0.015, 2.6, z], FRAME, 0.012);
    paint.beam([TACO_BOARD.x + 0.03, 3.3, z], [-0.62, T.roof - 0.01, z], 0.035, FRAME);
    paint.box([0.14, 0.02, 0.12], [-0.62, T.roof + 0.012, z], FRAME);
  }
  paint.rolled([0.92, 0.3, 1.05], [0.42, T.roof + 0.15, 1.05], '#dcd8cc', 0.05);
  for (let i = 0; i < 6; i += 1)
    matt.box([0.02, 0.018, 0.8], [0.885, T.roof + 0.08 + i * 0.03, 1.05], RUBBER);
  // The extractor's cowl, over the hot plate.
  paint.add(
    new THREE.CylinderGeometry(0.17, 0.2, 0.34, 20).translate(0.85, T.roof + 0.15, -0.85),
    STEEL
  );
  paint.add(
    new THREE.CylinderGeometry(0.27, 0.27, 0.05, 20).translate(0.85, T.roof + 0.36, -0.85),
    STEEL
  );
  paint.add(new THREE.ConeGeometry(0.27, 0.12, 20).translate(0.85, T.roof + 0.445, -0.85), STEEL);

  // ---- Underneath ----
  for (const side of [-1, 1]) {
    matt.box([0.09, 0.16, 7.2], [side * 0.45, 0.42, 0.3], FRAME);
    matt.add(
      new THREE.CylinderGeometry(0.05, 0.05, 0.86, 10)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.5, T.wheelRadius, T.rearAxleZ),
      FRAME
    );
    matt.add(
      new THREE.CylinderGeometry(0.04, 0.04, 0.86, 10)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.5, T.wheelRadius, T.frontAxleZ),
      FRAME
    );
    // The mudflaps and the generator's rails hang from this member.
    matt.box([0.1, 0.14, 0.4], [side * 0.34, 0.36, T.back + 0.2], FRAME);
    matt.box([0.4, 0.05, 0.06], [side * 0.96, 0.43, T.back + 0.06], FRAME);
  }
  const wheel = wheelParts(T.wheelRadius, T.wheelWidth, 32);
  for (const side of [-1, 1])
    for (const z of [T.frontAxleZ, T.rearAxleZ]) {
      const set = (g: THREE.BufferGeometry) => {
        const at = g.clone();
        if (side < 0) at.rotateY(Math.PI);
        return at.translate(side * T.track, T.wheelRadius, z);
      };
      wheel.tyre.forEach((g) => matt.add(set(g), '#17191a'));
      wheel.disc.forEach((g) => paint.add(set(g), CREAM));
      wheel.bright.forEach((g) => paint.add(set(g), CHROME));
    }
  [...wheel.tyre, ...wheel.disc, ...wheel.bright].forEach((g) => g.dispose());

  return {
    paint: paint.finish({ keepIndices: true }),
    matt: matt.finish({ keepIndices: true }),
    glass: glass.finish({ keepIndices: true }),
  };
}

function spread(from: number, to: number, steps: number): number[] {
  return Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
}

/** Height of the grille's arched top at `x`. */
const grilleTop = (x: number, half: number, crown: number) =>
  crown + 0.1 * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) - 0.06;

function grilleOutline(half: number, bottom: number, crown: number): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  const r = 0.05;
  for (let i = 0; i <= 4; i += 1) {
    const a = Math.PI + (i / 4) * (Math.PI / 2);
    points.push(new THREE.Vector2(-half + r + r * Math.cos(a), bottom + r + r * Math.sin(a)));
  }
  for (let i = 0; i <= 4; i += 1) {
    const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2);
    points.push(new THREE.Vector2(half - r + r * Math.cos(a), bottom + r + r * Math.sin(a)));
  }
  for (let i = 0; i <= 18; i += 1) {
    const x = half * Math.cos((i / 18) * Math.PI);
    points.push(new THREE.Vector2(x, grilleTop(x, half, crown)));
  }
  return points;
}

/** Striped canvas from a roller on the wall down to the bar the valance hangs from. */
export const TACO_AWNING = {
  minZ: -2.0,
  maxZ: 1.0,
  wallY: 2.62,
  barX: TACO_VALANCE.centre[0],
  barY: TACO_VALANCE.centre[1] + TACO_VALANCE.size[1] / 2 + TACO_SIGN_RAISE + 0.02,
  stripes: 11,
} as const;

function buildAwning(paint: PlotGeometry, matt: PlotGeometry) {
  const A = TACO_AWNING;
  const wide = (A.maxZ - A.minZ) / A.stripes;
  const wallX = -T.halfWidth - 0.06;
  const steps = 6;
  const point = (t: number, z: number, lift = 0) =>
    new THREE.Vector3(
      wallX + (A.barX - wallX) * t,
      A.wallY + (A.barY - A.wallY) * t - 0.045 * Math.sin(Math.PI * t) + lift,
      z
    );
  for (let i = 0; i < A.stripes; i += 1) {
    const from = A.minZ + i * wide;
    const colour = i % 2 ? CREAM : '#e07b2c';
    const line = (z: number, lift = 0) => spread(0, 1, steps).map((t) => point(t, z, lift));
    // Top, and the shaded underside seen from the queue.
    matt.add(strip(line(from + wide, 0.006), line(from, 0.006)), colour);
    matt.add(strip(line(from, -0.004), line(from + wide, -0.004)), i % 2 ? '#cdbf9f' : '#a9581f');
    // A scalloped edge hangs from the bar, outside the painted valance.
    const centre = from + wide / 2;
    const under = Math.abs(centre - TACO_VALANCE.centre[2]) < TACO_VALANCE.size[2] / 2;
    if (under) continue;
    const drop = 0.17;
    const outline = [
      new THREE.Vector3(A.barX - 0.012, A.barY, from),
      ...spread(0, Math.PI, 8).map(
        (a) =>
          new THREE.Vector3(
            A.barX - 0.012,
            A.barY - drop * (0.45 + 0.55 * Math.sin(a)),
            centre - (wide / 2) * Math.cos(a)
          )
      ),
      new THREE.Vector3(A.barX - 0.012, A.barY, from + wide),
    ];
    for (const inside of [false, true]) {
      const fan = new THREE.BufferGeometry().setFromPoints(outline);
      const index: number[] = [];
      for (let k = 1; k + 1 < outline.length; k += 1)
        if (inside) index.push(0, k + 1, k);
        else index.push(0, k, k + 1);
      fan.setIndex(index);
      fan.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(outline.length * 2), 2));
      fan.computeVertexNormals();
      if (inside) fan.translate(0.004, 0, 0);
      matt.add(fan, colour);
    }
  }
  // Roller box on the wall, front bar, end arms and their stays.
  paint.rolled(
    [0.1, 0.1, A.maxZ - A.minZ + 0.06],
    [-T.halfWidth - 0.05, A.wallY + 0.01, (A.minZ + A.maxZ) / 2],
    CREAM,
    0.03
  );
  matt.add(
    new THREE.CylinderGeometry(0.018, 0.018, A.maxZ - A.minZ + 0.04, 10)
      .rotateX(Math.PI / 2)
      .translate(A.barX, A.barY, (A.minZ + A.maxZ) / 2),
    CHROME
  );
  for (const z of [A.minZ + 0.03, A.maxZ - 0.03]) {
    matt.beam([-T.halfWidth, 1.98, z], [A.barX, A.barY, z], 0.026, CHROME);
    matt.box([0.03, 0.1, 0.06], [-T.halfWidth - 0.012, 1.98, z], CHROME);
  }
}

// ---------------------------------------------------------------------------
// THE KITCHEN
// ---------------------------------------------------------------------------

/** Where its own lamps hang: a tube along the ceiling, and lamps under the hood. */
const KITCHEN_LAMPS: readonly { at: V3; power: number }[] = [
  ...[-2.0, -1.0, 0, 1.0].map((z) => ({ at: [-0.25, 2.62, z] as V3, power: 0.5 })),
  ...[-1.35, -0.7, -0.05].map((z) => ({ at: [0.86, 2.12, z] as V3, power: 0.26 })),
];
const LAMPLIGHT: V3 = [1.0, 0.86, 0.66];

/**
 * Lights the kitchen's colours from its own lamps, vertex by vertex. It is a room
 * with its lamps on and no way for the sun in but a hatch under an awning, so its
 * light is drawn into it once; nothing in the scene has to light it.
 */
function lampLit(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const c = geometry.getAttribute('color');
  const to = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    const y = p.getY(i);
    let light = 0.1 + 0.1 * Math.max(0, Math.min(1, (y - K.floorY) / 1.2));
    for (const lamp of KITCHEN_LAMPS) {
      to.set(lamp.at[0] - p.getX(i), lamp.at[1] - y, lamp.at[2] - p.getZ(i));
      const d2 = to.lengthSq();
      const facing =
        (to.x * n.getX(i) + to.y * n.getY(i) + to.z * n.getZ(i)) / Math.sqrt(d2 + 1e-6);
      light += (lamp.power * Math.max(0, facing * 0.85 + 0.15)) / (0.28 + d2);
    }
    // The floor and the kick space lie in the counters' shade.
    if (y < K.rangeY - 0.12)
      light *= 0.42 + 0.58 * Math.max(0, (y - K.floorY) / (K.rangeY - 0.12 - K.floorY));
    const soft = light / (0.75 + 0.42 * light);
    c.setXYZ(
      i,
      c.getX(i) * soft * LAMPLIGHT[0],
      c.getY(i) * soft * LAMPLIGHT[1],
      c.getZ(i) * soft * LAMPLIGHT[2]
    );
  }
  return geometry;
}

const tone = (n: number) => {
  const h = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const shaded = (hex: string, gain: number) =>
  `#${new THREE.Color(hex).multiplyScalar(gain).getHexString()}`;

function buildKitchen() {
  const b = new PlotGeometry();
  const wall = K.halfWidth;
  const long = K.maxZ - K.minZ;
  const middle = (K.maxZ + K.minZ) / 2;
  const plane = (
    w: number,
    h: number,
    at: V3,
    facing: '+x' | '-x' | '+y' | '-y' | '+z' | '-z',
    colour: string,
    cells = 0.4
  ) => {
    const g = new THREE.PlaneGeometry(
      w,
      h,
      Math.max(1, Math.round(w / cells)),
      Math.max(1, Math.round(h / cells))
    );
    if (facing === '+x') g.rotateY(Math.PI / 2);
    if (facing === '-x') g.rotateY(-Math.PI / 2);
    if (facing === '-z') g.rotateY(Math.PI);
    if (facing === '+y') g.rotateX(-Math.PI / 2);
    if (facing === '-y') g.rotateX(Math.PI / 2);
    b.add(g.translate(...at), colour);
  };
  // Room: chequer-plate floor, ceiling, back wall, the two ends, and the wall
  // round the hatch and window, seen past them from outside.
  const wells: [number, number] = [
    T.rearAxleZ - WELL.radius - 0.02,
    T.rearAxleZ + WELL.radius + 0.02,
  ];
  plane(2 * WELL.innerX, long, [0, K.floorY, middle], '+y', '#6f6a62');
  for (const side of [-1, 1])
    for (const [from, to] of [
      [K.minZ, wells[0]],
      [wells[1], K.maxZ],
    ])
      plane(
        wall - WELL.innerX,
        to - from,
        [(side * (wall + WELL.innerX)) / 2, K.floorY, (from + to) / 2],
        '+y',
        '#6f6a62'
      );
  plane(2 * wall, long, [0, K.ceilingY, middle], '-y', '#e9dfca');
  const high = K.ceilingY - K.floorY;
  plane(long, K.ceilingY - WELL.top, [wall, (K.ceilingY + WELL.top) / 2, middle], '-x', '#d8ceb6');
  plane(2 * wall, high, [0, (K.ceilingY + K.floorY) / 2, K.minZ], '+z', '#c9d3cc');
  plane(2 * wall, high, [0, (K.ceilingY + K.floorY) / 2, K.maxZ], '-z', '#c9d3cc');
  plane(
    K.maxZ - wells[1],
    H.minY - K.floorY,
    [-wall, (H.minY + K.floorY) / 2, (K.maxZ + wells[1]) / 2],
    '+x',
    '#b8b09c'
  );
  plane(long, K.ceilingY - H.maxY, [-wall, (K.ceilingY + H.maxY) / 2, middle], '+x', '#d8ceb6');
  plane(
    H.minZ - K.minZ,
    H.maxY - H.minY,
    [-wall, (H.maxY + H.minY) / 2, (H.minZ + K.minZ) / 2],
    '+x',
    '#d8ceb6'
  );
  plane(
    1.28 - H.maxZ,
    H.maxY - H.minY,
    [-wall, (H.maxY + H.minY) / 2, (H.maxZ + 1.28) / 2],
    '+x',
    '#d8ceb6'
  );
  plane(
    K.maxZ - 2.12,
    H.maxY - H.minY,
    [-wall, (H.maxY + H.minY) / 2, (K.maxZ + 2.12) / 2],
    '+x',
    '#d8ceb6'
  );

  // Back wall tiles: cream, with a run of painted teal and orange ones.
  const tile = 0.145;
  const grout = 0.008;
  const rows = 6;
  const columns = Math.floor((long - 0.1) / tile);
  const tileFrom = middle - (columns * tile) / 2;
  for (let row = 0; row < rows; row += 1)
    for (let i = 0; i < columns; i += 1) {
      const seed = row * 101 + i;
      const y = K.rangeY + 0.04 + (row + 0.5) * tile;
      const z = tileFrom + (i + 0.5) * tile;
      const patterned = row === 2;
      const colour = patterned ? (i % 2 ? TEAL : '#e39a3a') : '#efe6cf';
      const face = new THREE.PlaneGeometry(tile - grout, tile - grout)
        .rotateY(-Math.PI / 2)
        .translate(wall - 0.008, y, z);
      b.add(face, shaded(colour, 0.9 + 0.16 * tone(seed)));
      if (!patterned) continue;
      b.add(
        new THREE.CircleGeometry(tile * 0.3, 4).rotateY(-Math.PI / 2).translate(wall - 0.011, y, z),
        i % 2 ? '#f3e6c6' : '#8f2a22'
      );
    }

  // ---- The range along the back ----
  const depth = 0.62;
  const x = wall - depth / 2 - 0.01;
  const front = wall - depth - 0.01;
  const top = K.rangeY;
  const steel = '#c3c9c8';
  const from = -2.55;
  const to = 1.95;
  b.box([depth, 0.05, to - from], [x, top - 0.025, (from + to) / 2], steel);
  b.box(
    [depth - 0.06, top - 0.15 - K.floorY, to - wells[1]],
    [x + 0.03, (top + K.floorY + 0.05) / 2, (wells[1] + to) / 2],
    '#a3acab'
  );
  b.box(
    [depth - 0.06, top - 0.05 - WELL.top, wells[1] - from],
    [x + 0.03, (top - 0.05 + WELL.top) / 2, (from + wells[1]) / 2],
    '#a3acab'
  );
  // Cupboards across the wheel well, a hand's breadth clear of it.
  b.box(
    [0.02, WELL.top + 0.02 - K.floorY, wells[1] - from],
    [front + 0.04, (WELL.top + 0.02 + K.floorY) / 2, (from + wells[1]) / 2],
    '#a3acab'
  );
  b.box([0.02, 0.12, to - from], [front + 0.01, top - 0.11, (from + to) / 2], '#a9b1b0');
  for (let i = 0; i < 9; i += 1) {
    const z = from + 0.25 + i * 0.5;
    b.box([0.012, 0.6, 0.012], [front + 0.028, 1.02, z], '#5f6766');
    b.box([0.03, 0.02, 0.2], [front, 1.3, z + 0.25], '#e4e8e6');
    b.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10)
        .rotateZ(Math.PI / 2)
        .translate(front - 0.01, top - 0.1, z + 0.1),
      '#22272a'
    );
  }
  // Hot plate: black iron in a bright tray, with tortillas, onions and meat on it.
  const plate: [number, number] = [-1.55, -0.45];
  const plateMiddle = (plate[0] + plate[1]) / 2;
  b.box([0.56, 0.06, plate[1] - plate[0]], [x, top + 0.03, plateMiddle], '#3b3f40');
  b.box([0.03, 0.12, plate[1] - plate[0] + 0.04], [wall - 0.05, top + 0.06, plateMiddle], steel);
  for (const z of plate) b.box([0.56, 0.1, 0.02], [x, top + 0.05, z], steel);
  const hot = top + 0.062;
  for (let i = 0; i < 9; i += 1) {
    const z = plate[0] + 0.14 + (i % 5) * 0.16;
    const dx = i < 5 ? -0.17 : -0.02;
    b.add(
      new THREE.CylinderGeometry(0.066, 0.066, 0.008, 16).translate(
        x + dx,
        hot + 0.004,
        z + (i < 5 ? 0 : 0.08)
      ),
      shaded('#ecc67d', 0.85 + tone(i) * 0.25)
    );
  }
  for (let i = 0; i < 46; i += 1) {
    const z = plate[1] - 0.3 + tone(i + 40) * 0.22;
    const dx = -0.2 + tone(i + 90) * 0.36;
    b.add(
      new THREE.BoxGeometry(0.03, 0.02, 0.022)
        .rotateY(tone(i + 140) * 3)
        .translate(x + dx, hot + 0.012 + tone(i + 170) * 0.014, z),
      i % 5 === 0 ? '#e9dfc4' : i % 7 === 0 ? '#5f9a48' : shaded('#9a4a26', 0.8 + tone(i) * 0.5)
    );
  }
  // The spit for al pastor: a cone of shaved, red-gold pork, a pineapple on top.
  const spitZ = -0.12;
  b.box([0.34, 0.05, 0.34], [x, top + 0.025, spitZ], '#4a4f50');
  b.add(
    new THREE.CylinderGeometry(0.012, 0.012, 0.62, 8).translate(x - 0.04, top + 0.33, spitZ),
    '#d7dcda'
  );
  b.add(
    new THREE.LatheGeometry(
      [
        [0.001, 0],
        [0.075, 0.005],
        [0.098, 0.05],
        [0.09, 0.075],
        [0.112, 0.12],
        [0.104, 0.15],
        [0.128, 0.21],
        [0.116, 0.24],
        [0.136, 0.31],
        [0.122, 0.345],
        [0.128, 0.39],
        [0.08, 0.42],
        [0.001, 0.425],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      18
    ).translate(x - 0.04, top + 0.09, spitZ),
    '#c1571f'
  );
  b.add(
    new THREE.CylinderGeometry(0.05, 0.062, 0.085, 12).translate(x - 0.04, top + 0.556, spitZ),
    '#e0a52d'
  );
  for (let i = 0; i < 6; i += 1)
    b.add(
      new THREE.ConeGeometry(0.014, 0.09, 4)
        .translate(0, 0.045, 0)
        .rotateZ(0.5)
        .rotateY((i / 6) * Math.PI * 2)
        .translate(x - 0.04, top + 0.59, spitZ),
      '#5f8f3c'
    );
  b.box([0.03, 0.46, 0.3], [x + 0.17, top + 0.3, spitZ], '#6f7776');
  // Two rings with pots: beans, and a tall one of stock with its lid askew.
  const pot = (z: number, r: number, h: number, fill: string, shell: string) => {
    b.add(
      new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.03, 16).translate(x, top + 0.015, z),
      '#25292a'
    );
    b.add(
      new THREE.CylinderGeometry(r, r * 0.96, h, 22, 2, true).translate(x, top + 0.03 + h / 2, z),
      shell
    );
    b.add(
      new THREE.CircleGeometry(r * 0.97, 22).rotateX(-Math.PI / 2).translate(x, top + h - 0.005, z),
      fill
    );
    b.add(
      new THREE.TorusGeometry(r, 0.008, 6, 22).rotateX(Math.PI / 2).translate(x, top + 0.03 + h, z),
      '#eef1ee'
    );
    for (const s of [-1, 1])
      b.add(
        new THREE.TorusGeometry(0.035, 0.008, 6, 10, Math.PI)
          .rotateY(Math.PI / 2)
          .rotateX((s * Math.PI) / 2)
          .translate(x, top + h * 0.8, z + s * r),
        '#d7dcda'
      );
  };
  pot(0.42, 0.15, 0.19, '#5b2a18', '#b4bbba');
  pot(0.86, 0.17, 0.3, '#c9812b', '#1f6f8c');
  b.beam([x - 0.02, top + 0.2, 0.42], [x - 0.2, top + 0.42, 0.36], 0.014, '#9b6a3a');
  // Stacked bowls, a crate of limes and a chopping board.
  for (let i = 0; i < 5; i += 1)
    b.add(
      new THREE.CylinderGeometry(0.085, 0.05, 0.035, 18).translate(x, top + 0.02 + i * 0.022, 1.28),
      i % 2 ? CREAM : TEAL
    );
  b.box([0.3, 0.1, 0.36], [x, top + 0.05, 1.66], '#a5713f');
  for (let i = 0; i < 14; i += 1)
    b.add(
      new THREE.SphereGeometry(0.036, 8, 6).translate(
        x - 0.1 + (i % 4) * 0.066,
        top + 0.115 + (i > 9 ? 0.04 : 0),
        1.53 + Math.floor(i / 4) * 0.075
      ),
      shaded('#79a63a', 0.85 + tone(i + 7) * 0.4)
    );
  b.box([0.34, 0.025, 0.3], [x, top + 0.013, -2.2], '#b98247');
  for (let i = 0; i < 3; i += 1)
    b.add(
      new THREE.SphereGeometry(0.05, 12, 8).translate(
        x - 0.06 + i * 0.08,
        top + 0.07,
        -2.24 + i * 0.05
      ),
      i === 1 ? '#c8372b' : '#d9503a'
    );

  // ---- Hood, with its filters, over the plate and the spit ----
  const hood: [number, number] = [-1.75, 0.14];
  const hoodMiddle = (hood[0] + hood[1]) / 2;
  const hoodLong = hood[1] - hood[0];
  const slope = [
    [front - 0.02, 2.16],
    [front - 0.02, 2.24],
    [front + 0.24, 2.52],
    [wall - 0.02, 2.52],
  ] as const;
  for (let i = 0; i + 1 < slope.length; i += 1) {
    const [ax, ay] = slope[i];
    const [bx, by] = slope[i + 1];
    b.add(
      strip(
        spread(hood[0], hood[1], 5).map((z): V3 => [ax, ay, z]),
        spread(hood[0], hood[1], 5).map((z): V3 => [bx, by, z])
      ),
      i === 0 ? '#e7ebe9' : '#bcc4c3'
    );
  }
  for (const [i, z] of hood.entries()) {
    const cheek = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(front - 0.02, 2.16, z),
      new THREE.Vector3(wall - 0.02, 2.16, z),
      new THREE.Vector3(wall - 0.02, 2.52, z),
      new THREE.Vector3(front + 0.24, 2.52, z),
      new THREE.Vector3(front - 0.02, 2.24, z),
    ]);
    cheek.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(10), 2));
    cheek.setIndex(i === 0 ? [0, 2, 1, 0, 3, 2, 0, 4, 3] : [0, 1, 2, 0, 2, 3, 0, 3, 4]);
    cheek.computeVertexNormals();
    b.add(cheek, '#aab2b1');
  }
  plane(depth, hoodLong, [x, 2.2, hoodMiddle], '-y', '#7d8584', 0.3);
  b.box([0.3, 0.24, 0.3], [wall - 0.2, 2.62, -0.85], '#bcc4c3');
  b.add(
    bead(
      spread(hood[0] + 0.02, hood[1] - 0.02, 2).map(
        (z) => new THREE.Vector3(front - 0.02, 2.175, z)
      ),
      spread(0, 1, 2).map(() => new THREE.Vector3(-1, 0, 0)),
      0.04,
      0.02
    ),
    '#f2c35a'
  );
  // Pans and ladles on hooks from the hood's rail.
  b.box([0.014, 0.014, hoodLong - 0.1], [front - 0.045, 2.12, hoodMiddle], '#e4e8e6');
  for (const [z, r, colour] of [
    [-1.62, 0.105, '#2b2f31'],
    [-1.34, 0.085, '#b86a35'],
    [-1.12, 0.07, '#b86a35'],
    [-0.02, 0.085, '#2b2f31'],
  ] as const) {
    b.box([0.012, 0.15, 0.022], [front - 0.045, 2.045, z], colour);
    b.add(
      turned(
        [
          [r, 0.03],
          [r * 0.9, 0.0],
          [0.001, 0.0],
        ],
        18
      )
        .rotateY(Math.PI)
        .translate(front - 0.04, 1.97 - r, z),
      colour
    );
    b.add(
      turned(
        [
          [0.001, -0.004],
          [r * 0.9, -0.004],
          [r, 0.03],
        ],
        18
      )
        .rotateY(Math.PI)
        .translate(front - 0.04, 1.97 - r, z),
      colour
    );
  }
  for (const z of [-0.36, -0.52]) {
    b.box([0.008, 0.24, 0.014], [front - 0.045, 2.0, z], '#d7dcda');
    b.add(
      new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(
        front - 0.045,
        1.88,
        z
      ),
      '#d7dcda'
    );
  }

  // ---- Shelves beside the hood: jars, tins and stacked plates ----
  for (const y of [2.06, 2.36]) {
    b.box([0.26, 0.022, 1.7], [wall - 0.14, y, 1.12], '#9a6a3d');
    for (const z of [0.45, 1.12, 1.8])
      b.box([0.2, 0.05, 0.016], [wall - 0.12, y - 0.034, z], '#4b5253');
  }
  const goods = ['#c8372b', '#e0a63c', '#4f8b3f', '#7a3f22', '#efe2c2', '#2f7f86', '#b8562b'];
  for (let i = 0; i < 13; i += 1) {
    const z = 0.36 + i * 0.123;
    const colour = goods[(i * 3) % goods.length];
    const tall = 0.12 + tone(i + 300) * 0.06;
    b.add(
      new THREE.CylinderGeometry(0.043, 0.043, tall, 12).translate(
        wall - 0.15,
        2.071 + tall / 2,
        z
      ),
      colour
    );
    b.add(
      new THREE.CylinderGeometry(0.036, 0.036, 0.018, 12).translate(wall - 0.15, 2.08 + tall, z),
      i % 2 ? '#d7dcda' : GOLD
    );
  }
  for (let k = 0; k < 3; k += 1)
    for (let i = 0; i < 6; i += 1)
      b.add(
        new THREE.CylinderGeometry(0.105, 0.075, 0.016, 18).translate(
          wall - 0.16,
          2.38 + i * 0.017,
          0.5 + k * 0.27
        ),
        i % 3 === 0 ? TEAL : CREAM
      );
  for (let i = 0; i < 3; i += 1) {
    const z = 1.35 + i * 0.2;
    b.box([0.16, 0.2, 0.17], [wall - 0.15, 2.471, z], ['#c8372b', '#e0a63c', '#2f7f86'][i]);
    b.box([0.004, 0.09, 0.1], [wall - 0.232, 2.475, z], CREAM);
  }

  // ---- Fridge at the back end, dresser at the front end ----
  // Its foot stops short of the wheel well.
  b.box([0.36, 0.48, 0.62], [0.665, K.floorY + 0.24, -2.52], '#dfe5e3');
  b.box([0.75, 1.36, 0.62], [0.86, K.floorY + 1.16, -2.52], '#dfe5e3');
  b.box([0.012, 1.7, 0.5], [0.482, K.floorY + 0.95, -2.52], '#eef2f0');
  b.box([0.03, 0.5, 0.022], [0.465, 1.75, -2.32], '#7d8584');
  // Strings of dried chillies and garlic by the hatch's ends.
  for (const [z, colour] of [
    [-1.98, '#a3241d'],
    [1.08, '#a3241d'],
    [1.2, '#efe6d2'],
  ] as const) {
    b.box([0.006, 0.3, 0.006], [-0.72, 2.55, z], '#6f5a3c');
    for (let i = 0; i < 16; i += 1) {
      const a = i * 2.4;
      const long2 = colour === '#efe6d2' ? 0.03 : 0.05;
      b.add(
        new THREE.ConeGeometry(0.016, long2 * 1.7, 5)
          .rotateX(Math.PI)
          .rotateZ(Math.sin(a) * 0.5)
          .rotateX(Math.cos(a) * 0.5)
          .translate(-0.72 + Math.sin(a) * 0.026, 2.42 - i * 0.022, z + Math.cos(a) * 0.026),
        shaded(colour, 0.85 + tone(i) * 0.3)
      );
    }
  }

  // On the end wall, seen through the window by the cab: a clock, two aprons, a rack.
  const end = K.maxZ - 0.012;
  b.add(
    new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24)
      .rotateX(Math.PI / 2)
      .translate(0.32, 2.14, end),
    TEAL
  );
  b.add(
    new THREE.CircleGeometry(0.128, 24).rotateY(Math.PI).translate(0.32, 2.14, end - 0.017),
    '#fbf4e2'
  );
  b.box([0.012, 0.075, 0.004], [0.32, 2.17, end - 0.02], '#23292a');
  b.box([0.09, 0.01, 0.004], [0.285, 2.14, end - 0.02], '#23292a');
  b.box([1.0, 0.05, 0.025], [-0.45, 2.2, end], '#9a6a3d');
  for (const [ax, colour] of [
    [-0.72, '#c8372b'],
    [-0.36, '#f0e4c8'],
  ] as const) {
    b.box([0.012, 0.03, 0.06], [ax, 2.17, end - 0.03], '#d7dcda');
    b.box([0.07, 0.16, 0.02], [ax, 2.08, end - 0.045], colour);
    b.rolled([0.24, 0.5, 0.05], [ax, 1.78, end - 0.05], colour, 0.02, 0.1);
    b.box([0.13, 0.11, 0.01], [ax, 1.76, end - 0.08], shaded(colour, 0.8));
  }

  // ---- The prep counter under the hatch: tubs of salsa, leaves and cheese ----
  const prep = K.prepY;
  const prepX = -1.06;
  b.box([0.4, 0.04, 2.45], [prepX, prep - 0.02, -0.45], steel);
  b.box(
    [0.36, prep - 0.04 - K.floorY, 0.77 - wells[1]],
    [prepX - 0.02, (prep - 0.04 + K.floorY) / 2, (0.77 + wells[1]) / 2],
    '#7f8887'
  );
  const fills = [
    '#b7271f',
    '#4c8f3a',
    '#f0e4c0',
    '#d98f2b',
    '#e9e3d6',
    '#7fb04b',
    '#8f2f1f',
    '#e7c25a',
  ];
  fills.forEach((colour, i) => {
    const z = -1.62 + i * 0.2;
    b.box([0.27, 0.012, 0.18], [prepX + 0.02, prep + 0.006, z], '#eef1ee');
    b.box([0.24, 0.05, 0.15], [prepX + 0.02, prep + 0.025, z], colour);
    for (let k = 0; k < 7; k += 1)
      b.add(
        new THREE.TetrahedronGeometry(0.022, 0).translate(
          prepX - 0.06 + tone(i * 20 + k) * 0.17,
          prep + 0.056,
          z - 0.05 + tone(i * 31 + k + 5) * 0.1
        ),
        shaded(colour, 0.75 + tone(i * 7 + k) * 0.5)
      );
  });
  // A steel press for the tortillas, and a cloth-lined basket of them.
  b.add(
    new THREE.CylinderGeometry(0.1, 0.1, 0.022, 20).translate(prepX, prep + 0.03, 0.28),
    '#50585a'
  );
  b.add(
    new THREE.CylinderGeometry(0.1, 0.1, 0.018, 20)
      .rotateX(-0.9)
      .translate(prepX, prep + 0.11, 0.34),
    '#6b7476'
  );
  b.add(
    new THREE.CylinderGeometry(0.12, 0.09, 0.09, 18, 1, true).translate(prepX, prep + 0.045, 0.58),
    '#b98247'
  );
  for (let i = 0; i < 6; i += 1)
    b.add(
      new THREE.CylinderGeometry(0.095, 0.095, 0.009, 18).translate(
        prepX,
        prep + 0.06 + i * 0.011,
        0.58
      ),
      shaded('#ecc67d', 0.9 + tone(i + 60) * 0.18)
    );

  const room = lampLit(b.finish({ keepIndices: true }));

  // The lamps themselves, at full strength.
  const lamps = new PlotGeometry();
  lamps.box([0.12, 0.035, 3.3], [-0.25, K.ceilingY - 0.03, -0.45], '#fff1d0');
  for (const z of [-1.35, -0.7, -0.05])
    lamps.add(
      new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16).translate(0.86, 2.185, z),
      '#fff1d0'
    );
  lamps.box([0.012, 0.36, 0.2], [x + 0.15, top + 0.3, spitZ], '#ff8a3a');
  const glow = lamps.finish({ keepIndices: true });
  const all = new PlotGeometry();
  all.parts.push(room, glow);
  return all.finish({ keepIndices: true });
}

/**
 * From across the street: the same outline and colours in two plain shapes, the
 * second the lit room in the hatch.
 */
/** The far truck's grille, lamp glass, plate and wipers, where the near one has them. */
function farFace(paint: PlotGeometry, cab: ReturnType<typeof bodySkin>) {
  const nose = T.cabFront + 0.07;
  const arch = (half: number, bottom: number, crown: number, z: number, colour: string) =>
    paint.add(
      new THREE.ShapeGeometry(new THREE.Shape(grilleOutline(half, bottom, crown))).translate(
        0,
        0,
        z
      ),
      colour
    );
  arch(0.355, 0.565, 1.06, nose + 0.02, CHROME);
  arch(0.3, 0.61, 1.015, nose + 0.026, '#14100f');
  for (let i = -2; i <= 2; i += 1) {
    const x = i * 0.11;
    const top = grilleTop(x, 0.3, 1.015) - 0.01;
    paint.box([0.034, top - 0.62, 0.02], [x, (top + 0.62) / 2, nose + 0.034], CHROME);
  }
  for (const s of [-1, 1])
    paint.add(
      new THREE.CircleGeometry(0.135, 14).translate(s * 0.62, 0.98, T.cabFront + 0.13),
      '#59676b'
    );
  paint.box([0.5, 0.11, 0.012], [0, 0.505, nose + 0.115], '#efe9d8');
  for (const x of [-0.56, 0.12]) {
    const foot = cab.at(cab.front(x, 1.48), 1.48, 0.03);
    const tip = cab.at(cab.front(x + 0.46, 1.54), 1.54, 0.03);
    paint.beam([foot.x, foot.y, foot.z], [tip.x, tip.y, tip.z], 0.022, RUBBER);
  }
}

function buildFar() {
  const paint = new PlotGeometry();
  const glow = new PlotGeometry();
  const side = (
    x: number,
    z: readonly [number, number],
    y: readonly [number, number],
    colour: string,
    into = paint
  ) =>
    into.add(
      new THREE.PlaneGeometry(z[1] - z[0], y[1] - y[0])
        .rotateY((Math.sign(x) * Math.PI) / 2)
        .translate(x, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2),
      colour
    );
  const box = bodySkin(boxRings);
  const hatch = skinOpening(
    box,
    box.side(-1, H.maxZ, 1.5),
    box.side(-1, H.minZ, 1.5),
    H.minY,
    H.maxY
  );
  paint.add(skinPatch(box, { from: 0, to: 8, low: T.sill, high: SIDE_LINE }), RED_DEEP);
  for (const g of skinPanels(box, {
    from: 0,
    to: 8,
    low: SIDE_LINE,
    high: CREAM_BAND,
    openings: [hatch],
  }))
    paint.add(g, RED);
  paint.add(skinPatch(box, { from: 0, to: 8, low: CREAM_BAND, high: 2.785 }), CREAM);
  paint.add(skinCap(box, 2.785, 0.035), CREAM);
  const cab = bodySkin(cabRings);
  const columns = spread(1.05, 3.95, 12);
  paint.add(skinPatch(cab, { from: 0, to: 1.05, low: T.sill, high: 1.38 }), RED);
  paint.add(skinPatch(cab, { from: 3.95, to: 5, low: T.sill, high: 1.38 }), RED);
  paint.add(skinPatch(cab, { from: 1.05, to: 3.95, low: T.sill, high: blaze, columns }), RED);
  paint.add(skinPatch(cab, { from: 1.05, to: 3.95, low: blaze, high: 1.38, columns }), CREAM);
  paint.add(skinPatch(cab, { from: 0, to: 5, low: 1.38, high: 2.53, columns }), CREAM);
  paint.add(skinCap(cab, 2.53, 0.03), CREAM);
  const pane = '#4a5a5b';
  paint.add(skinPatch(cab, { from: 1.55, to: 3.45, low: 1.47, high: 2.17, out: 0.012 }), pane);
  for (const s of [1, -1] as const) {
    const [a, b] = [cab.side(s, 2.66, 1.8), cab.side(s, 3.34, 1.8)].sort((p, q) => p - q);
    paint.add(skinPatch(cab, { from: a, to: b, low: 1.47, high: 2.17, out: 0.012 }), pane);
    for (const z of [T.frontAxleZ, T.rearAxleZ]) {
      const at = s * (T.track + 0.17);
      const disc = (r: number, colour: string, out: number) =>
        paint.add(
          new THREE.CircleGeometry(r, 16)
            .rotateY((s * Math.PI) / 2)
            .translate(s * (T.halfWidth + out), T.wheelRadius, z),
          colour
        );
      paint.add(
        new THREE.CylinderGeometry(T.wheelRadius, T.wheelRadius, 0.3, 16, 1, true)
          .rotateZ(Math.PI / 2)
          .translate(at, T.wheelRadius, z),
        RUBBER
      );
      disc(T.wheelRadius + 0.02, RUBBER, 0.008);
      disc(0.27, CREAM, 0.014);
    }
    paint.add(dome(0.18, 0.06, 14).translate(s * 0.62, 0.98, T.cabFront + 0.06), CHROME);
    paint.box([0.05, 0.24, 0.2], [s * 1.36, 1.88, 3.66], CHROME);
  }
  // ART finForecourt: the grey box goes when finForecourt is on for good.
  if (FORECOURT_FINISH.food) farFace(paint, cab);
  else paint.box([0.56, 0.44, 0.06], [0, 0.82, T.cabFront + 0.08], '#5d6362');
  paint.add(
    skinBead(
      cab,
      spread(1.02, 3.98, 10).map((u): SkinPoint => [u, 0.51]),
      0.17,
      0.11
    ),
    CHROME
  );
  side(-T.halfWidth - 0.012, [1.28, 2.12], [1.5, 2.26], pane);
  const A = TACO_AWNING;
  const wide = (A.maxZ - A.minZ) / A.stripes;
  const [inX, outX] = [-T.halfWidth, A.barX];
  for (let i = 0; i < A.stripes; i += 1) {
    const [from, to] = [A.minZ + i * wide, A.minZ + (i + 1) * wide];
    const line = (z: number, lift: number): V3[] => [
      [inX, A.wallY + lift, z],
      [outX, A.barY + lift, z],
    ];
    const colour = i % 2 ? CREAM : '#e07b2c';
    paint.add(strip(line(to, 0.006), line(from, 0.006)), colour);
    paint.add(strip(line(from, -0.006), line(to, -0.006)), i % 2 ? '#cdbf9f' : '#a9581f');
    side(outX, [from, to], [A.barY - 0.15, A.barY], colour);
  }
  const middle = (H.minZ + H.maxZ) / 2;
  paint.box(
    [H.shelfOut, 0.05, H.maxZ - H.minZ + 0.1],
    [H.x - H.shelfOut / 2, H.minY - 0.03, middle],
    STEEL
  );

  // The room: its tiled wall, painted band, hood, shelves and counter where they are.
  const room: [number, number] = [K.minZ, K.maxZ];
  const back = -(K.halfWidth - 0.02);
  const wall = (y: [number, number], z: [number, number], colour: string, x = -back) =>
    glow.add(
      new THREE.PlaneGeometry(z[1] - z[0], y[1] - y[0])
        .rotateY(-Math.PI / 2)
        .translate(x, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2),
      colour
    );
  wall([K.rangeY, 2.7], room, '#e3c89a');
  wall([1.83, 1.97], room, '#9a8a55', 1.25);
  wall([2.16, 2.5], [-1.75, 0.14], '#a89a80', 0.7);
  wall([2.06, 2.22], [0.3, 1.95], '#8f5a34', 1.1);
  wall([1.53, 1.98], [-0.26, 0.02], '#8a4119', 0.95);
  wall([1.53, 1.84], [0.69, 1.03], '#225a68', 0.95);
  wall([K.floorY, K.rangeY], room, '#6a6459', 0.62);
  const high = K.ceilingY - K.floorY;
  const [wide2, long, centre] = [2 * K.halfWidth, K.maxZ - K.minZ, (K.minZ + K.maxZ) / 2];
  for (const [w, h, turnX, turnY, at, colour] of [
    [wide2, long, Math.PI / 2, 0, [0, K.ceilingY, centre], '#c9ac7c'],
    [wide2, long, -Math.PI / 2, 0, [0, H.minY - 0.02, centre], '#8a7f6a'],
    [wide2, high, 0, 0, [0, K.floorY + high / 2, K.minZ], '#b7a67f'],
    [wide2, high, 0, Math.PI, [0, K.floorY + high / 2, K.maxZ], '#b7a67f'],
  ] as const)
    glow.add(
      new THREE.PlaneGeometry(w, h).rotateX(turnX).rotateY(turnY).translate(at[0], at[1], at[2]),
      colour
    );
  glow.add(
    new THREE.PlaneGeometry(K.halfWidth - 0.62, long)
      .rotateX(-Math.PI / 2)
      .translate((K.halfWidth + 0.62) / 2, K.rangeY, centre),
    '#a59c86'
  );
  return { paint: paint.finish({ keepIndices: true }), glow: glow.finish({ keepIndices: true }) };
}

/** Ground the ceiling lamps reach, over the shelf's edge and under the awning's. */
function buildLitGround(): THREE.BufferGeometry {
  const [near, far, from, to] = [-1.9, -7.6, -5.4, 4.4];
  const ground = new THREE.PlaneGeometry(near - far, to - from, 14, 22)
    .rotateX(-Math.PI / 2)
    .translate((near + far) / 2, 0.06, (from + to) / 2);
  const p = ground.getAttribute('position');
  const colour = new Float32Array(p.count * 3);
  const step = (edge: number, soft: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - edge) / soft + 0.5));
    return t * t * (3 - 2 * t);
  };
  const tarmac = new THREE.Color('#5b5f63');
  for (let i = 0; i < p.count; i += 1) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    let light = 0;
    for (const lamp of KITCHEN_LAMPS) {
      const [lx, ly, lz] = lamp.at;
      // Where this ray crosses the shelf's edge, the awning's bar and the hatch's sides.
      const cross = (plane: number) => (plane - lx) / (x - lx);
      const overShelf = ly * (1 - cross(H.x - H.shelfOut)) - H.minY;
      const underBar = TACO_AWNING.barY - 0.15 - ly * (1 - cross(TACO_AWNING.barX));
      const atHatch = lz + (z - lz) * cross(H.x);
      const d2 = (x - lx) ** 2 + ly ** 2 + (z - lz) ** 2;
      light +=
        ((lamp.power * ly) / Math.sqrt(d2) / d2) *
        step(0.02, 0.24, overShelf) *
        step(0, 0.2, underBar) *
        step(H.minZ, 0.4, atHatch) *
        step(-H.maxZ, 0.4, -atHatch);
    }
    // Nothing may still be lit where the sheet ends.
    const fade = (d: number, over: number) => step(0, 1, d / over - 0.5);
    const edge = fade(x - far, 3) * fade(z - from, 2) * fade(to - z, 2) * 26;
    colour.set(
      [tarmac.r, tarmac.g * 0.8, tarmac.b * 0.56].map((c) => c * light * edge),
      i * 3
    );
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return ground;
}

/** The kitchen's light on what is outside the hatch: the shelf, the awning and the ground. */
function buildSpill(): THREE.BufferGeometry {
  const { paint, matt } = tacoTruckBody();
  // The shelf is one long board with corners only at its ends: its top again, in small squares.
  const long = H.maxZ - H.minZ + 0.06;
  const board = new THREE.PlaneGeometry(H.shelfOut, long, 6, 16)
    .rotateX(-Math.PI / 2)
    .translate(H.x - H.shelfOut / 2 - 0.014, H.minY, (H.maxZ + H.minZ) / 2);
  const steel = new THREE.Color(STEEL);
  const plate = new Float32Array(board.getAttribute('position').count * 3);
  for (let i = 0; i < plate.length; i += 3) plate.set([steel.r, steel.g, steel.b], i);
  board.setAttribute('color', new THREE.BufferAttribute(plate, 3));
  const outside = lampLitCopy(
    [paint, matt, board],
    [-1.4, -0.5, 0.4].map((z) => ({ at: [-1.1, 2.02, z] as const, power: 0.75 })),
    { keep: ({ x, y }) => x < H.x - 0.012 && y > H.minY - 0.05 }
  );
  const ground = buildLitGround();
  const both = mergeGeometries([outside, ground.deleteAttribute('normal')], false)!;
  outside.dispose();
  board.dispose();
  ground.dispose();
  return both;
}

let spill: THREE.BufferGeometry | null = null;
let body: ReturnType<typeof buildBody> | null = null;
let kitchen: THREE.BufferGeometry | null = null;
let far: ReturnType<typeof buildFar> | null = null;
/** Shared; never dispose. */
export const tacoTruckBody = () => (body ??= buildBody());
export const tacoTruckKitchen = () => (kitchen ??= buildKitchen());
export const tacoTruckSpill = () => (spill ??= buildSpill());
export const tacoTruckFar = () => (far ??= buildFar());
