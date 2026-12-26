/**
 * The working lock on the mill canal, and the two bays the narrowboat turns in
 * (ART E8). Everything is in world metres; z runs south, and the water is
 * higher to the south.
 *
 * North of the lock the canal is as it always was: water at 0.15, held there by
 * the weir at its north end. South of it both the water and the banks stand
 * higher. The lock itself is two stone islands with a 4.4 m chamber between
 * them, and a pair of mitre gates at each end that point at the higher water,
 * so the water holds them shut.
 *
 * One outline is the whole truth: the walls, the water, the stain on the stone,
 * the collisions and the tests of the boat's course all read `canalWaterEdge`.
 */
import { CANAL_BOAT_BERTH, SITE_LAYOUT } from './siteLayout';
import { artOn } from '../runtime/artSwitches';

/** Read once, when the page loads: the lock changes the canal's own layout. */
export const CANAL_LOCK_ON = artOn('E8');

const CANAL = SITE_LAYOUT.exteriorFeatures.canal;
/** The channel's middle, and its banks' inner and outer faces. */
export const CANAL_X = CANAL.position[0];
export const CANAL_HALF_WATER = CANAL.width / 2 - 0.5;
export const CANAL_HALF_OUTER = CANAL.width / 2 + 0.5;
/** Inner faces of the two heads, and where the east bank starts (at the outlet). */
export const CANAL_NORTH = -114;
export const CANAL_SOUTH = 104;
export const CANAL_EAST_NORTH = -105.2;

export const CANAL_LEVELS = {
  /** The water below the lock (`CANAL_WATER_Y`), and the coping there. */
  low: 0.15,
  lowCoping: 1.05,
  /** The water above it, and the coping and the lockside there. */
  high: 1.1,
  highCoping: 1.35,
  /** Underside of every wall. */
  foot: -0.45,
} as const;
/** How far the boat rises. */
export const CANAL_LIFT = CANAL_LEVELS.high - CANAL_LEVELS.low;
/** How far the coping and all that stands on it goes up, south of `raiseZ`. */
export const CANAL_COPING_RISE = CANAL_LEVELS.highCoping - CANAL_LEVELS.lowCoping;

export const CANAL_LOCK = {
  chamberHalf: 2.2,
  /** A leaf folds back into this much of the wall, so it stands clear of a boat. */
  recess: 0.35,
  /** Where the lower wing rounds into the chamber, and the upper one out of it. */
  northNose: 43.2,
  northMouth: 48.2,
  southMouth: 71.2,
  southNose: 75.2,
  /** The coping steps up from 1.05 to 1.35 here. */
  raiseZ: 46.2,
} as const;

export const CANAL_GATES = {
  /** Heel posts of the lower and the upper pair, z. */
  heels: [50.5, 67.2] as const,
  /** Heel post centre, metres from the middle of the channel. */
  heelX: 2.37,
  /** How far the closed pair points toward the higher water. */
  point: 0.79,
  /** Balance beam, metres landward of the heel. */
  beam: 3.3,
} as const;
export const GATE_CLOSED_ANGLE = Math.atan2(CANAL_GATES.point, CANAL_GATES.heelX);
export const GATE_LEAF_LENGTH = Math.hypot(CANAL_GATES.point, CANAL_GATES.heelX);

/** A leaf's heading: its angle from "straight across the canal" toward the south. */
export function lockLeafAngle(open: number): number {
  return GATE_CLOSED_ANGLE + (Math.PI / 2 - GATE_CLOSED_ANGLE) * open;
}

/**
 * The bays the boat turns in, one in each bank. `side` is -1 for the west bank.
 * The boat is 12.95 m long, so it needs a circle of 6.5 m about its middle;
 * the bay is cut to 6.85, and its two corners are rounded.
 */
export const CANAL_BAYS = [
  { side: -1, x: -146.28, z: 33 },
  { side: 1, x: -143.72, z: 91 },
] as const;
export const CANAL_BAY_RADIUS = 6.85;
const BAY_CORNER = 2.5;

/** What the boat's lines are made fast to: the wharf's own eyes, and the landing's bollards. */
export const CANAL_WHARF_EYES = CANAL_BOAT_BERTH.lines.map((line) => line.eye);
export const CANAL_LANDING_EYES = [
  [-151.1, CANAL_LEVELS.highCoping + 0.3, 86],
  [-151.1, CANAL_LEVELS.highCoping + 0.3, 98],
] as const;

type Side = -1 | 1;
export type PlanPoint = readonly [x: number, z: number];

/** Half a bay's length along the bank, corners included. */
export function canalBayReach(bay: (typeof CANAL_BAYS)[number]): number {
  const dx = Math.abs(CANAL_X + bay.side * (CANAL_HALF_WATER + BAY_CORNER) - bay.x);
  return Math.sqrt((CANAL_BAY_RADIUS + BAY_CORNER) ** 2 - dx * dx);
}

/** The bay's outline north to south, `out` metres behind the water's edge. */
function bayOutline(bay: (typeof CANAL_BAYS)[number], out: number): PlanPoint[] {
  const { side } = bay;
  const bank = CANAL_X + side * CANAL_HALF_WATER;
  const reach = canalBayReach(bay);
  const cornerX = bank + side * BAY_CORNER;
  // The angle, from straight across the canal, at which the bay meets its corners.
  const meet = Math.atan2(reach, Math.abs(cornerX - bay.x));
  const points: PlanPoint[] = [];
  const corner = (end: -1 | 1) =>
    Array.from({ length: 7 }, (_, i): PlanPoint => {
      // From facing the water to facing the bay's middle.
      const a = (meet * i) / 6;
      const r = BAY_CORNER - out;
      return [cornerX - side * r * Math.cos(a), bay.z + end * (reach - r * Math.sin(a))];
    });
  points.push(...corner(-1));
  const arc = 28;
  for (let i = 1; i < arc; i++) {
    const a = -meet + (2 * meet * i) / arc;
    const r = CANAL_BAY_RADIUS + out;
    points.push([bay.x + side * r * Math.cos(a), bay.z + r * Math.sin(a)]);
  }
  points.push(...corner(1).reverse());
  return points;
}

/** The rounded wing of the lock, from the bank's face to the chamber's, or back. */
function wing(side: Side, from: number, to: number): PlanPoint[] {
  const { chamberHalf } = CANAL_LOCK;
  const run = CANAL_HALF_WATER - chamberHalf;
  const steps = 12;
  const points: PlanPoint[] = [];
  const inward = from < to;
  for (let i = 0; i <= steps; i++) {
    const a = ((Math.PI / 2) * i) / steps;
    points.push([
      CANAL_X + side * (CANAL_HALF_WATER - run * Math.sin(a)),
      to - (to - from) * Math.cos(a),
    ]);
  }
  return inward ? points : points.reverse();
}

/** The water's edge along one bank, north to south. */
export function canalWaterEdge(side: Side): PlanPoint[] {
  const bank = CANAL_X + side * CANAL_HALF_WATER;
  const wall = CANAL_X + side * CANAL_LOCK.chamberHalf;
  const back = wall + side * CANAL_LOCK.recess;
  const [north, south] = CANAL_BAYS.map((bay) => (bay.side === side ? bay : null));
  const points: PlanPoint[] = [[bank, side < 0 ? CANAL_NORTH : CANAL_EAST_NORTH]];
  if (north) points.push(...bayOutline(north, 0));
  points.push(...wing(side, CANAL_LOCK.northNose, CANAL_LOCK.northMouth));
  for (const heel of CANAL_GATES.heels) {
    const [start, end] = gateRecess(heel);
    points.push([wall, start], [back, start], [back, end], [wall, end]);
  }
  points.push(...wing(side, CANAL_LOCK.southNose, CANAL_LOCK.southMouth));
  if (south) points.push(...bayOutline(south, 0));
  points.push([bank, CANAL_SOUTH]);
  return points;
}

/** The recess a leaf folds into, z from and to. */
export function gateRecess(heel: number): [number, number] {
  return [heel - 0.22, heel + GATE_LEAF_LENGTH + 0.16];
}

/** The back of the bank, north to south: 1 m behind the edge, straight past the lock. */
export function canalOuterEdge(side: Side): PlanPoint[] {
  const outer = CANAL_X + side * CANAL_HALF_OUTER;
  const points: PlanPoint[] = [[outer, side < 0 ? CANAL_NORTH : CANAL_EAST_NORTH]];
  for (const bay of CANAL_BAYS) if (bay.side === side) points.push(...bayOutline(bay, 1));
  points.push([outer, CANAL_SOUTH]);
  return points;
}

/** The part of an outline between two z, with its ends cut square. */
export function clipOutline(points: readonly PlanPoint[], from: number, to: number): PlanPoint[] {
  const at = (a: PlanPoint, b: PlanPoint, z: number): PlanPoint => [
    a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]),
    z,
  ];
  const out: PlanPoint[] = [];
  points.forEach((point, i) => {
    const next = points[i + 1];
    if (point[1] >= from && point[1] <= to) out.push(point);
    if (!next) return;
    if (point[1] < from && next[1] > from) out.push(at(point, next, from));
    if (point[1] < to && next[1] > to) out.push(at(point, next, to));
  });
  return out;
}

const EDGE = { west: canalWaterEdge(-1), east: canalWaterEdge(1) } as const;
/** x of the water's edge at z. At a recess's square corner, the wider of the two. */
export function canalEdgeX(side: Side, z: number): number {
  const points = side < 0 ? EDGE.west : EDGE.east;
  let x = NaN;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    if (z < az || z > bz) continue;
    const here =
      bz === az
        ? side < 0
          ? Math.min(ax, bx)
          : Math.max(ax, bx)
        : ax + ((bx - ax) * (z - az)) / (bz - az);
    x = Number.isNaN(x) ? here : side < 0 ? Math.min(x, here) : Math.max(x, here);
  }
  return Number.isNaN(x) ? CANAL_X + side * CANAL_HALF_WATER : x;
}

/**
 * Steps up to the lockside, one flight on each bank, clear of the canal walk,
 * the notice board's terrace and the swing of the balance beams.
 */
export const LOCK_STEPS = { rises: 8, going: 0.32, minZ: 50.9, maxZ: 52.1 } as const;
const STEP_TOP = CANAL_LEVELS.highCoping;
const STEP_FOOT = SITE_LAYOUT.datum.terrain;
export const LOCK_STEP_TREADS = ([-1, 1] as const).flatMap((side) =>
  Array.from({ length: LOCK_STEPS.rises - 1 }, (_, i) => {
    const inner = CANAL_X + side * (CANAL_HALF_OUTER + i * LOCK_STEPS.going);
    const outer = inner + side * LOCK_STEPS.going;
    return {
      side,
      minX: Math.min(inner, outer),
      maxX: Math.max(inner, outer),
      top: STEP_TOP - ((i + 1) * (STEP_TOP - STEP_FOOT)) / LOCK_STEPS.rises,
    };
  })
);

/** The lockside a person can stand on, z from and to. */
export const LOCKSIDE = {
  minZ: CANAL_LOCK.raiseZ + 0.1,
  maxZ: CANAL_LOCK.southNose - 0.4,
} as const;
/** The plank along each leaf, metres above the lockside, and how wide it is. */
export const GATE_WALK = { top: 0.1, width: 0.46, offset: 0.36 } as const;

/** What the lock is doing now, written by the boat's clock and read by whoever walks. */
export interface CanalGateState {
  /** 0 shut, 1 folded back. */
  lower: number;
  upper: number;
}
export const canalGateState: CanalGateState = { lower: 0, upper: 0 };

/** ART E8boat: the stacks of flour by the two cranes, written by the boat's load. */
export const canalStacks: { x: number; z: number; solid: boolean }[] = [];
export const STACK_HALF = 0.62;

/** Is this point over the walkway of the shut pair `gate` (`margin` metres in from its edge)? */
function onGateLine(x: number, z: number, gate: number, margin = 0): boolean {
  const across = Math.abs(x - CANAL_X);
  if (across > CANAL_GATES.heelX + 0.3) return false;
  const line =
    CANAL_GATES.heels[gate] +
    (CANAL_GATES.heelX - across) * (CANAL_GATES.point / CANAL_GATES.heelX);
  const off = z - (line - GATE_WALK.offset / Math.cos(GATE_CLOSED_ANGLE));
  return Math.abs(off) <= GATE_WALK.width / 2 + 0.24 - margin;
}
/** The same, of a pair that is shut now. */
function onGateWalk(x: number, z: number, margin: number): boolean {
  return CANAL_GATES.heels.some(
    (_, i) =>
      (i ? canalGateState.upper : canalGateState.lower) <= 0.001 && onGateLine(x, z, i, margin)
  );
}

/** Floor height of the lockside, its steps and the walks along shut gates; else null. */
export function canalLockWalkingHeight(x: number, z: number): number | null {
  if (!CANAL_LOCK_ON) return null;
  const across = Math.abs(x - CANAL_X);
  if (across > CANAL_HALF_OUTER + LOCK_STEPS.rises * LOCK_STEPS.going) return null;
  if (z < LOCKSIDE.minZ || z > LOCKSIDE.maxZ) return null;
  if (across > CANAL_HALF_OUTER) {
    if (z < LOCK_STEPS.minZ || z > LOCK_STEPS.maxZ) return null;
    return LOCK_STEP_TREADS.find((s) => x >= s.minX && x <= s.maxX)?.top ?? null;
  }
  const side: Side = x < CANAL_X ? -1 : 1;
  const edge = canalEdgeX(side, z);
  if (side < 0 ? x <= edge : x >= edge) return CANAL_LEVELS.highCoping;
  // The floor stays under somebody on a gate as it opens, until they are walked off it.
  return CANAL_GATES.heels.some((_, i) => onGateLine(x, z, i))
    ? CANAL_LEVELS.highCoping + GATE_WALK.top
    : null;
}

/**
 * Metres a second, toward -x or +x, that somebody left standing on a gate which
 * has begun to open is walked off it, to the nearer side; 0 for everybody else.
 */
export function canalGateStepOff(x: number, z: number, feet: number): number {
  if (!CANAL_LOCK_ON || feet < CANAL_LEVELS.highCoping - 0.3) return 0;
  if (feet > CANAL_LEVELS.highCoping + 0.6) return 0;
  const across = x - CANAL_X;
  if (Math.abs(across) > CANAL_LOCK.chamberHalf + CANAL_LOCK.recess + 0.3) return 0;
  const moving = CANAL_GATES.heels.some(
    (_, i) => (i ? canalGateState.upper : canalGateState.lower) > 0.001 && onGateLine(x, z, i)
  );
  return moving ? (across < 0 ? -2.6 : 2.6) : 0;
}

/** Near enough to the lock for steps to be climbed one at a time. */
export function nearCanalLock(x: number, z: number): boolean {
  return (
    CANAL_LOCK_ON &&
    Math.abs(x - CANAL_X) < CANAL_HALF_OUTER + LOCK_STEPS.rises * LOCK_STEPS.going + 0.5 &&
    z > LOCKSIDE.minZ - 0.5 &&
    z < LOCKSIDE.maxZ + 0.5
  );
}

/** Metres of stone north of the water: the overflow's north wall, carried on across the canal. */
const NORTH_HEAD = 0.8;

/**
 * Water, banks, balance beams and the open lock stop a person on foot.
 * `feet` is the height of the soles. Somebody on the footbridge, on its ramps or
 * flying above the coping passes over; somebody on the lockside may not step
 * into the chamber, and may cross only on a shut gate.
 */
export function canalLockBlocks(x: number, z: number, feet: number, radius = 0.4): boolean {
  if (!CANAL_LOCK_ON) return false;
  if (feet < 1.6)
    for (const s of canalStacks)
      if (s.solid && Math.max(Math.abs(x - s.x), Math.abs(z - s.z)) < STACK_HALF + radius)
        return true;
  const across = Math.abs(x - CANAL_X);
  const head = z < CANAL_NORTH && z > CANAL_NORTH - NORTH_HEAD - radius;
  if (across > 11 || (z < CANAL_NORTH && !head) || z > CANAL_SOUTH + 1 + radius) return false;
  const lockside = z > LOCKSIDE.minZ - radius && z < LOCKSIDE.maxZ + radius;
  const coping = z > CANAL_LOCK.raiseZ ? CANAL_LEVELS.highCoping : CANAL_LEVELS.lowCoping;
  if (feet > coping + 0.5) return false;
  // The head at the river end, which people used to walk through into the water.
  if (head) return across < CANAL_HALF_OUTER + radius;
  if (lockside && feet > CANAL_LEVELS.highCoping - 0.12) {
    // Up on the lockside: its back is a drop except at the steps, and the
    // chamber's edge is a drop except along a shut gate.
    if (z < LOCKSIDE.minZ + radius || z > LOCKSIDE.maxZ - radius) return true;
    const steps = z > LOCK_STEPS.minZ + 0.2 && z < LOCK_STEPS.maxZ - 0.2;
    if (across > CANAL_HALF_OUTER - 0.25 && !steps) return true;
    if (beamBlocks(x, z, radius)) return true;
    const side: Side = x < CANAL_X ? -1 : 1;
    const toEdge = side < 0 ? canalEdgeX(side, z) - x : x - canalEdgeX(side, z);
    if (toEdge > 0.25) return false;
    return !onGateWalk(x, z, 0.12);
  }
  // On the steps, or anywhere at the foot of the banks.
  if (lockside && z > LOCK_STEPS.minZ + 0.2 && z < LOCK_STEPS.maxZ - 0.2) return false;
  const side: Side = x < CANAL_X ? -1 : 1;
  const flight =
    lockside &&
    z > LOCK_STEPS.minZ - radius &&
    z < LOCK_STEPS.maxZ + radius &&
    across < CANAL_HALF_OUTER + (LOCK_STEPS.rises - 1) * LOCK_STEPS.going;
  if (flight) return true;
  // The closed south head runs from bank to bank.
  if (z > CANAL_SOUTH - radius) return across < CANAL_HALF_OUTER + radius;
  // Somebody who came down in the water may wade there; only the stone holds them.
  if (across < Math.abs(canalEdgeX(side, z) - CANAL_X) - radius) return false;
  return across < Math.abs(outerEdgeX(side, z) - CANAL_X) + radius;
}

/**
 * Whether somebody whose soles would be at `feet` would stand down in the water. The
 * banks let nobody out of it, so a walk never starts there; a bridge and a shut
 * gate are higher.
 */
export function inCanalWater(x: number, z: number, feet: number): boolean {
  if (!CANAL_LOCK_ON || feet >= CANAL_LEVELS.lowCoping) return false;
  if (z < CANAL_NORTH || z > CANAL_SOUTH) return false;
  return Math.abs(x - CANAL_X) < Math.abs(canalEdgeX(x < CANAL_X ? -1 : 1, z) - CANAL_X);
}

const OUTER = { west: canalOuterEdge(-1), east: canalOuterEdge(1) } as const;
function outerEdgeX(side: Side, z: number): number {
  const points = side < 0 ? OUTER.west : OUTER.east;
  let widest = CANAL_X + side * CANAL_HALF_OUTER;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    if (z < Math.min(az, bz) || z > Math.max(az, bz) || az === bz) continue;
    const x = ax + ((bx - ax) * (z - az)) / (bz - az);
    widest = side < 0 ? Math.min(widest, x) : Math.max(widest, x);
  }
  return widest;
}

/**
 * A balance beam is waist high: nobody walks through one, whichever way it points,
 * though the way onto a gate goes close along it, a hand on its back.
 */
function beamBlocks(x: number, z: number, radius: number): boolean {
  for (const side of [-1, 1] as const)
    for (let i = 0; i < CANAL_GATES.heels.length; i++) {
      const angle = lockLeafAngle(i ? canalGateState.upper : canalGateState.lower);
      // The beam runs on past the heel, away from the leaf.
      const dx = side * Math.cos(angle);
      const dz = -Math.sin(angle);
      const px = x - (CANAL_X + side * CANAL_GATES.heelX);
      const pz = z - CANAL_GATES.heels[i];
      const along = Math.min(CANAL_GATES.beam, Math.max(0.15, px * dx + pz * dz));
      if (Math.hypot(px - along * dx, pz - along * dz) < radius * 0.35 + 0.16) return true;
    }
  return false;
}
