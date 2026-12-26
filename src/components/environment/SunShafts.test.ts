import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  SHAFT_OUTER_TILE_U,
  SUN_SHAFTS,
  SUN_SHAFT_STRENGTH,
  SunShaftEffect,
  henyeyGreenstein,
  shaftShadowULimit,
} from './SunShafts';
import { writeCascadeStash } from './sunCascades';
import { SHADOW_STASH } from '../../shaders/sunShadowChunks';
import { SITE_LAYOUT } from '../../constants/siteLayout';

describe('sun shafts', () => {
  it('uses a normalised phase function', () => {
    // The integral of a phase function over the sphere is 1, or the
    // scattering coefficient means something other than what it says.
    const N = 4000;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const mu = -1 + (2 * (i + 0.5)) / N;
      sum += henyeyGreenstein(mu, SUN_SHAFTS.anisotropy) * 2 * Math.PI * (2 / N);
    }
    expect(sum).toBeCloseTo(1, 3);
    // Forward scattering: looking toward the sun is brighter than away from it.
    expect(henyeyGreenstein(1, SUN_SHAFTS.anisotropy)).toBeGreaterThan(
      henyeyGreenstein(-1, SUN_SHAFTS.anisotropy) * 10
    );
  });

  it('marches only inside the hall and shares its A/B lever by reference', () => {
    const effect = new SunShaftEffect();
    const bounds = SITE_LAYOUT.factory.bounds;
    expect(effect.uniforms.get('uStrength')).toBe(SUN_SHAFT_STRENGTH);
    expect(effect.uniforms.get('uBoxMin')!.value.toArray()).toEqual([
      bounds.minX,
      bounds.minY,
      bounds.minZ,
    ]);
    expect(effect.uniforms.get('uBoxMax')!.value.toArray()).toEqual([
      bounds.maxX,
      bounds.maxY,
      bounds.maxZ,
    ]);
    effect.dispose();
  });

  it('reads the hardware-compared shadow map at mip 0 and never the wall clock', () => {
    const source = readFileSync('src/components/environment/SunShafts.tsx', 'utf8');
    expect(source).toContain('uniform sampler2DShadow uShadow;');
    expect(source).toContain('textureLod( uShadow,');
    expect(source).not.toMatch(/performance\.now|Date\.now|clock\.elapsedTime/);
  });

  it("never reads the inner cascade's half of the atlas", () => {
    // One cascade: the whole map. Two (scale stashed in row 3): the outer tile only.
    const outer = new THREE.Matrix4().makeOrthographic(-40, 40, 40, -40, 1, 200);
    const inner = new THREE.Matrix4().makeOrthographic(-10, 10, 10, -10, 1, 200);
    writeCascadeStash(outer, null, 0, new THREE.Vector3(3, 2, 1), 1);
    expect(shaftShadowULimit(outer)).toBe(1);
    writeCascadeStash(outer, inner, 4, new THREE.Vector3(3, 2, 1), 1);
    expect(outer.elements[SHADOW_STASH.scale]).toBeGreaterThan(0.5);
    expect(shaftShadowULimit(outer)).toBe(SHAFT_OUTER_TILE_U);
    expect(SHAFT_OUTER_TILE_U).toBe(0.5);
    // The GLSL reads the same slot, gates `known` at the limit and clamps the lookup.
    const source = readFileSync('src/components/environment/SunShafts.tsx', 'utf8');
    expect(source).toContain('uShadowMatrix[ 0 ][ 3 ] > 0.5 ?');
    expect(source).toContain('step( s.x, uLimit )');
    expect(source).toContain('vec3( min( s.x, uLimit ), s.y, s.z + uShadowBias )');
  });

  it('is mounted ahead of Bloom, on the tier flag that had no consumer', () => {
    const post = readFileSync('src/components/PostProcessing.tsx', 'utf8');
    const shafts = post.indexOf('{graphics.enableLightShafts && <SunShafts />}');
    expect(shafts).toBeGreaterThan(0);
    expect(shafts).toBeLessThan(post.indexOf('{graphics.enableBloom && ('));
  });
});
