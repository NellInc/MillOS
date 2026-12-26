import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getMachineAssemblyScale } from '../../constants/siteLayout';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useMotionPreferenceStore } from '../../stores/motionPreferenceStore';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { useProductionStore } from '../../stores/productionStore';
import type { MachineData } from '../../types';
import { SpoutingSystem } from '../SpoutingSystem';
import { machineInspectionCamera } from '../machines/machineInspectionCamera';
import { machineInspectionKind } from '../machines/machineInspectionGeometry';

vi.mock('../models/GeneratedGeometrySurface', () => ({ GeneratedGeometrySurface: () => null }));

const kept = <State,>(store: { getState: () => State; setState: (state: State) => unknown }) => {
  const before = store.getState();
  return () => store.setState(before);
};
const restore = [
  kept(useGameSimulationStore),
  kept(useGraphicsStore),
  kept(useMaterialFlowStore),
  kept(useMotionPreferenceStore),
  kept(useProcessInspectionStore),
  kept(useProductionStore),
];
const roster = (status: MachineData['status']) =>
  canonicalProcessMachines().map((machine) => ({ ...machine, status })) as MachineData[];
const showGrain = (enableGrainFlow: boolean) =>
  act(async () =>
    useGraphicsStore.setState(({ graphics }) => ({ graphics: { ...graphics, enableGrainFlow } }))
  );
/** Four minutes of the real plant, so that stock is in every kind of pipe. */
const runPlant = () => {
  for (let i = 0; i < 480; i += 1) useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);
};

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
beforeEach(() => {
  useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED });
  useProductionStore.setState({ machines: roster('running') });
});
let close = async () => {};
afterEach(async () => {
  await close();
  restore.forEach((put) => put());
});
afterAll(() => vi.unstubAllGlobals());

async function pipes() {
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  let store!: ReturnType<typeof root.render>;
  await showGrain(true);
  await act(async () => {
    store = root.render(<SpoutingSystem machines={roster('running')} enableAudio={false} />);
  });
  close = async () => act(async () => root.unmount());
  const stock = () =>
    store.getState().scene.getObjectByName('spout-product') as THREE.InstancedMesh;
  let now = 0;
  return {
    scene: () => store.getState().scene as THREE.Scene,
    stock,
    frames: (count: number) =>
      act(async () => {
        for (let i = 0; i < count; i += 1) advance((now += 1 / 30));
      }),
    /** How wide the stock stands in each glass, m. */
    widths: () => {
      const { count, instanceMatrix } = stock();
      return Array.from({ length: count }, (_, i) => instanceMatrix.array[i * 16]);
    },
  };
}
const flowing = (widths: readonly number[]) => widths.filter((width) => width > 0).length;

it('fills and empties the glasses under reduced motion, with the picture in them still', async () => {
  useMotionPreferenceStore.setState({ mode: 'reduce' });
  useProductionStore.setState({ machines: roster('idle') });
  const { stock, frames, widths } = await pipes();
  await frames(2);
  expect(flowing(widths())).toBe(0);
  useProductionStore.setState({ machines: roster('running') });
  runPlant();
  const picture = [...stock().geometry.getAttribute('stockRun').array];
  await frames(1);
  const first = Math.max(...widths());
  await frames(90);
  expect(flowing(widths())).toBeGreaterThan(widths().length / 2);
  // Stock comes in, it does not jump in.
  expect(Math.max(...widths())).toBeGreaterThan(first + 0.05);
  expect([...stock().geometry.getAttribute('stockRun').array]).toEqual(picture);
  useProductionStore.setState({ machines: roster('idle') });
  await frames(90);
  expect(flowing(widths())).toBe(0);
});

it('shows wheat over a mill that works its own stock, before any has come down the pipe', async () => {
  const { frames, widths } = await pipes();
  await frames(90);
  expect(flowing(widths())).toBeGreaterThan(0);
});

it('shows the same stock in glasses that are made again while the clock is held', async () => {
  const { frames, widths } = await pipes();
  runPlant();
  await frames(120);
  const running = widths();
  expect(flowing(running)).toBeGreaterThan(running.length / 2);
  useGameSimulationStore.setState({ gameSpeed: 0 });
  await showGrain(false);
  await showGrain(true);
  await frames(1);
  expect(widths()).toEqual(running);
});

it('stands before no sifter and runs through no silo that a look inside has opened', async () => {
  const { scene } = await pipes();
  const ray = new THREE.Raycaster();
  const open = (active: ReturnType<typeof useProcessInspectionStore.getState>['active']) =>
    act(async () => useProcessInspectionStore.setState({ active }));
  for (const machine of roster('running')) {
    const kind = machineInspectionKind(machine.type);
    // The fifth silo feeds no mill.
    if (kind !== 'sifter' && (kind !== 'silo' || machine.id === 'silo-4')) continue;
    const { eye, target } = machineInspectionCamera(
      kind,
      2,
      machine.position,
      getMachineAssemblyScale(machine)
    );
    const from = new THREE.Vector3(...eye);
    // Across a sifter's decks; up a silo's cut face, on the side its pipe leaves by.
    const looks = Array.from({ length: 41 }, (_, i) => {
      const at = new THREE.Vector3(...target);
      if (kind === 'sifter') return at.add(new THREE.Vector3(-1.4 + i * 0.07, 0, 0));
      return at.add(new THREE.Vector3(0, -4 + i * 0.2, target[2] > 26.7 ? -3 : 3));
    });
    const onPipes = () => {
      const drawn: THREE.Object3D[] = [];
      scene().traverseVisible((o) => void (o instanceof THREE.Mesh && drawn.push(o)));
      return looks.filter((at) => {
        ray.far = from.distanceTo(at);
        ray.set(from, at.clone().sub(from).normalize());
        return ray.intersectObjects(drawn, false).length > 0;
      }).length;
    };
    expect(onPipes(), machine.id).toBeGreaterThan(0);
    await open({ id: machine.id, kind, name: machine.name });
    expect(onPipes(), machine.id).toBe(0);
    await open(null);
  }
  expect(scene().getObjectByName('process-spouting-network')!.visible).toBe(true);
});
