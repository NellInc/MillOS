import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const probe = vi.hoisted(() => ({ coming: true, compile: vi.fn(() => new Set()) }));
vi.mock('@react-three/fiber', () => ({ useThree: () => three, useFrame: () => {} }));
vi.mock('../startupHidden', () => ({ leftOutIsComing: () => probe.coming }));
vi.mock('./ValleyLamps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ValleyLamps')>()),
  ValleyLamps: () => null,
}));
vi.mock('./WestWallLamps', () => ({ WestWallLamps: () => null }));
import { ExteriorLampDriver, ExteriorPointLight } from './ExteriorLighting';

const three = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
  gl: {
    info: { programs: [] },
    shadowMap: { enabled: false },
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {},
    compile: probe.compile,
  },
};

beforeEach(() => {
  vi.useFakeTimers();
  probe.coming = true;
  probe.compile.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Working if what a visitor may walk up to in the first minute never waits behind the lamps of
// an evening that is hours away.
it('compiles the lamps for dusk only once what the cover left out is there', () => {
  // React's own renderer stands in for the canvas and doesn't know the light's name.
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  three.scene.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()));
  render(
    <>
      <ExteriorPointLight position={[0, 3, 0]} intensity={1} distance={9} />
      <ExteriorLampDriver />
    </>
  );
  window.dispatchEvent(new Event('millos:startup-ready'));
  vi.advanceTimersByTime(20_000);
  expect(probe.compile).not.toHaveBeenCalled();
  probe.coming = false;
  vi.advanceTimersByTime(2_000);
  expect(probe.compile).toHaveBeenCalled();
  log.mockRestore();
});
