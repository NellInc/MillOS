import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiObjectiveDashboard } from '../../ui/MultiObjectiveDashboard';
import { KeyboardShortcutsModal } from '../../ui/KeyboardShortcutsModal';
import { PredictiveMaintenancePanel } from '../../ui/PredictiveMaintenancePanel';
import { ChroniclePanel } from '../../chronicle/ChroniclePanel';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { createInitialState } from '../../../chronicle/engine';
import { setLocale } from '../../../i18n';
import { MachineType, type MachineData } from '../../../types';

const wornMill: MachineData = {
  id: 'rm-101',
  name: 'R.M. 101',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, -6],
  size: [2, 2, 2],
  rotation: 0,
  status: 'warning',
  metrics: { rpm: 1450, temperature: 55, vibration: 2.1, load: 80, wear: 72, efficiency: 88 },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
};

describe('Gameplay polish pass 10', () => {
  const originalShowMulti = useAIConfigStore.getState().showMultiObjective;
  const originalShowEnergy = useAIConfigStore.getState().showEnergyDashboard;
  const originalMachines = useProductionStore.getState().machines;
  const originalSchedule = useBreakdownStore.getState().maintenanceSchedule;

  beforeEach(() => {
    setLocale('en');
    useOperationsCampaignStore.getState().resetCampaign();
    useChronicleStore.setState({ chronicle: createInitialState(), quiz: null });
    useAIConfigStore.setState({ showMultiObjective: false, showEnergyDashboard: false });
    useProductionStore.setState({ machines: [wornMill] });
    useBreakdownStore.setState({ maintenanceSchedule: [] });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useAIConfigStore.setState({
      showMultiObjective: originalShowMulti,
      showEnergyDashboard: originalShowEnergy,
    });
    useProductionStore.setState({ machines: originalMachines });
    useBreakdownStore.setState({ maintenanceSchedule: originalSchedule });
  });

  it('MultiObjectiveDashboard offers a close button and clickable objective jump cards', () => {
    useAIConfigStore.setState({ showMultiObjective: true, showEnergyDashboard: false });
    const focused: string[] = [];
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string }>).detail;
      if (detail?.machineId) focused.push(detail.machineId);
    };
    window.addEventListener('millos:focus-machine', onFocus);

    try {
      render(<MultiObjectiveDashboard />);

      fireEvent.click(screen.getByTestId('objective-card-quality'));
      expect(focused).toEqual(['rm-101']);

      fireEvent.click(screen.getByTestId('objective-card-energy'));
      expect(useAIConfigStore.getState().showEnergyDashboard).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'Close multi-objective dashboard' }));
      expect(useAIConfigStore.getState().showMultiObjective).toBe(false);
    } finally {
      window.removeEventListener('millos:focus-machine', onFocus);
    }
  });

  it('KeyboardShortcutsModal filters shortcuts in real time by key or action', () => {
    const onClose = vi.fn();
    render(<KeyboardShortcutsModal isOpen onClose={onClose} />);

    const search = screen.getByTestId('shortcuts-search');
    fireEvent.change(search, { target: { value: 'chronicle' } });
    expect(screen.getByText('Toggle the Mill Chronicle')).toBeInTheDocument();
    expect(screen.queryByText('Move forward')).toBeNull();

    // Pressing '?' while typing in the search field must not close the modal.
    fireEvent.keyDown(search, { key: '?' });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(search, { target: { value: 'zzzz-no-match' } });
    expect(screen.getByText('No matching shortcuts.')).toBeInTheDocument();
  });

  it('PredictiveMaintenancePanel adds 1-click Inspect on scheduled tasks and embeds predictive maintenance science', () => {
    useBreakdownStore.setState({
      maintenanceSchedule: [
        {
          id: 'task-p10',
          machineId: 'rm-101',
          machineName: 'R.M. 101',
          scheduledTime: 14,
          type: 'predictive',
          priority: 'high',
          partsNeeded: [],
          completed: false,
        },
      ],
    });
    const onFocusMachine = vi.fn();
    render(<PredictiveMaintenancePanel onFocusMachine={onFocusMachine} />);

    fireEvent.click(screen.getByRole('button', { name: 'Inspect R.M. 101' }));
    expect(onFocusMachine).toHaveBeenCalledWith('rm-101');
    expect(screen.getByText(/Why it matters:/)).toBeInTheDocument();
  });

  it('ChroniclePanel overview tab badge reflects active duct fire and upkeep shortfall', () => {
    act(() => useChronicleStore.getState().sign(DEFAULT_CHARTER, 4));
    act(() =>
      useChronicleStore.setState((s) => ({
        chronicle: {
          ...s.chronicle,
          fire: { active: true, suppressing: false, remainingMinutes: 0 },
          upkeepShortfall: 120,
        },
      }))
    );

    render(<ChroniclePanel />);
    const overviewTab = screen.getByRole('tab', { name: /Chronicle/ });
    expect(overviewTab).toHaveTextContent('2');
  });
});
