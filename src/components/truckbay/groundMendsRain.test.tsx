import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { SURFACE_WETNESS } from '../../shaders/surfaceWetness';
import { useGraphicsStore } from '../../stores/graphicsStore';
import type { WorldSurfaceMaterial } from '../../utils/worldSurface';
import { GroundFine } from './GroundFine';

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
  setVisualTerm('artA8', 1);
});
afterAll(() => {
  SURFACE_WETNESS.value = 0;
  vi.unstubAllGlobals();
});

it('wets the mends in the rain with the road they lie on', async () => {
  useGraphicsStore.getState().setGraphicsQuality('medium');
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
    store = root.render(<GroundFine />);
  });
  const mends = store.getState().scene.getObjectByName('ground-mends') as THREE.Mesh;
  const material = mends.material as unknown as WorldSurfaceMaterial;
  SURFACE_WETNESS.value = 0.82;
  expect(material.userData.millosWorldSurface!.uSurfWeatherWetness.value).toBe(0.82);
  // 2 is ground that can hold a pool.
  expect((mends.material as THREE.Material).defines?.SURF_RAINED).toBe(2);
  await act(async () => root.unmount());
});
