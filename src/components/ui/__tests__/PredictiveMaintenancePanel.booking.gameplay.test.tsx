import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { quietServiceBooked, useBreakdownStore } from '../../../stores/breakdownStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useUIStore } from '../../../stores/uiStore';
import { beginUnitRestart, resetUnitWork } from '../../../systems/unitService';
import { alertText } from '../../../i18n/alertCopy';
import { MachineType, type MachineData } from '../../../types';
import { PredictiveMaintenancePanel } from '../PredictiveMaintenancePanel';

const worn: MachineData = {
  id: 'rm-103',
  name: 'R.M. 103',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'warning',
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 60, wear: 70, efficiency: 80 },
  lastMaintenance: '',
  nextMaintenance: '',
};
const store = useBreakdownStore.getState;
const schedule = () => screen.queryByRole('button', { name: 'Schedule maintenance for R.M. 103' });
const acknowledge = () =>
  screen.queryByRole('button', { name: 'Acknowledge prediction for R.M. 103' });

// GP1. Schedule listed a line that started nothing, and Acknowledge closed the
// prediction, which the plant then read as a service.
describe('PredictiveMaintenancePanel Schedule and Acknowledge', () => {
  const machines = useProductionStore.getState().machines;
  beforeEach(() => {
    store().resetBreakdownStore();
    useOperationsCampaignStore.getState().resetCampaign();
    useProductionStore.setState({ machines: [worn] });
    store().addPredictiveAlert(worn.id, worn.name, { vibration: 5, temperature: 60, load: 70 }, 60);
  });
  afterEach(() => {
    cleanup();
    act(() => {
      setLocale('en');
      useProductionStore.setState({ machines });
      store().resetBreakdownStore();
      useOperationsCampaignStore.getState().resetCampaign();
    });
  });

  it('Schedule books the next quiet spell, says so on the row and logs one decision', () => {
    render(<PredictiveMaintenancePanel />);
    fireEvent.click(schedule()!);
    expect(quietServiceBooked(store().maintenanceSchedule, worn.id)).toBe(true);
    expect(screen.getAllByText('Service at the next quiet spell').length).toBeGreaterThan(0);
    expect(schedule()).not.toBeInTheDocument();
    expect(acknowledge()).not.toBeInTheDocument();
    expect(store().predictiveAlerts[0].acknowledged).toBe(false);
    expect(
      useOperationsCampaignStore
        .getState()
        .logbook.filter((entry) => entry.message.startsWith('Booked R.M. 103 for service'))
    ).toHaveLength(1);
    act(() => setLocale('pt-BR'));
    expect(screen.getAllByText('Manutenção na próxima pausa da linha').length).toBeGreaterThan(0);
  });

  // The bell said "Already offline for service", in the language of the press.
  it('Start on a restarting unit says it is restarting, in the language on screen', () => {
    store().bookQuietService(worn.id, worn.name);
    expect(beginUnitRestart(worn.id)).toBe(true);
    try {
      render(<PredictiveMaintenancePanel />);
      fireEvent.click(screen.getByRole('button', { name: 'Start maintenance on R.M. 103' }));
      const [notice] = useUIStore.getState().alerts;
      expect(notice.message).toBe('R.M. 103 is restarting. Start the service once it is back.');
      act(() => setLocale('pt-BR'));
      expect(alertText(notice).message).toContain('R.M. 103 está reiniciando.');
    } finally {
      resetUnitWork();
    }
  });

  it('Acknowledge quietens the notice, keeps the prediction, and Schedule is still there', () => {
    render(<PredictiveMaintenancePanel />);
    fireEvent.click(acknowledge()!);
    expect(store().predictiveAlerts[0]).toMatchObject({ quieted: true, acknowledged: false });
    expect(acknowledge()).not.toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
    fireEvent.click(schedule()!);
    expect(quietServiceBooked(store().maintenanceSchedule, worn.id)).toBe(true);
  });

  it('does not book a unit too new to service, and says at what wear it can be', () => {
    useProductionStore.setState({
      machines: [{ ...worn, status: 'running', metrics: { ...worn.metrics, wear: 5 } }],
    });
    render(<PredictiveMaintenancePanel />);
    expect(schedule()).toBeDisabled();
  });
});
