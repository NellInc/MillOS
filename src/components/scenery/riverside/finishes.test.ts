import { NoColorSpace, Texture } from 'three';
import { expect, it } from 'vitest';
import { surfaceMaps } from './finishes';

it.each(['linen', 'runner', 'walnut', 'velvet'] as const)(
  'keeps the %s maps aligned with the dye and the normals centred',
  (kind) => {
    const dye = new Texture();
    dye.repeat.set(1, kind === 'runner' ? 18 : 1);
    const data = new Uint8ClampedArray(32 * 32 * 4).fill(120);
    // A lighter thread runs through the middle of the grain.
    data.fill(170, 14 * 32 * 4, 16 * 32 * 4);
    const { normalMap, roughnessMap } = surfaceMaps(kind, dye, {
      width: 32,
      height: 32,
      colorSpace: 'srgb',
      data,
    } as ImageData);
    for (const map of [normalMap, roughnessMap]) {
      expect(map.colorSpace).toBe(NoColorSpace);
      expect(map.flipY).toBe(dye.flipY);
      expect(map.repeat.equals(dye.repeat)).toBe(true);
      expect(map.generateMipmaps).toBe(true);
    }
    const green = (map: typeof normalMap) =>
      Array.from(map.image.data as Uint8Array).filter((_, i) => i % 4 === 1);
    const v = green(normalMap);
    expect(Math.min(...v)).toBeLessThan(127);
    expect(Math.max(...v)).toBeGreaterThan(128);
    const roughness = green(roughnessMap);
    expect(Math.max(...roughness) - Math.min(...roughness)).toBeGreaterThan(3);
    normalMap.dispose();
    roughnessMap.dispose();
    dye.dispose();
  }
);
