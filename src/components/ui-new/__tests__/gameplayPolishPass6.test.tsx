import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyTariffSection } from '../panels/OverviewPanel';
import { DecisionHistoryPanel } from '../../ui/DecisionHistoryPanel';
import { DecisionReplay } from '../../ui/DecisionReplay';
import { AICommandCenter } from '../../AICommandCenter';
import { ChronicleOverview } from '../../chronicle/ChronicleOverview';
import { NotesTab } from '../../chronicle/NotesTab';
import { useProductionStore } from '../../../stores/productionStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useUIStore } from '../../../stores/uiStore';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { createInitialState, signCharter } from '../../../chronicle/engine';
import { HISTORY_NOTES } from '../../../chronicle/history';
import { quizPool } from '../../../chronicle/quiz';
import {
  getSiteDemandKw,
  SIMULATED_GRID_INTENSITY_KG_PER_KWH,
} from '../../../utils/energyCalculations';
import { setLocale } from '../../../i18n';
import { MachineType, type AIDecision, type MachineData } from '../../../types';

vi.mock('../../../utils/onDeviceOperator', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/onDeviceOperator')>()),
  initializeOnDeviceOperator: () => () => {},
}));
vi.mock('../../AISettingsModal', () => ({ AISettingsModal: () => null }));
vi.mock('../../ui/JevAdvisoryPanel', () => ({ JevAdvisoryPanel: () => null }));
vi.mock('../../ui/OnDeviceOperatorRecord', () => ({ OnDeviceOperatorRecord: () => null }));

const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };

const makeDecision = (overrides: Partial<AIDecision>): AIDecision => ({
  id: overrides.id ?? 'dec-1',
  timestamp: overrides.timestamp ?? new Date(1_700_000_000_000),
  type: overrides.type ?? 'optimization',
  action: overrides.action ?? 'Adjust RM-101 feed rate',
  reasoning: overrides.reasoning ?? 'Load balancing across milling line',
  confidence: overrides.confidence ?? 85,
  impact: overrides.impact ?? 'Steadier throughput',
  status: overrides.status ?? 'pending',
  priority: overrides.priority ?? 'medium',
  ...overrides,
});

const sampleMachine: MachineData = {
  id: 'rm-101',
  name: 'R.M. 101',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, -6],
  size: [2, 2, 2],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 1450, temperature: 45, vibration: 1.8, load: 80, wear: 10, efficiency: 94 },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
  maintenanceCountdown: 48,
};

describe('Gameplay polish pass 6', () => {
  const originalMachines = useProductionStore.getState().machines;
  const originalDecisions = useProductionStore.getState().aiDecisions;

  beforeEach(() => {
    setLocale('en');
    useOperationsCampaignStore.getState().resetCampaign();
    useChronicleStore.setState({ chronicle: createInitialState(), quiz: null, quizRound: 0 });
    useUIStore.setState({ alerts: [] });
    useProductionStore.setState({
      machines: originalMachines.length > 0 ? originalMachines : [sampleMachine],
      aiDecisions: [],
      productionSpeed: 1,
    });
    useGameSimulationStore.setState({ gameTime: 12, emergencyActive: false });
    useAIConfigStore.getState().updateSystemStatus({ decisions: 0 });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: originalMachines, aiDecisions: originalDecisions });
  });

  it('EnergyTariffSection matches canonical site demand kW and displays simulated CO2/h', () => {
    const machines = useProductionStore.getState().machines;
    const expectedKw = getSiteDemandKw(machines, 12, false, 1);
    const expectedCarbon = (expectedKw * SIMULATED_GRID_INTENSITY_KG_PER_KWH).toFixed(1);

    render(<EnergyTariffSection />);
    const section = screen.getByTestId('energy-tariff-section');
    expect(section).toHaveTextContent(`${Math.round(expectedKw)} kW`);
    expect(screen.getByTestId('energy-carbon-rate')).toHaveTextContent(
      `${expectedCarbon} kg CO2/h`
    );
  });

  it('DecisionHistoryPanel filters decisions by outcome status with live counts', () => {
    useProductionStore.setState({
      aiDecisions: [
        makeDecision({ id: 'd-open', action: 'Open feed rebalance', status: 'pending' }),
        makeDecision({ id: 'd-done', action: 'Completed sifter tune', status: 'completed' }),
        makeDecision({ id: 'd-sup', action: 'Superseded belt slow', status: 'superseded' }),
      ],
    });

    render(<DecisionHistoryPanel />);
    const filters = screen.getByTestId('decision-history-filters');
    expect(within(filters).getByRole('button', { name: 'All (3)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText('Open feed rebalance')).toBeInTheDocument();
    expect(screen.getByText('Completed sifter tune')).toBeInTheDocument();
    expect(screen.getByText('Superseded belt slow')).toBeInTheDocument();

    fireEvent.click(within(filters).getByRole('button', { name: 'Completed (1)' }));
    expect(screen.queryByText('Open feed rebalance')).toBeNull();
    expect(screen.getByText('Completed sifter tune')).toBeInTheDocument();
    expect(screen.queryByText('Superseded belt slow')).toBeNull();

    fireEvent.click(within(filters).getByRole('button', { name: 'Superseded (1)' }));
    expect(screen.queryByText('Completed sifter tune')).toBeNull();
    expect(screen.getByText('Superseded belt slow')).toBeInTheDocument();
  });

  it('DecisionReplay and AICommandCenter dispatch millos:focus-machine for affected machines', () => {
    const machine = useProductionStore.getState().machines[0] ?? sampleMachine;
    const events: string[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string }>).detail;
      if (detail?.machineId) events.push(detail.machineId);
    };
    window.addEventListener('millos:focus-machine', listener);
    try {
      const onClose = vi.fn();
      const decision = makeDecision({
        id: 'd-focus',
        machineId: machine.id,
        action: `Inspect ${machine.name}`,
      });

      const { unmount } = render(<DecisionReplay decision={decision} onClose={onClose} />);
      fireEvent.click(screen.getByTestId('replay-focus-machine'));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(events).toEqual([machine.id]);
      unmount();

      act(() => {
        useProductionStore.getState().addAIDecision(decision);
      });
      render(<AICommandCenter isOpen onClose={() => {}} embedded />);
      fireEvent.click(screen.getByTestId('ai-decision-locate'));
      expect(events).toEqual([machine.id, machine.id]);
    } finally {
      window.removeEventListener('millos:focus-machine', listener);
    }
  });

  it('ChronicleOverview renders era progression meters and crop-science Datalinks portal', () => {
    const base = signCharter(createInitialState(), DEFAULT_CHARTER, 7, baseline).state;
    const wetState = {
      ...base,
      shift: 6,
      crop: { index: 1, kind: 'wet' as const, treated: false },
    };

    const opened: string[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ entryId?: string }>).detail;
      if (detail?.entryId) opened.push(detail.entryId);
    };
    window.addEventListener('millos:open-datalinks', listener);
    try {
      render(<ChronicleOverview state={wetState} />);
      const roadmap = screen.getByTestId('era-progression-roadmap');
      expect(within(roadmap).getAllByRole('progressbar').length).toBeGreaterThanOrEqual(2);

      const cropLink = screen.getByTestId('crop-science-link');
      fireEvent.click(cropLink);
      expect(opened).toEqual(['milling-cleaning-tempering']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });

  it('NotesTab shows live quiz mastery progress bar across unlocked questions', () => {
    act(() => useChronicleStore.getState().sign({ ...DEFAULT_CHARTER, mode: 'sandbox' }, 9));
    act(() =>
      useChronicleStore.setState((s) => ({
        chronicle: {
          ...s.chronicle,
          unlockedNotes: HISTORY_NOTES.slice(0, 4).map((n) => n.id),
        },
      }))
    );
    const pool = quizPool(useChronicleStore.getState().chronicle);
    act(() =>
      useChronicleStore.setState((s) => ({
        chronicle: {
          ...s.chronicle,
          quizAnswered: pool.slice(0, 2).map((q) => q.id),
        },
      }))
    );

    render(<NotesTab state={useChronicleStore.getState().chronicle} />);
    const mastery = screen.getByTestId('quiz-mastery');
    expect(mastery).toHaveTextContent(`2 / ${pool.length}`);
    expect(within(mastery).getByRole('progressbar')).toBeInTheDocument();
  });
});
