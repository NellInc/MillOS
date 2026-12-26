/**
 * The valley's ground character: where the sward is lush or parched, mown or
 * rough, worn to earth, and how the ground undulates under it.
 *
 * WHY A BAKED WORLD MAP
 * The terrain used to carry all of its large-scale variation in a tiling macro
 * map (175 m repeat) whose blotches knew nothing about the place: a lawn by the
 * offices, a meadow crown and a lake margin all got the same random patches,
 * and every lawn read as one flat lime sheet. This map is laid once over
 * `SPLAT_BOUNDS` at the splat map's own texel grid (0.547 m), and every value
 * in it is a statement about the site: wet near water, dry on the meadow
 * swells, mown round buildings and in the parks, worn to earth at path
 * shoulders. It is sampled at the splat UV the shader already computes, so it
 * costs one texture tap and no noise per fragment.
 *
 * PACKING (RGBA, linear data, never sRGB)
 *   R, G  ground undulation slope d(h)/dx, d(h)/dz, encoded 0.5 + slope * 2
 *   B     lush: 0 parched .. 0.5 ordinary meadow .. 1 lush
 *   A     management, signed about 0.5: above it mown (1 = formal lawn),
 *         below it worn (0 = bare packed earth)
 *
 * The A channel folds two fields into one because they do not coexist: worn
 * earth has no sward left to mow. Bilinear filtering across a mown lawn into a
 * worn shoulder passes through ordinary meadow for half a texel, which no one
 * can see. The undulation is SHADING ONLY: no vertex moves, so nothing placed
 * on the ground (paths, plinths, roads, trees, the water level) is touched.
 *
 * `groundCharacterAt` decodes the same bytes the shader samples, so ground
 * cover placed or tinted from it registers with the rendered ground
 * (CONTRACT FOR FLORA in the land report).
 */

import * as THREE from 'three';
import { createLinearDataTexture, getTexture } from '../../utils/textureGenerator';
import { visualTerm } from '../../runtime/visualTerms';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  FARM_REALM_PATHS,
  FRONT_POND_APPROACH,
  FRONT_POND_RING,
  LAKE_APPROACH_PATH,
  SCHOOL_GROUNDS,
  VILLAGE_REALM_PATCHES,
  VILLAGE_REALM_PATHS,
  WORLD_REALM_PATCHES,
  WORLD_REALM_PATHS,
  type RealmPatch,
  type RealmPath,
} from '../../constants/publicRealmLayout';
import { artOn } from '../../runtime/artSwitches';
import { STREETS_CHURCHYARD } from '../../constants/villageStreets';
import { SPLAT_BOUNDS } from './terrainTypes';
import {
  getDistanceToRiver,
  getMillosSplatData,
  MILLOS_RIVER_CONFIG,
  sampleTerrainGridHeight,
  VILLAGE_TERRACE,
} from './splatMapGenerator';
import { LAKE_BASIN } from './lakeBasin';
import { lakeEdgeEarthAt } from './wornEarth';

/** Texels across SPLAT_BOUNDS: the splat map's own grid, 0.547 m a texel. */
export const GROUND_CHARACTER_SIZE = 1024;

/**
 * The grass palette, sRGB albedo. Olive, never lime: the handbook's range is
 * #4b5d35 to #62753f, and saturation is the light's job, not the paint's.
 * `meadow` is the terrain grass texture's mean; the others are where the
 * character fields pull it.
 */
export const GRASS_PALETTE = {
  meadow: '#566939',
  lawn: '#55703a',
  lush: '#4a5e36',
  dry: '#7d7a4c',
  earth: '#6a5a45',
} as const;

/**
 * Linear multipliers on the grass albedo, shared verbatim with the shader
 * (`TerrainMaterial.tsx` formats these numbers into its GLSL), so the JS
 * `grassAlbedoAt` and the rendered ground cannot drift apart.
 * DRY moves meadow toward straw; LUSH toward a deeper, cooler green; LAWN is the
 * mown sward's slightly fresher, more even green.
 */
export const GROUND_TINT = {
  dry: [1.9, 1.35, 1.6] as const,
  lush: [0.64, 0.76, 0.9] as const,
  lawn: [0.96, 1.1, 1.0] as const,
};

/**
 * Standing blades face a low sun. Flat ground receives sin(elevation) of the
 * key, 12% at golden hour, which is why a lawn went nearly black then; blades
 * at random azimuth receive about (2/pi) cos(elevation) less their mutual
 * shading. The term leans the SHADING normal toward the sun's horizontal
 * direction by `lean` (meadow 0.3, mown lawn half that): flat grass at 7
 * degrees then takes roughly 0.35-0.45 of the key, and about 10% more at noon,
 * where cos(elevation) has shrunk the lean by itself.
 *
 * Shared by reference with flora: anything standing in the grass (tufts,
 * ground cover) must shade with the same leaned normal as the ground under it,
 * or it separates from it at low sun. `TER_BLADE` is the one strength uniform
 * (visual term `terBlade`); bind it as is.
 */
export const TER_BLADE = visualTerm('terBlade');
export const GRASS_BLADE_LEAN = { meadow: 0.3, lawn: 0.15 } as const;
/** Share of the 55 m / 17 m damp-and-dry drift given back to mown lawns. */
export const TER_LAWN_DRIFT = 0.3;
/**
 * View-space GLSL. Call after the shading normal is final and before the
 * lights, inside `#if NUM_DIR_LIGHTS > 0`, with
 * `directionalLights[0].direction` (the sun: three puts shadow casters first)
 * and the GEOMETRIC normal, so a slope turned away from the sun keeps its
 * shade. `lean` = grass cover x GRASS_BLADE_LEAN x TER_BLADE.
 */
export const GRASS_BLADE_LEAN_GLSL = /* glsl */ `
  vec3 terBladeLean(vec3 shadingNormal, vec3 geometricNormal, vec3 upView, vec3 sunView, float lean) {
    vec3 sunFlat = sunView - upView * dot(sunView, upView);
    float facing = smoothstep(-0.15, 0.1, dot(geometricNormal, sunView));
    return normalize(shadingNormal + sunFlat * (lean * facing));
  }
`;

/** Slope range the R and G channels can carry: +/-0.25 (14 degrees). */
const SLOPE_ENCODE = 2;
/** RMS slope of the meadow undulation, before damping. 0.085 is a 5 degree
 * average tilt: enough for a low sun to pick out hummocks, far short of the
 * broken-ground look the grass relief had at 0.55. */
const UNDULATION_RMS_SLOPE = 0.085;

// No branch here, and none at the rim of `chamferDistance`: the map asks both millions of times.
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

const { imul, floor } = Math;
const intHash = (x: number, y: number, salt: number): number => {
  let h = imul(x | 0, 374761393) ^ imul(y | 0, 668265263) ^ imul(salt, 1442695041);
  h = imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

const valueNoise = (x: number, y: number, salt: number): number => {
  const ix = floor(x);
  const iy = floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = intHash(ix, iy, salt);
  const b = intHash(ix + 1, iy, salt);
  const c = intHash(ix, iy + 1, salt);
  const d = intHash(ix + 1, iy + 1, salt);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
};

/** World-space fBm, 0..1, first octave at `period` metres. */
const fbm = (x: number, z: number, period: number, octaves: number, salt: number): number => {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = 1 / period;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * f, z * f, salt + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
};

// ---------------------------------------------------------------------------
// Where people walk. The splat map knows the roads, yards and dirt verges; the
// footpaths are separate meshes, so their centrelines are gathered here. The
// lake loop mirrors `LAKE_LOOP_PATH` in FactoryExterior.tsx (importing that
// 53k-line module from the terrain would pull the whole exterior into this
// bake); keep them in step. The front-pond ring is `FRONT_POND_RING`.
// ---------------------------------------------------------------------------

interface Ring {
  x: number;
  z: number;
  rx: number;
  rz: number;
  width: number;
  from: number;
  to: number;
}

const FOOT_RINGS: readonly Ring[] = [
  // LAKE_LOOP_PATH
  { x: 120, z: 120, rx: 24.5, rz: 19.5, width: 2, from: 0, to: Math.PI * 2 },
  // The front pond's three-quarter ring, read from its one definition
  ...FRONT_POND_RING.map((arc) => ({
    x: arc.position[0],
    z: arc.position[2],
    rx: arc.radius,
    rz: arc.radiusZ,
    width: arc.width,
    from: arc.startAngle,
    to: arc.endAngle,
  })),
  // LAKE_APPROACH_TURN
  { x: 120, z: 100, rx: 8, rz: 8, width: 2.5, from: -Math.PI / 2, to: 0.11 },
];

const toWorldPath = (path: RealmPath): RealmPath => path;
const fromVec3Path = (p: {
  start: readonly number[];
  end: readonly number[];
  width: number;
}): RealmPath => ({ start: [p.start[0], p.start[2]], end: [p.end[0], p.end[2]], width: p.width });

/** A landmark-local walk carried into the world frame (yaw then scale). */
const landmarkPath = (
  anchor: { position: readonly number[]; rotation: readonly number[]; scale: number },
  path: RealmPath
): RealmPath => {
  const c = Math.cos(anchor.rotation[1]);
  const s = Math.sin(anchor.rotation[1]);
  const toWorld = ([lx, lz]: readonly [number, number]): [number, number] => [
    anchor.position[0] + anchor.scale * (lx * c + lz * s),
    anchor.position[2] + anchor.scale * (-lx * s + lz * c),
  ];
  return { start: toWorld(path.start), end: toWorld(path.end), width: path.width * anchor.scale };
};

const landmarkPatch = (
  anchor: { position: readonly number[]; rotation: readonly number[]; scale: number },
  patch: RealmPatch
): RealmPatch => {
  const p = landmarkPath(anchor, { start: [patch.x, patch.z], end: [patch.x, patch.z], width: 0 });
  // Landmarks turn in quarter turns, so a patch stays axis-aligned (halves swap
  // on an odd quarter).
  const odd = Math.abs(Math.round((anchor.rotation[1] / Math.PI) * 2)) % 2 === 1;
  return {
    x: p.start[0],
    z: p.start[1],
    halfX: (odd ? patch.halfZ : patch.halfX) * anchor.scale,
    halfZ: (odd ? patch.halfX : patch.halfZ) * anchor.scale,
  };
};

/** ART finFields: null goes when finFields is on for good. */
const FARM_TRACK = artOn('finFields')
  ? landmarkPath(SITE_LAYOUT.landmarks.farm, FARM_REALM_PATHS[0])
  : null;
/** Bare earth under the wheels of whatever goes to the fields, 0 to 1; the track runs along z. */
function rutWear({ start, end }: RealmPath, x: number, z: number, rag: number): number {
  const off = Math.abs(x - start[0]);
  if (off > 2.6) return 0;
  const from = Math.min(start[1], end[1]),
    to = Math.max(start[1], end[1]);
  const ends = smoothstep(from - 1.5, from + 0.5, z) * (1 - smoothstep(to - 0.5, to + 1.5, z));
  const wheel = Math.abs(off - 0.9 - 0.1 * Math.sin(z * 0.5));
  return ends * (0.72 + 0.26 * rag) * (1 - smoothstep(0.24, 0.62 + 0.3 * rag, wheel));
}

function footPaths(): RealmPath[] {
  const { village, farm } = SITE_LAYOUT.landmarks;
  return [
    ...WORLD_REALM_PATHS.map(toWorldPath),
    ...VILLAGE_REALM_PATHS.map((p) => landmarkPath(village, p)),
    // The farm track is two ruts with grass between them (finFields): `rutWear`.
    ...(artOn('finFields') ? FARM_REALM_PATHS.slice(1) : FARM_REALM_PATHS).map((p) =>
      landmarkPath(farm, p)
    ),
    // The barn's gravel ends where the paved track was: feet carry it on to the ruts.
    ...(FARM_TRACK ? [{ start: [73.5, 128.4], end: [66.4, 128.4], width: 1.9 } as const] : []),
    ...FRONT_POND_APPROACH.map(fromVec3Path),
    fromVec3Path(LAKE_APPROACH_PATH),
    // The main walk from the front gate to the canal, and CANAL_WEST_PATH.
    { start: [-95, 85], end: [-128.75, 85], width: 3 },
    { start: [-130, 86.5], end: [-130, 50], width: 2.5 },
    // Not the canal towpath: it is paved and coped, and a worn shoulder along
    // it read as a metre-wide mud strip between paving and coping.
  ];
}

function footPatches(): RealmPatch[] {
  const { village } = SITE_LAYOUT.landmarks;
  // The school's yard is paved now, with grass along its walls: no bare earth (ART F8).
  const worn = artOn('F8')
    ? VILLAGE_REALM_PATCHES.filter((p) => p !== SCHOOL_GROUNDS)
    : VILLAGE_REALM_PATCHES;
  // And the churchyard is turf with a gravel way through it (finStreets).
  const trodden = STREETS_CHURCHYARD ? worn.filter((p) => p.x !== 0 || p.z !== -40) : worn;
  return [...WORLD_REALM_PATCHES, ...trodden.map((p) => landmarkPatch(village, p))];
}

/**
 * Worn spots no path reaches: where people stop, and where stock and
 * machines turn on grass. World x, z, radius (m), strength.
 */
const WEAR_SPOTS: readonly (readonly [number, number, number, number])[] = [
  // The lake pier's landing and the lakeside benches on the loop's north-west.
  [120, 99.5, 3.2, 0.8],
  [99.6, 104.2, 2.2, 0.7],
  [93, 117.2, 2, 0.6],
  // The farm (75, 120, turned half a turn: world = (75 - x, 120 - z) of
  // FarmArea's local placements): trodden earth round the paddock hay crib
  // (0.8, 9.75), its water trough (6.2, 10.05), the covered pasture feeder
  // (11.35, 14.35), the sheep creep feeder (13.15, 5.25) and the barnyard
  // trough (-6.5, -2).
  [74.2, 110.25, 2.6, 0.9],
  [68.8, 109.95, 2.4, 0.9],
  [63.65, 105.65, 2.8, 0.85],
  // endFarm: no feeder has stood there since; the hens' own ground by their ramp is bare instead.
  ...(artOn('endFarm')
    ? ([
        [58.5, 124.6, 1.45, 0.95],
        [57.2, 126.6, 1.05, 0.85],
        [59.4, 122.6, 0.8, 0.75],
        [60.2, 125.6, 0.9, 0.8],
      ] as const)
    : ([[61.85, 114.75, 2, 0.7]] as const)),
  [81.5, 122, 2.2, 0.75],
];

/**
 * The barn-side paddock's rails, world [minX, maxX, minZ, maxZ]: FarmArea's
 * fence group at local (5, 15) spanning x +-10 and z +-6, half a turn round.
 */
const PADDOCK_WORLD = [60, 80, 99, 111] as const;

/**
 * Formal mown lawns, as soft ellipses (x, z, rx, rz). Rough meadow is the
 * default; these are the places someone mows.
 */
const FORMAL_LAWNS: readonly (readonly [number, number, number, number])[] = [
  // Lake park, out past the loop walk.
  [120, 120, 31, 26],
  // Office lawns either side of the office walk.
  [-72, 112, 30, 14],
  // Canal-side parkland and the front pond's café park.
  [-115, 72, 16, 22],
  [-118, 100, 18, 14],
];

// ---------------------------------------------------------------------------
// The bake
// ---------------------------------------------------------------------------

const capsuleDistance = (x: number, z: number, p: RealmPath): number => {
  const dx = p.end[0] - p.start[0];
  const dz = p.end[1] - p.start[1];
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? clamp01(((x - p.start[0]) * dx + (z - p.start[1]) * dz) / len2) : 0;
  return Math.hypot(x - p.start[0] - t * dx, z - p.start[1] - t * dz) - p.width / 2;
};

/** Distance to an elliptical arc walk's edge, metres (first order). */
const ringDistance = (x: number, z: number, r: Ring): number => {
  const dx = (x - r.x) / r.rx;
  const dz = (z - r.z) / r.rz;
  let a = Math.atan2(dz, dx);
  const span = r.to - r.from;
  if (span < Math.PI * 2 - 1e-6) {
    while (a < r.from) a += Math.PI * 2;
    while (a > r.from + Math.PI * 2) a -= Math.PI * 2;
    if (a > r.to) {
      const ends = [r.from, r.to].map((e) =>
        Math.hypot(x - r.x - Math.cos(e) * r.rx, z - r.z - Math.sin(e) * r.rz)
      );
      return Math.min(...ends) - r.width / 2;
    }
  }
  // First-order distance to the ellipse: (f - 1) / |grad f|.
  const radial = Math.max(Math.hypot(dx, dz), 1e-6);
  const grad = Math.hypot(dx / r.rx, dz / r.rz) / radial;
  return Math.abs(radial - 1) / Math.max(grad, 1e-6) - r.width / 2;
};

const patchDistance = (x: number, z: number, p: RealmPatch): number => {
  const qx = Math.abs(x - p.x) - p.halfX;
  const qz = Math.abs(z - p.z) - p.halfZ;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
};

/** Distance to the nearest open water edge, metres (negative inside). */
function waterEdgeDistance(x: number, z: number): number {
  const lakeRx = LAKE_BASIN.radiusX + 1;
  const lakeRz = LAKE_BASIN.radiusZ + 1;
  const lake =
    (Math.hypot((x - LAKE_BASIN.x) / lakeRx, (z - LAKE_BASIN.z) / lakeRz) - 1) *
    Math.min(lakeRx, lakeRz);
  const river = getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) - MILLOS_RIVER_CONFIG.width / 2;
  const canalSite = SITE_LAYOUT.exteriorFeatures.canal;
  const canal = patchDistance(x, z, {
    x: canalSite.position[0],
    z: canalSite.position[2],
    halfX: canalSite.width / 2,
    halfZ: canalSite.length / 2,
  });
  let d = Math.min(lake, river, canal);
  for (const pond of SITE_LAYOUT.exteriorFeatures.ponds) {
    d = Math.min(d, Math.hypot(x - pond.position[0], z - pond.position[2]) - pond.radius);
  }
  return d;
}

// ---------------------------------------------------------------------------
// Parcels: the valley floor as land use, tens of metres across.
// ---------------------------------------------------------------------------

/** What a parcel is used for. */
export type ParcelUse = 'amenity' | 'pasture' | 'hay' | 'rough' | 'damp';

/** Mean spacing of parcel seeds, metres. */
export const PARCEL_PITCH = 52;

/**
 * Parcel seeds: a jittered grid over SPLAT_BOUNDS. A parcel is every point
 * nearer its seed than any other (a Voronoi cell), so each boundary is the
 * bisector between two neighbouring seeds: straight field edges that meet at
 * irregular angles. Seeds on a formal lawn or the village terrace are amenity
 * lawn, within 25 m of water damp ground, the rest are pasture, hay meadow or
 * rough grazing by a fixed hash.
 */
export const PARCEL_SITES: readonly { x: number; z: number; use: ParcelUse; tone: number }[] =
  (() => {
    const sites: { x: number; z: number; use: ParcelUse; tone: number }[] = [];
    const cols = Math.ceil((SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX) / PARCEL_PITCH) + 2;
    const rows = Math.ceil((SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ) / PARCEL_PITCH) + 2;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = SPLAT_BOUNDS.minX + (i - 0.5 + 0.7 * (intHash(i, j, 71) - 0.5)) * PARCEL_PITCH;
        const z = SPLAT_BOUNDS.minZ + (j - 0.5 + 0.7 * (intHash(i, j, 73) - 0.5)) * PARCEL_PITCH;
        let lawn = false;
        for (const [lx, lz, rx, rz] of FORMAL_LAWNS)
          if (Math.hypot((x - lx) / rx, (z - lz) / rz) < 1.2) lawn = true;
        if (
          x > VILLAGE_TERRACE.minX &&
          x < VILLAGE_TERRACE.maxX &&
          z > VILLAGE_TERRACE.minZ &&
          z < VILLAGE_TERRACE.maxZ
        )
          lawn = true;
        const roll = intHash(i, j, 79);
        const use: ParcelUse = lawn
          ? 'amenity'
          : waterEdgeDistance(x, z) < 25
            ? 'damp'
            : roll < 0.4
              ? 'pasture'
              : roll < 0.75
                ? 'hay'
                : 'rough';
        sites.push({ x, z, use, tone: intHash(i, j, 83) - 0.5 });
      }
    }
    return sites;
  })();

const PARCEL_COLS = Math.ceil((SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX) / PARCEL_PITCH) + 2;
const PARCEL_ROWS = Math.ceil((SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ) / PARCEL_PITCH) + 2;

export interface Parcel {
  /** Index into PARCEL_SITES. */
  site: number;
  use: ParcelUse;
  /** Metres to the nearest parcel boundary (the bisector with the next seed). */
  edge: number;
  /** The neighbouring parcel across that boundary. */
  neighbour: number;
}

/** The parcel at a world point, and how far it is to its boundary. Pure. */
export function parcelAt(x: number, z: number): Parcel {
  const ci = Math.round((x - SPLAT_BOUNDS.minX) / PARCEL_PITCH + 0.5);
  const cj = Math.round((z - SPLAT_BOUNDS.minZ) / PARCEL_PITCH + 0.5);
  let best = -1;
  let second = -1;
  let d1 = Infinity;
  let d2 = Infinity;
  for (let j = cj - 2; j <= cj + 2; j++) {
    if (j < 0 || j >= PARCEL_ROWS) continue;
    for (let i = ci - 2; i <= ci + 2; i++) {
      if (i < 0 || i >= PARCEL_COLS) continue;
      const k = j * PARCEL_COLS + i;
      const s = PARCEL_SITES[k];
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < d1) {
        d2 = d1;
        second = best;
        d1 = d;
        best = k;
      } else if (d < d2) {
        d2 = d;
        second = k;
      }
    }
  }
  const a = PARCEL_SITES[best];
  const b = PARCEL_SITES[second];
  const edge = (d2 - d1) / (2 * Math.hypot(b.x - a.x, b.z - a.z));
  return { site: best, use: a.use, edge, neighbour: second };
}

/**
 * Two-pass 8-neighbour chamfer distance (metres) from every `true` texel. The field has a rim
 * of texels at `cap` round it, so no step has to ask whether it stands at the edge.
 */
function chamferDistance(mask: Uint8Array, n: number, texel: number, cap: number): Float32Array {
  const w = n + 2;
  const d = new Float32Array(w * w).fill(cap);
  for (let i = 0; i < n * n; i++) if (mask[i]) d[(floor(i / n) + 1) * w + (i % n) + 1] = 0;
  const a = texel;
  const b = texel * Math.SQRT2;
  for (let y = 1; y <= n; y++)
    for (let x = 1, i = y * w + 1; x <= n; x++, i++)
      d[i] = Math.min(d[i], d[i - 1] + a, d[i - w] + a, d[i - w - 1] + b, d[i - w + 1] + b);
  for (let y = n; y >= 1; y--)
    for (let x = n, i = y * w + n; x >= 1; x--, i--)
      d[i] = Math.min(d[i], d[i + 1] + a, d[i + w] + a, d[i + w + 1] + b, d[i + w - 1] + b);
  const inner = new Float32Array(n * n);
  for (let y = 0, i = w + 1; y < n; y++, i += w) inner.set(d.subarray(i, i + n), y * n);
  return inner;
}

/** Coarse grid for the smooth fields (relief, water, lawns), upsampled. */
const COARSE = 256;
/** `getTerrainGridSegments('medium')`: the grid whose relief the crowns read. */
const RELIEF_GRID_SEGMENTS = 64;

function bilinear(field: Float32Array, n: number, i: number, fx: number, fy: number): number {
  const top = field[i] + (field[i + 1] - field[i]) * fx;
  const bottom = field[i + n] + (field[i + n + 1] - field[i + n]) * fx;
  return top + (bottom - top) * fy;
}

function bakeGroundCharacter(): THREE.DataTexture {
  const n = GROUND_CHARACTER_SIZE;
  const spanX = SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX;
  const spanZ = SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ;
  const texel = spanX / n;
  const worldX = (px: number) => SPLAT_BOUNDS.minX + ((px + 0.5) / n) * spanX;
  const worldZ = (py: number) => SPLAT_BOUNDS.minZ + ((py + 0.5) / n) * spanZ;

  // 1. Hard surfaces, from the very splat bytes the terrain draws (same grid,
  // painted once for both).
  const splatData = getMillosSplatData();
  const paved = new Uint8Array(n * n);
  const foot = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const g = splatData[i * 4 + 1];
    const b = splatData[i * 4 + 2];
    const a = splatData[i * 4 + 3];
    if (g + b > 127) paved[i] = 1;
    // The lake's own wet margin is not a path: the grass and reeds by it stay lush.
    else if (a > 110 && !lakeEdgeEarthAt(worldX(i % n), worldZ(Math.floor(i / n)))) foot[i] = 1;
  }
  // Footpath meshes, rasterised inside their own bounding boxes.
  const toPx = (x: number) => ((x - SPLAT_BOUNDS.minX) / spanX) * n - 0.5;
  const toPy = (z: number) => ((z - SPLAT_BOUNDS.minZ) / spanZ) * n - 0.5;
  const stamp = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    inside: (x: number, z: number) => boolean
  ) => {
    const x0 = Math.max(0, Math.floor(toPx(minX)));
    const x1 = Math.min(n - 1, Math.ceil(toPx(maxX)));
    const y0 = Math.max(0, Math.floor(toPy(minZ)));
    const y1 = Math.min(n - 1, Math.ceil(toPy(maxZ)));
    for (let py = y0; py <= y1; py++) {
      const z = worldZ(py);
      for (let px = x0; px <= x1; px++) {
        if (inside(worldX(px), z)) foot[py * n + px] = 1;
      }
    }
  };
  for (const p of footPaths()) {
    const pad = p.width / 2 + 1;
    stamp(
      Math.min(p.start[0], p.end[0]) - pad,
      Math.max(p.start[0], p.end[0]) + pad,
      Math.min(p.start[1], p.end[1]) - pad,
      Math.max(p.start[1], p.end[1]) + pad,
      (x, z) => capsuleDistance(x, z, p) <= 0
    );
  }
  for (const r of FOOT_RINGS) {
    const pad = r.width + 1;
    stamp(
      r.x - r.rx - pad,
      r.x + r.rx + pad,
      r.z - r.rz - pad,
      r.z + r.rz + pad,
      (x, z) => ringDistance(x, z, r) <= 0
    );
  }
  for (const p of footPatches()) {
    stamp(
      p.x - p.halfX - 1,
      p.x + p.halfX + 1,
      p.z - p.halfZ - 1,
      p.z + p.halfZ + 1,
      (x, z) => patchDistance(x, z, p) <= 0
    );
  }
  const dPaved = chamferDistance(paved, n, texel, 40);
  const dFoot = chamferDistance(foot, n, texel, 40);

  // 2. Smooth fields on a coarse grid: relief swells, water, mown lawns.
  const c = COARSE;
  const reliefC = new Float32Array(c * c);
  const waterC = new Float32Array(c * c);
  const lawnC = new Float32Array(c * c);
  // Noise whose features span several coarse texels rides here too: a 55 m
  // drift, 9 m patches and 6.5 m scalds. Only colour and wear read them, never
  // the slope, so the bilinear upsample's creases cannot light up.
  const driftC = new Float32Array(c * c);
  const patchyC = new Float32Array(c * c);
  const scaldC = new Float32Array(c * c);
  const parcelEdgeC = new Float32Array(c * c);
  const parcelLushC = new Float32Array(c * c);
  const parcelKeptC = new Float32Array(c * c);
  const parcelWearC = new Float32Array(c * c);
  for (let cy = 0; cy < c; cy++) {
    const z = SPLAT_BOUNDS.minZ + ((cy + 0.5) / c) * spanZ;
    for (let cx = 0; cx < c; cx++) {
      const x = SPLAT_BOUNDS.minX + ((cx + 0.5) / c) * spanX;
      const i = cy * c + cx;
      // The 64-segment mesh's own ground (medium's grid, river canyon
      // included): its vertex relief is remembered and shared with the mesh
      // build, where a fresh sampleValleyRelief here cost 0.5 s.
      reliefC[i] = sampleTerrainGridHeight(x, z, RELIEF_GRID_SEGMENTS);
      waterC[i] = waterEdgeDistance(x, z);
      driftC[i] = fbm(x, z, 55, 3, 37) - 0.5;
      patchyC[i] = fbm(x, z, 9, 2, 23);
      scaldC[i] = fbm(x, z, 6.5, 2, 53);
      let lawn = 0;
      for (let l = 0; l < FORMAL_LAWNS.length; l++) {
        const f = FORMAL_LAWNS[l];
        const ex = (x - f[0]) / f[2];
        const ez = (z - f[1]) / f[3];
        lawn = Math.max(lawn, 1 - smoothstep(0.82, 1.05, Math.sqrt(ex * ex + ez * ez)));
      }
      // The village terrace: greens, gardens and verges are all kept.
      const tx = Math.max(VILLAGE_TERRACE.minX - x, 0, x - VILLAGE_TERRACE.maxX);
      const tz = Math.max(VILLAGE_TERRACE.minZ - z, 0, z - VILLAGE_TERRACE.maxZ);
      lawn = Math.max(lawn, 1 - smoothstep(2, 10, Math.hypot(tx, tz)));
      lawnC[i] = lawn;

      // Parcels. Edge distance is piecewise linear, so the bilinear upsample
      // keeps it to centimetres away from a corner; use changes blur over one
      // coarse cell (2.2 m), the soft boundary a field edge has from above.
      const parcel = parcelAt(x, z);
      const site = PARCEL_SITES[parcel.site];
      parcelEdgeC[i] = parcel.edge;
      let use = site.tone * 0.34;
      let keep = 0;
      let bare = 0;
      switch (site.use) {
        case 'amenity':
          keep = 0.8;
          break;
        case 'damp':
          use += 0.34;
          break;
        case 'hay':
          // Standing hay: straw-tinted, even.
          use -= 0.46;
          break;
        case 'rough':
          use += 0.16 + 0.4 * (patchyC[i] - 0.5);
          break;
        case 'pasture':
          // Grazed short and patchy: paler grazed-off swards, dark-green
          // dung patches, the odd bare scald.
          use += 0.7 * (patchyC[i] - 0.5) + 0.3 * smoothstep(0.62, 0.8, scaldC[i]);
          keep = 0.35;
          bare = smoothstep(0.84, 0.92, scaldC[i]) * 0.4;
          break;
      }
      parcelLushC[i] = use;
      parcelKeptC[i] = keep;
      parcelWearC[i] = bare;
    }
  }

  // 3. Fine fields and packing.
  const height = new Float32Array(n * n);
  const damp = new Float32Array(n * n);
  const data = new Uint8Array(n * n * 4);
  // Every field shares the same square grid. Resolve its clamped footprint
  // once per axis, preserving the original double precision at both edges.
  const coarseScale = c / n;
  const cell = new Uint16Array(n);
  const fraction = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const u = Math.min(Math.max((k + 0.5) * coarseScale - 0.5, 0), c - 1);
    cell[k] = Math.min(Math.floor(u), c - 2);
    fraction[k] = u - cell[k];
  }
  const rowSpots: (typeof WEAR_SPOTS)[number][] = [];
  const border = 12 / texel; // texels of fade to neutral at the clamped edge
  for (let py = 0; py < n; py++) {
    const z = worldZ(py);
    const row = cell[py] * c;
    const fy = fraction[py];
    // Only test the pier and farm wear circles on scanlines they reach.
    rowSpots.length = 0;
    for (const spot of WEAR_SPOTS) {
      if (Math.abs(z - spot[1]) < spot[2] * 1.6) rowSpots.push(spot);
    }
    for (let px = 0; px < n; px++) {
      const x = worldX(px);
      const i = py * n + px;
      const corner = row + cell[px];
      const fx = fraction[px];
      const relief = bilinear(reliefC, c, corner, fx, fy);
      const water = bilinear(waterC, c, corner, fx, fy);
      const formal = bilinear(lawnC, c, corner, fx, fy);
      const edge = Math.min(px, py, n - 1 - px, n - 1 - py);
      const fade = smoothstep(0, border, edge);

      const dHard = Math.min(dPaved[i], dFoot[i]);
      const rag = fbm(x, z, 3.1, 2, 11);
      const patchy = bilinear(patchyC, c, corner, fx, fy);

      // Lush and dry. Water margins run lush for ~18 m; the meadow swells dry
      // out on their crowns and the shallow hollows hold damp; a 55 m and a
      // 17 m field break the rest into drifts the eye reads as weather and
      // soil, not as a texture.
      const wet = 1 - smoothstep(1.5, 18, water);
      const crown = smoothstep(1.2, 6, relief);
      const hollow = smoothstep(-0.15, -0.7, relief);
      const drift = bilinear(driftC, c, corner, fx, fy);
      let lush =
        0.5 + 0.42 * wet + 0.25 * hollow - 0.34 * crown + 0.42 * drift + 0.16 * (patchy - 0.5);

      // Mown: formal lawns, and a mown verge a few metres either side of every
      // surfaced edge, with a ragged outer limit where the mower turned.
      const verge = 1 - smoothstep(3.5 + 4 * patchy, 7 + 5 * patchy, dHard);
      let kept = Math.max(formal, verge * 0.5);

      // Parcels (PARCEL_SITES, fields on the coarse grid): land use field by
      // field, each a little its own green, with an unmown, tussocky margin
      // along every boundary. Formal lawns and surfaced edges keep their own.
      // Scalds are the dry crowns' own, judged before standing hay pales the sward.
      const crownLush = lush;
      const open = (1 - formal) * smoothstep(2, 8, dHard);
      const margin =
        (1 - smoothstep(1.0, 2.4 + 1.8 * rag, bilinear(parcelEdgeC, c, corner, fx, fy))) * open;
      kept = Math.max(kept, bilinear(parcelKeptC, c, corner, fx, fy) * open);
      const parcelWear = bilinear(parcelWearC, c, corner, fx, fy);
      lush += bilinear(parcelLushC, c, corner, fx, fy) * open * (1 - margin);
      lush += 0.2 * margin;
      kept *= 1 - margin;

      // A rough, paler strip and a little bare earth where tarmac meets grass,
      // so a road edge never meets mown lawn in a ruled line.
      const roadStrip = (1 - smoothstep(1.0, 2.6 + 1.2 * rag, dPaved[i])) * (1 - formal);
      lush -= 0.18 * roadStrip;
      kept *= 1 - roadStrip;

      // Watered and fed: lawns sit toward ordinary green whatever the field does.
      lush += (0.56 - lush) * kept * 0.55;
      // The pull above took the drift's damp and dry out of every mown lawn,
      // so between the 6.5 m grass tile and the lawn's edge there was nothing:
      // the tile read as a repeat on one flat carpet (village, water). Mown
      // ground gets it back (TER_LAWN_DRIFT), inside the lush and dry tints.
      lush += TER_LAWN_DRIFT * drift * kept;

      // Worn: shoulders of every footpath and dirt verge, scuffed tarmac edges,
      // stopping places, and bare scalds on the dry crowns.
      // The band starts wide because bilinear filtering folds a worn texel
      // against a mown neighbour through neutral, which eats about one texel.
      let wear = 1 - smoothstep(0.15, 0.8 + 1.6 * rag, dFoot[i]);
      wear = Math.max(wear, (1 - smoothstep(0.05, 0.35 + 0.9 * rag, dPaved[i])) * 0.45);
      wear = Math.max(wear, parcelWear * open);
      if (FARM_TRACK) wear = Math.max(wear, rutWear(FARM_TRACK, x, z, rag));
      // Indexed and squared-first: this runs a million times, and iterator
      // destructuring plus Math.hypot here cost seconds.
      for (let s = 0; s < rowSpots.length; s++) {
        const spot = rowSpots[s];
        const ex = x - spot[0];
        const ez = z - spot[1];
        const reach = spot[2] * 1.6;
        const d2 = ex * ex + ez * ez;
        if (d2 < reach * reach) {
          const dd = Math.sqrt(d2);
          const r = spot[2];
          wear = Math.max(wear, spot[3] * (1 - smoothstep(r * 0.35, r * (1 + 0.5 * rag), dd)));
        }
      }
      // Poached pasture: stock tread the paddock patchily all over, hardest in
      // a track just inside the rails, where they pace the fence.
      const px0 = PADDOCK_WORLD[0];
      const px1 = PADDOCK_WORLD[1];
      const pz0 = PADDOCK_WORLD[2];
      const pz1 = PADDOCK_WORLD[3];
      if (x > px0 && x < px1 && z > pz0 && z < pz1) {
        const inset = Math.min(x - px0, px1 - x, z - pz0, pz1 - z);
        const track = 1 - smoothstep(0.6, 1.6 + rag, inset);
        const poach = smoothstep(0.42, 0.7, patchy) * 0.55;
        wear = Math.max(wear, track * 0.7, poach);
        lush = Math.min(lush, 0.62);
      }
      const scald = smoothstep(0.74, 0.86, bilinear(scaldC, c, corner, fx, fy));
      wear = Math.max(wear, scald * (1 - kept) * smoothstep(0.45, 0.2, crownLush) * 0.75);

      lush = 0.5 + (clamp01(lush) - 0.5) * fade;
      const keptF = kept * fade;
      const wearF = clamp01(wear) * fade;

      // Undulation height, metres: hummocks at 26, 9.5 and 4.2 m, one octave
      // each at full resolution (value noise with a smoothstep fade has a
      // continuous slope, which an upsampled field would not). Normalised to
      // UNDULATION_RMS_SLOPE below, so only the ratios matter here.
      // Each octave's lattice is turned so no axis-aligned grain lines up.
      const ra = 0.8 * x - 0.6 * z;
      const rb = 0.6 * x + 0.8 * z;
      height[i] =
        (valueNoise(x / 26, z / 26, 71) - 0.5) * 1.0 +
        (valueNoise(ra / 9.5, rb / 9.5, 83) - 0.5) * 0.42 +
        (valueNoise(rb / 4.2, -ra / 4.2, 97) - 0.5) * 0.16;
      // Level near anything built or walked on, half as much on mown lawns.
      damp[i] = smoothstep(0.5, 5, dHard) * (1 - 0.55 * keptF) * (1 - wearF * 0.5) * fade;

      const o = i * 4;
      data[o + 2] = Math.round(clamp01(lush) * 255);
      data[o + 3] = Math.round(clamp01(0.5 + 0.5 * keptF * (1 - wearF) - 0.5 * wearF) * 255);
    }
  }

  // 4. Undulation slope, wrapped by clamping at the edge (faded flat there).
  const gradX = new Float32Array(n * n);
  const gradZ = new Float32Array(n * n);
  let sq = 0;
  for (let py = 0; py < n; py++) {
    const up = Math.max(py - 1, 0) * n;
    const down = Math.min(py + 1, n - 1) * n;
    for (let px = 0; px < n; px++) {
      const i = py * n + px;
      const l = py * n + Math.max(px - 1, 0);
      const r = py * n + Math.min(px + 1, n - 1);
      const sx = (height[r] - height[l]) / (2 * texel);
      const sz = (height[down + px] - height[up + px]) / (2 * texel);
      gradX[i] = sx;
      gradZ[i] = sz;
      sq += sx * sx + sz * sz;
    }
  }
  const gain = UNDULATION_RMS_SLOPE / Math.max(Math.sqrt(sq / (n * n)), 1e-6);
  for (let i = 0; i < n * n; i++) {
    const o = i * 4;
    const k = gain * damp[i] * SLOPE_ENCODE;
    data[o] = Math.round(clamp01(0.5 + gradX[i] * k) * 255);
    data[o + 1] = Math.round(clamp01(0.5 + gradZ[i] * k) * 255);
  }

  const texture = createLinearDataTexture(data, n, n);
  // Clamp, like the splat: outside SPLAT_BOUNDS the faded border reads as
  // ordinary level meadow all the way to the foothills.
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** The baked map, shared by the terrain shader and the CPU lookups below. */
// The hills' painting asks for this map too, in a worker that knows only the shipped switches,
// and what a worker paints is kept by name: so a churchyard in turf has a name of its own.
export const getGroundCharacterTexture = (): THREE.DataTexture =>
  getTexture(
    `terrain-ground-character-v1-${GROUND_CHARACTER_SIZE}${STREETS_CHURCHYARD ? '-turf' : ''}${artOn('finFields') ? '-ruts' : ''}`,
    bakeGroundCharacter
  );

export interface GroundCharacter {
  /** 0 parched .. 0.5 ordinary meadow .. 1 lush. */
  lush: number;
  /** 0 rough meadow .. 0.5 mown verge .. 1 formal mown lawn. */
  kept: number;
  /** 0 intact sward .. 1 bare packed earth. */
  wear: number;
}

/** The map's bytes, for as long as its name stands: every clump of grass asks, and the name took longer than the reading. */
let bytes: Uint8Array | undefined;
let bytesRutted = false;
/** Ground character at world (x, z): the shader's own bilinear sample. */
export function groundCharacterAt(x: number, z: number): GroundCharacter {
  const n = GROUND_CHARACTER_SIZE;
  const rutted = artOn('finFields');
  if (!bytes || rutted !== bytesRutted) {
    bytes = getGroundCharacterTexture().image.data as Uint8Array;
    bytesRutted = rutted;
  }
  const data = bytes;
  const gx = ((x - SPLAT_BOUNDS.minX) / (SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX)) * n - 0.5;
  const gy = ((z - SPLAT_BOUNDS.minZ) / (SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ)) * n - 0.5;
  const cx = Math.min(Math.max(gx, 0), n - 1);
  const cy = Math.min(Math.max(gy, 0), n - 1);
  const ix = Math.min(Math.floor(cx), n - 2);
  const iy = Math.min(Math.floor(cy), n - 2);
  const fx = cx - ix;
  const fy = cy - iy;
  const tap = (channel: number) => {
    const i = (iy * n + ix) * 4 + channel;
    const top = data[i] + (data[i + 4] - data[i]) * fx;
    const j = i + n * 4;
    const bottom = data[j] + (data[j + 4] - data[j]) * fx;
    return (top + (bottom - top) * fy) / 255;
  };
  const a = tap(3);
  return {
    lush: tap(2),
    kept: clamp01(a * 2 - 1),
    wear: clamp01(1 - a * 2),
  };
}

const MEADOW_LINEAR = new THREE.Color(GRASS_PALETTE.meadow);
const EARTH_LINEAR = new THREE.Color(GRASS_PALETTE.earth);

/**
 * Mean LINEAR albedo of the terrain grass at world (x, z), before lighting:
 * the palette's meadow under the same lush / dry / lawn tint the shader applies,
 * pulled toward earth by wear. Leaves out the 6.5 m tile detail and the far
 * macro map, which average out over a tuft.
 */
export function grassAlbedoAt(x: number, z: number, target = new THREE.Color()): THREE.Color {
  const { lush, kept, wear } = groundCharacterAt(x, z);
  const t = groundTint(lush, kept);
  target.setRGB(MEADOW_LINEAR.r * t[0], MEADOW_LINEAR.g * t[1], MEADOW_LINEAR.b * t[2]);
  return target.lerp(EARTH_LINEAR, wear);
}

/** The shader's grass tint for (lush, kept), as linear RGB multipliers. */
export function groundTint(lush: number, kept: number): [number, number, number] {
  const s = lush * 2 - 1;
  const toward = s >= 0 ? GROUND_TINT.lush : GROUND_TINT.dry;
  const k = Math.abs(s);
  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    out[ch] = (1 + (toward[ch] - 1) * k) * (1 + (GROUND_TINT.lawn[ch] - 1) * kept);
  }
  return out;
}
