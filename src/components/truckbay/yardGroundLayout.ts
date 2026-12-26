/**
 * WHAT THE MILL YARD IS PAVED WITH, AND WHERE (art entry D20).
 *
 * Plan data only, in world metres: no React and no materials. The yard was one
 * sheet of concrete from the wall to the fence. It is now a yard that grew: the
 * old granite setts and their brick gutter survive along the hall's walls,
 * tarmac was laid where the lorries turn, the poured slabs between them stay,
 * and the edges are planted.
 *
 * Three rules hold it together, all pinned by `yardGroundLayout.test.ts`:
 *
 * 1. SETTS STAY OUT OF EVERY WAY. No sett, gutter or planted bed lies on a
 *    step-free route, a refuge, a service or personnel door, the rear cross
 *    path or a lorry's wheels (D-058, D-062). The smooth concrete runs on.
 * 2. TARMAC FOLLOWS THE LORRIES. Its outline contains every wheel of a whole
 *    visit, traced through the lorry's own controller, with a margin.
 * 3. NEW GROUND NEVER OVERLAPS NEW GROUND, nor the apron or the road: they all
 *    take the road's own layer, and two surfaces on one layer would flicker.
 */
import { PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { ENTRANCE_BEDS, SETTS_END_X } from '../../constants/frontEntrance';
import { artOn } from '../../runtime/artSwitches';

export interface GroundRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type PlanPoint = readonly [x: number, z: number];

/** The hall's plinth faces: half its plan plus half the plinth's depth. */
export const HALL_FOOT = { x: 40.275, z: 50.275 } as const;
/** Setts run this far in under the plinth, which hangs 2 cm over the yard's ground. */
const TUCK = 0.07;
const SETT_FOOT = { x: HALL_FOOT.x - TUCK, z: HALL_FOOT.z - TUCK } as const;

/** One course of setts, metres (`SETT_ROW_PX` in `textures/yardPaving.ts`). */
export const SETT_COURSE = 0.125;
export const GUTTER_WIDTH = 0.5;
export const EDGING_WIDTH = 0.148;

/**
 * One run of setts with its back to a wall. `out` points away from the wall.
 * Outward from it lie the courses, then the brick gutter where the yard's falls
 * meet, then a flush edging; a run's two ends are closed by the same edging.
 */
export interface SettRun extends GroundRect {
  readonly id: string;
  readonly out: '+x' | '-x' | '+z' | '-z';
  readonly courses: number;
}

const settRun = (
  id: string,
  out: SettRun['out'],
  from: number,
  to: number,
  courses: number
): SettRun => {
  const depth = courses * SETT_COURSE + GUTTER_WIDTH + EDGING_WIDTH;
  const alongZ = out.endsWith('x');
  const wall = alongZ ? SETT_FOOT.x : SETT_FOOT.z;
  const near = out.startsWith('-') ? -wall - depth : wall;
  return alongZ
    ? { id, out, courses, minX: near, maxX: near + depth, minZ: from, maxZ: to }
    : { id, out, courses, minX: from, maxX: to, minZ: near, maxZ: near + depth };
};

/** Clear width kept smooth beside a personnel door's middle line. */
const DOOR_CLEAR = 2.4;
const personnelDoorX = PERSONNEL_DOORS[0].x;

export const SETT_RUNS: readonly SettRun[] = [
  // The old forecourt, west of the shipping dock, clear of the yard beyond it.
  settRun('front-forecourt', '+z', -SETT_FOOT.x, -15.4, 28),
  // Behind the dispatch bays, up to the personnel door's smooth landing.
  // ART B23: with a front door there, only as far as the bench beside it.
  settRun('front-east', '+z', 15.4, artOn('B23') ? SETTS_END_X : personnelDoorX - DOOR_CLEAR, 24),
  // The west wall, the widest piece left, round the forecourt's corner; then
  // from the far side of the service apron to the back.
  settRun('west-front', '-x', 4, 54.353, 52),
  settRun('west-back', '-x', -54.353, -37, 28),
  settRun('east-front', '+x', 4, 46, 28),
  settRun('east-back', '+x', -47, -37, 28),
  // The receiving front, either side of its dock, short of the rear cross path.
  settRun('back-west', '-z', -SETT_FOOT.x, -10.6, 52),
  settRun('back-east', '-z', 10.6, personnelDoorX - DOOR_CLEAR, 52),
];

// ---------------------------------------------------------------------------
// TARMAC
// ---------------------------------------------------------------------------

/** The dock apron and the valley road, which already have this layer. */
const APRON: GroundRect = { minX: -10, maxX: 10, minZ: 50, maxZ: 66 };
const ROAD: GroundRect = { minX: 12, maxX: 28, minZ: 105, maxZ: 225 };

/** The lorry's turning circle (`truckController.ts`), widened to its wheels. */
const TURN = { x: 8.5, z: 87.5, radius: 17.4 } as const;

/**
 * Ground the lorries go round: the island the wheels never touch, as the
 * middle line of its kerb's curves. Every corner is `ISLAND_RADIUS` round.
 */
const ISLAND_RADIUS = 2;
const ISLAND_CORNERS: readonly PlanPoint[] = [
  [6, 83.3],
  [7.7, 88],
  [10.4, 91.4],
  [16.9, 98.4],
  [16.9, 86.8],
  [15.8, 84.2],
  [13.4, 82.3],
  [9.6, 81.8],
];

/**
 * endGround: the lanes' edges are swept curves with a channel of setts along them; they
 * met in corners, on a single row of stones a hand wide.
 */
const SWEPT = artOn('endGround');
/** Each corner cut in two, twice over: what the wheels never touch only gets smaller. */
const swept = (loop: readonly PlanPoint[], passes: number): readonly PlanPoint[] =>
  passes === 0
    ? loop
    : swept(
        loop.flatMap(([x, z], i): PlanPoint[] => {
          const [nx, nz] = loop[(i + 1) % loop.length];
          return [
            [x + (nx - x) * 0.25, z + (nz - z) * 0.25],
            [x + (nx - x) * 0.75, z + (nz - z) * 0.75],
          ];
        }),
        passes - 1
      );
/** endGround: its sharp tip is blunt, so the channel comes round it in one sweep. */
const ISLAND_BLUNT: readonly PlanPoint[] = ISLAND_CORNERS.flatMap((p, i): readonly PlanPoint[] =>
  i === 3
    ? [
        [14.4, 95.8],
        [16.9, 94.6],
      ]
    : [p]
);
const ISLAND = SWEPT ? swept(ISLAND_BLUNT, 3) : ISLAND_CORNERS;
/** How round the paver lays an inside corner between two ways, over the old radius. */
const FILLET = SWEPT ? 5 : 0;
/** A polygon with its corners swept, but for those `square` keeps: a sharp one to `radius`. */
function rounded(
  loop: readonly PlanPoint[],
  radius: number,
  square: (p: PlanPoint) => boolean = () => false
): readonly PlanPoint[] {
  if (!SWEPT) return loop;
  const n = loop.length;
  return loop.flatMap((p, i): readonly PlanPoint[] => {
    if (square(p)) return [p];
    const arm = (q: PlanPoint) => {
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return { x: (q[0] - p[0]) / length, z: (q[1] - p[1]) / length, length };
    };
    const [a, b] = [arm(loop[(i + n - 1) % n]), arm(loop[(i + 1) % n])];
    const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z)));
    const back = Math.min(
      (turn > 0.8 ? radius : 12) * Math.tan(turn / 2),
      a.length * 0.48,
      b.length * 0.48
    );
    const steps = Math.max(2, Math.ceil(turn / 0.16));
    return Array.from({ length: steps + 1 }, (_, k): PlanPoint => {
      const t = k / steps;
      const [from, to] = [back * (1 - t) ** 2, back * t * t];
      return [p[0] + a.x * from + b.x * to, p[1] + a.z * from + b.z * to];
    });
  });
}
/** The stones along a lane's edge, and how far they reach in over its tarmac. */
export const LANE_CHANNEL = SWEPT
  ? { width: SETT_COURSE * 3, within: SETT_COURSE * 3 - EDGING_WIDTH }
  : { width: EDGING_WIDTH, within: 0 };

const LANE_CORNERS: readonly (readonly PlanPoint[])[] = [
  // The line every trailer reverses down, from the apron to the turning head.
  [
    [-3.3, 60],
    [3.3, 60],
    [3.3, 112.8],
    [-3.3, 112.8],
  ],
  // The way in, flaring to the road's full width.
  [
    [18.9, 86],
    [25.9, 86],
    [25.9, 97],
    [28, 105],
    [28, 107],
    [18.9, 107],
  ],
  // The way out, across to the road's left.
  [
    [2.6, 84],
    [8.6, 92.5],
    [19.4, 104.4],
    [19.4, 107],
    [12.7, 107],
    [6.1, 100.9],
    [2.6, 97.6],
  ],
];
const LANE_PIECES = LANE_CORNERS.map((piece) => rounded(piece, 2.5));

/**
 * The yard tractor's way, shipping side only: a single track from the turning
 * circle, bending south of the staging bays' mouths and the pallet wrapper,
 * then the hardstanding in front of the trailer row and on to the drop yard.
 */
const SHUNT_CORNERS: readonly PlanPoint[] = [
  [-2, 72.5],
  [-2, 76.2],
  [-17.5, 76.2],
  [-25.5, 78.8],
  [-86.4, 78.8],
  [-87.4, 77.8],
  // ART finPaving: the drop yard is part of the same tarmac, out to its kerbs. The two
  // corners that closed the lane at z 50.2 go when finPaving is on for good.
  ...(artOn('finPaving')
    ? ([
        [-87.4, 51],
        [-87.88, 50.2],
        [-87.88, 20.12],
        [-68.12, 20.12],
        [-68.12, 53.4],
      ] as const)
    : ([
        [-87.4, 50.2],
        [-68.6, 50.2],
        [-68.6, 53.4],
      ] as const)),
  [-67.6, 54.4],
  [-61.6, 54.4],
  [-60.7, 55.3],
  [-60.7, 64.6],
  [-59.6, 66.6],
  [-57.6, 67.4],
  [-47, 67.4],
  [-46, 68.4],
  [-46, 73.2],
  [-45.3, 74.7],
  [-43.8, 75.3],
  [-26.4, 75.3],
  [-18.2, 72.5],
];
/** endGround: the drop yard keeps its square corners, where its kerbs stand. */
const SHUNT = rounded(SHUNT_CORNERS, 6, ([x, z]) => z < 54 && x < -68);

/**
 * The truck wash's ways (ART D8), shipping side only: a stub south of its pad
 * where the mill's lorry backs out over the tractor's track, and from the pad's
 * far end round to the reversing line. Pieces stop just inside the pad, which
 * lies over them; the lorry's whole line (`truckWashLayout.ts`) is on them.
 */
const WASH_CORNERS: readonly (readonly PlanPoint[])[] = artOn('D8')
  ? [
      [
        [-15.1, 69],
        [-9.7, 69],
        [-9.7, 77],
        [-15.1, 77],
      ],
      [
        [-15.1, 88],
        [-8.6, 88],
        [-8.4, 91.4],
        [-7.8, 94.4],
        [-6.2, 96.6],
        [-3, 97.6],
        [-3, 103.4],
        [-7.4, 102.6],
        [-11.4, 100.2],
        [-14, 96.6],
        [-15.1, 92.6],
      ],
    ]
  : [];
const WASH_WAYS = WASH_CORNERS.map((way) => rounded(way, 1.5, ([x, z]) => x < -8 && z < 89));

/** Signed distance to a simple polygon: negative inside. */
function polygonDistance(points: readonly PlanPoint[], x: number, z: number): number {
  let nearest = Infinity;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [ax, az] = points[j];
    const [bx, bz] = points[i];
    const ex = bx - ax;
    const ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    nearest = Math.min(nearest, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if (az > z !== bz > z && x < ax + (ex * (z - az)) / ez) inside = !inside;
  }
  return inside ? -nearest : nearest;
}

const rectDistance = (r: GroundRect, x: number, z: number): number => {
  const dx = Math.max(r.minX - x, x - r.maxX);
  const dz = Math.max(r.minZ - z, z - r.maxZ);
  return Math.min(Math.max(dx, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
};

/** Union with the inside corners filled to a radius, as a paver lays them. */
const joined = (a: number, b: number, radius: number): number => {
  const t = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / radius));
  return b + (a - b) * t - radius * t * (1 - t);
};

type Edge = (x: number, z: number) => number;

/**
 * Two ways laid as one. endGround: the fillet between them is as round as they turn from
 * one another, so that two edges running on in one line keep that line.
 */
const laidWith =
  (a: Edge, b: Edge, radius: number): Edge =>
  (x, z) => {
    const [da, db] = [a(x, z), b(x, z)];
    if (!SWEPT) return joined(da, db, radius);
    if (Math.abs(da - db) >= FILLET || Math.abs(da) > FILLET) return Math.min(da, db);
    const e = 0.05;
    const facing =
      ((a(x + e, z) - da) * (b(x + e, z) - db) + (a(x, z + e) - da) * (b(x, z + e) - db)) / (e * e);
    return joined(da, db, Math.max(0.05, FILLET * 0.5 * (1 - facing)));
  };
/**
 * The turning circle only counts south of its middle and west of the reversing line.
 * endGround: it ends inside the ways that carry on from it, where no fillet can see its ends.
 */
const TURN_ENDS = SWEPT ? { z: TURN.z + 13, x: 0 } : { z: TURN.z, x: 3.3 };
const turnEdge: Edge = (x, z) =>
  Math.max(
    Math.hypot(x - TURN.x, z - TURN.z) - TURN.radius,
    Math.min(z - TURN_ENDS.z, x - TURN_ENDS.x)
  );
const pieceEdge =
  (piece: readonly PlanPoint[]): Edge =>
  (x, z) =>
    polygonDistance(piece, x, z);
const LORRY_WAYS = LANE_PIECES.reduce(
  (way, piece) => laidWith(way, pieceEdge(piece), 0.9),
  turnEdge
);
const ALL_WAYS = WASH_WAYS.reduce(
  (way, piece) => laidWith(way, pieceEdge(piece), 1.6),
  laidWith(LORRY_WAYS, pieceEdge(SHUNT), 2.4)
);

/** Metres from the shipping yard's tarmac edge at a world point: negative on tarmac. */
export function shippingLaneDistance(x: number, z: number, withShunt = true, within = 0): number {
  let d = (withShunt ? ALL_WAYS : LORRY_WAYS)(x, z);
  d = Math.max(d, ISLAND_RADIUS - polygonDistance(ISLAND, x, z)) + within;
  return Math.max(d, -rectDistance(APRON, x, z), -rectDistance(ROAD, x, z));
}

const LANE_STEP = 0.5;

/**
 * Trace where `distance` crosses zero into closed loops, keeping the inside on
 * the left. Marching squares: along a straight edge the interpolation is exact.
 */
export function traceOutline(
  distance: (x: number, z: number) => number,
  bounds: GroundRect,
  step = LANE_STEP
): PlanPoint[][] {
  const columns = Math.round((bounds.maxX - bounds.minX) / step);
  const rows = Math.round((bounds.maxZ - bounds.minZ) / step);
  const stride = columns + 1;
  const field = new Float64Array(stride * (rows + 1));
  // Only blocks near the line are sampled in full: no distance here changes
  // faster than a metre a metre, so a far middle speaks for its whole block.
  const BLOCK = 4;
  const near: [number, number][] = [];
  for (let j = 0; j <= rows; j += BLOCK)
    for (let i = 0; i <= columns; i += BLOCK) {
      const middle = distance(
        bounds.minX + (i + BLOCK / 2) * step,
        bounds.minZ + (j + BLOCK / 2) * step
      );
      if (Math.abs(middle) < BLOCK * step) near.push([i, j]);
      for (let k = j; k <= Math.min(rows, j + BLOCK); k += 1)
        field.fill(middle, k * stride + i, k * stride + Math.min(columns, i + BLOCK) + 1);
    }
  for (const [i0, j0] of near)
    for (let j = j0; j <= Math.min(rows, j0 + BLOCK); j += 1)
      for (let i = i0; i <= Math.min(columns, i0 + BLOCK); i += 1) {
        const value = distance(bounds.minX + i * step, bounds.minZ + j * step);
        // Never exactly zero: a corner on the line would drop the crossing.
        field[j * stride + i] = value === 0 ? 1e-9 : value;
      }
  // Edges are numbered so both cells beside one agree: even across x, odd along z.
  const across = (i: number, j: number) => (j * stride + i) * 2;
  const along = (i: number, j: number) => (j * stride + i) * 2 + 1;
  const point = (edge: number): PlanPoint => {
    const node = edge >> 1;
    const a = field[node];
    const b = field[node + (edge & 1 ? stride : 1)];
    const t = a / (a - b);
    const i = node % stride;
    const j = (node - i) / stride;
    return edge & 1
      ? [bounds.minX + i * step, bounds.minZ + (j + t) * step]
      : [bounds.minX + (i + t) * step, bounds.minZ + j * step];
  };
  const next = new Map<number, number>();
  for (let j = 0; j < rows; j += 1)
    for (let i = 0; i < columns; i += 1) {
      const n = j * stride + i;
      const a = field[n] < 0;
      const b = field[n + 1] < 0;
      const c = field[n + stride + 1] < 0;
      const d = field[n + stride] < 0;
      const code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const south = across(i, j);
      const north = across(i, j + 1);
      const left = along(i, j);
      const right = along(i + 1, j);
      const link = (from: number, to: number) => next.set(from, to);
      switch (code) {
        case 1:
          link(south, left);
          break;
        case 2:
          link(right, south);
          break;
        case 3:
          link(right, left);
          break;
        case 4:
          link(north, right);
          break;
        case 5:
          link(south, right);
          link(north, left);
          break;
        case 6:
          link(north, south);
          break;
        case 7:
          link(north, left);
          break;
        case 8:
          link(left, north);
          break;
        case 9:
          link(south, north);
          break;
        case 10:
          link(left, south);
          link(right, north);
          break;
        case 11:
          link(right, north);
          break;
        case 12:
          link(left, right);
          break;
        case 13:
          link(south, right);
          break;
        case 14:
          link(left, south);
          break;
      }
    }
  const loops: PlanPoint[][] = [];
  while (next.size > 0) {
    const [start] = next.keys();
    const loop: PlanPoint[] = [];
    let edge: number | undefined = start;
    while (edge !== undefined && next.has(edge)) {
      const to: number = next.get(edge)!;
      next.delete(edge);
      loop.push(point(edge));
      edge = to;
    }
    if (loop.length > 8) loops.push(simplify(loop, 0.012));
  }
  return loops;
}

/** Drop points that lie within `tolerance` of the line through their neighbours. */
function simplify(loop: readonly PlanPoint[], tolerance: number): PlanPoint[] {
  const keep = new Uint8Array(loop.length + 1);
  const at = (i: number) => loop[i % loop.length];
  const visit = (from: number, to: number) => {
    const [ax, az] = at(from);
    const [bx, bz] = at(to);
    const length = Math.hypot(bx - ax, bz - az) || 1e-9;
    let worst = tolerance;
    let index = -1;
    for (let i = from + 1; i < to; i += 1) {
      const [x, z] = at(i);
      const off = Math.abs((bx - ax) * (z - az) - (bz - az) * (x - ax)) / length;
      if (off > worst) {
        worst = off;
        index = i;
      }
    }
    if (index < 0) return;
    keep[index] = 1;
    visit(from, index);
    visit(index, to);
  };
  const middle = Math.floor(loop.length / 2);
  keep[0] = keep[middle] = 1;
  visit(0, middle);
  visit(middle, loop.length);
  return loop.filter((_, i) => keep[i] === 1);
}

export type YardSide = 'shipping' | 'receiving';

const LANE_BOUNDS: Record<YardSide, GroundRect> = {
  shipping: { minX: -90, maxX: 30, minZ: artOn('finPaving') ? 18 : 48, maxZ: 114 },
  receiving: { minX: -12, maxX: 30, minZ: 48, maxZ: 114 },
};

const laneLoops: Partial<Record<YardSide, readonly (readonly PlanPoint[])[]>> = {};

/**
 * The tarmac's outline: closed loops, holes included. The receiving yard is the
 * shipping yard turned half a revolution, without the yard tractor's way.
 */
export function yardLaneLoops(side: YardSide): readonly (readonly PlanPoint[])[] {
  return (laneLoops[side] ??= traceOutline(
    (x, z) => shippingLaneDistance(x, z, side === 'shipping', LANE_CHANNEL.within),
    LANE_BOUNDS[side]
  ).map((loop) => (side === 'shipping' ? loop : loop.map(([x, z]): PlanPoint => [-x, -z]))));
}

/** Whether a shipping-frame edge lies along the apron or the road, which need no kerb. */
export function laneMeetsPaving(a: PlanPoint, b: PlanPoint): boolean {
  const onApron = ([x, z]: PlanPoint) => Math.abs(z - APRON.maxZ) < 0.02 && Math.abs(x) < 10.02;
  const onRoad = ([x, z]: PlanPoint) =>
    (Math.abs(z - ROAD.minZ) < 0.02 && x > ROAD.minX - 0.02) ||
    (Math.abs(x - ROAD.minX) < 0.02 && z > ROAD.minZ - 0.02);
  return (onApron(a) && onApron(b)) || (onRoad(a) && onRoad(b));
}

// ---------------------------------------------------------------------------
// PLANTED STRIPS
// ---------------------------------------------------------------------------

/** Kerb stone round a bed: its width, and how high it stands over the yard. */
export const BED_KERB = { width: 0.16, top: 0.12 } as const;
/** Soil just inside the kerb, and how far the bed rises to its middle. */
export const BED_SOIL = { edge: 0.05, crown: 0.13 } as const;

export interface YardBed extends GroundRect {
  readonly id: string;
  /** Trunks, along the bed's middle line. */
  readonly trees: readonly { readonly at: PlanPoint; readonly scale: number }[];
  /** How many drifts of flowers it has, when not one every four metres. */
  readonly drifts?: number;
}

/** A bed with trees spaced along it, the first and last `inset` from its ends. */
const bed = (id: string, rect: GroundRect, count: number, scale: number, inset = 3): YardBed => {
  const alongX = rect.maxX - rect.minX > rect.maxZ - rect.minZ;
  const from = (alongX ? rect.minX : rect.minZ) + inset;
  const to = (alongX ? rect.maxX : rect.maxZ) - inset;
  const middle = alongX ? (rect.minZ + rect.maxZ) / 2 : (rect.minX + rect.maxX) / 2;
  return {
    id,
    ...rect,
    trees: Array.from({ length: count }, (_, i) => {
      const t = count === 1 ? 0.5 : i / (count - 1);
      // A planted row, not a ruled one.
      const along = from + (to - from) * t + (i % 2 ? 0.35 : -0.25);
      const across = middle + (i % 3 === 1 ? 0.22 : -0.12);
      return {
        at: alongX ? ([along, across] as const) : ([across, along] as const),
        scale: scale * (i % 2 ? 0.92 : 1.06),
      };
    }),
  };
};

export const YARD_BEDS: readonly YardBed[] = [
  // Along the front fence, where the opening view looks in over the top.
  bed('front-gate-west', { minX: -48.6, maxX: -34.6, minZ: 80.7, maxZ: 84 }, 3, 0.66, 2.4),
  bed('front-west', { minX: -93.4, maxX: -72.4, minZ: 80.7, maxZ: 84 }, 4, 0.72),
  bed('front-east', { minX: 53, maxX: 71.4, minZ: 80.7, maxZ: 84 }, 3, 0.72),
  bed('front-far-east', { minX: 78.6, maxX: 90, minZ: 80.7, maxZ: 84 }, 2, 0.7),
  // Behind the car bays. The opening view looks over it at the people D7 puts
  // to work beyond, so with them there it is planted low.
  bed('car-bays', { minX: -41.4, maxX: -31, minZ: 65.2, maxZ: 68.2 }, artOn('D7') ? 0 : 2, 0.62),
  // The west fence, either side of its lamp.
  bed('west-fence', { minX: -94, maxX: -90.7, minZ: -44, maxZ: -5 }, 5, 0.74),
  bed('west-fence-south', { minX: -94, maxX: -90.7, minZ: 4, maxZ: 15.4 }, 2, 0.66),
  // Down the east fence, past the workshop's stores.
  bed('east-fence', { minX: 90.8, maxX: 94, minZ: 48, maxZ: 77 }, 4, 0.72),
  // The receiving yard's back fence.
  bed('back-west', { minX: -93.4, maxX: -53.4, minZ: -84, maxZ: -80.7 }, 5, 0.76),
  bed('back-gate-west', { minX: -48.6, maxX: -34.6, minZ: -84, maxZ: -80.7 }, 2, 0.66),
  // Either side of the front door's path; its two small trees are `FrontEntrance`'s (ART B23).
  ...(artOn('B23') ? ENTRANCE_BEDS.map((b): YardBed => ({ ...b, trees: [], drifts: 4 })) : []),
];

/**
 * Height of a bed's planting over the yard's datum at a point on it: a low
 * swell along the middle, a little uneven, running down to the kerb.
 */
export function bedSoilHeight(bed: YardBed, x: number, z: number): number {
  const alongX = bed.maxX - bed.minX > bed.maxZ - bed.minZ;
  const inside = (value: number, min: number, max: number) =>
    Math.max(0, Math.min(1, (value - min - BED_KERB.width) / (max - min - 2 * BED_KERB.width)));
  const [t, along, length] = alongX
    ? [inside(z, bed.minZ, bed.maxZ), x - bed.minX, bed.maxX - bed.minX]
    : [inside(x, bed.minX, bed.maxX), z - bed.minZ, bed.maxZ - bed.minZ];
  const end = Math.max(0, Math.min(1, (Math.min(along, length - along) - BED_KERB.width) / 0.7));
  const swell = Math.sin(Math.PI * t) ** 0.7 * (end * (2 - end));
  const uneven = 0.72 + 0.28 * Math.sin((alongX ? x : z) * 0.9 + t * 2.3);
  return BED_SOIL.edge + (BED_SOIL.crown - BED_SOIL.edge) * swell * uneven;
}

/** Every trunk in the strips, for whatever plants the valley's trees. */
export const YARD_STRIP_TREES: readonly {
  readonly position: [number, number, number];
  readonly scale: number;
}[] = YARD_BEDS.flatMap((b) =>
  b.trees.map(({ at: [x, z], scale }) => ({
    position: [x, BED_SOIL.edge, z] as [number, number, number],
    scale,
  }))
);

/**
 * Ground kept clear for work, by corners: nothing the yard is paved or planted
 * with stands up inside these. `NOTES.md` gives them to the lanes that dress
 * the yard; `yardGroundLayout.test.ts` holds the beds out of them.
 */
export const YARD_CLEAR_AREAS: readonly (GroundRect & { readonly id: string })[] = [
  { id: 'staging and truck wash', minX: -30, maxX: -9.4, minZ: 60, maxZ: 97 },
  { id: 'flour tanker', minX: -27.5, maxX: -10, minZ: 54.6, maxZ: 72 },
  { id: 'pallet yard', minX: -47, maxX: -28.6, minZ: 54.6, maxZ: 65 },
  { id: 'trailer row and drop yard', minX: -88, maxX: -46, minZ: 20, maxZ: 80 },
  { id: 'dispatch bays', minX: 14.5, maxX: 26.5, minZ: 53, maxZ: 73 },
  { id: 'car bays', minX: -45, maxX: -31, minZ: 68.6, maxZ: 80 },
  { id: 'receiving yard west', minX: -52, maxX: -12, minZ: -80, maxZ: -62 },
  { id: 'receiving yard east', minX: 14, maxX: 34, minZ: -83, maxZ: -62 },
  { id: 'front east', minX: 50, maxX: 88, minZ: 66, maxZ: 80 },
];
