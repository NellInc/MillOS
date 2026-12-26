import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { useUIStore } from '../stores/uiStore';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import { useWindmillLearningStore } from '../stores/windmillLearningStore';
import {
  forkliftBoardable,
  manualForkliftInput,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { FirstPersonController, FPSInstructions } from './FirstPersonController';
import { KeyboardShortcutsModal } from './ui/KeyboardShortcutsModal';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
  lock: () => {},
  unlock: () => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (cb: typeof rig.frame) => {
    rig.frame = cb;
  },
}));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: ({ onLock, onUnlock }: { onLock: () => void; onUnlock: () => void }) => {
    rig.lock = onLock;
    rig.unlock = onUnlock;
    return null;
  },
}));

const step = () => act(() => rig.frame({}, 0.1));
const drag = () => fireEvent.click(screen.getByRole('button', { name: 'Use drag controls' }));
const request = vi.fn<() => Promise<void>>();
const pointer = (type: string, x: number, y = 100) =>
  fireEvent(
    rig.canvas,
    new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, clientY: y, bubbles: true })
  );

beforeEach(() => {
  useUIStore.getState().setFpsMode(true);
  rig.camera = new THREE.PerspectiveCamera();
  rig.camera.position.set(-30, 6, 10);
  rig.canvas = document.createElement('canvas');
  rig.canvas.dataset.millosFpsEntry = 'true';
  document.body.appendChild(rig.canvas);
  request.mockReset().mockRejectedValue(new DOMException('Refused', 'NotAllowedError'));
  rig.canvas.requestPointerLock = request;
});
afterEach(() => {
  cleanup();
  rig.canvas.remove();
  forkliftBoardable.clear();
  useUIStore.getState().setFpsMode(false);
  useWheelchairMode.getState().setEnabled(false);
  useWindmillLearningStore.getState().close();
});

it('can retry a promise-only rejection and walk without a native grant', async () => {
  const lock = vi.fn();
  render(
    <>
      <FirstPersonController onLockChange={lock} />
      <FPSInstructions visible />
    </>
  );
  const heading = screen.getByRole('heading', { name: 'First-Person Mode' });
  for (let attempt = 1; attempt <= 2; attempt++) {
    fireEvent.click(heading);
    expect(await screen.findByRole('alert')).toHaveTextContent('Mouse capture unavailable');
    expect(request).toHaveBeenCalledTimes(attempt);
  }
  drag();
  expect(screen.queryByRole('heading')).toBeNull();
  expect(rig.canvas).toHaveFocus();
  expect(lock).not.toHaveBeenCalled();
  const start = rig.camera.position.clone();
  fireEvent.keyDown(window, { code: 'KeyW' });
  step();
  // A step's first tenth of a second, here and below: the walk gets going over a quarter (H2).
  expect(rig.camera.position.distanceTo(start)).toBeGreaterThan(0.03);
  fireEvent.blur(window);
  const stopped = rig.camera.position.clone();
  step();
  expect(rig.camera.position.equals(stopped)).toBe(true);
  act(() => useUIStore.getState().toggleFpsMode());
  act(() => useUIStore.getState().setFpsMode(true));
  expect(screen.getByRole('heading')).toBeVisible();
});

it('takes the keyboard route while a request is pending and releases only a late grant to this canvas', async () => {
  let grant!: () => void;
  request.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        grant = resolve;
      })
  );
  const original = Object.getOwnPropertyDescriptor(document, 'pointerLockElement');
  const originalExit = Object.getOwnPropertyDescriptor(document, 'exitPointerLock');
  let owner: Element | null = null;
  const exit = vi.fn(() => {
    owner = null;
    rig.unlock();
  });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => owner });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: exit });
  try {
    render(
      <>
        <FirstPersonController />
        <FPSInstructions visible />
      </>
    );
    expect(screen.getByRole('button', { name: 'Use drag controls' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Capture mouse' }));
    drag();
    owner = document.body;
    fireEvent(document, new Event('pointerlockchange'));
    expect(exit).not.toHaveBeenCalled();
    owner = rig.canvas;
    act(() => rig.lock());
    fireEvent(document, new Event('pointerlockchange'));
    await act(async () => grant());
    expect(exit).toHaveBeenCalledTimes(1);
    expect(useUIStore.getState().fpsMode).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    owner = document.body;
    cleanup();
    expect(exit).toHaveBeenCalledTimes(1);
  } finally {
    if (original) Object.defineProperty(document, 'pointerLockElement', original);
    else Reflect.deleteProperty(document, 'pointerLockElement');
    if (originalExit) Object.defineProperty(document, 'exitPointerLock', originalExit);
    else Reflect.deleteProperty(document, 'exitPointerLock');
  }
});

it('cancels a held step, turn, jump and click when keyboard help takes focus', () => {
  render(
    <>
      <FirstPersonController />
      <FPSInstructions visible />
    </>
  );
  drag();
  forkliftBoardable.set('forklift-1', true);
  useForkliftDriveStore.getState().setInReach('forklift-1');
  const start = rig.camera.position.clone();
  const heading = rig.camera.quaternion.clone();
  for (const code of ['KeyW', 'ArrowRight', 'Space']) fireEvent.keyDown(rig.canvas, { code });
  pointer('pointerdown', 80);
  const help = render(<KeyboardShortcutsModal isOpen onClose={vi.fn()} />);
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
  pointer('pointerup', 80);
  expect(useForkliftDriveStore.getState().drivenId).toBeNull();
  step();
  help.unmount();
  fireEvent.keyDown(rig.canvas, { code: 'KeyW', repeat: true });
  step();
  expect(rig.camera.position.equals(start)).toBe(true);
  expect(rig.camera.quaternion.equals(heading)).toBe(true);
  fireEvent.keyUp(rig.canvas, { code: 'KeyW' });
  fireEvent.keyDown(rig.canvas, { code: 'KeyW' });
  step();
  expect(rig.camera.position.distanceTo(start)).toBeGreaterThan(0.03);
});

it('drops the throttle and forks as soon as keyboard help takes focus', () => {
  render(
    <>
      <FirstPersonController />
      <FPSInstructions visible />
    </>
  );
  drag();
  forkliftBoardable.set('forklift-1', true);
  useForkliftDriveStore.getState().board('forklift-1');
  for (const code of ['KeyW', 'KeyR']) fireEvent.keyDown(rig.canvas, { code });
  step();
  expect(manualForkliftInput).toMatchObject({ throttle: 1, lift: 1 });
  const help = render(<KeyboardShortcutsModal isOpen onClose={vi.fn()} />);
  expect(manualForkliftInput).toEqual({ throttle: 0, lift: 0, steer: 0 });
  help.unmount();
  step();
  expect(manualForkliftInput).toEqual({ throttle: 0, lift: 0, steer: 0 });
});

it('looks without acting, consumes the scene click, and acts once on a stationary press', () => {
  render(
    <>
      <FirstPersonController />
      <FPSInstructions visible />
    </>
  );
  drag();
  expect(request).not.toHaveBeenCalled();
  const orbitClick = vi.fn();
  rig.canvas.addEventListener('click', orbitClick);
  forkliftBoardable.set('forklift-1', true);
  useForkliftDriveStore.getState().setInReach('forklift-1');
  const before = rig.camera.quaternion.clone();
  pointer('pointerdown', 100);
  pointer('pointermove', 180, 130);
  pointer('pointerup', 180, 130);
  fireEvent.click(rig.canvas);
  expect(rig.camera.quaternion.angleTo(before)).toBeGreaterThan(0.1);
  expect(useForkliftDriveStore.getState().drivenId).toBeNull();
  pointer('pointerdown', 80);
  pointer('pointercancel', 80);
  pointer('pointerup', 80);
  expect(useForkliftDriveStore.getState().drivenId).toBeNull();
  pointer('pointerdown', 80);
  pointer('pointerup', 81);
  fireEvent.click(rig.canvas);
  expect(useForkliftDriveStore.getState().drivenId).toBe('forklift-1');
  expect(orbitClick).not.toHaveBeenCalled();
});

it('turns in place with the arrows at seated height and suspends input during a lesson', () => {
  useWheelchairMode.getState().setEnabled(true);
  render(
    <>
      <FirstPersonController />
      <FPSInstructions visible />
    </>
  );
  drag();
  step();
  const start = rig.camera.position.clone();
  const initial = rig.camera.quaternion.clone();
  fireEvent.keyDown(window, { code: 'ArrowRight' });
  step();
  expect(rig.camera.quaternion.angleTo(initial)).toBeGreaterThan(0.05);
  expect(rig.camera.position.equals(start)).toBe(true);
  expect(start.y).toBeCloseTo(SEATED_EYE);
  const turned = rig.camera.quaternion.clone();
  const release = useWindmillLearningStore.getState().registerModel();
  try {
    act(() => {
      useWindmillLearningStore.getState().start();
    });
    fireEvent.keyDown(window, { code: 'KeyW' });
    step();
    act(() => useWindmillLearningStore.getState().close());
    step();
    expect(rig.camera.position.equals(start)).toBe(true);
    expect(rig.camera.quaternion.equals(turned)).toBe(true);
    expect(request).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { code: 'KeyW' });
    step();
    expect(rig.camera.position.distanceTo(start)).toBeGreaterThan(0.03);
  } finally {
    release();
  }
});
