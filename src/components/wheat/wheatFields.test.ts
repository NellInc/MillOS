// @vitest-environment node
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createHarvestSample,
  FIELD_CENTRE_Z,
  HALF_CROP,
  HARVEST_LANES,
  harvestSource,
  sampleFarmHarvest,
} from '../../simulation/farmHarvest';
import { sampleValleySeason, WHEAT_STARTS } from '../../simulation/valleySeason';
import { VALLEY_YEAR, valleyYears } from '../../runtime/valleyYear';
import { createPlotMemory, restingPlot } from './harvestRest';
import {
  drilledStubble,
  marginClumps,
  placePatch,
  ploughFront,
  RAGGED,
  wheatRoots,
} from './wheatFields';
import { BALE_COUNT, placeBale, strawBale } from './strawBale';
import { wheatDepthMaterial, wheatMaterial } from './wheatMaterial';
import {
  castSheavesOnly,
  fringeRise,
  PATCH,
  wheatGeometry,
  wheatStage,
  wheatTint,
} from './wheatPlants';
import { GROUND, TILLAGE, wheatGroundMaterial } from './wheatSoil';

const roots = wheatRoots();

describe('the drills', () => {
  it('stands every patch inside the lane whose knife cuts it, last cut first', () => {
    expect(roots.length).toBeGreaterThan(780);
    expect(roots.length).toBeLessThan(830);
    roots.forEach((root, i) => {
      if (i) expect(root.cut).toBeLessThanOrEqual(roots[i - 1].cut);
      const lane = Math.floor(root.cut * HARVEST_LANES.length);
      expect(Math.abs(root.x - HARVEST_LANES[lane])).toBeLessThan(1.5);
      expect(Math.abs(root.z - FIELD_CENTRE_Z)).toBeLessThan(HALF_CROP + RAGGED);
    });
  });

  it('ends its drills raggedly, with no ruled line', () => {
    const ends = new Map<number, number>();
    for (const { x, z } of roots) {
      const drill = Math.round(x / PATCH.x);
      ends.set(drill, Math.max(ends.get(drill) ?? -99, z));
    }
    const all = [...ends.values()];
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.5);
  });

  it('falls to the knife as the combine passes, not before and not much after', () => {
    const pose = createHarvestSample();
    for (let t = 1.5; t < 3.24; t += 0.01) {
      sampleFarmHarvest(t, pose);
      if (!pose.cutting) continue;
      const lane = roots.filter((r) => Math.abs(r.x - pose.x) < 1.5);
      const sign = pose.pass % 2 ? 1 : -1;
      const knife = pose.z + sign * 1.65;
      for (const root of lane) {
        const ahead = (root.z - knife) * sign;
        if (root.cut > pose.fraction) expect(ahead).toBeGreaterThan(-RAGGED - 0.1);
        else expect(ahead).toBeLessThan(RAGGED + 0.1);
      }
    }
  });

  it('keeps bales, margins and the plough clear of where the wheels run', () => {
    const node = new THREE.Object3D();
    for (let i = 0; i < BALE_COUNT; i++) {
      placeBale(node, i);
      expect(Math.abs(node.position.z - FIELD_CENTRE_Z)).toBeLessThan(HALF_CROP - 1);
      // The combine parks at the start of its first lane.
      expect(Math.hypot(node.position.x - HARVEST_LANES[0], node.position.z + 10)).toBeGreaterThan(
        4
      );
    }
    const pose = createHarvestSample();
    const clumps = marginClumps();
    for (let t = 1.25; t < 3.25; t += 0.004) {
      sampleFarmHarvest(t, pose);
      for (const { x, z } of clumps)
        expect(Math.hypot(x - pose.x, z - pose.z)).toBeGreaterThan(1.6);
    }
    expect(ploughFront(1)).toBeGreaterThan(HARVEST_LANES[7]);
    expect(ploughFront(0)).toBeLessThan(HARVEST_LANES[0]);
  });
});

describe('the plants', () => {
  it('costs less than the stools it replaces, near, far and in the shadow', () => {
    const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3;
    expect(triangles(wheatGeometry('eared', true))).toBeLessThan(700);
    expect(wheatGeometry('eared', true).userData.shade / 3).toBeLessThanOrEqual(16);
    for (const stage of ['eared', 'leafy'] as const)
      expect(triangles(wheatGeometry(stage, false))).toBeLessThanOrEqual(8);
    expect(triangles(wheatGeometry('seedlings', false))).toBeLessThan(80);
    expect(triangles(drilledStubble())).toBeLessThan(80);
    expect(triangles(strawBale())).toBeLessThan(900);
  });

  it('is finite, rooted and closed up with its neighbours at every stage', () => {
    for (const stage of ['eared', 'leafy', 'seedlings'] as const)
      for (const near of [true, false]) {
        const g = wheatGeometry(stage, near);
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        expect(min.y).toBeGreaterThan(-0.01);
        expect(min.y).toBeLessThan(0.02);
        for (const { array } of Object.values(g.attributes))
          expect(Array.from(array).every(Number.isFinite)).toBe(true);
        if (stage === 'eared') {
          expect(max.x - min.x).toBeGreaterThan(PATCH.x);
          expect(max.z - min.z).toBeGreaterThan(PATCH.z);
        }
      }
  });

  it('draws only the sheaves into the shadow, then everything again', () => {
    const mesh = new THREE.Mesh(wheatGeometry('eared', true));
    castSheavesOnly(mesh);
    const call = (hook: 'onBeforeShadow' | 'onAfterShadow') =>
      (mesh[hook] as unknown as (...a: unknown[]) => void)(0, 0, 0, 0, mesh.geometry);
    call('onBeforeShadow');
    expect(mesh.geometry.drawRange.count).toBe(mesh.geometry.userData.shade);
    call('onAfterShadow');
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
  });

  it('turns from green to gold, and meets its height at each change of plant', () => {
    const green = wheatTint(new THREE.Color(), { height: 0.6, ripeness: 0, ears: 0 }, 0.5);
    const gold = wheatTint(new THREE.Color(), { height: 1, ripeness: 1, ears: 1 }, 0.5);
    expect(green.g).toBeGreaterThan(green.r);
    expect(gold.r).toBeGreaterThan(gold.g);
    expect(gold.g).toBeGreaterThan(gold.b * 1.6);
    expect(wheatStage(1, 1)).toEqual({ stage: 'eared', scale: 1 });
    expect(wheatStage(0.13, 0).stage).toBe('seedlings');
    // As tall drawn after the ears come as before.
    const drawn = (height: number, ears: number, near: boolean) => {
      const { stage, scale } = wheatStage(height, ears);
      const y = Array.from(wheatGeometry(stage, near).getAttribute('position').array)
        .filter((_, i) => i % 3 === 1)
        .sort((a, b) => a - b);
      return scale * y[Math.floor(y.length * 0.95)];
    };
    for (const near of [true, false])
      expect(Math.abs(drawn(0.81, 0.021, near) - drawn(0.81, 0.02, near))).toBeLessThan(0.08);
    expect(fringeRise(0.021)).toBeLessThan(0.1);
    expect(fringeRise(1)).toBe(1);
  });
});

describe('the shaders', () => {
  // `replace` fails silently, and a term that is not there costs nothing and shows nothing.
  const compile = (
    material: THREE.Material,
    lib: { vertexShader: string; fragmentShader: string }
  ) => {
    const shader = { ...lib, uniforms: {} as Record<string, THREE.IUniform> };
    (material.onBeforeCompile as (s: typeof shader) => void)(shader);
    return shader;
  };

  it('puts the reel, the lamps, the new growth and the light into the crop', () => {
    const crop = compile(wheatMaterial(), THREE.ShaderLib.lambert);
    for (const part of ['uFeedNorth.w', 'wheatRise', 'vWheatRise =', 'harvestBeam(cameraPosition'])
      expect(crop.vertexShader).toContain(part);
    for (const part of [
      'wheatFresh',
      'vWheatGust;',
      'nonPerturbedNormal = normal;',
      '* vHarvestLight;',
    ])
      expect(crop.fragmentShader).toContain(part);
    // It takes shade from above its ears, never from its own sheaves; and only where there are
    // shadows: without them (Low) three.js declares no worldPosition, and the wheat was not drawn.
    const shaded =
      /#ifdef USE_SHADOWMAP[^#]*worldPosition\.y \+= [^#]+#endif\s+#include <shadowmap_vertex>/;
    expect(crop.vertexShader).toMatch(shaded);
    expect(crop.vertexShader.replace(shaded, '')).not.toContain('worldPosition');
    const shade = compile(wheatDepthMaterial(), THREE.ShaderLib.depth);
    expect(shade.vertexShader).toContain('uFeedNorth.w');
    expect(wheatMaterial().customProgramCacheKey()).toBe(wheatMaterial().customProgramCacheKey());
  });

  it('puts the plough and the lamps into the ground, and no ribs', () => {
    const ground = wheatGroundMaterial();
    const shader = compile(ground, THREE.ShaderLib.standard);
    expect(shader.fragmentShader).toContain('uniform vec3 uTillage;');
    expect(shader.fragmentShader).toContain('float turned = inside');
    expect(shader.fragmentShader).toContain('harvestBeam(vSurfWorld');
    expect(shader.uniforms.uTillage).toBe(TILLAGE);
    expect(ground.userData.millosWorldSurface.uSurfDeck.value.x).toBe(0);
  });
});

it('fades the ground out before every side of its picture, and covers it under the drills', () => {
  const { data, width, height } = (wheatGroundMaterial().map as THREE.DataTexture).image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  const alpha = (px: number, py: number) => data[(py * width + px) * 4 + 3];
  for (let x = 0; x < width; x++) expect(Math.max(alpha(x, 0), alpha(x, height - 1))).toBe(0);
  for (let y = 0; y < height; y++) expect(Math.max(alpha(0, y), alpha(width - 1, y))).toBe(0);
  let bare = 0;
  for (const { x, z } of roots) {
    const px = Math.round(((x - GROUND.x) / GROUND.width + 0.5) * width),
      py = Math.round(((z - GROUND.z) / GROUND.depth + 0.5) * height);
    if (alpha(px, py) < 90) bare++;
  }
  // Only at the ragged ends of the drills does grass come in among the straw.
  expect(bare / roots.length).toBeLessThan(0.06);
});

describe('a plot through the year', () => {
  const at = (
    memory: ReturnType<typeof createPlotMemory>,
    hours: number,
    years: number,
    pinned = false
  ) => {
    const pose = sampleFarmHarvest(hours);
    const rest = restingPlot(memory, years, sampleValleySeason(years), pose, pinned);
    return { pose, rest: rest && { ...rest } };
  };

  it('leaves the harvest exactly as it was in ripe wheat', () => {
    const memory = createPlotMemory();
    for (let t = 1; t < 9; t += 0.03) {
      const { pose, rest } = at(memory, t, 0);
      expect(rest).toBeNull();
      expect(pose).toEqual(sampleFarmHarvest(t));
    }
  });

  it('finishes its circuit, drives home and parks clear of the crop', () => {
    const memory = createPlotMemory();
    expect(at(memory, 2.5, 0.09).rest).toBeNull();
    // The year moves on in the middle of a circuit: the combine finishes it.
    expect(at(memory, 3.1, 0.11).rest).toBeNull();
    const home = at(memory, 3.3, 0.12);
    expect(home.pose.returning).toBe(true);
    expect(home.rest).toMatchObject({ crop: 0, stubble: 1, cleared: 0, bales: 0 });
    const parked = at(memory, 3.7, 0.12);
    expect(parked.pose.returning).toBe(false);
    expect(parked.pose.x).toBe(HARVEST_LANES[0]);
    expect(Math.abs(parked.pose.z - FIELD_CENTRE_Z)).toBeGreaterThan(HALF_CROP + 1.65);
    // The way home ends where it stands.
    const end = sampleFarmHarvest(3.4999);
    expect(Math.hypot(end.x - parked.pose.x, end.z - parked.pose.z)).toBeLessThan(0.05);
  });

  it('follows the wheat, and starts again from a full field', () => {
    const memory = createPlotMemory();
    const rest = (years: number) => at(memory, 5, years, true).rest;
    expect(rest(0.2)).toMatchObject({ crop: 0, stubble: 1, cleared: 1, bales: 1 });
    // The last bale has gone before the plough comes.
    expect(rest(0.2299)).toMatchObject({ stubble: 1, bales: 0 });
    expect(rest(0.25)!.stubble).toBeGreaterThan(0);
    expect(rest(0.25)!.stubble).toBeLessThan(1);
    expect(rest(0.32)).toMatchObject({ crop: 0, stubble: 0, bales: 0 });
    expect(rest(0.5)).toMatchObject({ crop: 1, stubble: 0 });
    expect(rest(0)).toBeNull();

    const live = createPlotMemory();
    at(live, 5.2, 0.92);
    const ripe = WHEAT_STARTS.gold + 0.001;
    expect(at(live, 5.22, ripe).rest).toMatchObject({ crop: 1, height: 1, stubble: 0 });
    // The first quarter hour of the next circuit was a drive home; there is none.
    const waiting = at(live, 5.3, ripe);
    expect(waiting.rest).toMatchObject({ crop: 1, height: 1, stubble: 0 });
    expect(waiting.pose.x).toBe(HARVEST_LANES[0]);
    expect(at(live, 5.55, ripe).rest).toBeNull();
  });

  it('goes on with its circuit when hours held for rain come back at once', () => {
    for (const [before, after, cutting] of [
      [0.09, 0.11, true],
      [0.92, WHEAT_STARTS.gold + 0.001, false],
    ] as const) {
      const memory = createPlotMemory();
      expect(at(memory, 2.5, before).rest === null).toBe(cutting);
      // Six hours on, the same place in the field three circuits later.
      expect(at(memory, 8.501, after).rest === null).toBe(cutting);
      // The next circuit follows the year.
      at(memory, 9.3, after);
      expect(at(memory, 9.8, after).rest === null).toBe(!cutting);
    }
  });

  afterEach(() => {
    VALLEY_YEAR.value = -1;
  });
  it('never touches the loads counted from the harvest', () => {
    const loads = () => [3, 11, 21].map((hour) => harvestSource({ day: 4, hour }));
    const before = loads();
    for (const year of [0.15, 0.3, 0.5, 0.9]) {
      VALLEY_YEAR.value = year;
      expect(valleyYears()).toBe(year);
      expect(loads()).toEqual(before);
    }
  });
});

it('sets a patch along its drill either way round', () => {
  const node = new THREE.Object3D();
  for (const root of roots.slice(0, 50)) {
    placePatch(node, root);
    expect(Math.abs(Math.sin(node.rotation.y))).toBeLessThan(0.06);
  }
});
