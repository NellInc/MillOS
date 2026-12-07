import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MachineInspector } from '../sidebar/MachineInspector';
import { TimelinePlayback } from '../../ui/TimelinePlayback';
import { EnergyDashboard } from '../../ui/EnergyDashboard';
import { BatchGenealogySection } from '../panels/OverviewPanel';
import { useProductionStore } from '../../../stores/productionStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useHistoricalPlaybackStore } from '../../../stores/historicalPlaybackStore';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { setLocale } from '../../../i18n';
import { MachineType, type MachineData } from '../../../types';

const START = 1_700_000_000_000;
const END = START + 30 * 60 * 1000;

vi.mock('../../../hooks/useHistoricalMode', async () => {
  const { useHistoricalPlaybackStore: store } =
    await import('../../../stores/historicalPlaybackStore');
  return {
    useHistoricalMode: () => {
      const state = store();
      return {
        isReplaying: state.isReplaying,
        playbackTime: state.isReplaying ? state.playbackTime : null,
        availableRange: { start: START, end: END },
        rangeLoaded: true,
        enterReplay: state.enterReplayMode,
        exitReplay: state.exitReplayMode,
        scrubTo: state.setPlaybackTime,
        getDecisionsAt: () => [],
        loadTagHistory: async () => [],
        getTagValueAt: async () => null,
      };
    },
  };
});

const makeMachine = (overrides: Partial<MachineData> = {}): MachineData => ({
  id: overrides.id ?? 'rm-101',
  name: overrides.name ?? 'R.M. 101',
  type: overrides.type ?? MachineType.ROLLER_MILL,
  position: [0, 0, -6],
  size: [2, 2, 2],
  rotation: 0,
  status: overrides.status ?? 'warning',
  metrics: {
    rpm: 1450,
    temperature: 56,
    vibration: 2.3,
    load: 85,
    wear: 82,
    efficiency: 86,
    ...(overrides.metrics ?? {}),
  },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
  maintenanceCountdown: overrides.maintenanceCountdown ?? 0,
});

describe('Gameplay polish pass 8', () => {
  const originalMachines = useProductionStore.getState().machines;
  const originalShowEnergy = useAIConfigStore.getState().showEnergyDashboard;
  const originalBatches = useMaterialFlowStore.getState().productionBatches;

  beforeEach(() => {
    setLocale('en');
    useProductionStore.setState({ machines: originalMachines, productionSpeed: 1 });
    useGameSimulationStore.setState({ gameTime: 12, emergencyActive: false });
    useAIConfigStore.setState({ showEnergyDashboard: false });
    useHistoricalPlaybackStore.setState({ decisionHistory: [] });
    useHistoricalPlaybackStore.getState().setAvailableRange(START, END);
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: originalMachines, productionSpeed: 1 });
    useAIConfigStore.setState({ showEnergyDashboard: originalShowEnergy });
    useMaterialFlowStore.setState({ productionBatches: originalBatches });
    useHistoricalPlaybackStore.getState().exitReplayMode();
  });

  it('MachineInspector displays live kW draw, hourly cost, and active energy surcharges', () => {
    const mill = makeMachine({ status: 'warning', maintenanceCountdown: 0 });
    useProductionStore.setState({ machines: [mill], productionSpeed: 1.25 });

    render(<MachineInspector machine={mill} />);
    const power = screen.getByTestId('machine-power-profile');
    expect(power).toHaveTextContent(/kW/);
    expect(power).toHaveTextContent(/£.*\/h/);
    expect(power).toHaveTextContent('+10% warning');
    expect(power).toHaveTextContent(/\+\d+% overdrive/);
    expect(power).toHaveTextContent('+25% overdue service');
  });

  it('TimelinePlayback renders clickable decision tick markers and prev/next decision stepping', () => {
    const firstTs = START + 5 * 60 * 1000;
    const secondTs = START + 20 * 60 * 1000;
    useHistoricalPlaybackStore.setState({
      decisionHistory: [
        {
          id: 'd-1',
          timestamp: firstTs,
          type: 'optimization',
          action: 'Tune sifter balance',
          priority: 'medium',
        },
        {
          id: 'd-2',
          timestamp: secondTs,
          type: 'maintenance',
          action: 'Schedule R.M. 101 service',
          priority: 'high',
        },
      ],
    });
    useHistoricalPlaybackStore.getState().enterReplayMode(START);

    render(<TimelinePlayback />);
    const markers = screen.getByTestId('timeline-decision-markers');
    expect(within(markers).getAllByRole('button')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('timeline-next-decision'));
    expect(useHistoricalPlaybackStore.getState().playbackTime).toBe(firstTs);

    fireEvent.click(screen.getByTestId('timeline-next-decision'));
    expect(useHistoricalPlaybackStore.getState().playbackTime).toBe(secondTs);

    fireEvent.click(screen.getByTestId('timeline-prev-decision'));
    expect(useHistoricalPlaybackStore.getState().playbackTime).toBe(firstTs);
  });

  it('EnergyDashboard displays live simulated CO2/h and 1-click floor focus for warning/overdue units', () => {
    const mill = makeMachine({ id: 'rm-103', name: 'R.M. 103', status: 'warning' });
    useProductionStore.setState({ machines: [mill], productionSpeed: 1 });
    useAIConfigStore.setState({ showEnergyDashboard: true });

    const focused: string[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string }>).detail;
      if (detail?.machineId) focused.push(detail.machineId);
    };
    window.addEventListener('millos:focus-machine', listener);

    try {
      render(<EnergyDashboard />);
      expect(screen.getByTestId('energy-dashboard-carbon')).toHaveTextContent(/kg CO2\/h/);
      fireEvent.click(screen.getByTestId('energy-focus-warning'));
      fireEvent.click(screen.getByTestId('energy-focus-overdue'));
      expect(focused).toEqual(['rm-103', 'rm-103']);
    } finally {
      window.removeEventListener('millos:focus-machine', listener);
    }
  });

  it('BatchGenealogySection links lab results to the sourced flour specifications guide', () => {
    useMaterialFlowStore.setState({
      productionBatches: [
        {
          id: 'batch-p8',
          materialType: 'flour',
          recipeId: 'strong_white',
          packerId: 'packer-0',
          producedKg: 250,
          availableKg: 250,
          dispatchedKg: 0,
          qualityScore: 96,
          disposition: 'released',
          createdAt: Date.now(),
          sourceContributions: [],
        },
      ],
    });

    const opened: string[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ entryId?: string }>).detail;
      if (detail?.entryId) opened.push(detail.entryId);
    };
    window.addEventListener('millos:open-datalinks', listener);

    try {
      render(<BatchGenealogySection />);
      fireEvent.click(screen.getByTestId('batch-qc-guide'));
      expect(opened).toEqual(['milling-baker-needs']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });
});
