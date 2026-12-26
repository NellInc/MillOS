import { RAILWAY_LEVELS, RAILWAY_STATION } from './railwayLayout';
import { SITE_LAYOUT } from './siteLayout';
import { CASTLE_COURT_HEIGHT, CASTLE_ROCK_SINK, CASTLE_STAIR_X } from './castleAccess';
import { BUS_PORTAL, BUS_SHELTER_SITE, BUS_STOP } from './publicRealmLayout';
import { CASTLE_COURT_BUILT, RAMP_LANDING } from './castleCourt';
import { artOn } from '../runtime/artSwitches';

type Point = [number, number, number];
const castle = SITE_LAYOUT.landmarks.castle;
function gateway(z: number, x: number = CASTLE_STAIR_X - 0.97): Point {
  const yaw = castle.rotation[1];
  return [
    castle.position[0] + castle.scale * (x * Math.cos(yaw) + z * Math.sin(yaw)),
    castle.position[1] + castle.scale * (CASTLE_COURT_HEIGHT - CASTLE_ROCK_SINK),
    castle.position[2] + castle.scale * (z * Math.cos(yaw) - x * Math.sin(yaw)),
  ];
}

/** Continuous box tops, in world metres. Use the same section endpoints to
 * draw, collide and navigate: never smooth a flight of stairs in the camera. */
function path(points: Point[], halfWidth: number, guarded = true) {
  return points.slice(1).map(([X, Y, Z], i) => {
    const [x, y, z] = points[i],
      dx = X - x,
      dz = Z - z,
      rise = Y - y;
    const length = Math.hypot(dx, dz),
      yaw = Math.atan2(dx, dz),
      pitch = -Math.atan2(rise, length);
    const u = dx / length,
      v = dz / length;
    const offset = Math.sin(pitch) * 0.075;
    const centre: Point = [
      (x + X) / 2 - offset * u,
      (y + Y) / 2 - 0.075 * Math.cos(pitch),
      (z + Z) / 2 - offset * v,
    ];
    const size: Point = [halfWidth * 2, 0.15, Math.hypot(length, rise)];
    return { x, y, z, X, Y, Z, halfWidth, guarded, u, v, length, yaw, pitch, centre, size };
  });
}
// The ridge path steepens abruptly on its last bend. Take the rise over
// the whole approach on a timber viaduct, with a resting bay between spans.
// The last level section meets the left half of the gate, clear of the lamps.
// ART F5: it runs beside the steps, not over them, to a stone landing at their head; the old
// line goes when F5 is on for good. The bend is where the grade stays what it was.
const beside = CASTLE_COURT_BUILT;
const { lane, minX: landingX, minZ: landingZ, maxZ: deckEnd } = RAMP_LANDING;
const foot: Point = [-1, -0.02, -204.5],
  bend = beside ? gateway(28.4, lane) : gateway(29);
const hill: Point[] = [foot];
const spans = 22,
  bay = 1.75,
  run = Math.hypot(bend[0] - foot[0], bend[2] - foot[2]);
for (let i = 1; i <= spans; i++) {
  const h = foot[1] + ((bend[1] - foot[1]) * i) / spans;
  for (const t of [i / spans - bay / run, i / spans])
    hill.push([foot[0] + (bend[0] - foot[0]) * t, h, foot[2] + (bend[2] - foot[2]) * t]);
}
hill.push(beside ? gateway(deckEnd, lane) : gateway(16.5));
export const HILL_WALK = path(hill, 0.94);
// Overlap the two level decks at their shallow bend. Both wheels need
// support at the outside corner, including when approaching from above.
const last = HILL_WALK[HILL_WALK.length - 1];
last.x -= 0.36 * last.u;
last.z -= 0.36 * last.v;
last.centre[0] -= 0.18 * last.u;
last.centre[2] -= 0.18 * last.v;
last.size[2] += 0.36;
last.length += 0.36;
// Over the landing, through the cheek of the steps and to the middle of the way in: no deck of
// their own, only stone that the castle draws, so they carry no rails.
if (beside) {
  const across = (landingZ + deckEnd) / 2;
  HILL_WALK.push(
    ...path(
      [gateway(across, landingX), gateway(across, lane), gateway(across, 5.55)],
      ((deckEnd - landingZ) / 2) * castle.scale,
      false
    ),
    ...path([gateway(16.45), gateway(15.95)], 0.6, false)
  );
}
/** Where a chair turns on the way down from the gate, in plan: x, z. */
export const HILL_TURNS: readonly (readonly [number, number])[] = beside
  ? [gateway(16.45), gateway((landingZ + deckEnd) / 2, lane), bend].map(
      ([x, , z]) => [x, z] as const
    )
  : [[last.x, last.z]];
/** Where the ramp to the river deck comes down. It lands behind the lorries' lane, on the
 * bank's own paving, with room to stop before the crossing (`RIVER_CROSSING`). */
// ART endYard: the old foot, in the middle of that lane, goes when endYard is on for good.
const RIVER_FOOT = artOn('endYard') ? -103.4 : -94;
export const RIVER_WALK = path(
  [
    [-6, -0.02, RIVER_FOOT],
    [-6, 0.46, RIVER_FOOT - 10],
    [-6, 0.46, -186],
    [-6, -0.02, -196],
  ],
  1.2
);
// The shelter's end screens rule out a side entry. Grade up to its open
// front from the south, leaving the northern boarding lane clear.
const apron = BUS_SHELTER_SITE.platform.top;
export const STOP_WALK = path(
  [
    [27.4, -0.02, 144.5],
    [27.4, apron, 141.9],
    [27.4, apron, 138.35],
  ],
  0.47,
  false
);
// The four walks from the shuttle sill meet two different edges of the
// landing. Measure along each ray, not just across the width of the bus.
const nose = STOP_WALK[STOP_WALK.length - 1];
const platform = BUS_SHELTER_SITE.platform;
export const SHELTER_STEP = {
  x: BUS_STOP.x - BUS_PORTAL.x,
  z: BUS_STOP.z - BUS_PORTAL.z,
  top: platform.top,
  going: 0.48,
  approachSteps: 1.71,
  landingSteps: 2,
} as const;
const front = BUS_SHELTER_SITE.position[0] - platform.halfZ;
const end = BUS_SHELTER_SITE.position[2] - platform.halfX;
export function shelterStepMetres(x: number, z: number) {
  const dx = x - SHELTER_STEP.x,
    dz = z - SHELTER_STEP.z;
  if (dx <= 0 || dz <= 0) return -Infinity;
  const walk = Math.max(
    (nose.X - nose.halfWidth - SHELTER_STEP.x) / dx,
    (nose.Z - SHELTER_STEP.z) / dz
  );
  const slab = Math.max((front - SHELTER_STEP.x) / dx, (end - SHELTER_STEP.z) / dz);
  return Math.hypot(dx, dz) * (1 - Math.min(walk, slab));
}
const { entranceSteps, entranceZ } = RAILWAY_STATION;
const doorX = entranceSteps.face - entranceSteps.landing / 2;
const doorZ = entranceZ + entranceSteps.halfWidth;
const { platformTop, ground } = RAILWAY_LEVELS;
const mid = (platformTop + ground) / 2;
export const BOOKING_WALK = path(
  [
    [doorX, ground, doorZ + 22],
    [doorX, mid, doorZ + 12],
    [doorX, mid, doorZ + 10],
    [doorX, platformTop, doorZ],
  ],
  1
);
// South-bank wildlife terrace. The chair comes round the dry east end of
// the privet. A broad level corner connects the graded entry to the viewing
// bay. Only the outside edges carry ironwork: no rail across either turn.
export const RIVER_LOOKOUT = {
  west: 7.77,
  east: 12,
  north: -121.77,
  threshold: -119.25,
  south: -117.15,
  top: 0.02,
  entry: -111.5,
  entranceX: 26.65,
  bench: { x: 8.97, z: -120.25 },
  board: { x: 11.04, z: -121.21, yaw: -0.34 },
} as const;
const { west, east, north, south, threshold, top, entry, entranceX, bench, board } = RIVER_LOOKOUT;
const half = (south - threshold) / 2;
const turnZ = south - half;
const bayX = (west + east) / 2;
const entryWest = entranceX - half,
  entryEast = entranceX + half;
const toe = SITE_LAYOUT.datum.terrain;
export const LOOKOUT_WALK = [
  ...path(
    [
      [entranceX, toe, entry],
      [entranceX, top, south],
    ],
    half,
    false
  ),
  ...path(
    [
      [entryEast, top, turnZ],
      [west, top, turnZ],
    ],
    half,
    false
  ),
  ...path(
    [
      [bayX, top, threshold],
      [bayX, top, north],
    ],
    (east - west) / 2,
    false
  ),
];
export const LOOKOUT_RAILS = path(
  [
    [entryWest, toe, entry],
    [entryWest, top, south],
    [west, top, south],
    [west, top, north],
    [east, top, north],
    [east, top, threshold],
    [entryEast, top, threshold],
    [entryEast, top, south],
    [entryEast, toe, entry],
  ],
  0.065
);

function fixture(
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  yaw = 0,
  floor: number = top
) {
  const centre: Point = [x, floor + height / 2, z];
  const size: Point = [width, height, depth];
  return { centre, size, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
}
// Shared by the three walking controllers and Rapier. The board follows the
// yaw of the actual lectern, leaving a clear companion space beside the bench.
export const LOOKOUT_SOLIDS = [
  ...LOOKOUT_RAILS.map((s) =>
    fixture(
      (s.x + s.X) / 2,
      (s.z + s.Z) / 2,
      s.halfWidth * 2,
      1.07 + Math.abs(s.Y - s.y),
      s.length,
      s.yaw,
      Math.min(s.y, s.Y)
    )
  ),
  fixture(bench.x, bench.z, 1.94, 0.94, 0.56),
  fixture(board.x, board.z, 1.08, 1.23, 0.64, board.yaw),
];

export function nearLookout(x: number, z: number, margin = 0) {
  return (
    x >= west - margin && x <= entryEast + margin && z >= north - margin && z <= entry + margin
  );
}

export const STEP_FREE_PATHS = [RIVER_WALK, HILL_WALK, STOP_WALK, BOOKING_WALK, LOOKOUT_WALK];

export function pathSection(x: number, z: number, margin = 0) {
  const path =
    Math.abs(x - doorX) <= 1 + margin && z >= doorZ && z <= doorZ + 22
      ? BOOKING_WALK
      : x >= 26.85 - margin && x <= 27.95 + margin && z > 138 && z < 145
        ? STOP_WALK
        : x >= -7.2 - margin && x <= -4.8 + margin && z >= -196 && z <= -94
          ? RIVER_WALK
          : nearLookout(x, z, margin)
            ? LOOKOUT_WALK
            : z < -203 && x >= -2 - margin && x < 242
              ? HILL_WALK
              : null;
  if (!path) return null;
  for (const slab of path) {
    const dx = x - slab.x,
      dz = z - slab.z;
    const along = dx * slab.u + dz * slab.v;
    if (
      along >= -1e-7 &&
      along <= slab.length + 1e-7 &&
      Math.abs(dx * slab.v - dz * slab.u) <= slab.halfWidth + margin
    )
      return slab;
  }
  return null;
}
export function pathHeight(x: number, z: number) {
  const slab = pathSection(x, z);
  if (!slab) return null;
  return (
    slab.y + ((slab.Y - slab.y) * ((x - slab.x) * slab.u + (z - slab.z) * slab.v)) / slab.length
  );
}
