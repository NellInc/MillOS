import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { ChimneyMouth, VillageChimneySmoke } from './VillageChimneySmoke';

// The real chimney and the real reconciler, over a renderer that draws nothing.
const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh });
  setVisualTerm('artD10', 1);
});
afterEach(async () => {
  await stop();
  useGameSimulationStore.setState(before);
});
afterAll(() => vi.unstubAllGlobals());

it('moves the smoke in every frame, not only when the hour ticks', async () => {
  useGameSimulationStore.setState({ gameDay: 1, gameTime: 18, gameSpeed: 30, isTabVisible: true });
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
    store = root.render(
      <>
        <ChimneyMouth position={[0, 6, 0]} />
        <VillageChimneySmoke />
      </>
    );
    store.getState().camera.position.set(0, 6, 30);
  });
  stop = async () => act(async () => root.unmount());
  const smoke = store.getState().scene.getObjectByName('village-chimney-smoke') as THREE.Mesh;
  let last: ArrayLike<number> = [];
  for (let i = 0; i < 90; i++) {
    if (i % 30 === 0)
      useGameSimulationStore.setState((s) => ({ gameTime: s.gameTime + (0.5 * 30) / 3600 }));
    await act(async () => advance((i + 1) / 60));
    const at = smoke.geometry.attributes.position.array.slice();
    // The clock starts on the first tick and has something to follow from the second.
    if (i >= 30) expect(at, `frame ${i}`).not.toEqual(last);
    last = at;
  }
  expect(smoke.visible).toBe(true);
});
