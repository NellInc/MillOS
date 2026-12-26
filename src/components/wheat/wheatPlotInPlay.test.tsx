import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { cropYearShifts } from '../../chronicle/schedule';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { WHEAT_STARTS } from '../../simulation/valleySeason';
import { WheatPlot } from './WheatPlot';

// The combine's driver is a model file.
vi.mock('../scenery/DrivingSeat', () => ({ DrivingSeat: () => null }));

const chronicle = useChronicleStore.getState(),
  campaign = useOperationsCampaignStore.getState(),
  game = useGameSimulationStore.getState();

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend(THREE as never);
  // Half way through one of the combine's circuits, and held there.
  useGameSimulationStore.setState({ gameDay: 4, gameTime: 2.5, timeOfDayHeld: true });
});
afterAll(() => {
  useChronicleStore.setState(chronicle, true);
  useOperationsCampaignStore.setState(campaign, true);
  useGameSimulationStore.setState(game, true);
  vi.unstubAllGlobals();
});

/** Puts the mill at a share of its first crop year, as playing on does. */
function cropYear(position: number) {
  const charter = { length: 'full' } as const;
  const shifts = position * cropYearShifts(charter, 0);
  useChronicleStore.setState({
    chronicle: {
      ...chronicle.chronicle,
      status: 'active',
      charter: charter as never,
      shift: Math.floor(shifts),
      lastReportEndedAt: 0,
    },
  });
  useOperationsCampaignStore.setState({ elapsedMinutes: (shifts % 1) * 480 });
}

async function plot() {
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
    store = root.render(<WheatPlot />);
  });
  const { scene } = store.getState();
  const mesh = (name: string) => scene.getObjectByName(name) as THREE.InstancedMesh;
  let seconds = 0;
  return {
    crop: mesh('wheat-near'),
    edge: mesh('wheat-fringe'),
    show: async (position: number) => {
      await act(async () => {
        cropYear(position);
        advance((seconds += 1 / 60));
      });
    },
    leave: () => act(async () => root.unmount()),
  };
}

const heights = new Map<THREE.BufferGeometry, number>();
/** Metres to which all but a few points of a plant reach, as drawn now. */
function drawn(mesh: THREE.InstancedMesh) {
  if (!mesh.visible || !mesh.count) return 0;
  let height = heights.get(mesh.geometry);
  if (height === undefined) {
    const y = Array.from(mesh.geometry.getAttribute('position').array)
      .filter((_, i) => i % 3 === 1)
      .sort((a, b) => a - b);
    heights.set(mesh.geometry, (height = y[Math.floor(y.length * 0.95)]));
  }
  return height * mesh.scale.y;
}

it('grows from seedlings to ears without a leap in any frame', async () => {
  const { crop, edge, show, leave } = await plot();
  // Coloured a moment before the seedlings are drawn as taller plants.
  await show(0.6837);
  let was = [drawn(crop), drawn(edge)];
  expect(was[0]).toBeGreaterThan(0.1);
  expect(was[1]).toBe(0);
  for (let position = 0.6839; position < 0.87; position += 0.0004) {
    await show(position);
    const now = [drawn(crop), drawn(edge)];
    now.forEach((height, i) =>
      expect(Math.abs(height - was[i]), `${i ? 'edge' : 'crop'} at ${position}`).toBeLessThan(0.09)
    );
    was = now;
  }
  expect(Math.min(...was)).toBeGreaterThan(0.8);
  await leave();
}, 60_000);

it('keeps the loose edge round a crop that is still being cut when the stubble weeks begin', async () => {
  const { crop, edge, show, leave } = await plot();
  await show(WHEAT_STARTS.stubble - 0.001);
  const before = [crop.count, edge.count];
  expect(before[0]).toBeGreaterThan(0);
  expect(before[0]).toBeLessThan(crop.instanceMatrix.count);
  expect(before[1]).toBeGreaterThan(0);
  await show(WHEAT_STARTS.stubble + 0.001);
  expect([crop.count, edge.count]).toEqual(before);
  await leave();
});
