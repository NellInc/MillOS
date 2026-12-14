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
  isDryWalkingGround,
  moveWalkingPosition,
  sampleWalkingGroundHeight,
  walkingBlocks,
} from './stepFreeNavigation';
import { isWithinWalkingDomain } from './castleNavigation';
import { walkingObstacleBlocks } from './walkingObstacles';
import {
  createConveyorObstacles,
  createMachineObstacles,
  DOCK_PLATFORM_OBSTACLES,
} from '../constants/factoryObstacles';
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

/** True when a player standing at (x, z) would overlap the world edge or an obstacle. */
export const walkingCollides = (x: number, z: number): boolean => {
  // Valley boundary plus the shared, bounded castle approach.
  if (!isWithinWalkingDomain(x, z, FIRST_PERSON_RADIUS)) return true;
  // Cottages, garden walls, the perimeter fence and the station shop.
  if (walkingObstacleBlocks(x, z, FIRST_PERSON_RADIUS)) return true;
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

/** True when a player may stand at (x, z): clear of obstacles, on dry ground. */
export const canStandAt = (x: number, z: number, segments: number): boolean =>
  !walkingCollides(x, z) &&
  isDryWalkingGround(x, z, segments) &&
  !walkingBlocks(x, z, sampleWalkingGroundHeight(x, z, segments));

/**
 * The flood's stride. Coarse on purpose: the check runs once, as first person
 * starts, and must not be felt. A gap narrower than this reads as closed, which
 * only moves the spawn to the next free point.
 */
const LATTICE = 0.5;
/** 400 square metres of flood: more than twice the largest enclosure found. */
const MAX_CELLS = 1600;
/** Enclosure cells are remembered by the metre, so a near neighbour is not flooded again. */
const cellKey = (x: number, z: number): number =>
  (Math.round(x) + 4096) * 8192 + Math.round(z) + 4096;
const floodKey = (x: number, z: number): number =>
  (Math.round(x / LATTICE) + 8192) * 16384 + Math.round(z / LATTICE) + 8192;
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)] as const;
});
const _walker = { x: 0, y: 0, z: 0 };
/** One move of the real walker from (x, z); the result is left in `_walker`. */
const stepFrom = (x: number, z: number, dx: number, dz: number, segments: number): void => {
  _walker.x = x;
  _walker.z = z;
  _walker.y = FIRST_PERSON_EYE_HEIGHT + sampleWalkingGroundHeight(x, z, segments);
  moveWalkingPosition(_walker, dx, dz, segments, true, FIRST_PERSON_EYE_HEIGHT, walkingCollides);
};

/**
 * True when the walker's own rules let a player get `distance` metres from
 * (x, z). A straight walk answers on open ground; otherwise a flood that
 * always expands its furthest cell finds the way round, or exhausts the
 * enclosure. `enclosed` collects the cells of an enclosure that was exhausted,
 * so a caller trying its neighbours does not flood it again.
 */
export function canWalkAway(
  x: number,
  z: number,
  segments: number,
  distance = SPAWN_ESCAPE_METRES,
  enclosed?: Set<number>
): boolean {
  if (enclosed?.has(cellKey(x, z))) return false;
  for (const [ux, uz] of DIRECTIONS) {
    let px = x;
    let pz = z;
    for (let i = 0; i < (distance / 0.5) * 1.5; i++) {
      stepFrom(px, pz, ux * 0.5, uz * 0.5, segments);
      if (Math.hypot(_walker.x - px, _walker.z - pz) < 0.05) break;
      px = _walker.x;
      pz = _walker.z;
      if (Math.hypot(px - x, pz - z) >= distance) return true;
    }
  }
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
      stepFrom(cx, cz, ux * LATTICE, uz * LATTICE, segments);
      const nx = _walker.x;
      const nz = _walker.z;
      if (Math.hypot(nx - cx, nz - cz) < LATTICE * 0.5) continue;
      const key = floodKey(nx, nz);
      if (seen.has(key)) continue;
      seen.add(key);
      const away = Math.hypot(nx - x, nz - z);
      if (away >= distance) return true;
      reached.push(nx, nz);
      const index = Math.floor(away / LATTICE);
      (rings[index] ??= []).push(nx, nz);
      if (index > top) top = index;
    }
  }
  // That much room is not an enclosure, whatever bounds it.
  if (seen.size >= MAX_CELLS) return true;
  if (enclosed)
    for (let i = 0; i < reached.length; i += 2) enclosed.add(cellKey(reached[i], reached[i + 1]));
  return false;
}

/**
 * Nearest point to (x, z) where a player can stand and walk away from.
 * Movement tests only the destination, so a spawn inside a box rejects every
 * step and freezes the player; several orbit presets and machine-focus poses
 * sit directly above a conveyor footprint.
 */
export function findFreeWalkingSpawn(
  x: number,
  z: number,
  segments: number,
  clear?: (x: number, z: number, segments: number) => boolean
): [number, number] {
  const enclosed = new Set<number>();
  const good = (a: number, b: number) =>
    canStandAt(a, b, segments) &&
    (!clear || clear(a, b, segments)) &&
    canWalkAway(a, b, segments, SPAWN_ESCAPE_METRES, enclosed);
  if (good(x, z)) return [x, z];
  for (let r = 1; r <= 64; r++) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const cx = x + r * Math.cos(a);
      const cz = z + r * Math.sin(a);
      if (good(cx, cz)) return [cx, cz];
    }
  }
  return clear ? [37, 48] : [x, z];
}
