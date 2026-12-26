/**
 * THE COVERED TROUGHS (art entry B12) that take the wheat from the two grates in
 * the yard to the elevator's foot: a chain conveyor in a trench, closed by steel
 * plates that lie level with the paving, so lorries and people go straight over.
 *
 * World metres. The one from the receiving grate comes up out of the ground
 * beside the elevator and climbs, cased, into the hopper on its boot.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../../constants/millLivery';
import { EXTERIOR_LAYERS } from '../../../constants/renderLayers';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../../constants/accessibilityLayout';
import { ELEVATOR_HOPPER, TROUGH_CLIMB } from '../../../constants/grainElevatorLayout';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import type { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { GRATE, RECEIVING_STAND } from '../../truckbay/grainIntakeParts';
import { YARD_INTAKE } from '../serviceYardDressingLayout';
import { madeOnce, quads } from './partShapes';

export type PlanPoint = readonly [number, number];

const [towerX, , towerZ] = SITE_LAYOUT.bulkStorage.elevator.position;
const HOPPER = ELEVATOR_HOPPER;

const { grate } = YARD_INTAKE;
/** Clear of the receiving kerb, and of the painted border of the yard's own grate. */
const receivingEdge = RECEIVING_STAND.x + GRATE.halfWidth + GRATE.kerb + 0.02;
const RECEIVING_LINE = RECEIVING_STAND.z - GRATE.z - 0.5;

export const TROUGH = { width: 0.62, kerb: 0.12, plate: 1.25, gap: 0.03, top: 0.004 } as const;

const CLIMB_FROM = TROUGH_CLIMB.x;
export const TROUGH_ROUTES: Readonly<Record<'receiving' | 'yard', readonly PlanPoint[]>> = {
  receiving: [
    [receivingEdge, RECEIVING_LINE],
    [CLIMB_FROM, RECEIVING_LINE],
    [CLIMB_FROM, HOPPER.z],
  ],
  yard: [
    [grate.x - grate.width / 2 - YARD_INTAKE.border - 0.02, grate.z],
    [76.9, grate.z],
    [76.9, towerZ],
    [towerX + 5.55, towerZ],
  ],
};

/** Chequer plate, darker than any paving in the yard, between kerbs that are paler. */
const PLATE = ['#585d5c', '#525756', '#5f6462'] as const;
const KERB = '#b4b0a4';
const GUARD_RAIL = '#c99a26';
const { green, greenDeep, steel } = MILL_LIVERY;
const GROUND = EXTERIOR_LAYERS.ground;

/** The straight runs of a route, each stopped short of the square lid at a corner. */
export function troughRuns(route: readonly PlanPoint[]): { from: PlanPoint; to: PlanPoint }[] {
  const half = TROUGH.width / 2 + TROUGH.kerb;
  return route.slice(1).map((to, i) => {
    const from = route[i];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const a = i > 0 ? half : 0;
    const b = i + 2 < route.length ? half : 0;
    return {
      from: [from[0] + ux * a, from[1] + uz * a] as const,
      to: [to[0] - ux * b, to[1] - uz * b] as const,
    };
  });
}

/** The green walk from the hall's back door is painted straight over the plates: metres of x it takes. */
const backDoor = PERSONNEL_DOORS.find((door) => door.outward < 0)!;
const PAINTED_WALK = [
  backDoor.x - PERSONNEL_DOOR.walkWidth / 2,
  backDoor.x + PERSONNEL_DOOR.walkWidth / 2,
] as const;

/** The lengths of a route that are seen: its straight runs, less what lies under the painted walk. */
export function openRuns(route: readonly PlanPoint[]): { from: PlanPoint; to: PlanPoint }[] {
  const [a, b] = PAINTED_WALK;
  const { wallZ, assembly } = backDoor;
  return troughRuns(route).flatMap(({ from, to }) => {
    const line = from[1];
    const crosses =
      line === to[1] && from[0] < a && to[0] > b && line < wallZ && line > assembly[1];
    return crosses
      ? [
          { from, to: [a, line] as const },
          { from: [b, line] as const, to },
        ]
      : [{ from, to }];
  });
}

/** A flat rectangle on the ground, `along` x or z. */
function flat(
  g: PlotGeometry,
  alongX: boolean,
  [middle, line]: PlanPoint,
  [long, wide]: PlanPoint,
  y: number,
  colour: string
) {
  // Only its top: it stands a finger's width over the paving, and nobody sees under it.
  const [x, z] = alongX ? [middle, line] : [line, middle];
  const [hx, hz] = alongX ? [long / 2, wide / 2] : [wide / 2, long / 2];
  quads(
    g,
    [
      [
        [x - hx, y, z + hz],
        [x + hx, y, z + hz],
        [x + hx, y, z - hz],
        [x - hx, y, z - hz],
      ],
    ],
    colour
  );
}

function trench(g: PlotGeometry, route: readonly PlanPoint[]) {
  const { width, kerb, plate, gap, top } = TROUGH;
  let n = 0;
  for (const { from, to } of openRuns(route)) {
    const alongX = Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]);
    const k = alongX ? 0 : 1;
    const line = from[1 - k];
    const [low, high] = [Math.min(from[k], to[k]), Math.max(from[k], to[k])];
    const long = high - low;
    const middle = (low + high) / 2;
    // The slot's dark, which shows between the plates; and a kerb cast on each side.
    flat(g, alongX, [middle, line], [long, width], top - 0.012, '#1a1a18');
    for (const s of [-1, 1])
      flat(g, alongX, [middle, line + (s * (width + kerb)) / 2], [long, kerb], top - 0.003, KERB);
    const count = Math.max(1, Math.round(long / plate));
    const pitch = long / count;
    for (let i = 0; i < count; i += 1) {
      const at = low + (i + 0.5) * pitch;
      const hatch = (n + 5) % 9 === 0;
      flat(g, alongX, [at, line], [pitch - gap, width - 0.03], top, PLATE[(n * 7) % 3]);
      // Every ninth plate is a lifting hatch: two pull rings in dished pockets, and a painted edge.
      if (hatch) {
        for (const s of [-1, 1]) {
          flat(g, alongX, [at + s * 0.38, line], [0.12, 0.09], top + 0.003, '#24262a');
          flat(
            g,
            alongX,
            [at + s * (pitch / 2 - 0.07), line],
            [0.06, width - 0.1],
            top + 0.003,
            '#c99a26'
          );
        }
      } else {
        for (const s of [-1, 1])
          flat(g, alongX, [at + s * 0.5, line - 0.22], [0.035, 0.035], top + 0.003, '#3a3c3b');
      }
      n += 1;
    }
  }
  // A square lid over the sprockets at each corner.
  for (const [x, z] of route.slice(1, -1)) {
    const side = TROUGH.width + 2 * TROUGH.kerb;
    g.box([side, top - GROUND, side], [x, (top + GROUND) / 2, z], KERB);
    g.box([side - 0.2, 0.012, side - 0.2], [x, top + 0.004, z], PLATE[1]);
    for (const s of [-1, 1])
      g.box([0.05, 0.012, side - 0.2], [x + s * (side / 2 - 0.13), top + 0.006, z], '#c99a26');
  }
}

/**
 * The pit the trench empties into and the climb comes out of: dark under a grating, in a
 * steel frame with a cast kerb round it, the conveyor's boot half sunk in the middle and a
 * guard rail about the end where nothing else stops a foot.
 */
function bootPit(g: PlotGeometry) {
  const [x0, x1] = [CLIMB_FROM - 0.72, CLIMB_FROM + 1.0];
  const [middle, long, half] = [(x0 + x1) / 2, x1 - x0, 0.6];
  const z = HOPPER.z;
  flat(g, true, [middle, z], [long, 2 * half], 0.015, '#141413');
  // Grating bars, and the frame they lie in.
  for (let x = x0 + 0.06; x < x1; x += 0.1)
    g.box([0.03, 0.035, 2 * half], [x, 0.052, z], '#6d7674');
  for (const s of [-1, 1]) {
    g.box([long + 0.32, 0.09, 0.16], [middle, 0.025, z + s * (half + 0.12)], KERB);
    g.box([long + 0.08, 0.11, 0.04], [middle, 0.035, z + s * (half + 0.02)], '#59666b');
    const end = s < 0 ? x0 : x1;
    g.box([0.16, 0.09, 2 * half + 0.08], [end + s * 0.12, 0.025, z], KERB);
    g.box([0.04, 0.11, 2 * half], [end + s * 0.02, 0.035, z], '#59666b');
  }
  // The boot: the tail drum's housing, its bolted cover, and a bearing with a take-up screw.
  const boot = CLIMB_FROM + 0.06;
  g.box([0.62, 0.42, 0.7], [boot, 0.13, z], '#a9a698');
  g.box([0.68, 0.035, 0.76], [boot, 0.35, z], greenDeep);
  for (const s of [-1, 1]) {
    g.add(
      new THREE.CylinderGeometry(0.095, 0.095, 0.06, 12)
        .rotateX(Math.PI / 2)
        .translate(boot + 0.02, 0.2, z + s * 0.375),
      '#4f5a5c'
    );
    g.box([0.36, 0.03, 0.03], [boot - 0.04, 0.2, z + s * 0.385], steel);
  }
  // Rails at waist and knee.
  const west = x0 - 0.12;
  const turn = CLIMB_FROM + 0.34;
  const post = half + 0.12;
  for (const s of [-1, 1])
    for (const x of [west, turn]) {
      g.beam([x, 0.05, z + s * post], [x, 1.02, z + s * post], 0.045, GUARD_RAIL);
      g.box([0.12, 0.016, 0.12], [x, 0.077, z + s * post], '#59666b');
    }
  for (const y of [0.55, 1.02]) {
    g.beam([west, y, z - post], [west, y, z + post], 0.04, GUARD_RAIL);
    for (const s of [-1, 1])
      g.beam([west, y, z + s * post], [turn, y, z + s * post], 0.04, GUARD_RAIL);
  }
}

/** The cased climb from the trench to the hopper's rim, its drive, legs and the hood over the hopper. */
function climb(g: PlotGeometry) {
  const from = new THREE.Vector3(CLIMB_FROM + 0.1, 0.06, HOPPER.z);
  const to = new THREE.Vector3(HOPPER.x + 0.1, HOPPER.rim + 0.62, HOPPER.z);
  const along = to.clone().sub(from);
  const angle = Math.atan2(along.y, along.x);
  const long = along.length();
  const tilted = (size: [number, number, number], at: [number, number, number], colour: string) => {
    const box = new THREE.BoxGeometry(...size)
      .translate(...at)
      .rotateZ(angle)
      .translate(from.x, from.y, from.z);
    g.add(box, colour);
  };
  // Casing, lid with a turned edge, and straps where the lengths join.
  tilted([long, 0.46, 0.56], [long / 2, 0, 0], '#b9b6a6');
  tilted([long + 0.06, 0.04, 0.68], [long / 2, 0.25, 0], '#8f9188');
  tilted([long, 0.05, 0.64], [long / 2, -0.23, 0], '#8f9188');
  for (let i = 0; i <= 3; i += 1)
    tilted([0.07, 0.56, 0.7], [0.12 + (i * (long - 0.24)) / 3, 0.01, 0], '#8f9188');
  tilted([0.9, 0.05, 0.5], [long * 0.33, 0.285, 0], green);
  bootPit(g);
  // Legs: an A at two thirds of the way.
  const at = long * 0.56;
  const [lx, ly] = [from.x + Math.cos(angle) * at, from.y + Math.sin(angle) * at - 0.2];
  for (const s of [-1, 1]) {
    g.beam([lx, ly, HOPPER.z + s * 0.24], [lx - 0.1, 0, HOPPER.z + s * 0.62], 0.09, '#6d7a78');
    g.box([0.26, 0.04, 0.26], [lx - 0.1, 0, HOPPER.z + s * 0.62], '#59666b');
  }
  g.box([0.07, 0.07, 1.0], [lx - 0.06, 0.55, HOPPER.z], '#6d7a78');
  // Its head: a square casing with a skirt down into the hopper, and the motor on its side.
  g.box([1.0, 0.86, 0.78], [HOPPER.x + 0.06, HOPPER.rim + 0.62, HOPPER.z], '#b9b6a6');
  g.box([1.1, 0.05, 0.88], [HOPPER.x + 0.06, HOPPER.rim + 1.07, HOPPER.z], '#8f9188');
  g.box([0.74, 0.36, 0.7], [HOPPER.x, HOPPER.rim + 0.06, HOPPER.z], '#8f9188');
  g.box([0.26, 0.3, 0.3], [HOPPER.x + 0.1, HOPPER.rim + 0.66, HOPPER.z - 0.54], greenDeep);
  g.add(
    new THREE.CylinderGeometry(0.15, 0.15, 0.5, 14)
      .rotateX(Math.PI / 2)
      .translate(HOPPER.x + 0.1, HOPPER.rim + 0.66, HOPPER.z - 0.92),
    '#2d6f6b'
  );
  for (let i = 0; i < 4; i += 1)
    g.add(
      new THREE.CylinderGeometry(0.17, 0.17, 0.025, 14)
        .rotateX(Math.PI / 2)
        .translate(HOPPER.x + 0.1, HOPPER.rim + 0.66, HOPPER.z - 0.78 - i * 0.09),
      steel
    );
}

export const receivingTroughGeometry = madeOnce('intake-trough-receiving', (g) => {
  trench(g, TROUGH_ROUTES.receiving);
  climb(g);
});
export const yardTroughGeometry = madeOnce('intake-trough-yard', (g) => {
  trench(g, TROUGH_ROUTES.yard);
  // It ends in a low steel box against the plinth, where the boot takes it in.
  const [x, z] = TROUGH_ROUTES.yard[TROUGH_ROUTES.yard.length - 1];
  g.box([0.9, 0.62, 0.86], [x + 0.42, 0.29, z], '#b9b6a6');
  g.box([1.0, 0.05, 0.96], [x + 0.42, 0.62, z], green);
});
