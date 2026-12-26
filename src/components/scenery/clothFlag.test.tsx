import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildFlags, PARISH_FLAG } from './clothFlag';
import { ClothFlags } from './ClothFlags';

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group });
});
afterAll(() => vi.unstubAllGlobals());

it('keeps the flag’s one picture when a view that flew it closes', async () => {
  const root = createRoot({} as HTMLCanvasElement);
  await root.configure({
    gl: { domElement: {}, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  await act(async () => {
    store = root.render(<ClothFlags spec={PARISH_FLAG} />);
  });
  const flown = store.getState().scene.getObjectByName('flag-parish') as THREE.InstancedMesh;
  const cloth = flown.material as THREE.MeshStandardMaterial;
  const clothGone = vi.fn();
  const pictureGone = vi.fn();
  cloth.addEventListener('dispose', clothGone);
  cloth.map!.addEventListener('dispose', pictureGone);
  await act(async () => root.unmount());
  expect(clothGone).toHaveBeenCalled();
  expect(pictureGone).not.toHaveBeenCalled();
  // The next view flies the same picture, not one painted again.
  expect((buildFlags(PARISH_FLAG).material as THREE.MeshStandardMaterial).map).toBe(cloth.map);
});
