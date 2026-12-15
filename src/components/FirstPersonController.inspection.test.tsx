import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GALLERY_DECK_TOP } from '../constants/galleryLayout';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { setLocale } from '../i18n';
import { galleryLift } from '../stores/galleryLift';
import { useProcessInspectionStore as lessons } from '../stores/processInspectionStore';
import { useUIStore } from '../stores/uiStore';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import { MachineType } from '../types';
import { registerInspectionTarget } from '../utils/sceneInteractables';
import { FirstPersonController, FPSCrosshair } from './FirstPersonController';
import { ProcessInspectionCard, WalkInspectionCard } from './ui-new/widgets/ProcessInspectionCard';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_state: unknown, _dt: number) => {},
  lock: () => {},
  unlock: () => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (step: typeof rig.frame) => {
    rig.frame = step;
  },
}));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: ({ onLock, onUnlock }: { onLock: () => void; onUnlock: () => void }) => {
    rig.lock = onLock;
    rig.unlock = onUnlock;
    return null;
  },
}));

function Walk() {
  const active = lessons((s) => s.active);
  return (
    <>
      <FirstPersonController />
      {active ? <WalkInspectionCard subject={active} /> : <FPSCrosshair />}
    </>
  );
}

const subject = { id: 'sifter-b', kind: 'sifter' as const, name: 'Plansifter B' };
const releases: Array<() => void> = [];
const step = () => act(() => rig.frame({}, 0.08));
const press = (code: string) =>
  fireEvent.keyDown(window, { code, key: code.slice(-1).toLowerCase() });
const button = (name: string) => screen.getByRole('button', { name });
const props = ['pointerLockElement', 'exitPointerLock'].map((key) => ({
  key,
  descriptor: Object.getOwnPropertyDescriptor(document, key),
}));

beforeEach(() => {
  rig.camera = new THREE.PerspectiveCamera();
  rig.canvas = document.createElement('canvas');
  useUIStore.getState().setFpsMode(true);
  useWheelchairMode.getState().setEnabled(true);
  releases.push(lessons.getState().register(subject));
  releases.push(
    registerInspectionTarget(
      {
        ...subject,
        type: MachineType.PLANSIFTER,
        position: [...SITE_LAYOUT.machines.sifters[1].position],
        size: [...SITE_LAYOUT.machineDimensions.sifter],
      },
      'sifter'
    )
  );
});
afterEach(() => {
  cleanup();
  releases
    .splice(0)
    .reverse()
    .forEach((release) => release());
  galleryLift.reset();
  galleryLift.installed = false;
  useUIStore.getState().setFpsMode(false);
  useWheelchairMode.getState().setEnabled(false);
  for (const { key, descriptor } of props) {
    if (descriptor) Object.defineProperty(document, key, descriptor);
    else Reflect.deleteProperty(document, key);
  }
  setLocale('en');
});

function arrive() {
  galleryLift.installed = true;
  galleryLift.upstairs = true;
  galleryLift.height = GALLERY_DECK_TOP;
  rig.camera.position.set(0, GALLERY_DECK_TOP + SEATED_EYE, 23.8);
  rig.camera.lookAt(0, 10.5, 20);
  step();
}

it('opens from the gallery in a chair, releases held movement, retries and completes in Portuguese', () => {
  useUIStore.setState({ fpsDragLook: true });
  render(<Walk />);
  arrive();
  const start = rig.camera.position.clone();
  expect(screen.getByText(/Look inside Plansifter B/)).toBeVisible();
  press('KeyW');
  press('KeyE');
  expect(screen.getByRole('dialog', { name: subject.name })).toBeVisible();
  const background = render(<ProcessInspectionCard subjectId={subject.id} />);
  background.unmount();
  expect(lessons.getState().fromWalk).toBe(true);
  step();
  expect(rig.camera.position).toEqual(start);
  fireEvent.click(button('The finest flour'));
  expect(button('Next')).toBeDisabled();
  fireEvent.click(button('Pieces too big for its openings'));
  fireEvent.click(button('Next'));
  act(() => setLocale('pt-BR'));
  fireEvent.click(button('Avançar'));
  expect(button('Avançar')).toBeDisabled();
  act(() => setLocale('en'));
  fireEvent.click(button('Off the end of the deck, to the next passage'));
  fireEvent.click(button('Next'));
  act(() => setLocale('pt-BR'));
  fireEvent.click(button('Concluir'));
  expect(lessons.getState().completed).toContain(subject.id);
  expect(screen.queryByRole('dialog')).toBeNull();
  step();
  expect(rig.camera.position).toEqual(start);
  expect(galleryLift.upstairs).toBe(true);
  press('KeyA');
  step();
  expect(rig.camera.position.x).toBeLessThan(0);
});

it('restores ordinary walking after a browser refuses recapture, even when the lesson closes on Escape', async () => {
  let locked: HTMLCanvasElement | null = rig.canvas;
  const release = vi.fn(() => {
    locked = null;
    rig.unlock();
  });
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => locked });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: release });
  rig.canvas.requestPointerLock = vi
    .fn()
    .mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  render(<Walk />);
  act(() => rig.lock());
  arrive();
  fireEvent.mouseDown(window, { button: 0 });
  expect(release).toHaveBeenCalledTimes(1);
  expect(useUIStore.getState().fpsMode).toBe(true);
  await act(async () => {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
  });
  expect(rig.canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  expect(useUIStore.getState()).toMatchObject({ fpsMode: true, fpsDragLook: true });
  expect(lessons.getState().active).toBeNull();
  press('KeyD');
  step();
  expect(rig.camera.position.x).toBeGreaterThan(0);
  expect(galleryLift.upstairs).toBe(true);
});
