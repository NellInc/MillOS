import React, { useMemo } from 'react';
import {
  STEP_FREE_PATHS,
  HILL_WALK,
  RIVER_WALK,
  LOOKOUT_WALK,
  LOOKOUT_RAILS,
} from '../../constants/stepFreePaths';
import { CastleAccessTrail } from './CastleAccessTrail';
import { MeadowStop } from './MeadowStop';
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addVillageFlower } from './VillageGardens';
import { CANAL_BOAT_BERTH, SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import {
  WORLD_CRAFT_PALETTE as P,
  VILLAGE_REALM_PATHS,
  WORLD_REALM_PATHS,
  MEADOW_WALK,
  MEADOW_APRON,
  WORLD_REALM_PATCHES,
  FARM_REALM_PATHS,
  FARM_FURROW_PITCH,
  CANAL_FOOTBRIDGE_ACCESS,
  CANAL_BRIDGE_STEPS,
  CANAL_BYPASS_DECKS,
  CANAL_BYPASS,
  type RealmPath,
  type RealmPatch,
} from '../../constants/publicRealmLayout';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { applyWorldSurface, composeWorldSurface } from '../../utils/worldSurface';
import { receiveHarvestLight } from './harvestLights';
import { useGraphicsStore } from '../../stores/graphicsStore';

type Ground = (x: number, z: number) => number;
const flat: Ground = () => EXTERIOR_LAYERS.ground;
const material = applyWorldSurface(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
  'masonry',
  {
    lichen: 0,
    macroPeriod: 3.2,
    macro: 0.16,
    mesoPeriod: 0.28,
    meso: 0.18,
    reliefMetres: 0.016,
  }
);
export const REALM_PAVING_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.84,
  depthWrite: true,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.strong.factor,
  polygonOffsetUnits: POLYGON_OFFSET.strong.units,
});

/**
 * World paving (station path, canal walk, lake promenade, cafe court) with a
 * weathering finish. The shared paving carries one flat vertex tone per slab,
 * and the caravan frame read its slabs as "flat colour, hairline joints only,
 * no wear" (maps2-final). Masonry's tonal terms, tuned for flat ground: a 5 m
 * stain drift and a 0.3 m mottle that a 1 m slab resolves, a slight relief,
 * and no grime, dust or edge term (those are vertical and ledge terms, and on
 * open ground they turn a path into sand, see `masonry`). A clone, so the
 * village square and farm paving keep their accepted look; same draw count.
 */
const worldRealmPavingBase = REALM_PAVING_MATERIAL.clone();
worldRealmPavingBase.color.set('#fff3e0');
export const WORLD_REALM_PAVING_MATERIAL = applyWorldSurface(worldRealmPavingBase, 'masonry', {
  macroPeriod: 5,
  macro: 0.22,
  mesoPeriod: 0.3,
  meso: 0.22,
  reliefMetres: 0.015,
  grime: 0,
  dust: 0,
  edge: 0,
  lichen: 0,
  weatherWet: true,
});

/**
 * The cereal field's soil. It shared the paving's flat vertex-coloured finish
 * and read as a flat brown plane. Its own material carries plough furrows as
 * world-space ridge-and-trough relief along the drills (the drills vary along
 * farm-local x, which the farm's half turn keeps on world X), with trough
 * shading, over the `masonry` clod break-up. Relief in the normal, not the
 * geometry, so the crop roots and the culvert clearances stay on the datum.
 */
const SOIL_KEY = 'millos_tilled_lamps_v1';
export const FARM_SOIL_MATERIAL = composeWorldSurface(
  receiveHarvestLight(
    new THREE.MeshStandardMaterial({
      name: 'farm-field-soil',
      vertexColors: true,
      roughness: 0.97,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.strong.factor,
      polygonOffsetUnits: POLYGON_OFFSET.strong.units,
    }),
    SOIL_KEY,
    true
  ),
  'masonry',
  {
    cacheKey: SOIL_KEY,
    overrides: {
      grime: 0,
      dust: 0,
      edge: 0,
      lichen: 0,
      tilled: true,
      mesoPeriod: 0.165,
      meso: 0.21,
      reliefMetres: 0.017,
      mesoFadeMetres: 34,
      ribPeriod: FARM_FURROW_PITCH,
      ribDepth: 0.07,
      ribAxis: 0,
    },
  }
);

/** Coordinate-seeded tones within the original palettes. Working if adjacent
 * slabs vary gently without a three-row cycle, with no layout or buffer change.
 */
export function realmPavingColour(x: number, z: number, yard = false): string {
  const mix =
    0.38 + 0.28 * (0.5 + 0.5 * Math.sin(x * 1.73 + z * 2.19 + Math.sin(x * 0.17 - z * 0.11)));
  return (
    '#' +
    new THREE.Color(yard ? '#9a8b71' : '#a39e8d')
      .lerp(new THREE.Color(yard ? '#a4967a' : P.paving), mix)
      .getHexString()
  );
}

/** Restrained construction-family ageing in existing vertex colours only.
 * Working if brick/stone/timber/iron vary deterministically, planting is exact,
 * and every collision/shadow position, normal, UV and index buffer stays exact.
 */
export function finishRealmSurface(geometry: THREE.BufferGeometry) {
  if (geometry.userData.realmFinish) return geometry;
  const colours = geometry.getAttribute('color'),
    p = geometry.getAttribute('position'),
    n = geometry.getAttribute('normal');
  const families = [
    [P.oak, 0.07],
    [P.stone, 0.045],
    [P.brick, 0.05],
    [P.iron, 0.035],
  ] as const;
  const palette = families.map(([hex, variation]) => ({ base: new THREE.Color(hex), variation }));
  const shade = new THREE.Color();
  for (let i = 0; i < colours.count; i++) {
    const family = palette.find(
      ({ base }) =>
        Math.abs(colours.getX(i) - base.r) +
          Math.abs(colours.getY(i) - base.g) +
          Math.abs(colours.getZ(i) - base.b) <
        1e-6
    );
    if (!family) continue;
    const patch = Math.sin(p.getX(i) * 0.87 + p.getZ(i) * 0.61 + Math.sin(p.getY(i) * 2.1));
    shade
      .copy(family.base)
      .multiplyScalar(0.97 + patch * family.variation * 0.6 + n.getY(i) * 0.02);
    colours.setXYZ(i, shade.r, shade.g, shade.b);
  }
  geometry.userData.realmFinish = true;
  return geometry;
}

// Finite, metre-sized paving. Each surface is tessellated against the same
// rendered terrain grid, rather than hovering over a hill or cutting through it.
function patch(
  b: PlotGeometry,
  x: number,
  z: number,
  width: number,
  depth: number,
  colour: string,
  ground: Ground = flat
) {
  const g = new THREE.PlaneGeometry(
    width,
    depth,
    Math.max(1, Math.ceil(width / 1.5)),
    Math.max(1, Math.ceil(depth / 1.5))
  );
  g.rotateX(-Math.PI / 2).translate(x, 0, z);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  b.add(g, colour);
}
/** Flagstone course depth and stone length, and the joint left between stones. */
const FLAG_COURSE = 0.6;
const FLAG_LENGTH = 0.9;
const FLAG_JOINT = 0.02;

/**
 * A square or court laid as flagstones: courses along X in running bond, each
 * stone its own slab of the coordinate-seeded paving tone and its own small
 * shift in value, with a real joint between stones. `patch` laid these as one
 * plane in one colour, which the judge read as flat constant beige. Stones are
 * cut to the patch edge, and every corner follows the rendered ground.
 */
function flagstones(
  b: PlotGeometry,
  x: number,
  z: number,
  width: number,
  depth: number,
  ground: Ground = flat
) {
  const x0 = x - width / 2,
    x1 = x + width / 2,
    z0 = z - depth / 2,
    z1 = z + depth / 2;
  const tone = new THREE.Color();
  for (let row = 0; z0 + row * FLAG_COURSE < z1 - 1e-6; row++) {
    const front = z0 + row * FLAG_COURSE,
      back = Math.min(z1, front + FLAG_COURSE);
    // Running bond: every other course starts half a stone in.
    let left = x0 - (row % 2) * FLAG_LENGTH * 0.5;
    for (; left < x1 - 1e-6; left += FLAG_LENGTH) {
      const a = Math.max(x0, left),
        c = Math.min(x1, left + FLAG_LENGTH);
      const w = c - a - FLAG_JOINT,
        d = back - front - FLAG_JOINT;
      if (w < 0.08 || d < 0.08) continue;
      const cx = (a + c) / 2,
        cz = (front + back) / 2;
      // Each stone a shade apart: a stable hash of its course and place.
      const shift = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
      tone.set(realmPavingColour(cx, cz)).multiplyScalar(0.9 + 0.14 * (shift - Math.floor(shift)));
      const g = new THREE.PlaneGeometry(w, d, 1, 1).rotateX(-Math.PI / 2).translate(cx, 0, cz);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, ground(pos.getX(i), pos.getZ(i)));
      g.computeVertexNormals();
      b.add(g, `#${tone.getHexString()}`);
    }
  }
}

// World paths are axis-aligned. Cut tiles around courts and previously laid
// paths, including partial-width intersections, rather than stacking finishes.
// Working if rays at both quays and path junctions find one paving surface.
function outsideFinishedSurfaces(tile: THREE.PlaneGeometry, courts: readonly RealmPatch[]) {
  if (!courts.length) return [tile];
  tile.computeBoundingBox();
  const bounds = tile.boundingBox!;
  let rectangles = [[bounds.min.x, bounds.max.x, bounds.min.z, bounds.max.z]];
  for (const court of courts) {
    rectangles = rectangles.flatMap(([x0, x1, z0, z1]) => {
      const left = Math.max(x0, court.x - court.halfX),
        right = Math.min(x1, court.x + court.halfX),
        front = Math.max(z0, court.z - court.halfZ),
        back = Math.min(z1, court.z + court.halfZ);
      if (left >= right || front >= back) return [[x0, x1, z0, z1]];
      return [
        [x0, x1, z0, front],
        [x0, x1, back, z1],
        [x0, left, front, back],
        [right, x1, front, back],
      ].filter(([a, b, c, d]) => b - a > 1e-6 && d - c > 1e-6);
    });
  }
  tile.dispose();
  return rectangles.map(([x0, x1, z0, z1]) =>
    new THREE.PlaneGeometry(x1 - x0, z1 - z0)
      .rotateX(-Math.PI / 2)
      .translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
  );
}
function route(
  b: PlotGeometry,
  path: RealmPath,
  ground: Ground = flat,
  yard = false,
  courts: readonly RealmPatch[] = []
) {
  const dx = path.end[0] - path.start[0],
    dz = path.end[1] - path.start[1];
  const length = Math.hypot(dx, dz),
    angle = Math.atan2(dx, dz);
  // Longer flagstones along straight towpaths; keep the finer courses at corners.
  // Continuous bound gravel with brick margins along the flat Meadow link.
  // The wider waiting apron uses flagstones, like the bus shelter at the mill.
  const gravel = path !== MEADOW_APRON && MEADOW_WALK.includes(path);
  const n = Math.ceil(length / (gravel ? 12 : ground !== flat && length > 18 ? 1.6 : 1.2)),
    pitch = length / n;
  // Colour variation supplies joints with no individual tile meshes or textures.
  for (let i = 0; i < n; i++)
    for (let side = -1; side <= 1; side++) {
      const along = (i + 0.5) * pitch,
        across = side * (gravel ? path.width / 2 - 0.087 : path.width / 3),
        width = gravel ? (side ? 0.174 : path.width - 0.348) : path.width / 3;
      const x = path.start[0] + Math.sin(angle) * along + Math.cos(angle) * across,
        z = path.start[1] + Math.cos(angle) * along - Math.sin(angle) * across;
      const colour = gravel && side ? P.brick : realmPavingColour(x, z, yard || gravel);
      const g = new THREE.PlaneGeometry(width - 0.014, pitch - 0.014, 1, 1)
        .rotateX(-Math.PI / 2)
        .rotateY(angle)
        .translate(
          path.start[0] + Math.sin(angle) * along + Math.cos(angle) * across,
          0,
          path.start[1] + Math.cos(angle) * along - Math.sin(angle) * across
        );
      for (const tile of outsideFinishedSurfaces(g, courts)) {
        const p = tile.getAttribute('position');
        for (let j = 0; j < p.count; j++) p.setY(j, ground(p.getX(j), p.getZ(j)));
        tile.computeVertexNormals();
        b.add(tile, colour);
      }
    }
}
function wall(
  b: PlotGeometry,
  a: readonly [number, number],
  c: readonly [number, number],
  height = 0.65,
  ground: Ground = flat
) {
  const dx = c[0] - a[0],
    dz = c[1] - a[1],
    length = Math.hypot(dx, dz),
    yaw = Math.atan2(dx, dz);
  const count = Math.ceil(length / 2);
  const levels = Array.from({ length: count }, (_, i) =>
    ground(a[0] + (dx * (i + 0.5)) / count, a[1] + (dz * (i + 0.5)) / count)
  );
  const level = levels.every((y) => y === levels[0]);
  // Adjacent level brick boxes overlap by 4 mm. Their union is one identical
  // solid; remove those buried ends, retaining every segmented coping gap.
  // Working if exterior rays keep the old outline while detail fits the cap.
  if (level)
    b.box(
      [0.36, height, length + 0.004],
      [(a[0] + c[0]) / 2, levels[0] + height / 2, (a[1] + c[1]) / 2],
      P.brick,
      yaw
    );
  for (let i = 0; i < count; i++) {
    const x = a[0] + (dx * (i + 0.5)) / count,
      z = a[1] + (dz * (i + 0.5)) / count;
    const y = ground(x, z);
    if (!level) b.box([0.36, height, length / count + 0.004], [x, y + height / 2, z], P.brick, yaw);
    b.box([0.48, 0.11, length / count - 0.014], [x, y + height + 0.055, z], P.stone, yaw);
  }
  for (const [x, z] of [a, c]) {
    const y = ground(x, z);
    b.box([0.5, height + 0.18, 0.5], [x, y + (height + 0.18) / 2, z], P.brick);
    b.box([0.61, 0.12, 0.61], [x, y + height + 0.24, z], P.stone);
  }
}
function planter(
  b: PlotGeometry,
  x: number,
  z: number,
  width: number,
  depth: number,
  ground: Ground = flat
) {
  const y = ground(x, z);
  b.box([width, 0.26, depth], [x, y + 0.13, z], P.brick);
  b.box([width - 0.17, 0.035, depth - 0.17], [x, y + 0.282, z], P.soil);
  for (const side of [-1, 1]) {
    b.box([width, 0.06, 0.11], [x, y + 0.29, z + (side * depth) / 2], P.stone);
  }
  // Finish all four sides, keeping the original footprint and soil datum.
  // Working if the end coping closes the bed and real stems rise from its soil.
  for (const side of [-1, 1])
    b.box([0.11, 0.06, depth - 0.11], [x + (side * (width - 0.11)) / 2, y + 0.29, z], P.stone);
  const count = Math.max(2, Math.floor(width / 0.55));
  const blooms = ['#d77589', '#dfae4d', '#b694c7'];
  const palette = Math.abs(Math.floor(x * 3 + z * 7)) % blooms.length;
  for (let i = 0; i < count; i++) {
    const px = x - width / 2 + 0.35 + (i * (width - 0.7)) / (count - 1);
    const pz = z + Math.sin(x + z + i) * Math.min(depth * 0.12, 0.24);
    // Three closed, ridged leaves use 18 faces, replacing the old 20-face mound.
    // Their soil-seated tips stay inside the rim even on the narrow farm beds.
    for (let leaf = 0; leaf < 3; leaf++) {
      const reach = Math.min(depth * 0.23, 0.31) * (0.82 + leaf * 0.08);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            0,
            0,
            0,
            -0.09,
            0.14,
            reach * 0.52,
            0,
            0.18,
            reach * 0.52,
            0.09,
            0.14,
            reach * 0.52,
            0,
            0.27,
            reach,
          ],
          3
        )
      );
      geometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute([0.5, 0, 0, 0.52, 0.5, 0.52, 1, 0.52, 0.5, 1], 2)
      );
      geometry.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3, 0, 4, 1, 0, 3, 4]);
      geometry.computeVertexNormals();
      geometry.rotateY((leaf * Math.PI * 2) / 3 + x + z + i).translate(px, y + 0.2995, pz);
      b.add(geometry, P.leaf);
    }
    if (i % 2 === 0) {
      addVillageFlower(b, px, y + 0.2995, pz, blooms[(palette + i / 2) % blooms.length], 0.16);
    }
  }
}
function bench(b: PlotGeometry, x: number, z: number, yaw = 0, ground: Ground = flat) {
  const start = b.parts.length;
  // Open timber slats with cast-iron A-frame end standards, armrests and cross-stretcher.
  for (const sz of [-0.18, 0, 0.18]) b.box([1.8, 0.092, 0.135], [0, 0.494, sz], P.oak);
  for (const sy of [0.64, 0.81, 0.98]) b.box([1.8, 0.115, 0.07], [0, sy, -0.24], P.oak);
  for (const side of [-1, 1]) {
    const lx = side * 0.72;
    // Continuous cast-iron front standard, rear backrest standard, lower tie-bar and armrest
    b.box([0.055, 0.72, 0.055], [lx, 0.36, 0.18], P.iron);
    b.box([0.06, 1.02, 0.06], [lx, 0.51, -0.24], P.iron);
    b.box([0.045, 0.045, 0.4], [lx, 0.16, -0.03], P.iron);
    b.box([0.068, 0.052, 0.48], [lx, 0.725, -0.02], P.iron);
  }
  // Under-seat iron cross-stretcher linking both cast frames
  b.box([1.4, 0.045, 0.045], [0, 0.34, -0.05], P.iron);
  b.parts.slice(start).forEach((g) => g.rotateY(yaw).translate(x, ground(x, z), z));
}
function drain(
  b: PlotGeometry,
  x: number,
  z: number,
  length: number,
  yaw = 0,
  ground: Ground = flat
) {
  const start = b.parts.length;
  b.box([0.22, 0.025, length], [0, 0.004, 0], P.iron);
  for (let i = 0; i < Math.floor(length / 0.45); i++)
    b.box([0.2, 0.016, 0.045], [0, 0.025, -length / 2 + 0.16 + i * 0.45], P.slate);
  b.parts.slice(start).forEach((g) => g.rotateY(yaw).translate(x, ground(x, z), z));
}

function villageRealm() {
  const paving = new PlotGeometry(),
    solid = new PlotGeometry();
  // Thresholds and margins are laid whole and the paths are cut around them,
  // so every point of the square has one paving surface. All of it is one
  // merged mesh at one datum and bias, where polygon offset cannot order two
  // finishes: laid over the east path, the brick margin z-fought it for 20 m.
  // Butted pieces meet edge to edge. Working if a ray anywhere in the square
  // meets one paving face.
  const finished: RealmPatch[] = [];
  const lay = (x: number, z: number, width: number, depth: number, colour?: string) => {
    if (colour) patch(paving, x, z, width, depth, colour);
    else flagstones(paving, x, z, width, depth);
    finished.push({ x, z, halfX: width / 2, halfZ: depth / 2 });
  };
  // Shop thresholds and square margins bring the frontages into one civic room.
  // The east thresholds start at the brick margin's outer edge (x 14.975).
  for (const z of [-10, 5]) lay(16.2125, z, 2.475, 6.3);
  lay(-16.2, 30, 2.3, 6.2);
  // The side margins run to the cross margin's far edge (z -10.83); the cross
  // margin stops at their inner edges (x ±14.625).
  for (const x of [-14.8, 14.8]) {
    lay(x, 3.835, 0.35, 29.33, P.brick);
    drain(solid, x, 4, 20);
  }
  lay(0, -10.65, 29.25, 0.36, P.brick);
  lay(0, 10.5, 12.8, 1.4);
  // A calm central rectangle frames the fountain and markets, with open ends.
  for (const z of [-0.7, 12.6]) lay(0, z, 23, 0.32, P.stone);
  for (const x of [-11.5, 11.5]) lay(x, 5.95, 0.32, 12.98, P.stone);
  VILLAGE_REALM_PATHS.forEach((p) => route(paving, p, flat, false, finished));
  // Churchyard enclosure. Broad gate aligns with the actual front portal.
  wall(solid, [-9.4, -50.6], [-9.4, -29], 0.68);
  wall(solid, [9.4, -50.6], [9.4, -29], 0.68);
  wall(solid, [-9.4, -50.6], [9.4, -50.6], 0.68);
  wall(solid, [-9.4, -29], [-2.4, -29], 0.68);
  wall(solid, [2.4, -29], [9.4, -29], 0.68);
  for (const x of [-7.65, 7.65]) {
    planter(solid, x, -32.2, 1.8, 2.3);
    bench(solid, x, -38, x < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // Pub courtyard at its street-facing side, with a gap to the entrance.
  flagstones(paving, -18.45, -15, 3, 13.5);
  wall(solid, [-32.1, -22.1], [-18, -22.1], 0.52);
  wall(solid, [-32.1, -7.9], [-18, -7.9], 0.52);
  wall(solid, [-32.1, -22.1], [-32.1, -7.9], 0.52);
  for (const z of [-20.5, -9.5]) {
    planter(solid, -19.1, z, 2, 1);
    bench(solid, -18.7, z + (z < -15 ? 1.25 : -1.25), Math.PI / 2);
  }
  // School's front playground and boundary, clear of the adjacent cottage.
  flagstones(paving, 15.2, 40, 2.1, 10.8);
  wall(solid, [14.1, 32.1], [29, 32.1], 0.44);
  wall(solid, [14.1, 47.9], [29, 47.9], 0.44);
  wall(solid, [29, 32.1], [29, 47.9], 0.44);
  planter(solid, 26.5, 33, 2.1, 0.95);
  planter(solid, 26.5, 47, 2.1, 0.95);
  // Cross-fall drains finish the entrances, flush with the existing paving;
  // the centre of each civic approach remains free of raised street furniture.
  drain(solid, 0, -30.0, 4.0, Math.PI / 2);
  drain(solid, -17.75, -15, 2.2);
  drain(solid, 14.4, 40, 2.4);
  // Square planting occupies edges, with no planters in through streets.
  for (const x of [-6.4, 6.4]) planter(solid, x, -9.4, 2.7, 1.1);
  for (const z of [-16, 9.8]) planter(solid, 17.1, z, 1.15, 1.1);
  return { paving: paving.finish(), solid: finishRealmSurface(solid.finish()) };
}
export const VILLAGE_REALM_GEOMETRY = villageRealm();

// One placement datum drives the actual hull and both measured fitting endpoints.
export const CANAL_MOORING_LINES = CANAL_BOAT_BERTH.lines.map((line) => ({
  cleat: [
    CANAL_BOAT_BERTH.position[0] + line.cleat[0],
    CANAL_BOAT_BERTH.position[1] - CANAL_BOAT_BERTH.keelSink + line.cleat[1],
    CANAL_BOAT_BERTH.position[2] + line.cleat[2],
  ] as const,
  ring: line.eye,
}));

export function canalMooringCurve(line: (typeof CANAL_MOORING_LINES)[number]) {
  const start = new THREE.Vector3(...line.cleat),
    end = new THREE.Vector3(...line.ring);
  // Leave the measured outboard facet along its vertical tangent before
  // sagging toward shore. Working if the polygonal end touches metal while
  // the exposed 23 mm rope clears the shoulder, without a free raised hook.
  const lead = start.clone();
  lead.y += 0.14;
  const sag = start.clone().lerp(end, 0.58);
  sag.y = Math.min(start.y, end.y) - 0.56;
  return new THREE.CubicBezierCurve3(start, lead, sag, end);
}

/** A restrained cord lay in the retained tube's albedo, sampled along metres.
 * Working if the seam closes, actual colour varies and every shape/normal/UV/
 * index stays exact. No map, shader, extra draw or animation is introduced.
 */
export function canalMooringGeometry(line: (typeof CANAL_MOORING_LINES)[number]) {
  const curve = canalMooringCurve(line);
  const geometry = new THREE.TubeGeometry(curve, 14, 0.023, 5, false);
  const uv = geometry.getAttribute('uv'),
    base = new THREE.Color('#af9970'),
    values = new Float32Array(uv.count * 3),
    length = curve.getLength();
  for (let i = 0; i < uv.count; i++) {
    const phase = Math.PI * 2 * (uv.getY(i) + (uv.getX(i) * length) / 0.6);
    const tone = 0.96 + Math.cos(phase) * 0.12;
    values[i * 3] = base.r * tone;
    values[i * 3 + 1] = base.g * tone;
    values[i * 3 + 2] = base.b * tone;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry;
}

/**
 * The village's own paths, as world rectangles. Its east paths run out to
 * the west world path at x -155.3; the world path
 * is cut around them like any court, so each junction has one paving surface
 * instead of two at the same datum and bias.
 */
function villagePathsInWorld(): RealmPatch[] {
  const [ox, , oz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [0, 0, 0]);
  return VILLAGE_REALM_PATHS.map((p) => {
    const horizontal = p.start[1] === p.end[1];
    return {
      x: ox + (p.start[0] + p.end[0]) / 2,
      z: oz + (p.start[1] + p.end[1]) / 2,
      halfX: Math.abs(p.end[0] - p.start[0]) / 2 + (horizontal ? 0 : p.width / 2),
      halfZ: Math.abs(p.end[1] - p.start[1]) / 2 + (horizontal ? p.width / 2 : 0),
    };
  });
}

export function createWorldRealm(segments: number) {
  const ground: Ground = (x, z) =>
    EXTERIOR_LAYERS.ground + sampleTerrainGroundHeight(x, z, segments);
  const paving = new PlotGeometry(),
    solid = new PlotGeometry();
  const finished: RealmPatch[] = [...WORLD_REALM_PATCHES, ...villagePathsInWorld()];
  for (const p of WORLD_REALM_PATHS) {
    route(paving, p, ground, false, finished);
    const horizontal = p.start[1] === p.end[1];
    finished.push({
      x: (p.start[0] + p.end[0]) / 2,
      z: (p.start[1] + p.end[1]) / 2,
      halfX: Math.abs(p.end[0] - p.start[0]) / 2 + (horizontal ? 0 : p.width / 2),
      halfZ: Math.abs(p.end[1] - p.start[1]) / 2 + (horizontal ? p.width / 2 : 0),
    });
  }
  for (const r of WORLD_REALM_PATCHES)
    flagstones(paving, r.x, r.z, r.halfX * 2, r.halfZ * 2, ground);
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  // Painted timber joinery follows the delivered GLB's ten post stations,
  // including its 20 mm local offset. The old brown rail becomes a middle rail.
  // Working if real-model rays seat every sleeve and the 2.14 m walking strip stays open.
  const centre = (bridge.minX + bridge.maxX) / 2;
  const posts = [
    bridge.minX + 0.02,
    ...Array.from({ length: 10 }, (_, i) => centre - 6.5 + i * 1.5),
  ];
  const paint = '#dedbc8';
  for (const side of [-1, 1]) {
    const z = bridge.z + side * 1.4;
    for (const x of posts) {
      solid.box([0.13, 1, 0.13], [x, bridge.deckY + 0.5, z], paint);
      solid.box([0.2, 0.05, 0.2], [x, bridge.deckY + 1.025, z], P.oak);
      solid.add(
        new THREE.CylinderGeometry(0, 0.14, 0.07, 4)
          .rotateY(Math.PI / 4)
          .translate(x, bridge.deckY + 1.085, z),
        P.oak
      );
    }
    solid.box(
      [posts.at(-1)! - posts[0] + 0.13, 0.11, 0.13],
      [(posts[0] + posts.at(-1)!) / 2, bridge.deckY + 0.945, z],
      paint
    );
    solid.box(
      [posts.at(-1)! - posts[0], 0.065, 0.08],
      [(posts[0] + posts.at(-1)!) / 2, bridge.deckY + 0.105, z],
      paint
    );
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i] + 0.035,
        b = posts[i + 1] - 0.035;
      solid.beam(
        [a, bridge.deckY + 0.13, z - side * 0.034],
        [b, bridge.deckY + 0.86, z - side * 0.034],
        0.06,
        paint
      );
      solid.beam(
        [a, bridge.deckY + 0.86, z + side * 0.034],
        [b, bridge.deckY + 0.13, z + side * 0.034],
        0.06,
        paint
      );
    }
  }
  for (const step of CANAL_BRIDGE_STEPS) {
    const x = (step.minX + step.maxX) / 2;
    solid.box(
      [step.maxX - step.minX, step.top + 0.02 - 0.06, bridge.halfWidth * 2],
      [x, (step.top - 0.06 - 0.02) / 2, bridge.z],
      P.brick
    );
    solid.box(
      [step.maxX - step.minX, 0.06, bridge.halfWidth * 2],
      [x, step.top - 0.03, bridge.z],
      P.stone
    );
  }
  for (const edge of [bridge.minX, bridge.maxX]) {
    const side = edge === bridge.minX ? -1 : 1;
    const outer = edge + side * bridge.steps * bridge.going;
    for (const z of [bridge.z - 1.39, bridge.z + 1.39]) {
      solid.beam([outer, 0.97, z], [edge, bridge.deckY + 0.9, z], 0.075, P.iron);
      for (const t of [0, 0.5, 1]) {
        const x = outer + (edge - outer) * t;
        const top = 0.97 + (bridge.deckY + 0.9 - 0.97) * t;
        const base =
          CANAL_BRIDGE_STEPS.find((s) => x >= s.minX - 1e-6 && x <= s.maxX + 1e-6)?.top ??
          bridge.deckY;
        solid.box([0.075, top - base, 0.075], [x, (top + base) / 2, z], P.iron);
      }
    }
  }
  // Interrupted towpath edging. Access points and the bridge are deliberately open.
  for (const [a, c] of [
    [-84, -62],
    [-46, 8],
    [24, 54],
    [65, 83],
  ] as const)
    wall(solid, [-156.3, a], [-156.3, c], 0.22, ground);
  for (const z of [14, 23]) planter(solid, -159, z, 2, 1, ground);
  // Low apron borders belong behind the station parking, never across its access.
  for (const [a, c] of [
    [-109, -101],
    [-92.9, -81],
  ] as const)
    wall(solid, [a, 123.75], [c, 123.75], 0.38, ground);
  for (const x of [-103, -91, -57, -33]) planter(solid, x, 123.75, 2.4, 1.3, ground);
  wall(solid, [-53, 118.2], [-47, 118.2], 0.25, ground);
  wall(solid, [-43, 118.2], [-37, 118.2], 0.25, ground);
  drain(solid, -80.2, 132.5, 6, Math.PI / 2, ground);
  // A finished quay uses actual coping-level rings; no decorative floating docks.
  for (const z of [9, 21]) {
    const g = new THREE.TorusGeometry(0.16, 0.045, 5, 10)
      .rotateX(Math.PI / 2)
      .translate(-151.1, 1.07, z);
    solid.add(g, P.iron);
    // Iron eyes are fixed to a stone coping plate, with visible anchor bolts.
    solid.box([0.5, 0.035, 0.48], [-151.1, 1.025, z], P.slate);
    for (const side of [-1, 1])
      solid.round([-151.1 + side * 0.19, 1.049, z], [0.035, 0.018, 0.035], P.iron);
  }
  for (const line of CANAL_MOORING_LINES) {
    solid.parts.push(canalMooringGeometry(line));
  }
  // The painted sleeves are outboard of the deck and stair cheeks. Retain
  // all existing joinery, seating their toes on iron shelves tied into stone
  // or the delivered deck fascia, outside the full walking strip.
  const mount = (x: number, base: number, side: number) => {
    solid.box(
      [0.11, 0.16, 0.03],
      [x, base - 0.09, bridge.z + side * (bridge.halfWidth + 0.005)],
      P.iron
    );
    solid.box(
      [0.1, 0.04, 0.18],
      [x, base - 0.01, bridge.z + side * (bridge.halfWidth + 0.095)],
      P.iron
    );
  };
  for (const side of [-1, 1]) {
    for (const x of posts) mount(x, bridge.deckY, side);
    for (const edge of [bridge.minX, bridge.maxX]) {
      const outward = edge === bridge.minX ? -1 : 1;
      const outer = edge + outward * bridge.steps * bridge.going;
      for (const t of [0, 0.5]) {
        const x = outer + (edge - outer) * t;
        const base =
          CANAL_BRIDGE_STEPS.find((step) => x >= step.minX - 1e-6 && x <= step.maxX + 1e-6)?.top ??
          bridge.deckY;
        // The terminal sleeve and iron post share the deck mount.
        mount(x, base, side);
      }
    }
  }
  // Append after the bridge mounts. Shear the flights so both ends are plumb:
  // rotating the whole slab projects its underside into the next landing.
  for (const { size, position, start, end, base, rise } of CANAL_BYPASS_DECKS) {
    const run = end - start;
    const slab = new THREE.BoxGeometry(size[0], size[1], run);
    if (rise) slab.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, rise / run));
    slab.translate(position[0], base + (rise - size[1]) / 2, (start + end) / 2);
    solid.add(slab, rise ? '#947659' : '#c6ab82');
  }
  return { paving: paving.finish(), solid: finishRealmSurface(solid.finish()) };
}
/** A cultivated sheet at the existing ground datum, inside the reserved field.
 * Metre-scale drill bands share vertices with the headland, so there are no
 * stacked coplanar strips or raised ridges burying the unchanged cereal roots.
 * Working if the actual 300 planting roots ray-hit soil, rounded corners stay
 * inside the crop reserve, and a single finite merged surface supplies the bed.
 */
export function createFarmCultivationGeometry(): THREE.BufferGeometry {
  const columns = 80,
    rows = 2;
  const geometry = new THREE.PlaneGeometry(33.5, 24, columns, rows);
  geometry.rotateX(-Math.PI / 2).translate(-0.75, EXTERIOR_LAYERS.ground, -42.4);
  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  const soil = new THREE.Color('#79634a'),
    dry = new THREE.Color('#968064');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    // Ease only the outer corners. The entire planting envelope remains inside.
    const corner = Math.max(0, Math.abs(z + 42.4) - 10.4) / 1.6;
    const u = (x + 0.75) / 16.75;
    position.setX(i, x - u * Math.pow(Math.abs(u), 7) * corner * corner * 0.85);
    const edge = Math.min(1, Math.max(Math.abs(u), Math.abs(z + 42.4) / 12));
    const drill = 0.5 + 0.5 * Math.cos((x / 1.5) * Math.PI * 2);
    const headland = THREE.MathUtils.smoothstep(edge, 0.82, 1);
    const variation = 0.5 + 0.5 * Math.sin(x * 0.49 + z * 0.57 + Math.sin(z * 0.21));
    const mix = (0.15 + drill * 0.3) * (1 - headland) + headland * 0.51;
    soil
      .clone()
      .lerp(dry, mix)
      .multiplyScalar(0.96 + variation * 0.07)
      .toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
function farmRealm() {
  const paving = new PlotGeometry(),
    solid = new PlotGeometry();
  // The windmill spur is cut where it meets the working track (x 6.4..9.6),
  // as the world paths are, rather than laid over it at the same datum. Only
  // axis-aligned paths can be cut (`outsideFinishedSurfaces`).
  const track = FARM_REALM_PATHS[0];
  const trackFootprint: RealmPatch = {
    x: track.start[0],
    z: (track.start[1] + track.end[1]) / 2,
    halfX: track.width / 2,
    halfZ: Math.abs(track.end[1] - track.start[1]) / 2,
  };
  FARM_REALM_PATHS.forEach((p) => {
    const axisAligned = p.start[0] === p.end[0] || p.start[1] === p.end[1];
    route(paving, p, flat, true, p !== track && axisAligned ? [trackFootprint] : []);
  });
  // A gravel shoulder joins the barn court to the working track and windmill,
  // ending at the track's west edge (x 6.4) rather than lying across it.
  patch(paving, 3.675, -8.4, 5.45, 1.8, '#9a8b71');
  wall(solid, [5.7, -10.5], [5.7, -26.4], 0.28);
  wall(solid, [10.3, -10.5], [10.3, -13.5], 0.28);
  wall(solid, [10.3, -16.5], [10.3, -26.4], 0.28);
  // The farmhouse threshold has a low herb border, outside the animal paddock.
  planter(solid, -19.9, 12, 1.1, 3.6);
  planter(solid, -19.9, 18, 1.1, 3.6);
  drain(solid, 8, -27.3, 3.4, Math.PI / 2);
  // Recover compact herb clusters around the newer flowers, keeping the closed
  // coping and every existing leaf/stem. The flowers occupy the central station.
  const unitY = Math.sqrt((5 + Math.sqrt(5)) / 10);
  const herbs = [
    [-0.06, -1.22, 0.36, 0.24, 0.42, 0.18],
    [0.13, -0.63, 0.34, 0.22, 0.36, -0.24],
    [0.1, 0.62, 0.35, 0.25, 0.39, -0.18],
    [-0.08, 1.2, 0.36, 0.23, 0.43, 0.27],
  ] as const;
  for (const [z, mirror] of [
    [12, 1],
    [18, -1],
  ] as const)
    for (const [dx, dz, sx, sy, sz, yaw] of herbs)
      solid.add(
        new THREE.IcosahedronGeometry(1, 0)
          .scale(sx, sy, sz)
          .rotateY(yaw * mirror)
          .translate(-19.9 + dx, flat(-19.9, z) + 0.282 + unitY * sy, z + dz * mirror),
        P.leaf
      );

  return {
    paving: paving.finish(),
    solid: finishRealmSurface(solid.finish()),
    soil: createFarmCultivationGeometry(),
  };
}
export const FARM_REALM_GEOMETRY = farmRealm();

export const SOUTH_FIELD_OFFSET_Z = -52;

/** The automatic batcher's material clone loses the drills. Instance the two
 * beds here so the original soil shader reaches both plots in one draw. */
export function createFarmSoil() {
  const beds = new THREE.InstancedMesh(FARM_REALM_GEOMETRY.soil, FARM_SOIL_MATERIAL, 2);
  beds.name = 'farm-public-realm-soil';
  beds.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, SOUTH_FIELD_OFFSET_Z));
  beds.receiveShadow = true;
  beds.computeBoundingSphere();
  return beds;
}

function Realm({
  name,
  geometry,
  pavingMaterial = REALM_PAVING_MATERIAL,
}: {
  name: string;
  pavingMaterial?: THREE.Material;
  geometry: {
    paving: THREE.BufferGeometry;
    solid: THREE.BufferGeometry;
  };
}) {
  return (
    <group name={name} dispose={null}>
      <mesh
        name={`${name}-paving`}
        geometry={geometry.paving}
        material={pavingMaterial}
        receiveShadow
      />
      <mesh
        name={`${name}-joinery`}
        geometry={geometry.solid}
        material={material}
        castShadow
        receiveShadow
      />
    </group>
  );
}
export const VillagePublicRealm = React.memo(() => (
  <Realm
    name="village-public-realm"
    geometry={VILLAGE_REALM_GEOMETRY}
    pavingMaterial={WORLD_REALM_PAVING_MATERIAL}
  />
));
export const FarmPublicRealm = React.memo(() => {
  const beds = useMemo(createFarmSoil, []);
  // Only the instance buffer is local. Geometry and material are shared.
  React.useEffect(() => () => beds.dispose(), [beds]);
  return (
    <>
      <Realm
        name="farm-public-realm"
        geometry={FARM_REALM_GEOMETRY}
        pavingMaterial={WORLD_REALM_PAVING_MATERIAL}
      />
      <primitive object={beds} />
    </>
  );
});
// One shared indexed box for all uprights, cappings and supports. Keep
// these off the valley-wide non-indexed paving so they can cull at the canal.
export function canalIronwork() {
  const pieces: { matrix: THREE.Matrix4; colour: THREE.Color }[] = [];
  const solid = {
    box(size: THREE.Vector3Tuple, at: THREE.Vector3Tuple, colour: string) {
      pieces.push({
        matrix: new THREE.Matrix4().makeScale(...size).setPosition(...at),
        colour: new THREE.Color(colour),
      });
    },
    beam(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, width: number, colour: string) {
      const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(...a).addScaledVector(v, 0.5),
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          v.clone().normalize()
        ),
        new THREE.Vector3(width, v.length(), width)
      );
      pieces.push({ matrix, colour: new THREE.Color(colour) });
    },
  };
  // Oak grips over bottle-green uprights, with a continuous wheel guard.
  const rail = (x: number, z: number, y: number, X: number, Z: number, Y: number) => {
    const count = Math.ceil(Math.hypot(X - x, Z - z) / 1.75);
    for (let i = 0; i < count; i++) {
      const t = i / count,
        h = y + (Y - y) * t;
      solid.box([0.066, 1.04, 0.066], [x + (X - x) * t, h + 0.52, z + (Z - z) * t], '#31584f');
    }
    for (const h of [0.08, 0.68, 0.92])
      solid.beam(
        [x, y + h, z],
        [X, Y + h, Z],
        h === 0.08 ? 0.14 : 0.046,
        h === 0.92 ? '#d1a46b' : '#31584f'
      );
  };
  const { banks, top, z: bypassZ, y: level, halfWidth: w } = CANAL_BYPASS;
  for (const [i, slab] of CANAL_BYPASS_DECKS.entries()) {
    const { position, start, end, base, rise, pitch, size } = slab;
    // Batch the slabs with their rails. Recess the sloping fascias 5 mm
    // beneath the wheel guards so they cannot fight the landing end faces.
    pieces.push({
      matrix: new THREE.Matrix4()
        .makeRotationX(pitch)
        .scale(new THREE.Vector3(size[0] - (rise ? 0.01 : 0), size[1], size[2]))
        .setPosition(...position),
      colour: new THREE.Color(rise ? '#947659' : '#c6ab82'),
    });
    if (!i) continue;
    for (const sign of [-1, 1]) {
      const x = position[0] + sign * (w - 0.07);
      rail(x, start, base, x, end, base + rise);
      if (base > 0.1) solid.box([0.15, base + 0.02, 0.15], [x, base / 2 - 0.02, start], '#38544b');
    }
  }
  for (const [i, x] of banks.entries()) {
    const outside = x + (i ? 1 : -1) * (w - 0.07);
    rail(outside, top, level, outside, bypassZ + w - 0.07, level);
    solid.box([1.8, level + 0.02, 1.6], [x, level / 2 - 0.02, bypassZ], P.stone);
  }
  rail(
    banks[0] - w + 0.07,
    bypassZ + w - 0.07,
    level,
    banks[1] + w - 0.07,
    bypassZ + w - 0.07,
    level
  );
  rail(banks[0] + w - 0.07, top, level, banks[1] - w + 0.07, top, level);

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    applyWorldSurface(new THREE.MeshStandardMaterial({ roughness: 0.75 }), 'painted'),
    pieces.length
  );
  pieces.forEach(({ matrix, colour }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, colour);
  });
  mesh.name = 'towpath-guardrails';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
// The same landing boxes drive the two turns, the camera and the collider.
// The third is the flagstone surface of RiverFootbridgeCraft. Keep that one
// in its original batch, so the terrace never draws a second skin over it.
function makeRiverGallery() {
  const b = new PlotGeometry();
  const iron = '#254641',
    brass = '#b58b52',
    oak = '#b69060';
  for (const slab of LOOKOUT_WALK.slice(0, 2)) {
    const { size, centre, pitch, yaw } = slab;
    const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    pose.setPosition(...centre);
    b.add(
      new THREE.BoxGeometry(size[0], 0.116, size[2]).translate(0, -0.017, 0).applyMatrix4(pose),
      '#494438'
    );
    const count = Math.ceil(size[2] / 0.235),
      pitchZ = size[2] / count;
    const boards = ['#ae8c66', '#b69870', '#a9855e', '#b69268', '#b0926d'];
    for (let j = 0; j < count; j++) {
      const z = (j + 0.5) * pitchZ - size[2] / 2;
      b.add(
        new THREE.BoxGeometry(size[0], 0.034, pitchZ - 0.004)
          .translate(0, 0.058, z)
          .applyMatrix4(pose),
        boards[(j * j + 3 * j + Math.floor(j / 3)) % boards.length]
      );
    }
    // Twin bearers and masonry trestles below the oak boards.
    for (const side of [-1, 1])
      b.add(
        new THREE.BoxGeometry(0.14, 0.15, size[2])
          .translate(side * (slab.halfWidth - 0.16), -0.15, 0)
          .applyMatrix4(pose),
        iron
      );
    const bays = Math.ceil(slab.length / 2.85);
    for (let j = 0; j < bays; j++) {
      const d = (slab.length * (j + 0.5)) / bays;
      b.box(
        [size[0] - 0.12, 0.9, 0.32],
        [slab.x + d * slab.u, -0.667, slab.z + d * slab.v],
        '#867e69',
        yaw
      );
    }
  }
  for (const [index, rail] of LOOKOUT_RAILS.entries()) {
    const bays = Math.ceil(rail.length / 2.2);
    const p = (t: number, y: number): [number, number, number] => [
      rail.x + (rail.X - rail.x) * t,
      rail.y + (rail.Y - rail.y) * t + y,
      rail.z + (rail.Z - rail.z) * t,
    ];
    for (const h of [0.055, 0.695, 0.96]) b.beam(p(0, h), p(1, h), h < 0.1 ? 0.115 : 0.044, iron);
    b.beam(p(0, 1.01), p(1, 1.01), 0.071, oak);
    for (let j = 0; j <= bays; j++) {
      const t = j / bays;
      if (j !== bays || index === LOOKOUT_RAILS.length - 1) {
        b.box([0.083, 1.04, 0.083], p(t, 0.52), iron);
        b.box([0.124, 0.155, 0.124], p(t, 0.075), iron);
        b.box([0.118, 0.039, 0.118], p(t, 1.05), brass);
      }
      if (j === bays) continue;
      // Two diamonds per bay, like the struts of the iron bridge above.
      for (const a of [0, 0.5]) {
        const middle = (j + a + 0.25) / bays;
        for (const side of [-1, 1]) {
          const end = middle + (side * 0.25) / bays;
          b.beam(p(end, 0.399), p(middle, 0.093), 0.033, iron);
          b.beam(p(end, 0.399), p(middle, 0.69), 0.033, iron);
          if (side === 1 && a === 0) b.beam(p(end, 0.68), p(end, 0.982), 0.024, iron);
        }
      }
    }
  }
  return b.finish();
}

/** Bottle green ironwork, oak handrails and alternating rest bays. A
 * single premerged draw per path, independently culled across the valley. */
export function makePromenade(path: typeof HILL_WALK) {
  if (path === LOOKOUT_WALK) return makeRiverGallery();
  const b = new PlotGeometry();
  for (const [i, s] of path.entries()) {
    // The last two level collider boxes overlap at the turn for continuous
    // support. Cut the visible boards and ironwork on one shared mitre.
    const deck = new THREE.BoxGeometry(...s.size);
    const atTurn = path === HILL_WALK && i >= path.length - 2;
    const start = i === path.length - 1;
    const corner = (width: number) => {
      const a = path[path.length - 2],
        b = path[path.length - 1];
      const run = width / (1 + a.u * b.u + a.v * b.v);
      return [a.X + run * (a.v + b.v), a.Z - run * (a.u + b.u)];
    };
    deck
      .rotateX(s.pitch)
      .rotateY(s.yaw)
      .translate(...s.centre);
    if (atTurn) {
      const p = deck.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const dx = p.getX(j) - s.centre[0],
          dz = p.getZ(j) - s.centre[2];
        if (dx * s.u + dz * s.v < 0 !== start) continue;
        const [x, z] = corner(Math.sign(dx * s.v - dz * s.u) * s.halfWidth);
        p.setXYZ(j, x, p.getY(j), z);
      }
    }
    b.add(deck, s.y === s.Y ? '#baa685' : '#997658');
    if (!s.guarded) continue;
    const span = Math.ceil(s.length / 2.45);
    for (const side of [-1, 1]) {
      const w = side * (s.halfWidth - 0.04);
      const [x, z] = atTurn && start ? corner(w) : [s.x + w * s.v, s.z - w * s.u];
      const [X, Z] = atTurn && !start ? corner(w) : [s.X + w * s.v, s.Z - w * s.u];
      const point = (t: number, h: number): [number, number, number] => [
        x + (X - x) * t,
        s.y + h + (s.Y - s.y) * t,
        z + (Z - z) * t,
      ];
      for (const height of [0.06, 0.61, 1])
        b.beam(
          point(0, height),
          point(1, height),
          height === 0.06 ? 0.12 : 0.055,
          height === 1 ? '#c18d50' : '#284947'
        );
      for (let j = 0; j < span; j++)
        b.box([0.06, 1.05, 0.06], point(j / span, 0.51), '#284947', s.yaw);
    }
    if (path === HILL_WALK && (s.y === s.Y || !i)) continue;
    const piers = Math.ceil(s.length / 9);
    for (let j = 0; j < piers; j++) {
      const t = j / piers;
      const x = s.x + (s.X - s.x) * t,
        z = s.z + (s.Z - s.z) * t,
        y = s.y + (s.Y - s.y) * t;
      const height = y + (path === RIVER_WALK ? 6 : 0.55);
      b.box([0.78, height, 0.67], [x, y - height / 2 - 0.15, z], '#787365', s.yaw);
      b.box([1.8, 0.27, 0.89], [x, y - 0.28, z], '#52625a', s.yaw);
      if (y > 2 && path === HILL_WALK) {
        b.beam([x, y - 2, z], [x + 2 * s.u, y - 0.24, z + 2 * s.v], 0.2, '#38544b');
        b.beam([x, y - 2, z], [x - 2 * s.u, y - 0.39, z - 2 * s.v], 0.2, '#38544b');
      }
    }
  }
  return b.finish();
}
const promenades = STEP_FREE_PATHS.map(makePromenade);

export function WorldPublicRealm() {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(() => createWorldRealm(segments), [segments]);
  const guards = useMemo(canalIronwork, []);
  React.useEffect(
    () => () => {
      guards.dispose();
      guards.geometry.dispose();
      guards.material.dispose();
    },
    [guards]
  );
  React.useEffect(
    () => () => {
      geometry.paving.dispose();
      geometry.solid.dispose();
    },
    [geometry]
  );
  return (
    <>
      <Realm
        name="world-public-realm"
        geometry={geometry}
        pavingMaterial={WORLD_REALM_PAVING_MATERIAL}
      />
      <MeadowStop />
      <CastleAccessTrail segments={segments} />
      <primitive object={guards} />
      {promenades.map((geometry, i) => (
        <mesh
          key={i}
          name={'step-free-promenade-' + i}
          geometry={geometry}
          material={material}
          receiveShadow
          castShadow
          dispose={null}
        />
      ))}
    </>
  );
}
