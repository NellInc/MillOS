/** The truck wash and the feed tanker as the game mounts them: neither sets out across the other. */
import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../models/WorkerModel', () => ({ WorkerModel: () => null }));

import { setVisualTerm } from '../../runtime/visualTerms';
import { STANDARD_HOURS_PER_REAL_SECOND } from '../../simulation/communityLife';
import { feedRoundAt } from '../../simulation/feedTankerRound';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { FeedTankerYard } from '../yardLife/FeedTanker';
import { feedTankerNow } from '../yardLife/feedTankerNow';
import { MillTruckWash } from './MillTruckWash';
import { millLorryNow } from './truckWashNow';

const lorry = { ...millLorryNow };
const { gameTime } = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await stop();
  setVisualTerm('feedTankerAt', 1);
  feedTankerNow.round = null;
  Object.assign(millLorryNow, lorry);
  useGameSimulationStore.setState({ gameTime });
});
afterAll(() => vi.unstubAllGlobals());

/** Mounts it with the camera far off, and hands back a clock to run it on by. */
async function mount(node: ReactNode) {
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  await act(async () => {
    root.render(node).getState().camera.position.set(0, 400, 0);
  });
  stop = async () => act(async () => root.unmount());
  let at = 0;
  return (seconds: number) =>
    act(async () => {
      for (const end = at + seconds; at < end; ) {
        at += 0.1;
        useGameSimulationStore.setState({
          gameTime: gameTime + at * STANDARD_HOURS_PER_REAL_SECOND,
        });
        advance(at);
      }
    });
}

it('keeps the lorry at its rest until the tanker is by', async () => {
  const run = await mount(<MillTruckWash />);
  feedTankerNow.round = { ...feedRoundAt(0), stage: 'in' };
  await run(120);
  expect(millLorryNow.atRest).toBe(true);
  feedTankerNow.round = null;
  await run(10);
  expect(millLorryNow.atRest).toBe(false);
});

it('keeps the tanker at the bay until the lorry is back at its rest', async () => {
  setVisualTerm('feedTankerAt', 0.7);
  Object.assign(millLorryNow, { present: true, atRest: false });
  const run = await mount(<FeedTankerYard />);
  await run(5);
  expect(feedTankerNow.round?.stage).toBe('ready');
  millLorryNow.atRest = true;
  await run(5);
  expect(feedTankerNow.round?.stage).toBe('out');
});
