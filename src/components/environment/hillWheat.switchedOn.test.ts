import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E7'));

import '../../test/blankPictures';
import { HILL_WHEAT, createHillCountryMaterial, hillSownAt } from './hillCountry';
import { buildNearCitySpecs, buildUplandWood } from './NearHorizonCity';

describe('the wheat on the hills (E7)', { timeout: 60_000 }, () => {
  it('has no fir standing out in a worked field', () => {
    const firs = buildUplandWood(buildNearCitySpecs());
    expect(firs.length).toBeGreaterThan(300);
    expect(firs.filter(({ x, z }) => hillSownAt(x, z, 2.5))).toEqual([]);
  });

  it('is sown on the hills the opening view faces, and nowhere under the shoulder firs', () => {
    // The fourth place, behind the station, is left to its own lot (finHills).
    for (const [x, z] of HILL_WHEAT.facing.slice(0, 3)) expect(hillSownAt(x, z, 2.5)).toBe(true);
    let turned = 0;
    for (let i = 0; i < 400; i++) {
      const a = -0.62 + 0.8 * ((i * 0.618) % 1);
      const r = 430 + 30 * ((i * 0.379) % 1);
      // Ploughed or fallow ground is the hills' own share; the firs keep off it too.
      if (hillSownAt(Math.cos(a) * r, Math.sin(a) * r, 2.5)) turned++;
    }
    expect(turned / 400).toBeLessThan(0.15);
  });

  it('draws tramlines, standing hedges and less haze over the gold', () => {
    const material = createHillCountryMaterial('wheat');
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    for (const name of ['float artGold = 0.0', 'float artStood = 0.0', '* (1.0 - artGold)'])
      expect(shader.fragmentShader).toContain(name);
    material.dispose();
  });
});
