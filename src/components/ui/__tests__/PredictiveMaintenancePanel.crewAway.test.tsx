import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PredictiveMaintenancePanel } from '../PredictiveMaintenancePanel';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { provideCrewAvailability } from '../../../simulation/workplaceCrew';
import { resetUnitWork } from '../../../systems/unitService';
import { setLocale } from '../../../i18n';
import { MachineType } from '../../../types';

// With the season's Maintenance away, a booked task's Start waited for their return
// and the card showed nothing, so the button looked dead.
// Working if the card says what it waits for, as the Inspector does.
beforeEach(() => {
  setLocale('en');
  resetUnitWork();
  useBreakdownStore.getState().resetBreakdownStore();
  useGameSimulationStore.setState({ emergencyActive: false, gameDay: 3, gameTime: 8 });
  useProductionStore.setState({
    machines: [
      {
        id: 'rm-101',
        name: 'R.M. 101',
        type: MachineType.ROLLER_MILL,
        position: [0, 0, 0],
        size: [1, 1, 1],
        rotation: 0,
        status: 'warning',
        metrics: { rpm: 1400, temperature: 50, vibration: 2, load: 74, wear: 70, efficiency: 73 },
        lastMaintenance: '',
        nextMaintenance: '',
      },
    ],
  });
  useBreakdownStore.getState().scheduleMaintenanceTask({
    machineId: 'rm-101',
    machineName: 'R.M. 101',
    scheduledTime: 10,
    type: 'predictive',
    priority: 'high',
    partsNeeded: ['filters'],
  });
  provideCrewAvailability((role) => (role === 'maintenance' ? 6 : 0));
  useWorkplaceStore.setState({ workplace: { ...useWorkplaceStore.getState().workplace } });
});
afterEach(() => {
  cleanup();
  provideCrewAvailability(null);
  resetUnitWork();
  useBreakdownStore.getState().resetBreakdownStore();
});

it('says the service waits for Maintenance once Start is pressed', () => {
  render(<PredictiveMaintenancePanel />);
  expect(screen.queryByText(/Service waits for Maintenance/)).not.toBeInTheDocument();
  const start = screen.getByRole('button', { name: /^Start/ });
  act(() => void fireEvent.click(start));
  expect(screen.getByText(/Service waits for Maintenance · back Day /)).toBeVisible();
  expect(screen.getByRole('button', { name: /^Start/ })).toBeDisabled();
});
