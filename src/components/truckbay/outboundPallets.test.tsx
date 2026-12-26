import { act, advance, createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  cargoStationTravel,
  CARGO_TRAILER_DEPTH_METRES,
  placeCargo,
  stepCargoStation,
} from '../../simulation/forkliftCargoStations';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { forkliftCargoStation, resetForkliftCargoStations } from '../../stores/forkliftCargoStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  useOperationsCampaignStore,
  type DispatchLoadStatus,
} from '../../stores/operationsCampaignStore';
import { HollowTruckTrailer } from './HollowTrailer';
import { TRAILER_FORK_SLOT_Z } from './hollowTrailerParts';

const FRAME = 1 / 30;
/** A pallet's depth along the trailer. */
const DEEP = 0.8;
const game = useGameSimulationStore.getState();
const campaign = useOperationsCampaignStore.getState();

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
beforeEach(() => {
  resetForkliftCargoStations();
  useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED });
});
afterEach(() => {
  resetForkliftCargoStations();
  useGameSimulationStore.setState(game, true);
  useOperationsCampaignStore.setState(campaign, true);
});
afterAll(() => vi.unstubAllGlobals());

const load = (loadedKg: number, status: DispatchLoadStatus) => {
  const { execution } = useOperationsCampaignStore.getState();
  useOperationsCampaignStore.setState({
    execution: { ...execution, dispatchLoad: { ...execution.dispatchLoad, loadedKg, status } },
  });
};

/** A flour lorry's trailer at the dock, its doors shut, and where its pallets are drawn. */
async function trailer() {
  const canvas = {} as HTMLCanvasElement;
  const root = createRoot(canvas);
  await root.configure({
    gl: { domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() } as never,
    frameloop: 'never',
    dpr: 1,
    size: { width: 64, height: 64, top: 0, left: 0 },
  });
  const state = { x: 0, z: 0, rotation: 0, trailerAngle: 0, doorOpenAmount: 0 };
  const paint = new THREE.MeshStandardMaterial();
  const lamps = { brake: paint, reverse: paint, 'left-signal': paint, 'right-signal': paint };
  let store!: ReturnType<typeof root.render>;
  await act(async () => {
    store = root.render(
      <HollowTruckTrailer
        stateRef={{ current: state }}
        skin={paint}
        metal={paint}
        matte={paint}
        lamps={lamps}
        cargo="flour"
      />
    );
    store.getState().camera.position.set(0, 2, -20);
  });
  const group = store.getState().scene.getObjectByName('trailer-flour-pallets')!;
  const mesh = group.children[1] as THREE.InstancedMesh;
  const at = new THREE.Matrix4();
  let seconds = 0;
  const frame = async () => {
    seconds += FRAME;
    await act(async () => advance(seconds));
  };
  await frame();
  return {
    state,
    frame,
    count: () => mesh.count,
    places: () =>
      Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, at);
        return at.elements[14];
      }),
    close: () => act(async () => root.unmount()),
  };
}

it('opens on an empty floor after a lorry that left full, and fills as it is loaded', async () => {
  const lorry = await trailer();
  // The plant keeps the last lorry's figure until this one's loading begins.
  load(5000, 'departed');
  lorry.state.doorOpenAmount = 1;
  for (let i = 0; i < 30; i += 1) {
    await lorry.frame();
    expect(lorry.count()).toBe(0);
  }
  for (const [kg, pallets] of [
    [0, 0],
    [900, 2],
    [5000, 15],
  ]) {
    load(kg, 'loading');
    await lorry.frame();
    expect(lorry.count(), `${kg} kg`).toBe(pallets);
  }
  await lorry.close();
});

it('makes room for each pallet the forklift puts into a waiting lorry', async () => {
  const lorry = await trailer();
  load(900, 'loading');
  lorry.state.doorOpenAmount = 1;
  await lorry.frame();
  const { station } = forkliftCargoStation('forklift-1', 'dropoff')!;
  for (let pallet = 1; pallet <= 3; pallet += 1) {
    placeCargo(station);
    let before = lorry.places();
    while (station.present) {
      stepCargoStation(station, { stockToShip: true, transferReady: true }, FRAME);
      const sliding = station.present;
      const z = TRAILER_FORK_SLOT_Z - CARGO_TRAILER_DEPTH_METRES + cargoStationTravel(station);
      await lorry.frame();
      const now = lorry.places();
      before.forEach((was, i) => {
        expect(Math.abs(now[i] - was), `pallet ${pallet} moves ${i} on`).toBeLessThan(0.05);
        if (sliding) expect(now[i] - z, `pallet ${pallet} behind ${i}`).toBeGreaterThan(DEEP);
      });
      before = now;
    }
    expect(lorry.count()).toBe(2 + pallet);
    const stood = [...lorry.places()].sort((a, b) => a - b);
    expect(stood[0]).toBeCloseTo(TRAILER_FORK_SLOT_Z, 5);
    for (let i = 1; i < pallet; i += 1) expect(stood[i] - stood[i - 1]).toBeGreaterThan(DEEP);
  }
  await lorry.close();
});
