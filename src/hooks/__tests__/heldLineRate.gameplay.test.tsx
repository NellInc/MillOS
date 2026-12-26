import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../components/ui-new/panels/BuildCacheDiagnostics', () => ({
  BuildCacheDiagnostics: () => null,
}));

import { SettingsPanel } from '../../components/ui-new/panels/SettingsPanel';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

const HELD = 'The line rate stays as it is until the handoff shift ends.';
const setProductionSpeed = vi.fn();
const setQualityNotification = vi.fn();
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
  setProductionSpeed,
  showZones: false,
  setShowZones: vi.fn(),
  autoRotate: false,
  setAutoRotate: vi.fn(),
  setQualityNotification,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useWorkplaceStore.setState(useWorkplaceStore.getInitialState(), true);
});

// The contracts book said the rate stays until the handoff shift ends, while the
// Settings slider and the + and - keys went on changing it under the forecast.
// Working if all of them hold it while a trial is measured and give it back after.
it('holds the line rate in Settings and on the keys while a handoff trial is measured', () => {
  renderHook(() => useKeyboardShortcuts(config));
  render(<SettingsPanel productionSpeed={1} setProductionSpeed={setProductionSpeed} />);
  const slider = screen.getByRole('slider', { name: 'Production Speed' });
  const press = () => ['+', '=', '-'].forEach((key) => fireEvent.keyDown(window, { key }));

  act(() =>
    useWorkplaceStore.setState((state) => ({
      workplace: { ...state.workplace, phase: 'active', improvement: {} as never },
    }))
  );
  expect(slider).toBeDisabled();
  expect(screen.getByText(HELD)).toBeVisible();
  press();
  expect(setProductionSpeed).not.toHaveBeenCalled();
  expect(setQualityNotification).toHaveBeenLastCalledWith(HELD);

  act(() => useWorkplaceStore.setState(useWorkplaceStore.getInitialState(), true));
  expect(slider).toBeEnabled();
  expect(screen.queryByText(HELD)).toBeNull();
  press();
  expect(setProductionSpeed).toHaveBeenCalledTimes(3);
});
