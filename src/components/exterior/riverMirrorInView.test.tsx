import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { captureWaterScene, WaterSceneReflection } from './WaterSceneReflection';

const graphics = useGraphicsStore.getState().graphics;
const { isTabVisible } = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group });
});
afterEach(async () => {
  await stop();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.millosStartupReady;
  useGraphicsStore.setState({ graphics });
  useGameSimulationStore.setState({ isTabVisible });
});
afterAll(() => vi.unstubAllGlobals());

it('makes no river picture for somebody near the river who looks away from it (ART E5)', async () => {
  document.documentElement.dataset.millosStartupReady = 'true';
  useGraphicsStore.setState({ graphics: { ...graphics, quality: 'high' } });
  useGameSimulationStore.setState({ isTabVisible: true });
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 160, height: 90, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  await act(async () => {
    store = root.render(<WaterSceneReflection />);
  });
  stop = async () => act(async () => root.unmount());
  const { gl, scene, camera } = store.getState();
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 5000));
  // Every picture begins by going through the scene for what to put in it.
  const search = vi.spyOn(scene, 'traverseVisible');
  /** What the river's own draw does; three makes it whichever way the viewer looks. */
  const pictures = (x: number, z: number, dx: number, dz: number) => {
    camera.position.set(x, 1.7, z);
    camera.lookAt(x + dx, 1.7, z + dz);
    camera.updateMatrixWorld();
    search.mockClear();
    captureWaterScene(gl, scene, camera);
    return search.mock.calls.length;
  };
  for (const [x, z] of [
    [60, -60],
    [-60, -70],
    [0, -100],
    [-80, -100],
  ]) {
    expect(pictures(x, z, 0, 1), `south from ${x}, ${z}`).toBe(0);
    expect(pictures(x, z, 0, -1), `north from ${x}, ${z}`).toBe(1);
  }
});
