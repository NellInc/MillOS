import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { installCasterCache, pageStaticMerge } from './passBatches';

it('reuses the caster cone, preserves page ranges, invalidates at sunset and restores on failure', () => {
  const source = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let page = 0; page < 4; page++) {
    const x = page * 10;
    vertices.push(x, 0, -4, x + 1, 0, -4, x, 1, -4);
    const i = 3 * page;
    for (let t = 0; t < 256; t++) indices.push(i, i + 1, i + 2, i, i + 2, i + 1);
  }
  source.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  source.setIndex(indices);
  source.computeBoundingSphere();
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight();
  const mesh = new THREE.Mesh(source);
  mesh.castShadow = true;
  scene.add(mesh, light, light.target);
  pageStaticMerge(mesh);
  const eye = new THREE.PerspectiveCamera();
  const sun = new THREE.OrthographicCamera(9, 12, 2, -2, 0.1, 20);
  const group = new THREE.Group();
  const streams: THREE.BufferGeometry[] = [];
  const render = vi.fn(() => {
    const g = mesh.geometry;
    streams.push(g);
    mesh.onBeforeShadow(renderer, scene, eye, sun, g, mesh.material, group);
    expect(g.drawRange).toEqual(
      g === source ? { start: 1536, count: 1536 } : { start: 768, count: 768 }
    );
    mesh.onAfterShadow(renderer, scene, eye, sun, g, mesh.material, group);
  });
  const renderer = {
    shadowMap: { render, enabled: true, autoUpdate: true, type: THREE.PCFShadowMap },
  } as unknown as THREE.WebGLRenderer;
  const release = installCasterCache(renderer);
  function draw(x: number, z: number) {
    light.position.set(x, 0, z);
    scene.updateMatrixWorld();
    renderer.shadowMap.render([light], scene, eye);
    expect(mesh.geometry).toBe(source);
    expect(source.drawRange.count).toBe(Infinity);
  }
  try {
    draw(0, 1);
    expect(streams[0]).not.toBe(source);
    expect(streams[0].index!.getX(1)).toBe(2);
    const version = streams[0].index!.version;
    draw(0.05, 1);
    expect(streams[1]).toBe(streams[0]);
    expect(streams[1].index!.version).toBe(version);
    draw(0, -1);
    expect(streams[2].index!.getX(1)).toBe(1);
    expect(streams[2].index!.version).toBeGreaterThan(version);
    mesh.material.side = THREE.DoubleSide;
    draw(0, 1);
    expect(streams[3]).toBe(source);
    mesh.material.side = THREE.FrontSide;
    render.mockImplementationOnce(() => {
      throw new Error('failed shadow draw');
    });
    expect(() => draw(0, 1)).toThrow('failed shadow draw');
    expect(mesh.geometry).toBe(source);
    const disposed = vi.fn();
    streams[0].addEventListener('dispose', disposed);
    source.dispose();
    expect(disposed).toHaveBeenCalledOnce();
  } finally {
    release();
    source.dispose();
    mesh.material.dispose();
  }
  expect(renderer.shadowMap.render).toBe(render);
});
