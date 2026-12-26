import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { readFileSync } from 'node:fs';
import {
  NEAR_CITY_AERIAL_CACHE_KEY,
  NEAR_CITY_CROWN_CLUMPS,
  NEAR_CITY_FORM,
  buildNearCityLayout,
  createNearCityCloudCrown,
  NEAR_CITY_MASONRY,
  UNIT_SASH,
  buildNearCitySpecs,
  buildNearCityTrees,
  buildUplandWood,
  UPLAND_FIR,
  buildNearCityWindows,
  nearCityChimneys,
  createNearCityPitchedRoof,
  nearCityBodyColour,
  nearCityFootprint,
  nearCityGroundSamples,
  nearCityRoofColour,
  nearCityRoofRise,
} from './NearHorizonCity';
import { sampleFoothillGroundHeight } from './foothillGround';
import { buildHillTownTrim, makeHillSash } from './hillTown';
import { RIDGE_ANCHORED_AERIAL_SPAN } from './OptimizedSkySystem';
import { WORLD_SURFACE_STRENGTH, WORLD_SURFACE_CACHE_KEY } from '../../utils/worldSurface';

describe('near horizon city layout', () => {
  it('keeps the full stepped rooflines apart and the trees clear of other houses', () => {
    const city = buildNearCitySpecs(),
      trees = buildNearCityTrees(city);
    // The front coping and attic shutter project 60 cm from the walls.
    const halfSpan = (b: (typeof city)[number], axis: number) =>
      (b.width / 2 + 0.6) * Math.abs(Math.cos(b.yaw - axis)) +
      (b.depth / 2 + 0.6) * Math.abs(Math.sin(b.yaw - axis));
    for (const [i, b] of city.entries()) {
      for (const q of city.slice(i + 1)) {
        const axes = [b.yaw, b.yaw + Math.PI / 2, q.yaw, q.yaw + Math.PI / 2];
        const separate = axes.some(
          (axis) =>
            Math.abs((b.x - q.x) * Math.cos(axis) - (b.z - q.z) * Math.sin(axis)) >
            halfSpan(b, axis) + halfSpan(q, axis)
        );
        expect(separate, 'overlapping houses at plot ' + i).toBe(true);
      }
      for (const t of trees) {
        const x = t.x - b.x,
          z = t.z - b.z,
          c = Math.cos(b.yaw),
          s = Math.sin(b.yaw);
        const u = Math.max(0, Math.abs(c * x - s * z) - b.width / 2 - 0.35);
        const v = Math.max(0, Math.abs(s * x + c * z) - b.depth / 2 - 0.35);
        expect(Math.hypot(u, v)).toBeGreaterThanOrEqual(t.radius);
      }
    }
  });

  it('keeps the stone treatment and the actual ridge air on all three substrates', () => {
    for (const material of NEAR_CITY_MASONRY) {
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<
        typeof material.onBeforeCompile
      >[0];
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.uCityAerial).toBe(RIDGE_ANCHORED_AERIAL_SPAN);
      expect(shader.uniforms.uSurfStrength).toBe(WORLD_SURFACE_STRENGTH);
      expect(shader.fragmentShader).toContain('uSurfStrength');
      expect(shader.fragmentShader).toContain('cityAerial');
      const key = material.customProgramCacheKey();
      expect(key).toContain(NEAR_CITY_AERIAL_CACHE_KEY);
      expect(key).toContain(WORLD_SURFACE_CACHE_KEY);
    }
  });

  it('pays for the gables from the former box windows and lights only the glass', () => {
    const city = buildNearCitySpecs();
    const trim = buildHillTownTrim(
      city.map((b) => ({ ...b, rise: nearCityRoofRise(b) })),
      nearCityChimneys(city)
    );
    const { map, emissiveMap } = makeHillSash();
    try {
      const panes = buildNearCityWindows(city);
      const triangles = trim.attributes.position.count / 3;
      expect(triangles).toBeGreaterThan(0);
      expect(triangles + (panes.length * UNIT_SASH.index!.count) / 3).toBeLessThan(
        12 * panes.length
      );
      const { width, height } = emissiveMap.image;
      const data = emissiveMap.image.data as Uint8Array;
      expect(emissiveMap.colorSpace).toBe(THREE.SRGBColorSpace);
      expect([width, height]).toEqual([map.image.width, map.image.height]);
      const level = (x: number, y: number) => data[4 * (y * width + x)];
      expect(level(21, 24)).toBeGreaterThan(0);
      for (const [x, y] of [
        [8, 23],
        [54, 40],
        [32, 40],
        [25, 35],
        [19, 61],
        [20, 2],
      ])
        expect(level(x, y)).toBe(0);
    } finally {
      trim.dispose();
      map.dispose();
      emissiveMap.dispose();
    }
  });

  it('keeps the distant woods rooted on the visible hill mesh, clear of the town and castle', () => {
    const lots = buildNearCitySpecs();
    const wood = buildUplandWood(lots);
    const castle = SITE_LAYOUT.landmarks.castle;
    const radius = (Math.hypot(...castle.footprint) * castle.scale) / 2;
    // Two forestry blocks (finHills); no fir stands alone in a pasture.
    expect(wood.length).toBeGreaterThan(300);
    expect((UPLAND_FIR.getIndex()!.count / 3) * wood.length).toBeLessThan(26000);
    let clearance = Infinity,
      castleGap = Infinity,
      drift = 0,
      edge = Infinity;
    for (const fir of wood) {
      const { x, y, z } = fir;
      edge = Math.min(edge, Math.hypot(x, z) - fir.radius);
      drift = Math.max(drift, Math.abs(sampleFoothillGroundHeight(x, z) - y));
      castleGap = Math.min(
        castleGap,
        Math.hypot(x - castle.position[0], z - castle.position[2]) - radius - fir.radius
      );
      for (const lot of lots)
        clearance = Math.min(
          clearance,
          Math.hypot(x - lot.x, z - lot.z) - Math.hypot(lot.width, lot.depth) / 2 - fir.radius
        );
    }
    expect(edge).toBeGreaterThan(SITE_LAYOUT.world.radius + 16);
    expect(drift).toBe(0);
    expect(clearance).toBeGreaterThan(0);
    expect(castleGap).toBeGreaterThan(0);
  });

  it('seals the pitched roofs with eight outward-facing triangles', () => {
    const geometry = createNearCityPitchedRoof();
    expect(geometry.getAttribute('position').count).toBe(24);
    expect(geometry.boundingBox!.min.toArray()).toEqual([-0.5, 0, -0.5]);
    expect(geometry.boundingBox!.max.toArray()).toEqual([0.5, 1, 0.5]);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    for (const x of [-0.4, 0, 0.4]) {
      ray.set(new THREE.Vector3(x, 3, 0), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(mesh)[0]?.point.y).toBeCloseTo(1 - 2 * Math.abs(x), 5);
    }
    for (const z of [-2, 2]) {
      ray.set(new THREE.Vector3(0, 0.4, z), new THREE.Vector3(0, 0, -Math.sign(z)));
      expect(Math.abs(ray.intersectObject(mesh)[0]?.point.z ?? 2)).toBeCloseTo(0.5, 5);
    }
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });

  it('varies roof pitch while retaining the industrial group', () => {
    const buildings = buildNearCitySpecs();
    const pitched = buildings.filter((b) => b.roofStyle !== 2);
    const flat = buildings.filter((b) => b.roofStyle === 2);
    expect(pitched.length).toBeGreaterThan(0);
    expect(flat.length).toBeGreaterThan(0);
    expect(pitched.length + flat.length).toBe(42);
    for (const b of pitched) {
      expect(nearCityRoofRise(b)).toBeGreaterThanOrEqual(1.5);
      expect(nearCityRoofRise(b)).toBeLessThanOrEqual(3.6);
    }
    expect(nearCityRoofRise({ ...buildings[0], width: 8, roofStyle: 0 })).toBeGreaterThan(
      nearCityRoofRise({ ...buildings[0], width: 8, roofStyle: 1 })
    );
  });

  // packing (940,120)-(1960,300), final-med-12: one tall tower with a gable end
  // to camera, repeated 27 of 42 times in near-identical greys. A town skyline
  // mixes towers, slabs and terraces, ridges both ways and a real palette.
  // Working if no single silhouette class dominates and the palette is varied.
  it('mixes towers, slabs and terraces rather than repeating one tower', () => {
    const buildings = buildNearCitySpecs();
    const tower = buildings.filter((b) => b.height / b.width > 1.6).length;
    const wide = buildings.filter((b) => b.width >= 12).length;
    expect(tower).toBeLessThanOrEqual(buildings.length * 0.4);
    expect(wide).toBeGreaterThanOrEqual(buildings.length * 0.3);
    const pitched = buildings.filter((b) => b.roofStyle !== 2);
    const alongFacade = pitched.filter((b) => b.ridgeAxis === 1).length;
    expect(alongFacade).toBeGreaterThanOrEqual(pitched.length * 0.4);
    expect(alongFacade).toBeLessThan(pitched.length);
    const bodies = new Set(buildings.map((b) => nearCityBodyColour(b).getHexString()));
    const roofs = new Set(pitched.map((b) => nearCityRoofColour(b).getHexString()));
    expect(bodies.size).toBeGreaterThanOrEqual(6);
    expect(roofs.size).toBeGreaterThanOrEqual(3);
  });

  it('spans a ridge-parallel roof across the depth it actually covers', () => {
    const [building] = buildNearCitySpecs();
    const across = { ...building, roofStyle: 0, width: 16, depth: 7, ridgeAxis: 1 };
    const gable = { ...across, ridgeAxis: 0 };
    expect(nearCityRoofRise(across)).toBeCloseTo(7 * 0.32, 6);
    expect(nearCityRoofRise(gable)).toBe(3.6);
  });

  it('seats larger town panes on the actual front and side faces', () => {
    const buildings = buildNearCitySpecs();
    const windows = buildNearCityWindows(buildings);
    expect(buildNearCityWindows(buildings)).toEqual(windows);
    // Hillside buildings add a downhill storey; every pane is still one instanced draw.
    expect(windows.length).toBeLessThan(1100);
    for (const b of buildings) {
      const faces = new Set<number>();
      for (const w of buildNearCityWindows([b])) {
        const face = Math.round((w.yaw - b.yaw) / (Math.PI / 2));
        faces.add(face);
        const projection = (w.x - b.x) * Math.sin(w.yaw) + (w.z - b.z) * Math.cos(w.yaw);
        expect(projection).toBeCloseTo((face === 0 ? b.depth : b.width) / 2 + 0.05, 6);
        expect(w.y + w.height / 2).toBeLessThan(b.baseY + b.height - 0.8);
        expect(w.height).toBe(0.9);
        expect(w.width).toBeLessThanOrEqual(1.3);
      }
      expect([...faces].sort()).toEqual(b.roofStyle === 2 ? [0] : [-1, 0, 1]);
    }
  });

  it('places no pane inside the hill on walls that run up the slope', () => {
    const buildings = buildNearCitySpecs();
    // Some plots do climb the ridge: the plinth takes more than a storey of slope.
    expect(buildings.some((b) => b.baseY - b.footingY > 2.5)).toBe(true);
    for (const w of buildNearCityWindows(buildings)) {
      const outside = sampleFoothillGroundHeight(
        w.x + Math.sin(w.yaw) * 0.6,
        w.z + Math.cos(w.yaw) * 0.6
      );
      expect(w.y - w.height / 2).toBeGreaterThanOrEqual(outside + 0.25);
    }
  });

  it('keeps instance colours independent of absent vertex colours', () => {
    const source = readFileSync('src/components/environment/NearHorizonCity.tsx', 'utf8');
    const bodyMaterial = source.match(
      /const CITY_BODY_MATERIAL = new THREE\.MeshStandardMaterial\(\{([\s\S]*?)\}\)/
    )?.[1];
    expect(bodyMaterial).toBeDefined();
    expect(bodyMaterial).not.toMatch(/vertexColors:\s*true/);
    expect(source).toContain('bodies.setColorAt(');
  });

  it('is deterministic, finite, and outside the operational yard', () => {
    const first = buildNearCitySpecs();
    expect(buildNearCitySpecs()).toEqual(first);
    expect(first).toHaveLength(42);
    first.forEach((building) => {
      expect(Object.values(building).every(Number.isFinite)).toBe(true);
      expect(Math.hypot(building.x, building.z)).toBeGreaterThanOrEqual(350);
      expect(Math.hypot(building.x, building.z)).toBeLessThanOrEqual(390);
      expect(building.height).toBeGreaterThanOrEqual(6.5);
      expect(building.height).toBeLessThan(45);
      expect(building.width).toBeGreaterThanOrEqual(5.5);
      expect(building.districtBand).toBeGreaterThanOrEqual(0);
      expect(building.districtBand).toBeLessThanOrEqual(2);
      expect(building.roofStyle).toBeGreaterThanOrEqual(0);
      expect(building.roofStyle).toBeLessThanOrEqual(2);
    });
  });

  it('uses three depth bands rather than a flat skyline arc', () => {
    const radiiByBand = new Map<number, number[]>();
    buildNearCitySpecs().forEach((building) => {
      const radii = radiiByBand.get(building.districtBand) ?? [];
      radii.push(Math.hypot(building.x, building.z));
      radiiByBand.set(building.districtBand, radii);
    });

    expect([...radiiByBand.keys()].sort()).toEqual([0, 1, 2]);
    expect(Math.max(...radiiByBand.get(0)!)).toBeLessThan(Math.min(...radiiByBand.get(1)!));
    expect(Math.max(...radiiByBand.get(1)!)).toBeLessThan(Math.min(...radiiByBand.get(2)!));
  });

  it('stands the town out on the foothills, beyond the valley floor', () => {
    // The foothill ring's foot is world.radius + 16; every footprint is past it.
    for (const building of buildNearCitySpecs())
      for (const [x, z] of nearCityFootprint(building))
        expect(Math.hypot(x, z)).toBeGreaterThan(SITE_LAYOUT.world.radius + 16);
  });

  // Seated at its lowest corner, every building had its uphill side sunk 1.3 to
  // 4.4 m into the slope, so from the mill the hill cut diagonally across the
  // ground floors (Nell: "the hills clip into it"). A hill-town building stands
  // on a stone plinth instead: its walls start above the highest ground under
  // it, and the plinth runs down to the lowest.
  // Working if no ground rises inside any wall and no plinth hangs over air.
  it('keeps the hill out of every wall, on a plinth down to the lowest ground', () => {
    // Rays through the shipped ridge meshes, the same ones the renderer draws.
    const violations: string[] = [];
    let deepest = 0;
    for (const [index, building] of buildNearCitySpecs().entries()) {
      const ground = nearCityGroundSamples(building).map(([x, z]) =>
        sampleFoothillGroundHeight(x, z)
      );
      const highest = Math.max(...ground);
      const lowest = Math.min(...ground);
      if (highest > building.baseY + 1e-6)
        violations.push(
          `${index}: hill ${(highest - building.baseY).toFixed(2)} m inside the walls`
        );
      if (building.footingY > lowest + 1e-6)
        violations.push(`${index}: plinth ${(building.footingY - lowest).toFixed(2)} m over air`);
      // Each building still stands its authored 6.5 m or more above the slope.
      if (building.height < 6.5 - 1e-6) violations.push(`${index}: ${building.height} m tall`);
      deepest = Math.max(deepest, building.baseY - building.footingY);
    }
    expect(violations).toEqual([]);
    // The town genuinely stands on a slope, not on a flat shelf.
    expect(deepest).toBeGreaterThan(1);
  });

  it.each([64, 128])('never buries a foot in the valley terrain at %i segments', (segments) => {
    // Out here the valley mesh lies under the ridge; it must not rise above a base.
    const violations: string[] = [];
    for (const [index, building] of buildNearCitySpecs().entries())
      for (const [x, z] of nearCityFootprint(building)) {
        const valley = SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(x, z, segments);
        if (valley > building.baseY + 0.05) violations.push(`${index}: valley ${valley}`);
      }
    expect(violations).toEqual([]);
  });

  it('takes its footing from the ground sampler it is given', () => {
    const flat = buildNearCitySpecs(42, () => 3);
    expect(flat.every((building) => building.baseY === 3)).toBe(true);
  });

  it('stays clear of the authored castle footprint', () => {
    const castle = SITE_LAYOUT.landmarks.castle;
    const castleClearance = Math.max(...castle.footprint) * castle.scale * 0.5;
    buildNearCitySpecs().forEach((building) => {
      expect(
        Math.hypot(building.x - castle.position[0], building.z - castle.position[2])
      ).toBeGreaterThan(castleClearance);
    });
  });

  // packing top centre, receiving top left (runtime-triage-20261106): the town
  // read as a pale strip of boxes over its hill, under scene fog at about 0.42
  // while the hill itself carried the anchored ridge haze of 0.1-0.2.
  describe('seated in its hillside', () => {
    it('takes the anchored ridge haze in place of scene fog, on every city material', () => {
      const source = readFileSync('src/components/environment/NearHorizonCity.tsx', 'utf8');
      expect(source).toContain("'#include <fog_fragment>'");
      expect(source).toContain('shader.uniforms.uCityAerial = RIDGE_ANCHORED_AERIAL_SPAN');
      expect(source).toContain('vec3(0.80, 1.00, 1.20)');
      for (const material of [
        'CITY_BODY_MATERIAL',
        'CITY_PLINTH_MATERIAL',
        'CITY_ROOF_MATERIAL',
        'CITY_PITCHED_ROOF_MATERIAL',
        'CITY_WINDOW_MATERIAL',
        'CITY_MECHANICAL_MATERIAL',
        'CITY_STACK_MATERIAL',
        'CITY_TREE_MATERIAL',
      ])
        expect(source).toMatch(new RegExp(`applyNearCityAerial\\(${material}, (true|false)\\)`));
      expect(NEAR_CITY_AERIAL_CACHE_KEY).toMatch(/^millos-near-city-aerial-v\d+$/);
    });

    it('roots every tree crown below the ground it stands on', () => {
      const trees = buildNearCityTrees(buildNearCitySpecs());
      expect(trees.length).toBeGreaterThan(30);
      for (const tree of trees) {
        const ground = sampleFoothillGroundHeight(tree.x, tree.z);
        expect(tree.y - tree.height).toBeLessThan(ground);
        expect(tree.y).toBeGreaterThan(ground);
        expect(Math.hypot(tree.x, tree.z)).toBeGreaterThan(SITE_LAYOUT.world.radius + 16);
      }
    });

    it('breaks the pitched roofline with chimneys that clear the ridge', () => {
      const buildings = buildNearCitySpecs();
      const chimneys = nearCityChimneys(buildings);
      const pitched = buildings.filter((b) => b.roofStyle !== 2);
      expect(chimneys.length).toBeGreaterThan(pitched.length * 0.3);
      expect(chimneys.length).toBeLessThan(pitched.length);
      for (const chimney of chimneys) {
        const owner = [...pitched].sort(
          (a, b) =>
            Math.hypot(a.x - chimney.x, a.z - chimney.z) -
            Math.hypot(b.x - chimney.x, b.z - chimney.z)
        )[0];
        expect(owner).toBeDefined();
        const ridge = owner.baseY + owner.height - 0.85 + nearCityRoofRise(owner);
        expect(chimney.y + chimney.height / 2).toBeGreaterThan(ridge + 0.9);
        expect(chimney.y - chimney.height / 2).toBeLessThan(ridge);
      }
    });
  });

  // Judge #1 (c5art packing, overview, interior): "a flat card". Every lot
  // faced the mill, so the site saw one wall per building, all in one light.
  describe('the formed town (atmCityForm)', () => {
    const plain = buildNearCityLayout(false);
    const formed = buildNearCityLayout(true);

    it('leaves the plain town exactly as it was', () => {
      expect(plain.buildings).toEqual(buildNearCitySpecs());
      expect(plain.buildings.every((b) => b.spire === 0)).toBe(true);
    });

    it('turns lots off the mill so two walls show, on the same lots', () => {
      expect(formed.buildings).toHaveLength(42);
      const turns = formed.buildings.map((b, i) => Math.abs(b.yaw - plain.buildings[i].yaw));
      expect(turns.filter((t) => t > 0.12).length).toBeGreaterThan(14);
      formed.buildings.forEach((b, i) => {
        expect(b.x).toBe(plain.buildings[i].x);
        expect(Math.abs(b.yaw - Math.atan2(-b.x, -b.z))).toBeLessThanOrEqual(0.45 + 1e-9);
      });
    });

    it('keeps the hill out of every turned wall and every pane above grade', () => {
      for (const building of formed.buildings) {
        const ground = nearCityGroundSamples(building).map(([x, z]) =>
          sampleFoothillGroundHeight(x, z)
        );
        expect(Math.max(...ground)).toBeLessThanOrEqual(building.baseY + 1e-6);
        expect(building.footingY).toBeLessThanOrEqual(Math.min(...ground) + 1e-6);
        expect(Math.hypot(building.x, building.z)).toBeGreaterThanOrEqual(350);
        expect(Math.hypot(building.x, building.z)).toBeLessThanOrEqual(390);
      }
      expect(formed.windows.length).toBeLessThan(1100);
      for (const w of formed.windows) {
        const outside = sampleFoothillGroundHeight(
          w.x + Math.sin(w.yaw) * 0.6,
          w.z + Math.cos(w.yaw) * 0.6
        );
        expect(w.y - w.height / 2).toBeGreaterThanOrEqual(outside + 0.25);
      }
    });

    it('breaks the roofline with a spired church tower and a mill stack', () => {
      const church = formed.buildings.filter((b) => b.spire === 1);
      expect(church).toHaveLength(1);
      expect(nearCityRoofRise(church[0])).toBe(NEAR_CITY_FORM.church.spireRise);
      // Two crossed fins over the tower, and only belfry panes on it.
      const fins = formed.roofs.filter((r) => r.x === church[0].x && r.z === church[0].z);
      expect(fins).toHaveLength(2);
      expect(Math.abs(fins[1].yaw - fins[0].yaw)).toBeCloseTo(Math.PI / 2, 6);
      expect(buildNearCityWindows(church).length).toBeLessThanOrEqual(3);
      expect(nearCityChimneys(church)).toEqual([]);
      const tallest = Math.max(...formed.stacks.map((s) => s.height));
      expect(tallest).toBe(NEAR_CITY_FORM.millStack[0]);
      expect(Math.max(...plain.stacks.map((s) => s.height))).toBeLessThan(4);
    });

    it('builds crowns as clumps on a trunk that reaches into the ground', () => {
      const crown = createNearCityCloudCrown();
      crown.computeBoundingBox();
      // The tree is seated with its unit centre 0.8 of its height above ground.
      expect(crown.boundingBox!.min.y).toBeLessThan(-0.8);
      expect(crown.boundingBox!.max.y).toBeLessThanOrEqual(1.05);
      expect(crown.getAttribute('color').count).toBe(crown.getAttribute('position').count);
      expect(crown.index!.count / 3).toBeLessThanOrEqual(NEAR_CITY_CROWN_CLUMPS.length * 80 + 12);
      crown.dispose();
    });
  });
});
