import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildNearCitySpecs, buildNearCityTrees } from './NearHorizonCity';
import { bakeTownLight, TOWN_MAP } from './townLight';
import { createTownTree, makeOrchardSpray } from './hillTown';

describe('eastern hillside lighting', () => {
  it('bakes the actual roof heights and contact on the same world grid as the orchard', () => {
    const lots = buildNearCitySpecs(),
      trees = buildNearCityTrees(lots);
    const atlas = bakeTownLight(lots, trees);
    try {
      const { x, z, scale, width } = TOWN_MAP;
      const pixel = (u: number, v: number) =>
        4 * (Math.floor((v - z) * scale) * width + Math.floor((u - x) * scale));
      const data = atlas.image.data as Uint8Array;
      expect(atlas.colorSpace).toBe(THREE.NoColorSpace);
      for (const b of lots) {
        const k = pixel(b.x, b.z);
        expect(data[k]).toBe(Math.round(3 * (b.baseY + b.height)));
        expect(data[k + 1]).toBe(219);
        expect(data[k + 3]).toBe(Math.round(3 * b.baseY));
      }
      for (const t of trees) {
        const k = pixel(t.x, t.z);
        expect(data[k]).toBeGreaterThan(3 * t.y);
        expect(data[k + 1]).toBeGreaterThan(120);
      }
      const clear = pixel(251, 10);
      expect(data[clear] + data[clear + 1] + data[clear + 3]).toBe(0);
    } finally {
      atlas.dispose();
    }
  });
  it('keeps bark opaque, air between leaves and finite normals on the shared canopy', () => {
    const tree = createTownTree(),
      spray = makeOrchardSpray();
    try {
      const data = spray.image.data as Uint8Array;
      expect(spray.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(data[4 * (12 * 256 + 12) + 3]).toBe(255);
      const filled = data.filter((v, i) => i % 4 === 3 && v === 255).length;
      expect(filled).toBeGreaterThan(16000);
      expect(filled).toBeLessThan(52000);
      expect(tree.attributes.normal.array.every(Number.isFinite)).toBe(true);
    } finally {
      tree.dispose();
      spray.dispose();
    }
  });
});
