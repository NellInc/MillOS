/**
 * What a travelling camera must keep out of (art entries H1 and H3), as plain
 * boxes in metres. `utils/cameraCollision` stops a player at the four walls and
 * the machines; a flight or a chase also meets roofs, parapets, the elevator,
 * the dock canopies, houses and trees, which nobody walks into from above.
 *
 * The boxes are generous on purpose. A camera that finds no clear way fades
 * across instead, so a box too large costs a fade and never a view through brick.
 */
import {
  createConveyorObstacles,
  createMachineObstacles,
  DOCK_PLATFORM_OBSTACLES,
} from '../../constants/factoryObstacles';
import {
  RAILWAY_PORTALS,
  RAILWAY_STATION,
  RAILWAY_STATION_SOLIDS,
} from '../../constants/railwayLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { HALL_CEILING, STATION_HALL_SOLIDS } from '../../constants/stationHallLayout';
import { artOn } from '../../runtime/artSwitches';
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';
import { ROOM_WALLS } from './roomSolids';

export interface CameraSolid {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type Point = readonly [number, number, number];

const hall = SITE_LAYOUT.factory.bounds;
/** Cornices, parapets, cowls and the clock tower stand proud of the walls the plan names. */
const HALL_OUTSIDE: CameraSolid = {
  minX: hall.minX - 3,
  maxX: hall.maxX + 3,
  minY: 0,
  maxY: 46,
  minZ: hall.minZ - 5,
  maxZ: hall.maxZ + 6,
};

const box = (
  [x, , z]: Point,
  [width, depth]: readonly [number, number],
  height: number,
  grown = 1
): CameraSolid => ({
  minX: x - width / 2 - grown,
  maxX: x + width / 2 + grown,
  minY: 0,
  maxY: height + grown,
  minZ: z - depth / 2 - grown,
  maxZ: z + depth / 2 + grown,
});

const { bulkStorage, serviceYard, landmarks } = SITE_LAYOUT;
const { siloPad, elevator } = bulkStorage;
const garage = serviceYard.maintenanceGarage;
const tanks = serviceYard.utilityTankFarm;

/** The silos, with the walkway and spouts over them. */
export const SILOS = box(siloPad.position, [siloPad.size[0], siloPad.size[2]], 34);

/** Tall things in the yard, for a flight that crosses it above the trees. */
export const YARD_SOLIDS: readonly CameraSolid[] = [
  HALL_OUTSIDE,
  SILOS,
  box(elevator.position, elevator.footprint, elevator.height, 3),
  // The two footprints stand turned a quarter.
  box(garage.position, [garage.footprint[1], garage.footprint[0]], garage.height, 2),
  box(tanks.position, [tanks.footprint[1], tanks.footprint[0]], tanks.height, 2),
  box(serviceYard.fleetTelemetryHub.position, serviceYard.fleetTelemetryHub.footprint, 12),
  box(landmarks.castle.position, landmarks.castle.footprint, landmarks.castle.height, 4),
];

/** Below this, away from both ends of a flight, are trees, lamps, wires and gables. */
export const CANOPY = 15;

const walkerHeight = (id: string): number =>
  /hedge|fence|allot|verge|bed|bollard|fitting|wall/i.test(id) ? 2 : 9;

const slab = (
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number
): CameraSolid => ({ minX, maxX, minY, maxY, minZ, maxZ });

/**
 * The hall as a shell. Its dock doors count as shut: they roll down behind each
 * truck, and a camera must not be left standing on the far side of one.
 */
export const HALL_SHELL: readonly CameraSolid[] = [
  slab(hall.minX, hall.maxX, 0, hall.maxY, hall.maxZ - 0.6, hall.maxZ + 0.6),
  slab(hall.minX, hall.maxX, 0, hall.maxY, hall.minZ - 0.6, hall.minZ + 0.6),
  slab(hall.minX - 0.6, hall.minX + 0.6, 0, hall.maxY, hall.minZ, hall.maxZ),
  slab(hall.maxX - 0.6, hall.maxX + 0.6, 0, hall.maxY, hall.minZ, hall.maxZ),
  slab(hall.minX, hall.maxX, hall.maxY - 1, 46, hall.minZ, hall.maxZ),
];

/**
 * The panes a camera may go through: the great glazed bays either side of the
 * dock in both end walls. Between their posts (6.8 m either side of 29.76) and
 * off the rail at 9 m there is nothing but glass and its fine bars.
 */
export const BAY_MIDDLE = 29.76;
export const PANES: readonly Point[] = [hall.maxZ, hall.minZ].flatMap((z) =>
  [-2, 0, 2]
    .flatMap((aside) => [aside - BAY_MIDDLE, aside + BAY_MIDDLE])
    .flatMap((x) => [6.4, 12.4].map((y): Point => [x, y, z]))
);

const { building, platform1, platform2 } = RAILWAY_STATION;
const stationSolid = ([minX, maxX, minZ, maxZ, minY, maxY]: (typeof RAILWAY_STATION_SOLIDS)[0]) =>
  slab(minX, maxX, minY, maxY, minZ, maxZ);
/** The station: its buildings and screens, and the roofs over both platforms. */
const STATION: readonly CameraSolid[] = [
  ...RAILWAY_STATION_SOLIDS.map(stationSolid),
  slab(building.maxX, platform1.maxX, 4.4, 6.4, building.minZ, building.maxZ + 0.5),
  slab(platform2.minX, platform2.maxX, 4, 8, 40.5, 57.5),
];

const [BUILDING, ...AROUND_IT] = STATION;
/** The same with its doors standing open (F6): the walls, the furniture and the roof for one block. */
const OPEN_STATION: readonly CameraSolid[] = [
  ...STATION_HALL_SOLIDS.map(stationSolid),
  { ...BUILDING, minY: HALL_CEILING },
  ...AROUND_IT,
];

/** The mouths of the road and railway tunnels. Each faces the valley along its own +z. */
const MOUTHS = [...Object.values(SITE_LAYOUT.roadTunnels), ...RAILWAY_PORTALS].map(
  ({ position, rotation }) => ({
    x: position[0],
    z: position[2],
    outX: Math.sin(rotation),
    outZ: Math.cos(rotation),
  })
);

/** Whether something is going in under a hill, where there is nothing left to see. */
export const inTunnel = (x: number, z: number): boolean =>
  MOUTHS.some((m) => {
    const out = (x - m.x) * m.outX + (z - m.z) * m.outZ;
    const across = (x - m.x) * m.outZ - (z - m.z) * m.outX;
    return out < 5 && out > -90 && Math.abs(across) < 9;
  });

/** The roofs over the two dock doors (`DOCK_CANOPY_ROOF`). */
const DOCK_ROOFS: readonly CameraSolid[] = [
  slab(-6.1, 6.1, 7.4, 7.9, 50.2, 60),
  slab(-6.1, 6.1, 7.4, 7.9, -60, -50.2),
];

/**
 * The iron canopies on their posts before both docks (`DOCK_CANOPY_IRON`), which stand out
 * further and lower. Riding a lorry in, the camera flew along the gutter with the roof
 * between it and the lorry (`endCars`).
 */
const CANOPIES: readonly CameraSolid[] = artOn('endCars')
  ? [slab(-10.4, 10.4, 5.4, 6.4, 55.4, 60.9), slab(-10.4, 10.4, 5.4, 6.4, -60.9, -55.4)]
  : [];

/** All that stands under those roofs: open, but posts and trailer spoil a view through it. */
export const VEILS: readonly CameraSolid[] = [...DOCK_ROOFS, ...CANOPIES].map((roof) => ({
  ...roof,
  minY: 0,
}));

/** What stands in the yard about the way to a pane, which goes nearer the hall than a flight over it. */
export const YARD_BY_HALL: readonly CameraSolid[] = [
  ...YARD_SOLIDS.slice(1),
  slab(hall.minX - 3, hall.maxX + 3, 0, 46, hall.minZ - 1.9, hall.maxZ + 1.9),
  ...DOCK_ROOFS,
];

/** The hills over them, as blocks one behind the other. */
const HILLS: readonly CameraSolid[] = MOUTHS.flatMap((m) =>
  [10, 28, 46, 64].map((back) => box([m.x - m.outX * back, 0, m.z - m.outZ * back], [18, 18], 14))
);

const sifter = SITE_LAYOUT.machineDimensions.sifter;

/** Inside the hall: machines with the spouts over them, belts, docks and the sifting floor. */
export const HALL_SOLIDS: readonly CameraSolid[] = [
  ...createMachineObstacles(0),
  ...createConveyorObstacles(),
  ...DOCK_PLATFORM_OBSTACLES,
  ...SITE_LAYOUT.machines.sifters.map(({ position }) => ({
    ...box(position, [sifter[0], sifter[2]], 0, 0.4),
    minY: position[1] - 1.5,
    maxY: position[1] + sifter[1] + 3,
  })),
];

export const isIndoors = (x: number, y: number, z: number): boolean =>
  x > hall.minX && x < hall.maxX && z > hall.minZ && z < hall.maxZ && y < hall.maxY + 4;

/** Whether the straight way from `a` to `b` stays `clearance` metres out of every box. */
export const wayIsClear = (
  a: Point,
  b: Point,
  solids: readonly CameraSolid[],
  clearance: number
): boolean => solids.every((s) => meets(a, b, s, clearance) === Infinity);

/**
 * The gatehouse at each lorry gate with the sign on its roof (`CheckpointBarrier` in
 * FactoryExterior), a little grown. Nobody walks into one, so the walker's list leaves it out.
 */
const GATEHOUSES: readonly CameraSolid[] = [
  slab(7.6, 13, 0, 6.6, 107.8, 112.2),
  slab(-13, -7.6, 0, 6.6, -112.2, -107.8),
];

/** Everything that stands about the site, for a camera a few metres up beside a moving thing. */
export const rideSolids = (station = STATION): readonly CameraSolid[] => [
  ...YARD_SOLIDS.slice(1),
  ...HALL_SHELL,
  ...HALL_SOLIDS,
  ...station,
  ...ROOM_WALLS,
  ...DOCK_ROOFS,
  ...HILLS,
  ...(artOn('endCars') ? [...GATEHOUSES, ...CANOPIES] : []),
  ...WALKING_OBSTACLES.filter(
    // The hall's own walls and rooms are in the lists above.
    (s) => s.minX < hall.minX - 1 || s.maxX > hall.maxX + 1 || Math.abs(s.minZ) > hall.maxZ
  ).map((s) => ({ ...s, minY: 0, maxY: walkerHeight(s.id) })),
];

/**
 * What hides a thing from whoever looks for it, who may be a walker in the station's hall.
 * ART F6: the choice goes when F6 is on for good.
 */
export const sightSolids = (): readonly CameraSolid[] =>
  rideSolids(artOn('F6') ? OPEN_STATION : STATION);

/** Where the straight way from `a` to `b` first meets a box, 0 to 1. Infinity if it never does. */
function meets(a: Point, b: Point, s: CameraSolid, clearance: number): number {
  let near = 0;
  let far = 1;
  for (let axis = 0; axis < 3; axis += 1) {
    const low = (axis === 0 ? s.minX : axis === 1 ? s.minY : s.minZ) - clearance;
    const high = (axis === 0 ? s.maxX : axis === 1 ? s.maxY : s.maxZ) + clearance;
    const step = b[axis] - a[axis];
    if (Math.abs(step) < 1e-9) {
      if (a[axis] <= low || a[axis] >= high) return Infinity;
      continue;
    }
    const first = (low - a[axis]) / step;
    const last = (high - a[axis]) / step;
    near = Math.max(near, Math.min(first, last));
    far = Math.min(far, Math.max(first, last));
    if (near >= far) return Infinity;
  }
  return near;
}

/** How much of the straight way from `a` to `b` (0 to 1) runs through a box. */
export const shareInside = (a: Point, b: Point, s: CameraSolid): number =>
  Math.max(0, 1 - meets(a, b, s, 0) - meets(b, a, s, 0));

/** How far a place is from a box, in metres. */
export const distanceTo = (s: CameraSolid, p: Point): number =>
  Math.hypot(
    Math.max(s.minX - p[0], 0, p[0] - s.maxX),
    Math.max(s.minY - p[1], 0, p[1] - s.maxY),
    Math.max(s.minZ - p[2], 0, p[2] - s.maxZ)
  );

const holds = (s: CameraSolid, p: Point, clearance: number) =>
  p[0] > s.minX - clearance &&
  p[0] < s.maxX + clearance &&
  p[1] > s.minY - clearance &&
  p[1] < s.maxY + clearance &&
  p[2] > s.minZ - clearance &&
  p[2] < s.maxZ + clearance;

/**
 * How much of the straight way from `a` to `b` (0 to 1) lies clear of every box.
 * Close beside a box only the box itself counts, and one that `a` stands in is
 * let be: a forklift works against its dock, and a truck reaches into its bay.
 */
export function clearReach(
  a: Point,
  b: Point,
  solids: readonly CameraSolid[],
  clearance: number
): number {
  let reach = 1;
  for (const s of solids) {
    if (!holds(s, a, clearance)) reach = Math.min(reach, meets(a, b, s, clearance));
    else if (!holds(s, a, 0)) reach = Math.min(reach, meets(a, b, s, 0));
  }
  return reach;
}

const stand: [number, number, number] = [0, 0, 0];

/**
 * How far out along the way from `a` to `b` a camera can stand: `a` in plain
 * sight, and the camera itself `clearance` metres out of every box. What it
 * looks over, a dock's edge or a hedge, may come nearer than that.
 */
export function standReach(
  a: Point,
  b: Point,
  solids: readonly CameraSolid[],
  clearance: number
): number {
  let reach = clearReach(a, b, solids, 0.12);
  for (let again = true, tries = 0; again && tries < 5; tries += 1) {
    again = false;
    for (let axis = 0; axis < 3; axis += 1) stand[axis] = a[axis] + (b[axis] - a[axis]) * reach;
    for (const s of solids) {
      if (!holds(s, stand, clearance) || holds(s, a, clearance)) continue;
      reach = Math.min(reach, meets(a, b, s, clearance));
      again = true;
    }
  }
  return reach;
}
