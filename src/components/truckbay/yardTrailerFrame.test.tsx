import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { parkedTrailerMatrix, type ParkedTrailerKit } from './HollowTrailer';
import { YardShunt } from './YardTractor';
import { yardShuntNow } from './yardShuntNow';

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  // The hauliers' prints: a picture that is still on its way.
  useTexture: () => {
    throw new Promise(() => {});
  },
}));

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterAll(() => {
  setVisualTerm('yardShuntAt', 1);
  vi.unstubAllGlobals();
});

it('draws the trailer in the same frame as the tractor that pulls it', async () => {
  const kit: ParkedTrailerKit = {
    tyre: new THREE.BufferGeometry(),
    tyreMaterial: new THREE.MeshStandardMaterial(),
    rim: new THREE.BufferGeometry(),
    rimMaterial: new THREE.MeshStandardMaterial(),
    wheels: [[0, 0.5, -10]],
  };
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  await act(async () => {
    store = root.render(<YardShunt kit={kit} />);
    store.getState().camera.position.set(400, 50, 400);
  });
  const { scene } = store.getState();
  const skin = scene.getObjectByName('parked-trailer-skin') as THREE.InstancedMesh;
  const drawn = new THREE.Matrix4();
  const meant = new THREE.Matrix4();
  let coupled = 0;
  for (let i = 1; i < 60; i++) {
    setVisualTerm('yardShuntAt', i / 60);
    await act(async () => advance(i / 60));
    const { pose } = yardShuntNow;
    if (pose.coupled >= 0) coupled += 1;
    pose.trailers.forEach((trailer, k) => {
      skin.getMatrixAt(k, drawn);
      parkedTrailerMatrix(trailer, meant);
      for (const e of [12, 13, 14])
        expect(drawn.elements[e], `trailer ${k} at ${i}`).toBeCloseTo(meant.elements[e], 4);
    });
  }
  expect(coupled).toBeGreaterThan(10);
  await act(async () => root.unmount());
});
