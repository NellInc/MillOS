import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./BuildCacheDiagnostics', () => ({ BuildCacheDiagnostics: () => null }));

import { SettingsPanel } from './SettingsPanel';
import { useUIStore } from '../../../stores/uiStore';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import { useWheelchairMode } from '../../../stores/wheelchairMode';
import { STEP_RHYTHM_STORAGE_KEY, useStepRhythm } from '../../../stores/stepRhythm';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { AUDIO_SETTINGS_KEY } from '../../../utils/audioManager';
import { LOCALE_STORAGE_KEY } from '../../../i18n';
import { overrideFlag } from '../../../config/featureFlags';

const renderPanel = () =>
  render(<SettingsPanel productionSpeed={1} setProductionSpeed={() => {}} />);

it('offers the shutter with temporal AA and remembers the independent choice', () => {
  const { graphics } = useGraphicsStore.getState();
  const shutter = () => screen.queryByLabelText('Subtle motion blur');
  try {
    renderPanel();
    const temporal = screen.getByLabelText('Temporal anti-aliasing');
    expect(shutter()).toBeNull();
    fireEvent.click(temporal);
    expect(shutter()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByLabelText('Subtle motion blur'));
    expect(useGraphicsStore.getState().graphics.enableMotionBlur).toBe(true);
    fireEvent.click(temporal);
    expect(shutter()).toBeNull();
    fireEvent.click(temporal);
    expect(shutter()).toHaveAttribute('aria-pressed', 'true');
  } finally {
    cleanup();
    useGraphicsStore.setState({ graphics });
  }
});

// D-208: changing the wheelchair setting happens on the spot, on a walk too.
it('changes the wheelchair setting during a first-person trip', () => {
  const wasWalking = useUIStore.getState().fpsMode;
  const wasSeated = useWheelchairMode.getState().enabled;
  try {
    for (const fpsMode of [false, true]) {
      useUIStore.setState({ fpsMode });
      const seated = useWheelchairMode.getState().enabled;
      const panel = renderPanel();
      const box = screen.getByLabelText(/use a wheelchair in first person/i);
      // A click event reaches a disabled box in this DOM, though never in a browser.
      expect(box).toBeEnabled();
      fireEvent.click(box);
      expect(useWheelchairMode.getState().enabled).toBe(!seated);
      panel.unmount();
    }
  } finally {
    cleanup();
    useUIStore.setState({ fpsMode: wasWalking });
    useWheelchairMode.getState().setEnabled(wasSeated);
  }
});

it('offers the step setting on foot, and not to a wheelchair user', () => {
  const wasSeated = useWheelchairMode.getState().enabled;
  const { on, setOn } = useStepRhythm.getState();
  const box = () => screen.queryByRole('checkbox', { name: 'View moves with each step' });
  try {
    setOn(true);
    useWheelchairMode.getState().setEnabled(false);
    renderPanel();
    expect(box()).toBeChecked();
    fireEvent.click(box()!);
    expect(useStepRhythm.getState().on).toBe(false);
    fireEvent.click(screen.getByLabelText(/use a wheelchair in first person/i));
    expect(box()).toBeNull();
  } finally {
    cleanup();
    setOn(on);
    useWheelchairMode.getState().setEnabled(wasSeated);
  }
});

describe('SettingsPanel simulation resets', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    useGameSimulationStore.getState().resetGameState();
  });

  it('Reset to 10 AM keeps the chosen pace and says customer orders keep their clock', () => {
    useGameSimulationStore.setState({ gameTime: 16, gameSpeed: 0 });
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Reset to 10 AM' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/customer orders and their deadlines/i);
    expect(dialog).toHaveTextContent(/Reset Simulation/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset to 10 AM' }));
    expect(useGameSimulationStore.getState().gameTime).toBe(10);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  });

  // Runs last: Reset Simulation suspends persistence for the rest of the page.
  it('Reset Simulation clears saved progress but keeps sound and language preferences', async () => {
    // The reset reloads after a bounded SCADA history clear. Unstubbed and
    // unawaited, that reload ran after teardown ("window is not defined").
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { reload } });
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ version: 2, muted: true }));
    localStorage.setItem(LOCALE_STORAGE_KEY, 'pt-BR');
    localStorage.setItem(STEP_RHYTHM_STORAGE_KEY, '{"state":{"on":false}}');
    localStorage.setItem('millos-autonomous-operations', '{}');
    localStorage.setItem('millos-physical-session', '{}');
    localStorage.setItem('millos-gpu-settings', '{}');
    localStorage.setItem('unrelated-site-key', 'kept');
    // The wording with the in-app motion setting is covered in
    // SettingsPanel.reducedMotion.test.tsx; pin the gate so this stays the
    // gate-off wording whichever way the flag ships.
    const restoreGate = overrideFlag('IN_APP_REDUCED_MOTION_ENABLED', false);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Simulation' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/sound, language and interface scale settings are kept/i);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset Everything' }));
    expect(localStorage.getItem(AUDIO_SETTINGS_KEY)).toContain('"muted":true');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('pt-BR');
    expect(localStorage.getItem(STEP_RHYTHM_STORAGE_KEY)).toContain('"on":false');
    expect(localStorage.getItem('millos-autonomous-operations')).toBeNull();
    expect(localStorage.getItem('millos-physical-session')).toBeNull();
    expect(localStorage.getItem('millos-gpu-settings')).toBeNull();
    expect(localStorage.getItem('unrelated-site-key')).toBe('kept');
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    restoreGate();
  });
});
