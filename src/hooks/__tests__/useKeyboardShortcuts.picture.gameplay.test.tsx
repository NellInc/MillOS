import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';
import { cueMillShot } from '../../components/millTourPath';
import { PictureNotice } from '../../components/ui-new/PictureNotice';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useUIStore } from '../../stores/uiStore';
import {
  clearFirstPersonPose,
  firstPersonPose,
  writeFirstPersonPose,
} from '../../utils/firstPersonPose';
import { registerSceneCapture } from '../../utils/sceneCapture';
import { pictureFileName, usePictureNotice } from '../../utils/takePicture';

const camera = vi.hoisted(() => ({ setPreset: vi.fn() }));
vi.mock('../../components/CameraController', () => ({
  useCameraStore: (selector: (state: typeof camera) => unknown) => selector(camera),
  CAMERA_PRESETS: Array.from({ length: 7 }, () => ({ name: 'Overview' })),
}));
vi.mock('../../components/GameFeatures', () => ({
  FORKLIFT_STOP_ANNOUNCEMENTS: [{ message: 'Forklifts stopped.' }],
  FORKLIFT_STOP_TOPIC: 'forklift-stop',
}));
vi.mock('../../utils/audioManager', () => ({
  audioManager: { playClick: vi.fn(), playPanelClose: vi.fn() },
}));

const config = {
  showAIPanel: false,
  setShowAIPanel: vi.fn(),
  showSCADAPanel: false,
  setShowSCADAPanel: vi.fn(),
  selectedMachine: null,
  setSelectedMachine: vi.fn(),
  selectedForklift: null,
  setSelectedForklift: vi.fn(),
  productionSpeed: 1,
  setProductionSpeed: vi.fn(),
  showZones: false,
  setShowZones: vi.fn(),
  autoRotate: false,
  setAutoRotate: vi.fn(),
  setQualityNotification: vi.fn(),
};
const exitPointerLock = vi.fn();
let saved: string[];
const nine = (target: Element | Window = window, init = {}) =>
  act(async () => void fireEvent.keyDown(target, { key: '9', code: 'Digit9', ...init }));

beforeEach(() => {
  saved = [];
  camera.setPreset.mockClear();
  exitPointerLock.mockClear();
  registerSceneCapture(() => 'data:image/png;base64,AAAA');
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    saved.push(this.download);
  });
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    get: () => document.body,
  });
  document.exitPointerLock = exitPointerLock;
  usePictureNotice.setState({ notice: null });
  renderHook(() => useKeyboardShortcuts(config));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  Reflect.deleteProperty(document, 'pointerLockElement');
  registerSceneCapture(null);
  clearFirstPersonPose();
  cueMillShot(-1, false);
  useForkliftDriveStore.setState({ drivenId: null });
  useUIStore.setState({ fpsMode: false });
  window.history.replaceState(null, '', '/');
});

it('saves once on foot and leaves the player, the camera and the mouse as they were', async () => {
  render(<PictureNotice />);
  useUIStore.setState({ fpsMode: true });
  writeFirstPersonPose(3, 4, 1.2);
  const stood = JSON.stringify(firstPersonPose);
  await nine();
  await nine(window, { repeat: true });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatch(/^millos-\d{4}-\d\d-\d\d-\d{6}\.png$/);
  expect(useUIStore.getState().fpsMode).toBe(true);
  expect(JSON.stringify(firstPersonPose)).toBe(stood);
  expect(exitPointerLock).not.toHaveBeenCalled();
  expect(camera.setPreset).not.toHaveBeenCalled();
  expect(screen.getByText('Picture saved')).toBeInTheDocument();
});

it('saves in the overview and in a forklift’s cab, which it does not leave', async () => {
  await nine();
  useUIStore.setState({ fpsMode: true });
  useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
  await nine();
  expect(saved).toHaveLength(2);
  expect(useForkliftDriveStore.getState().drivenId).toBe('forklift-1');
});

it('says so when there is no frame to save', async () => {
  render(<PictureNotice />);
  registerSceneCapture(null);
  await nine();
  expect(saved).toEqual([]);
  expect(screen.getByText('The picture could not be saved')).toBeInTheDocument();
});

it('does nothing while typing, in a dialog, in the tour or in a benchmark', async () => {
  document.body.innerHTML =
    '<input id="typing" /><div role="dialog" aria-modal="false"><button id="answer">x</button></div>';
  await nine(document.getElementById('typing')!);
  await nine(document.getElementById('answer')!);
  document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
  await nine();
  document.body.replaceChildren();
  cueMillShot(0, true);
  await nine();
  cueMillShot(-1, false);
  window.history.replaceState(null, '', '/?benchmark=overview');
  await nine();
  expect(saved).toEqual([]);
  expect(usePictureNotice.getState().notice).toBeNull();
});

it('names a file by the player’s own clock', () => {
  const at = new Date(2026, 0, 5, 7, 8, 9);
  expect(pictureFileName(undefined, at)).toBe('millos-2026-01-05-070809.png');
  expect(pictureFileName('chronicle', at)).toBe('millos-chronicle-2026-01-05-070809.png');
});
