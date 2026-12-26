import * as THREE from 'three';
import { SITE_LAYOUT, getLandmarkBounds } from '../../constants/siteLayout';
import { RAILWAY_PORTALS } from '../../constants/railwayLayout';
import { RAIL_RIDGE_ON } from '../../constants/railRidge';
import { ridgePlanting } from './railRidge';
import { onRealmWalk } from '../../constants/publicRealmLayout';
import {
  MILLOS_TERRAIN_REGIONS,
  regionClearance,
  sampleTerrainGroundHeight,
  signedDistanceToShape,
} from '../terrain/splatMapGenerator';
import { TerrainChannel } from '../terrain/terrainTypes';
import type { TreeInstance } from '../scenery/InstancedFoliage';

/** mulberry32: a seeded stream in [0, 1), so every planting is the same each load. */
function stream(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Planting that composes the valley rather than filling it: copses with open
 * glades between them, tree lines along the south road and the car-park edge,
 * a stand of conifers on the lake's far shore and a wood over the railway
 * tunnel hill. Every site is pure data, derived from the site layout, so the
 * tests can hold each rule.
 */

type Camera = { position: readonly number[]; target: readonly number[] };
const CAMERAS: readonly Camera[] = (Object.values(SITE_LAYOUT.cameras) as unknown[]).filter(
  (camera): camera is Camera =>
    Array.isArray((camera as Camera).position) && Array.isArray((camera as Camera).target)
);

/**
 * Whether a tree with its crown `crownRadius` wide and its top at `top` (world
 * metres) stays out of every benchmark camera's line of sight to its subject.
 * A tree under a high camera's line passes; only one that reaches into it, in
 * plan within its crown and 2 m, is refused. Trees past the subject are the
 * view's background and stay.
 */
export function clearOfSightlines(x: number, z: number, top: number, crownRadius: number): boolean {
  for (const { position: p, target: t } of CAMERAS) {
    const dx = t[0] - p[0];
    const dz = t[2] - p[2];
    const length2 = dx * dx + dz * dz || 1;
    const along = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[2]) * dz) / length2));
    const near = Math.hypot(x - (p[0] + dx * along), z - (p[2] + dz * along));
    if (near > crownRadius + 2) continue;
    const lineY = p[1] + (t[1] - p[1]) * along;
    if (lineY > top + 1) continue;
    return false;
  }
  return true;
}

const FARM_BOUNDS = getLandmarkBounds(SITE_LAYOUT.landmarks.farm);

/** Outside the farm's footprint by `margin`: its yard, paddock and buildings. */
export const clearOfFarm = (x: number, z: number, margin: number): boolean =>
  x < FARM_BOUNDS.minX - margin ||
  x > FARM_BOUNDS.maxX + margin ||
  z < FARM_BOUNDS.minZ - margin ||
  z > FARM_BOUNDS.maxZ + margin;

/**
 * Woodland added by this pass, in the woodland filter's own form
 * `[x, z, radiusX, radiusZ, count]` (ExteriorVegetation's VALLEY_GROVES): the
 * filter there keeps every trunk off water, walks, roads, the railway, the
 * village and the castle; these also clear the farm and the camera lines.
 *
 *   south-west meadow   three copses, a glade between each, behind the offices
 *                       and forecourt, where the valley floor was bare lawn
 *   south road          a line each side, the road's approach to its tunnel
 *   car park            a screening belt along its east edge
 *   beyond the railway  a long shaw between the line and the valley side
 *   north-east          a copse between the east pond and the railway curve
 */
export const FLORA_GROVES = [
  [-120, 186, 30, 15, 36],
  [-196, 168, 15, 24, 22],
  [-46, 214, 20, 11, 18],
  [-8, 196, 3, 38, 11],
  [49, 198, 3, 36, 10],
  [143, 38, 5, 30, 12],
  [212, 55, 13, 52, 32],
  [156, -112, 16, 12, 18],
  // Round the office block: a small grove behind it and a line toward the
  // forecourt road, so its lawn is framed rather than bare.
  [-99, 110, 9, 6, 9],
  [-62, 120, 14, 3, 8],
  // Belts along the plant fence (x +-95), softening the yard edge against
  // the fields from the yard and overview cameras.
  [101, -32, 2.5, 44, 14],
  [-101, -40, 2.5, 36, 12],
] as const;

/**
 * Hedgerow oaks standing in the crop field's hedges (LandscapeDressing's
 * `rural` rows round x 51-99, z 144-181), one every 12-16 m with gaps, as a
 * field boundary grows them. Sites are on the hedge line itself; the woodland
 * filter's walk, water and region rules still apply (ExteriorVegetation).
 */
export const HEDGEROW_TREES: readonly { position: [number, number, number]; scale: number }[] = [
  { position: [52.6, 0, 149], scale: 1.25 },
  { position: [51.4, 0, 165], scale: 1.05 },
  { position: [52.7, 0, 176.5], scale: 1.35 },
  { position: [60.5, 0, 180.4], scale: 1.15 },
  { position: [88, 0, 180.5], scale: 1.3 },
  { position: [98.6, 0, 171], scale: 1.1 },
  { position: [98.1, 0, 153], scale: 1.4 },
];

/** Terrain-region clearance (roads, yards, railway, river cut) as the woodland filter keeps it. */
const clearOfRegions = (x: number, z: number, margin: number): boolean =>
  MILLOS_TERRAIN_REGIONS.every(
    (region) =>
      region.channel === TerrainChannel.GRASS ||
      signedDistanceToShape(x, z, region.shape) > regionClearance(region) + margin
  );

/** Lowest ground under a trunk's root flare. */
const footGround = (x: number, z: number): number => {
  let ground = sampleTerrainGroundHeight(x, z, 128);
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    ground = Math.min(
      ground,
      sampleTerrainGroundHeight(x + Math.cos(angle) * 0.6, z + Math.sin(angle) * 0.6, 128)
    );
  }
  return ground;
};

/**
 * Scots pines on the lake's far shore, between the shore walk and the railway:
 * the dark vertical mass the open water reads against from the lake and
 * lakeside cameras, which look across it from the south-west.
 */
let lakeConiferSites: readonly TreeInstance[] | null = null;
/** Planted on first use, never at import. */
export function lakeConifers(): readonly TreeInstance[] {
  lakeConiferSites ??= plantLakeConifers();
  return lakeConiferSites;
}
function plantLakeConifers(): readonly TreeInstance[] {
  const { lake } = SITE_LAYOUT.exteriorFeatures;
  const [cx, , cz] = lake.position;
  const rx = lake.size[0] / 2;
  const rz = lake.size[1] / 2;
  const rnd = stream(41);
  const out: TreeInstance[] = [];
  for (let i = 0; i < 64 && out.length < 26; i++) {
    const angle = THREE.MathUtils.degToRad(-50 + rnd() * 190);
    const reach = 1.85 + rnd() * 0.9;
    const x = cx + Math.cos(angle) * rx * reach;
    const z = cz + Math.sin(angle) * rz * reach;
    const scale = 0.95 + rnd() * 0.6;
    const crown = 1.6 * scale;
    if (onRealmWalk(x, z, 2.5) || !clearOfRegions(x, z, 3) || !clearOfFarm(x, z, crown)) continue;
    if (!clearOfSightlines(x, z, footGround(x, z) + 7 * scale, crown)) continue;
    if (out.some((tree) => Math.hypot(tree.position[0] - x, tree.position[2] - z) < 3.4)) continue;
    out.push({
      position: [Math.round(x * 10) / 10, footGround(x, z) - 0.02, Math.round(z * 10) / 10],
      scale,
      type: 'pine',
    });
  }
  return out;
}

/**
 * A wood over each railway tunnel hill. The hill was a bare mound with
 * thirteen small oaks; this plants its crest and flanks at woodland spacing,
 * oaks with a pine in every four, with glades left where the stream draws
 * one, and keeps the foot of the skirt (below 2 m) and the cutting at the
 * portal open. Each trunk stands on the hill as the hill is built: raycast on
 * the hill geometry (`ROAD_TUNNEL_HILL`) at five points of its root flare, the
 * lowest taken. `existing` are the hill's own trees in its local frame
 * (`ROAD_TUNNEL_TREES`), which this wood keeps clear of. World space.
 */
export function tunnelHillWood(
  portalIndex: number,
  hillGeometry: THREE.BufferGeometry,
  existing: readonly TreeInstance[]
): TreeInstance[] {
  const portal = RAILWAY_PORTALS[portalIndex];
  const hill = new THREE.Mesh(hillGeometry);
  hill.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const groundAt = (x: number, z: number): number | null => {
    ray.ray.origin.set(x, 60, z);
    const hit = ray.intersectObject(hill)[0];
    return hit ? hit.point.y : null;
  };
  const cos = Math.cos(portal.rotation);
  const sin = Math.sin(portal.rotation);
  const rnd = stream(97 + portalIndex * 13);
  const out: TreeInstance[] = [];
  const local: [number, number][] = [];
  const kept = existing.map(({ position: p }) => [p[0], p[2]] as [number, number]);
  // Crowns 3.4-4.8 m across at 5.2 m spacing: they meet over the crest as one
  // canopy, which is what reads as a wood rather than a row of lollipops.
  for (let lz = -15; lz > -104; lz -= 6.0)
    for (let lx = -17.5; lx <= 17.6; lx += 5) {
      const jx = lx + (rnd() - 0.5) * 3.8;
      const jz = lz + (rnd() - 0.5) * 3.8;
      const glade = rnd() < 0.12;
      const species = rnd() < 0.26 ? 'pine' : 'oak';
      const scale = species === 'pine' ? 1.35 + rnd() * 0.6 : 1.7 + rnd() * 0.7;
      if (glade) continue;
      // The spacing test before the raycasts: it reads only trees already
      // kept, so a site it refuses is refused whatever the ground says.
      const crowded = (points: readonly [number, number][]) =>
        points.some(([x, z]) => Math.hypot(x - jx, z - jz) < 3.6);
      if (crowded(local) || crowded(kept)) continue;
      const feet = [
        [0, 0],
        [0.55, 0],
        [-0.55, 0],
        [0, 0.55],
        [0, -0.55],
      ].map(([ox, oz]) => groundAt(jx + ox, jz + oz));
      if (feet.some((y) => y === null)) continue;
      const y = Math.min(...(feet as number[]));
      if (y < 0.8) continue;
      local.push([jx, jz]);
      // three's Y rotation: x' = x cos + z sin, z' = -x sin + z cos.
      const wx = portal.position[0] + jx * cos + jz * sin;
      const wz = portal.position[2] - jx * sin + jz * cos;
      out.push({
        position: [wx, portal.position[1] + y - 0.02, wz],
        scale,
        type: species,
      });
    }
  return out;
}

/**
 * The tree fields LandscapeDressing mounts, one per place (each hill wood, the
 * lake conifers), so each field's bounding sphere is local and frustum culling
 * drops the ones a camera cannot see. One merged field spanned 450 m, was
 * never culled, and cost the farm scene its whole set of meshes for woods out
 * of its frame.
 */
export function floraTreeFields(
  hillGeometry: THREE.BufferGeometry,
  existing: readonly TreeInstance[]
): TreeInstance[][] {
  // The lake conifers share the south hill's field: they stand together behind
  // the lake, so one pine set serves both (the water scene was +20 calls with
  // them apart).
  return RAILWAY_PORTALS.map(({ id }, index) => {
    // ART endHills: the wood on the heap goes when endHills is on for good.
    const wood = RAIL_RIDGE_ON
      ? [...ridgePlanting(index).flora]
      : tunnelHillWood(index, hillGeometry, existing);
    return id === 'railway-portal-south' ? [...wood, ...lakeConifers()] : wood;
  });
}
