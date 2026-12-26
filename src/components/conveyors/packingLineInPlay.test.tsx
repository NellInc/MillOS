import * as THREE from 'three';
import type { ReactNode } from 'react';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { placeCargo } from '../../simulation/forkliftCargoStations';
import { forkliftCargoStation, resetForkliftCargoStations } from '../../stores/forkliftCargoStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import type { MachineData } from '../../types';
import { PackerCounters } from '../machines/PackerCounters';
import { DispatchArm } from './DispatchArm';
import { SackLine, type SackLineDrive } from './SackLine';

vi.mock('@react-three/drei', async (original) => ({
  ...(await original<typeof import('@react-three/drei')>()),
  Html: () => null,
}));

const before = useGameSimulationStore.getState();
let stop = async () => {};
let now = 0;
const frame = () => act(async () => advance((now += 1 / 60)));

async function mounted(element: ReactNode): Promise<THREE.Scene> {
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
    store = root.render(element);
  });
  stop = async () => act(async () => root.unmount());
  return store.getState().scene;
}

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await stop();
  stop = async () => {};
  useGameSimulationStore.setState(before);
  resetForkliftCargoStations();
});
afterAll(() => vi.unstubAllGlobals());

it('opens the label over the sack pointed at while the belt stands still, and moves it with the next', async () => {
  const drive: SackLineDrive = {
    travel: 0,
    packerDischarging: [true, true, true],
    sacksAboard: 0,
  };
  const scene = await mounted(<SackLine drive={drive} />);
  const line = scene.getObjectByName('line-sacks')!;
  const sacks = line.children.find(
    (child) => child.name.startsWith('line-sacks-') && child.visible
  ) as THREE.InstancedMesh & {
    __r3f: { handlers: { onPointerOver(event: unknown): void } };
  };
  const at = new THREE.Matrix4();
  for (const instanceId of [2, 9]) {
    await act(async () =>
      sacks.__r3f.handlers.onPointerOver({ stopPropagation: () => {}, instanceId })
    );
    await frame();
    const label = line.children.find((child) => child instanceof THREE.Group)!;
    sacks.getMatrixAt(instanceId, at);
    expect(label.position.x).toBeCloseTo(at.elements[12], 4);
    expect(label.position.z).toBeCloseTo(at.elements[14], 4);
    expect(label.position.y).toBeGreaterThan(at.elements[13] + 0.5);
  }
});

it('keeps the arm over its table when a whole pallet is put back, and over the pallet it has just built', async () => {
  const live = forkliftCargoStation('forklift-1', 'pickup')!;
  live.pose = { x: -17.6, y: 0.06, z: 42, heading: Math.PI / 2 };
  const scene = await mounted(<DispatchArm />);
  const hand = (scene.getObjectByName('sack-arm') as THREE.SkinnedMesh).skeleton.bones[3];
  await frame();
  await frame();
  const waiting = hand.position.clone();
  placeCargo(live.station);
  await frame();
  expect(hand.position.distanceTo(waiting)).toBeLessThan(0.1);

  live.station.progress = 0.9999;
  await frame();
  const laying = hand.position.clone();
  expect(laying.distanceTo(waiting)).toBeGreaterThan(3);
  live.station.progress = 1;
  await frame();
  expect(hand.position.distanceTo(laying)).toBeLessThan(0.1);
});

it('frees the count screens’ shape when an inspection takes them away', async () => {
  const packers = SITE_LAYOUT.machines.packers.map(({ position }) => ({
    position,
  })) as unknown as MachineData[];
  const scene = await mounted(<PackerCounters packers={packers} />);
  const freed = vi.fn();
  (scene.getObjectByName('packer-counters') as THREE.Mesh).geometry.addEventListener(
    'dispose',
    freed
  );
  await frame();
  expect(freed).not.toHaveBeenCalled();
  await stop();
  stop = async () => {};
  expect(freed).toHaveBeenCalledTimes(1);
});
