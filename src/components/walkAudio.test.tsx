import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MachineType, type MachineData } from '../types';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { route42 } from '../stores/route42Ride';
import { writeFirstPersonPose, clearFirstPersonPose } from '../utils/firstPersonPose';
import { SpatialAudioTracker } from './SpatialAudioTracker';
import { sampleCommunityBus } from '../simulation/communityLife';
import { WalkSoundstage, walkWave } from '../audio/walkSoundstage';

const rig = vi.hoisted(() => ({
  position: { x: 0, y: 1.68, z: 0 },
  frame: null as null | ((s: unknown, dt: number) => void),
  bus: null as null | object,
}));
vi.mock('@react-three/fiber', () => ({
  addAfterEffect: () => () => {},
  useThree: (select: (s: { camera: { position: typeof rig.position } }) => unknown) =>
    select({ camera: { position: rig.position } }),
  useFrame: (step: typeof rig.frame) => {
    rig.frame = step;
  },
}));
vi.mock('../utils/audioManager', () => ({
  audioManager: {
    initialized: true,
    muted: false,
    get walkOutput() {
      return rig.bus;
    },
    updateCameraPosition: () => {},
    updateTimeOfDay: () => {},
    updateWeather: () => {},
  },
}));

const game = useGameSimulationStore.getState(),
  plant = useProductionStore.getState();
afterEach(() => {
  cleanup();
  clearFirstPersonPose();
  rig.bus = null;
  rig.position.x = rig.position.z = 0;
  route42.reset();
  useGameSimulationStore.setState(game, true);
  useProductionStore.setState(plant, true);
});
const unit: MachineData = {
  id: 'RM-101',
  name: 'Roller 101',
  position: [3, 0, 0],
  size: [2, 2, 2],
  rotation: 0,
  type: MachineType.ROLLER_MILL,
  status: 'running',
  metrics: { rpm: 1400, temperature: 30, vibration: 1, load: 70, wear: 5, efficiency: 95 },
  lastMaintenance: '',
  nextMaintenance: '',
};

function sink() {
  const starts = vi.fn(),
    stops = vi.fn(),
    pan = vi.fn(),
    gain = vi.fn(),
    pitch = vi.fn();
  const node = { connect: vi.fn(), disconnect: vi.fn() };
  const ctx = {
    sampleRate: 44100,
    currentTime: 8,
    state: 'running',
    createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => ({
      ...node,
      playbackRate: { value: 1, setTargetAtTime: pitch },
      start: starts,
      stop: stops,
    }),
    createStereoPanner: () => ({ ...node, pan: { value: 0, setTargetAtTime: pan } }),
    createGain: () => ({ ...node, gain: { value: 0, setTargetAtTime: gain } }),
  };
  rig.bus = { context: ctx };
  return { starts, stops, pan, gain, pitch };
}
const step = () => rig.frame!(null, 0.12);
it('connects the running near roller to the live listener, follows turns and rate, and releases on a stop', () => {
  const { starts, stops, pan, gain, pitch } = sink();
  useProductionStore.setState({ machines: [unit], productionSpeed: 1 });
  useGameSimulationStore.setState({
    gameSpeed: 30,
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  render(<SpatialAudioTracker />);
  step();
  expect(starts).not.toHaveBeenCalled();
  writeFirstPersonPose(0, 0, 0);
  step();
  expect(starts).toHaveBeenCalledTimes(1);
  expect(pan.mock.lastCall![0]).toBeGreaterThan(0.6);
  expect(gain.mock.lastCall![0]).toBeGreaterThan(0);
  const initial = pitch.mock.lastCall![0];
  writeFirstPersonPose(0, 0, Math.PI);
  useProductionStore.setState({ machines: [{ ...unit, metrics: { ...unit.metrics, rpm: 950 } }] });
  step();
  expect(pan.mock.lastCall![0]).toBeLessThan(-0.6);
  expect(pitch.mock.lastCall![0]).toBeLessThan(initial);
  expect(starts).toHaveBeenCalledTimes(1);
  useGameSimulationStore.setState({ emergencyActive: true });
  step();
  expect(stops).toHaveBeenCalledTimes(1);
  useGameSimulationStore.setState({ emergencyActive: false });
  useProductionStore.setState({ machines: [{ ...unit, status: 'critical' }] });
  step();
  expect(starts).toHaveBeenCalledTimes(1);
  useProductionStore.setState({ machines: [unit] });
  step();
  expect(starts).toHaveBeenCalledTimes(2);
  rig.bus = null;
  step();
  expect(stops).toHaveBeenCalledTimes(2);
});

it('limits the three machine banks to one voice each and takes pause, drill, walk-away and exit literally', () => {
  const { starts, stops } = sink();
  const machines = [
    unit,
    { ...unit, id: 'second' },
    { ...unit, id: 'SP-2', type: MachineType.PLANSIFTER },
    { ...unit, id: 'PK-1', type: MachineType.PACKER },
  ];
  useProductionStore.setState({ machines, productionSpeed: 1 });
  useGameSimulationStore.setState({
    gameSpeed: 30,
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  render(<SpatialAudioTracker />);
  writeFirstPersonPose(0, 0, 0);
  step();
  expect(starts).toHaveBeenCalledTimes(3);
  useGameSimulationStore.setState({ gameSpeed: 0 });
  step();
  expect(stops).toHaveBeenCalledTimes(3);
  useGameSimulationStore.setState({ gameSpeed: 30, emergencyDrillMode: true });
  step();
  expect(starts).toHaveBeenCalledTimes(3);
  useGameSimulationStore.setState({ emergencyDrillMode: false });
  step();
  expect(starts).toHaveBeenCalledTimes(6);
  rig.position.z = 11;
  step();
  expect(stops).toHaveBeenCalledTimes(6);
  rig.position.z = 0;
  step();
  expect(starts).toHaveBeenCalledTimes(9);
  clearFirstPersonPose();
  step();
  expect(stops).toHaveBeenCalledTimes(9);
});

it('uses the actual Route 42 doors and lift for the second voice, with no idle air loop', () => {
  const { starts, stops } = sink();
  useProductionStore.setState({ machines: [], productionSpeed: 1 });
  useGameSimulationStore.setState({
    gameSpeed: 30,
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  const regular = sampleCommunityBus(11.38);
  route42.call('mill');
  route42.step(regular, 0.1, false);
  rig.position.x = regular.x;
  rig.position.z = regular.z;
  render(<SpatialAudioTracker />);
  writeFirstPersonPose(regular.x, regular.z, 0);
  step();
  expect(starts).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 180 && route42.phase !== 'close'; i++) route42.step(regular, 0.12, false);
  expect(route42.phase).toBe('close');
  for (let i = 0; i < 4; i++) {
    route42.step(regular, 0.12, false);
    step();
  }
  expect(starts).toHaveBeenCalledTimes(2);
  step();
  expect(stops).toHaveBeenCalledTimes(1);
  route42.reset();
  step();
  expect(stops).toHaveBeenCalledTimes(2);
});

it('synthesises distinct, bounded loops with silent seams and no playback device', () => {
  const marks = new Set<number>();
  for (const kind of ['roller', 'sieve', 'packer', 'coach', 'air'] as const) {
    const pcm = walkWave(kind);
    expect(pcm).toHaveLength(32000);
    expect(Math.abs(pcm[0]) + Math.abs(pcm[pcm.length - 1])).toBe(0);
    expect(pcm.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    const rms = Math.sqrt(pcm.reduce((n, v) => n + v * v, 0) / pcm.length);
    expect(rms).toBeGreaterThan(0.05);
    expect(rms).toBeLessThan(0.25);
    marks.add(rms);
  }
  expect(marks.size).toBe(5);
});

it('brings the machine in view forward in orbit and releases it when production stops', () => {
  const { gain, starts, stops, pan } = sink();
  const stage = new WalkSoundstage();
  useGameSimulationStore.setState({
    gameSpeed: 30,
    emergencyActive: false,
    emergencyDrillMode: false,
  });
  useProductionStore.setState({ machines: [unit], productionSpeed: 1 });
  const eye = { x: 0, y: 3, z: 40 };
  const turn = (side: number) =>
    stage.update(rig.bus as GainNode, eye, 0.1, side, 0, [
      side,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      side,
      0,
      0,
      3,
      40,
      1,
    ]);
  turn(1);
  const front = gain.mock.lastCall![0];
  expect(pan.mock.lastCall![0]).toBeGreaterThan(0);
  turn(-1);
  expect(gain.mock.lastCall![0]).toBeLessThan(front / 3);
  expect(pan.mock.lastCall![0]).toBeLessThan(0);
  expect(starts).toHaveBeenCalledOnce();
  useProductionStore.setState({ productionSpeed: 0 });
  turn(-1);
  expect(stops).toHaveBeenCalledOnce();
  stage.clear();
});
