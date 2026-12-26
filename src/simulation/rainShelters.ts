import { SITE_LAYOUT } from '../constants/siteLayout';
import { FRONT_DOOR } from '../constants/frontEntrance';
import { artOn } from '../runtime/artSwitches';

const HALL = SITE_LAYOUT.factory.bounds;

/** A roofed footprint: no rain below `maxY` inside it. */
export interface RainShelter {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly maxY: number;
  /** Where its water runs off, metres up. None for a roof with gutters. */
  readonly edge?: number;
}

/**
 * `dock-canopy-structure.glb`, as `LoadingDockCanopy` mounts it: the body is
 * 20.5 x 6.2 x 5.2 m (node scale 20.5 over a unit-wide mesh) and its group is
 * offset 0.1 m along the canopy's own +z.
 */
export const LOADING_DOCK_CANOPY_GLB_EXTENT = {
  halfWidth: 10.25,
  halfDepth: 2.6,
  offsetZ: 0.1,
  roofY: 6.2,
} as const;

/** Riverside Station's own roof, inside its walls, now that its rooms are open (art F6). */
export const STATION_ROOF: RainShelter = {
  minX: 141.1,
  maxX: 148.9,
  minZ: 32.2,
  maxZ: 67.9,
  maxY: 5.6,
};

/** Platform 1's canopy and platform 2's shelter (`RailwayStation` CANOPY and SHELTER): dry under them (art E10). */
export const STATION_CANOPIES: readonly RainShelter[] = [
  { minX: 148.9, maxX: 154.6, minZ: 33.8, maxZ: 67.7, maxY: 5.3, edge: 5.05 },
  { minX: 162.2, maxX: 166.2, minZ: 41.15, maxZ: 56.85, maxY: 4.4, edge: 4.3 },
];

/**
 * The cattle shelter in the farm paddock (`FIELD_SHELTER` with its eaves, art G1). Its roof falls
 * from 2.4 to 1.8 m and sheds its water at the back, so it has no `edge`. `maxY` is low enough to
 * leave the sheets themselves out in the rain.
 */
export const CATTLE_SHELTER: RainShelter = {
  minX: 63.95,
  maxX: 71.25,
  minZ: 107.1,
  maxZ: 110.9,
  maxY: 2.2,
};

/** The copper canopy over the mill's front door (art B23): dry under it, and it drips along its edge. */
export const FRONT_DOOR_CANOPY: RainShelter = {
  minX: FRONT_DOOR.x - FRONT_DOOR.canopy.half,
  maxX: FRONT_DOOR.x + FRONT_DOOR.canopy.half,
  minZ: FRONT_DOOR.wallZ + FRONT_DOOR.porch.back,
  maxZ: FRONT_DOOR.wallZ + FRONT_DOOR.canopy.out,
  maxY: FRONT_DOOR.canopy.under + 0.1,
  edge: FRONT_DOOR.canopy.under - 0.1,
};

/**
 * Every roof the rain must not fall through: the hall, the two yard canopies
 * over the dock approaches (`FactoryExterior` LOADING_DOCK_CANOPIES, at
 * z = +/-58) and the two dock-face canopies (`OptimizedTruckBay`
 * DOCK_CANOPY_ROOF, 12.2 x 9.8 m from each dock at z = +/-50, underside 7.46).
 * Literal here so this module imports no scene code; the test holds both
 * against their authored sources.
 */
export const RAIN_SHELTERS: readonly RainShelter[] = [
  { minX: HALL.minX, maxX: HALL.maxX, minZ: HALL.minZ, maxZ: HALL.maxZ, maxY: HALL.maxY },
  { minX: -10.25, maxX: 10.25, minZ: 55.5, maxZ: 60.7, maxY: 6.2, edge: 5.9 },
  { minX: -10.25, maxX: 10.25, minZ: -60.7, maxZ: -55.5, maxY: 6.2, edge: 5.9 },
  { minX: -6.1, maxX: 6.1, minZ: 50.2, maxZ: 60, maxY: 7.84, edge: 7.46 },
  { minX: -6.1, maxX: 6.1, minZ: -60, maxZ: -50.2, maxY: 7.84, edge: 7.46 },
  ...(artOn('F6') ? [STATION_ROOF] : []),
  ...(artOn('E10') ? STATION_CANOPIES : []),
  ...(artOn('G1') ? [CATTLE_SHELTER] : []),
  ...(artOn('B23') ? [FRONT_DOOR_CANOPY] : []),
];

/** Drops are discarded under every shelter. Mirrors `rainSheltered` in the shader. */
export function rainReachesPoint(x: number, y: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  return !RAIN_SHELTERS.some(
    (box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ && y < box.maxY
  );
}

const f = (value: number) => value.toFixed(3);

/**
 * The same boxes for a shader, a line each: `within` starts at 0 and ends above it under a roof.
 *
 * Without a branch, and it has to stay so. As ten tests that each returned early, copied in at
 * five places, it was three fifths of what a Mac's chip compiler had to do for every material
 * with the shared finish: 13.7 billion instructions, and 5.7 like this (M1 Max, 26 Dec 2026).
 */
export const SHELTER_GLSL = RAIN_SHELTERS.map(
  (box) =>
    `  within = max( within, min( min( min( p.x - ( ${f(box.minX)} ), ${f(box.maxX)} - p.x ), min( p.z - ( ${f(box.minZ)} ), ${f(box.maxZ)} - p.z ) ), ${f(box.maxY)} - p.y ) );`
).join('\n');
