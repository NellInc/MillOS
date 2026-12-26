/**
 * Where a player on foot may stand, and where first person may put them down.
 *
 * Shared by the desktop and phone controllers, which each carried a copy.
 *
 * A spawn point has to pass two tests, because the walker tests only its
 * destination: (1) it is free to stand on, and (2) the walker can get away from
 * it. Without (2) the ring search accepted the first free point it met, and a
 * camera above an enclosed yard put the player in a place with no way out on
 * foot. Measured 2026-12-12 on the real rules: 620 square metres of camera
 * positions over the castle landed in a walled 183 square metre yard behind it,
 * and three more in a one-metre pocket at (-100, 136).
 * Working if no camera position spawns a player who cannot walk
 * `SPAWN_ESCAPE_METRES` from where they stand (firstPersonSpawn.test.ts).
 */
import {
  chairSpawnClear,
  isDryWalkingGround,
  moveWalkingPosition,
  sampleWalkingGroundHeight,
  walkingBlocks,
} from './stepFreeNavigation';
import { isWithinWalkingDomain } from './castleNavigation';
import { HILL_TURNS, HILL_WALK } from '../constants/stepFreePaths';
import { inCanalWater } from '../constants/canalLockLayout';
import { walkingObstacleBlocks } from './walkingObstacles';
import { dockEdgeBlocks } from '../components/truckbay/dockEdge';
import { hallWalkingSolidAt } from '../constants/hallWalkingSolids';
import { artOn } from '../runtime/artSwitches';
import {
  createConveyorObstacles,
  createMachineObstacles,
  DOCK_PLATFORM_OBSTACLES,
} from '../constants/factoryObstacles';
import { SEATED_EYE } from '../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from './cameraNavigation';

/** The walker's collision radius, in metres. */
export const FIRST_PERSON_RADIUS = 0.4;
/** A spawn must let the walker get this far from it. The largest enclosure found is 40 m across. */
export const SPAWN_ESCAPE_METRES = 60;

// Shared footprints keep first-person navigation aligned with all five bins.
const COLLISION_BOXES = [
  ...createMachineObstacles(0),
  ...createConveyorObstacles(),
  ...DOCK_PLATFORM_OBSTACLES,
];

const HALL_IS_SOLID = artOn('A24');

/** True when a player standing at (x, z) would overlap the world edge or an obstacle. */
export const walkingCollides = (x: number, z: number): boolean => {
  // Valley boundary plus the shared, bounded castle approach.
  if (!isWithinWalkingDomain(x, z, FIRST_PERSON_RADIUS)) return true;
  // Cottages, garden walls, the perimeter fence and the station shop.
  if (walkingObstacleBlocks(x, z, FIRST_PERSON_RADIUS)) return true;
  // Art entries B14 and A15dock: the truck doorways and the dock mirrors' posts.
  if (dockEdgeBlocks(x, z, FIRST_PERSON_RADIUS)) return true;
  // The hall's barriers, desks, stacks and racks.
  if (HALL_IS_SOLID && hallWalkingSolidAt(x, z, FIRST_PERSON_RADIUS)) return true;
  for (const box of COLLISION_BOXES) {
    if (
      x + FIRST_PERSON_RADIUS > box.minX &&
      x - FIRST_PERSON_RADIUS < box.maxX &&
      z + FIRST_PERSON_RADIUS > box.minZ &&
      z - FIRST_PERSON_RADIUS < box.maxZ
    ) {
      return true;
    }
  }
  return false;
};

/** True when a player may stand at (x, z): clear of obstacles, on dry ground, out of the canal. */
export const canStandAt = (x: number, z: number, segments: number): boolean =>
  !walkingCollides(x, z) &&
  isDryWalkingGround(x, z, segments) &&
  !walkingBlocks(x, z, sampleWalkingGroundHeight(x, z, segments)) &&
  !inCanalWater(x, z, sampleWalkingGroundHeight(x, z, segments));

/**
 * The flood's stride. Coarse on purpose: the check runs once, as first person
 * starts, and must not be felt. A gap narrower than this reads as closed, which
 * only moves the spawn to the next free point.
 */
const FOOT_LATTICE = 0.5;
/** 400 square metres on foot, 1,600 on wheels (including the river flats). */
const MAX_CELLS = 1600;
// A bank can enclose a chair even on a broad plateau. Bound the work of
// the whole ring search to one full flood and reserve a third for direct
// escapes from neighbouring candidates. An unfinished search proves nothing.
const MAX_PROBES = MAX_CELLS * 8;
type SpawnSearch = { enclosed: Set<number>; probes: number };
/** Enclosure cells are remembered by the metre, so a near neighbour is not flooded again. */
const cellKey = (x: number, z: number): number =>
  (Math.round(x) + 4096) * 8192 + Math.round(z) + 4096;
const footKey = (x: number, z: number): number =>
  (Math.round(x / FOOT_LATTICE) + 8192) * 16384 + Math.round(z / FOOT_LATTICE) + 8192;
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)] as const;
});
const _walker = { x: 0, y: 0, z: 0 };
const foot = HILL_WALK[0];
const top = HILL_WALK[HILL_WALK.length - 1];
// Extend the top landing's centreline through the gate to the open court.
const courtX = top.X + 10 * top.u;
const courtZ = top.Z + 10 * top.v;
// The turn that ends the long straight of the ramp.
const [bendX, bendZ] = HILL_TURNS[HILL_TURNS.length - 1];

// The narrow ridge ramp runs between compass bearings. A metre lattice
// cannot follow its bend reliably. Try the actual alignment, checking every
// step and measuring displacement from the original point even if we slide.
function canRollAlongRidge(x: number, z: number, segments: number, distance: number) {
  _walker.x = x;
  _walker.z = z;
  _walker.y = SEATED_EYE + sampleWalkingGroundHeight(x, z, segments);
  const to = (a: number, b: number) => {
    const dx = a - _walker.x,
      dz = b - _walker.z;
    const length = Math.hypot(dx, dz);
    const scale = length > distance + 1 ? (distance + 1) / length : 1;
    moveWalkingPosition(
      _walker,
      dx * scale,
      dz * scale,
      segments,
      true,
      SEATED_EYE,
      walkingCollides,
      1.48,
      true
    );
    return Math.hypot(_walker.x - x, _walker.z - z) >= distance;
  };
  if (x > top.X && (to(courtX, courtZ) || to(top.X, top.Z))) return true;
  for (const [a, b] of HILL_TURNS) if (x > a && to(a, b)) return true;
  return x > (bendX + foot.x) / 2 ? to(foot.x, foot.z) : to(bendX, bendZ);
}

/** One move of the real walker from (x, z); the result is left in `_walker`. */
const stepFrom = (
  x: number,
  z: number,
  dx: number,
  dz: number,
  segments: number,
  chair: boolean
): void => {
  const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
  _walker.x = x;
  _walker.z = z;
  _walker.y = eye + sampleWalkingGroundHeight(x, z, segments);
  moveWalkingPosition(
    _walker,
    dx,
    dz,
    segments,
    true,
    eye,
    walkingCollides,
    chair ? 1.48 : 1.8,
    chair
  );
};

/**
 * True when the walker's own rules let a player get `distance` metres from
 * (x, z). A straight walk answers on open ground; otherwise a flood that
 * always expands its furthest cell finds the way round, or exhausts the
 * enclosure. The search remembers the cells of an enclosure that was exhausted,
 * so a caller trying its neighbours does not flood it again.
 */
export function canWalkAway(
  x: number,
  z: number,
  segments: number,
  distance = SPAWN_ESCAPE_METRES,
  chair = false,
  search?: SpawnSearch
): boolean {
  // A flood from the rear yard can reach the gate's metre bucket without
  // finding the narrow ramp. Check the actual centreline before that cache.
  if (chair && z <= foot.z && x >= foot.x && canRollAlongRidge(x, z, segments, distance))
    return true;
  if (search?.enclosed.has(cellKey(x, z))) return false;
  for (const [ux, uz] of DIRECTIONS) {
    let px = x;
    let pz = z;
    for (let i = 0; i < (distance / 0.5) * 1.5; i++) {
      if (chair && search && ++search.probes > MAX_PROBES) return false;
      stepFrom(px, pz, ux * 0.5, uz * 0.5, segments, chair);
      if (Math.hypot(_walker.x - px, _walker.z - pz) < 0.05) break;
      px = _walker.x;
      pz = _walker.z;
      if (Math.hypot(px - x, pz - z) >= distance) return true;
    }
  }
  // The river flats can fit more than 1,600 half-metre cells. Use metre
  // buckets on wheels, still testing the entire move in <= 12 cm substeps.
  const stride = chair ? 1 : FOOT_LATTICE;
  const floodKey = chair ? cellKey : footKey;
  // Buckets by distance ring; the furthest ring is expanded first.
  const seen = new Set<number>([floodKey(x, z)]);
  const reached: number[] = [x, z];
  const rings: number[][] = [[x, z]];
  let top = 0;
  while (top >= 0 && seen.size < MAX_CELLS) {
    const ring = rings[top];
    if (!ring || ring.length === 0) {
      top--;
      continue;
    }
    const cz = ring.pop() as number;
    const cx = ring.pop() as number;
    for (const [ux, uz] of DIRECTIONS) {
      const dx = ux * stride;
      const dz = uz * stride;
      if (chair) {
        // A blocked diagonal can slide onto either axis. Skip the expensive
        // wheelbase checks only if every possible landing cell was visited.
        if (
          seen.has(floodKey(cx + dx, cz + dz)) &&
          seen.has(floodKey(cx + dx, cz)) &&
          seen.has(floodKey(cx, cz + dz))
        )
          continue;
        if (search && ++search.probes > (MAX_PROBES * 2) / 3) return false;
      }
      stepFrom(cx, cz, dx, dz, segments, chair);
      const nx = _walker.x;
      const nz = _walker.z;
      if (Math.hypot(nx - cx, nz - cz) < stride * 0.5) continue;
      const key = floodKey(nx, nz);
      if (seen.has(key)) continue;
      seen.add(key);
      const away = Math.hypot(nx - x, nz - z);
      if (away >= distance) return true;
      reached.push(nx, nz);
      const index = Math.floor(away / stride);
      (rings[index] ??= []).push(nx, nz);
      if (index > top) top = index;
    }
  }
  // Keep the original enclosure-size rule on foot. On wheels a steep
  // riverbank can trap a larger area. Never cache a partial flood.
  if (seen.size >= MAX_CELLS) return !chair;
  if (search)
    for (let i = 0; i < reached.length; i += 2)
      search.enclosed.add(cellKey(reached[i], reached[i + 1]));
  return false;
}

/**
 * Nearest point to (x, z) where a player can stand and walk away from.
 * Movement tests only the destination, so a spawn inside a box rejects every
 * step and freezes the player; several orbit presets and machine-focus poses
 * sit directly above a conveyor footprint. A chair needs level ground along
 * the entire escape, including the flood around obstacles. A level start
 * alone can leave it on a shelf surrounded by banks it cannot climb.
 */
export function findFreeWalkingSpawn(
  x: number,
  z: number,
  segments: number,
  chair = false
): [number, number] {
  const search = { enclosed: new Set<number>(), probes: 0 };
  const good = (a: number, b: number) =>
    canStandAt(a, b, segments) &&
    (!chair || chairSpawnClear(a, b, segments)) &&
    canWalkAway(a, b, segments, SPAWN_ESCAPE_METRES, chair, search);
  if (good(x, z)) return [x, z];
  // An orbit camera over a tower or the walled rear yard belongs at the
  // accessible gate, not the fallback mill door on the other side of the valley.
  if (chair && x >= bendX && z <= bendZ && good(courtX, courtZ)) return [courtX, courtZ];
  for (let r = 1; r <= 64; r++) {
    for (let i = 0; i < 16; i++) {
      if (search.probes >= MAX_PROBES) return [37, 48];
      const a = (i / 16) * Math.PI * 2;
      const cx = x + r * Math.cos(a);
      const cz = z + r * Math.sin(a);
      if (good(cx, cz)) return [cx, cz];
    }
  }
  return chair ? [37, 48] : [x, z];
}
