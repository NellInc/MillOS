import { LOOKOUT_SOLIDS, nearLookout, pathHeight, pathSection } from '../constants/stepFreePaths';
import { MILLOS_RIVER_CONFIG } from '../components/terrain/splatMapGenerator';
import {
  isWithinWalkingDomain,
  moveWalkingPosition as walk,
  sampleWalkingGroundHeight as ground,
  walkingBlocks as blockedByStructure,
} from './castleNavigation';

export function sampleWalkingGroundHeight(x: number, z: number, segments: number) {
  return pathHeight(x, z) ?? ground(x, z, segments);
}
export function isDryWalkingGround(x: number, z: number, segments: number) {
  return sampleWalkingGroundHeight(x, z, segments) >= MILLOS_RIVER_CONFIG.waterLevel + 0.08;
}
export function walkingBlocks(x: number, z: number, feet: number, radius = 0.4, bodyHeight = 1.8) {
  if (nearLookout(x, z, radius + 0.1)) {
    for (const { centre, size, cos, sin } of LOOKOUT_SOLIDS) {
      if (feet >= centre[1] + size[1] / 2 || feet + bodyHeight <= centre[1] - size[1] / 2) continue;
      const dx = x - centre[0],
        dz = z - centre[2];
      const u = Math.max(0, Math.abs(dx * cos - dz * sin) - size[0] / 2);
      const v = Math.max(0, Math.abs(dx * sin + dz * cos) - size[2] / 2);
      if (u * u + v * v < radius * radius) return true;
    }
  }
  const slab = pathSection(x, z, radius);
  if (
    slab?.guarded &&
    feet < Math.max(slab.y, slab.Y) + 1 &&
    Math.abs((x - slab.x) * slab.v - (z - slab.z) * slab.u) > slab.halfWidth - radius - 0.07
  )
    return true;
  return blockedByStructure(x, z, feet, radius, bodyHeight);
}

/** A chair may cross a flush threshold but cannot climb even a single
 * tread. Check the grade over the wheelbase too: small frame deltas alone
 * would let a slow approach climb an arbitrarily steep bank. */
export function chairSpawnClear(x: number, z: number, segments: number) {
  const y = sampleWalkingGroundHeight(x, z, segments);
  const tolerance = 0.035;
  for (const sign of [-1, 1]) {
    if (
      Math.abs(y - sampleWalkingGroundHeight(x + sign * 0.35, z, segments)) > tolerance ||
      Math.abs(y - sampleWalkingGroundHeight(x, z + sign * 0.35, segments)) > tolerance
    )
      return false;
  }
  return true;
}

/** Substeps are shorter than half a tread even during a sprint/tab hitch.
 * This also keeps the unchanged factory collision callback from tunnelling.
 */
export function moveWalkingPosition(
  position: { x: number; y: number; z: number },
  dx: number,
  dz: number,
  segments: number,
  grounded: boolean,
  eyeHeight: number,
  blocked: (x: number, z: number) => boolean,
  bodyHeight = 1.8,
  chair = false
): void {
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));

  // Ordinary walking stays on the original terrain mover, including its
  // regional step rules. Only the new boardwalks and wheels need a new floor.
  const sx = dx / count,
    sz = dz / count;
  for (let i = 0; i < count; i++) {
    if (
      !chair &&
      !nearLookout(position.x, position.z, 0.7) &&
      !pathSection(position.x, position.z, 0.4) &&
      !pathSection(position.x + sx, position.z, 0.4) &&
      !pathSection(position.x + sx, position.z + sz, 0.4) &&
      !pathSection(position.x, position.z + sz, 0.4)
    ) {
      walk(position, sx, sz, segments, grounded, eyeHeight, blocked, bodyHeight);
      continue;
    }
    for (const axis of ['x', 'z'] as const) {
      const x = position.x + (axis === 'x' ? sx : 0),
        z = position.z + (axis === 'z' ? sz : 0);
      const floor = sampleWalkingGroundHeight(x, z, segments),
        feet = position.y - eyeHeight;
      if (
        !isWithinWalkingDomain(x, z) ||
        (grounded && floor < MILLOS_RIVER_CONFIG.waterLevel + 0.08)
      )
        continue;
      if (grounded && Math.abs(floor - feet) > (chair ? 0.02001 : 0.23)) continue;
      if (
        (chair && !chairSpawnClear(x, z, segments)) ||
        blocked(x, z) ||
        walkingBlocks(x, z, Math.max(feet, grounded ? floor : feet), 0.4, bodyHeight)
      )
        continue;
      position[axis] = axis === 'x' ? x : z;
      if (grounded) position.y = floor + eyeHeight;
    }
  }
}
