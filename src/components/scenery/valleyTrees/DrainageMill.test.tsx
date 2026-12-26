import * as THREE from 'three';
import { act, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { collectStaticBatchCandidates } from '../../performance/StaticMeshBatch';
import { DrainageMill } from './DrainageMill';

const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh });
});
afterEach(async () => {
  await stop();
  useGameSimulationStore.setState({ gameSpeed: before.gameSpeed });
});
afterAll(() => vi.unstubAllGlobals());

it('keeps its sails and wheel out of the still batch while a saved game holds the clock', async () => {
  // Nothing turns then, so the batcher cannot tell by looking what will turn later.
  useGameSimulationStore.setState({ gameSpeed: 0 });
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
    store = root.render(<DrainageMill />);
  });
  stop = async () => act(async () => root.unmount());
  const mill = store.getState().scene.getObjectByName('drainage-mill') as THREE.Group;
  const batched = collectStaticBatchCandidates(mill).map(({ mesh }) => mesh);
  expect(batched).toContain(mill.children[0]);
  for (const part of ['drainage-mill-sails', 'drainage-mill-wheel'])
    expect(batched, part).not.toContain(mill.getObjectByName(part));
});
