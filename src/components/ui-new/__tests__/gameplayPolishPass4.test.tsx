import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Datalinks } from '../../knowledge/Datalinks';
import { getMillingFieldCheck, MILLING_FIELD_CHECK_IDS } from '../../knowledge/millingFieldChecks';
import { OverviewPanel } from '../panels/OverviewPanel';
import { OperationsPlayCard } from '../onboarding/PlayableShift';
import { AchievementTracker } from '../../../hooks/useAchievementTracker';
import { sanitizeKnowledgeState } from '../../../stores/persistenceMigrations';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { useAchievementsStore } from '../../../stores/achievementsStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { customerDisplayName } from '../../../stores/customerNames';
import { MachineType, type MachineData } from '../../../types';
import { setLocale } from '../../../i18n';

vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const makeMachine = (id: string, name: string, type: MachineType): MachineData => ({
  id,
  name,
  type,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 80, wear: 10, efficiency: 98 },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});

describe('Pass 4 field checks, energy tariff, and dispatch queue upgrades', () => {
  let savedMachines: MachineData[];
  let savedSpeed: number;
  let savedGameTime: number;

  beforeEach(() => {
    setLocale('en');
    savedMachines = useProductionStore.getState().machines;
    savedSpeed = useProductionStore.getState().productionSpeed;
    savedGameTime = useGameSimulationStore.getState().gameTime;
    useOperationsCampaignStore.getState().resetCampaign();
    useAchievementsStore.getState().resetAchievements();
    useKnowledgeStore.setState({
      readEntries: new Set(),
      completedLessons: new Set(),
      completedChecks: new Set(),
    });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: savedMachines, productionSpeed: savedSpeed });
    useGameSimulationStore.setState({ gameTime: savedGameTime });
    useAchievementsStore.getState().resetAchievements();
  });

  it('runs sourced Milling Field Checks in Datalinks, persists checks, and unlocks Master Miller', () => {
    render(
      <>
        <AchievementTracker />
        <Datalinks isOpen onClose={() => undefined} requestedEntryId="milling-cleaning-tempering" />
      </>
    );

    const checkSection = screen.getByTestId('milling-field-check');
    expect(screen.getByTestId('datalinks-checks-progress')).toHaveTextContent('Checks 0/6');

    const check = getMillingFieldCheck('milling-cleaning-tempering')!;
    // Wrong option shows retry feedback without recording completion.
    fireEvent.click(within(checkSection).getByRole('button', { name: check.options[0] }));
    expect(within(checkSection).getByText(/Not quite/)).toBeInTheDocument();
    expect(useKnowledgeStore.getState().completedChecks.size).toBe(0);

    // Correct option verifies check, displays takeaway, and increments header badge.
    fireEvent.click(
      within(checkSection).getByRole('button', { name: check.options[check.correctIndex] })
    );
    expect(within(checkSection).getByText('Verified')).toBeInTheDocument();
    expect(within(checkSection).getByText(check.takeaway)).toBeInTheDocument();
    expect(screen.getByTestId('datalinks-checks-progress')).toHaveTextContent('Checks 1/6');

    // Completing the remaining five checks unlocks Master Miller.
    act(() => {
      for (const id of MILLING_FIELD_CHECK_IDS) {
        useKnowledgeStore.getState().recordCheckCompleted(id);
      }
    });
    expect(useAchievementsStore.getState().getAchievement('master-miller')?.unlocked).toBe(true);
    expect(
      sanitizeKnowledgeState({ completedChecks: ['milling-cleaning-tempering'] }).completedChecks
    ).toEqual(['milling-cleaning-tempering']);
  });

  it('shows live plant power draw, peak vs off-peak tariff band, and overdrive surcharge in OverviewPanel', () => {
    useProductionStore.setState({
      machines: [makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL)],
      productionSpeed: 1,
    });
    useGameSimulationStore.setState({ gameTime: 14 });

    render(<OverviewPanel />);
    const energy = screen.getByTestId('energy-tariff-section');
    expect(energy).toHaveTextContent('Peak · £0.15/kWh');
    expect(energy).toHaveTextContent('Off-peak at 21:00');
    expect(energy).toHaveTextContent(/\d+ kW/);

    // Switch to off-peak hour and engage overdrive line rate (>100%).
    act(() => {
      useGameSimulationStore.setState({ gameTime: 22.5 });
      useProductionStore.setState({ productionSpeed: 1.25 });
    });
    expect(screen.getByTestId('energy-tariff-section')).toHaveTextContent('Off-peak · £0.08/kWh');
    expect(screen.getByTestId('energy-tariff-section')).toHaveTextContent('Peak at 09:00');
    expect(screen.getByTestId('energy-tariff-section')).toHaveTextContent(/Overdrive \+\d+% power/);
  });

  it('renders an interactive Open Orders queue on OperationsPlayCard and switches active commitment in one click', () => {
    const state = useOperationsCampaignStore.getState();
    const openOrders = state.orders.filter(
      (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
    );
    expect(openOrders.length).toBeGreaterThanOrEqual(2);
    const second = openOrders[1];

    render(<OperationsPlayCard />);
    const queue = screen.getByTestId('open-orders-queue');
    expect(within(queue).getByText('Active')).toBeInTheDocument();

    fireEvent.click(
      within(queue).getByRole('button', {
        name: new RegExp(`Switch active commitment to ${customerDisplayName(second.customer)}`),
      })
    );
    expect(useOperationsCampaignStore.getState().activeOrderId).toBe(second.id);
  });
});
