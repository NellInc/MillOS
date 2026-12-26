import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { countValleyLamps, litValleyLamps, ValleyLamps } from './ValleyLamps';

const glass = new THREE.MeshStandardMaterial();
const pool = new THREE.MeshBasicMaterial();
const lights = new Set<{ readonly light: THREE.Light }>();
const lamp = (x: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), glass);
  mesh.position.set(x, 4, 20);
  return mesh;
};

// The real component and the real reconciler, over a renderer that draws nothing.
let scene: THREE.Scene;
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ InstancedMesh: THREE.InstancedMesh });
});
beforeEach(async () => {
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await act(async () => {
    scene = root
      .render(<ValleyLamps glass={glass} pool={pool} lights={lights} noHalo="noHalo" />)
      .getState().scene;
  });
  stop = async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
  };
});
afterEach(() => stop());
afterAll(() => vi.unstubAllGlobals());

it('finds a lamp that comes after the count, once it is told of it', () => {
  scene.add(lamp(10));
  vi.advanceTimersByTime(20_000);
  expect(litValleyLamps()).toHaveLength(1);
  scene.add(lamp(60));
  countValleyLamps();
  vi.advanceTimersByTime(20_000);
  expect(litValleyLamps()).toHaveLength(2);
  // The guard shacks' lamps come with their yards, and `TruckBay` is what knows of it.
  const yard = readFileSync('src/components/TruckBay.tsx', 'utf8').split('const YardDetailLOD')[1];
  expect(yard.slice(0, yard.indexOf('return isNearby'))).toContain('countValleyLamps();');
});

it('keeps its field, and moves the halos over, when the same lamps come in new meshes', () => {
  const old = [lamp(10), lamp(60)];
  scene.add(...old);
  vi.advanceTimersByTime(20_000);
  const field = litValleyLamps();
  const halos = scene.getObjectByName('exterior-lamp-glow') as THREE.InstancedMesh;
  expect(halos.count).toBe(2);
  // What a static batch does to them: one mesh, in an order of its own.
  const batch = new THREE.InstancedMesh(old[0].geometry, glass, 2);
  old.forEach((mesh, i) => batch.setMatrixAt(1 - i, mesh.matrixWorld));
  scene.remove(...old).add(batch);
  const written = halos.instanceMatrix.version;
  countValleyLamps();
  vi.advanceTimersByTime(20_000);
  expect(litValleyLamps()).toBe(field);
  expect(halos.instanceMatrix.version).toBeGreaterThan(written);
  // One lamp fewer is another valley.
  batch.count = 1;
  countValleyLamps();
  vi.advanceTimersByTime(20_000);
  expect(litValleyLamps()).toHaveLength(1);
});
