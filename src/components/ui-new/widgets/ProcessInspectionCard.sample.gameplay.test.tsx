import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import {
  REQUIRED_REPLAY_PARTICIPANTS,
  registerReplayParticipant,
} from '../../../simulation/workplaceReplayRuntime';
import {
  useMaterialFlowStore as flow,
  type ProductionBatch,
} from '../../../stores/materialFlowStore';
import { useOperationsCampaignStore as campaign } from '../../../stores/operationsCampaignStore';
import { useProcessInspectionStore as lessons } from '../../../stores/processInspectionStore';
import {
  BENCH_TEST_MINUTES,
  prioritiseBenchTest,
  stepLabBench,
  useQCLabStore as lab,
} from '../../../stores/qcLabStore';
import {
  capturePhysicalSession,
  encodePhysicalSession,
  decodePhysicalSession,
} from '../../../utils/physicalSession';
import { WalkInspectionCard } from './ProcessInspectionCard';

const subject = { id: 'packer-1', kind: 'packer' as const, name: 'Line 2' };
const batch = (id: string, packerId: string): ProductionBatch => ({
  id,
  packerId,
  disposition: 'released',
  dispositionReason: null,
  materialType: 'flour',
  producedKg: 750,
  availableKg: 750,
  simulationTime: 1,
  sourceContributions: [],
  qcTestIds: [],
  dispatchManifestIds: [],
  sealed: false,
  qualityScore: 93,
  awaitingTest: true,
});
let release: () => void;
beforeEach(() => {
  campaign.getState().resetCampaign();
  lab.getState().resetQCLab();
  flow.getState().resetMaterialFlow();
  release = lessons.getState().register(subject);
  lessons.getState().start(subject.id, 'walk');
});
afterEach(() => {
  cleanup();
  release();
  setLocale('en');
});

it('moves only the inspected batch up the saved queue, then waits for a real assay against the order', () => {
  const other = batch('batch-00001', 'packer-0');
  const here = batch('batch-00002', subject.id);
  flow.setState({ productionBatches: [other, here] });
  prioritiseBenchTest(other.id);
  render(<WalkInspectionCard subject={subject} />);
  expect(screen.getByText('Stamp 93.0 · order-001 needs 95.0')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Test before batch-00001' }));
  expect(screen.getByText('Next on the lab bench')).toBeVisible();
  expect(lab.getState().qcLab.testHistory).toHaveLength(0);
  const owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
  );
  try {
    const saved = decodePhysicalSession(encodePhysicalSession(capturePhysicalSession()));
    expect(saved.quality.qcLab.benchFirst).toBe(here.id);
    act(() => {
      lab.getState().resetQCLab();
      lab.setState(saved.quality);
    });
  } finally {
    owners.forEach((dispose) => dispose());
  }
  const half = () =>
    act(() =>
      stepLabBench(
        BENCH_TEST_MINUTES / 2,
        shipmentOrdersFrom(campaign.getState().orders),
        () => true
      )
    );
  half();
  expect(screen.getByText('On the bench: 3 min left')).toBeVisible();
  expect(flow.getState().productionBatches.map((b) => b.sealed)).toEqual([false, true]);
  half();
  expect(screen.getByText('Below grade for order-001')).toBeVisible();
  expect(lab.getState().qcLab.testHistory[0]).toMatchObject({ batchId: here.id, passed: false });
  act(() => setLocale('pt-BR'));
  expect(screen.getByText('Abaixo do padrão de order-001')).toBeVisible();
});

it('never offers held stock or stock on another line', () => {
  flow.setState({
    productionBatches: [
      batch('batch-00001', 'packer-0'),
      { ...batch('batch-00002', subject.id), disposition: 'hold' },
    ],
  });
  render(<WalkInspectionCard subject={subject} />);
  expect(screen.queryByRole('button', { name: 'Test this batch next' })).toBeNull();
  expect(lab.getState().qcLab.benchFirst).toBeFalsy();
});
