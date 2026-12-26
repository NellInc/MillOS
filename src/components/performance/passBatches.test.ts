import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { batchLightBlocks, pageStaticMerge } from './passBatches';
import { CIVIC_SOURCE_VECTORS } from '../../shaders/civicLampShadows';

it('retains only the fixed civic lookup per program until another upload replaces it', () => {
  const write = vi.fn();
  const programs = [0, 1].map(() => {
    const entry = { setValue: write };
    return { getUniforms: () => ({ map: { civicSources: entry } }) };
  });
  const info = { programs, render: { frame: 1 } };
  const batch = batchLightBlocks({
    info,
    xr: { isPresenting: false },
  } as unknown as THREE.WebGLRenderer);
  batch.update(new THREE.PerspectiveCamera());
  const [a, b] = programs.map((program) => program.getUniforms().map.civicSources);
  a.setValue(null, CIVIC_SOURCE_VECTORS, null);
  info.render.frame++;
  a.setValue(null, CIVIC_SOURCE_VECTORS, null);
  expect(write).toHaveBeenCalledTimes(1);
  b.setValue(null, CIVIC_SOURCE_VECTORS, null);
  expect(write).toHaveBeenCalledTimes(2);
  const other = [...CIVIC_SOURCE_VECTORS];
  a.setValue(null, other, null);
  info.render.frame++;
  a.setValue(null, other, null);
  a.setValue(null, CIVIC_SOURCE_VECTORS, null);
  expect(write).toHaveBeenCalledTimes(5);
  batch.dispose();
  expect(a.setValue).toBe(write);
});

it('reuses numeric lights within a pass, uploads on reflection, return and next frame, and leaves samplers alone', () => {
  const write = vi.fn();
  const entry = { setValue: write };
  const sampler = vi.fn();
  const getUniforms = vi.fn(() => ({
    map: { pointLights: entry, pointShadowMap: { setValue: sampler } },
  }));
  const program = { getUniforms };
  const info = { programs: [program], render: { frame: 1 } };
  const renderer = { info, xr: { isPresenting: false } } as unknown as THREE.WebGLRenderer;
  const batch = batchLightBlocks(renderer);
  const eye = new THREE.PerspectiveCamera();
  batch.update(eye);
  expect(getUniforms).not.toHaveBeenCalled();
  const { map } = program.getUniforms();
  const outer = [{}];
  const inner = [{}];
  for (const value of [outer, outer, inner, inner, outer]) {
    map.pointLights.setValue(null, value, null);
    map.pointShadowMap.setValue(null, value, null);
  }
  expect(write).toHaveBeenCalledTimes(3);
  expect(sampler).toHaveBeenCalledTimes(5);
  info.render.frame++;
  entry.setValue(null, outer, null);
  expect(write).toHaveBeenCalledTimes(4);
  batch.update(new THREE.ArrayCamera());
  expect(entry.setValue).toBe(write);
  batch.update(eye);
  program.getUniforms();
  info.programs.length = 0;
  batch.update(eye);
  expect(entry.setValue).toBe(write);
  batch.dispose();
});

it.each([true, false])(
  'submits independent camera and sun ranges and restores the full stream (indexed %s)',
  (indexed) => {
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const indices = [];
    for (let page = 0; page < 4; page++) {
      const x = 10 * page;
      for (let i = 0; i < 512; i++) {
        positions.push(x, 0, -5, x + 1, 0, -5, x, 1, -5);
        const j = 3 * page;
        indices.push(j, j + 1, j + 2);
      }
    }
    if (indexed) {
      geometry.setIndex(indices);
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [0, 10, 20, 30].flatMap((x) => [x, 0, -5, x + 1, 0, -5, x, 1, -5]),
          3
        )
      );
    } else geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mesh = new THREE.Mesh(geometry);
    const scene = new THREE.Scene();
    const renderer = {} as THREE.WebGLRenderer;
    const group = new THREE.Group();
    const eye = new THREE.PerspectiveCamera(60, 1, 0.1, 10);
    eye.position.x = 10;
    eye.updateMatrixWorld();
    const sun = new THREE.OrthographicCamera(19, 32, 2, -2, 0.1, 10);
    pageStaticMerge(mesh);
    mesh.onBeforeRender(renderer, scene, eye, geometry, mesh.material, group);
    expect(geometry.drawRange).toEqual({ start: 1536, count: 1536 });
    mesh.onAfterRender(renderer, scene, eye, geometry, mesh.material, group);
    expect(geometry.drawRange).toEqual({ start: 0, count: Infinity });
    mesh.onBeforeShadow(renderer, scene, eye, sun, geometry, mesh.material, group);
    expect(geometry.drawRange).toEqual({ start: 3072, count: 3072 });
    mesh.onAfterShadow(renderer, scene, eye, sun, geometry, mesh.material, group);
    expect(geometry.drawRange).toEqual({ start: 0, count: Infinity });
  }
);

it('rebinds a replaced program even when the cache size stays constant', () => {
  const first = { getUniforms: () => ({ map: {} }) };
  const second = { getUniforms: () => ({ map: {} }) };
  const info = { programs: [first], render: { frame: 1 } };
  const batch = batchLightBlocks({
    info,
    xr: { isPresenting: false },
  } as unknown as THREE.WebGLRenderer);
  const eye = new THREE.PerspectiveCamera();
  const a = first.getUniforms,
    b = second.getUniforms;
  batch.update(eye);
  const bound = first.getUniforms;
  batch.update(eye);
  expect(first.getUniforms).toBe(bound);
  info.programs[0] = second;
  batch.update(eye);
  expect(first.getUniforms).toBe(a);
  expect(second.getUniforms).not.toBe(b);
  batch.dispose();
  expect(second.getUniforms).toBe(b);
});
