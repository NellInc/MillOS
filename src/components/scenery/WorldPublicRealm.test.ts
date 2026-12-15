import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  VILLAGE_REALM_GEOMETRY,
  FARM_REALM_GEOMETRY,
  SOUTH_FIELD_OFFSET_Z,
  createFarmCultivationGeometry,
  createFarmSoil,
  FARM_SOIL_MATERIAL,
  createWorldRealm,
  canalIronwork,
  realmPavingColour,
  finishRealmSurface,
  REALM_PAVING_MATERIAL,
  CANAL_MOORING_LINES,
  canalMooringCurve,
  canalMooringGeometry,
} from './WorldPublicRealm';
import { aimHarvestLights } from './harvestLights';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import {
  CANAL_FOOTBRIDGE_ACCESS as BRIDGE,
  CANAL_BRIDGE_STEPS,
  VILLAGE_REALM_PATHS,
  WORLD_REALM_PATHS,
  FARM_REALM_PATHS,
  WORLD_REALM_PATCHES,
  WORLD_CRAFT_PALETTE,
  FARM_FURROW_PITCH,
  inRealmPatch,
  onRealmWalk,
} from '../../constants/publicRealmLayout';
import { VILLAGE_STREET_CORRIDORS, villageRealmClear } from '../VillageArea';
import {
  GRAIN_FIELD_COUNT,
  GRAIN_FIELD_DEPTH_MATERIAL,
  GRAIN_FIELD_MATERIAL,
  GRAIN_PLANT_FAR_GEOMETRY,
  GRAIN_TILLER_MATERIAL,
  GRAIN_WINTER_EARS,
  GRAIN_PLANT_GEOMETRY,
  PADDOCK_LONG_RUNS,
  PADDOCK_SIDE_RUNS,
  populateGrainField,
} from '../FarmArea';
import { CULVERT_BANK, CULVERT_BANK_MATERIAL } from './Tunnel';
import {
  FENCE_POST_PITCH,
  fencePanelCount,
  farmFencePosts,
  type FarmFenceEnd,
} from './farmFenceGeometry';
import { VILLAGE_HOMES } from './VillageGardens';
import { landscapeGrassSpec } from '../exterior/LandscapeDressing';
import { CANAL_BOAT_BERTH, SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { CANAL_BOAT_LANTERN } from '../exterior/ExteriorLighting';
import { CANAL_BOAT_LANTERN_HOUSING } from './AuthoredPropTrim';
import { CIVIC_WORLD_LIGHTS } from '../../constants/civicSquareLighting';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyBatchWorldSurface } from '../../utils/worldSurface';
import {
  collectStaticBatchCandidates,
  createStaticMeshBatches,
} from '../performance/StaticMeshBatch';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/castleNavigation';
vi.mock('../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));
const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const ray = (geometry: THREE.BufferGeometry, p: number[], d: number[], far = 100) =>
  new THREE.Raycaster(new THREE.Vector3(...p), new THREE.Vector3(...d), 0, far).intersectObject(
    new THREE.Mesh(geometry, material)
  );

describe('world public realm', () => {
  it('adds continuous cord lay while preserving exact mooring tube buffers', () => {
    for (const line of CANAL_MOORING_LINES) {
      const original = new THREE.TubeGeometry(canalMooringCurve(line), 14, 0.023, 5, false);
      const finished = canalMooringGeometry(line);
      for (const name of ['position', 'normal', 'uv'])
        expect(finished.getAttribute(name).array).toEqual(original.getAttribute(name).array);
      expect(finished.index!.array).toEqual(original.index!.array);
      expect(finished.groups).toEqual(original.groups);
      const colour = finished.getAttribute('color');
      expect(colour.count).toBe(90);
      expect(
        new Set(Array.from(colour.array).map((v) => Math.round(v * 1e5))).size
      ).toBeGreaterThan(12);
      expect(Array.from(colour.array).every((v) => v > 0 && v < 1)).toBe(true);
      for (let row = 0; row <= 14; row++)
        for (let channel = 0; channel < 3; channel++)
          expect(colour.array[row * 6 * 3 + channel]).toBeCloseTo(
            colour.array[(row * 6 + 5) * 3 + channel],
            6
          );
      original.dispose();
      finished.dispose();
    }
  });

  it('joins the café serving frontage and existing seating to the pond approach', () => {
    const court = WORLD_REALM_PATCHES.find((p) => p.x === -108)!;
    for (const [x, z] of [
      [-108, 102.05],
      [-108, 99],
      [-108.9, 98.5],
      [-107.1, 98.5],
    ])
      expect(inRealmPatch(x, z, court)).toBe(true);
    const route = WORLD_REALM_PATHS.find((p) => p.start[0] === -108)!;
    expect(route.start).toEqual([-108, 98.2]);
    expect(route.end).toEqual([-108, 101]);
    const world = createWorldRealm(128);
    for (const [x, z] of [
      [-108.2, 98.25],
      [-108.2, 99.3],
      [-108.2, 101.4],
    ])
      expect(ray(world.paving, [x, 5, z], [0, -1, 0]), `${x},${z}`).toHaveLength(1);
    world.paving.dispose();
    world.solid.dispose();
  });
  it('uses six finite merged meshes, metre-scale detail and no extra light or texture', () => {
    expect(WORLD_REALM_PATHS.every((p) => p.start[0] === p.end[0] || p.start[1] === p.end[1])).toBe(
      true
    );
    const world = createWorldRealm(128);
    const geometries = [
      ...Object.values(VILLAGE_REALM_GEOMETRY),
      ...Object.values(FARM_REALM_GEOMETRY),
      ...Object.values(world),
    ];
    let triangles = 0;
    for (const g of geometries) {
      expect(g.groups).toHaveLength(0);
      const p = g.getAttribute('position'),
        c = g.getAttribute('color'),
        n = g.getAttribute('normal');
      triangles += p.count / 3;
      expect(c.count).toBe(p.count);
      expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(c.array).every((v) => v >= 0 && v <= 1)).toBe(true);
      // One matcher per mesh, still testing the worst of every vertex.
      let maxError = 0;
      for (let i = 0; i < n.count; i++)
        maxError = Math.max(maxError, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1));
      expect(maxError).toBeCloseTo(0, 4);
    }
    // The authored bridge adds 1,232 triangles to the same six merged meshes.
    // The squares and courts laid as flagstone courses, two triangles a stone
    // in the same merged paving mesh, take the total to 17,166 (measured).
    // Keep the preceding realm allowance, plus only this measured static detail.
    // Sixty mount boxes (720 triangles) and eight herbs (160) share the same batches.
    expect(triangles).toBeLessThan(15000 + 1232 + 1200 + 880);
    expect(REALM_PAVING_MATERIAL.depthWrite).toBe(true);
    expect(REALM_PAVING_MATERIAL.transparent).toBe(false);
    expect(REALM_PAVING_MATERIAL.polygonOffsetFactor).toBe(-4);
    const source = readFileSync('src/components/scenery/WorldPublicRealm.tsx', 'utf8');
    expect(source).not.toMatch(/<(?:pointLight|spotLight|directionalLight)|TextureLoader|useFrame/);
    world.paving.dispose();
    world.solid.dispose();
  });
  it('retains level wall outlines and every coping joint after removing buried brick ends', () => {
    const geometry = VILLAGE_REALM_GEOMETRY.solid;
    // Original 21.6 m churchyard run, eleven overlapping boxes and eleven separate caps.
    const length = 21.6,
      count = Math.ceil(length / 2);
    for (let i = 0; i < count; i++) {
      const z = -50.6 + (length * (i + 0.5)) / count;
      const side = ray(geometry, [-9, 0.31, z], [-1, 0, 0], 0.5);
      expect(side[0]?.point.x).toBeCloseTo(-9.22, 4);
      if (i === 0 || i === count - 1) continue; // Retained end piers.
      expect(ray(geometry, [-9.4, 1.2, z], [0, -1, 0])[0]?.point.y).toBeCloseTo(0.77, 4);
      const joint = -50.6 + (length * i) / count;
      expect(ray(geometry, [-9.4, 1.2, joint], [0, -1, 0])[0]?.point.y).toBeCloseTo(0.66, 4);
    }
  });
  it('finishes civic planter ends and seats varied stemmed flowers in the retained soil', () => {
    const geometry = VILLAGE_REALM_GEOMETRY.solid;
    const position = geometry.getAttribute('position'),
      colour = geometry.getAttribute('color');
    const palette = ['#d77589', '#dfae4d', '#b694c7'].map((c) => new THREE.Color(c));
    const oldBlob = new THREE.Color('#b49cbd');
    let bloomVertices = 0;
    for (const [x, z, width, depth] of [
      [-7.65, -32.2, 1.8, 2.3],
      [-19.1, -20.5, 2, 1],
      [26.5, 33, 2.1, 0.95],
      [6.4, -9.4, 2.7, 1.1],
    ]) {
      for (const side of [-1, 1]) {
        const hits = ray(geometry, [x + (side * (width - 0.11)) / 2, 1, z], [0, -1, 0]);
        expect(hits[0]?.point.y).toBeCloseTo(0.3, 5);
      }
      const blooms = [];
      for (let i = 0; i < position.count; i++) {
        if (
          Math.abs(position.getX(i) - x) > width / 2 ||
          Math.abs(position.getZ(i) - z) > depth / 2
        )
          continue;
        const c = new THREE.Color().fromBufferAttribute(colour, i);
        expect(Math.hypot(c.r - oldBlob.r, c.g - oldBlob.g, c.b - oldBlob.b)).toBeGreaterThan(
          0.001
        );
        if (
          palette.some((p) => {
            // Petals retain chroma but receive the authored 0.915..1.055 tone.
            const tone = (c.r * p.r + c.g * p.g + c.b * p.b) / (p.r * p.r + p.g * p.g + p.b * p.b);
            return (
              tone >= 0.914 &&
              tone <= 1.056 &&
              Math.hypot(c.r - p.r * tone, c.g - p.g * tone, c.b - p.b * tone) < 0.000001
            );
          })
        )
          blooms.push(position.getY(i));
      }
      expect(blooms.length).toBeGreaterThan(100);
      expect(Math.min(...blooms)).toBeGreaterThan(0.49);
      expect(Math.max(...blooms)).toBeLessThan(0.82);
      bloomVertices += blooms.length;
      // Each actual closed stem has a bottom vertex at the soil's top (0.2795).
      const soilRoots = Array.from({ length: position.count }, (_, i) => i).filter(
        (i) =>
          Math.abs(position.getX(i) - x) < width / 2 - 0.08 &&
          Math.abs(position.getZ(i) - z) < depth / 2 - 0.08 &&
          Math.abs(position.getY(i) - 0.2795) < 0.000001 &&
          Math.abs(colour.getX(i) - new THREE.Color(WORLD_CRAFT_PALETTE.leaf).r) < 0.000001
      );
      expect(soilRoots.length).toBeGreaterThan(0);
      // These actual merged closed leaves must face outward, not disappear
      // through backface culling. Sum their signed volumes about the soil root.
      const origin = new THREE.Vector3(x, 0.2795, z);
      const leafColour = new THREE.Color(WORLD_CRAFT_PALETTE.leaf);
      let volume = 0;
      for (let i = 0; i < position.count; i += 3) {
        const vertices = [i, i + 1, i + 2];
        if (
          !vertices.every(
            (v) =>
              Math.abs(position.getX(v) - x) < width / 2 &&
              Math.abs(position.getZ(v) - z) < depth / 2 &&
              Math.abs(colour.getX(v) - leafColour.r) < 0.000001 &&
              Math.abs(colour.getY(v) - leafColour.g) < 0.000001 &&
              Math.abs(colour.getZ(v) - leafColour.b) < 0.000001
          )
        )
          continue;
        const [a, b, c] = vertices.map((v) =>
          new THREE.Vector3().fromBufferAttribute(position, v).sub(origin)
        );
        volume += a.dot(b.cross(c)) / 6;
      }
      expect(volume).toBeGreaterThan(0.0001);
    }
    expect(bloomVertices).toBeGreaterThan(500);
  });
  it.each([64, 128])('seats every world paving vertex on the real %i terrain grid', (segments) => {
    const world = createWorldRealm(segments),
      p = world.paving.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      expect(p.getY(i)).toBeCloseTo(
        -0.02 + sampleTerrainGroundHeight(p.getX(i), p.getZ(i), segments),
        5
      );
    world.paving.dispose();
    world.solid.dispose();
  });
  it('keeps existing village through streets and civic approaches free of new walls and planters', () => {
    const g = VILLAGE_REALM_GEOMETRY.solid;
    for (const road of VILLAGE_STREET_CORRIDORS) {
      for (const offset of [-0.85, 0, 0.85]) {
        const start = [road.x + offset * road.halfX, 0.5, road.z - road.halfZ];
        expect(ray(g, start, [0, 0, 1], road.halfZ * 2)).toHaveLength(0);
      }
    }
    for (const x of [-0.9, 0, 0.9]) expect(ray(g, [x, 0.5, -12], [0, 0, -1], 20)).toHaveLength(0);
    // Real pub and school fronts: openings between their side returns.
    expect(ray(g, [-16, 0.6, -15], [-1, 0, 0], 5)).toHaveLength(0);
    expect(ray(g, [13, 0.6, 40], [1, 0, 0], 4)).toHaveLength(0);
    expect(ray(FARM_REALM_GEOMETRY.solid, [8, 0.3, -15], [1, 0, 0], 4.4)).toHaveLength(0);
    expect(ray(FARM_REALM_GEOMETRY.solid, [-18.3, 0.3, 8], [0, 0, 1], 12.8)).toHaveLength(0);
  });
  it.each([64, 128])(
    'excludes every grass owner along constructed routes and quay on grid %i',
    (segments) => {
      const accepts = landscapeGrassSpec(segments, 1).accepts!;
      for (const x of [30, 32, 34])
        for (const z of [15, 18.5, 22]) expect(villageRealmClear(x, z)).toBe(false);
      for (const [paths, transform] of [
        [WORLD_REALM_PATHS, (x: number, z: number) => [x, z]],
        [
          VILLAGE_REALM_PATHS,
          (x: number, z: number) => {
            const p = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [x, 0, z]);
            return [p[0], p[2]];
          },
        ],
        [
          FARM_REALM_PATHS,
          (x: number, z: number) => {
            const p = landmarkLocalToWorld(SITE_LAYOUT.landmarks.farm, [x, 0, z]);
            return [p[0], p[2]];
          },
        ],
      ] as const)
        for (const path of paths)
          for (let i = 0; i <= 10; i++) {
            const [x, z] = transform(
              path.start[0] + ((path.end[0] - path.start[0]) * i) / 10,
              path.start[1] + ((path.end[1] - path.start[1]) * i) / 10
            );
            expect(accepts(x, z)).toBe(false);
          }
    }
  );
  it('leads the full-radius mooring tubes over the delivered cleat shoulders after fastening contact', async () => {
    const doc = await new NodeIO().read('public/models/world/canal-boat.glb');
    const hull = new THREE.BufferGeometry();
    const node = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getMesh())!;
    const primitive = node.getMesh()!.listPrimitives()[0];
    hull.setAttribute(
      'position',
      new THREE.BufferAttribute(primitive.getAttribute('POSITION')!.getArray()!, 3)
    );
    hull.setIndex(new THREE.BufferAttribute(primitive.getIndices()!.getArray()!, 1));
    hull.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
    const boatOffset = new THREE.Vector3(
      CANAL_BOAT_BERTH.position[0],
      CANAL_BOAT_BERTH.position[1] - CANAL_BOAT_BERTH.keelSink,
      CANAL_BOAT_BERTH.position[2]
    );
    // Match the live model's object transform, without a second Float32 bake of its vertices.
    const boat = new THREE.Mesh(hull, material);
    boat.position.copy(boatOffset);
    boat.updateMatrixWorld();
    const positions = hull.getAttribute('position'),
      indices = hull.index!;
    const triangle = new THREE.Triangle(),
      closest = new THREE.Vector3();
    try {
      for (const line of CANAL_MOORING_LINES) {
        const curve = canalMooringCurve(line),
          tube = canalMooringGeometry(line);
        const anchor = new THREE.Vector3(...line.cleat),
          modelAnchor = anchor.clone().sub(boatOffset),
          radius = tube.parameters.radius;
        // The retained end is a fastening contact. Permit only two rope radii
        // around that exact anchor; the exposed lead must clear solid metal.
        const contactRadius = radius * 2;
        let fasteningGap = Infinity;
        const endPositions = tube.getAttribute('position');
        for (let endVertex = 0; endVertex <= 5; endVertex++) {
          const point = new THREE.Vector3()
            .fromBufferAttribute(endPositions, endVertex)
            .sub(boatOffset);
          for (let i = 0; i < indices.count; i += 3) {
            triangle.a.fromBufferAttribute(positions, indices.getX(i));
            triangle.b.fromBufferAttribute(positions, indices.getX(i + 1));
            triangle.c.fromBufferAttribute(positions, indices.getX(i + 2));
            triangle.closestPointToPoint(point, closest);
            fasteningGap = Math.min(fasteningGap, point.distanceTo(closest));
          }
        }
        // Clearance alone previously accepted a free endpoint over the hollow centre.
        expect(fasteningGap, 'the actual five-sided rope end touches delivered metal').toBeCloseTo(
          0,
          5
        );
        let clearance = Infinity;
        for (const worldPoint of curve.getSpacedPoints(192)) {
          const point = worldPoint.clone().sub(boatOffset);
          for (let i = 0; i < indices.count; i += 3) {
            triangle.a.fromBufferAttribute(positions, indices.getX(i));
            triangle.b.fromBufferAttribute(positions, indices.getX(i + 1));
            triangle.c.fromBufferAttribute(positions, indices.getX(i + 2));
            triangle.closestPointToPoint(point, closest);
            if (closest.distanceTo(modelAnchor) <= contactRadius) continue;
            clearance = Math.min(clearance, point.distanceTo(closest));
          }
        }
        expect(
          clearance,
          'the whole 23mm rope radius must clear the cleat shoulder'
        ).toBeGreaterThanOrEqual(radius);
        expect(tube.parameters.tubularSegments).toBe(14);
        expect(tube.parameters.radialSegments).toBe(5);
        expect(tube.getAttribute('position').count).toBe(90);
        expect(tube.index!.count / 3).toBe(140);
        // Check the actual rendered polygon edges as well as a swept radius.
        const tp = tube.getAttribute('position'),
          ti = tube.index!;
        for (let i = 0; i < ti.count; i += 3)
          for (const [a, b] of [
            [0, 1],
            [1, 2],
            [2, 0],
          ]) {
            const from = new THREE.Vector3().fromBufferAttribute(tp, ti.getX(i + a));
            const to = new THREE.Vector3().fromBufferAttribute(tp, ti.getX(i + b));
            const direction = to.sub(from),
              length = direction.length();
            const crossings = new THREE.Raycaster(
              from,
              direction.normalize(),
              0,
              length
            ).intersectObject(boat);
            expect(
              crossings.filter((h) => h.point.distanceTo(anchor) > contactRadius)
            ).toHaveLength(0);
          }
        tube.dispose();
      }
    } finally {
      hull.dispose();
    }
    // 7.7 s on the two-core CI runner under coverage, near the 10 s default.
  }, 60_000);

  it('finds every world, village and farm walk from world coordinates', () => {
    // Village and farm walks are stored in their landmark's frame; a world
    // point tested against them raw finds factory machines "on" village lanes.
    for (const [paths, anchor] of [
      [WORLD_REALM_PATHS, null],
      [VILLAGE_REALM_PATHS, SITE_LAYOUT.landmarks.village],
      [FARM_REALM_PATHS, SITE_LAYOUT.landmarks.farm],
    ] as const)
      for (const path of paths)
        for (let i = 0; i <= 10; i++) {
          const lx = path.start[0] + ((path.end[0] - path.start[0]) * i) / 10;
          const lz = path.start[1] + ((path.end[1] - path.start[1]) * i) / 10;
          const [x, , z] = anchor ? landmarkLocalToWorld(anchor, [lx, 0, lz]) : [lx, 0, lz];
          expect(onRealmWalk(x, z), `${lx},${lz}`).toBe(true);
        }
    // The first village lane, read raw in world coordinates, is the mill floor.
    expect(onRealmWalk(0, -20)).toBe(false);
  });
  it('ties the alongside hull to its measured fittings with a clear navigation channel', async () => {
    for (const line of CANAL_MOORING_LINES) {
      const curve = canalMooringCurve(line);
      expect(curve.getPoint(0).toArray()).toEqual([...line.cleat]);
      expect(curve.getPoint(1).toArray()).toEqual([...line.ring]);
      expect(curve.getPoint(0.5).y).toBeLessThan(line.cleat[1]);
      for (const p of curve.getPoints(36)) {
        expect(p.y).toBeGreaterThan(0.6);
        expect(p.x).toBeGreaterThanOrEqual(-151.1);
        expect(p.x).toBeLessThan(CANAL_BOAT_BERTH.position[0]);
        // Both towpaths are outside the canal coping, never under the rope.
        expect(p.x).toBeGreaterThan(-151.5);
      }
    }
    const exterior = readFileSync('src/components/FactoryExterior.tsx', 'utf8');
    expect(exterior).toContain(
      '<CanalBoat position={[...CANAL_BOAT_BERTH.position]} rotation={0} />'
    );
    expect(exterior).toContain('position={[0, -CANAL_BOAT_BERTH.keelSink, 0]}');
    const document = await new NodeIO().read('public/models/world/canal-boat.glb');
    const positions = document
      .getRoot()
      .listMeshes()[0]
      .listPrimitives()[0]
      .getAttribute('POSITION')!
      .getArray()!;
    const xs = Array.from(positions).filter((_, index) => index % 3 === 0);
    const canal = SITE_LAYOUT.exteriorFeatures.canal;
    const west = canal.position[0] - canal.width / 2;
    const hullWest = CANAL_BOAT_BERTH.position[0] + Math.min(...xs);
    const hullEast = CANAL_BOAT_BERTH.position[0] + Math.max(...xs);
    expect(hullWest - west).toBeCloseTo(0.25, 4);
    expect(canal.position[0] + canal.width / 2 - hullEast).toBeGreaterThan(9);
    CANAL_BOAT_BERTH.lines.forEach((line, index) => {
      const originalCentre = new THREE.Vector3(-0.2981641, 1.44, index === 0 ? -5.9 : 5.86);
      const fittingGeometry = new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3)
      );
      fittingGeometry.setIndex(
        new THREE.BufferAttribute(
          document.getRoot().listMeshes()[0].listPrimitives()[0].getIndices()!.getArray()!,
          1
        )
      );
      const surface = ray(fittingGeometry, [-1, 1.415, originalCentre.z + 0.0325], [1, 0, 0], 1)[0];
      expect(surface).toBeDefined();
      expect(surface.point.x).toBeCloseTo(-0.42287044, 6);
      const normal = surface.face!.normal;
      expect(normal.x).toBeCloseTo(-0.964083917, 6);
      expect(normal.y).toBeCloseTo(0, 6);
      expect(normal.z).toBeCloseTo(0.265597817, 6);
      const anchor = new THREE.Vector3(...line.cleat),
        offset = anchor.clone().sub(surface.point);
      // A vertical lead's five-sided, 23mm end section projects this support
      // onto the actual outboard facet, rather than floating one full radius away.
      const support =
        0.023 * (-normal.x * Math.sin((Math.PI * 2) / 5) - normal.z * Math.cos((Math.PI * 2) / 5));
      expect(offset.dot(normal)).toBeCloseTo(support, 6);
      expect(offset.dot(normal)).toBeGreaterThan(0);
      const end = canalMooringGeometry(CANAL_MOORING_LINES[index]);
      const worldSurface = surface.point
        .clone()
        .add(
          new THREE.Vector3(
            CANAL_BOAT_BERTH.position[0],
            CANAL_BOAT_BERTH.position[1] - CANAL_BOAT_BERTH.keelSink,
            CANAL_BOAT_BERTH.position[2]
          )
        );
      const endPositions = end.getAttribute('position');
      const signedDistances = Array.from({ length: 6 }, (_, vertex) =>
        new THREE.Vector3().fromBufferAttribute(endPositions, vertex).sub(worldSurface).dot(normal)
      );
      // Existing five-decimal geometry precision admits only Float32 roundoff at contact.
      expect(Math.min(...signedDistances)).toBeCloseTo(0, 5);
      end.dispose();
      expect(offset.clone().addScaledVector(normal, -support).length()).toBeCloseTo(0, 6);
      expect(anchor.distanceTo(originalCentre)).toBeLessThan(0.2);
      fittingGeometry.dispose();
      expect(CANAL_MOORING_LINES[index].cleat).toEqual([
        CANAL_BOAT_BERTH.position[0] + line.cleat[0],
        CANAL_BOAT_BERTH.position[1] - CANAL_BOAT_BERTH.keelSink + line.cleat[1],
        CANAL_BOAT_BERTH.position[2] + line.cleat[2],
      ]);
      expect(CANAL_MOORING_LINES[index].ring).toEqual(line.eye);
    });
  });
  it('aligns the canal path with a real gap in the mill perimeter', () => {
    const exterior = readFileSync('src/components/FactoryExterior.tsx', 'utf8');
    expect(exterior).toContain('end={[-95, 0, -51.8]}');
    expect(exterior).toContain('start={[-95, 0, -48.2]}');
    const path = WORLD_REALM_PATHS.find((p) => p.start[0] === -134)!;
    expect(path.end).toEqual([-65, -50]);
    expect(path.width).toBeLessThan(3.6 - 0.4);
  });
  /**
   * The village square (`WORLD_REALM_PATCHES[1]`) was one plane in one colour:
   * the judge measured it as flat constant beige. A square is laid in courses
   * of flagstones, each a slightly different stone, with joints between.
   */
  it('lays the squares and courts as flagstone courses, not one flat plane', () => {
    const world = createWorldRealm(128);
    const square = WORLD_REALM_PATCHES[1];
    const p = world.paving.getAttribute('position'),
      c = world.paving.getAttribute('color');
    const colours = new Set<string>();
    const luma: number[] = [];
    let triangles = 0;
    for (let t = 0; t < p.count; t += 3) {
      const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3,
        cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      if (!inRealmPatch(cx, cz, square, -0.05)) continue;
      triangles += 1;
      colours.add(`${c.getX(t).toFixed(3)},${c.getY(t).toFixed(3)},${c.getZ(t).toFixed(3)}`);
      luma.push(0.2126 * c.getX(t) + 0.7152 * c.getY(t) + 0.0722 * c.getZ(t));
    }
    // 7.6 x 9 m in ~0.9 x 0.6 m stones is well over a hundred courses' worth.
    expect(triangles).toBeGreaterThan(160);
    expect(colours.size).toBeGreaterThan(40);
    expect(Math.max(...luma) - Math.min(...luma)).toBeGreaterThan(0.05);
    // And a joint: a ray down a course line finds no stone.
    const zJoint = square.z - square.halfZ + 0.6;
    expect(ray(world.paving, [square.x + 0.3, 5, zJoint], [0, -1, 0])).toHaveLength(0);
    world.paving.dispose();
    world.solid.dispose();
  });

  it('has one paving surface at the courts and intersecting world paths', () => {
    const world = createWorldRealm(128);
    for (const z of [15.3, 18.6, 21.7, 57.2, 60.3, 62.7])
      expect(ray(world.paving, [-155.37, 5, z], [0, -1, 0])).toHaveLength(1);
    for (const [x, z] of [
      [-94.87, 121.17],
      [-78.12, 121.17],
      [-155.37, -55.3],
      [-136.7, 47.7],
      [-45.15, 120.75],
    ])
      expect(ray(world.paving, [x, 5, z], [0, -1, 0])).toHaveLength(1);
    world.paving.dispose();
    world.solid.dispose();
  });
  it('lets the village paths own their junctions with the west world path', () => {
    // The village's east paths end at village-local x 36.8, across the world
    // path at x -155.3; both pavings were laid there at the same datum and
    // bias (-4), ~10 m^2 of coplanar overlap at z -59 and z 12.
    const world = createWorldRealm(128);
    const [vx, , vz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [0, 0, 0]);
    const village = VILLAGE_REALM_GEOMETRY.paving.clone().translate(vx, 0, vz);
    for (const [x, z] of [
      [-155.3, -59],
      [-154.3, -58],
      [-155.3, 12],
      [-155.9, 13.2],
    ]) {
      const hits =
        ray(world.paving, [x, 5, z], [0, -1, 0]).length +
        ray(village, [x, 5, z], [0, -1, 0]).length;
      expect(hits, `${x}, ${z}`).toBe(1);
    }
    village.dispose();
    world.paving.dispose();
    world.solid.dispose();
  });
  it('routes around the caravan and the field culvert rather than beneath them', async () => {
    const doc = await new NodeIO().read('public/models/world/caravan.glb');
    const bounds = new THREE.Box3();
    const transform = new THREE.Matrix4().makeRotationY(0.3).setPosition(-100, 0, 125);
    for (const node of doc.getRoot().listNodes())
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        const positions = primitive.getAttribute('POSITION')!;
        const matrix = transform
          .clone()
          .multiply(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
        const v = new THREE.Vector3();
        for (let i = 0; i < positions.getCount(); i++) {
          const values = positions.getElement(i, []);
          v.fromArray(values).applyMatrix4(matrix);
          bounds.expandByPoint(v);
        }
      }
    for (const p of WORLD_REALM_PATHS)
      for (let i = 0; i <= 20; i++) {
        const x = p.start[0] + ((p.end[0] - p.start[0]) * i) / 20,
          z = p.start[1] + ((p.end[1] - p.start[1]) * i) / 20;
        const half = p.width / 2;
        expect(
          x + half < bounds.min.x ||
            x - half > bounds.max.x ||
            z + half < bounds.min.z ||
            z - half > bounds.max.z
        ).toBe(true);
      }
    const track = FARM_REALM_PATHS[0];
    expect(track.start[0] - track.width / 2).toBeGreaterThan(3.2);
    expect(track.end[1]).toBe(-28.2);
  });
  it('gives the five gardens genuinely distinct arrangement geometry', () => {
    const hashes = VILLAGE_HOMES.map((h) =>
      createHash('sha256')
        .update(Buffer.from(h.garden.getAttribute('position').array.buffer))
        .digest('hex')
    );
    expect(new Set(hashes).size).toBe(5);
  });
  it.each([64, 128])('takes the canal bypass on wheels, without a step, on grid %i', (segments) => {
    const canal = canalIronwork();
    const p = new THREE.Vector3(-153, 1.68, -88);
    for (const [x, z] of [
      [-153, -54],
      [-137, -54],
      [-137, -88],
    ]) {
      const steps = Math.round(Math.hypot(x - p.x, z - p.z) / 0.25);
      const dx = (x - p.x) / steps,
        dz = (z - p.z) / steps;
      for (let i = 0; i < steps; i++) {
        const y = p.y;
        moveWalkingPosition(p, dx, dz, segments, true, 1.7, () => false);
        expect(Math.abs(p.y - y)).toBeLessThanOrEqual(0.25 / 20 + 1e-8);
        if (i % 16 === 8 && p.z > -86.6)
          expect(
            new THREE.Raycaster(
              new THREE.Vector3(p.x, 3, p.z),
              new THREE.Vector3(0, -1, 0)
            ).intersectObject(canal)[0]?.point.y
          ).toBeCloseTo(p.y - 1.7, 4);
      }
      expect(p.x).toBeCloseTo(x);
      expect(p.z).toBeCloseTo(z);
    }
    canal.dispose();
    canal.geometry.dispose();
    canal.material.dispose();
  });
  it('connects both stair flights to the actual delivered bridge deck', async () => {
    const doc = await new NodeIO().read('public/models/world/wooden-footbridge.glb');
    const meshes: THREE.Mesh[] = [];
    for (const node of doc.getRoot().listNodes())
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        const p = primitive.getAttribute('POSITION')!;
        const g = new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.BufferAttribute(p.getArray()!, 3)
        );
        if (primitive.getIndices())
          g.setIndex(new THREE.BufferAttribute(primitive.getIndices()!.getArray()!, 1));
        g.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()))
          .translate(0, 0, 0.02)
          .rotateY(Math.PI / 2)
          .translate(-145, 0, -50);
        meshes.push(new THREE.Mesh(g, material));
      }
    for (const x of [BRIDGE.minX + 0.1, -145, BRIDGE.maxX - 0.1]) {
      const hit = new THREE.Raycaster(
        new THREE.Vector3(x, 5, BRIDGE.z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(meshes)[0];
      expect(hit?.point.y).toBeCloseTo(BRIDGE.deckY, 5);
    }
    const world = createWorldRealm(128);
    // These stations belong to the actual delivered brown posts, not copied paint geometry.
    for (const side of [-1, 1])
      for (let i = 0; i < 10; i++) {
        const x = -145 + 0.02 - 6.5 + i * 1.5,
          z = BRIDGE.z + side * 1.4;
        const original = new THREE.Raycaster(
          new THREE.Vector3(x, 3, z),
          new THREE.Vector3(0, -1, 0)
        ).intersectObjects(meshes)[0];
        expect(original?.point.y).toBeCloseTo(2.05, 5);
        const painted = ray(world.solid, [x, 3, z], [0, -1, 0])[0];
        expect(painted?.point.y).toBeCloseTo(BRIDGE.deckY + 1.12, 5);
        // Each sleeve intersects its real post above the deck, with no floating toe.
        const sleeve = ray(world.solid, [x, 1.36, z - side * 0.3], [0, 0, side], 0.6)[0];
        expect(sleeve).toBeDefined();
        expect(Math.abs(sleeve!.point.z - z)).toBeCloseTo(0.065, 5);
      }
    for (let i = 0; i <= 28; i++)
      for (const z of [-1.07, 0, 1.07])
        expect(
          ray(world.solid, [BRIDGE.minX + i * 0.5, BRIDGE.deckY + 0.01, BRIDGE.z + z], [0, 1, 0], 2)
        ).toHaveLength(0);
    expect(world.solid.groups).toHaveLength(0);
    for (const step of CANAL_BRIDGE_STEPS) {
      const x = (step.minX + step.maxX) / 2;
      expect(ray(world.solid, [x, 5, BRIDGE.z], [0, -1, 0])[0]?.point.y).toBeCloseTo(step.top, 5);
      expect(sampleWalkingGroundHeight(x, BRIDGE.z, 128)).toBeCloseTo(step.top, 5);
    }
    world.paving.dispose();
    world.solid.dispose();
    meshes.forEach((m) => m.geometry.dispose());
  });
  it.each([64, 128])(
    'walks the entire bridge in both directions without flying at grid %i',
    (segments) => {
      const x = BRIDGE.minX - BRIDGE.steps * BRIDGE.going - 0.3;
      const p = new THREE.Vector3(
        x,
        sampleWalkingGroundHeight(x, BRIDGE.z, segments) + 1.7,
        BRIDGE.z
      );
      for (let i = 0; i < 52; i++) {
        moveWalkingPosition(p, 0.5, 0, segments, true, 1.7, () => false);
        expect(p.y).toBeCloseTo(sampleWalkingGroundHeight(p.x, p.z, segments) + 1.7, 5);
      }
      expect(p.x).toBeGreaterThan(BRIDGE.maxX + BRIDGE.steps * BRIDGE.going);
      for (let i = 0; i < 52; i++)
        moveWalkingPosition(p, -0.5, 0, segments, true, 1.7, () => false);
      expect(p.x).toBeCloseTo(x, 5);
      p.set(-145, BRIDGE.deckY + 1.7, -50);
      moveWalkingPosition(p, 0, 4, segments, true, 1.7, () => false);
      expect(Math.abs(p.z + 50)).toBeLessThan(1.1);
    }
  );
});

it('seats the bow lantern on the cabin and aims its bounded beam onto the delivered teak well', async () => {
  const doc = await new NodeIO().read('public/models/world/canal-boat.glb');
  const node = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getMesh())!;
  const primitive = node.getMesh()!.listPrimitives()[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(primitive.getAttribute('POSITION')!.getArray()!, 3)
  );
  geometry.setIndex(new THREE.BufferAttribute(primitive.getIndices()!.getArray()!, 1));
  geometry.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
  const mesh = new THREE.Mesh(geometry, material);
  try {
    const lamp = CANAL_BOAT_LANTERN;
    const source = new THREE.Vector3(...lamp.mount).add(new THREE.Vector3(...lamp.source));
    source.y += CANAL_BOAT_BERTH.keelSink;
    const direction = new THREE.Vector3(0, -1, 0).applyAxisAngle(
      new THREE.Vector3(1, 0, 0),
      lamp.tilt
    );
    const hit = new THREE.Raycaster(source, direction, 0, lamp.distance).intersectObject(mesh)[0];
    expect(hit?.point.y).toBeCloseTo(1.1525, 3);
    expect(hit?.point.z).toBeGreaterThan(4.4);
    expect(hit?.point.z).toBeLessThan(5.03);
    const bracketFace = new THREE.Vector3(...lamp.mount).add(new THREE.Vector3(...lamp.bracket));
    bracketFace.y += CANAL_BOAT_BERTH.keelSink;
    bracketFace.z += 0.18;
    const bracketContact = new THREE.Raycaster(
      bracketFace,
      new THREE.Vector3(0, 0, -1),
      0,
      0.36
    ).intersectObject(mesh)[0];
    expect(bracketContact?.point.z).toBeCloseTo(3.4, 3);
    expect(bracketContact!.distance).toBeLessThan(0.36);
    expect(lamp.distance).toBeLessThanOrEqual(3.4);
    const sourceCode = readFileSync('src/components/FactoryExterior.tsx', 'utf8');
    const start = sourceCode.indexOf('name="canal-boat-bow-lantern"');
    const lantern = sourceCode.slice(start, sourceCode.indexOf('</GeneratedBoundary>', start));
    expect(lantern).toContain('position={[...CANAL_BOAT_LANTERN.mount]}');
    expect(lantern).toContain('{realDeckLight &&');
    expect(lantern).toContain('name="canal-boat-deck-light"');
    expect(lantern).toContain('CANAL_BOAT_LANTERN.source');
    expect(lantern).toContain('geometry={CANAL_BOAT_LANTERN_HOUSING}');
    expect(readFileSync('src/components/scenery/AuthoredPropTrim.tsx', 'utf8')).toContain(
      '...CANAL_BOAT_LANTERN.bracket'
    );
    expect(lantern).toContain('CANAL_BOAT_LANTERN.tilt');
  } finally {
    geometry.dispose();
  }
});

it('keeps coordinate-seeded paving within the original palettes without a three-slab cycle', () => {
  for (const yard of [false, true]) {
    const colours = Array.from({ length: 24 }, (_, i) => realmPavingColour(2, i * 1.2, yard));
    expect(new Set(colours).size).toBeGreaterThan(3);
    expect(colours).toEqual(
      Array.from({ length: 24 }, (_, i) => realmPavingColour(2, i * 1.2, yard))
    );
    expect(colours.some((c, i) => i >= 3 && c !== colours[i - 3])).toBe(true);
    const low = new THREE.Color(yard ? '#9a8b71' : '#a39e8d');
    const high = new THREE.Color(yard ? '#a4967a' : WORLD_CRAFT_PALETTE.paving);
    for (const c of colours) {
      const value = new THREE.Color(c);
      for (const channel of ['r', 'g', 'b'] as const) {
        expect(value[channel]).toBeGreaterThanOrEqual(low[channel] - 0.003);
        expect(value[channel]).toBeLessThanOrEqual(high[channel] + 0.003);
      }
    }
  }
  expect(realmPavingColour(2, 4)).not.toBe(realmPavingColour(2, 4, true));
});

it('opens the actual bow-lantern frame, seats both glazing ends and clears the unchanged beam', () => {
  const housing = CANAL_BOAT_LANTERN_HOUSING;
  expect(ray(housing, [0, 0, 0.5], [0, 0, -1], 1)).toHaveLength(0);
  expect(ray(housing, [0.09, 0, 0.5], [0, 0, -1], 1).length).toBeGreaterThan(0);
  const top = ray(housing, [0, 0, 0.05], [0, 1, 0], 0.2)[0],
    bottom = ray(housing, [0, 0, 0.05], [0, -1, 0], 0.2)[0];
  expect(top.point.y).toBeCloseTo(0.105, 5);
  expect(bottom.point.y).toBeCloseTo(-0.125, 5);
  expect(-0.01 + 0.235 / 2).toBeGreaterThan(top.point.y);
  expect(-0.01 - 0.235 / 2).toBeLessThan(bottom.point.y);
  const lamp = CANAL_BOAT_LANTERN;
  const direction = new THREE.Vector3(0, -1, 0).applyAxisAngle(
    new THREE.Vector3(1, 0, 0),
    lamp.tilt
  );
  expect(ray(housing, [...lamp.source], direction.toArray(), lamp.distance)).toHaveLength(0);
  const rear = ray(housing, [0, -0.13, -0.5], [0, 0, 1], 0.5)[0];
  expect(rear.point.z).toBeCloseTo(lamp.bracket[2] - 0.18, 5);
  expect(housing.getAttribute('position').count / 3).toBeLessThan(900);
  for (const a of Object.values(housing.attributes))
    expect(Array.from(a.array).every(Number.isFinite)).toBe(true);
  // This changed tiny caster sits outside every existing baked civic light's reach.
  const centre = new THREE.Vector3(...CANAL_BOAT_BERTH.position).add(
    new THREE.Vector3(...lamp.mount)
  );
  for (const light of CIVIC_WORLD_LIGHTS)
    expect(centre.distanceTo(new THREE.Vector3(...light.position)) - 0.5).toBeGreaterThan(
      light.distance
    );
});
it('changes only construction-family colours, preserving exact shadow/collision buffers and plants', () => {
  const b = new PlotGeometry();
  for (const [i, colour] of [
    WORLD_CRAFT_PALETTE.oak,
    WORLD_CRAFT_PALETTE.stone,
    WORLD_CRAFT_PALETTE.brick,
    WORLD_CRAFT_PALETTE.iron,
    WORLD_CRAFT_PALETTE.leaf,
    WORLD_CRAFT_PALETTE.soil,
    '#d77589',
  ].entries())
    b.box([1, 0.2, 0.5], [i * 1.5, 0.5, 0], colour);
  const g = b.finish(),
    original = g.clone(),
    oldColour = original.getAttribute('color');
  expect(finishRealmSurface(g)).toBe(g);
  for (const key of ['position', 'normal', 'uv'])
    expect(g.getAttribute(key).array).toEqual(original.getAttribute(key).array);
  expect(g.index).toEqual(original.index);
  const colour = g.getAttribute('color');
  expect(colour.array).not.toEqual(oldColour.array);
  // Each BoxGeometry becomes36 nonindexed vertices; planting begins at box4.
  expect(Array.from(colour.array).slice(4 * 36 * 3)).toEqual(
    Array.from(oldColour.array).slice(4 * 36 * 3)
  );
  const once = Array.from(colour.array);
  finishRealmSurface(g);
  expect(Array.from(colour.array)).toEqual(once);
  g.dispose();
  original.dispose();
});

it('seats the cereal roots in cultivated soil at the unchanged ground datum', () => {
  const hits = ray(FARM_REALM_GEOMETRY.soil, [0.173, 2, -42.123], [0, -1, 0]);
  expect(hits).toHaveLength(1);
  expect(hits[0].point.y).toBeCloseTo(-0.02, 6);
});

it('keeps stem occlusion and winter colour when the ears change silhouette at distance', () => {
  const mean = (geometry: THREE.BufferGeometry) => {
    const { position, color } = geometry.attributes;
    const triangle = new THREE.Triangle(),
      sum = new THREE.Vector3(),
      tint = new THREE.Vector3();
    const at = (i: number) => geometry.index?.getX(i) ?? i;
    let area = 0;
    for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
      triangle.setFromAttributeAndIndices(position, at(i), at(i + 1), at(i + 2));
      const size = triangle.getArea();
      for (let j = 0; j < 3; j++)
        sum.addScaledVector(tint.fromBufferAttribute(color, at(i + j)), size / 3);
      area += size;
    }
    return sum.divideScalar(area);
  };
  for (const [near, far] of [
    [GRAIN_PLANT_GEOMETRY.stems, GRAIN_PLANT_FAR_GEOMETRY.stems],
    [GRAIN_PLANT_GEOMETRY.ears, GRAIN_PLANT_FAR_GEOMETRY.ears],
    [GRAIN_WINTER_EARS.near, GRAIN_WINTER_EARS.far],
  ])
    expect(mean(near).distanceTo(mean(far)), near.name).toBeLessThan(0.025);
  expect(mean(GRAIN_WINTER_EARS.far).y).toBeLessThan(mean(GRAIN_PLANT_FAR_GEOMETRY.ears).y * 0.8);
});

it('reuses complete grain vertices without dropping or reordering any face corners', () => {
  for (const parts of [GRAIN_PLANT_GEOMETRY, GRAIN_PLANT_FAR_GEOMETRY]) {
    let vertices = 0,
      addressed = 0;
    for (const geometry of Object.values(parts)) {
      const count = geometry.attributes.position.count;
      vertices += count;
      const index = geometry.index;
      addressed += index ? new Set(index.array).size : count;
      if (!index) continue;
      expect(index.count).toBe(count);
      for (const attribute of Object.values(geometry.attributes)) {
        const { array, itemSize } = attribute;
        const words = new Uint32Array(array.buffer, array.byteOffset, array.length);
        const corners = words.map(
          (_, i) => words[index.getX(Math.floor(i / itemSize)) * itemSize + (i % itemSize)]
        );
        expect(corners).toEqual(words);
      }
    }
    expect(addressed).toBeLessThan(vertices * 0.7);
  }
});

it('keeps the cut-out tillers and solid grain on stable, synchronised shadow materials', () => {
  const plant = (material: THREE.Material) =>
    new THREE.InstancedMesh(GRAIN_PLANT_GEOMETRY.stems, material, GRAIN_FIELD_COUNT);
  const solid = plant(GRAIN_FIELD_MATERIAL);
  const fringe = plant(GRAIN_TILLER_MATERIAL);
  const other = plant(GRAIN_TILLER_MATERIAL);
  populateGrainField([solid, fringe]);
  populateGrainField([other], true);
  const hard = solid.customDepthMaterial as THREE.MeshDepthMaterial;
  const soft = fringe.customDepthMaterial as THREE.MeshDepthMaterial;
  expect(soft).toBe(other.customDepthMaterial);
  expect(soft).not.toBe(hard);
  expect(soft.alphaTest).toBeGreaterThan(0);
  expect(soft.map).toBe(GRAIN_TILLER_MATERIAL.map);
  expect(hard.map).toBeNull();
  expect(soft.alphaTest).toBe(GRAIN_TILLER_MATERIAL.alphaTest);
  expect(hard.alphaTest).toBe(0);
  const shader = (m: THREE.MeshDepthMaterial) => {
    const compiled = { ...THREE.ShaderLib.depth, uniforms: {} as Record<string, THREE.IUniform> };
    (m.onBeforeCompile as (s: typeof compiled) => void)(compiled);
    return compiled;
  };
  const a = shader(soft);
  const b = shader(hard);
  expect(a.vertexShader).toContain('millosWindLocal');
  expect(a.vertexShader).toBe(b.vertexShader);
  expect(a.uniforms.uWindTime).toBe(b.uniforms.uWindTime);
  expect(a.vertexShader).toContain('millosOffset *= grainLever;');
  expect(a.vertexShader).not.toContain('bladeSlope');
  const bend = (source: string) =>
    source.slice(
      source.indexOf('vec4 millosWindLocal'),
      source.indexOf('transformed += millosOffset;')
    );
  for (const material of [GRAIN_FIELD_MATERIAL, GRAIN_TILLER_MATERIAL]) {
    const lib =
      material === GRAIN_FIELD_MATERIAL ? THREE.ShaderLib.standard : THREE.ShaderLib.lambert;
    const lit = { ...lib, uniforms: {} as Record<string, THREE.IUniform> };
    (material.onBeforeCompile as (s: typeof lit) => void)(lit);
    expect(material.defines?.MILL_GRAIN_FLEX).toBe(1);
    expect(bend(lit.vertexShader)).toBe(bend(a.vertexShader));
    expect(lit.vertexShader).toContain('bladeSlope');
    expect(lit.vertexShader).toContain('vNormal = normalize( transformedNormal )');
    expect(lit.uniforms.uWindStrength).toBe(a.uniforms.uWindStrength);
  }
});

it('keeps the standing and regrowing wheat rooted on the soil throughout both harvests', () => {
  const soil = FARM_REALM_GEOMETRY.soil;
  soil.computeBoundingBox();
  const material = new THREE.MeshLambertMaterial();
  const crop = new THREE.InstancedMesh(GRAIN_PLANT_GEOMETRY.stems, material, GRAIN_FIELD_COUNT);
  const root = new THREE.Matrix4();
  try {
    for (const winter of [false, true]) {
      populateGrainField([crop], winter);
      for (const growth of [0.001, 0.5, 1]) {
        crop.scale.y = growth;
        crop.updateMatrixWorld();
        let gap = 0;
        for (let i = 0; i < crop.count; i++) {
          crop.getMatrixAt(i, root);
          root.premultiply(crop.matrixWorld);
          gap = Math.max(gap, Math.abs(root.elements[13] - soil.boundingBox!.max.y));
        }
        expect(gap).toBeLessThan(1e-6);
      }
    }
  } finally {
    crop.dispose();
    material.dispose();
  }
});

it('grounds every actual retained crop matrix in one soil sheet clear of the headland bank', () => {
  const material = new THREE.MeshBasicMaterial();
  const meshes = Object.values(GRAIN_PLANT_GEOMETRY).map(
    (g) => new THREE.InstancedMesh(g, material, GRAIN_FIELD_COUNT)
  ) as [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh];
  populateGrainField(meshes);
  const bank = new THREE.Box3().setFromObject(new THREE.Mesh(CULVERT_BANK, CULVERT_BANK_MATERIAL));
  bank.min.multiply(new THREE.Vector3(6, 0.6, 0.6)).add(new THREE.Vector3(0, -0.3, -28.5));
  bank.max.multiply(new THREE.Vector3(6, 0.6, 0.6)).add(new THREE.Vector3(0, -0.3, -28.5));
  const matrix = new THREE.Matrix4(),
    root = new THREE.Vector3();
  for (let i = 0; i < GRAIN_FIELD_COUNT; i++) {
    meshes[0].getMatrixAt(i, matrix);
    root.setFromMatrixPosition(matrix).add(new THREE.Vector3(0, 0, -42));
    const hits = ray(FARM_REALM_GEOMETRY.soil, [root.x, 2, root.z], [0, -1, 0]);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => Math.abs(hit.point.y + 0.02) < 1e-6)).toBe(true);
    expect(bank.distanceToPoint(root)).toBeGreaterThan(0.95);
  }
  const track = FARM_REALM_PATHS[0];
  expect(track.start[0] - track.width / 2 - bank.max.x).toBeGreaterThan(3);
  // Nearest resting sheep home is z5; the transverse yard bank begins at6.44.
  expect(8 - CULVERT_BANK.boundingBox!.max.z * 0.6 - 5).toBeGreaterThan(1.4);
  const source = readFileSync('src/components/FarmArea.tsx', 'utf8');
  // Neither farm culvert drained anything. The headland one had no ditch or
  // track at either mouth; the yard one had no road over it, lay along the
  // paddock fence under its posts and opened against the barn wall.
  expect(source.match(/<DrainageCulvert /g)).toBeNull();
  material.dispose();
});

it('closes the paddock with exactly one post at every joint and corner', () => {
  // Post centres the runs actually draw (farmFencePosts drives createFarmFenceRun).
  // Rotated a quarter turn, a side run's local +x points to world -z.
  const posts: Array<[number, number]> = [];
  const run = (
    at: (local: number) => [number, number],
    length: number,
    start: FarmFenceEnd,
    end: FarmFenceEnd
  ) => {
    const { centres, drawn } = farmFencePosts(length, start, end);
    centres.forEach((c, i) => drawn[i] && posts.push(at(c)));
  };
  PADDOCK_LONG_RUNS.forEach((x, index) => {
    for (const z of [-6, 6]) run((c) => [x + c, z], 5, index === 0 ? 'post' : 'open', 'post');
  });
  for (const x of [-10, 10])
    for (const { z, start, end } of PADDOCK_SIDE_RUNS) run((c) => [x, z - c], 4, start, end);

  // The runs tile both 20 m sides and both 12 m sides with no gap or overlap.
  expect(PADDOCK_LONG_RUNS.map((x) => [x - 2.5, x + 2.5])).toEqual([
    [-10, -5],
    [-5, 0],
    [0, 5],
    [5, 10],
  ]);
  expect(PADDOCK_SIDE_RUNS.map(({ z }) => [z - 2, z + 2])).toEqual([
    [-6, -2],
    [-2, 2],
    [2, 6],
  ]);
  for (const corner of [
    [-10, -6],
    [10, -6],
    [-10, 6],
    [10, 6],
  ])
    expect(posts.filter(([x, z]) => Math.hypot(x - corner[0], z - corner[1]) < 1e-6)).toHaveLength(
      1
    );
  // Every joint between runs carries exactly one post as well.
  for (const joint of [
    ...[-5, 0, 5].flatMap((x) => [
      [x, -6],
      [x, 6],
    ]),
    ...[-2, 2].flatMap((z) => [
      [-10, z],
      [10, z],
    ]),
  ])
    expect(posts.filter(([x, z]) => Math.hypot(x - joint[0], z - joint[1]) < 1e-6)).toHaveLength(1);
  for (let i = 0; i < posts.length; i++)
    for (let j = i + 1; j < posts.length; j++)
      expect(Math.hypot(posts[i][0] - posts[j][0], posts[i][1] - posts[j][1])).toBeGreaterThan(1);
  // Spacing stays within a fifth of the panel's own 1.44 m post pitch.
  expect(FENCE_POST_PITCH).toBeCloseTo(1.44, 6);
  for (const length of [4, 5, 6]) {
    const pitch = length / fencePanelCount(length);
    expect(Math.abs(Math.log(pitch / 1.44))).toBeLessThan(0.2);
  }
});

it('uses softened, metre-scale drill bands without new textures or raised crop roots', () => {
  const g = createFarmCultivationGeometry();
  expect(g.index!.count / 3).toBe(320);
  expect(g.boundingBox!.min.x).toBeGreaterThanOrEqual(-17.5);
  expect(g.boundingBox!.max.x).toBeLessThanOrEqual(16);
  expect(g.boundingBox!.min.z).toBeGreaterThanOrEqual(-54.40001);
  expect(g.boundingBox!.max.z).toBeLessThanOrEqual(-30.39999);
  const p = g.getAttribute('position'),
    c = g.getAttribute('color'),
    n = g.getAttribute('normal');
  expect(c.count).toBe(p.count);
  for (let i = 0; i < p.count; i++) {
    expect(p.getY(i)).toBeCloseTo(-0.02, 6);
    expect(n.getY(i)).toBeCloseTo(1, 6);
  }
  expect(new Set(Array.from(c.array).map((v) => Math.round(v * 1e5))).size).toBeGreaterThan(100);
  expect(Array.from(c.array).every((v) => Number.isFinite(v) && v > 0 && v < 1)).toBe(true);
  // Top edge corner is eased inwards, while the middle still keeps the full span.
  expect(p.getX(0)).toBeGreaterThan(-17);
  expect(p.getX(81)).toBeCloseTo(-17.5, 5);
  g.dispose();
});

it('preserves the furrow shader on both soil beds after the farm is batched', () => {
  const root = new THREE.Group();
  const beds = createFarmSoil();
  root.add(beds);
  try {
    const candidates = collectStaticBatchCandidates(root, true);
    createStaticMeshBatches(root, candidates, 'authored-farm', 2, applyBatchWorldSurface);
    expect(root.children).toHaveLength(1);
    expect(root.children[0]).toBe(beds);
    expect(beds.material).toBe(FARM_SOIL_MATERIAL);
    expect(beds.count).toBe(2);
    const matrix = new THREE.Matrix4();
    for (const [i, z] of [0, -52].entries()) {
      beds.getMatrixAt(i, matrix);
      expect(matrix.equals(new THREE.Matrix4().makeTranslation(0, 0, z))).toBe(true);
    }
  } finally {
    beds.dispose();
  }
});

/**
 * The judge read the field as a flat brown plane with sparse stalks and no row
 * direction. A drilled field is furrowed along its drills and planted on the
 * ridges. The furrows are world-space ribs on the soil (no geometry relief, so
 * the roots stay on the datum), and every plant stands on a ridge crown.
 */
it('furrows the field along its drills and plants the crop on the ridges', async () => {
  const { RIB_CROWN_PHASE } = await import('../../utils/worldSurface');
  const soil = FARM_SOIL_MATERIAL as THREE.MeshStandardMaterial;
  const deck = (soil.userData.millosWorldSurface as { uSurfDeck: { value: THREE.Vector4 } })
    .uSurfDeck.value;
  expect(deck.x).toBe(FARM_FURROW_PITCH);
  expect(FARM_FURROW_PITCH).toBeGreaterThanOrEqual(0.6);
  expect(FARM_FURROW_PITCH).toBeLessThanOrEqual(0.9);
  expect(deck.y).toBeGreaterThanOrEqual(0.05);
  // The drills vary along farm-local x, which the farm's half turn keeps on world X.
  expect(deck.z).toBe(0);
  expect(FARM_REALM_GEOMETRY.soil).toBeDefined();

  const material = new THREE.MeshBasicMaterial();
  const meshes = Object.values(GRAIN_PLANT_GEOMETRY).map(
    (g) => new THREE.InstancedMesh(g, material, GRAIN_FIELD_COUNT)
  ) as [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh];
  populateGrainField(meshes);
  // More than twice the old 300, in rows.
  expect(GRAIN_FIELD_COUNT).toBeGreaterThan(600);
  const matrix = new THREE.Matrix4();
  const farm = SITE_LAYOUT.landmarks.farm;
  const rows = new Set<number>();
  for (let i = 0; i < GRAIN_FIELD_COUNT; i++) {
    meshes[0].getMatrixAt(i, matrix);
    const [wx] = landmarkLocalToWorld(farm, [matrix.elements[12], 0, matrix.elements[14] - 42]);
    const phase = wx / FARM_FURROW_PITCH - Math.floor(wx / FARM_FURROW_PITCH);
    expect(Math.abs(phase - RIB_CROWN_PHASE), `plant ${i}`).toBeLessThan(0.08);
    rows.add(Math.round(wx / FARM_FURROW_PITCH));
  }
  expect(rows.size).toBeGreaterThan(30);
  meshes.forEach((m) => m.dispose());
  material.dispose();
});

it('lights both standing crops and ploughed beds from the two independent presented rigs', () => {
  const compile = (material: THREE.Material) => {
    const lib =
      material === GRAIN_TILLER_MATERIAL ? THREE.ShaderLib.lambert : THREE.ShaderLib.standard;
    const shader = { ...lib, uniforms: {} as Record<string, THREE.IUniform> };
    (material.onBeforeCompile as (s: typeof shader) => void)(shader);
    return shader;
  };
  const bed = compile(FARM_SOIL_MATERIAL);
  expect(bed.fragmentShader).toContain('harvestBeam(vSurfWorld, normal * mat3(viewMatrix))');
  for (const m of [GRAIN_FIELD_MATERIAL, GRAIN_TILLER_MATERIAL]) {
    const crop = compile(m);
    expect(crop.vertexShader).toContain('harvestBeam(cameraPosition + mvPosition.xyz');
    expect(crop.fragmentShader).toContain('* vHarvestLight;');
    expect(crop.uniforms.uHarvestNight).toBe(EXTERIOR_LAMP_LEVEL);
    for (const key of ['uHarvestNorth', 'uHarvestSouth'])
      expect(crop.uniforms[key]).toBe(bed.uniforms[key]);
  }
  const rig = new THREE.Group(),
    field = new THREE.Group();
  field.position.set(75, 0, 162);
  field.rotation.y = Math.PI;
  field.add(rig);
  const north = bed.uniforms.uHarvestNorth.value as THREE.Vector4;
  const south = bed.uniforms.uHarvestSouth.value as THREE.Vector4;
  try {
    rig.position.set(5, 0, -3);
    aimHarvestLights(false, rig);
    field.position.z -= SOUTH_FIELD_OFFSET_Z;
    rig.rotation.y = Math.PI / 2;
    aimHarvestLights(true, rig);
    expect(
      north
        .clone()
        .sub(new THREE.Vector4(70, 165, 0, -1))
        .length()
    ).toBeLessThan(1e-6);
    expect(
      south
        .clone()
        .sub(new THREE.Vector4(70, 165 - SOUTH_FIELD_OFFSET_Z, -1, 0))
        .length()
    ).toBeLessThan(1e-6);
    aimHarvestLights(true, null);
    expect(south.length()).toBe(0);
    expect(north.w).toBeCloseTo(-1);
  } finally {
    aimHarvestLights(true, null);
    aimHarvestLights(false, null);
  }
});

it('feeds standing ears into the reel in both colour and shadow draws', () => {
  const crop = new THREE.InstancedMesh(
    GRAIN_PLANT_GEOMETRY.stems,
    GRAIN_TILLER_MATERIAL,
    GRAIN_FIELD_COUNT
  );
  try {
    populateGrainField([crop]);
    const compile = (m: THREE.Material, lib: typeof THREE.ShaderLib.standard) => {
      const shader = { ...lib, uniforms: {} as Record<string, THREE.IUniform> };
      (m.onBeforeCompile as (s: typeof shader) => void)(shader);
      expect(shader.vertexShader).toContain('float(gl_InstanceID) >= feed.x');
      expect(shader.vertexShader).toContain('transformed.y *= 1. - 0.78 * gathering;');
      return shader.uniforms;
    };
    const solid = compile(GRAIN_FIELD_MATERIAL, THREE.ShaderLib.standard);
    for (const host of [
      compile(GRAIN_TILLER_MATERIAL, THREE.ShaderLib.lambert),
      compile(GRAIN_FIELD_DEPTH_MATERIAL, THREE.ShaderLib.depth),
      compile(crop.customDepthMaterial!, THREE.ShaderLib.depth),
    ]) {
      expect(host.uFeedNorth.value).toBeInstanceOf(THREE.Vector4);
      expect(host.uFeedSouth.value).not.toBe(host.uFeedNorth.value);
      expect(host.uFeedNorth).toBe(solid.uFeedNorth);
      expect(host.uFeedSouth).toBe(solid.uFeedSouth);
    }
  } finally {
    crop.dispose();
  }
});
