import { it, expect } from 'vitest';
import * as THREE from 'three';
import { installCasterCache, pageStaticMerge } from './passBatches';
import { setVisualTerm } from '../../runtime/visualTerms';
it.each([false, true])(
  'skips only the hidden middle and restores the full range after failure (indexed %s)',
  (indexed) => {
    const geometry = new THREE.BufferGeometry(),
      values: number[] = [],
      indices: number[] = [];
    for (const x of [0, 30, 30, 30, 30, 0]) {
      const j = values.length / 3;
      for (let i = 0; i < 512; i++) {
        if (!indexed || !i) values.push(x, 0, -5, x + 1, 0, -5, x, 1, -5);
        if (indexed) indices.push(j, j + 1, j + 2);
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
    if (indexed) geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry),
      scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10);
    const ranges: number[][] = [];
    const draw = () => {
      ranges.push([geometry.drawRange.start, geometry.drawRange.count]);
      if (ranges.length === 2) throw Error('second span');
    };
    const renderer = { shadowMap: {}, renderBufferDirect: draw } as unknown as THREE.WebGLRenderer;
    const release = installCasterCache(renderer);
    expect(renderer.renderBufferDirect).toBe(draw);
    pageStaticMerge(mesh);
    setVisualTerm('routeSpatialRanges', 1);
    try {
      mesh.onBeforeRender(renderer, scene, camera, geometry, mesh.material, new THREE.Group());
      expect(() =>
        renderer.renderBufferDirect(camera, scene, geometry, mesh.material, null as never)
      ).toThrow('second span');
      expect(ranges).toEqual([
        [0, 1536],
        [7680, 1536],
      ]);
      expect(geometry.drawRange).toEqual({ start: 0, count: Infinity });
      setVisualTerm('routeSpatialRanges', 0);
      expect(renderer.renderBufferDirect).toBe(draw);
      setVisualTerm('routeSpatialRanges', 1);
      expect(renderer.renderBufferDirect).not.toBe(draw);
    } finally {
      release();
      setVisualTerm('routeSpatialRanges', 0);
    }
    expect(renderer.renderBufferDirect).toBe(draw);
  }
);
