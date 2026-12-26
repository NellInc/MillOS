import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts, WORKSPACE_KEY_EVENT } from '../useKeyboardShortcuts';
import { useSafetyStore } from '../../stores/safetyStore';
import { selectClockHolder, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useUIStore } from '../../stores/uiStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { audioManager } from '../../utils/audioManager';

const camera = vi.hoisted(() => ({ setPreset: vi.fn() }));
vi.mock('../../components/CameraController', () => ({
  useCameraStore: (selector: (state: typeof camera) => unknown) => selector(camera),
  CAMERA_PRESETS: Array.from({ length: 7 }, (_, i) => ({ name: `View ${i + 1}` })),
}));
vi.mock('../../components/GameFeatures', () => ({
  FORKLIFT_STOP_ANNOUNCEMENTS: [{ message: 'Forklifts stopped.' }],
  FORKLIFT_STOP_TOPIC: 'forklift-stop',
}));
vi.mock('../../utils/audioManager', () => ({
  audioManager: {
    playClick: vi.fn(),
    playEmergencyStop: vi.fn(),
    playPanelClose: vi.fn(),
    startEmergencyStopAlarm: vi.fn(),
    stopEmergencyStopAlarm: vi.fn(),
  },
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

describe('keyboard control ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSafetyStore.setState({ forkliftEmergencyStop: false });
    useGameSimulationStore.setState({ emergencyActive: false, emergencyDrillMode: false });
    useUIStore.setState({ fpsMode: false });
  });

  it('keeps F for fullscreen beside a forklift, in the cab and on foot (D-053)', () => {
    const requestFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    const drive = useForkliftDriveStore.getState();
    useUIStore.getState().setFpsMode(true);
    renderHook(() => useKeyboardShortcuts(config));
    try {
      const positions = [
        { drivenId: null, inReachId: 'forklift-1' },
        { drivenId: 'forklift-1', inReachId: null },
        { drivenId: null, inReachId: null },
      ];
      positions.forEach((position, index) => {
        useForkliftDriveStore.setState(position);
        fireEvent.keyDown(window, { key: 'f', code: 'KeyF' });
        expect(requestFullscreen).toHaveBeenCalledTimes(index + 1);
        expect(useForkliftDriveStore.getState()).toMatchObject(position);
        expect(useUIStore.getState().fpsMode).toBe(true);
      });
    } finally {
      useForkliftDriveStore.setState(drive, true);
      useUIStore.getState().setFpsMode(false);
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    }
  });

  it('keeps native select and editable typing out of production controls', () => {
    render(
      <>
        <select aria-label="Collection">
          <option>Production songs</option>
        </select>
        <div contentEditable data-testid="editor" />
      </>
    );
    const note = document.createElement('span');
    note.textContent = 'Notes';
    screen.getByTestId('editor').append(note);
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'p' });
    fireEvent.keyDown(screen.getByText('Notes'), { key: 'p' });
    expect(config.setProductionSpeed).not.toHaveBeenCalled();
  });

  it('leaves Space to the native onboarding disclosure', () => {
    render(
      <details>
        <summary>Camera controls</summary>Help
      </details>
    );
    renderHook(() => useKeyboardShortcuts(config));
    const event = new KeyboardEvent('keydown', {
      key: ' ',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(screen.getByText('Camera controls'), event);
    expect(event.defaultPrevented).toBe(false);
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(false);
  });

  it('does not operate the mill from inside a modal or a consumed event', () => {
    render(
      <div role="dialog" aria-modal="true">
        <button>Close lyrics</button>
      </div>
    );
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(screen.getByRole('button'), { key: 'p' });
    const event = new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true });
    event.preventDefault();
    fireEvent(window, event);
    expect(config.setProductionSpeed).not.toHaveBeenCalled();
  });

  it('retains scene shortcuts and all seven camera presets', () => {
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: 'p' });
    // P pauses the shift clock; the line rate is not a pause.
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    fireEvent.keyDown(window, { key: '7' });
    expect(camera.setPreset).toHaveBeenCalledWith(6);
  });

  it('Space no longer stops the forklifts; it is the first-person jump', () => {
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(false);
  });

  it('retains the forklift stop on X when the scene has focus', () => {
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(true);
    expect(audioManager.startEmergencyStopAlarm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(false);
    expect(audioManager.stopEmergencyStopAlarm).toHaveBeenCalledTimes(1);
  });

  it('does not toggle the forklift stop on key auto-repeat', () => {
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX', repeat: true });
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX', repeat: true });
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(true);
    expect(audioManager.playEmergencyStop).toHaveBeenCalledTimes(1);
  });

  it('honours the fire-drill interlock instead of claiming a release', () => {
    useSafetyStore.setState({ forkliftEmergencyStop: true });
    useGameSimulationStore.setState({ emergencyDrillMode: true });
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(useSafetyStore.getState().forkliftEmergencyStop).toBe(true);
    expect(config.setQualityNotification).toHaveBeenCalledWith('DRILL INTERLOCK ACTIVE');
  });

  it('steps speed on a 0.1 grid so it reaches exactly zero', () => {
    const setProductionSpeed = vi.fn();
    const { rerender } = renderHook(
      ({ speed }) =>
        useKeyboardShortcuts({ ...config, productionSpeed: speed, setProductionSpeed }),
      { initialProps: { speed: 0.8 } }
    );
    let speed = 0.8;
    for (let i = 0; i < 8; i++) {
      fireEvent.keyDown(window, { key: '-' });
      speed = setProductionSpeed.mock.lastCall?.[0] as number;
      rerender({ speed });
    }
    expect(speed).toBe(0);
  });

  it('P holds the shift clock, leaves the line rate alone, and releases only its own hold', () => {
    useGameSimulationStore.setState({ gameSpeed: 60, clockHolds: [] });
    renderHook(() => useKeyboardShortcuts({ ...config, productionSpeed: 1 }));
    fireEvent.keyDown(window, { key: 'p' });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    expect(selectClockHolder(useGameSimulationStore.getState())).toBe('shortcut');
    fireEvent.keyDown(window, { key: 'p' });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(60);
    expect(config.setProductionSpeed).not.toHaveBeenCalled();
  });

  it('P leaves a clock hold or pace choice made by another control alone', () => {
    // The tour owns the clock: P names it instead of resuming.
    useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
    useGameSimulationStore.getState().holdClock('tour');
    renderHook(() => useKeyboardShortcuts({ ...config, productionSpeed: 1 }));
    fireEvent.keyDown(window, { key: 'p' });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    expect(selectClockHolder(useGameSimulationStore.getState())).toBe('tour');
    // A pace picked while P holds the clock wins over P's remembered pace.
    useGameSimulationStore.getState().setGameSpeed(30);
    fireEvent.keyDown(window, { key: 'p' });
    useGameSimulationStore.getState().setGameSpeed(120);
    fireEvent.keyDown(window, { key: 'p' });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    expect(selectClockHolder(useGameSimulationStore.getState())).toBe('shortcut');
    expect(config.setProductionSpeed).not.toHaveBeenCalled();
  });

  // Both are pauses the player asked for ahead of time, so P ends them as it
  // ends its own; a pause with no way out on the keyboard would strand play.
  it.each(['question', 'shiftEnd'] as const)('P ends a %s pause at the pace before it', (hold) => {
    const setQualityNotification = vi.fn();
    useGameSimulationStore.setState({ gameSpeed: 60, clockHolds: [] });
    useGameSimulationStore.getState().holdClock(hold);
    renderHook(() => useKeyboardShortcuts({ ...config, setQualityNotification }));
    fireEvent.keyDown(window, { key: 'p' });
    expect(useGameSimulationStore.getState()).toMatchObject({ gameSpeed: 60, clockHolds: [] });
    expect(setQualityNotification).toHaveBeenCalledTimes(1);
  });

  it('leaves first-person before flying to a camera preset', () => {
    useUIStore.setState({ fpsMode: true });
    renderHook(() => useKeyboardShortcuts(config));
    fireEvent.keyDown(window, { key: '2' });
    expect(useUIStore.getState().fpsMode).toBe(false);
    expect(camera.setPreset).toHaveBeenCalledWith(1);
  });

  // Nothing reads panelMinimized, so M was a key that clicked and did nothing.
  // It now opens the Chronicle (plan 2.10). Working if M asks for the
  // Chronicle and writes nothing to the dead minimise flag.
  it('gives M to the Chronicle, not the old minimise', () => {
    useUIStore.setState({ panelMinimized: false });
    renderHook(() => useKeyboardShortcuts(config));
    const verbs: unknown[] = [];
    const listen = (event: Event) => verbs.push((event as CustomEvent).detail);
    window.addEventListener(WORKSPACE_KEY_EVENT, listen);
    const event = new KeyboardEvent('keydown', { key: 'm', cancelable: true });
    window.dispatchEvent(event);
    window.removeEventListener(WORKSPACE_KEY_EVENT, listen);
    expect(useUIStore.getState().panelMinimized).toBe(false);
    expect(verbs).toEqual(['chronicle']);
    expect(event.defaultPrevented).toBe(true);
  });
});
