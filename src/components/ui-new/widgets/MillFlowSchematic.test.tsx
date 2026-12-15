import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MillFlowSchematic, analyzeMillFlow } from './MillFlowSchematic';
import { MachineType, type MachineData } from '../../../types';
import { useProductionStore } from '../../../stores/productionStore';
import { useMaterialFlowStore, type MachineBuffer } from '../../../stores/materialFlowStore';
import { setLocale } from '../../../i18n';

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
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 60, wear, efficiency: 95 },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});

const makeBuffer = (
  machineId: string,
  machineType: MachineBuffer['machineType'],
  inputKg: number,
  outputKg = 0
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

const healthyPlant = () => {
  const machines = [
    makeMachine('silo-0', 'Silo Alpha', MachineType.SILO, 'running', 5),
    makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 'running', 15),
    makeMachine('sifter-a', 'Plansifter A', MachineType.PLANSIFTER, 'running', 12),
    makeMachine('packer-0', 'Packer 1', MachineType.PACKER, 'running', 8),
  ];
  const buffers = new Map<string, MachineBuffer>([
    ['silo-0', makeBuffer('silo-0', 'silo', 0, 4200)],
    ['rm-101', makeBuffer('rm-101', 'roller_mill', 120, 40)],
    ['sifter-a', makeBuffer('sifter-a', 'plansifter', 80, 30)],
    ['packer-0', makeBuffer('packer-0', 'packer', 60, 20)],
  ]);
  return { machines, buffers };
};

describe('MillFlowSchematic and analyzeMillFlow', () => {
  let savedMachines: MachineData[];
  let savedBuffers: Map<string, MachineBuffer>;

  beforeEach(() => {
    setLocale('en');
    savedMachines = useProductionStore.getState().machines;
    savedBuffers = useMaterialFlowStore.getState().machineBuffers;
  });

  afterEach(() => {
    cleanup();
    setLocale('en');
    useProductionStore.setState({ machines: savedMachines });
    useMaterialFlowStore.setState({ machineBuffers: savedBuffers });
  });

  it('counts actual flow and distinguishes an idle spare from a stopped stage', () => {
    const { machines, buffers } = healthyPlant();
    buffers.get('rm-101')!.isProcessing = false;
    const stopped = analyzeMillFlow(machines, buffers);
    expect(stopped.stages[1]).toMatchObject({ state: 'idle', running: 0, idle: 1 });
    expect(stopped.bottleneck?.machineId).toBe('rm-101');

    machines.push(makeMachine('rm-102', 'R.M. 102', MachineType.ROLLER_MILL, 'running'));
    buffers.set('rm-102', makeBuffer('rm-102', 'roller_mill', 100));
    const flowing = analyzeMillFlow(machines, buffers);
    expect(flowing.stages[1]).toMatchObject({ state: 'operating', running: 1, idle: 1 });
    expect(flowing.bottleneck).toBeNull();
  });

  it('reports all four stages flowing with no bottleneck on a healthy line', () => {
    const { machines, buffers } = healthyPlant();
    const analysis = analyzeMillFlow(machines, buffers);
    expect(analysis.bottleneck).toBeNull();
    expect(analysis.stages).toHaveLength(4);
    expect(analysis.stages.every((stage) => stage.state === 'operating')).toBe(true);
    expect(analysis.stages[0].bufferedKg).toBe(4200);
    expect(analysis.stages[1].bufferedKg).toBe(160);
  });

  it('ranks faulted > blocked > starved > highest-wear warning when picking the bottleneck', () => {
    const { machines, buffers } = healthyPlant();
    machines.push(makeMachine('rm-102', 'R.M. 102', MachineType.ROLLER_MILL, 'warning', 72));
    buffers.set('rm-102', makeBuffer('rm-102', 'roller_mill', 100, 0));
    machines[1] = makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 'warning', 61);

    let analysis = analyzeMillFlow(machines, buffers);
    expect(analysis.bottleneck?.machineId).toBe('rm-102');
    expect(analysis.bottleneck?.state).toBe('warning');

    // A starved downstream packer outranks a running warning mill.
    buffers.set('packer-0', makeBuffer('packer-0', 'packer', 0, 0));
    analysis = analyzeMillFlow(machines, buffers);
    expect(analysis.bottleneck?.machineId).toBe('packer-0');
    expect(analysis.bottleneck?.state).toBe('starved');

    // A critical fault outranks everything.
    machines[2] = makeMachine('sifter-a', 'Plansifter A', MachineType.PLANSIFTER, 'critical', 92);
    analysis = analyzeMillFlow(machines, buffers);
    expect(analysis.bottleneck?.machineId).toBe('sifter-a');
    expect(analysis.bottleneck?.state).toBe('faulted');
  });

  it('focuses the bottleneck unit and deep-links any stage to its Datalinks guide', () => {
    const { machines, buffers } = healthyPlant();
    machines[1] = makeMachine('rm-101', 'R.M. 101', MachineType.ROLLER_MILL, 'warning', 68);
    useProductionStore.setState({ machines });
    useMaterialFlowStore.setState({ machineBuffers: buffers });

    const onFocusMachine = vi.fn();
    const openedEntries: string[] = [];
    const listener = (event: Event) => {
      openedEntries.push((event as CustomEvent<{ entryId: string }>).detail.entryId);
    };
    window.addEventListener('millos:open-datalinks', listener);

    try {
      render(<MillFlowSchematic onFocusMachine={onFocusMachine} />);
      const banner = screen.getByTestId('mill-flow-bottleneck');
      expect(banner).toHaveTextContent('Bottleneck: R.M. 101 · Warning (68% wear)');

      fireEvent.click(within(banner).getByRole('button', { name: 'Focus R.M. 101' }));
      expect(onFocusMachine).toHaveBeenCalledWith('rm-101');

      fireEvent.click(screen.getByRole('button', { name: 'Read milling guide: Roller Mills' }));
      expect(openedEntries).toEqual(['milling-break-reduction']);
    } finally {
      window.removeEventListener('millos:open-datalinks', listener);
    }
  });

  it('renders localized Portuguese labels and numbers', () => {
    setLocale('pt-BR');
    const { machines, buffers } = healthyPlant();
    useProductionStore.setState({ machines });
    useMaterialFlowStore.setState({ machineBuffers: buffers });

    render(<MillFlowSchematic />);
    expect(screen.getByRole('region', { name: 'Fluxo do processo' })).toBeInTheDocument();
    expect(screen.getByText('Moinhos de rolos')).toBeInTheDocument();
    expect(screen.getByText('4.200 kg')).toBeInTheDocument();
  });
});
