import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OverviewPanel } from '../panels/OverviewPanel';
import { SafetyPanel } from '../panels/SafetyPanel';
import { PredictiveMaintenancePanel } from '../../ui/PredictiveMaintenancePanel';
import { Datalinks } from '../../knowledge/Datalinks';
import { ShiftDebrief } from '../onboarding/PlayableShift';
import { MachineType, type MachineData } from '../../../types';
import { useProductionStore } from '../../../stores/productionStore';
import { useMaterialFlowStore, type ProductionBatch } from '../../../stores/materialFlowStore';
import { useBreakdownStore } from '../../../stores/breakdownStore';
import { useKnowledgeStore } from '../../../stores/knowledgeStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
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
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 60, wear: 20, efficiency: 95 },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});

describe('Pass 3 gameplay, educational portals, and debrief upgrades', () => {
  let savedMachines: MachineData[];
  let savedFlow: ReturnType<typeof useMaterialFlowStore.getState>;
  let savedBreakdowns: ReturnType<typeof useBreakdownStore.getState>;
  let savedChronicle: ReturnType<typeof useChronicleStore.getState>['chronicle'];

  beforeEach(() => {
    setLocale('en');
    savedMachines = useProductionStore.getState().machines;
    savedFlow = useMaterialFlowStore.getState();
    savedBreakdowns = useBreakdownStore.getState();
    savedChronicle = useChronicleStore.getState().chronicle;
    useOperationsCampaignStore.getState().resetCampaign();
    useBreakdownStore.getState().resetBreakdownStore();
    useKnowledgeStore.setState({
      readEntries: new Set(),
      completedLessons: new Set(),
    });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: savedMachines });
    useMaterialFlowStore.setState(savedFlow, true);
    useBreakdownStore.setState(savedBreakdowns, true);
    useChronicleStore.setState({ chronicle: savedChronicle });
  });

  it('shows live milling extraction yield and millfeed split in OverviewPanel and links to extraction guide', () => {
    const batch: ProductionBatch = {
      id: 'batch-yield',
      packerId: 'packer-0',
      materialType: 'flour',
      producedKg: 720,
      availableKg: 720,
      simulationTime: 10,
      sourceContributions: [],
      disposition: 'released',
      dispositionReason: null,
      qcTestIds: [],
      dispatchManifestIds: [],
      sealed: true,
      qualityScore: 99,
    };
    useMaterialFlowStore.setState({
      productionBatches: [batch],
      byproductKg: 280,
    });

    const opened: string[] = [];
    const listener = (event: Event) =>
      opened.push((event as CustomEvent<{ entryId: string }>).detail.entryId);
    window.addEventListener('millos:open-datalinks', listener);
    try {
      render(<OverviewPanel />);
      const yieldCard = screen.getByTestId('milling-yield-summary');
      expect(yieldCard).toHaveTextContent('72.0% extraction');
      expect(yieldCard).toHaveTextContent('720 kg');
      expect(yieldCard).toHaveTextContent('280 kg');

      fireEvent.click(within(yieldCard).getByRole('button', { name: 'Read extraction guide' }));
      expect(opened).toEqual(['milling-extraction-ash']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });

  it('tracks study progress in Datalinks and opens live 3D machine and workspace portals from entries', () => {
    useProductionStore.setState({
      machines: [
        makeMachine('silo-0', 'Silo Alpha', MachineType.SILO),
        makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL),
      ],
    });
    useKnowledgeStore.setState({
      readEntries: new Set(['milling-cleaning-tempering']),
      completedLessons: new Set(['silo', 'mill']),
    });

    const onClose = vi.fn();
    const focusedMachines: string[] = [];
    const openedWorkspaces: string[] = [];
    const onFocus = (event: Event) =>
      focusedMachines.push((event as CustomEvent<{ machineId: string }>).detail.machineId);
    const onWorkspace = (event: Event) =>
      openedWorkspaces.push(String((event as CustomEvent).detail));
    window.addEventListener('millos:focus-machine', onFocus);
    window.addEventListener('millos:open-operations-workspace', onWorkspace);

    try {
      render(<Datalinks isOpen onClose={onClose} requestedEntryId="milling-break-reduction" />);
      expect(screen.getByTestId('datalinks-read-progress')).toHaveTextContent(/Read 2\//);
      expect(screen.getByTestId('datalinks-cutaway-progress')).toHaveTextContent('Cutaways 2/6');

      const portals = screen.getByTestId('entry-floor-portals');
      fireEvent.click(within(portals).getByRole('button', { name: 'Inspect R.M. 101' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(focusedMachines).toEqual(['rm-101']);

      cleanup();
      onClose.mockClear();
      render(<Datalinks isOpen onClose={onClose} requestedEntryId="milling-dust-explosions" />);
      fireEvent.click(screen.getByRole('button', { name: 'Open Safety' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(openedWorkspaces).toEqual(['safety']);
    } finally {
      window.removeEventListener('millos:focus-machine', onFocus);
      window.removeEventListener('millos:open-operations-workspace', onWorkspace);
    }
  });

  it('focuses failing machines directly from PredictiveMaintenancePanel active faults', () => {
    useBreakdownStore.getState().triggerBreakdown('rm-102', 'R.M. 102', 'mechanical');
    const onFocusMachine = vi.fn();

    render(<PredictiveMaintenancePanel onFocusMachine={onFocusMachine} />);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect R.M. 102' }));
    expect(onFocusMachine).toHaveBeenCalledWith('rm-102');
  });

  it('shows live dust and air-handling hazard posture in SafetyPanel with dust-explosion science link', () => {
    render(<SafetyPanel />);
    const posture = screen.getByTestId('safety-dust-posture');
    expect(posture).toHaveTextContent('Dust extraction nominal');
    expect(within(posture).getByText('Why it matters: Dust Explosions')).toBeInTheDocument();

    act(() => {
      useOperationsCampaignStore.setState((state) => ({
        incidents: [
          ...state.incidents,
          {
            id: 'inc-dust-1',
            kind: 'dust_filter_pressure',
            title: 'Dust filter pressure',
            description: 'High differential pressure',
            phase: 'raised',
            severity: 'high',
            startedAtMinute: 5,
            acknowledgedAtMinute: null,
            resolvedAtMinute: null,
            affectedMachineId: null,
            effectApplied: true,
          },
        ],
      }));
    });
    expect(screen.getByTestId('safety-dust-posture')).toHaveTextContent(
      'Dust filter differential pressure elevated'
    );

    act(() => {
      useChronicleStore.setState((state) => ({
        chronicle: {
          ...state.chronicle,
          fire: { ...state.chronicle.fire, active: true, suppressing: false },
        },
      }));
    });
    expect(screen.getByTestId('safety-dust-posture')).toHaveTextContent(
      'Duct fire active: suppression required in Chronicle'
    );
  });

  it('renders a visual performance scorecard on ShiftDebrief reports', () => {
    useOperationsCampaignStore.setState((state) => ({
      reports: [
        {
          id: 'rep-scorecard',
          shiftKey: 'morning',
          shiftLabel: 'Morning shift',
          startedAtMinute: 0,
          endedAtMinute: 480,
          grade: 'A',
          summary: 'Clean shift',
          metrics: {
            revenue: 2400,
            energyCost: 220,
            automationCost: 80,
            wasteCost: 0,
            maintenanceCost: 0,
            demurrageCost: 0,
            latePenalties: 0,
            grainCost: 600,
            partsCost: 0,
          },
          orderOutcomes: [
            {
              id: 'ord-1',
              customer: 'Harbour Bakery',
              requiredKg: 1000,
              shippedKg: 1000,
              dueAtMinute: 240,
              completedAtMinute: 210,
              qualityFailureKg: 0,
            },
          ],
          openRisks: [],
          choices: [],
          narration: [],
        },
      ],
      shiftMetrics: { ...state.shiftMetrics },
    }));

    render(<ShiftDebrief />);
    const scorecards = screen.getAllByTestId('shift-scorecard');
    const closedCard = scorecards.at(-1)!;
    expect(closedCard).toHaveTextContent('A');
    expect(closedCard).toHaveTextContent('1/1');
    expect(closedCard).toHaveTextContent('+£1,500');
  });

  it('counts on the scorecard only the orders already due, so an A shift does not read 1/3', () => {
    const outcome = (id: string, dueAtMinute: number, completedAtMinute: number | null) => ({
      id,
      customer: 'Harbour Bakery',
      requiredKg: 1000,
      shippedKg: completedAtMinute === null ? 0 : 1000,
      dueAtMinute,
      completedAtMinute,
      qualityFailureKg: 0,
    });
    const report = (id: string, orderOutcomes: ReturnType<typeof outcome>[]) =>
      ({
        id,
        shiftKey: 'morning',
        shiftLabel: 'Morning shift',
        startedAtMinute: 0,
        endedAtMinute: 240,
        grade: 'A',
        summary: '',
        metrics: useOperationsCampaignStore.getState().shiftMetrics,
        orderOutcomes,
        openRisks: [],
        choices: [],
        narration: [],
      }) as never;
    const shown = (orderOutcomes: ReturnType<typeof outcome>[]) => {
      useOperationsCampaignStore.setState({ reports: [report('rep-due', orderOutcomes)] });
      const view = render(<ShiftDebrief />);
      const text = screen.getAllByTestId('shift-scorecard').at(-1)!.textContent;
      view.unmount();
      return text;
    };
    // Two of the programme's three are open and due later: nothing was late.
    expect(
      shown([outcome('a', 240, 175), outcome('b', 360, null), outcome('c', 480, null)])
    ).toMatch(/On time1\/1/);
    // One left open past its time is late.
    expect(shown([outcome('a', 240, 175), outcome('b', 200, null)])).toMatch(/On time1\/2/);
    expect(shown([outcome('b', 360, null)])).toMatch(/On time--/);
  });
});
