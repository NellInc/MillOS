import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The lock's stone in the rain, with endGround on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=A8,finSky,E8,E8boat,endGround'));

let surface: typeof import('../../utils/worldSurface');
let lock: typeof import('./canalLockCraft');
let wet: typeof import('../../shaders/wetGround');
beforeAll(async () => {
  surface = await import('../../utils/worldSurface');
  lock = await import('./canalLockCraft');
  wet = await import('../../shaders/wetGround');
}, 60_000);

describe('the lock in the rain (endGround)', () => {
  it('has stone that can hold water, and would lose it in a static batch', () => {
    const lay = (roughness: number) =>
      surface.applyWorldSurface(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness }),
        'masonry',
        { weatherWet: true, wetPools: wet.WET_FLAGS.hold }
      );
    expect(lay(0.84).defines?.SURF_RAINED).toBe(2);
    // What went wrong at the lockside's own roughness: a batch finishes afresh, by roughness,
    // as paint, and paint has no pools. `CanalLockWorks` keeps the mesh out.
    const merged = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    expect(surface.applyBatchWorldSurface(merged, lay(0.78))).toBe('painted');
    expect(merged.defines?.SURF_RAINED).not.toBe(2);
  });

  it('lays flags that lie each their own way, and water stands on a fair share of them', () => {
    const { body, lens } = lock.createCanalLockCraft();
    const uv = body.getAttribute('uv');
    const at = body.getAttribute('position');
    const flags = new Set<number>();
    let wetCorners = 0;
    let corners = 0;
    for (let i = 0; i < uv.count; i += 1) {
      if (uv.getX(i) < 3.5) continue;
      corners += 1;
      flags.add(Math.floor(uv.getX(i) / 4));
      const { pool } = wet.wetFlags(at.getX(i), at.getZ(i), uv.getX(i), uv.getY(i), 0.01, 0.95);
      if (pool > 0.5) wetCorners += 1;
    }
    expect(corners).toBeGreaterThan(400);
    expect(flags.size).toBeGreaterThan(8);
    expect(wetCorners / corners).toBeGreaterThan(0.1);
    expect(wetCorners / corners).toBeLessThan(0.6);
    body.dispose();
    lens.dispose();
  });
});
