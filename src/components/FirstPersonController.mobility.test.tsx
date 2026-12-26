import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Euler, PerspectiveCamera } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sampleCommunityBus } from '../simulation/communityLife';
import { meadowPad, millPad } from '../simulation/route42';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import { useGameSimulationStore as game } from '../stores/gameSimulationStore';
import { useGraphicsStore } from '../stores/graphicsStore';
import { ridePitch, route42, routeAvailable } from '../stores/route42Ride';
import { useUIStore } from '../stores/uiStore';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import {
  canStandAt,
  canWalkAway,
  findFreeWalkingSpawn,
  SPAWN_ESCAPE_METRES,
} from '../utils/firstPersonSpawn';
import { castleWorldPosition } from '../utils/castleNavigation';
import { chairSpawnClear } from '../utils/stepFreeNavigation';
import { FirstPersonController, FPSCrosshair } from './FirstPersonController';
import { MobileFirstPersonController } from './mobile/MobileFirstPersonController';

const rig = vi.hoisted(() => ({
  camera: null as unknown as PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (step: typeof rig.frame) => {
    rig.frame = step;
  },
}));
vi.mock('@react-three/drei', () => ({ PointerLockControls: () => null }));

const initial = game.getState();
const quality = useGraphicsStore.getState().graphics.quality;
beforeEach(() => {
  rig.camera = new PerspectiveCamera(65, 1, 0.8, 300);
  rig.canvas = document.createElement('canvas');
  useUIStore.getState().setFpsMode(true);
  useWheelchairMode.getState().setEnabled(true);
});
afterEach(() => {
  cleanup();
  routeAvailable(false);
  useWheelchairMode.getState().setEnabled(false);
  useUIStore.getState().setFpsMode(false);
  useGraphicsStore.getState().setGraphicsQuality(quality);
  game.setState(initial);
});

const roll = (x: number, z: number, n: number) => canWalkAway(x, z, n, SPAWN_ESCAPE_METRES, true);

it.each([
  ['medium', 64, -211.44, 137.19, FirstPersonController],
  ['high', 128, -215.39, 132.24, MobileFirstPersonController],
] as const)(
  'escapes a level shelf hemmed in by steep banks on %s',
  (tier, n, x, z, Controller) => {
    expect(chairSpawnClear(x, z, n)).toBe(true);
    expect(canWalkAway(x, z, n)).toBe(true);
    expect(roll(x, z, n)).toBe(false);
    useGraphicsStore.getState().setGraphicsQuality(tier);
    rig.camera.position.set(x, 20, z);
    render(<Controller />);
    const p = rig.camera.position;
    expect(chairSpawnClear(p.x, p.z, n)).toBe(true);
    expect(roll(p.x, p.z, n)).toBe(true);
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(20);
  },
  30000
);

it.each([64, 128])(
  'requires a real way off the river flats and keeps the castle local at %i',
  (n) => {
    // The flats filled the old flood limit without reaching a single way out.
    expect(roll(0, -160, n)).toBe(false);
    const [x, z] = findFreeWalkingSpawn(0, -160, n, true);
    expect(Math.hypot(x, z + 160)).toBeLessThan(8);
    expect(roll(x, z, n)).toBe(true);
    const [cx, , cz] = castleWorldPosition(7.2, 3.2, 2);
    expect(findFreeWalkingSpawn(cx, cz, n, true)).toEqual([cx, cz]);
    const [gx, gz] = findFreeWalkingSpawn(260, -340, n, true);
    expect(findFreeWalkingSpawn(280, -300, n, true)).toEqual([gx, gz]);
    expect(Math.hypot(gx - cx, gz - cz)).toBeLessThan(15);
    expect(roll(gx, gz, n)).toBe(true);
    expect(canStandAt(37, 48, n) && chairSpawnClear(37, 48, n) && roll(37, 48, n)).toBe(true);
  },
  30000
);

it.each([
  ['desktop', FirstPersonController],
  ['touch', MobileFirstPersonController],
] as const)(
  'rechecks the chair on a change of terrain grid: %s',
  (_, Controller) => {
    useGraphicsStore.getState().setGraphicsQuality('medium');
    useUIStore.setState({ fpsDragLook: true });
    rig.camera.position.set(-221, 20, 123);
    render(<Controller />);
    const p = rig.camera.position;
    expect([p.x, p.z]).toEqual([-221, 123]);
    expect(roll(p.x, p.z, 128)).toBe(false);
    act(() => {
      useGraphicsStore.getState().setGraphicsQuality('high');
      rig.frame({}, 1 / 60);
    });
    expect(roll(p.x, p.z, 128)).toBe(true);
    expect(Math.hypot(p.x + 221, p.z - 123)).toBeLessThan(20);
  },
  30000
);

it('puts a rider on clear ground when E leaves a cab that has already disappeared', () => {
  useUIStore.setState({ fpsDragLook: true });
  rig.camera.position.set(-30, 20, 10);
  render(<FirstPersonController />);
  useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
  act(() => rig.frame({}, 1 / 60));
  rig.camera.position.set(0, 2.4, -16); // above the main conveyor
  fireEvent.keyDown(window, { code: 'KeyE', key: 'e' });
  const p = rig.camera.position;
  expect(useForkliftDriveStore.getState().drivenId).toBeNull();
  expect(canStandAt(p.x, p.z, 64)).toBe(true);
  expect(p.y).toBeCloseTo(SEATED_EYE);
});

it('keeps a paused 42 cancellable, levels a tilted touch view and alights on the Meadow pad', () => {
  routeAvailable(true);
  const regular = sampleCommunityBus(8.7);
  const { camera, canvas } = rig;
  const pitch = () => new Euler().setFromQuaternion(camera.quaternion, 'YXZ').x;
  const advance = (seconds: number) =>
    act(() => {
      for (let i = 0; i < seconds * 20; i++) {
        route42.step(regular, game.getState().gameSpeed ? 0.05 : 0, false);
        rig.frame({}, 0.05);
      }
    });
  camera.position.set(millPad.x, 10, millPad.z);
  game.getState().setGameSpeed(0);
  render(
    <>
      <MobileFirstPersonController />
      <FPSCrosshair touch />
    </>
  );
  fireEvent.touchStart(canvas, { targetTouches: [{ clientX: 40, clientY: 440 }] });
  fireEvent.touchMove(canvas, { targetTouches: [{ clientX: 40, clientY: 210 }] });
  fireEvent.touchEnd(canvas);
  advance(2);
  expect(pitch()).toBeGreaterThan(1.3);
  const call = () => fireEvent.click(screen.getByRole('button', { name: /Ride to Meadow/ }));
  call();
  advance(1);
  expect(screen.getByRole('status')).toHaveTextContent('Paused. Choose a pace');
  expect(route42.phase).toBe('idle');
  fireEvent.click(screen.getByRole('button', { name: /Cancel trip/ }));
  expect(route42.request).toBeNull();
  advance(1);
  call();
  act(() => game.getState().setGameSpeed(30));
  advance(32);
  expect(route42.phase).toBe('travel');
  expect(pitch()).toBeCloseTo(-0.14 + ridePitch('mill', route42.elapsed), 4);
  expect(camera.near).toBe(0.2);
  const inTransit = camera.position.clone();
  act(() => game.getState().setGameSpeed(0));
  advance(2);
  expect(screen.getByRole('status')).toHaveTextContent('Paused');
  expect(camera.position).toEqual(inTransit);
  act(() => game.setState({ emergencyDrillMode: true }));
  expect(screen.getByRole('status')).toHaveTextContent('Service suspended during the drill');
  act(() => game.setState({ emergencyDrillMode: false, emergencyActive: true }));
  expect(screen.getByRole('status')).toHaveTextContent('Emergency stop');
  act(() => {
    game.setState({ emergencyActive: false });
    game.getState().setGameSpeed(30);
  });
  advance(35);
  expect(route42.riding).toBe(false);
  expect(camera.position.toArray()).toEqual([meadowPad.x, SEATED_EYE - 0.02, meadowPad.z]);
  // Still on foot after the ride, so the view goes on beginning 20 cm from the eye (A20, useFootSight.ts).
  expect(camera.near).toBe(0.2);
  expect(screen.getByRole('button', { name: /Ride to the mill/ })).toBeVisible();
});
