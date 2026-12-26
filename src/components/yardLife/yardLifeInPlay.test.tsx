/** The yard and the roads as the game mounts them: what they are told, and who they stop for. */
import * as THREE from 'three';
import { act, advance, createRoot, extend, useFrame } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=D7'));

import { valleyRoutes } from '../../constants/valleyTrafficLayout';
import { createPresentedClock, type PresentedClock } from '../../simulation/presentedClock';
import { createRoadPose, sampleRoad } from '../../simulation/vehicles/roadPath';
import type { RoadOutlook } from '../../simulation/vehicles/valleyTraffic';
import { STACKS_AT_START, stackPlace } from '../../simulation/yardCrew';
import { STACK_SLOTS } from '../../constants/yardLifeLayout';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { positionRegistry } from '../../utils/positionRegistry';
import { FrontYardWork } from './FrontYardWork';
import { createValleyNow, useTrafficWorld, useValleyDrive, type ValleyNow } from './ValleyTraffic';
import { valleyTrafficNow } from './valleyTrafficNow';

const DT = 1 / 30;
const campaign = useOperationsCampaignStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await stop();
  stop = async () => {};
  positionRegistry.unregister('forklift-1');
  useOperationsCampaignStore.setState(campaign);
});
afterAll(() => vi.unstubAllGlobals());

async function mount(node: ReactNode) {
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
    store = root.render(node);
    store.getState().camera.position.set(0, 60, 0);
  });
  stop = async () => act(async () => root.unmount());
  let at = 0;
  return {
    camera: store.getState().camera,
    frame: () => act(async () => advance((at += DT))),
  };
}
const clockAt = (hour: number): PresentedClock => ({
  ...createPresentedClock(hour),
  cut: false,
  moving: true,
  elapsed: DT,
});

it('tells the road whether the lorry at the dock is waiting for its load', async () => {
  const clock = clockAt(3);
  let outlook!: RoadOutlook;
  function Road() {
    const read = useTrafficWorld();
    useFrame(({ scene, camera }) => {
      clock.hour += 0.01;
      ({ outlook } = read(scene, camera, clock, []));
    });
    return <group name="shipping-truck" userData={{ phase: 'docked' }} />;
  }
  const { frame } = await mount(<Road />);
  const load = async (status: 'held' | 'ready') => {
    const { execution } = campaign;
    const dispatchLoad = { ...execution.dispatchLoad, status };
    useOperationsCampaignStore.setState({ execution: { ...execution, dispatchLoad } });
    await frame();
    return outlook.upTunnel;
  };
  expect(await load('held')).toBe(Infinity);
  expect(await load('ready')).toBeLessThan(30);
});

it('stops a car for a forklift that was left on the road', async () => {
  const clock = clockAt(12);
  const now: { current: ValleyNow } = { current: createValleyNow(clock) };
  function Drive() {
    useValleyDrive(clock, now);
    return null;
  }
  const { frame } = await mount(<Drive />);
  const { station } = valleyRoutes();
  const driving = () =>
    now.current.traffic.vehicles.find(
      ({ route, leg, s, v }) => route?.startsWith('station') && leg === 0 && v > 6 && s > 30
    );
  for (let t = 0; !driving() && t < 60; t += DT) await frame();
  const car = driving();
  if (!car) throw new Error('nobody drove for a minute');
  const { road } = station[car.route === 'station-0' ? 0 : 1].legs[0];
  const { x, z, yaw } = sampleRoad(road, car.s + 24, createRoadPose());
  positionRegistry.register(
    'forklift-1',
    x,
    z,
    Math.sin(yaw),
    Math.cos(yaw),
    true,
    0,
    'forklift',
    true
  );
  const from = car.s;
  for (let t = 0; t < 10; t += DT) await frame();
  expect(car.v).toBeLessThan(0.05);
  expect(car.s + car.size.front).toBeLessThan(from + 24 - 1.6);
  positionRegistry.unregister('forklift-1');
  for (let t = 0; t < 6; t += DT) await frame();
  expect(car.s).toBeGreaterThan(from + 24);
}, 30_000);

it('stops the player at the stacks of empty pallets, and lets out whoever one was put down on', async () => {
  const clock = clockAt(0);
  const { frame, camera } = await mount(
    <FrontYardWork clock={clock} people={false} reducedMotion={false} />
  );
  await frame();
  STACKS_AT_START.forEach((slot, i) => {
    const { x, z } = STACK_SLOTS[slot];
    expect(walkingCollides(x, z), slot).toBe(true);
    expect(valleyTrafficNow.yard[i].present).toBe(true);
  });
  // Somebody waits where the first stack is taken to.
  const seconds = Array.from({ length: 400 }, (_, t) => t).find((t) => stackPlace(0, t) !== 's0')!;
  const { x, z } = STACK_SLOTS[stackPlace(0, seconds)];
  expect(walkingCollides(x, z)).toBe(false);
  camera.position.set(x + 0.3, 1.65, z);
  clock.hour = seconds / 120;
  await frame();
  expect(walkingCollides(x + 0.4, z)).toBe(false);
  camera.position.x = x + 1.2;
  await frame();
  expect(walkingCollides(x + 0.4, z)).toBe(true);
  await stop();
  stop = async () => {};
  expect(valleyTrafficNow.yard).toHaveLength(0);
});
