import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useMaterialFlowStore, type ProductionBatch } from '../../../stores/materialFlowStore';
import {
  BENCH_TEST_MINUTES,
  stepLabBench,
  useQCLabStore,
  type ContaminationAlert,
} from '../../../stores/qcLabStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import { BatchGenealogySection } from './OverviewPanel';

const batch = (
  id: string,
  disposition: ProductionBatch['disposition'] = 'released'
): ProductionBatch => ({
  id,
  disposition,
  packerId: 'packer-1',
  materialType: 'flour',
  producedKg: 50,
  availableKg: 50,
  simulationTime: 1,
  sourceContributions: [],
  dispositionReason: null,
  qcTestIds: [],
  dispatchManifestIds: [],
  sealed: true,
});

const alert = (batchId: string): ContaminationAlert => ({
  id: `alert-${batchId}`,
  type: 'contamination',
  severity: 'medium',
  timestamp: new Date(0),
  sourceLotIds: [],
  batchIds: [batchId],
  controlNote: 'Quality investigation',
  resolved: false,
  resolution: null,
  resolvedAt: null,
});

/** Run the bench for one whole test: a press only asks for it. */
const runBench = () =>
  act(() =>
    stepLabBench(
      BENCH_TEST_MINUTES,
      shipmentOrdersFrom(useOperationsCampaignStore.getState().orders),
      () => false
    )
  );

const row = (id: string) => within(screen.getByText(id.toUpperCase()).closest('li')!);
const rowIds = () => screen.getAllByRole('listitem').map((item) => item.textContent?.split(',')[0]);

describe('Overview batch quality recovery', () => {
  const originalFlow = useMaterialFlowStore.getState();
  const originalQC = useQCLabStore.getState();

  beforeEach(() => {
    useMaterialFlowStore.setState({ productionBatches: [], sourceLots: new Map() });
    useQCLabStore.getState().resetQCLab();
  });

  afterEach(() => {
    cleanup();
    useMaterialFlowStore.setState(originalFlow, true);
    useQCLabStore.setState(originalQC, true);
  });

  it('keeps old held batches and investigations ahead of recent output after live production', () => {
    useMaterialFlowStore.setState({
      productionBatches: [batch('old-held', 'hold'), batch('old-alert'), batch('recent-1')],
    });
    useQCLabStore.setState((state) => ({
      qcLab: { ...state.qcLab, contaminationAlerts: [alert('old-alert')] },
    }));
    render(<BatchGenealogySection />);

    act(() => {
      useMaterialFlowStore.setState((state) => ({
        productionBatches: [
          ...state.productionBatches,
          ...[2, 3, 4, 5, 6].map((index) => batch(`recent-${index}`)),
        ],
      }));
    });

    expect(row('old-held').getByRole('button', { name: /^Retest and release/ })).toBeEnabled();
    expect(row('old-held').getByRole('button', { name: 'Recall batch' })).toBeEnabled();
    expect(row('old-alert').getByRole('status')).toHaveTextContent('Investigation active');
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(rowIds()[0]).toContain('OLD-ALERT');
    expect(rowIds()[1]).toContain('OLD-HELD');
    expect(screen.queryByText('RECENT-2')).not.toBeInTheDocument();
    fireEvent.click(row('old-held').getByRole('button', { name: 'Trace batch' }));
    expect(screen.getByRole('region', { name: 'Trace for old-held' })).toBeInTheDocument();
    fireEvent.click(row('old-held').getByRole('button', { name: /^Retest and release/ }));
    runBench();
    expect(useMaterialFlowStore.getState().productionBatches[0].disposition).toBe('released');
  });

  it('reacts to alert creation and resolution without new production', () => {
    useMaterialFlowStore.setState({
      productionBatches: [batch('old'), ...[1, 2, 3, 4].map((index) => batch(`recent-${index}`))],
    });
    render(<BatchGenealogySection />);
    expect(screen.queryByText('OLD')).not.toBeInTheDocument();

    act(() => {
      useQCLabStore.setState((state) => ({
        qcLab: { ...state.qcLab, contaminationAlerts: [alert('old')] },
      }));
    });
    expect(row('old').getByRole('status')).toHaveTextContent('Investigation active');
    expect(screen.getAllByRole('listitem')).toHaveLength(5);

    act(() => {
      useQCLabStore.setState((state) => ({
        qcLab: {
          ...state.qcLab,
          contaminationAlerts: [{ ...alert('old'), resolved: true, resolution: 'released' }],
        },
      }));
    });
    expect(screen.queryByText('OLD')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('retains every held batch without duplicating recent actionable batches', () => {
    useMaterialFlowStore.setState({
      productionBatches: [
        ...[1, 2, 3, 4, 5, 6].map((index) => batch(`held-${index}`, 'hold')),
        batch('recent'),
      ],
    });
    render(<BatchGenealogySection />);

    expect(screen.getAllByRole('button', { name: /^Retest and release/ })).toHaveLength(6);
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.getAllByText('HELD-6')).toHaveLength(1);
  });

  it('bounds resolved release history to the latest four batches', () => {
    useMaterialFlowStore.setState({
      productionBatches: [1, 2, 3, 4, 5, 6].map((index) => batch(`released-${index}`)),
    });
    render(<BatchGenealogySection />);

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByText('RELEASED-2')).not.toBeInTheDocument();
    expect(rowIds()[0]).toContain('RELEASED-6');
  });

  it('preserves terminal dispositions and never offers their retest or release controls', () => {
    useMaterialFlowStore.setState({
      productionBatches: [batch('recalled', 'recalled'), batch('shipped', 'shipped')],
    });
    useQCLabStore.setState((state) => ({
      qcLab: { ...state.qcLab, contaminationAlerts: [alert('recalled')] },
    }));
    render(<BatchGenealogySection />);

    for (const id of ['recalled', 'shipped']) {
      expect(row(id).getByRole('button', { name: 'Trace batch' })).toBeEnabled();
      expect(
        row(id).queryByRole('button', { name: /^Retest and release/ })
      ).not.toBeInTheDocument();
      expect(row(id).queryByRole('button', { name: /^Test batch/ })).not.toBeInTheDocument();
      expect(row(id).queryByRole('button', { name: 'Place hold' })).not.toBeInTheDocument();
    }
    expect(useMaterialFlowStore.getState().productionBatches[0].disposition).toBe('recalled');
  });
  it('asks before a recall, names the mass written off, and keeps the recalled batch listed', () => {
    useMaterialFlowStore.setState({
      productionBatches: [
        batch('suspect', 'hold'),
        ...[1, 2, 3, 4].map((i) => batch(`recent-${i}`)),
      ],
    });
    useQCLabStore.setState((state) => ({
      qcLab: { ...state.qcLab, contaminationAlerts: [alert('suspect')] },
    }));
    render(<BatchGenealogySection />);

    fireEvent.click(row('suspect').getByRole('button', { name: 'Recall batch' }));
    // The first click only asks; nothing is recalled yet.
    expect(useMaterialFlowStore.getState().productionBatches[0].disposition).toBe('hold');
    expect(row('suspect').getByRole('alert')).toHaveTextContent(/50\.0 kg/);
    expect(row('suspect').getByRole('alert')).toHaveTextContent(/cannot be undone/i);
    fireEvent.click(row('suspect').getByRole('button', { name: 'Confirm recall' }));
    expect(useMaterialFlowStore.getState().productionBatches[0].disposition).toBe('recalled');

    act(() => {
      useMaterialFlowStore.setState((state) => ({
        productionBatches: [
          ...state.productionBatches,
          ...[5, 6, 7, 8].map((index) => batch(`recent-${index}`)),
        ],
      }));
    });
    expect(screen.getByText('SUSPECT')).toBeInTheDocument();
  });

  it.each([
    [99, 'A'],
    [88, 'B'],
    [undefined, 'A'],
  ] as const)('grades a lab test from the batch made at quality %s as %s', (score, grade) => {
    useMaterialFlowStore.setState({
      productionBatches: [{ ...batch('lot'), qualityScore: score }],
    });
    render(<BatchGenealogySection />);
    fireEvent.click(row('lot').getByRole('button', { name: /^Test batch/ }));
    runBench();
    expect(useQCLabStore.getState().qcLab.testHistory.at(-1)?.grade).toBe(grade);
  });

  it('lets a recall be cancelled', () => {
    useMaterialFlowStore.setState({ productionBatches: [batch('suspect', 'hold')] });
    render(<BatchGenealogySection />);
    fireEvent.click(row('suspect').getByRole('button', { name: 'Recall batch' }));
    fireEvent.click(row('suspect').getByRole('button', { name: 'Cancel' }));
    expect(row('suspect').queryByRole('alert')).not.toBeInTheDocument();
    expect(useMaterialFlowStore.getState().productionBatches[0].disposition).toBe('hold');
  });
});
