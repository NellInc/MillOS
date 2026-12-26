/**
 * HOW FAR A LAMP SEES (E11): the distance from a lamp to the nearest building in each of 32
 * directions, for the lamp field (`shaders/lampField.ts`). The buildings are the walking model's
 * own list, so a house that stops a player stops the light, and one that moves takes its shadow
 * with it. Hedges, fences, seats and fittings are left out: a lamp hangs above them.
 */
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';
import { railwayStationObstacles } from '../../constants/railwayLayout';
import { LAMP_SIGHT_BINS, sightDirection } from '../../shaders/lampField';

/** A plan rectangle, turned by `cos` and `sin` about its centre when they are given. */
export interface SightWall {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  cos: number;
  sin: number;
}

const BUILDING =
  /^hall-wall-|-home$|-walls$|-church-(nave|tower|chancel|porch-(front-)?(east|west))$|-forge-gable|-allotment-shed$|^station-shop-(back|south|frontage|north)|^meadow-(terrace|shops)$|-walls-(left|right)$|^village-square-(tearooms|ironmonger|post-office|post-pier|books)(-left|-right)?$/;
/** A station box this tall is a wall; a lower one is a step, a bed or a fence. */
const STATION_WALL = 4;

let walls: SightWall[] | null = null;
export function valleySightWalls(): readonly SightWall[] {
  if (walls) return walls;
  const box = (b: { minX: number; maxX: number; minZ: number; maxZ: number }): SightWall => ({
    x: (b.minX + b.maxX) / 2,
    z: (b.minZ + b.maxZ) / 2,
    halfX: (b.maxX - b.minX) / 2,
    halfZ: (b.maxZ - b.minZ) / 2,
    cos: 1,
    sin: 0,
  });
  walls = [
    ...WALKING_OBSTACLES.filter((b) => BUILDING.test(b.id)).map((b) => b.frame ?? box(b)),
    ...railwayStationObstacles()
      .filter((b) => b.maxY - b.minY >= STATION_WALL)
      .map(box),
  ];
  return walls;
}

/** Where a ray from (x, z) meets a wall, in metres, or Infinity. A lamp inside one sees out. */
function meets(wall: SightWall, x: number, z: number, dx: number, dz: number): number {
  const [ox, oz] = [x - wall.x, z - wall.z];
  // Into the wall's own frame: the inverse of a three.js Y rotation.
  const px = ox * wall.cos - oz * wall.sin;
  const pz = ox * wall.sin + oz * wall.cos;
  const vx = dx * wall.cos - dz * wall.sin;
  const vz = dx * wall.sin + dz * wall.cos;
  let [enter, leave] = [-Infinity, Infinity];
  for (const [p, v, half] of [
    [px, vx, wall.halfX],
    [pz, vz, wall.halfZ],
  ]) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > half) return Infinity;
      continue;
    }
    const [a, b] = [(-half - p) / v, (half - p) / v];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter > leave || enter < 0 ? Infinity : enter;
}

/** A wall lamp drawn inside its wall's box is moved to stand this far in front of it. */
const STAND_OFF = 0.06;
/** Deeper in than this and the lamp is under a roof or in an arch: that box does not hide it. */
const WALL_LAMP_DEPTH = 1.2;

/**
 * The lamp's own distances, or null where no building stands within `range` (most lamps: the
 * shader then skips the question).
 */
export function lampSight(
  x: number,
  z: number,
  range: number,
  from: readonly SightWall[] = valleySightWalls()
): Float32Array | null {
  let [ox, oz] = [x, z];
  const near = from.filter(
    (wall) => Math.hypot(wall.x - x, wall.z - z) - Math.hypot(wall.halfX, wall.halfZ) < range
  );
  if (near.length === 0) return null;
  for (const wall of near) {
    const px = (ox - wall.x) * wall.cos - (oz - wall.z) * wall.sin;
    const pz = (ox - wall.x) * wall.sin + (oz - wall.z) * wall.cos;
    const deepX = wall.halfX - Math.abs(px);
    const deepZ = wall.halfZ - Math.abs(pz);
    if (deepX < 0 || deepZ < 0 || Math.min(deepX, deepZ) > WALL_LAMP_DEPTH) continue;
    const [mx, mz] =
      deepX < deepZ
        ? [Math.sign(px || 1) * (deepX + STAND_OFF), 0]
        : [0, Math.sign(pz || 1) * (deepZ + STAND_OFF)];
    ox += mx * wall.cos + mz * wall.sin;
    oz += -mx * wall.sin + mz * wall.cos;
  }
  const sight = new Float32Array(LAMP_SIGHT_BINS);
  let hidden = false;
  for (let bin = 0; bin < LAMP_SIGHT_BINS; bin += 1) {
    const [dx, dz] = sightDirection(bin);
    let reach = Infinity;
    for (const wall of near) reach = Math.min(reach, meets(wall, ox, oz, dx, dz));
    if (reach < range) hidden = true;
    sight[bin] = Math.min(reach, 63);
  }
  return hidden ? sight : null;
}
