import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { EXTERIOR_LAMP_LENS_MATERIAL } from '../../exterior/ExteriorLighting';
import { findLamps, valleyLamps } from '../../exterior/valleyLampList';
import { FarmWindmillCoopCraft } from '../../FarmArea';

vi.mock('../../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));
vi.mock('../../shared/SceneText', () => ({ SceneText: () => null }));

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh });
});
afterAll(() => vi.unstubAllGlobals());

it('lays the light of every farmyard lantern under its own glass', async () => {
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let scene!: THREE.Scene;
  await act(async () => {
    scene = root.render(<FarmWindmillCoopCraft />).getState().scene;
  });
  scene.updateMatrixWorld(true);
  let disc!: THREE.Material;
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (mesh.geometry?.type === 'CircleGeometry') disc = mesh.material;
  });
  const { glasses, pools } = findLamps(
    scene,
    (mesh) => mesh.material === EXTERIOR_LAMP_LENS_MATERIAL,
    disc
  );
  expect(glasses.length).toBeGreaterThan(8);
  expect(pools).toHaveLength(glasses.length);
  // A pool with no glass over it becomes a lamp of its own, burning in the empty air.
  const strays = valleyLamps(glasses, pools, []).filter(
    ({ x, z }) => !glasses.some((glass) => Math.hypot(glass.x - x, glass.z - z) < 0.01)
  );
  expect(strays.map(({ x, z }) => [x, z])).toEqual([]);
  await act(async () => root.unmount());
});
