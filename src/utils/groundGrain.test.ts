import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  GRAIN,
  GROUND_GRAIN,
  GROUND_GRAIN_GLSL,
  GROUND_GRAIN_STRENGTH,
  TARMAC_GRAIN_KEY,
  groundGrainAt,
  groundGrainKind,
} from './groundGrain';

const kinds = [GROUND_GRAIN.tarmac, GROUND_GRAIN.concrete] as const;
/** Even, unpatterned spots over nine metres square. */
const spots = Array.from({ length: 24000 }, (_, i) => [
  20 + ((i * 0.754877666) % 1) * 9,
  90 + ((i * 0.569840296) % 1) * 9,
]);

describe('the ground by your feet (D13)', () => {
  it('varies about the ground’s own colour at every distance', () => {
    for (const kind of kinds)
      for (const px of [0.0005, 0.0035, 0.008]) {
        const sum = [0, 0, 0];
        for (const [x, z] of spots)
          groundGrainAt(x, z, kind, px).tint.forEach((c, k) => (sum[k] += c));
        for (const total of sum) expect(total / spots.length).toBeCloseTo(1, 1.8);
      }
  });

  it('shows separate chips close to, and is gone before it could shimmer', () => {
    const spread = (kind: 2 | 3, px: number) => {
      const tones = spots.slice(0, 8000).map(([x, z]) => groundGrainAt(x, z, kind, px).tint[1]);
      const mean = tones.reduce((a, b) => a + b, 0) / tones.length;
      return Math.sqrt(tones.reduce((a, b) => a + (b - mean) ** 2, 0) / tones.length);
    };
    expect(spread(2, 0.0008)).toBeGreaterThan(0.2);
    expect(spread(3, 0.0008)).toBeGreaterThan(0.05);
    for (const kind of kinds)
      for (const [x, z] of spots.slice(0, 200))
        expect(groundGrainAt(x, z, kind, 0.014)).toEqual({
          tint: [1, 1, 1],
          rough: 0,
          slope: [0, 0],
        });
  });

  it('fades each feature out before it is two pixels across', () => {
    expect(GRAIN.chip / GRAIN.chipFade[1]).toBeGreaterThan(2);
    expect(GRAIN.flint / GRAIN.flintFade[1]).toBeGreaterThan(2);
    expect(GRAIN.pore / GRAIN.poreFade[1]).toBeGreaterThan(2);
    expect(GRAIN.sand / GRAIN.sandFade[1]).toBeGreaterThan(1.8);
  });

  it('never leans a pixel past a right angle to its light', () => {
    for (const kind of kinds)
      for (const [x, z] of spots.slice(0, 8000))
        expect(Math.hypot(...groundGrainAt(x, z, kind, 0.0005).slope)).toBeLessThan(1);
  });

  it('is drawn on outdoor tarmac and concrete only, and starts switched off', () => {
    const material = new THREE.MeshStandardMaterial();
    expect(groundGrainKind(material, 'paving')).toBe(GROUND_GRAIN.none);
    expect(groundGrainKind(material, 'exteriorSlab')).toBe(GROUND_GRAIN.concrete);
    material.map = new THREE.Texture();
    material.map.userData[TARMAC_GRAIN_KEY] = 1;
    expect(groundGrainKind(material, 'paving')).toBe(GROUND_GRAIN.tarmac);
    expect(GROUND_GRAIN_STRENGTH.value).toBe(0);
    expect(GROUND_GRAIN_GLSL).not.toContain('texture2D');
  });
});
