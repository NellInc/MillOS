// @vitest-environment node
import { expect, it } from 'vitest';
import * as T from 'three';
import { meadowIronwork } from '../scenery/meadowIronwork';
import { valleyBorders } from '../scenery/valleyBorders';
import { roadOrder } from '../scenery/waySurfaces';
import { pageStaticMerge } from './passBatches';
import { routeLeg } from '../../simulation/route42';
import { sampleCommunityBus } from '../../simulation/communityLife';

it('keeps every oriented triangle and restores full picking after each Meadow camera', () => {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.16, 500);
  const bus = sampleCommunityBus(7);
  const renderer = {} as T.WebGLRenderer;
  const scene = new T.Scene(),
    group = new T.Group();
  for (const geometry of [meadowIronwork().frame, valleyBorders()]) {
    const index = geometry.getIndex()!;
    const faces = () => {
      const keys: string[] = [];
      for (let i = 0; i < index.count; i += 3)
        keys.push([index.getX(i), index.getX(i + 1), index.getX(i + 2)].join(':'));
      return keys.sort();
    };
    const before = faces();
    const mesh = new T.Mesh(roadOrder(geometry), new T.MeshStandardMaterial());
    expect(geometry.index).toBe(index);
    expect(faces()).toEqual(before);
    pageStaticMerge(mesh, 0.55);
    let skipped = 0;
    for (let i = 0; i <= 100; i++) {
      routeLeg(bus, 'meadow', i / 100);
      camera.position.set(bus.x, 1.9, bus.z);
      camera.lookAt(bus.x + Math.sin(bus.rotation), 1.9, bus.z + Math.cos(bus.rotation));
      camera.updateMatrixWorld(true);
      const args = [renderer, scene, camera, geometry, mesh.material, group] as const;
      mesh.onBeforeRender(...args);
      const { start, count } = geometry.drawRange;
      expect(start % 3).toBe(0);
      if (Number.isFinite(count)) {
        expect(count % 3).toBe(0);
        expect(start + count).toBeLessThanOrEqual(index.count);
        skipped += index.count - count;
      }
      mesh.onAfterRender(...args);
      expect(geometry.drawRange).toEqual({ start: 0, count: Infinity });
    }
    expect(skipped).toBeGreaterThan(0);
    geometry.dispose();
    mesh.material.dispose();
  }
});
