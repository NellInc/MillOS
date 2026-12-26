import { beforeEach, describe, expect, it } from 'vitest';
import { actOnMetIncidents } from '../incidentRuntime';
import {
  getDispatchQualityStatus,
  bindLotHeldBatches,
  stepLabBench,
  BENCH_TEST_MINUTES,
  useQCLabStore,
} from '../../stores/qcLabStore';
import { useMaterialFlowStore, type ProductionBatch } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';

/*
 * "Test first" on a contaminated lot chose the incident's shares and did
 * nothing else: every truck waited until the player found Retest on each batch
 * the notice held. Working if the answer sends those batches to the bench, and
 * trucks may load once the last one passes.
 */

const batch = (id: string, over: Partial<ProductionBatch> = {}): ProductionBatch => ({
  id,
  packerId: 'packer-0',
  materialType: 'flour',
  producedKg: 900,
  availableKg: 900,
  simulationTime: 0,
  sourceContributions: [{ lotId: 'lot-1', amount: 900, path: [] }],
  disposition: 'released',
  dispositionReason: null,
  qcTestIds: [],
  dispatchManifestIds: [],
  sealed: true,
  awaitingTest: false,
  qualityScore: 96,
  ...over,
});

const lab = () => useQCLabStore.getState();
const flow = () => useMaterialFlowStore.getState();
const campaign = () => useOperationsCampaignStore.getState();
const dispatch = () => getDispatchQualityStatus(lab().qcLab, flow().productionBatches);
const packing = () => false;

/** The Chronicle's incident, answered and met on its own route. */
function meet(response: string): string {
  const incident = campaign().triggerIncident('supplier_contamination');
  if (!incident) throw new Error('no incident raised');
  campaign().markIncidentEffectApplied(incident.id);
  expect(campaign().respondToIncident(incident.id, response, 'operator', false)).toBe(true);
  campaign().acknowledgeIncident(incident.id, 'operator');
  campaign().mitigateIncident(incident.id, 'operator');
  return incident.id;
}

const notice = (batchIds: string[]) =>
  lab().triggerContaminationAlert({
    type: 'supplier_notification',
    severity: 'high',
    sourceLotIds: ['lot-1'],
    batchIds,
    controlSource: 'Operations campaign controller',
  });

/** The bench, a minute at a time, with the incident's own step before each. */
function run(minutes: number) {
  for (let minute = 0; minute < minutes; minute += 1) {
    bindLotHeldBatches();
    actOnMetIncidents(null);
    stepLabBench(1, [], packing);
  }
}

describe('"Test first" on a contaminated lot', () => {
  beforeEach(() => {
    lab().resetQCLab();
    flow().resetMaterialFlow();
    campaign().resetCampaign();
    campaign().initializeCampaign();
  });

  it('retests every batch the notice holds, and the last pass lets trucks load', () => {
    useMaterialFlowStore.setState({ productionBatches: [batch('b-1'), batch('b-2')] });
    notice(['b-1', 'b-2']);
    const id = meet('test-first');
    expect(dispatch()).toEqual({ released: false, reason: 'unresolved_contamination' });

    run(BENCH_TEST_MINUTES);
    expect(lab().qcLab.testHistory.map((test) => [test.batchId, test.testType])).toEqual([
      ['b-1', 'retest'],
    ]);
    expect(dispatch().released).toBe(false);

    run(BENCH_TEST_MINUTES + 1);
    expect(flow().productionBatches.map((held) => held.disposition)).toEqual([
      'released',
      'released',
    ]);
    expect(dispatch()).toEqual({ released: true, reason: null });
    // Asked for once: the answer is done with, and nothing more is queued.
    expect(campaign().incidents.find((incident) => incident.id === id)?.responseActed).toBe(true);
    run(BENCH_TEST_MINUTES * 2);
    expect(lab().qcLab.testHistory).toHaveLength(2);
  });

  it('asks for a batch packed later when the notice held no flour yet', () => {
    useMaterialFlowStore.setState({ productionBatches: [] });
    notice([]);
    const id = meet('test-first');
    run(3);
    expect(campaign().incidents.find((incident) => incident.id === id)?.responseActed).not.toBe(
      true
    );

    // The incident is over before the first flour of the notified grain is packed.
    campaign().resolveIncident(id, 'controller');
    useMaterialFlowStore.setState({
      productionBatches: [batch('b-3', { disposition: 'hold' })],
    });
    run(BENCH_TEST_MINUTES + 1);
    expect(flow().productionBatches[0].disposition).toBe('released');
    expect(dispatch()).toEqual({ released: true, reason: null });
  });

  it('keeps a batch that fails its retest on hold, tested once', () => {
    useMaterialFlowStore.setState({ productionBatches: [batch('b-4', { qualityScore: 60 })] });
    notice(['b-4']);
    meet('test-first');
    run(BENCH_TEST_MINUTES * 3);
    expect(lab().qcLab.testHistory).toHaveLength(1);
    expect(flow().productionBatches[0].disposition).toBe('hold');
    expect(dispatch().released).toBe(false);
  });
});
