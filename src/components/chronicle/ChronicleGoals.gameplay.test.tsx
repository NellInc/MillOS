import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import {
  closeShift,
  createInitialState,
  currentScore,
  signCharter,
  type ChronicleState,
} from '../../chronicle/engine';
import { pinEvidence } from '../../chronicle/__tests__/chronicleRun';
import { trialFor } from '../../chronicle/schedule';
import { qcTestKeys, useChronicleStore } from '../../stores/chronicleStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  BENCH_CONTROL_SOURCE,
  OPERATOR_CONTROL_SOURCE,
  useQCLabStore,
} from '../../stores/qcLabStore';
import { BatchGenealogySection } from '../ui-new/panels/OverviewPanel';
import { ChronicleOverview } from './ChronicleOverview';
import { ScoreTab } from './ScoreTab';

function during(id: 'inspection' | 'wet_harvest'): ChronicleState {
  let state = signCharter(createInitialState(), { ...DEFAULT_CHARTER, length: 'short' }, 7, {
    reportId: null,
    qcTestIds: [],
    challengeIds: [],
    orders: [],
  }).state;
  const start = trialFor(state.charter, id).startShift;
  for (let i = 0; i < start; i++) state = closeShift(state, pinEvidence(7, i, 3000), []).state;
  return state;
}

beforeEach(() => {
  useQCLabStore.getState().resetQCLab();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
});
afterEach(cleanup);

function lab(controlSource: string, passed: boolean) {
  useQCLabStore.getState().completeQCTest({
    machineId: 'packer-0',
    grade: passed ? 'A' : 'FAIL',
    passed,
    controlSource,
    moistureContent: 13,
    proteinLevel: 12,
    ashContent: 0.5,
    particleSize: 120,
  });
}

it('takes the player to a released Test batch control and leaves the test to them', async () => {
  const state = during('inspection');
  const ui = render(<ChronicleOverview state={state} />);
  expect(screen.getByText(/Check back when the bench/)).toBeInTheDocument();
  act(() => useMaterialFlowStore.getState().tickMaterialFlow(4, 1));
  const jump = screen.getByRole('button', { name: /Overview · Test batch/ });
  fireEvent.click(jump);
  ui.rerender(<BatchGenealogySection />);
  await waitFor(() => expect(document.activeElement).toHaveAttribute('data-inspection-test'));
  expect(useQCLabStore.getState().qcLab.testHistory).toHaveLength(0);
});

it('keeps a requested pass distinct from failures, then retires it across a saved close', () => {
  const state = during('inspection');
  lab(BENCH_CONTROL_SOURCE, true);
  lab('agent', true);
  lab(OPERATOR_CONTROL_SOURCE, false);
  const ui = render(<ChronicleOverview state={state} />);
  expect(screen.getByText(/You still need a QC pass/)).toBeInTheDocument();
  act(() => {
    useOperationsCampaignStore.getState().triggerIncident('bearing_overheat');
  });
  expect(screen.getByText(/Resolve all high and critical/)).toBeInTheDocument();
  act(() => useOperationsCampaignStore.getState().resetCampaign());
  expect(screen.getByText(/No high or critical/)).toBeInTheDocument();
  act(() => lab(OPERATOR_CONTROL_SOURCE, true));
  expect(screen.getByText(/Your requested QC test passed/)).toBeInTheDocument();
  act(() => {
    useOperationsCampaignStore.setState((s) => ({
      shiftMetrics: { ...s.shiftMetrics, qualityFailureKg: 1 },
    }));
    const saved = JSON.stringify(useQCLabStore.getState().qcLab);
    useQCLabStore.setState({ qcLab: JSON.parse(saved) });
  });
  expect(screen.getByText(/Your requested QC test passed/)).toBeInTheDocument();
  expect(screen.getByText(/will break the streak/)).toBeInTheDocument();
  const evidence = pinEvidence(7, state.shift, 3000);
  evidence.report.metrics.qualityFailureKg = 1;
  evidence.qcTests = qcTestKeys();
  const next = closeShift(state, evidence, []).state;
  expect(next.trials.find((t) => t.id === 'inspection')?.brokenAt?.causes).toEqual(['quality']);
  const store = useChronicleStore.getState();
  const restored = useChronicleStore.persist.getOptions().merge!(
    JSON.parse(JSON.stringify({ chronicle: next })),
    store
  );
  act(() => useOperationsCampaignStore.getState().resetCampaign());
  ui.rerender(<ChronicleOverview state={restored.chronicle} />);
  expect(screen.getByText(/You still need a QC pass/)).toBeInTheDocument();
});

it.each(['meters', 'dry-first'] as const)(
  'records a wet-year Riverside promise with %s, without changing score',
  (route) => {
    const state = during('wet_harvest');
    expect(state.crop?.kind).toBe('wet');
    if (route === 'meters')
      state.improvements = [
        {
          id: 'moisture-meters',
          phase: 'installed',
          contractorId: null,
          startedShift: 0,
          completesShift: 2,
          paidFund: 110,
          effectScale: 1,
          initiatedBy: 'player',
        },
      ];
    else state.crop = { ...state.crop!, temper: { inForce: 'dry-first', schedule: [] } };
    const evidence = pinEvidence(7, state.shift, 3000);
    const order = {
      ...useOperationsCampaignStore.getState().orders[0],
      status: 'fulfilled' as const,
      completedAtMinute: evidence.report.endedAtMinute,
      dueAtMinute: evidence.report.endedAtMinute,
      shippedKg: 6000,
    };
    const kept = closeShift(state, { ...evidence, orders: [order] }, []).state;
    expect(kept.wetPromise).toEqual({ shift: state.shift + 1, route, kg: 6000 });
    expect(currentScore(kept)).toEqual(currentScore({ ...kept, wetPromise: undefined }));
    const late = closeShift(
      state,
      { ...evidence, orders: [{ ...order, dueAtMinute: 1 }] },
      []
    ).state;
    expect(late.wetPromise).toBeUndefined();
  }
);

it('offers one bronze as a replay route and preserves a completed 40', () => {
  const state = during('inspection');
  const finalScore = { ...currentScore(state), total: 40, challenges: 0 };
  render(<ScoreTab state={{ ...state, status: 'ended', finalScore }} />);
  expect(screen.getByText(/same run to 41/)).toBeInTheDocument();
  expect(screen.getByText('40')).toBeInTheDocument();
});
