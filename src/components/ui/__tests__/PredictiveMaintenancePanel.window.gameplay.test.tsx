import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PredictiveMaintenancePanel } from '../PredictiveMaintenancePanel';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useProductionStore } from '../../../stores/productionStore';
import { MachineType } from '../../../types';

const metrics = { vibration: 5, temperature: 60, load: 70 };

// A prediction names a failure window in game minutes. The plant clock runs
// on while it is listed, so the window it shows must run down with it.
describe('PredictiveMaintenancePanel estimated window on the plant clock', () => {
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  beforeEach(() => {
    useBreakdownStore.getState().resetBreakdownStore();
    useGameSimulationStore.setState({ gameDay: 2, gameTime: 10 });
  });
  afterEach(() => {
    cleanup();
    act(() => {
      useBreakdownStore.getState().resetBreakdownStore();
      useGameSimulationStore.setState({ gameDay, gameTime });
    });
  });

  it('stamps the prediction with the plant clock it was raised at', () => {
    useBreakdownStore.getState().addPredictiveAlert('mill', 'Mill', metrics, 60);
    expect(useBreakdownStore.getState().predictiveAlerts[0].createdAtClock).toEqual({
      day: 2,
      hour: 10,
    });
  });

  it('counts the window down as the plant clock runs, and says when it has passed', () => {
    useBreakdownStore.getState().addPredictiveAlert('mill', 'Mill', metrics, 60);
    render(<PredictiveMaintenancePanel />);
    expect(screen.getByText('Estimated window: 60 min of game time left')).toBeVisible();

    act(() => useGameSimulationStore.setState({ gameTime: 10.5 }));
    expect(screen.getByText('Estimated window: 30 min of game time left')).toBeVisible();

    // Across midnight: day 3, 00:15 is 14 h 15 min after day 2, 10:00.
    act(() => useGameSimulationStore.setState({ gameDay: 3, gameTime: 0.25 }));
    expect(screen.getByText('Estimated window passed')).toBeVisible();
    expect(screen.queryByText(/-\d/)).not.toBeInTheDocument();
  });

  // Schedule booked an hour inside the window that nothing ever read. It now
  // books the next quiet spell, which the tick acts on, and the window runs on.
  it('books the next quiet spell, and keeps counting the window until the service begins', () => {
    const { machines } = useProductionStore.getState();
    useProductionStore.setState({
      machines: [
        {
          id: 'mill',
          name: 'Mill',
          type: MachineType.ROLLER_MILL,
          position: [0, 0, 0],
          size: [1, 1, 1],
          rotation: 0,
          status: 'warning',
          metrics: { rpm: 1, temperature: 45, vibration: 1, load: 60, wear: 70, efficiency: 80 },
          lastMaintenance: '',
          nextMaintenance: '',
        },
      ],
    });
    useBreakdownStore.getState().addPredictiveAlert('mill', 'Mill', metrics, 60);
    render(<PredictiveMaintenancePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule maintenance for Mill' }));
    expect(useBreakdownStore.getState().maintenanceSchedule[0]).toMatchObject({
      machineId: 'mill',
      startWhen: 'quiet',
      completed: false,
    });
    expect(screen.getByText('Service at the next quiet spell')).toBeVisible();
    act(() => useGameSimulationStore.setState({ gameTime: 10.5 }));
    expect(screen.getByText('Estimated window: 30 min of game time left')).toBeVisible();
    act(() => useProductionStore.setState({ machines }));
  });

  it('keeps an older prediction without a stamp readable at its first window', () => {
    useBreakdownStore.setState({
      predictiveAlerts: [
        {
          id: 'alert-old',
          machineId: 'mill',
          machineName: 'Mill',
          predictedFailureType: 'mechanical',
          confidence: 70,
          predictedTimeToFailure: 150,
          basedOnMetrics: metrics,
          acknowledged: false,
          createdAt: 0,
        },
      ],
    });
    render(<PredictiveMaintenancePanel />);
    act(() => useGameSimulationStore.setState({ gameTime: 12 }));
    expect(screen.getByText('Estimated window: 2.5 h of game time left')).toBeVisible();
  });
});
