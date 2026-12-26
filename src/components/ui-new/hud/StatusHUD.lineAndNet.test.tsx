import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { shiftMargin } from '../../../simulation/shiftReview';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import {
  selectProvisionalShiftReport,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useUIStore } from '../../../stores/uiStore';
import { MachineType, type MachineData } from '../../../types';
import { StatusHUD } from './StatusHUD';

const sim = () => useGameSimulationStore.getState();
const production = useProductionStore.getState();
const mill: MachineData = {
  id: 'rm-101',
  name: 'R.M. 101',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 450, temperature: 40, vibration: 1, load: 60, wear: 5, efficiency: 95 },
  lastMaintenance: '',
  nextMaintenance: '',
};
const reset = () => {
  window.history.replaceState(null, '', '/');
  setLocale('en');
  sim().resetGameState();
  useOperationsCampaignStore.getState().resetCampaign();
  useUIStore.setState({ alerts: [] });
};

beforeEach(() => {
  reset();
  // The current order packed, the next one coming down the line, and no output.
  useProductionStore.setState({
    machines: [mill],
    metrics: { ...production.metrics, throughput: 0 },
  });
  useOperationsCampaignStore.setState((state) => ({
    execution: {
      ...state.execution,
      orderId: 'order-001',
      stage: 'dispatched',
      remainingKg: 1000,
      finishedAvailableKg: 1000,
      lineCustomer: 'County School Meals',
    },
  }));
});
afterEach(() => {
  cleanup();
  reset();
  useProductionStore.setState({ machines: production.machines, metrics: production.metrics });
});

// SC1: a cleared stop read "Changing over to the next order" while the line
// waited for RESTART LINE.
describe('the line under a stop', () => {
  const changeover = () => screen.queryByText('Changing over to the next order');

  it.each([
    ['a facility stop', () => sim().triggerEmergency('rm-101'), () => sim().resolveEmergency()],
    ['a drill', () => sim().startEmergencyDrill(), () => sim().endEmergencyDrill()],
  ])('after %s says stopped, then ready to restart, until RESTART LINE', (_name, stop, clear) => {
    render(<StatusHUD />);
    expect(changeover()).toBeInTheDocument();
    act(stop);
    expect(changeover()).toBeNull();
    expect(screen.getByTestId('hud-line-halt')).toHaveTextContent('Line stopped');
    act(clear);
    expect(changeover()).toBeNull();
    expect(screen.getByTestId('hud-line-halt')).toHaveTextContent('Line ready to restart');
    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('hud-line-halt')).toHaveTextContent('Linha pronta para reiniciar');
    act(() => setLocale('en'));
    act(() => sim().restartLine());
    expect(screen.queryByTestId('hud-line-halt')).toBeNull();
    expect(changeover()).toBeInTheDocument();
  });

  it('opens Safety, where RESTART LINE is', () => {
    const routes: unknown[] = [];
    const listen = (event: Event) => routes.push((event as CustomEvent).detail);
    window.addEventListener('millos:open-operations-workspace', listen);
    try {
      render(<StatusHUD />);
      act(() => sim().triggerEmergency('rm-101'));
      fireEvent.click(screen.getByRole('button', { name: 'Line stopped. Open Safety' }));
      expect(routes).toEqual(['safety']);
    } finally {
      window.removeEventListener('millos:open-operations-workspace', listen);
    }
  });
});

describe("the shift's net so far", () => {
  const earn = (revenue: number, energyCost: number) =>
    act(() =>
      useOperationsCampaignStore.setState((state) => ({
        shiftMetrics: { ...state.shiftMetrics, revenue, energyCost },
        currentShiftKey: 'day-0-morning',
        elapsedMinutes: state.shiftStartedAtMinute + 60,
      }))
    );

  it("is the shift card's figure, named for a screen reader in both languages", () => {
    render(<StatusHUD />);
    earn(2500, 240.4);
    expect(screen.getByLabelText('Net this shift so far: +£2,260')).toHaveTextContent('+£2,260');
    const report = selectProvisionalShiftReport(useOperationsCampaignStore.getState())!;
    expect(Math.round(shiftMargin(report.metrics))).toBe(2260);
    earn(0, 35);
    expect(screen.getByTestId('hud-shift-net')).toHaveTextContent('-£35');
    act(() => setLocale('pt-BR'));
    expect(screen.getByLabelText('Resultado líquido do turno até agora: -£35')).toBeInTheDocument();
  });

  it('is not on the phone bar, nor in a benchmark', () => {
    render(<StatusHUD compact />);
    expect(screen.queryByTestId('hud-shift-net')).toBeNull();
    cleanup();
    window.history.replaceState(null, '', '/?benchmark=1');
    render(<StatusHUD />);
    expect(screen.queryByTestId('hud-shift-net')).toBeNull();
  });
});
