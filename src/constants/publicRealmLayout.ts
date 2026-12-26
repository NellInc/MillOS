import { GAS_STATION_SITE, SITE_LAYOUT, SOUTH_ROAD_LANES, type LandmarkAnchor } from './siteLayout';
import { RAILWAY_ROAD } from './railwayRoadLayout';
import { VALLEY_WALK_PATHS } from './valleyWalk';
import { artOn } from '../runtime/artSwitches';
import { CANAL_BOAT_BUILT } from './canalBoatShape';
/** Shared construction palette, used by gardens and district connections.
 * Working if adjoining grounds share stone/brick/iron colours without recolouring landmarks.
 */
export const WORLD_CRAFT_PALETTE = {
  cream: '#eee2c8',
  stone: '#c5bca7',
  paving: '#b0aa97',
  brick: '#a6755d',
  slate: '#586465',
  soil: '#574538',
  leaf: '#557849',
  oak: '#70533a',
  iron: '#394a49',
} as const;
/** Delivered landing: 11 cm slab with a 25 mm manufactured arris.
 * Working if walking and physics hit its real top and stop at its bevelled footprint.
 */
export const BUS_SHELTER_SITE = {
  position: [29, 0, 140],
  rotation: -Math.PI / 2,
  platform: { halfX: 2.2, halfZ: 1.15, top: 0.11, bevel: 0.025 },
} as const;
/** The shuttle's U-turn north of the shipping checkpoint: a 7 m centre-line
 * radius, so the 2.2 x 8 m body sweeps 9.03 m from `centre`. It was centred on
 * (20, 118), where the sweep ran through the weighbridge office at (30, 120) and
 * under the checkpoint's closed inbound arm at z 113; the 12:00 art frame showed
 * the bus nose inside the office. `apronRadius` is the paved disc under it, kept
 * clear of the office wall. `placementFootprints.test.ts` sweeps the route.
 */
export const BUS_TURNAROUND = {
  centre: [17.5, 125],
  radius: 7,
  apronRadius: 10.5,
  /** Where the return leg rejoins the northbound lane, on the lane's centre. */
  rejoin: [SOUTH_ROAD_LANES.northbound, 150],
} as const;
/** Where the shuttle stands at the stop. It pulls in off the southbound lane
 * toward the kerb, so a shipping truck keeping right in that lane passes it
 * 0.75 m apart, and it stops 1.05 m short of the shelter roof's road edge
 * (x 27.85): the roof is lower than the 3 m bus. It used to stand in the lane
 * at x 23, which only worked while the trucks drove the centre line.
 * `placementFootprints.test.ts` holds the 1 m.
 */
export const BUS_PORTAL = {
  x: -1.1,
  z: 2.4,
  floor: 0.58,
  bayTravel: 0.82,
  liftWidth: 2.08,
} as const;
export const BUS_STOP = { x: 25.7, z: 140 } as const;
// Stroke zero is the actuator's lower stop. The saloon floor is world
// height .58, but the asphalt is 20 mm below datum. Put the lowered
// tread 2 mm proud of the street so neither surface fights for depth.
export const LIFT_SILL = SITE_LAYOUT.datum.terrain + 0.002;
export function liftSurfaceY(stroke: number) {
  return stroke + LIFT_SILL * (1 - stroke / BUS_PORTAL.floor);
}
// Scheduled legs use the actuator coordinate too. Blend the last stretch
// into the walking pose before the raised Mill Gate plinth.
export function shuttleFootY(x: number, y: number, z: number, aboard: boolean) {
  if (aboard) return liftSurfaceY(y);
  const d = Math.hypot(x - BUS_STOP.x + BUS_PORTAL.x, z - BUS_STOP.z + BUS_PORTAL.z);
  const u = Math.min(1, d / 0.85);
  return y + LIFT_SILL * (1 - u * u * (3 - 2 * u));
}
export function busShelterWalkingHeight(x: number, z: number): number | null {
  const site = BUS_SHELTER_SITE,
    p = site.platform,
    dx = x - site.position[0],
    dz = z - site.position[2],
    c = Math.cos(site.rotation),
    s = Math.sin(site.rotation);
  const edgeX = p.halfX - Math.abs(dx * c - dz * s),
    edgeZ = p.halfZ - Math.abs(dx * s + dz * c);
  if (edgeX < 0 || edgeZ < 0 || edgeX + edgeZ < p.bevel) return null;
  return site.position[1] + p.top - Math.max(0, p.bevel - edgeX) - Math.max(0, p.bevel - edgeZ);
}

/** Shelter-local waterproof luminaire, measured against the delivered roof.
 * Working if its housing reaches the 2.847-2.860 m soffit and the lens stays below it.
 */
export const BUS_SHELTER_LIGHT = {
  housing: { position: [0, 2.83, 0.12], size: [1.3, 0.084, 0.14] },
  lens: { position: [0, 2.779, 0.12], size: [1.14, 0.02, 0.075] },
  downlight: { position: [0, 2.753, 0.12], intensity: 26, distance: 5, color: '#ffe3a6' },
  pool: { position: [0, 0.1, 0], radius: 1.75, depthScale: 0.5 },
} as const;

/** Compact collision envelopes in delivered shelter-local metres. The bench
 * envelope encloses its slats, supports and rounded arms; the roof includes its
 * low drip fascias. No invisible wall closes the front or extends above it.
 * Working if inspection stops at real furniture/glass and can fly above the roof.
 */
function shelterBox(
  id: string,
  position: readonly [number, number, number],
  size: readonly [number, number, number]
) {
  return {
    id: `bus-shelter-${id}`,
    minX: position[0] - size[0] / 2,
    maxX: position[0] + size[0] / 2,
    minY: position[1] - size[1] / 2,
    maxY: position[1] + size[1] / 2,
    minZ: position[2] - size[2] / 2,
    maxZ: position[2] + size[2] / 2,
  };
}
export const BUS_SHELTER_SOLIDS = [
  shelterBox('bench', [0, 0.555, -0.614], [3.5, 0.91, 0.516]),
  shelterBox('rear-glass', [0, 1.4, -0.92], [3.9, 2.5, 0.04]),
  ...[-1, 1].flatMap((side) => [
    shelterBox(`cabinet-${side}`, [side * 1.98, 1.4, 0], [0.044, 2.6, 1.6]),
    ...[-1, 1].map((end) =>
      shelterBox(`post-${side}-${end}`, [side * 1.98, 1.49, end * 0.9], [0.08, 2.75, 0.08])
    ),
  ]),
  shelterBox('roof', [0, 2.895, 0], [4.4, 0.19, 2.3]),
  shelterBox('luminaire', [0, 2.8205, 0.12], [1.3, 0.103, 0.14]),
];

// The backs of the waiting room and bench face the meadow. The whole
// front and the southern half stay open for turning on the level paving.
export const MEADOW_SHELTER = { x: 7.32, z: 179.5, halfLength: 2.52, wing: 1.49 } as const;
function meadowBox(id: string, x: number, X: number, z: number, Z: number, y: number, Y: number) {
  return {
    id: 'meadow-stop-' + id,
    minX: MEADOW_SHELTER.x + x,
    maxX: MEADOW_SHELTER.x + X,
    minZ: MEADOW_SHELTER.z + z,
    maxZ: MEADOW_SHELTER.z + Z,
    minY: SITE_LAYOUT.datum.terrain + y,
    maxY: SITE_LAYOUT.datum.terrain + Y,
  };
}
const { halfLength: stopHalf, wing } = MEADOW_SHELTER;
export const MEADOW_SOLIDS = [
  meadowBox('back', -0.09, 0.09, -stopHalf, stopHalf, 0, 2.54),
  meadowBox('seat', 0.09, 0.68, -2.24, -0.12, 0, 0.97),
  ...[-stopHalf, stopHalf].map((z) =>
    meadowBox('wing-' + z, -0.09, wing + 0.09, z - 0.09, z + 0.09, 0, 2.58)
  ),
  // The inspection camera and jumps meet the underside, not a full-height box.
  meadowBox('roof', -0.372, 3.072, -2.755, 2.755, 2.33, 3.152),
  meadowBox('roundel', 3.042, 3.148, -0.354, 0.354, 2.096, 2.804),
];
export const MILL_GATE_SOLIDS = BUS_SHELTER_SOLIDS.map(busShelterWorldBounds);
function shelterAt(x: number, z: number, r: number) {
  if (
    Math.abs(x - BUS_SHELTER_SITE.position[0]) <= 3 + r &&
    Math.abs(z - BUS_SHELTER_SITE.position[2]) <= 3 + r
  )
    return MILL_GATE_SOLIDS;
  if (Math.abs(x - MEADOW_SHELTER.x) <= 3.2 + r && Math.abs(z - MEADOW_SHELTER.z) <= 2.8 + r)
    return MEADOW_SOLIDS;
}

export function busShelterBlocks(
  x: number,
  z: number,
  feet: number,
  radius = 0.4,
  bodyHeight = 1.8
): boolean {
  const solids = shelterAt(x, z, radius);
  if (!solids) return false;
  for (const b of solids)
    if (
      feet < b.maxY &&
      feet + bodyHeight > b.minY &&
      x + radius > b.minX &&
      x - radius < b.maxX &&
      z + radius > b.minZ &&
      z - radius < b.maxZ
    )
      return true;
  return false;
}
/** Sweep both Q/E directions, without turning a roof into a ground-to-sky wall.
 * Working if even a sprint/hitch cannot lift through it, while clear flight stays free.
 */
export function clampShelterVerticalMovement(
  x: number,
  z: number,
  fromFeet: number,
  toFeet: number,
  radius = 0.4,
  bodyHeight = 1.8
): number {
  const solids = shelterAt(x, z, radius);
  if (!solids) return toFeet;
  let result = toFeet;
  for (const b of solids) {
    if (
      x + radius <= b.minX ||
      x - radius >= b.maxX ||
      z + radius <= b.minZ ||
      z - radius >= b.maxZ
    )
      continue;
    if (fromFeet + bodyHeight <= b.minY && result + bodyHeight > b.minY)
      result = b.minY - bodyHeight;
    if (fromFeet >= b.maxY && result < b.maxY) result = b.maxY;
  }
  return result;
}
/** Uninflated world bounds for the optional physics assembly. Current quarter-
 * turn placement keeps these boxes axis-aligned; player radius belongs to its capsule.
 */
export function busShelterWorldBounds(b: (typeof BUS_SHELTER_SOLIDS)[number]) {
  const c = Math.cos(BUS_SHELTER_SITE.rotation),
    s = Math.sin(BUS_SHELTER_SITE.rotation);
  const points = [b.minX, b.maxX].flatMap((x) =>
    [b.minZ, b.maxZ].map((z) => [
      BUS_SHELTER_SITE.position[0] + x * c + z * s,
      BUS_SHELTER_SITE.position[2] - x * s + z * c,
    ])
  );
  return {
    id: b.id,
    minX: Math.min(...points.map((p) => p[0])),
    maxX: Math.max(...points.map((p) => p[0])),
    minZ: Math.min(...points.map((p) => p[1])),
    maxZ: Math.max(...points.map((p) => p[1])),
    minY: BUS_SHELTER_SITE.position[1] + b.minY,
    maxY: BUS_SHELTER_SITE.position[1] + b.maxY,
  };
}

export type RealmPoint = readonly [number, number];
export interface RealmPath {
  start: RealmPoint;
  end: RealmPoint;
  width: number;
}
export interface RealmPatch {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

// Village-local. The east passage runs between the bakery and pond; the north
// connection goes around the cottage garden rather than through its hedge.
export const VILLAGE_REALM_PATHS: readonly RealmPath[] = [
  { start: [0, -12], end: [0, -32], width: 3.4 },
  { start: [15, -16], end: [15, 10], width: 2 },
  { start: [15, 12], end: [36.8, 12], width: 3 },
  { start: [13, -59], end: [34.85, -59], width: 2.4 },
  { start: [-16, 30], end: [-16, 37], width: 2 },
];
export const VILLAGE_REALM_PATCHES: readonly RealmPatch[] = [
  { x: -25, z: -15, halfX: 7.5, halfZ: 7.4 }, // pub court
  { x: 0, z: -40, halfX: 9.5, halfZ: 11 }, // churchyard
  { x: 22, z: 40, halfX: 8, halfZ: 7.5 }, // school grounds
  { x: 15.9, z: 5, halfX: 1.4, halfZ: 3.4 },
  { x: 15.9, z: -10, halfX: 1.4, halfZ: 3.4 },
  { x: -16, z: 30, halfX: 1.3, halfZ: 3.5 },
];
/** The school grounds among the patches above, which the ground wears to bare earth. */
export const SCHOOL_GROUNDS = VILLAGE_REALM_PATCHES[2];
/** The school's paved yard (ART F8): inside a grass edge on three sides, round the schoolhouse. */
export const SCHOOL_YARD = {
  minX: 14.15,
  maxX: 28.1,
  minZ: 33.5,
  maxZ: 46.5,
  house: { minX: 18.6, maxX: 25.4, minZ: 35.1, maxZ: 44.9 },
  margin: 0.24,
} as const;
/**
 * What lies flat in that yard, as [minX, maxX, minZ, maxZ]: the bases in
 * `createSchoolyardCraftGeometry` (VillageArea). The paving is drawn over anything
 * lower than about 6 cm, so it is cut round these, 5 mm inside their edges.
 */
export const SCHOOL_YARD_LAID: readonly RealmPatch[] = [
  [26.08, 28.36, 39.08, 40.92], // hopscotch behind the school
  [26.465, 28.435, 41.825, 45.075], // soft mat under the swings
  [14.72, 15.68, 36.31, 38.39], // hopscotch in front
  [17.34, 17.9, 39.39, 40.61], // doormat
  [16.37, 16.73, 34.675, 36.425], // bicycle stand
  [17.53, 17.75, 38.81, 39.15], // boot scraper, left of the doors
  [17.58, 17.74, 40.92, 41.2], // boot scraper, right of the doors
  [28.07, 28.69, 33.81, 34.43], // bird table
].map(([minX, maxX, minZ, maxZ]) => ({
  x: (minX + maxX) / 2,
  z: (minZ + maxZ) / 2,
  halfX: (maxX - minX) / 2 - 0.005,
  halfZ: (maxZ - minZ) / 2 - 0.005,
}));

// Level link from the shop walk to the coach. Stop the paving exactly at
// either side of the station road. The zebra occupies a centre-guide gap.
const access = GAS_STATION_SITE.access;
export const MEADOW_CROSSING = { x: -2, width: 2.4 } as const;
const { x: crossing, width: walk } = MEADOW_CROSSING;
export const MEADOW_APRON = { start: [9.52, 173], end: [9.52, 183.4], width: 4.96 } as const;
export const MEADOW_WALK: readonly RealmPath[] = [
  { start: [-25, 121], end: [crossing + walk / 2, 121], width: walk },
  {
    start: [crossing, 121 + walk / 2],
    end: [crossing, access.centreZ - access.halfWidth],
    width: walk,
  },
  {
    start: [crossing, access.centreZ + access.halfWidth],
    end: [crossing, 175 - walk / 2],
    width: walk,
  },
  {
    start: [crossing - walk / 2, 175],
    end: [MEADOW_APRON.start[0] - MEADOW_APRON.width / 2, 175],
    width: walk,
  },
  MEADOW_APRON,
];

// World-space. These connect existing entrances/paths, leaving the station
// road and delivery sweeps clear. Surface heights are sampled on the live grid.
export const WORLD_REALM_PATHS: readonly RealmPath[] = [
  // Café court meets the existing pond approach at x=-108, z=98.2.
  { start: [-108, 98.2], end: [-108, 101], width: 1.8 },
  // Return paths alongside the banks, including level turning space at the toes.
  { start: [-155.3, -89], end: [-155.3, -62], width: 1.8 },
  { start: [-155.3, -88], end: [-152, -88], width: 2 },
  { start: [-138, -88], end: [-134.5, -88], width: 2 },
  { start: [-134.5, -89], end: [-134.5, -50], width: 1.8 },
  { start: [-155.3, -62], end: [-155.3, 82], width: 1.6 },
  { start: [-155.3, -59], end: [-155.3, -50], width: 2.6 },
  { start: [-134, -50], end: [-65, -50], width: 2.6 },
  // The east leg meets the canal west path's gravel (x -131.25..-128.75,
  // ending at z 50) across its whole width: it ran along z 48 to x -130,
  // leaving 0.9 m of grass and half the walk's width unmet.
  // It starts north of the canal footbridge, a body's radius (0.4 m) clear of
  // the east flight's side (z -48.75), and turns east along that line to the
  // flight's foot, where its paving meets the mill footway's. The link stops at
  // x -135 and is 2 m wide so it keeps 0.6 m clear of the east crossing lamp
  // (-133.24, -48). The walk used to start at (-137, -50), on tread 5 of the
  // flight: leaving it north was a 0.968 m drop, and 1.44 m of grass lay
  // between its paving and the foot.
  { start: [-137, -48.35], end: [-137, 48.8], width: 2.4 },
  { start: [-137, -48.35], end: [-135, -48.35], width: 2 },
  { start: [-137, 48.8], end: [-128.75, 48.8], width: 2.4 },
  { start: [-78, 125.5], end: [-78, 121], width: 2.4 },
  // On to the office block's doors (face z 101, between canopy columns at
  // x -80 and -76): its entrance opened onto 20 m of grass.
  { start: [-78, 121], end: [-78, 101], width: 2.4 },
  { start: [-78, 121], end: [-94.8, 121], width: 2.4 },
  { start: [-94.8, 121], end: [-94.8, 133.5], width: 2.4 },
  { start: [-94.8, 133.5], end: [-92.2, 133.5], width: 1.5 },
  { start: [-92.2, 133.5], end: [-92.2, 146], width: 1.5 },
  { start: [-92.2, 146], end: [-97, 146], width: 1.5 },
  { start: [-97, 146], end: [-97, 145.2], width: 1.5 },
  { start: [-78, 121], end: [-45, 121], width: 2.4 },
  { start: [-45, 121], end: [-45, 115.2], width: 2.4 },
  { start: [-45, 121], end: [-25, 121], width: 2.4 },
  { start: [-25, 121], end: [-25, 117.6], width: 2.4 },
  // East office (100, -100): its doors opened onto grass at the yard's
  // south-east kerb corner. This walk leaves the forecourt patch below and
  // meets the east pond path. At x 103.2 it stays more than its half-width
  // plus 1 m from the kerb's outward probe (x 101), so the corner keeps its
  // kerb: at x 102.3 the kerb builder read it as a crossing and cut a gap.
  { start: [103.2, -91.5], end: [103.2, -83.5], width: 2 },
  ...MEADOW_WALK,
  // ART E9: the gaps in the walk round the valley.
  ...(artOn('E9') ? VALLEY_WALK_PATHS : []),
];
// Serving fascia at z=102.05 and existing table/stools at z=99/98.5.
export const CAFE_COURT: RealmPatch = { x: -108, z: 100.4, halfX: 2.4, halfZ: 2.1 };
/**
 * The front pond's gravel ring, as `CurvedPath` arcs about the pond at
 * (-125, 105): east, south, west, north (angles from +x towards +z).
 * The east-to-south quarter keeps its 14 m circle. West of the pond the canal's
 * east wall stands 13.5 m out (outer face x -138.5, south-east corner at z 105),
 * and the old circle ran 1.4 m into it and under that corner (2026-12-12, Nell's
 * screenshot). The south-to-north half is flattened to an ellipse with the
 * same 14 m half-depth, so both arcs meet tangent at the south point and the
 * north end (where the spur below joins) is unchanged. At the pinch the walk's
 * inner edge tucks 0.3 m under the pond's stone kerb and its outer edge leaves
 * 1.5 m of lawn to the wall. The east end used to stop at the pond's east
 * point, 3.6 m of grass short of the court link (the second approach leg); it
 * now starts on that leg's centre line, so the ring is one loop with the
 * approach. Working if `frontPondRing.test.ts` finds every rendered segment at
 * least a metre from the canal stone, none over the pond's water, and both
 * ends on paving.
 */
export const FRONT_POND_RING: ReadonlyArray<{
  position: [number, number, number];
  radius: number;
  radiusZ: number;
  startAngle: number;
  endAngle: number;
  width: number;
}> = [
  {
    position: [-125, 0, 105],
    radius: 14,
    radiusZ: 14,
    startAngle: -Math.asin((105 - CAFE_COURT.z) / 14),
    endAngle: Math.PI / 2,
    width: 1.8,
  },
  {
    position: [-125, 0, 105],
    radius: 11.1,
    radiusZ: 14,
    startAngle: Math.PI / 2,
    endAngle: Math.PI * 1.5,
    width: 1.8,
  },
];
/** The front-pond approach, in two legs that meet square edges: south from
 * the main path's edge (z 86.5) to the court link at z 98.2, then west from
 * the court's west edge to under the pond kerb (radius 10 of the pond at
 * (-125, 105)). It was one diagonal from (-100, 95), which began in open grass
 * 8.5 m short of the main path, to the pond centre. The third leg joins the
 * north end of the pond's 3/4 ring path (`FRONT_POND_RING`, 1.8 wide, ending at
 * x -125 where it runs east-west) to the main path; that end stopped 3.6 m
 * short of it. The leg lies over the ring (x -127..-125), not past its end.
 * Its end, z 90.36, is the flattened arc's rendered outer edge at x -127
 * (90.34) plus 2 cm; at x -125 it laps the ring by 0.26 m.
 */
export const FRONT_POND_APPROACH: ReadonlyArray<{
  start: [number, number, number];
  end: [number, number, number];
  width: number;
}> = [
  { start: [-108, 0, 86.5], end: [-108, 0, 98.2], width: 2 },
  {
    start: [CAFE_COURT.x - CAFE_COURT.halfX, 0, CAFE_COURT.z],
    end: [-125 + Math.sqrt(10 ** 2 - (105 - CAFE_COURT.z) ** 2), 0, CAFE_COURT.z],
    width: 2,
  },
  { start: [-126, 0, 86.5], end: [-126, 0, 90.36], width: 2 },
];
/** One matching lantern beside the court, clear of its pond approach.
 * Working if the existing shared pool reveals the seating and route at dusk.
 */
export const CAFE_COURT_LANTERN: readonly [number, number, number] = [
  CAFE_COURT.x + CAFE_COURT.halfX + 0.8,
  0,
  CAFE_COURT.z,
];
// The bridgehead, quay and lock are single merged meshes. Their solid feet
// stand on the verge, clear of the full paving and the bypass's turning piers.
// Keep flowers, light pools and the level bays out of both collision registries.
function towpathFitting(x: number, z: number, width: number, depth: number, height: number) {
  return { x, z, width, depth, height };
}
export const CANAL_VERGE = {
  stepBed: towpathFitting(-135.07, -45.72, 0.86, 2.8, 0.48),
  shoulderBed: towpathFitting(-135.15, -38.68, 0.74, 1.88, 0.325),
  finger: towpathFitting(-133.76, -47.1, 0.28, 0.28, 2.445),
  daySeat: towpathFitting(-134.46, -42.95, 0.48, 1.66, 0.91),
  bin: towpathFitting(-133.88, -42.02, 0.46, 0.46, 0.95),
  reading: towpathFitting(-134.98, -40.37, 0.514, 0.88, 1.133),
  lantern: towpathFitting(-133.96, -40.75, 0.4, 0.4, 2.6325),
  upperSeat: towpathFitting(-132.38, -56.8, 0.46, 1.66, 0.9),
  quayReading: towpathFitting(-153.8, 17.8, 0.69, 1.24, 1.208),
  quayGate: towpathFitting(-153.5, 7.2, 0.38, 0.38, 2.6425),
  quayMiddle: towpathFitting(-153.5, 12.8, 0.38, 0.38, 2.6425),
  quayEnd: towpathFitting(-153.5, 21.86, 0.38, 0.38, 2.6425),
  // ART E8boat: the tap and the coil of rope leave the crane's ground clear.
  quayTap: towpathFitting(-152.86, CANAL_BOAT_BUILT ? 13.7 : 16.5, 0.36, 0.36, 1.115),
  quayBoards: towpathFitting(-152.61, 19.385, 0.56, 2.05, 0.1625),
  quayLine: towpathFitting(-152.85, CANAL_BOAT_BUILT ? 9.3 : 15.55, 0.536, 0.536, 0.146),
  quayNorth: towpathFitting(-153.86, 14.5, 0.66, 0.66, 0.77),
  quaySouth: towpathFitting(-154.04, 20.89, 0.66, 0.66, 0.77),
  quayBin: towpathFitting(-154, 22.55, 0.5, 0.5, 0.86),
  lockBedA: towpathFitting(-135.08, 40.6, 0.96, 3.08, 0.33),
  lockBedB: towpathFitting(-133.52, 45.28, 0.96, 3.08, 0.33),
  lockSeat: towpathFitting(-134.91, 44.1, 0.46, 1.72, 0.92),
  lockLamp: towpathFitting(-135.43, 45.7, 0.4, 0.4, 2.6325),
  gardenLamp: towpathFitting(-134.15, -46.25, 0.4, 0.4, 2.6325),
  westCrossing: towpathFitting(-157.96, -48, 0.41, 0.41, 4.45),
  eastCrossing: towpathFitting(-133.24, -48, 0.41, 0.41, 4.45),
};
export const CANAL_VERGE_SOLIDS = Object.entries(CANAL_VERGE).map(
  ([id, { x, z, width, depth, height }]) => ({
    id: 'towpath-' + id,
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
    minY: SITE_LAYOUT.datum.terrain,
    maxY: SITE_LAYOUT.datum.terrain + height,
  })
);

export const WORLD_REALM_PATCHES: readonly RealmPatch[] = [
  CAFE_COURT,
  { x: -156.8, z: 18.5, halfX: 3.8, halfZ: 4.5 },
  { x: -158.1, z: 60, halfX: 3.5, halfZ: 4.1 },
  { x: -45, z: 116.3, halfX: 7.4, halfZ: 1.2 },
  { x: 101, z: -92.15, halfX: 3, halfZ: 1.25 }, // east office forecourt
  // Squares the canal walk's L at (-137, 48.8): two capsule legs round off
  // its outer corner, which read as a bite out of the paving.
  { x: -137, z: 48.8, halfX: 1.2, halfZ: 1.2 },
  // And its south L, where it turns east to the footbridge's east flight foot.
  { x: -137, z: -48.35, halfX: 1.2, halfZ: 1.2 },
  // Level stone bays with space to pull alongside each bench.
  { x: -134.6, z: -42.03, halfX: 1.2, halfZ: 2.2 },
  { x: -132.7, z: -56.8, halfX: 0.9, halfZ: 2.2 },
  { x: -134.9, z: 43.8, halfX: 0.9, halfZ: 1.61 },
];
/**
 * Metres between the cereal field's furrow ridges. The soil carries them as
 * world-space relief (`FARM_SOIL_MATERIAL`) and the crop is drilled on their
 * crowns (`populateGrainField`), so the two cannot drift apart.
 */
export const FARM_FURROW_PITCH = 0.75;

/** The paved walk out to the lake; it continues as a curve into the lakeside
 * loop, and crosses the railway road (D-047) on a zebra. World X/0/Z. */
export const LAKE_APPROACH_PATH = {
  start: [95, 0, 85] as [number, number, number],
  end: [120, 0, 92] as [number, number, number],
  width: 2.5,
};

/**
 * The farmhouse's north walk, farm-local. It stopped at local z 20.8 (world
 * z 99.2), in the grass short of the yard corner; it now runs on to the
 * railway road (D-047), lapping 0.15 m onto its south edge (z 96.75), so the
 * farm reaches the station and the valley road on foot.
 */
export const FARMHOUSE_NORTH_WALK: RealmPath = {
  start: [-18.3, 8],
  end: [
    -18.3,
    SITE_LAYOUT.landmarks.farm.position[2] -
      (RAILWAY_ROAD.corners[2].at[1] + RAILWAY_ROAD.halfWidth - 0.15),
  ],
  width: 1.7,
};

export const FARM_REALM_PATHS: readonly RealmPath[] = [
  { start: [8, -7.5], end: [8, -28.2], width: 3.2 },
  { start: [9, -5], end: [10.5, -5], width: 1.3 },
  { start: [-7, 5], end: [-10, 7.5], width: 2.2 },
  { start: [-10, 7.5], end: [-10, 9], width: 1.4 },
  FARMHOUSE_NORTH_WALK,
  { start: [-10, 7.5], end: [-18.3, 8], width: 1.7 },
  { start: [8, -15], end: [12.4, -15], width: 2 },
];

export function inRealmPath(x: number, z: number, path: RealmPath, margin = 0): boolean {
  // Most places are nowhere near most paths, and the path's own box says so for less.
  // The hair's breadth leaves every close call to the sum below.
  const dx = path.end[0] - path.start[0],
    dz = path.end[1] - path.start[1];
  const far = path.width + 2 * margin + 1e-9;
  if (
    Math.abs(2 * x - path.start[0] - path.end[0]) > Math.abs(dx) + far ||
    Math.abs(2 * z - path.start[1] - path.end[1]) > Math.abs(dz) + far
  )
    return false;
  const t = Math.max(
    0,
    Math.min(1, ((x - path.start[0]) * dx + (z - path.start[1]) * dz) / (dx * dx + dz * dz))
  );
  return (
    Math.hypot(x - path.start[0] - t * dx, z - path.start[1] - t * dz) <= path.width / 2 + margin
  );
}
/** Whether (x, z) lies within `margin` of any of these. Most places are near none, so only a path whose box is near gets a call. */
export function onAnyPath(x: number, z: number, paths: readonly RealmPath[], margin = 0): boolean {
  for (const path of paths) {
    const { start, end, width } = path;
    const far = width + 2 * margin + 1e-9;
    if (Math.abs(2 * x - start[0] - end[0]) > Math.abs(end[0] - start[0]) + far) continue;
    if (Math.abs(2 * z - start[1] - end[1]) > Math.abs(end[1] - start[1]) + far) continue;
    if (inRealmPath(x, z, path, margin)) return true;
  }
  return false;
}
export function inRealmPatch(x: number, z: number, patch: RealmPatch, margin = 0): boolean {
  return (
    Math.abs(x - patch.x) <= patch.halfX + margin && Math.abs(z - patch.z) <= patch.halfZ + margin
  );
}

/** Datums measured from the shipped wooden-footbridge, including its 0.02 m
 * local placement offset. Working if the geometry test hits the real deck at
 * this height and walking crosses both flights with the same tread heights.
 */
export const CANAL_FOOTBRIDGE_ACCESS = {
  minX: -152,
  maxX: -137.96,
  z: -50,
  halfWidth: 1.25,
  deckY: 1.335,
  steps: 7,
  // Leave a full wheel track past the handrail feet on both towpaths.
  going: 0.36,
} as const;
export const CANAL_BRIDGE_STEPS = [-1, 1].flatMap((side) => {
  const b = CANAL_FOOTBRIDGE_ACCESS;
  const edge = side < 0 ? b.minX : b.maxX;
  return Array.from({ length: b.steps }, (_, index) => {
    const outer = edge + side * (b.steps - index) * b.going;
    const inner = outer - side * b.going;
    return {
      minX: Math.min(outer, inner),
      maxX: Math.max(outer, inner),
      top: -0.02 + ((index + 1) / b.steps) * (b.deckY + 0.02),
    };
  });
});
// The towpath bypass spans the high coping alongside the old stair bridge.
// Three 9.2 m flights each side, 2 m resting landings, 2.2 m turning squares.
// Heights are world metres; these same sections drive the mesh, walking and Rapier.
export const CANAL_BYPASS = {
  banks: [-153, -137],
  z: -54,
  halfWidth: 1.1,
  toe: -86.7,
  top: -55.1,
  y: CANAL_FOOTBRIDGE_ACCESS.deckY,
} as const;
export const CANAL_BYPASS_DECKS = (() => {
  const { banks, z, halfWidth: w, toe, top, y } = CANAL_BYPASS;
  const sections: {
    position: [number, number, number];
    size: [number, number, number];
    pitch: number;
    start: number;
    end: number;
    base: number;
    rise: number;
  }[] = [];
  function slab(x: number, width: number, start: number, end: number, base: number, rise: number) {
    const pitch = -Math.atan2(rise, end - start);
    sections.push({
      position: [
        x,
        base + rise / 2 - 0.085 * Math.cos(pitch),
        (start + end) / 2 - 0.085 * Math.sin(pitch),
      ],
      size: [width, 0.17, Math.hypot(end - start, rise)],
      pitch,
      start,
      end,
      base,
      rise,
    });
  }
  slab((banks[0] + banks[1]) / 2, banks[1] - banks[0] + 2 * w, top, z + w, y, 0);
  const base = SITE_LAYOUT.datum.terrain,
    rise = (y - base) / 3;
  for (const x of banks)
    for (let i = 0; i < 3; i++) {
      const start = toe + i * 11.2;
      slab(x, 2 * w, start, start + 9.2, base + i * rise, rise);
      if (i < 2) slab(x, 2 * w, start + 9.2, start + 11.2, base + (i + 1) * rise, 0);
    }
  return sections;
})();
export function canalBypassHeight(x: number, z: number): number | null {
  const { banks, halfWidth: w, toe, top, y, z: centre } = CANAL_BYPASS;
  if (z < toe || z > centre + w || x < banks[0] - w || x > banks[1] + w) return null;
  if (z >= top) return y;
  if (x > banks[0] + w && x < banks[1] - w) return null;
  for (const slab of CANAL_BYPASS_DECKS)
    if (z >= slab.start && z <= slab.end + 1e-8)
      return slab.base + slab.rise * Math.min(1, (z - slab.start) / (slab.end - slab.start));
  return null;
}
export function nearCanalBridge(x: number, z: number): boolean {
  const b = CANAL_FOOTBRIDGE_ACCESS;
  return (
    canalBypassHeight(x, z) !== null ||
    (x > b.minX - b.steps * b.going - 0.5 &&
      x < b.maxX + b.steps * b.going + 0.5 &&
      Math.abs(z - b.z) < b.halfWidth + 0.5)
  );
}
export function canalBridgeWalkingHeight(x: number, z: number): number | null {
  const b = CANAL_FOOTBRIDGE_ACCESS;
  if (Math.abs(z - b.z) > b.halfWidth - 0.18) return canalBypassHeight(x, z);
  if (x >= b.minX && x <= b.maxX) return b.deckY;
  return CANAL_BRIDGE_STEPS.find((s) => x >= s.minX && x <= s.maxX)?.top ?? null;
}

/** A world point in a landmark's own frame, where its realm paths are stored. */
function landmarkLocal(anchor: LandmarkAnchor, x: number, z: number): [number, number] {
  const dx = x - anchor.position[0];
  const dz = z - anchor.position[2];
  const c = Math.cos(anchor.rotation[1]);
  const s = Math.sin(anchor.rotation[1]);
  return [(dx * c - dz * s) / anchor.scale, (dx * s + dz * c) / anchor.scale];
}

/**
 * Whether world (x, z) lies within `margin` of any paved walk: the world's
 * own, the village's and the farm's. The last two are stored in their
 * landmark's frame, so a world point is carried into it first.
 * Working if a trunk or sign tested here stands beside a walk, never in it.
 */
export function onRealmWalk(x: number, z: number, margin = 0): boolean {
  if (onAnyPath(x, z, WORLD_REALM_PATHS, margin)) return true;
  const { village, farm } = SITE_LAYOUT.landmarks;
  const [vx, vz] = landmarkLocal(village, x, z);
  if (onAnyPath(vx, vz, VILLAGE_REALM_PATHS, margin / village.scale)) return true;
  const [fx, fz] = landmarkLocal(farm, x, z);
  return onAnyPath(fx, fz, FARM_REALM_PATHS, margin / farm.scale);
}
