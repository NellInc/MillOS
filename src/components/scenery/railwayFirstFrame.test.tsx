import * as THREE from 'three';
import { act, advance, createRoot, extend } from '@react-three/fiber';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RAILWAY_TIMETABLE } from '../../constants/railwayLayout';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { ENGINE } from './engine/engineLayout';
import { RailwayTrain } from './RailwayTrain';

const company = vi.hoisted(() => ({ dressed: false }));
vi.mock('./coach/CoachPassengers', () => ({
  CoachPassengers: ({ near }: { near: boolean }) => {
    company.dressed = near;
    return null;
  },
}));
vi.mock('./engine/EngineCrew', () => ({ CREW_REACH: 46, EngineCrew: () => null }));

// The real train and the real reconciler, over a renderer that draws nothing.
const before = useGameSimulationStore.getState();
let stop = async () => {};
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh });
});
afterEach(async () => {
  await stop();
  useGameSimulationStore.setState({
    gameTime: before.gameTime,
    gameDay: before.gameDay,
    gameSpeed: before.gameSpeed,
    isTabVisible: before.isTabVisible,
  });
});
afterAll(() => vi.unstubAllGlobals());

/** The page opens at ten, with a train at the platform. */
async function open(eye: readonly [number, number, number]) {
  company.dressed = false;
  useGameSimulationStore.setState({
    gameTime: 10,
    gameDay: 1,
    gameSpeed: 30,
    isTabVisible: true,
  });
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
    store = root.render(<RailwayTrain />);
    store.getState().camera.position.set(...eye);
  });
  stop = async () => {
    await act(async () => root.unmount());
    stop = async () => {};
  };
  let now = 0;
  const { scene, camera } = store.getState();
  return { scene, camera, frame: () => act(async () => advance((now += 1 / 60))) };
}

// Building the whole train takes seconds on a slow machine.
describe('the first frames of the train', { timeout: 60_000 }, () => {
  it('keeps the driving wheels in the picture by where they are, not by where they began', async () => {
    const { scene, frame } = await open([152.5, 3, 68]);
    const wheels = scene.getObjectByName('railway-engine-drivers') as THREE.InstancedMesh;
    // What the renderer does with a mesh it is about to draw.
    const seen = () => {
      if (!wheels.boundingSphere) wheels.computeBoundingSphere();
      return wheels.boundingSphere!;
    };
    for (let i = 0; i < 3; i++) {
      await frame();
      expect(scene.getObjectByName('railway-train')!.visible).toBe(true);
      seen();
    }
    for (const z of ENGINE.drivers) {
      const rim = new THREE.Vector3(0, ENGINE.wheelRadius * 2, z);
      expect(seen().containsPoint(rim), `axle at ${z}`).toBe(true);
    }
  });

  it('dresses the passengers for somebody near the coaches, not for the opening view', async () => {
    const { camera, frame } = await open([-61, 32, 132]);
    for (let i = 0; i < 3; i++) await frame();
    expect(company.dressed).toBe(false);
    camera.position.set(152.5, 3, 50);
    await frame();
    expect(company.dressed).toBe(true);
  });

  it('does not hop when the game stops itself in the tick that moved the hour', async () => {
    const { scene, frame } = await open([152.5, 3, 68]);
    const engine = scene.getObjectByName('railway-engine-drivers')!;
    const at = () => {
      scene.updateMatrixWorld(true);
      return engine.getWorldPosition(new THREE.Vector3());
    };
    const go = (hours: number, gameSpeed: number) =>
      useGameSimulationStore.setState(({ gameTime }) => ({
        gameTime: gameTime + hours,
        gameSpeed,
      }));
    // Off from the platform, and well under way.
    go(RAILWAY_TIMETABLE.standHours / 2 + RAILWAY_TIMETABLE.departHours / 2, 0);
    await frame();
    const tick = (0.5 * 120) / 3600;
    go(tick, 120);
    await frame();
    await frame();
    const before = at();
    go(tick, 0);
    await frame();
    expect(at().distanceTo(before)).toBe(0);
    // Another hour chosen while the clock is held is a jump, and the train goes with it.
    go(tick, 0);
    await frame();
    expect(at().distanceTo(before)).toBeGreaterThan(1);
  });
});
