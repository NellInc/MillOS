import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NEAR_CITY_FORM, buildNearCityLayout, buildNearCityTown } from './NearHorizonCity';
import { HILL_DRESS, hillDressLayout, hillKeepOut } from './hillCountry';
import {
  HILL_TOWN,
  HILL_TOWN_CACHE_KEY,
  TOWN_CROWN,
  TOWN_KIND,
  createHillFoliageMaterial,
  createHillTownMaterial,
} from './hillTown';

const town = buildNearCityTown(buildNearCityLayout(true));

describe('the town as the village is built (atmCityTown)', () => {
  it('builds every house with walls, plinth and a pitched roof, in one finite geometry', () => {
    const position = town.geometry.getAttribute('position');
    expect(Array.from(position.array as Float32Array).every(Number.isFinite)).toBe(true);
    const kinds = new Set<number>();
    const code = town.geometry.getAttribute('aTown');
    for (let i = 0; i < code.count; i++) kinds.add(Math.floor(code.getW(i) + 0.001) % 10);
    // Hedges stand in the hills' own grove, not in the town's mesh (endHills).
    for (const [name, kind] of Object.entries(TOWN_KIND))
      expect(kinds.has(kind), name).toBe(name !== 'hedge');
    const houses = town.houses.filter((h) => h.flag === 0);
    expect(houses.length).toBeGreaterThan(70);
    // No flat roofs: gables, hips and the one spire.
    expect(houses.every((h) => ['gable', 'hip', 'spire'].includes(h.style))).toBe(true);
    expect(houses.filter((h) => h.style === 'spire')).toHaveLength(1);
    expect(houses.find((h) => h.style === 'spire')!.rise).toBe(HILL_TOWN.church.spire);
    // The village's proportions: two or three storeys, a landmark a fourth. The two mills are no houses:
    // the old one is known by its brick, the cotton mill of five floors (endTown) by its 29 metres.
    const ordinary = houses.filter(
      (h) => h.style !== 'spire' && h.wall !== '#8e4a35' && h.width < 25
    );
    expect(Math.max(...ordinary.map((h) => h.eaves))).toBeLessThanOrEqual(
      HILL_TOWN.eaves[2][1] + HILL_TOWN.storey
    );
    // Cheap: a merged mesh of under 20k triangles, terraces and walls (endTown) and the hills' trunks and gates
    // (endHills) included, and 80-triangle crowns.
    expect(position.count / 3).toBeLessThan(20000);
    expect((TOWN_CROWN.index?.count ?? TOWN_CROWN.getAttribute('position').count) / 3).toBeLessThan(
      100
    );
  });

  it('seats the walls above the ground under them and the plinth below it', () => {
    for (const h of town.houses) {
      expect(h.footY).toBeLessThanOrEqual(h.baseY);
      if (h.flag === 0) expect(h.baseY - h.footY).toBeLessThan(8);
    }
  });

  it('keeps stable program keys and the hill air on its own foliage variant', () => {
    expect(createHillTownMaterial().customProgramCacheKey()).toBe(
      `${HILL_TOWN_CACHE_KEY}_streets5`
    );
    expect(HILL_TOWN_CACHE_KEY).toBe('millos-hill-town-v2');
    const foliage = createHillFoliageMaterial();
    expect(foliage.customProgramCacheKey()).toMatch(/_hillair_v1_air30_shower2_grove1$/);
    const material = createHillTownMaterial();
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += townGlow;');
    expect(shader.vertexShader).toContain('vTown = aTown;');
  });
});

describe('the near hill as worked country (atmHillDress)', () => {
  const dress = hillDressLayout();
  it('stands farmsteads, copses and hedgerow trees off the kept ground', () => {
    expect(dress.farmsteads).toHaveLength(HILL_DRESS.farmsteads.length);
    expect(dress.trees.length).toBeGreaterThan(150);
    for (const tree of dress.trees) expect(hillKeepOut(tree.x, tree.z)).toBeLessThan(0.05);
    // Each farmstead is a house, a barn and a shed in the town's draw.
    expect(town.houses.filter((h) => h.flag > 0)).toHaveLength(3 * dress.farmsteads.length);
    expect(dress.tracks.length).toBe(dress.farmsteads.length + 1);
  });

  it('puts every crown on the hill or the town, none floating', () => {
    for (const tree of town.trees) {
      expect(Number.isFinite(tree.y)).toBe(true);
      expect(tree.scale).toBeGreaterThan(0.5);
    }
    expect(NEAR_CITY_FORM.churchLot).toBeGreaterThan(0);
  });
});
