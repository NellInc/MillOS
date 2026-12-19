import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MillFlowSchematic, analyzeMillFlow } from '../widgets/MillFlowSchematic';
import { PartnersTab } from '../../chronicle/PartnersTab';
import { ScoreTab } from '../../chronicle/ScoreTab';
import { AutonomyPanel } from '../widgets/AutonomyPanel';
import { useProductionStore } from '../../../stores/productionStore';
import { useMaterialFlowStore, type MachineBuffer } from '../../../stores/materialFlowStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { createInitialState, currentScore, signCharter } from '../../../chronicle/engine';
import { setLocale } from '../../../i18n';
import { MachineType, type MachineData } from '../../../types';

vi.mock('../widgets/WorkplaceLab', () => ({ WorkplaceLab: () => null }));
vi.mock('../widgets/AgentCockpit', () => ({ AgentCockpit: () => null }));

const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };

const makeMachine = (
  id: string,
  name: string,
  type: MachineType,
  status: MachineData['status'] = 'running',
  wear = 10
): MachineData => ({
  id,
  name,
  type,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status,
  metrics: { rpm: 1200, temperature: 45, vibration: 1.4, load: 80, wear, efficiency: 94 },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-02-01',
});

const makeBuffer = (
  machineId: string,
  machineType: MachineBuffer['machineType'],
  inputKg: number,
  outputKg = 20
): MachineBuffer => ({
  machineId,
  machineType,
  inputBuffer: inputKg > 0 ? [{ type: 'wheat_grain', amount: inputKg }] : [],
  outputBuffer: outputKg > 0 ? [{ type: 'flour', amount: outputKg }] : [],
  inputCapacity: 1000,
  outputCapacity: 1000,
  processingRate: 10,
  conversionRatios: [],
  isProcessing: true,
});

describe('Gameplay polish pass 7', () => {
  const originalMachines = useProductionStore.getState().machines;
  const originalBuffers = useMaterialFlowStore.getState().machineBuffers;
  const originalForkliftStop = useSafetyStore.getState().forkliftEmergencyStop;

  beforeEach(() => {
    setLocale('en');
    useOperationsCampaignStore.getState().resetCampaign();
    useChronicleStore.setState({ chronicle: createInitialState(), quiz: null });
    useProductionStore.setState({ productionSpeed: 1 });
    useSafetyStore.setState({ forkliftEmergencyStop: false });
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: originalMachines, productionSpeed: 1 });
    useMaterialFlowStore.setState({ machineBuffers: originalBuffers });
    useSafetyStore.setState({ forkliftEmergencyStop: originalForkliftStop });
  });

  it('MillFlowSchematic computes live per-stage kW draw and highlights elevated wear', () => {
    const machines = [
      makeMachine('silo-0', 'Silo Alpha', MachineType.SILO, 'running', 5),
      makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 'warning', 84),
      makeMachine('sifter-a', 'Plansifter A', MachineType.PLANSIFTER, 'running', 20),
      makeMachine('packer-0', 'Packer 1', MachineType.PACKER, 'running', 12),
    ];
    const buffers = new Map<string, MachineBuffer>([
      ['silo-0', makeBuffer('silo-0', 'silo', 0, 2000)],
      ['rm-101', makeBuffer('rm-101', 'roller_mill', 120, 40)],
      ['sifter-a', makeBuffer('sifter-a', 'plansifter', 80, 30)],
      ['packer-0', makeBuffer('packer-0', 'packer', 60, 20)],
    ]);

    const analysis = analyzeMillFlow(machines, buffers, 1);
    const millStage = analysis.stages.find((stage) => stage.type === MachineType.ROLLER_MILL)!;
    expect(millStage.powerKw).toBeGreaterThan(30);
    expect(millStage.maxWear).toBe(84);

    useProductionStore.setState({ machines });
    useMaterialFlowStore.setState({ machineBuffers: buffers });
    render(<MillFlowSchematic />);

    const millCard = screen
      .getByTestId('mill-flow-schematic')
      .querySelector('[data-stage-type="ROLLER_MILL"]') as HTMLElement;
    expect(millCard).toHaveTextContent(`${Math.round(millStage.powerKw)} kW`);
    expect(millCard).toHaveTextContent('84% wear');
  });

  it('PartnersTab shows threshold bars and active loyalty bonus badge for warm customers', () => {
    const base = signCharter(createInitialState(), DEFAULT_CHARTER, 7, baseline).state;
    const warmState = {
      ...base,
      customers: base.customers.map((customer, index) =>
        index === 0 ? { ...customer, value: 78 } : { ...customer, value: 50 }
      ),
    };

    render(<PartnersTab state={warmState} />);
    expect(screen.getByTestId(`customer-loyalty-${warmState.customers[0].id}`)).toHaveTextContent(
      'Loyalty bonus'
    );
    expect(screen.queryByTestId(`customer-loyalty-${warmState.customers[1].id}`)).toBeNull();
  });

  it('ScoreTab shows next-rank progress meter during an active chronicle', () => {
    const active = signCharter(createInitialState(), DEFAULT_CHARTER, 7, baseline).state;
    render(<ScoreTab state={active} />);

    const nextRank = screen.getByTestId('score-next-rank');
    expect(nextRank).toHaveTextContent(/Next rank:/);
    expect(within(nextRank).getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows the shifts needed to recover and leaves archived scores intact', () => {
    const active = signCharter(createInitialState(), DEFAULT_CHARTER, 7, baseline).state;
    const slump = { ...active, gradeHistory: [1, 1, 0, 0, 1, 1] };
    const { rerender } = render(<ScoreTab state={slump} />);
    expect(screen.getByText(/shifts at C or better to recover: 2/)).toBeInTheDocument();
    rerender(<ScoreTab state={{ ...slump, gradeHistory: [...slump.gradeHistory, 2] }} />);
    expect(screen.getByText(/shifts at C or better to recover: 1/)).toBeInTheDocument();
    const finalScore = { ...currentScore(slump), grades: 2, total: 2 };
    rerender(<ScoreTab state={{ ...slump, status: 'ended', finalScore }} />);
    expect(screen.getByRole('row', { name: 'Shift grades 2' })).toBeInTheDocument();
  });

  it('AutonomyPanel provides 1-click floor focus for alarmed machines and Safety portal when forklifts are grounded', () => {
    const alarmed = makeMachine('rm-102', 'R.M. 102', MachineType.ROLLER_MILL, 'critical', 91);
    useProductionStore.setState({ machines: [alarmed] });
    useSafetyStore.setState({ forkliftEmergencyStop: true });

    const focused: string[] = [];
    const openedWorkspaces: string[] = [];
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ machineId?: string }>).detail;
      if (detail?.machineId) focused.push(detail.machineId);
    };
    const onWorkspace = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) openedWorkspaces.push(detail);
    };
    window.addEventListener('millos:focus-machine', onFocus);
    window.addEventListener('millos:open-operations-workspace', onWorkspace);

    try {
      render(<AutonomyPanel />);
      fireEvent.click(screen.getByTestId('autonomy-focus-alarmed'));
      fireEvent.click(screen.getByTestId('autonomy-open-safety'));
      expect(focused).toEqual(['rm-102']);
      expect(openedWorkspaces).toEqual(['safety']);
    } finally {
      window.removeEventListener('millos:focus-machine', onFocus);
      window.removeEventListener('millos:open-operations-workspace', onWorkspace);
    }
  });
});
