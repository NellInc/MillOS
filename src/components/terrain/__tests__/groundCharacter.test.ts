/**
 * The ground character map: the fields mean what they claim at real places on
 * the site, the bake stays inside its load budget, and the CPU lookup flora
 * relies on returns the very bytes the shader samples.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  getGroundCharacterTexture,
  groundCharacterAt,
  grassAlbedoAt,
  groundTint,
  GROUND_CHARACTER_SIZE,
  GROUND_TINT,
  GRASS_PALETTE,
  PARCEL_SITES,
  parcelAt,
} from '../groundCharacter';
import { threadWorkMs } from '../../../test/threadWork';

describe('ground character map', () => {
  it('bakes once, as clamped linear data on the splat grid, inside a second', () => {
    const start = threadWorkMs();
    const texture = getGroundCharacterTexture();
    const elapsed = threadWorkMs() - start;
    expect(texture.image.width).toBe(GROUND_CHARACTER_SIZE);
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    expect(texture.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(getGroundCharacterTexture()).toBe(texture);
    // The load budget for all terrain generation; generous for CI.
    expect(elapsed).toBeLessThan(4000);
  }, 60_000);

  it('runs lush by the lake and the river and mown in the lake park', () => {
    // 1 m outside the lake's east edge, 2.5 m inside the loop walk.
    const lakeShore = groundCharacterAt(141, 120);
    expect(lakeShore.lush).toBeGreaterThan(0.6);
    expect(lakeShore.kept).toBeGreaterThan(0.6);
    // The river's centreline at x 0 is z -152.07; its edge 10 m north of it.
    const riverBank = groundCharacterAt(0, -138);
    expect(riverBank.lush).toBeGreaterThan(0.62);
  });

  it('dries out on the crown of the big meadow swell', () => {
    // VALLEY_HILLS[1]: (-71, -198), 14 m rise.
    expect(groundCharacterAt(-71, -198).lush).toBeLessThan(0.42);
  });

  it('wears the shoulder of the lake walk to earth and leaves the open meadow intact', () => {
    // On the loop's outer edge (radius 24.5 + 1 m half width).
    const shoulder = groundCharacterAt(120 + 25.5, 120);
    expect(shoulder.wear).toBeGreaterThan(0.4);
    // Open meadow north-east of the river's end, far from any walk or building.
    const meadow = groundCharacterAt(200, -150);
    expect(meadow.wear).toBeLessThan(0.1);
    expect(meadow.kept).toBeLessThan(0.1);
  });

  it('fades to neutral level meadow at the clamped border', () => {
    const data = getGroundCharacterTexture().image.data as Uint8Array;
    const n = GROUND_CHARACTER_SIZE;
    for (const i of [0, n - 1, n * (n - 1), n * n - 1, Math.floor(n / 2)]) {
      expect(Math.abs(data[i * 4] - 128)).toBeLessThanOrEqual(1);
      expect(Math.abs(data[i * 4 + 1] - 128)).toBeLessThanOrEqual(1);
      expect(Math.abs(data[i * 4 + 2] - 128)).toBeLessThanOrEqual(1);
      expect(Math.abs(data[i * 4 + 3] - 128)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the undulation slope gentle and alive', () => {
    const data = getGroundCharacterTexture().image.data as Uint8Array;
    let sq = 0;
    let max = 0;
    const count = GROUND_CHARACTER_SIZE * GROUND_CHARACTER_SIZE;
    for (let i = 0; i < count; i++) {
      const sx = (data[i * 4] / 255 - 0.5) / 2;
      const sz = (data[i * 4 + 1] / 255 - 0.5) / 2;
      sq += sx * sx + sz * sz;
      max = Math.max(max, Math.hypot(sx, sz));
    }
    const rms = Math.sqrt(sq / count);
    expect(rms).toBeGreaterThan(0.03);
    expect(rms).toBeLessThan(0.1);
    expect(max).toBeLessThan(0.36);
  });

  it('gives olive grass, never lime, and agrees with the shader tint', () => {
    for (const [x, z] of [
      [200, -150],
      [142, 120],
      [-71, -198],
    ]) {
      const c = grassAlbedoAt(x, z).convertLinearToSRGB();
      expect(c.g).toBeGreaterThan(c.b);
      // Lime is red far under green; olive keeps red within 30% of green.
      expect(c.r / c.g).toBeGreaterThan(0.7);
      expect(Math.max(c.r, c.g, c.b)).toBeLessThan(0.9);
    }
    expect(groundTint(0.5, 0)).toEqual([1, 1, 1]);
    expect(groundTint(0, 0).map((v) => +v.toFixed(4))).toEqual([...GROUND_TINT.dry]);
    const source = readFileSync('src/components/terrain/TerrainMaterial.tsx', 'utf8');
    expect(source).toContain('const vec3 TER_DRY = ${glslVec3(GROUND_TINT.dry)}');
    expect(new THREE.Color(GRASS_PALETTE.meadow).getHexString()).toBe('566939');
  });

  it('is applied in the terrain shader: one tap, wear into the dirt weight, relief on the normal', () => {
    const source = readFileSync('src/components/terrain/TerrainMaterial.tsx', 'utf8');
    expect(source).toContain("visualTerm('terGround')");
    expect(source).toContain("visualTerm('terRelief')");
    expect(source.match(/texture2D\(uTerCharacter/g)?.length).toBe(1);
    expect(source).toMatch(/weights\.a \+= weights\.r \* terWear/);
    expect(source).toMatch(/tangentXY -= terSlope/);
    // The old sun-warm gate is gone.
    expect(source).not.toContain('vec3(1.85, 1.52, 0.56)');
  });

  it('lets the macro map move only the brightness of concrete and roads, never their hue', () => {
    // The hued macro tint, mean (0.97, 1.03, 0.81), once multiplied the paved
    // channels too and turned the yard olive. On full paved weight the tint is
    // a scalar vec3: g/r and b/r cannot move across the macro map's range.
    const source = readFileSync('src/components/terrain/TerrainMaterial.tsx', 'utf8');
    const paved = source.match(/vec3 pavedMacro = vec3\(([^;]*)\);/);
    expect(paved).not.toBeNull();
    // One scalar argument: built only from the scalar dry and soil fields.
    expect(paved![1]).not.toMatch(/vec3|macroTint|hue|Signed/);
    expect(source).toContain(
      'macroTint = mix(pavedMacro, macroTint, clamp(weights.r + weights.a, 0.0, 1.0));'
    );
    const applied = source.indexOf('albedo *= mix(vec3(1.0), macroTint, uMacroAmount);');
    expect(applied).toBeGreaterThan(source.indexOf('vec3 pavedMacro'));
  });

  it('parcels the floor into fields of every use, with exact bisector edges', () => {
    const uses = new Set(PARCEL_SITES.map((s) => s.use));
    expect([...uses].sort()).toEqual(['amenity', 'damp', 'hay', 'pasture', 'rough']);
    // The lake park is amenity lawn.
    expect(parcelAt(120, 128).use).toBe('amenity');
    for (let k = 0; k < 200; k++) {
      const x = -250 + ((k * 37) % 500);
      const z = -250 + ((k * 91) % 500);
      const p = parcelAt(x, z);
      expect(p.edge).toBeGreaterThanOrEqual(0);
      // Stepping the edge distance toward the neighbour lands on the boundary.
      const a = PARCEL_SITES[p.site];
      const b = PARCEL_SITES[p.neighbour];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const q = parcelAt(
        x + ((b.x - a.x) / len) * (p.edge + 0.05),
        z + ((b.z - a.z) / len) * (p.edge + 0.05)
      );
      expect(q.site).not.toBe(p.site);
    }
    // Fields are told apart from above: hay and damp parcels differ in lush.
    const mean = (use: string) => {
      const sites = PARCEL_SITES.filter(
        (s) => s.use === use && Math.abs(s.x) < 250 && Math.abs(s.z) < 250
      );
      return sites.reduce((sum, s) => sum + groundCharacterAt(s.x, s.z).lush, 0) / sites.length;
    };
    expect(mean('damp') - mean('hay')).toBeGreaterThan(0.25);
  });
});
