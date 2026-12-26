import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const harness = vi.hoisted(() => ({
  effects: [] as Array<() => void | (() => void)>,
  cleanups: [] as Array<() => void>,
  frames: [] as Array<(state: unknown, delta: number) => void>,
  participants: new Map<string, { capture: () => any; restore: (state: any) => void }>(),
}));

// The live component with deterministic hooks, as ForkliftSystem.speedZone
// drives it: refs own real Three groups and frames run on demand.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const three = await import('three');
  const hooks = {
    useRef: (value: unknown) => ({ current: value === null ? new three.Group() : value }),
    useState: (value: unknown) => [typeof value === 'function' ? value() : value, vi.fn()],
    useMemo: (factory: () => unknown) => factory(),
    useCallback: (callback: unknown) => callback,
    useEffect: (effect: () => void | (() => void)) => harness.effects.push(effect),
    useLayoutEffect: (effect: () => void | (() => void)) => harness.effects.push(effect),
    useId: () => 'handling-test',
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
    useDebugValue: () => undefined,
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('zustand', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zustand')>();
  const build = (initializer: Parameters<typeof actual.createStore>[0]) => {
    const store = actual.createStore(initializer);
    return Object.assign(
      (selector: (state: unknown) => unknown = (state) => state) => selector(store.getState()),
      store
    );
  };
  return {
    ...actual,
    create: (initializer?: Parameters<typeof actual.createStore>[0]) =>
      initializer ? build(initializer) : build,
  };
});
vi.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('zustand/react/shallow', () => ({ useShallow: (selector: unknown) => selector }));
vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@react-three/fiber')>()),
  useFrame: (frame: (typeof harness.frames)[number]) => harness.frames.push(frame),
}));
vi.mock('../simulation/workplaceReplayRuntime', () => ({
  isWorkplaceReplayRestoring: () => false,
  isWorkplaceReplayActive: () => false,
  registerReplayParticipant: (
    id: string,
    participant: typeof harness.participants extends Map<string, infer T> ? T : never
  ) => {
    harness.participants.set(id, participant);
    return () => {
      harness.participants.delete(id);
    };
  },
}));

import { ForkliftSystem } from './ForkliftSystem';
import { setVisualTerm } from '../runtime/visualTerms';
import { useProductionStore } from '../stores/productionStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { audioManager } from '../utils/audioManager';
import { useSafetyStore } from '../stores/safetyStore';
import {
  useLogisticsLayoutStore,
  defaultSavedLogisticsLayout,
} from '../stores/logisticsLayoutStore';
import { forkliftCargoStation, resetForkliftCargoStations } from '../stores/forkliftCargoStore';
import {
  manualForkliftInput,
  resetManualForkliftInput,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { FORKLIFT_FRONT_AXLE } from '../simulation/vehicles/forkliftTurn';

const camera = new THREE.PerspectiveCamera();
const scene = new THREE.Scene();
const personnel = new THREE.Group();
personnel.name = 'world-personnel';
scene.add(personnel);
const frameState = { camera, scene, clock: { elapsedTime: 0 } };
let ticks = 0;
const FRAME = 1 / 30;

const runFrame = () => {
  ticks += 1;
  frameState.clock.elapsedTime = ticks * FRAME;
  for (const frame of harness.frames) frame(frameState, FRAME);
};

const initialSafety = useSafetyStore.getInitialState();
const initialTrucks = useTruckScheduleStore.getState().truckSchedule;
const initialExecution = useOperationsCampaignStore.getState().execution;

function reset(): void {
  for (const cleanup of harness.cleanups.splice(0)) cleanup();
  harness.frames.length = 0;
  harness.effects.length = 0;
  harness.participants.clear();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  resetForkliftCargoStations();
  useProductionStore.setState({ productionSpeed: 1 });
  useGameSimulationStore.setState({
    gameSpeed: STANDARD_GAME_SPEED,
    isTabVisible: true,
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  useSafetyStore.setState(initialSafety, true);
  const docked = { truckActive: true, lifecyclePhase: 'docked', transferReady: true } as const;
  // Flour is released and the lorry is loading, so the shipping run is wanted.
  useOperationsCampaignStore.setState({
    execution: {
      ...initialExecution,
      releasedFinishedKg: 20_000,
      dispatchLoad: { ...initialExecution.dispatchLoad, status: 'loading' },
    },
  });
  useTruckScheduleStore.setState({
    truckSchedule: {
      ...initialTrucks,
      shipping: { ...initialTrucks.shipping, ...docked },
      receiving: { ...initialTrucks.receiving, ...docked },
    },
  });
}

beforeEach(() => {
  vi.spyOn(audioManager, 'playHorn').mockImplementation(() => undefined);
  reset();
});
afterEach(() => {
  for (const cleanup of harness.cleanups.splice(0)) cleanup();
  useTruckScheduleStore.setState({ truckSchedule: initialTrucks });
  useOperationsCampaignStore.setState({ execution: initialExecution });
  useSafetyStore.setState(initialSafety, true);
  setVisualTerm('artD3', 0);
  useForkliftDriveStore.setState({ drivenId: null });
  resetManualForkliftInput();
  vi.restoreAllMocks();
});

type Participant = { capture: () => any; restore: (state: any) => void };

function mount(): Participant {
  const tree = ForkliftSystem({}) as React.ReactElement<{ children: any[] }>;
  for (const element of tree.props.children[1]) element.type(element.props);
  for (const effect of harness.effects.splice(0)) {
    const cleanup = effect();
    if (cleanup) harness.cleanups.push(cleanup);
  }
  return harness.participants.get('forklift:forklift-1')!;
}

/** The whole fleet as it first stood: a mounted one carries on from the last run otherwise. */
let standing: Map<string, any> | null = null;
function mountFromStart(): Participant {
  const participant = mount();
  standing ??= new Map(
    [...harness.participants].map(([id, one]) => [id, structuredClone(one.capture())])
  );
  for (const [id, snapshot] of standing)
    harness.participants.get(id)?.restore(structuredClone(snapshot));
  return participant;
}

/** Everything the plant goes by, and nothing that is only drawn. */
const plantOf = (snapshot: any) => {
  const {
    drawnTurn: _turn,
    transform: _transform,
    forkHeightRef: _forks,
    mastTiltRef: _mast,
    steeringAngleRef: _steer,
    ...plant
  } = snapshot;
  return JSON.stringify(plant);
};

interface Trip {
  plant: string[];
  drawn: Array<{ x: number; z: number; heading: number; operation: string; loaded: boolean }>;
}

/** Forklift 1 for `seconds`, from the same standing start. */
function trip(switched: boolean, seconds: number): Trip {
  reset();
  ticks = 0;
  setVisualTerm('artD3', switched ? 1 : 0);
  const participant = mountFromStart();
  // A finished pallet waits at the packing line for it.
  const pickup = forkliftCargoStation('forklift-1', 'pickup')!;
  Object.assign(pickup.station, { present: true, progress: 1 });
  const out: Trip = { plant: [], drawn: [] };
  for (let i = 0; i < seconds / FRAME; i += 1) {
    runFrame();
    const snapshot = participant.capture();
    out.plant.push(plantOf(snapshot));
    out.drawn.push({
      x: snapshot.transform.position[0],
      z: snapshot.transform.position[2],
      heading: snapshot.transform.rotation[1],
      operation: snapshot.operationRef,
      loaded: snapshot.hasCargoRef,
    });
  }
  return out;
}

const turnOf = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

describe('how a forklift is drawn working (art D3)', () => {
  it('changes no figure of the plant: every frame of a trip is the same with it on', () => {
    const before = trip(false, 150);
    const after = trip(true, 150);
    const operations = new Set(before.drawn.map(({ operation }) => operation));
    const reasons = [...new Set(before.plant.map((line) => JSON.parse(line).stopReasonRef))];
    expect([...operations].sort(), `${reasons} ${before.plant[before.plant.length - 1]}`).toEqual([
      'loading',
      'traveling',
      'unloading',
    ]);
    const parted = before.plant.findIndex((line, i) => line !== after.plant[i]);
    expect(
      parted,
      parted < 0 ? '' : `${parted}\n${before.plant[parted]}\n${after.plant[parted]}`
    ).toBe(-1);
    // And it is drawn differently, or this proved nothing.
    expect(
      Math.max(
        ...before.drawn.map(({ x, z }, i) => Math.hypot(x - after.drawn[i].x, z - after.drawn[i].z))
      )
    ).toBeGreaterThan(0.4);
  });

  it('takes five seconds over the loaded half turn, its front wheels rolling and never sliding', () => {
    const { drawn } = trip(true, 90);
    const start = drawn.findIndex(({ operation }) => operation === 'loading');
    expect(start).toBeGreaterThan(0);
    const came = drawn[start].heading;
    let first = -1;
    let last = -1;
    let slid = 0;
    let largest = 0;
    let quickest = 0;
    for (let i = start + 1; i < start + 14 / FRAME; i += 1) {
      const at = drawn[i];
      const was = drawn[i - 1];
      const swung = turnOf(was.heading, at.heading);
      quickest = Math.max(quickest, Math.abs(swung) / FRAME);
      largest = Math.max(largest, Math.hypot(at.x - was.x, at.z - was.z));
      if (Math.abs(turnOf(came, at.heading)) > 0.02 && first < 0) first = i;
      if (Math.abs(turnOf(came, at.heading)) < Math.PI - 0.06) last = i;
      const middle = was.heading + swung / 2;
      const axleX = at.x + Math.sin(at.heading) * FORKLIFT_FRONT_AXLE;
      const axleZ = at.z + Math.cos(at.heading) * FORKLIFT_FRONT_AXLE;
      const fromX = was.x + Math.sin(was.heading) * FORKLIFT_FRONT_AXLE;
      const fromZ = was.z + Math.cos(was.heading) * FORKLIFT_FRONT_AXLE;
      if (first > 0 && last === i)
        slid = Math.max(
          slid,
          Math.abs((axleX - fromX) * Math.cos(middle) - (axleZ - fromZ) * Math.sin(middle)) / FRAME
        );
    }
    expect((last - first) * FRAME).toBeGreaterThanOrEqual(4.4);
    expect(quickest).toBeLessThan(1.05);
    // Metres a second: the tyres' own give, not a slide.
    expect(slid).toBeLessThan(0.08);
    // Nothing jumps: the fastest it is ever drawn is its driving speed.
    expect(largest / FRAME).toBeLessThan(3.4);
  });

  it('gives the back wheels to a driver who boards it in the middle of its swing', () => {
    reset();
    ticks = 0;
    setVisualTerm('artD3', 1);
    const participant = mountFromStart();
    Object.assign(forkliftCargoStation('forklift-1', 'pickup')!.station, {
      present: true,
      progress: 1,
    });
    const lock = () => participant.capture().steeringAngleRef as number;
    const swings = () => {
      const { operationRef, drawnTurn } = participant.capture();
      return operationRef === 'traveling' && Number.isFinite(drawnTurn?.departed);
    };
    for (let i = 0; i < 90 / FRAME && !swings(); i += 1) runFrame();
    expect(swings()).toBe(true);
    expect(Math.abs(lock())).toBeGreaterThan(0.5);

    useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
    for (let i = 0; i < 1 / FRAME; i += 1) runFrame();
    expect(lock()).toBeCloseTo(0, 3);
    const steered = [1, -1].map((steer) => {
      manualForkliftInput.steer = steer;
      for (let i = 0; i < 1.5 / FRAME; i += 1) runFrame();
      return lock();
    });
    expect(Math.min(...steered)).toBeLessThan(-0.2);
    expect(Math.max(...steered)).toBeGreaterThan(0.2);
  });

  it('swings its tail round where it turns back empty before the dock', () => {
    reset();
    ticks = 0;
    setVisualTerm('artD3', 1);
    const participant = mountFromStart();
    const empty = structuredClone(participant.capture());
    // On its way from its crew point to the packing line: the dock's spur lies between.
    empty.motionStateRef = { ...empty.motionStateRef, routeDistance: 2, speed: 0 };
    Object.assign(empty, { hasCargoRef: false, operationRef: 'traveling', drawnTurn: null });
    empty.actionMarkerIndexRef = 0;
    participant.restore(empty);

    const pose = () => {
      const { position, rotation } = participant.capture().transform;
      const [x, z, heading] = [position[0], position[2], rotation[1]];
      const axle = [
        x + Math.sin(heading) * FORKLIFT_FRONT_AXLE,
        z + Math.cos(heading) * FORKLIFT_FRONT_AXLE,
      ];
      return { x, z, heading, axle, plant: participant.capture().motionStateRef };
    };
    runFrame();
    let last = pose();
    let from: typeof last | null = null;
    let [turned, slid, swung, jump] = [0, 0, 0, 0];
    for (let i = 0; i < 25 / FRAME && Math.abs(turned) < 2.5; i += 1) {
      runFrame();
      const now = pose();
      jump = Math.max(jump, Math.hypot(now.x - last.x, now.z - last.z));
      const step = turnOf(last.heading, now.heading);
      // Short of the shipping dock, at the hold point; it turns once where it starts, too.
      const there = Math.hypot(now.plant.x + 3.2, now.plant.z - 42) < 0.5;
      if (there && now.plant.speed <= 0.01 && Math.abs(step) > 0.005) {
        from ??= last;
        turned += step;
        slid = Math.max(slid, Math.hypot(now.axle[0] - from.axle[0], now.axle[1] - from.axle[1]));
        swung = Math.max(swung, Math.hypot(now.x - from.x, now.z - from.z));
      }
      last = now;
    }
    expect(Math.abs(turned)).toBeGreaterThan(2.5);
    expect(slid).toBeLessThan(0.12);
    expect(swung).toBeGreaterThan(0.9);
    expect(jump / FRAME).toBeLessThan(3.4);
  });

  it('holds the swing where it is through an emergency stop, and carries on after', () => {
    reset();
    ticks = 0;
    setVisualTerm('artD3', 1);
    let participant = mountFromStart();
    Object.assign(forkliftCargoStation('forklift-1', 'pickup')!.station, {
      present: true,
      progress: 1,
    });
    let swinging = false;
    for (let i = 0; i < 90 / FRAME && !swinging; i += 1) {
      runFrame();
      const snapshot = participant.capture();
      swinging =
        snapshot.operationRef === 'traveling' && Number.isFinite(snapshot.drawnTurn?.departed);
    }
    expect(swinging).toBe(true);
    for (let i = 0; i < 6; i += 1) runFrame();
    const before = structuredClone(participant.capture());
    // These hooks read a store once, so the stop arrives by mounting it again mid-swing.
    const remount = (stopped: boolean) => {
      const fleet = [...harness.participants].map(
        ([id, one]) => [id, structuredClone(one.capture())] as const
      );
      for (const cleanup of harness.cleanups.splice(0)) cleanup();
      harness.frames.length = 0;
      useSafetyStore.setState({ forkliftEmergencyStop: stopped });
      participant = mount();
      for (const [id, snapshot] of fleet) harness.participants.get(id)?.restore(snapshot);
    };
    remount(true);
    let furthest = 0;
    for (let i = 0; i < 60; i += 1) {
      runFrame();
      const { position, rotation } = participant.capture().transform;
      furthest = Math.max(
        furthest,
        Math.hypot(
          position[0] - before.transform.position[0],
          position[2] - before.transform.position[2]
        ),
        Math.abs(turnOf(before.transform.rotation[1], rotation[1]))
      );
    }
    expect(participant.capture().stopReasonRef).toBe('emergency-stop');
    expect(furthest).toBeLessThan(0.05);
    remount(false);
    let last = participant.capture().transform.position;
    let jump = 0;
    for (let i = 0; i < 8 / FRAME; i += 1) {
      runFrame();
      const at = participant.capture().transform.position;
      jump = Math.max(jump, Math.hypot(at[0] - last[0], at[2] - last[2]));
      last = at;
    }
    expect(participant.capture().drawnTurn).toBeNull();
    expect(jump / FRAME).toBeLessThan(3.4);
  });
});
