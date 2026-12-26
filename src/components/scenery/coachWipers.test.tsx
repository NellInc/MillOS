import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { COMMUNITY_TRANSIT_GEOMETRY, CommunityBus } from './CommunityTransit';

// Both paint lettering on a canvas, which there is none of here.
vi.mock('./CoachBlind', () => ({ CoachBlind: () => null }));
vi.mock('./coachLivery', async (original) => ({
  ...(await original<typeof import('./coachLivery')>()),
  transferPaint: () => undefined,
}));

const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await stop();
  useGameSimulationStore.setState(before);
});
afterAll(() => vi.unstubAllGlobals());

it('sweeps the wipers evenly between two ticks of the hour, at any pace, and holds them on pause', async () => {
  useGameSimulationStore.setState({ gameDay: 1, gameTime: 15, gameSpeed: 120, weather: 'rain' });
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  await act(async () => {
    root.render(
      <CommunityBus pose={{ x: 0, z: 0, rotation: 0, doorsOpen: false, visible: true }} />
    );
  });
  stop = async () => act(async () => root.unmount());
  // The four parts of the wipers close the coach's own geometry.
  const parts = COMMUNITY_TRANSIT_GEOMETRY.bus.attributes.position;
  const blades = () => parts.array.slice((parts.count - 4 * 36) * 3);
  let now = 0;
  const frame = () => act(async () => advance((now += 1 / 60)));
  await frame();
  let last = blades();
  let most = 0;
  for (let i = 0; i < 40; i++) {
    await frame();
    const next = blades();
    const moved = Math.max(...next.map((value, k) => Math.abs(value - last[k])));
    expect(moved, `frame ${i}`).toBeGreaterThan(0);
    most = Math.max(most, moved);
    last = next;
  }
  expect(most).toBeLessThan(0.04);
  useGameSimulationStore.setState({ gameSpeed: 0 });
  await frame();
  expect(blades()).toEqual(last);
});
