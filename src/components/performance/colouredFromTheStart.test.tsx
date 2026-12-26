import * as THREE from 'three';
import type { ReactNode } from 'react';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useProductionStore } from '../../stores/productionStore';
import type { MachineData } from '../../types';
import { MachineTrouble } from '../trouble/MachineTrouble';
import { HollowTruckTrailer } from '../truckbay/HollowTrailer';

/**
 * three makes another program for a mesh that gains a colour per copy, and makes
 * it inside the draw that needs it. A mesh that is hidden until something
 * happens in play must have its colours before the start-up compile.
 */
const production = useProductionStore.getState();
const campaign = useOperationsCampaignStore.getState();
let close = async () => {};

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await close();
  useProductionStore.setState(production);
  useOperationsCampaignStore.setState(campaign);
});
afterAll(() => vi.unstubAllGlobals());

async function mounted(element: ReactNode) {
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  const show = (next: ReactNode) =>
    act(async () => {
      store = root.render(next);
    });
  await show(element);
  close = async () => act(async () => root.unmount());
  return { scene: store.getState().scene, show };
}

it('has the colours of spilled stock before the first machine is in trouble', async () => {
  const machines = canonicalProcessMachines().map((machine) => ({
    ...machine,
    status: 'running',
  })) as MachineData[];
  useProductionStore.setState({ machines });
  const seat = { current: null };
  const trouble = (of: MachineData[]) => (
    <MachineTrouble
      machines={of}
      seats={seat}
      mills={seat}
      sifters={seat}
      packers={seat}
      inspectionId={null}
    />
  );
  const { scene, show } = await mounted(trouble(machines));
  const loose = () =>
    ['trouble-spills', 'trouble-tongues'].map(
      (name) => scene.getObjectByName(name) as THREE.InstancedMesh
    );
  const ready = () => loose().map(({ visible, instanceColor }) => [visible, !!instanceColor]);
  const waiting = [
    [false, true],
    [false, true],
  ];
  expect(ready()).toEqual(waiting);
  // Another number of machines makes the meshes again.
  const first = loose();
  await show(trouble(machines.slice(1)));
  loose().forEach((mesh, i) => expect(mesh).not.toBe(first[i]));
  expect(ready()).toEqual(waiting);
  // And these are the two that a breakdown shows.
  useProductionStore.setState({
    machines: machines.map((m) => (m.id === 'rm-102' ? { ...m, status: 'critical' } : m)),
  });
  await act(async () => {
    for (let i = 1; i < 600; i += 1) advance(i / 30);
  });
  expect(loose().map(({ visible }) => visible)).toEqual([true, true]);
});

it('has the colours of the pallets in a flour lorry before one is aboard', async () => {
  const paint = new THREE.MeshStandardMaterial();
  const { scene } = await mounted(
    <HollowTruckTrailer
      stateRef={{ current: { x: 0, z: 0, rotation: 0, trailerAngle: 0, doorOpenAmount: 0 } }}
      skin={paint}
      metal={paint}
      matte={paint}
      lamps={{ brake: paint, reverse: paint, 'left-signal': paint, 'right-signal': paint }}
      cargo="flour"
    />
  );
  const pallets = () =>
    scene.getObjectByName('trailer-flour-pallets')!.children as THREE.InstancedMesh[];
  const coloured = () => pallets().map(({ instanceColor }) => !!instanceColor);
  expect(coloured()).toEqual([true, true, true]);
  const sacks = pallets()[2];
  // Another flour's sacks are a new mesh.
  await act(async () =>
    useOperationsCampaignStore.setState(({ execution }) => ({
      execution: { ...execution, recipeId: 'fine_semolina' },
    }))
  );
  expect(pallets()[2]).not.toBe(sacks);
  expect(coloured()).toEqual([true, true, true]);
});
