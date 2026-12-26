import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';
import { noteMouseFreed } from '../walkMouse';
import { useUIStore } from '../../stores/uiStore';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { galleryLift } from '../../stores/galleryLift';
import { route42 } from '../../stores/route42Ride';
import { shiftGate, useWalkShift } from '../../stores/walkShift';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';

vi.mock('../../components/CameraController', () => ({
  useCameraStore: (selector: (state: { setPreset: () => void }) => unknown) =>
    selector({ setPreset: vi.fn() }),
  CAMERA_PRESETS: [{ name: 'Overview' }],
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
const walking = () => useUIStore.getState().fpsMode;
const escape = (init = {}) => fireEvent.keyDown(window, { key: 'Escape', code: 'Escape', ...init });
const key = (k: string) =>
  fireEvent.keyDown(window, { key: k, code: `Key${k.toUpperCase()}`, bubbles: true });
let captured: Element | null = null;
let now = 10_000;

beforeEach(() => {
  captured = null;
  now += 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    get: () => captured,
  });
  useUIStore.setState({ fpsMode: true, fpsDragLook: true });
  useAIConfigStore.setState({ showStrategicOverlay: false });
  renderHook(() => useKeyboardShortcuts(config));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'pointerLockElement');
  useForkliftDriveStore.setState({ drivenId: null });
  route42.riding = false;
  galleryLift.reset();
  clearFirstPersonPose();
  useWalkShift.setState({ stage: null, parked: undefined });
  useUIStore.setState({ fpsMode: false, fpsDragLook: false });
});

it('the press that frees the mouse never also ends the walk, whichever event comes first', () => {
  // The page hears the key while the mouse is still captured.
  captured = document.body;
  escape();
  expect(walking()).toBe(true);
  // Or just after it was freed, and again for as long as the key is held.
  captured = null;
  noteMouseFreed();
  escape();
  expect(walking()).toBe(true);
  now += 600;
  escape({ repeat: true });
  expect(walking()).toBe(true);
  // A second press is the player's own.
  escape();
  expect(walking()).toBe(false);
});

it.each([
  ['a forklift', () => useForkliftDriveStore.setState({ drivenId: 'forklift-1' })],
  ['the 42', () => (route42.riding = true)],
  ['the lift', () => (galleryLift.moving = true)],
])('Escape never throws the player out of %s; V still leaves', (_, sit) => {
  act(() => void sit());
  escape();
  expect(walking()).toBe(true);
  key('v');
  expect(walking()).toBe(false);
});

it('J belongs to the shift during one and at the gate, and to the overlay anywhere else', () => {
  const overlay = () => useAIConfigStore.getState().showStrategicOverlay;
  writeFirstPersonPose(0, 0, 0);
  act(() => useWalkShift.setState({ stage: 'sampleMill' }));
  key('j');
  expect(overlay()).toBe(false);
  expect(useWalkShift.getState().stage).toBe('sampleMill');

  act(() => useWalkShift.setState({ stage: null }));
  act(() => writeFirstPersonPose(shiftGate[0], shiftGate[1], 0));
  key('j');
  expect(overlay()).toBe(false);

  act(() => writeFirstPersonPose(0, 0, 0));
  key('j');
  expect(overlay()).toBe(true);

  // Out of the walk the key is the overlay's, whatever a shift left behind.
  act(() => useUIStore.setState({ fpsMode: false }));
  act(() => useWalkShift.setState({ stage: 'sampleMill' }));
  key('j');
  expect(overlay()).toBe(false);
});
