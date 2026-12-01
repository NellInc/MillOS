import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SUN_SHAFTS, SUN_SHAFT_STRENGTH, SunShaftEffect, henyeyGreenstein } from './SunShafts';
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

  it('is mounted ahead of Bloom, on the tier flag that had no consumer', () => {
    const post = readFileSync('src/components/PostProcessing.tsx', 'utf8');
    const shafts = post.indexOf('{graphics.enableLightShafts && <SunShafts />}');
    expect(shafts).toBeGreaterThan(0);
    expect(shafts).toBeLessThan(post.indexOf('{graphics.enableBloom && ('));
  });
});
