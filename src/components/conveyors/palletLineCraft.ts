import * as THREE from 'three';
import {
  BRIDGE,
  LANE,
  PALLET_ARM_FOOT,
  PALLET_LIFT,
  PALLET_RUN_TOP,
  PALLET_STATION,
  PALLET_STORE,
  PICK_TABLE,
  RING,
  TURNTABLE,
  WRAP_MAST,
} from '../../constants/palletLineLayout';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { ringRotorPlot, flourStreamPlot } from './ringPackerCraft';
import { ARM } from './sackArmMotion';

/**
 * THE METALWORK OF THE PALLET LINE (B1), in world metres. What stands still is
 * one mesh. What moves is one skinned mesh of rigid parts, each on its own bone:
 * the ring, a stream of flour at each spout, the turntable, the film's carriage
 * and the lift's shutter.
 */
const DARK = '#29323a';
const INSIDE = '#10161a';
const TEAL = '#24544e';
const CREAM = '#d9d4c4';
const STEEL = '#a3adb2';
const POST = '#5d6a71';
const RED = '#b3261e';
const YELLOW = '#d0a02c';
const RUBBER = '#20262a';
const FILM = '#c6d6dc';

const rod = (length: number, radius: number, sides = 8) =>
  new THREE.CylinderGeometry(radius, radius, length, sides, 1);

type At = [number, number, number];

/** A straight bed of rollers between two channels, along x or z. */
function bed(
  g: PlotGeometry,
  along: 'x' | 'z',
  [from, to]: readonly [number, number],
  middle: number,
  half: number,
  top: number,
  pitch: number,
  { guide = 0, radius = 0.036 }: { guide?: number; radius?: number } = {}
) {
  const length = Math.abs(to - from);
  const centre = (from + to) / 2;
  const at = (a: number, y: number, b: number): At =>
    along === 'x' ? [centre + a, y, middle + b] : [middle + b, y, centre + a];
  const size = (a: number, y: number, b: number): At => (along === 'x' ? [a, y, b] : [b, y, a]);
  for (const side of [-1, 1]) {
    g.box(size(length, 0.11, 0.04), at(0, top - 0.06, side * (half + 0.02)), TEAL);
    if (!guide) continue;
    g.box(size(length - 0.04, 0.028, 0.022), at(0, top + guide, side * (half + 0.03)), STEEL);
    const posts = Math.max(2, Math.round(length / 0.9));
    for (let i = 0; i < posts; i++)
      g.box(
        size(0.028, guide + 0.04, 0.016),
        at((i / (posts - 1) - 0.5) * (length - 0.2), top + guide / 2 - 0.02, side * (half + 0.048)),
        DARK
      );
  }
  const count = Math.max(1, Math.floor((length - 0.04) / pitch));
  for (let i = 0; i < count; i++) {
    // Its ends are inside the channels, so it has none.
    const roller = new THREE.CylinderGeometry(radius, radius, half * 2, 7, 1, true);
    if (along === 'x') roller.rotateX(Math.PI / 2);
    else roller.rotateZ(Math.PI / 2);
    g.add(roller.translate(...at((i - (count - 1) / 2) * pitch, top - radius, 0)), STEEL);
  }
  g.box(size(length, 0.01, half * 2), at(0, top - 0.105, 0), INSIDE);
}

function legs(g: PlotGeometry, spots: readonly (readonly [number, number])[], top: number) {
  for (const [x, z] of spots) {
    g.box([0.06, top, 0.06], [x, top / 2, z], DARK);
    g.box([0.15, 0.016, 0.15], [x, 0.008, z], DARK);
  }
}

/** Over the main belt, round to the west, and down onto the long rollers. */
function bridge(g: PlotGeometry) {
  const { x, halfWidth: w, top, turnRadius: r } = BRIDGE;
  const bend = LANE.z + r;
  bed(g, 'z', [bend, BRIDGE.fromZ], x, w, top, 0.115, { guide: 0.1 });
  legs(
    g,
    [
      [x - w - 0.02, -13.75],
      [x + w + 0.02, -13.75],
      [x - w - 0.02, -17.44],
      [x + w + 0.02, -17.44],
    ],
    top - 0.1
  );
  for (const z of [-13.75, -17.44]) g.box([w * 2, 0.05, 0.05], [x, 0.36, z], DARK);

  // The turn: a fan of rollers between two bent channels.
  const cx = x - r;
  const fan = 11;
  for (let i = 0; i < fan; i++) {
    const a = ((i + 0.5) / fan) * (Math.PI / 2);
    const roller = new THREE.CylinderGeometry(0.036, 0.024, w * 2, 7, 1, true)
      .rotateZ(-Math.PI / 2)
      .translate(r, 0, 0)
      .rotateY(a)
      .translate(cx, top - 0.036, bend);
    g.add(roller, STEEL);
  }
  const steps = 10;
  for (const [radius, colour, height, y, thick] of [
    [r - w - 0.02, TEAL, 0.11, top - 0.06, 0.04],
    [r + w + 0.02, TEAL, 0.11, top - 0.06, 0.04],
    [r - w - 0.03, STEEL, 0.028, top + 0.1, 0.022],
    [r + w + 0.03, STEEL, 0.028, top + 0.1, 0.022],
  ] as const)
    for (let i = 0; i < steps; i++) {
      const a = ((i + 0.5) / steps) * (Math.PI / 2);
      const chord = 2 * (radius + thick / 2) * Math.tan(Math.PI / 4 / steps);
      g.add(
        new THREE.BoxGeometry(thick, height, chord + 0.004)
          .translate(radius, 0, 0)
          .rotateY(a)
          .translate(cx, y, bend),
        colour
      );
    }
  for (const a of [0.35, 1.2])
    for (const radius of [r - w - 0.045, r + w + 0.045])
      g.box(
        [0.022, 0.15, 0.022],
        [cx + Math.cos(a) * radius, top + 0.035, bend - Math.sin(a) * radius],
        DARK
      );

  // The slope down.
  const from = cx;
  const to = cx - 0.82;
  const drop = top - LANE.top + 0.02;
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.6) / 7;
    g.add(
      rod(w * 2 + 0.05, 0.03)
        .rotateX(Math.PI / 2)
        .translate(from + (to - from) * t, top - 0.03 - drop * t * t * (3 - 2 * t), LANE.z),
      STEEL
    );
  }
  for (const s of [-1, 1])
    g.beam(
      [from, top - 0.05, LANE.z + s * (w + 0.03)],
      [to, LANE.top - 0.02, LANE.z + s * (w + 0.03)],
      0.045,
      TEAL
    );
}

/** Rails that bring the sacks to two lanes, held from the long bed's own side rails. */
function lanes(g: PlotGeometry) {
  const y = LANE.top + 0.13;
  const start = BRIDGE.x - BRIDGE.turnRadius - 0.5;
  const spread = start - 1.5;
  const wall = CONVEYOR_LAYOUT.roller.width / 2 - 0.29;
  for (const s of [-1, 1]) {
    const near = LANE.z + s * (BRIDGE.halfWidth + 0.03);
    const wide = LANE.z + s * LANE.halfWidth;
    for (const lift of [0, 0.075]) {
      g.beam([start, y + lift, near], [spread, y + lift, wide], 0.026, STEEL);
      g.beam([spread, y + lift, wide], [LANE.stopX, y + lift, wide], 0.026, STEEL);
    }
    for (let x = start - 0.1; x > LANE.stopX + 0.2; x -= 1.32) {
      const t = Math.min(1, (start - x) / 1.5);
      const z = near + (wide - near) * t;
      const outer = x > PICK_TABLE.maxX ? LANE.z + s * wall : LANE.z + s * 0.6;
      g.box([0.035, 0.12, 0.03], [x, y + 0.035, z + s * 0.024], DARK);
      g.box([0.03, 0.025, Math.abs(outer - z)], [x, y + 0.02, (outer + z) / 2 + s * 0.02], DARK);
      g.box([0.045, 0.2, 0.035], [x, y - 0.06, outer], DARK);
    }
  }
}

/** The table in front of the arm: the long bed carried on, with a stop at its end. */
function pickTable(g: PlotGeometry) {
  const { minX, maxX } = PICK_TABLE;
  bed(g, 'x', [minX, maxX], LANE.z, 0.56, LANE.top - 0.004, 0.105);
  g.rolled([0.07, 0.26, 1.2], [minX - 0.02, LANE.top + 0.01, LANE.z], DARK, 0.012);
  g.box([0.022, 0.12, 0.96], [LANE.stopX - 0.012, LANE.top + 0.09, LANE.z], RUBBER);
  legs(
    g,
    [
      [minX + 0.12, LANE.z - 0.52],
      [minX + 0.12, LANE.z + 0.52],
      [maxX - 0.2, LANE.z - 0.52],
      [maxX - 0.2, LANE.z + 0.52],
    ],
    LANE.top - 0.11
  );
  for (const s of [-1, 1])
    g.box([maxX - minX - 0.3, 0.05, 0.05], [(minX + maxX) / 2, 0.3, LANE.z + s * 0.52], DARK);
  // An eye that sees the pair arrive.
  g.box([0.06, 0.09, 0.05], [LANE.stopX + 0.2, LANE.top + 0.16, LANE.z + 0.56], YELLOW);
  g.box([0.03, 0.2, 0.03], [LANE.stopX + 0.2, LANE.top + 0.04, LANE.z + 0.59], DARK);
}

function armPost(g: PlotGeometry) {
  const { x, z, half } = PALLET_ARM_FOOT;
  g.rolled([half * 2, 0.035, half * 2], [x, 0.0175, z], DARK, 0.008);
  const tall = ARM.shoulderY - 0.62;
  g.add(new THREE.CylinderGeometry(0.2, 0.25, tall, 18).translate(x, tall / 2 + 0.03, z), POST);
  for (const y of [0.06, ARM.shoulderY - 0.6])
    g.add(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18).translate(x, y, z), POST);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(
      rod(0.03, 0.022, 6).translate(x + Math.sin(a) * 0.27, 0.095, z + Math.cos(a) * 0.27),
      STEEL
    );
  }
}

/** Low rollers from under the empty pallets to the arm, the turntable and the lift. */
function palletRun(g: PlotGeometry) {
  const top = PALLET_RUN_TOP;
  const { x, z } = PALLET_STATION;
  const half = 0.42;
  const low = { radius: 0.032 };
  bed(g, 'x', [TURNTABLE.x + 0.86, x + 0.47], z, half, top, 0.13, low);
  bed(g, 'x', [PALLET_LIFT.maxX - 0.1, TURNTABLE.x - 0.86], z, half, top, 0.13, low);
  bed(g, 'z', [PALLET_STORE.z - 0.42, z - 0.5], x, 0.46, top, 0.13, low);
  // Backstop the pallet is squared up against.
  g.rolled([1.0, 0.16, 0.05], [x, 0.16, z + 0.5], YELLOW, 0.012);
  g.rolled([0.05, 0.2, 0.9], [x + 0.51, 0.14, z], DARK, 0.012);
  // The store: four corner posts, a tie at the head and a skirt round its foot.
  const s = PALLET_STORE;
  for (const dx of [-0.52, 0.52])
    for (const dz of [-0.46, 0.46]) {
      g.rolled([0.075, 1.32, 0.075], [s.x + dx, 0.66, s.z + dz], YELLOW, 0.012);
      g.box([0.15, 0.016, 0.15], [s.x + dx, 0.008, s.z + dz], DARK);
    }
  for (const dx of [-0.52, 0.52]) {
    g.box([0.045, 0.05, 0.92], [s.x + dx, 1.28, s.z], YELLOW);
    g.box([0.03, 0.2, 0.86], [s.x + dx, 0.17, s.z], DARK);
  }
  g.box([1.04, 0.05, 0.045], [s.x, 1.28, s.z - 0.46], YELLOW);
  g.box([1.0, 0.2, 0.03], [s.x, 0.17, s.z - 0.46], DARK);
  // The forks that hold the stack while one slides out.
  for (const dx of [-0.47, 0.47])
    g.box([0.08, 0.014, 0.5], [s.x + dx, PALLET_RUN_TOP + 0.128, s.z], STEEL);
}

/** The wrapper's base and mast. */
function wrapper(g: PlotGeometry) {
  const { x, z, radius } = TURNTABLE;
  g.add(
    new THREE.CylinderGeometry(radius + 0.03, radius + 0.06, 0.09, 40).translate(x, 0.045, z),
    DARK
  );
  const mast = WRAP_MAST;
  g.rolled([0.62, 0.09, 1.0], [x, 0.045, mast.z + 0.12], DARK, 0.014);
  g.rolled([0.26, mast.height, 0.2], [x, mast.height / 2, mast.z], TEAL, 0.024);
  // The rack the carriage climbs, between two bright rails.
  for (const s of [-1, 1])
    g.box(
      [0.03, mast.height - 0.24, 0.03],
      [x + s * 0.07, mast.height / 2 + 0.06, mast.z + 0.112],
      STEEL
    );
  g.box([0.07, mast.height - 0.24, 0.012], [x, mast.height / 2 + 0.06, mast.z + 0.103], INSIDE);
  g.rolled([0.32, 0.1, 0.26], [x, mast.height + 0.03, mast.z], CREAM, 0.018);
  // The mast's back, which the walk behind the line sees: a cover plate, the
  // carriage's motor, its cable down to the floor, and a yellow band.
  const back = mast.z - 0.1;
  g.rolled([0.19, 0.92, 0.03], [x, 1.32, back - 0.008], CREAM, 0.01);
  for (const y of [0.92, 1.72])
    for (const s of [-1, 1]) g.box([0.02, 0.02, 0.012], [x + s * 0.07, y, back - 0.026], DARK);
  for (let k = 0; k < 4; k++) g.box([0.12, 0.014, 0.01], [x, 1.52 + k * 0.035, back - 0.024], DARK);
  g.rolled([0.2, 0.24, 0.14], [x, 1.98, back - 0.06], DARK, 0.014);
  g.add(
    rod(0.16, 0.055, 12)
      .rotateX(Math.PI / 2)
      .translate(x, 1.98, back - 0.19),
    STEEL
  );
  g.beam([x + 0.08, 1.88, back - 0.03], [x + 0.08, 0.1, back - 0.03], 0.024, RUBBER);
  g.rolled([0.27, 0.12, 0.21], [x, 0.52, mast.z], YELLOW, 0.026);
  // Its cabinet's vents and hinges.
  for (let k = 0; k < 4; k++)
    g.box([0.2, 0.014, 0.008], [x + 0.36, 0.98 + k * 0.04, mast.z - 0.102], DARK);
  g.box([0.3, 0.012, 0.008], [x + 0.36, 1.36, mast.z - 0.102], DARK);
  // Its cabinet: a screen, two buttons and a stop.
  g.rolled([0.36, 0.62, 0.2], [x + 0.36, 1.16, mast.z], CREAM, 0.016);
  for (const y of [0.98, 1.34]) g.box([0.14, 0.05, 0.08], [x + 0.17, y, mast.z - 0.02], DARK);
  g.box([0.24, 0.16, 0.012], [x + 0.36, 1.31, mast.z + 0.103], '#7fa89a');
  for (const [dx, colour] of [
    [-0.08, '#4d8f5b'],
    [0, STEEL],
    [0.08, RED],
  ] as const)
    g.add(
      rod(0.03, 0.022, 10)
        .rotateX(Math.PI / 2)
        .translate(x + 0.36 + dx, 1.12, mast.z + 0.11),
      colour
    );
}

/** The pallet lift, in the manner of the sack lift at the other end of the belt. */
function palletLift(g: PlotGeometry) {
  const { minX, maxX, minZ, maxZ, height } = PALLET_LIFT;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const length = maxX - minX;
  const width = maxZ - minZ;
  g.box([length - 0.04, 0.08, width - 0.04], [cx, 0.04, cz], DARK);
  for (const x of [minX + 0.045, maxX - 0.045])
    for (const z of [minZ + 0.045, maxZ - 0.045])
      g.rolled([0.09, height - 0.06, 0.09], [x, 0.06 + (height - 0.06) / 2, z], TEAL, 0.014);
  for (const z of [minZ + 0.045, maxZ - 0.045])
    for (const y of [0.13, height - 0.05])
      g.rolled([length - 0.16, 0.1, 0.09], [cx, y, z], TEAL, 0.014);
  for (const x of [minX + 0.045, maxX - 0.045])
    g.rolled([0.09, 0.1, width - 0.16], [x, height - 0.05, cz], TEAL, 0.014);
  g.rolled([length + 0.05, 0.07, width + 0.05], [cx, height + 0.02, cz], CREAM, 0.02);
  g.rolled([0.5, 0.2, 0.44], [cx - 0.1, height + 0.15, cz], DARK, 0.02);
  g.add(
    rod(0.3, 0.12, 16)
      .rotateX(Math.PI / 2)
      .translate(cx + 0.28, height + 0.17, cz),
    STEEL
  );
  // Closed sides and back, each with a door, louvres and a handle.
  for (const side of [-1, 1]) {
    const z = side < 0 ? minZ + 0.035 : maxZ - 0.035;
    const face = z + side * 0.028;
    g.rolled([length - 0.2, height - 0.32, 0.05], [cx, height / 2 + 0.04, z], CREAM, 0.012);
    g.box([0.012, height - 0.42, 0.008], [cx, height / 2 + 0.04, face], DARK);
    for (let k = 0; k < 5; k++) g.box([0.46, 0.02, 0.01], [cx + 0.34, 0.36 + k * 0.05, face], DARK);
    g.box([0.04, 0.16, 0.014], [cx - 0.08, 1.06, face], DARK);
    g.rolled([0.024, 0.14, 0.024], [cx - 0.08, 1.05, face + side * 0.035], STEEL, 0.006);
    // Down it goes: an arrow in the sign writer's yellow.
    const arrow = new THREE.Shape();
    arrow.moveTo(-0.07, 0.16);
    arrow.lineTo(0.07, 0.16);
    arrow.lineTo(0.07, -0.02);
    arrow.lineTo(0.16, -0.02);
    arrow.lineTo(0, -0.18);
    arrow.lineTo(-0.16, -0.02);
    arrow.lineTo(-0.07, -0.02);
    arrow.closePath();
    const plate = new THREE.ShapeGeometry(arrow).toNonIndexed();
    if (side < 0) plate.rotateY(Math.PI);
    g.add(plate.translate(cx - 0.36, 1.56, face + side * 0.004), YELLOW);
  }
  g.rolled([0.05, height - 0.32, width - 0.2], [minX + 0.035, height / 2 + 0.04, cz], CREAM, 0.012);
  // The mouth: cheeks, a drum for the shutter, and dark behind it.
  const half = MOUTH.half;
  const cheek = (width - 0.18) / 2 - half;
  for (const s of [-1, 1]) {
    g.rolled(
      [0.06, MOUTH.top, cheek],
      [maxX - 0.035, MOUTH.top / 2 + 0.06, cz + s * (half + cheek / 2)],
      CREAM,
      0.012
    );
    g.box(
      [0.03, MOUTH.top - 0.12, 0.035],
      [maxX + 0.004, MOUTH.top / 2 + 0.06, cz + s * (half + 0.012)],
      DARK
    );
  }
  g.rolled(
    [0.16, height - 0.1 - MOUTH.top, half * 2 + 0.22],
    [maxX - 0.02, (height - 0.1 + MOUTH.top) / 2, cz],
    TEAL,
    0.024
  );
  g.box([0.02, MOUTH.top, width - 0.2], [minX + 0.08, MOUTH.top / 2 + 0.08, cz], INSIDE);
  g.box([length - 0.2, 0.02, half * 2 + 0.2], [cx, MOUTH.top + 0.05, cz], INSIDE);
  for (const s of [-1, 1])
    g.box(
      [length - 0.2, MOUTH.top, 0.02],
      [cx, MOUTH.top / 2 + 0.08, cz + s * (half + 0.04)],
      INSIDE
    );
}
/** The lift's mouth. */
const MOUTH = { half: 0.55, top: 1.56 } as const;

/** A waist-high rail along the belt side, and an emergency stop on its end post. */
function guard(g: PlotGeometry) {
  const z = PALLET_STATION.z + 1.08;
  const from = PALLET_STATION.x + 0.85;
  const to = PALLET_LIFT.maxX + 0.12;
  const posts = 5;
  for (let i = 0; i < posts; i++) {
    const x = from + ((to - from) * i) / (posts - 1);
    g.rolled([0.07, 1.06, 0.07], [x, 0.53, z], YELLOW, 0.012);
    g.box([0.16, 0.016, 0.16], [x, 0.008, z], DARK);
  }
  for (const y of [0.52, 1.02])
    g.rolled([from - to, 0.045, 0.04], [(from + to) / 2, y, z], YELLOW, 0.012);
  g.rolled([0.11, 0.15, 0.1], [from, 1.14, z], YELLOW, 0.016);
  g.add(rod(0.05, 0.036, 12).translate(from, 1.235, z), RED);
}

export function createPalletLineGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  bridge(g);
  lanes(g);
  pickTable(g);
  armPost(g);
  palletRun(g);
  wrapper(g);
  palletLift(g);
  guard(g);
  const geometry = g.finish({ keepIndices: true });
  geometry.name = 'pallet-line';
  return geometry;
}

/** The bones of what moves: the ring, eight streams, then the three below. */
export const MOVING = {
  ring: 0,
  stream: 1,
  table: 1 + RING.spouts,
  carriage: 2 + RING.spouts,
  shutter: 3 + RING.spouts,
  count: 4 + RING.spouts,
} as const;
/** Where the shutter rolls up from, and the film's roll on its carriage. */
export const SHUTTER_AT = [PALLET_LIFT.maxX - 0.01, MOUTH.top + 0.02, PALLET_STATION.z] as const;
export const FILM_ROLL = { x: WRAP_MAST.x - 0.3, z: WRAP_MAST.z + 0.33, half: 0.25 } as const;

/** Where each moving part stands at rest, and the skin is bound. */
export const MOVING_REST: readonly (readonly [number, number, number])[] = [
  ...Array.from({ length: 1 + RING.spouts }, () => [RING.x, 0, RING.z] as const),
  [TURNTABLE.x, 0, TURNTABLE.z],
  [WRAP_MAST.x, 1, WRAP_MAST.z],
  SHUTTER_AT,
];

export function createPalletLineMovingGeometry(): THREE.BufferGeometry {
  const plots: PlotGeometry[] = [ringRotorPlot()];
  for (let i = 0; i < RING.spouts; i++) plots.push(flourStreamPlot());

  // The table's own disc: chequer bars and two yellow marks, so its turning shows.
  const table = new PlotGeometry();
  const top = PALLET_RUN_TOP;
  table.add(
    new THREE.CylinderGeometry(TURNTABLE.radius, TURNTABLE.radius, 0.05, 40).translate(
      0,
      top - 0.04,
      0
    ),
    STEEL
  );
  for (let i = -5; i <= 5; i++) {
    const b = i * 0.13;
    const half = Math.sqrt(0.74 ** 2 - b * b);
    table.box([0.034, 0.02, half * 2], [b, top - 0.012, 0], DARK);
  }
  for (const s of [-1, 1]) table.box([0.16, 0.012, 0.09], [s * 0.72, top - 0.008, 0], YELLOW);
  plots.push(table);

  // The carriage: a yoke round the film's roll, the film's own core showing at both ends.
  const c = new PlotGeometry();
  const rx = FILM_ROLL.x - WRAP_MAST.x;
  const rz = FILM_ROLL.z - WRAP_MAST.z;
  c.rolled([0.3, 0.34, 0.08], [0, 0, 0.17], YELLOW, 0.016);
  c.rolled([0.26, 0.2, 0.05], [rx * 0.55, 0, 0.17], YELLOW, 0.012);
  for (const s of [-1, 1]) {
    c.rolled([0.12, 0.03, rz - 0.06], [rx, s * 0.285, (rz + 0.12) / 2 + 0.03], DARK, 0.008);
    c.add(rod(0.05, 0.03, 12).translate(rx, s * 0.265, rz), DARK);
  }
  c.add(rod(0.5, 0.085, 20).translate(rx, 0, rz), FILM);
  c.add(rod(0.5, 0.018, 10).translate(rx + 0.1, 0, rz + 0.06), STEEL);
  c.add(rod(0.5, 0.018, 10).translate(rx + 0.15, 0, rz + 0.02), STEEL);
  plots.push(c);

  // The shutter hangs from its drum. Slats, with a rubber foot.
  const shutter = new PlotGeometry();
  const slats = 13;
  const drop = MOUTH.top - 0.08;
  for (let i = 0; i < slats; i++)
    shutter.rolled(
      [0.03, drop / slats - 0.008, MOUTH.half * 2 - 0.02],
      [0, -((i + 0.5) / slats) * drop, 0],
      i === slats - 2 ? YELLOW : POST,
      0.01
    );
  shutter.box([0.036, 0.03, MOUTH.half * 2 - 0.02], [0, -drop + 0.004, 0], RUBBER);
  plots.push(shutter);

  const merged = new PlotGeometry();
  const bones: number[] = [];
  plots.forEach((plot, bone) => {
    const part = plot.finish({ keepIndices: true });
    part.translate(...MOVING_REST[bone]);
    merged.parts.push(part);
    for (let i = part.getAttribute('position').count; i > 0; i--) bones.push(bone, 0, 0, 0);
  });
  const geometry = merged.finish({ keepIndices: true });
  geometry.name = 'pallet-line-moving';
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  const weights = new Float32Array(bones.length);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  return geometry;
}
