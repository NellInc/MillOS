import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StrategicPriorityCards } from '../../ui/StrategicPriorityCards';
import { IncidentHistoryPanel } from '../../ui/IncidentHistoryPanel';
import { SafetyAnalyticsPanel } from '../../ui/SafetyAnalyticsPanel';
import { ActionPlanTimeline } from '../../ui/ActionPlanTimeline';
import { useAIConfigStore } from '../../../stores/aiConfigStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { setLocale } from '../../../i18n';
import { MachineType, type MachineData } from '../../../types';

const sampleMill: MachineData = {
  id: 'rm-102',
  name: 'R.M. 102',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, -6],
  size: [2, 2, 2],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 1450, temperature: 45, vibration: 1.5, load: 75, wear: 22, efficiency: 93 },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
};

describe('Gameplay polish pass 9', () => {
  const originalStrategic = useAIConfigStore.getState().strategic;
  const originalMachines = useProductionStore.getState().machines;
  const originalIncidents = useSafetyStore.getState().safetyIncidents;
  const originalSpeed = useGameSimulationStore.getState().gameSpeed;

  beforeEach(() => {
    setLocale('en');
    useGameSimulationStore.setState({ gameSpeed: 1 });
    useProductionStore.setState({ machines: [sampleMill] });
    useSafetyStore.setState({ safetyIncidents: [] });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useAIConfigStore.setState({ strategic: originalStrategic });
    useProductionStore.setState({ machines: originalMachines });
    useSafetyStore.setState({ safetyIncidents: originalIncidents });
    useGameSimulationStore.setState({ gameSpeed: originalSpeed });
  });

  it('StrategicPriorityCards makes the loaded focus machine chip clickable to focus on the floor', () => {
    useAIConfigStore.setState({
      strategic: {
        ...originalStrategic,
        isThinking: false,
        legacyPriorities: ['Cool the break rolls'],
        focusMachine: 'rm-102',
      },
    });

    const focused: string[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string }>).detail;
      if (detail?.machineId) focused.push(detail.machineId);
    };
    window.addEventListener('millos:focus-machine', listener);

    try {
      render(<StrategicPriorityCards />);
      const focusBtn = screen.getByTestId('strategic-focus-machine');
      expect(focusBtn).toHaveTextContent('Focus: R.M. 102');
      fireEvent.click(focusBtn);
      expect(focused).toEqual(['rm-102']);
    } finally {
      window.removeEventListener('millos:focus-machine', listener);
    }
  });

  it('IncidentHistoryPanel filters incidents by category with live counts', () => {
    useSafetyStore.setState({
      safetyIncidents: [
        {
          id: 'inc-1',
          type: 'emergency',
          description: 'Emergency stop triggered at packer bay',
          timestamp: Date.now() - 10_000,
        },
        {
          id: 'inc-2',
          type: 'near_miss',
          description: 'Forklift yielded at crossing 2',
          timestamp: Date.now() - 5_000,
        },
        {
          id: 'inc-3',
          type: 'stop',
          description: 'Aisle blocked near loading dock',
          timestamp: Date.now() - 2_000,
        },
      ],
    });

    render(<IncidentHistoryPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Incident Log \(3\)/ }));

    const filters = screen.getByTestId('incident-history-filters');
    expect(within(filters).getByRole('button', { name: 'All (3)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText('Emergency stop triggered at packer bay')).toBeInTheDocument();
    expect(screen.getByText('Forklift yielded at crossing 2')).toBeInTheDocument();

    fireEvent.click(within(filters).getByRole('button', { name: 'Near miss (1)' }));
    expect(screen.queryByText('Emergency stop triggered at packer bay')).toBeNull();
    expect(screen.getByText('Forklift yielded at crossing 2')).toBeInTheDocument();
  });

  it('SafetyAnalyticsPanel displays live incident mix breakdown counts', () => {
    useSafetyStore.setState({
      safetyIncidents: [
        {
          id: 'inc-a',
          type: 'emergency',
          description: 'Stop',
          timestamp: Date.now(),
        },
        {
          id: 'inc-b',
          type: 'evasion',
          description: 'Evasion',
          timestamp: Date.now(),
        },
        {
          id: 'inc-c',
          type: 'evasion',
          description: 'Evasion 2',
          timestamp: Date.now(),
        },
      ],
    });

    render(<SafetyAnalyticsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Safety Analytics/ }));
    const breakdown = screen.getByTestId('safety-incident-breakdown');
    expect(breakdown).toHaveTextContent('Emergency: 1');
    expect(breakdown).toHaveTextContent('Evasion: 2');
    expect(breakdown).toHaveTextContent('Near miss: 0');
  });

  it('ActionPlanTimeline renders active step progress bar and advances steps on click', () => {
    useAIConfigStore.setState({
      strategic: {
        ...originalStrategic,
        isThinking: false,
        actionPlan: ['Step one action', 'Step two action', 'Step three action'],
      },
    });

    render(<ActionPlanTimeline />);
    expect(screen.getByTestId('action-plan-step-progress')).toBeInTheDocument();
    expect(screen.getByText('Immediate')).toHaveClass('text-cyan-400');

    const advance = screen.getByTestId('action-plan-advance');
    fireEvent.click(advance);
    expect(screen.getByText('Immediate')).toHaveClass('text-green-400');
    expect(screen.getByText('Short-term')).toHaveClass('text-cyan-400');
    expect(screen.getByText('15:00')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('action-plan-advance'));
    expect(screen.getByText('Preparation')).toHaveClass('text-cyan-400');

    fireEvent.click(screen.getByTestId('action-plan-advance'));
    expect(screen.getByText('Preparation')).toHaveClass('text-green-400');
    expect(screen.queryByTestId('action-plan-advance')).toBeNull();
  });
});
