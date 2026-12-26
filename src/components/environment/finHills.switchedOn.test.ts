import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E7,E1,E2,E12,finHills'));

import '../../test/blankPictures';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { roadTunnelGloom, GLOOM_AIR_KEY } from '../scenery/roadTunnelGloom';
import { buildAlpineRange } from './alpineRange';
import { sampleFoothillGroundHeight } from './foothillGround';
import { createHillCountryMaterial, hillDressLayout, hillKeepOut, hillSownAt } from './hillCountry';
import { createHillTownMaterial } from './hillTown';
import { buildPlantations, PLANTATIONS } from './hillWoods';
import { buildNearCityLayout, buildNearCityTown } from './NearHorizonCity';
import { createAlpineRangeMaterial, FAR_RANGE_SPEC } from './OptimizedSkySystem';

const compiled = (material: THREE.Material, lib: 'standard' | 'basic') => {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib[lib].vertexShader,
    fragmentShader: THREE.ShaderLib[lib].fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
};

describe('the hills, the range and the tunnel (finHills)', { timeout: 60_000 }, () => {
  it('ends the valley in rounded moor under 80 m, with no snow', () => {
    const data = buildAlpineRange(FAR_RANGE_SPEC);
    const { columns, rows, baseY } = FAR_RANGE_SPEC;
    expect(Math.max(...data.ridgeSnow)).toBe(0);
    const line = Array.from({ length: columns }, (_, c) =>
      Math.max(...data.heights.slice(c * rows, (c + 1) * rows))
    );
    expect(Math.max(...line)).toBeLessThan(baseY + 80);
    expect(Math.max(...line)).toBeGreaterThan(baseY + 55);
    // A back is broad: 30 m either side of any summit it has fallen by a tenth at most.
    const step = (Math.PI * 2 * FAR_RANGE_SPEC.radius) / columns;
    const reach = Math.max(1, Math.round(30 / step));
    line.forEach((y, c) => {
      const at = (o: number) => line[(c + o + columns) % columns];
      const top = [-3, -2, -1, 1, 2, 3].every((o) => at(o) <= y);
      if (top) expect((y - Math.min(at(-reach), at(reach))) / (y - baseY)).toBeLessThan(0.12);
    });
  });

  it('keeps firs to two planted blocks on ground nobody sows', () => {
    const firs = buildPlantations(sampleFoothillGroundHeight);
    expect(firs.length).toBeGreaterThan(300);
    expect(firs.length).toBeLessThan(560);
    for (const { x, y, z, height } of firs) {
      expect(y).toBeGreaterThan(4);
      expect(height).toBeGreaterThan(8);
      expect(
        PLANTATIONS.some(
          (p) =>
            Math.hypot(x - Math.cos(p.angle) * p.radius, z - Math.sin(p.angle) * p.radius) <
            Math.hypot(p.length, p.depth) / 2 + 2
        )
      ).toBe(true);
    }
    const inCorn = firs.filter(({ x, z }) => hillSownAt(x, z, 2.5) || hillKeepOut(x, z) > 0.1);
    expect(inCorn.length / firs.length).toBeLessThan(0.02);
  });

  it('sets every farm beside the lane to the castle, never on it', () => {
    const { castle } = SITE_LAYOUT.landmarks;
    for (const farm of hillDressLayout().farmsteads) {
      expect(hillKeepOut(farm.x, farm.z)).toBeLessThan(0.02);
      expect(Math.hypot(farm.x - castle.position[0], farm.z - castle.position[2])).toBeGreaterThan(
        60
      );
    }
  });

  it('builds the town of brick, stone and render, and no pink', () => {
    const town = buildNearCityTown(buildNearCityLayout(true));
    const walls = new Set(town.houses.map((h) => h.wall));
    expect(walls.size).toBeGreaterThanOrEqual(6);
    for (const wall of walls) {
      const { r, g, b } = new THREE.Color(wall).convertLinearToSRGB();
      // Pink is a light red with its blue above or level with its green.
      expect(r - g > 0.12 && b >= g && r > 0.6, wall).toBe(false);
    }
  });

  it('names every changed program, and leaves the lawn its own air at the join', () => {
    const hill = createHillCountryMaterial('hill');
    expect(hill.customProgramCacheKey()).toContain('_patchwork1');
    expect(compiled(hill, 'standard').fragmentShader).toContain('hillHeld');
    expect(createHillTownMaterial().customProgramCacheKey()).toContain('_streets5');
    expect(createAlpineRangeMaterial(0.2).customProgramCacheKey()).toContain('-moor1');
  });

  it('puts the air in front of a far tunnel mouth, once, and none within 45 m', () => {
    const { material } = roadTunnelGloom();
    expect(material.fog).toBe(true);
    expect(material.customProgramCacheKey()).toBe(GLOOM_AIR_KEY);
    const { fragmentShader } = compiled(material, 'basic');
    expect(fragmentShader).toContain('smoothstep(45.0, 100.0, vFogDepth)');
    expect(fragmentShader).toContain('fogColor * gloomAir * gl_FragColor.a');
  });
});
