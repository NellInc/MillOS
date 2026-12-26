import {
  BUS_SHELTER_SITE,
  BUS_TURNAROUND,
  FARM_REALM_PATHS,
  FRONT_POND_APPROACH,
  inRealmPatch,
  inRealmPath,
  VILLAGE_REALM_PATCHES,
  VILLAGE_REALM_PATHS,
  WORLD_REALM_PATCHES,
  WORLD_REALM_PATHS,
  type RealmPath,
} from '../../constants/publicRealmLayout';
import { RAILWAY_STATION } from '../../constants/railwayLayout';
import { onRailwayRoad } from '../../constants/railwayRoadLayout';
import { inPerimeterKerbFootprint, PERIMETER_KERB_CROSSINGS } from './perimeterKerbLayout';
import { LAKE_BASIN, sampleLakeBankHeight, sampleLakeBasinHeight } from '../terrain/lakeBasin';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  SITE_LAYOUT,
  landmarkLocalToWorld,
  VILLAGE_GARDEN_FOOTPRINTS,
  VILLAGE_ALLOTMENT,
} from '../../constants/siteLayout';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  getDistanceToRiver,
  MILLOS_RIVER_CONFIG,
  MILLOS_TERRAIN_REGIONS,
  regionClearance,
  sampleTerrainGroundHeight,
  signedDistanceToShape,
} from '../terrain/splatMapGenerator';
import { getTerrainGridSegments, TerrainChannel } from '../terrain/terrainTypes';
import {
  BROADLEAF_DEPTH,
  BROADLEAF_MATERIAL,
  InstancedGrassClutter,
  InstancedTreeField,
  useVegetationDensity,
  type ClutterSpec,
  type TreeInstance,
} from '../scenery/InstancedFoliage';
import { ROAD_TUNNEL_HILL, RAIL_TUNNEL_TREES } from '../scenery/Tunnel';
import { floraTreeFields } from './floraPlanting';
import { GroundCover } from './GroundCover';
import { CanalPlanting } from '../scenery/valleyTrees/CanalPlanting';
import { ValleyTrees } from '../scenery/valleyTrees/ValleyTrees';
import { Seasons } from '../seasons/Seasons';
import { GardenPlants } from '../garden/GardenPlants';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import {
  fromRoads,
  PLOT_HEDGE,
  PLOT_HEDGES,
  STREETS_PAVED,
  VILLAGE_ROADS,
} from '../../constants/villageStreets';
import { onVisualTerm } from '../../runtime/visualTerms';

let floraFields: TreeInstance[][] | null = null;
/**
 * The tunnel-hill woods and the lake's conifers (floraPlanting.ts), one field
 * per place. Planted on first use (the first mount), never at import.
 */
export function getFloraTreeFields(): TreeInstance[][] {
  floraFields ??= floraTreeFields(ROAD_TUNNEL_HILL, RAIL_TUNNEL_TREES);
  return floraFields;
}
import { HEDGE_CROWN_GEOMETRY, hedgeCrownTransforms } from './HedgeFoliage';
import { treeSeed } from '../scenery/treeForms';
import { applyWorldSurface } from '../../utils/worldSurface';
import { WideWheat } from '../wheat/WideWheat';
import { FARM_HEDGES, onCornGround } from '../../constants/farmFields';
import { ProcFloraDressing } from './ProcFloraDressing';

type Point = readonly [number, number];
export interface LandscapeHedge {
  start: Point;
  end: Point;
  height: number;
  width: number;
}

// Cottage doors face the lanes. Each front boundary has a 4.8 m opening;
// rear and side hedges describe a garden without filling it with extra props.
export const COTTAGE_GARDENS = [
  [-25, -35],
  [25, -35],
  [25, -50],
  [-25, 45],
  [25, 55],
] as const;
const gardens: LandscapeHedge[] = [];
for (const [x, z] of COTTAGE_GARDENS) {
  const outer = x + Math.sign(x) * 8;
  const inner = x - Math.sign(x) * 8;
  const world = ([lx, lz]: Point): Point => {
    const [wx, , wz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [lx, 0, lz]);
    return [wx, wz];
  };
  for (const [start, end] of [
    [
      [outer, z - 7],
      [outer, z + 7],
    ],
    [
      [outer, z - 7],
      [inner, z - 7],
    ],
    [
      [outer, z + 7],
      [inner, z + 7],
    ],
    [
      [inner, z - 7],
      [inner, z - 2.4],
    ],
    [
      [inner, z + 2.4],
      [inner, z + 7],
    ],
  ] as const)
    gardens.push({ start: world(start), end: world(end), height: 0.85, width: 0.95 });
}
const villageLine = ([x, z]: Point): Point => {
  const [wx, , wz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [x, 0, z]);
  return [wx, wz];
};
const villageRoads = VILLAGE_ROADS.map((road) => road.map(villageLine));
const rural = (start: Point, end: Point, height = 1.15, width = 1.5): LandscapeHedge => ({
  start,
  end,
  height,
  width,
});
export const LANDSCAPE_HEDGES: readonly LandscapeHedge[] = [
  ...gardens,
  // ART finStreets: hedges round the village plots that had none.
  ...PLOT_HEDGES.map(([start, end]) => ({
    start: villageLine(start),
    end: villageLine(end),
    ...PLOT_HEDGE,
  })),
  // Round the corn and, with finFields, the pasture behind the barn.
  ...FARM_HEDGES,
  // Village meadow boundaries bend and stop at walking gaps.
  rural([-234, -77], [-239, -35], 1.3, 1.8),
  rural([-239, -26], [-241, 14], 1.3, 1.8),
  rural([-241, 24], [-237, 66], 1.3, 1.8),
  rural([-232, 79], [-207, 81], 1.15, 1.6),
  rural([-198, 82], [-172, 80], 1.15, 1.6),
  // Low rear boundary gives the forecourt a plot, leaving its front and sides open.
  rural([-108, 154], [-95, 155], 0.85, 1.25),
  rural([-89, 155], [-69, 154], 0.85, 1.25),
  // Lineside hedge beyond the railway, interrupted by a foot gap. It began as
  // the parkland edge at x 163-169; it now stands clear of the ballast cess
  // (constants/railwayLayout.ts) and of platform 2's south ramp.
  rural([167.5, 99], [171, 119], 1.1, 1.5),
  rural([172, 129], [168.5, 154], 1.1, 1.5),
];

export function landscapeCrownTransforms(segments: number) {
  return LANDSCAPE_HEDGES.flatMap(({ start, end, width, height }, row) => {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    return (
      hedgeCrownTransforms(width, height, length)
        // Full upper crowns plus occasional low shoots avoid a doubled solid
        // curtain. Broken lower foliage also gives the rural rows a softer foot.
        .filter((_, index) => index % 2 === 1 || index % 6 === 0)
        .map((crown, i) => {
          const x = (start[0] + end[0]) / 2 + Math.sin(angle) * crown.position[2];
          const z = (start[1] + end[1]) / 2 + Math.cos(angle) * crown.position[2];
          const h = crown.scale[1] * (0.91 + 0.09 * Math.sin(i * 0.83 + row) ** 2);
          return {
            position: [
              x,
              SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments) + h / 2,
              z,
            ] as const,
            scale: [crown.scale[0], h, crown.scale[2]] as const,
            angle: angle + (i % 2) * Math.PI,
            tint: crown.tint * (0.92 + 0.08 * Math.sin(row * 1.37) ** 2),
          };
        })
    );
  });
}

// Low, irregular scrub on the existing knolls, rather than more full-height
// trees. Each pocket leaves the roads, paths, canal and occupied pads alone.
export const MEADOW_POCKETS = [
  [-233, 102, 12, 13],
  [-215, 148, 23, 15],
  [-199, -96, 22, 9],
  [-102, 180, 24, 12],
  [199, 148, 27, 24],
  [191, 89, 17, 12],
] as const;

/**
 * Light foreground dressing: [x, z, rx, rz, shrubs, stones]. The `huts` and
 * `lake` cameras opened on 40% and 35% of bare mown lawn (maps2-final). A few
 * low crowns, outcrops and grass clumps from the same instanced draws, off
 * the promenade and the lake path (`meadowSiteClear` keeps them off every
 * non-grass region and the river bank). Walk-through scrub, like every
 * meadow pocket: none of it is a walking obstacle.
 */
export const FOREGROUND_POCKETS = [
  // Between the Nissen hut promenade and the river, south-east of the hut.
  [-58, -97, 7, 5, 7, 6],
  // The lawn outside the lake path, below the pine on the `lake` camera.
  [105, 92, 7, 4.5, 6, 6],
] as const;

const MEADOW_POCKET_SPECS = [
  ...MEADOW_POCKETS.map(([x, z, rx, rz]) => [x, z, rx, rz, 48, 12] as const),
  ...FOREGROUND_POCKETS,
];

export function meadowSiteClear(x: number, z: number, radius: number) {
  return (
    Math.hypot(x, z) + radius < SITE_LAYOUT.world.radius &&
    getDistanceToRiver(x, z, MILLOS_RIVER_CONFIG) >
      MILLOS_RIVER_CONFIG.width / 2 + MILLOS_RIVER_CONFIG.bankWidth + radius &&
    MILLOS_TERRAIN_REGIONS.every(
      (region) =>
        region.channel === TerrainChannel.GRASS ||
        signedDistanceToShape(x, z, region.shape) > regionClearance(region) + radius + 1
    )
  );
}

/** Largest seat drop, as a fraction of height, that leaves a shrub showing
 * over half its height and a stone (crest 0.37 of its height above the seat)
 * a visible crown. */
export const MEADOW_SHRUB_MAX_DROP = 0.45;
export const MEADOW_STONE_MAX_DROP = 0.22;

export function meadowTransforms(segments: number, rocks = false) {
  return MEADOW_POCKET_SPECS.flatMap(([cx, cz, rx, rz, shrubs, outcrops], pocket) => {
    const count = rocks ? outcrops : shrubs;
    return Array.from({ length: count }, (_, i) => {
      const seed = [cx + i * 0.73, 0, cz + pocket] as const;
      // Stones draw their own spot: on the shrubs' channels every stone sat
      // under one of the pocket's first twelve crowns, a grey pad beneath it.
      const spot = rocks ? 40 : 0;
      const a = treeSeed(seed, 21 + spot) * Math.PI * 2;
      const radius = Math.sqrt(treeSeed(seed, 22 + spot));
      const x = cx + Math.cos(a) * radius * rx;
      const z = cz + Math.sin(a) * radius * rz;
      const width = rocks ? 0.6 + treeSeed(seed, 23) * 1.5 : 1.5 + treeSeed(seed, 23) * 2.7;
      const height = rocks ? 0.22 + treeSeed(seed, 24) * 0.45 : 0.55 + treeSeed(seed, 24) * 0.9;
      const depth = width * (0.65 + treeSeed(seed, 25) * 0.35);
      const ground = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
      // Sink the crown foot by the local slope drop, so the downhill leaves do
      // not hover. Sample the enclosing circle, independent of crown rotation.
      const footRadius = rocks
        ? MEADOW_STONE_GEOMETRY.boundingSphere!.radius * Math.max(width, depth)
        : Math.hypot(width, depth) / 2;
      const seated = Math.min(
        ground,
        ...Array.from({ length: 8 }, (_, j) => {
          const angle = (j * Math.PI) / 4;
          return (
            SITE_LAYOUT.datum.terrain +
            sampleTerrainGroundHeight(
              x + Math.cos(angle) * footRadius,
              z + Math.sin(angle) * footRadius,
              segments
            )
          );
        })
      );
      // Where the slope across the foot is steeper than the item is tall, the
      // seat above sinks it whole: a crown keeps under half its height above
      // its own centre, a stone's crest drops under the turf. Leave those out.
      const drop = ground - seated;
      if (drop > height * (rocks ? MEADOW_STONE_MAX_DROP : MEADOW_SHRUB_MAX_DROP)) return null;
      return {
        position: [x, seated + (rocks ? -height * 0.16 : height / 2), z] as const,
        scale: [width, height, depth] as const,
        angle: treeSeed(seed, 26) * Math.PI * 2,
        tint: 0.76 + treeSeed(seed, 27) * 0.24,
      };
    }).filter(
      (item): item is NonNullable<typeof item> =>
        item !== null &&
        meadowSiteClear(item.position[0], item.position[2], Math.max(item.scale[0], item.scale[2]))
    );
  });
}

const FRONT_POND_REALM_PATHS: readonly RealmPath[] = FRONT_POND_APPROACH.map((p) => ({
  start: [p.start[0], p.start[2]],
  end: [p.end[0], p.end[2]],
  width: p.width,
}));

/** Distance check against the lakeside gravel loop (`LAKE_LOOP_PATH` at (120, 120), rx 24.5, rz 19.5, width 2)
 * and the paved approach turn (`LAKE_APPROACH_TURN` at (120, 100), r 8, width 2.5). */
export function onLakesideWalk(x: number, z: number, margin = 0): boolean {
  const dx = x - 120;
  const dz = z - 120;
  const r = Math.hypot(dx / 24.5, dz / 19.5);
  if (r > 1e-4) {
    const radialDist = Math.abs(1 - 1 / r) * Math.hypot(dx, dz);
    if (radialDist <= 1.15 + margin) return true;
  }
  const tdx = x - 120;
  const tdz = z - 100;
  const angle = Math.atan2(tdz, tdx);
  if (angle >= -Math.PI / 2 - 0.16 && angle <= 0.28) {
    if (Math.abs(Math.hypot(tdx, tdz) - 8) <= 1.35 + margin) return true;
  }
  return false;
}

/**
 * Whether world (x, z) stays clear of concrete perimeter kerbs, station
 * aprons, car-park kerbs, paved footpaths, public-realm patches, lakeside
 * walks, railway road tarmac, bus turnaround, and tended cottage/allotment
 * plots by `margin` metres.
 */
export function publicRealmHardstandClear(x: number, z: number, margin = 0.65): boolean {
  if (inPerimeterKerbFootprint(x, z, margin + 0.1)) return false;
  if (onRailwayRoad(x, z, Math.max(0.9, margin + 0.25))) return false;
  if (onLakesideWalk(x, z, margin)) return false;
  if (
    PERIMETER_KERB_CROSSINGS.some((p) => inRealmPath(x, z, p, margin + 0.05)) ||
    WORLD_REALM_PATHS.some((p) => inRealmPath(x, z, p, margin)) ||
    WORLD_REALM_PATCHES.some((p) => inRealmPatch(x, z, p, margin)) ||
    FRONT_POND_REALM_PATHS.some((p) => inRealmPath(x, z, p, margin))
  ) {
    return false;
  }
  // Riverside station forecourt, platforms, ramps and visitor car-park kerbs.
  const { forecourt, platform1, platform2, rampLength } = RAILWAY_STATION;
  if (
    x >= forecourt.minX - margin - 0.3 &&
    x <= platform2.maxX + margin + 0.5 &&
    z >= Math.min(forecourt.minZ, platform1.minZ - rampLength) - margin - 0.5 &&
    z <= Math.max(forecourt.maxZ, platform1.maxZ + rampLength) + margin + 0.5
  ) {
    return false;
  }
  if (
    x >= 107.5 - margin - 0.6 &&
    x <= 132.5 + margin + 0.6 &&
    z >= 40 - margin - 0.6 &&
    z <= 60 + margin + 0.6
  ) {
    return false;
  }
  if (
    Math.hypot(x - BUS_TURNAROUND.centre[0], z - BUS_TURNAROUND.centre[1]) <=
      BUS_TURNAROUND.apronRadius + margin + 0.1 ||
    (Math.abs(x - BUS_SHELTER_SITE.position[0]) <= 2.3 + margin &&
      Math.abs(z - BUS_SHELTER_SITE.position[2]) <= 2.3 + margin)
  ) {
    return false;
  }
  const village = SITE_LAYOUT.landmarks.village;
  const cosine = Math.cos(village.rotation[1]);
  const sine = Math.sin(village.rotation[1]);
  const dx = x - village.position[0];
  const dz = z - village.position[2];
  const lx = (dx * cosine - dz * sine) / village.scale;
  const lz = (dx * sine + dz * cosine) / village.scale;
  if (
    VILLAGE_REALM_PATHS.some((p) => inRealmPath(lx, lz, p, margin)) ||
    VILLAGE_REALM_PATCHES.some((p) => inRealmPatch(lx, lz, p, margin))
  ) {
    return false;
  }
  const farm = SITE_LAYOUT.landmarks.farm;
  // Cultivated ground and turning clearance for both harvesters. Leave
  // the apple trees in the orchard between them.
  if (
    Math.abs(x - farm.position[0] - 0.75) <= 16.75 + margin &&
    (Math.abs(z - farm.position[2] - 42.4) <= 13.5 + margin ||
      Math.abs(z - farm.position[2] - 94.4) <= 13.5 + margin)
  )
    return false;
  if (
    FARM_REALM_PATHS.some((p) => inRealmPath(farm.position[0] - x, farm.position[2] - z, p, margin))
  ) {
    return false;
  }
  return [...VILLAGE_GARDEN_FOOTPRINTS, VILLAGE_ALLOTMENT].every(
    (plot) =>
      Math.abs(lx - plot.x) > plot.halfX + Math.max(0.35, margin - 0.15) ||
      Math.abs(lz - plot.z) > plot.halfZ + Math.max(0.35, margin - 0.15)
  );
}

/** Rough margins follow existing boundaries, with open meadows left quiet.
 * Reuse the tuft atlas and wind program; one draw, zero shadow casters.
 * Working if both terrain grids seat the blades and hardstands stay clear.
 */
export function landscapeGrassSpec(segments: number, density: number): ClutterSpec {
  const attractors: Point[] = LANDSCAPE_HEDGES.flatMap(({ start, end }) => {
    const steps = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 3);
    return Array.from(
      { length: steps },
      (_, i) =>
        [
          start[0] + ((end[0] - start[0]) * (i + 0.5)) / steps,
          start[1] + ((end[1] - start[1]) * (i + 0.5)) / steps,
        ] as const
    );
  });
  for (const [x, z, rx, rz] of MEADOW_POCKET_SPECS)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399963;
      const r = Math.sqrt((i + 1) / 14);
      attractors.push([x + Math.cos(a) * rx * r, z + Math.sin(a) * rz * r]);
    }
  const lakeRx = LAKE_BASIN.radiusX + 2.5;
  const lakeRz = LAKE_BASIN.radiusZ + 2.5;
  return {
    count: 3000,
    density,
    bounds: { minX: -247, maxX: 230, minZ: -115, maxZ: 192 },
    attractors,
    // Only attractor clusters, no uniform confetti across the mown centre.
    openExclude: [{ x: 0, z: 0, halfX: 500, halfZ: 500 }],
    accepts: (x, z) =>
      meadowSiteClear(x, z, 0.6) &&
      publicRealmHardstandClear(x, z, 0.65) &&
      !onCornGround(x, z) &&
      // finStreets: the grass at a hedge's foot stays off the road and its flags.
      (!STREETS_PAVED || fromRoads(x, z, villageRoads) > 3.3) &&
      ((x - LAKE_BASIN.x) / lakeRx) ** 2 + ((z - LAKE_BASIN.z) / lakeRz) ** 2 >= 1 &&
      sampleLakeBasinHeight(x, z) === undefined &&
      sampleLakeBankHeight(x, z) === undefined &&
      COTTAGE_GARDENS.every(([cx, cz]) => {
        const [gx, , gz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [
          cx - Math.sign(cx) * 8,
          0,
          cz,
        ]);
        return Math.abs(x - gx) > 3 || Math.abs(z - gz) > 2.2;
      }),
    groundHeight: (x, z) =>
      SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments) - 0.025,
    cullDistance: 95,
  };
}

/** One low-poly outcrop, softened by unequal erosion and mineral facets.
 * No extra instances, maps or shader. Working if the same bounded stone draw
 * carries irregular silhouettes and upward weathering under ordinary light.
 */
function meadowStoneGeometry() {
  const geometry = new THREE.DodecahedronGeometry(0.6, 0);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    p.setXYZ(
      i,
      x * (0.94 + 0.07 * Math.sin(z * 4 + y * 2)),
      y * (0.88 + 0.08 * Math.cos(x * 5 - z * 3)),
      z * (0.91 + 0.08 * Math.sin(x * 3 - y * 4))
    );
  }
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const colours = new Float32Array(p.count * 3);
  const mineral = new THREE.Color('#92917c');
  const lichen = new THREE.Color('#868d69');
  const colour = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const tone = 0.91 + 0.14 * (0.5 + 0.5 * Math.sin(x * 19 + z * 31 + y * 13));
    const exposed = Math.max(0, normals.getY(i)) * Math.max(0, y + 0.1);
    colour.copy(mineral).lerp(lichen, Math.min(0.45, exposed)).multiplyScalar(tone);
    for (let j = 0; j < 3; j++) colour.toArray(colours, (i + j) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export const MEADOW_STONE_GEOMETRY = meadowStoneGeometry();
const MEADOW_STONE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.98,
  }),
  'masonry',
  { lichen: 0.14, weatherWet: true }
);

/** All garden and field leaves share one instanced draw and the existing atlas.
 * Working if their roots follow both terrain tiers and every gate stays open.
 */
export function LandscapeDressing() {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const density = useVegetationDensity();
  const branching = useArtSwitch('E2');
  const wideWheat = useArtSwitch('E7');
  const seasons = useArtSwitch('E17');
  const gardens = useArtSwitch('E3');
  const grass = useMemo(
    () => landscapeGrassSpec(getTerrainGridSegments(quality), density),
    [quality, density]
  );
  const crowns = useMemo(
    () => [
      ...landscapeCrownTransforms(getTerrainGridSegments(quality)),
      ...meadowTransforms(getTerrainGridSegments(quality)),
    ],
    [quality]
  );
  const stones = useMemo(() => meadowTransforms(getTerrainGridSegments(quality), true), [quality]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  const woodsRef = useRef<THREE.Group>(null);
  // `folWoods` (visual term): the tunnel-hill woods and lake conifers on or off.
  useLayoutEffect(
    () =>
      onVisualTerm('folWoods', (value) => {
        if (woodsRef.current) woodsRef.current.visible = value > 0.5;
      }),
    []
  );
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const color = new THREE.Color();
    for (const [target, instances] of [
      [mesh, crowns],
      [stoneRef.current, stones],
    ] as const) {
      if (!target) continue;
      instances.forEach((crown, i) => {
        target.setMatrixAt(
          i,
          matrix.compose(
            p.fromArray(crown.position),
            q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, crown.angle),
            s.fromArray(crown.scale)
          )
        );
        target.setColorAt(i, color.setRGB(crown.tint, crown.tint, crown.tint));
      });
      target.instanceMatrix.needsUpdate = true;
      if (target.instanceColor) target.instanceColor.needsUpdate = true;
      target.computeBoundingSphere();
    }
  }, [crowns, stones]);
  return (
    <>
      <group name="flora-tree-fields" ref={woodsRef}>
        {getFloraTreeFields().map((trees, index) => (
          <group key={index} name="flora-tree-field">
            <InstancedTreeField trees={trees} />
          </group>
        ))}
      </group>
      <GroundCover />
      <InstancedGrassClutter spec={grass} />
      <instancedMesh
        name="landscape-garden-field-hedges"
        ref={ref}
        args={[HEDGE_CROWN_GEOMETRY, BROADLEAF_MATERIAL, crowns.length]}
        customDepthMaterial={BROADLEAF_DEPTH}
        castShadow
        receiveShadow
      />
      <instancedMesh
        name="landscape-meadow-stone-outcrops"
        ref={stoneRef}
        args={[MEADOW_STONE_GEOMETRY, MEADOW_STONE_MATERIAL, stones.length]}
        receiveShadow
      />
      <ProcFloraDressing />
      {wideWheat && <WideWheat />}
      {branching && <ValleyTrees />}
      {branching && <CanalPlanting />}
      {gardens && <GardenPlants />}
      {seasons && <Seasons onGrass={publicRealmHardstandClear} />}
    </>
  );
}
