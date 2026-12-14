/**
 * Material Flow Store Tests
 *
 * Tests for the mill material-flow network: machine processing tick,
 * conveyor transit, grain deliveries, buffer capacity limits, and
 * jam/back-pressure recovery.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { harvestSource } from '../../simulation/farmHarvest';
import {
  cloneMaterialFlowData,
  createMaterialFlowStore,
  getSpoutTransfer,
  useMaterialFlowStore,
} from '../materialFlowStore';

describe('material through the inspection glasses', () => {
  const lane = (store: ReturnType<typeof createMaterialFlowStore>) =>
    store.getState().network.segments.find((s) => s.id === 'conv-silo-0-rm-101')!;

  it('reads the tick at each end, never a saved pulse or another plant, and clears on a stop', () => {
    const plant = createMaterialFlowStore(),
      other = createMaterialFlowStore();
    plant.getState().tickMaterialFlow(0.5, 1);
    other.getState().tickMaterialFlow(0.5, 1);
    expect(getSpoutTransfer(lane(plant))).toEqual({ sentKg: 20, acceptedKg: 0, seconds: 0.5 });
    const saved = cloneMaterialFlowData(plant.getState());
    const restored = createMaterialFlowStore(saved);
    expect(lane(restored).currentLoad).toBe(20);
    expect(getSpoutTransfer(lane(restored))).toBeUndefined();
    plant.getState().tickMaterialFlow(0.5, 0);
    expect(getSpoutTransfer(lane(plant))).toBeUndefined();
    expect(getSpoutTransfer(lane(other))?.sentKg).toBe(20);
    expect(cloneMaterialFlowData(restored.getState())).toEqual(saved);

    plant.getState().tickMaterialFlow(0.5, 1);
    expect(getSpoutTransfer(lane(plant))?.sentKg).toBe(20);
    plant.getState().resetMaterialFlow();
    expect(getSpoutTransfer(lane(plant))).toBeUndefined();
  });

  it('totals partial arrivals, ignores repeated rejections and counts the last accepted parcel even at zero load', () => {
    const plant = createMaterialFlowStore();
    const hopper = plant.getState().machineBuffers.get('rm-101')!;
    hopper.isProcessing = false;
    hopper.inputCapacity = 526;
    const segment = lane(plant);
    segment.inTransit = [20, 20].map((amount) => ({
      amount,
      arrivalTime: 0.5,
      type: 'wheat_grain',
    }));
    segment.currentLoad = 40;
    const tick = () =>
      plant.getState().tickMaterialFlow(1, 1, undefined, undefined, { planFeed: true });
    tick();
    expect(getSpoutTransfer(lane(plant))).toEqual({ sentKg: 0, acceptedKg: 26, seconds: 1 });
    expect(lane(plant).currentLoad).toBe(14);
    tick();
    tick();
    expect(lane(plant).currentLoad).toBe(14);
    expect(getSpoutTransfer(lane(plant))).toBeUndefined();
    plant.getState().syncMachineProcessing([{ id: 'rm-101', status: 'running' }]);
    tick();
    expect(lane(plant).currentLoad).toBe(0);
    expect(getSpoutTransfer(lane(plant))?.acceptedKg).toBe(14);
    tick();
    expect(getSpoutTransfer(lane(plant))).toBeUndefined();
  });
});

describe('MaterialFlowStore', () => {
  beforeEach(() => {
    useMaterialFlowStore.getState().resetMaterialFlow();
  });

  it('credits only one actual wheat receipt per Millbrook cut, including after restore', () => {
    const receive = useMaterialFlowStore.getState().receiveGrainDelivery;
    const localHarvest = harvestSource({ day: 0, hour: 10 });
    expect(harvestSource({ day: 0, hour: 1 })).toBeUndefined();
    expect(localHarvest).toBe('Millbrook Farm · H00005');
    const wheat = { localHarvest, materialType: 'wheat_grain' as const };
    expect(receive(0, wheat)).toBe(0);
    expect(receive(75, { localHarvest, materialType: 'corn_grain' })).toBe(75);
    expect(receive(125, wheat)).toBe(125);
    useMaterialFlowStore.setState(cloneMaterialFlowData(useMaterialFlowStore.getState()));
    expect(receive(50, wheat)).toBe(50);
    const flow = useMaterialFlowStore.getState();
    const local = Array.from(flow.sourceLots.values()).filter(
      (lot) => lot.supplier === localHarvest
    );
    expect(local).toHaveLength(1);
    expect(local[0]).toMatchObject({ receivedKg: 125, materialType: 'wheat_grain' });
    expect(flow.receivedKg).toBe(250);
  });

  describe('Initial State', () => {
    it('keeps one physical identity per run and changes it when deterministic counters reset', () => {
      const first = useMaterialFlowStore.getState().sessionId;
      expect(typeof first).toBe('string');
      expect(first.length).toBeGreaterThan(10);
      useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);
      expect(useMaterialFlowStore.getState().sessionId).toBe(first);
      useMaterialFlowStore.getState().resetMaterialFlow();
      expect(useMaterialFlowStore.getState().sessionId).not.toBe(first);
      expect(useMaterialFlowStore.getState().batchSequence).toBe(0);
    });

    it('should initialize silos with 20 tons of grain each', () => {
      const { getTotalOutputBuffer } = useMaterialFlowStore.getState();
      expect(getTotalOutputBuffer('silo-0')).toBe(20000);
      expect(getTotalOutputBuffer('silo-4')).toBe(20000);
    });

    it('should alternate wheat/corn across silo indices', () => {
      const { getMachineBuffer } = useMaterialFlowStore.getState();
      expect(getMachineBuffer('silo-0')?.outputBuffer[0].type).toBe('wheat_grain');
      expect(getMachineBuffer('silo-1')?.outputBuffer[0].type).toBe('corn_grain');
    });

    it('should start with zero cumulative stats', () => {
      const state = useMaterialFlowStore.getState();
      expect(state.totalMaterialProcessed).toBe(0);
      expect(state.totalFlourProduced).toBe(0);
      expect(state.simulationTime).toBe(0);
      expect(state.initialInventoryKg).toBe(103500);
      expect(state.receivedKg).toBe(0);
      expect(state.wasteKg).toBe(0);
      expect(state.shippedKg).toBe(0);
      expect(state.manifests).toEqual([]);
    });

    it('should create one unique physical segment per network connection', () => {
      const segmentIds = useMaterialFlowStore.getState().network.segments.map(({ id }) => id);
      expect(new Set(segmentIds).size).toBe(segmentIds.length);
    });

    it('should route both flour and semolina through every finished-goods lane', () => {
      const segments = useMaterialFlowStore.getState().network.segments;
      expect(
        segments.some(
          (segment) =>
            segment.fromMachineId === 'rm-101' &&
            segment.toMachineId === 'sifter-a' &&
            segment.fromOutputType === 'semolina'
        )
      ).toBe(true);
      expect(
        segments.some(
          (segment) =>
            segment.fromMachineId === 'sifter-a' &&
            segment.toMachineId === 'packer-0' &&
            segment.fromOutputType === 'semolina'
        )
      ).toBe(true);
    });
  });

  describe('tickMaterialFlow', () => {
    it('should be a no-op when production speed is 0', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(1, 0);

      const state = useMaterialFlowStore.getState();
      expect(state.simulationTime).toBe(0);
      expect(state.totalMaterialProcessed).toBe(0);
    });

    it('should report zero live flow while production is paused', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(1, 1);
      expect(useMaterialFlowStore.getState().currentFlowRate).toBeGreaterThan(0);
      expect(useMaterialFlowStore.getState().currentPackerFlowRate).toBeGreaterThan(0);

      const simulationTime = useMaterialFlowStore.getState().simulationTime;
      tickMaterialFlow(1, 0);

      const paused = useMaterialFlowStore.getState();
      expect(paused.simulationTime).toBe(simulationTime);
      expect(paused.currentFlowRate).toBe(0);
      expect(paused.currentPackerFlowRate).toBe(0);
    });

    it('should be a no-op for non-positive delta', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(0, 1);
      tickMaterialFlow(-1, 1);

      expect(useMaterialFlowStore.getState().simulationTime).toBe(0);
    });

    it('should advance simulation time by delta * productionSpeed', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(1, 2);
      expect(useMaterialFlowStore.getState().simulationTime).toBe(2);
    });

    it('should convert mill input grain into flour/bran/middlings at extraction ratios', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      // rm-101 starts with 500kg wheat, processingRate 50 kg/s
      tickMaterialFlow(1, 1);

      const rm = useMaterialFlowStore.getState().getMachineBuffer('rm-101');
      const wheat = rm?.inputBuffer.find((m) => m.type === 'wheat_grain');
      expect(wheat?.amount).toBeCloseTo(450, 5); // 500 - 50 processed

      const flour = rm?.outputBuffer.find((m) => m.type === 'flour');
      const bran = rm?.outputBuffer.find((m) => m.type === 'bran');
      const middlings = rm?.outputBuffer.find((m) => m.type === 'middlings');
      // 50kg processed: 72% flour, 18% bran, 10% middlings (before conveyor pickup)
      // The mill->sifter conveyor may already have pulled flour, so check totals:
      const flourOnBelt = useMaterialFlowStore
        .getState()
        .network.segments.find((s) => s.id === 'conv-rm-101-sifter-a')?.currentLoad;
      expect((flour?.amount ?? 0) + (flourOnBelt ?? 0)).toBeCloseTo(36, 5);
      expect(bran?.amount).toBeCloseTo(9, 5);
      expect(middlings?.amount).toBeCloseTo(5, 5);
    });

    it('should track packer flow rate separately from total flow rate', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(1, 1);

      const state = useMaterialFlowStore.getState();
      // 3 packers each process 25 kg/s from their 200kg starting hoppers
      expect(state.currentPackerFlowRate).toBeCloseTo(75, 5);
      // Total flow includes mills + sifters + packers, so is strictly larger
      expect(state.currentFlowRate).toBeGreaterThan(state.currentPackerFlowRate);
    });

    it('should accumulate flour production from plansifters', () => {
      const { tickMaterialFlow } = useMaterialFlowStore.getState();
      tickMaterialFlow(1, 1);

      // 3 sifters process 80 kg/s each at 95% flour pass-through = 228 kg
      expect(useMaterialFlowStore.getState().totalFlourProduced).toBeCloseTo(228, 5);
      // The remaining 5% is explicitly accounted for as dust extraction waste.
      expect(useMaterialFlowStore.getState().wasteKg).toBeCloseTo(12, 5);
    });

    it('admits only the remaining order mass, including typed work already in the line', () => {
      const plan = {
        sourceMaterial: 'wheat_grain',
        finishedMaterial: 'flour',
        remainingFinishedKg: 6000,
      } as const;
      const silosBefore = [...useMaterialFlowStore.getState().machineBuffers.values()]
        .filter((b) => b.machineType === 'silo')
        .reduce((sum, b) => sum + b.outputBuffer.reduce((s, m) => s + m.amount, 0), 0);
      for (let tick = 0; tick < 240; tick++)
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1, plan);
      const state = useMaterialFlowStore.getState();
      const packed = state.productionBatches.reduce((sum, b) => sum + b.availableKg, 0);
      expect(packed).toBeCloseTo(6000, 6);
      const silosAfter = [...state.machineBuffers.values()]
        .filter((b) => b.machineType === 'silo')
        .reduce((sum, b) => sum + b.outputBuffer.reduce((s, m) => s + m.amount, 0), 0);
      // 2,000 kg opening wheat, 900 kg opening sift feed and 600 kg packer feed
      // contribute 2,823 kg. New grain yields 72% then 95%, never a 1:1 estimate.
      expect(silosBefore - silosAfter).toBeCloseTo((6000 - 2823) / (0.72 * 0.95), 6);
      expect(state.getMaterialBalance().errorKg).toBeCloseTo(0, 6);
      expect(state.getGenealogyBalance().errorKg).toBeCloseTo(0, 6);
      const inventory = state.getMaterialBalance();
      state.tickMaterialFlow(0.5, 1, { ...plan, remainingFinishedKg: 0 });
      const after = useMaterialFlowStore.getState().getMaterialBalance();
      for (const key of Object.keys(inventory) as (keyof typeof inventory)[]) {
        expect(after[key]).toBeCloseTo(inventory[key], 6);
      }
    });

    it('budgets the actual conversion loss while draining unrelated opening grist', () => {
      const flow = useMaterialFlowStore.getState();
      for (const buffer of flow.machineBuffers.values()) {
        if (buffer.machineType === 'plansifter') {
          const conversion = buffer.conversionRatios.find((c) => c.inputType === 'semolina')!;
          conversion.outputs[0].ratio = 0.8;
        }
      }
      const plan = {
        sourceMaterial: 'corn_grain',
        finishedMaterial: 'semolina',
        remainingFinishedKg: 1000,
      } as const;
      const sourceBefore =
        flow.getTotalOutputBuffer('silo-1') + flow.getTotalOutputBuffer('silo-3');
      for (let tick = 0; tick < 160; tick++) flow.tickMaterialFlow(0.5, 1, plan);
      const state = useMaterialFlowStore.getState();
      const packed = (type: 'flour' | 'semolina') =>
        state.productionBatches
          .filter((b) => b.materialType === type)
          .reduce((sum, b) => sum + b.availableKg, 0);
      expect(packed('semolina')).toBeCloseTo(1000, 6);
      expect(packed('flour')).toBeCloseTo(2823, 6);
      expect(
        sourceBefore - state.getTotalOutputBuffer('silo-1') - state.getTotalOutputBuffer('silo-3')
      ).toBeCloseTo(1000 / (0.65 * 0.8), 6);
      expect(state.getMaterialBalance().errorKg).toBeCloseTo(0, 6);
      expect(state.getGenealogyBalance().errorKg).toBeCloseTo(0, 6);
    });

    it('should select recipe feed while finishing already-processed material', () => {
      const plan = { sourceMaterial: 'corn_grain', finishedMaterial: 'semolina' } as const;
      for (let index = 0; index < 40; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(1, 1, plan);
      }

      const state = useMaterialFlowStore.getState();
      expect(
        state.productionBatches.some(
          (batch) => batch.materialType === 'semolina' && batch.producedKg > 0
        )
      ).toBe(true);
      expect(
        state.productionBatches.some(
          (batch) => batch.materialType === 'flour' && batch.producedKg > 0
        )
      ).toBe(true);
      expect(
        state.network.segments
          .filter((segment) => segment.fromOutputType === 'wheat_grain')
          .every((segment) => segment.currentLoad === 0 && segment.inTransit.length === 0)
      ).toBe(true);
      // Grain already admitted to roller hoppers must finish too; retaining it
      // can fill the entire hopper and prevent the next recipe's feed entering.
      expect(
        [...state.machineBuffers.values()]
          .filter((buffer) => buffer.machineType === 'roller_mill')
          .reduce(
            (sum, buffer) =>
              sum +
              buffer.inputBuffer
                .filter((material) => material.type === 'wheat_grain')
                .reduce((kg, material) => kg + material.amount, 0),
            0
          )
      ).toBeLessThan(0.001);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });

    it('prefers the requested product across every packer before using mixed fallback', () => {
      const plan = { sourceMaterial: 'corn_grain', finishedMaterial: 'semolina' } as const;
      const store = useMaterialFlowStore.getState();
      for (let index = 0; index < 40; index++) store.tickMaterialFlow(1, 1, plan);
      const state = useMaterialFlowStore.getState();
      const stock = [...state.machineBuffers.values()]
        .filter((buffer) => buffer.machineType === 'packer')
        .map(
          (buffer) =>
            buffer.outputBuffer.find((material) => material.type === 'semolina')?.amount ?? 0
        );
      expect(stock.filter((amount) => amount > 0).length).toBeGreaterThan(1);
      const amount = stock.reduce((sum, quantity) => sum + quantity, 0);
      expect(store.shipFinishedGoods(amount, 'semolina')).toBeCloseTo(amount, 6);
      expect(useMaterialFlowStore.getState().manifests.at(-1)?.materials).toEqual([
        { type: 'semolina', amount: expect.closeTo(amount, 6) },
      ]);
      expect(store.shipFinishedGoods(100, 'semolina')).toBe(100);
      expect(useMaterialFlowStore.getState().manifests.at(-1)?.materials).toEqual([
        { type: 'flour', amount: 100 },
      ]);
      expect(Math.abs(useMaterialFlowStore.getState().getMaterialBalance().errorKg)).toBeLessThan(
        0.001
      );
      expect(Math.abs(useMaterialFlowStore.getState().getGenealogyBalance().errorKg)).toBeLessThan(
        0.001
      );
    });

    it('should move material onto conveyors and deliver it after transit time', () => {
      const { tickMaterialFlow, getConveyorLoad, getMachineBuffer } =
        useMaterialFlowStore.getState();

      // rm-101 starts with only wheat; corn arrives via conv-silo-3-rm-101
      expect(
        getMachineBuffer('rm-101')?.inputBuffer.find((m) => m.type === 'corn_grain')
      ).toBeUndefined();

      tickMaterialFlow(1, 1);
      // Silo discharge is traveling at the geometry-derived duration.
      expect(getConveyorLoad('conv-silo-3-rm-101')).toBeGreaterThan(0);

      const segment = useMaterialFlowStore
        .getState()
        .network.segments.find(({ id }) => id === 'conv-silo-3-rm-101')!;
      tickMaterialFlow(segment.transitTime + 0.5, 1);

      const corn = useMaterialFlowStore
        .getState()
        .getMachineBuffer('rm-101')
        ?.inputBuffer.find((m) => m.type === 'corn_grain');
      expect(corn).toBeDefined();
      expect(corn!.amount).toBeGreaterThan(0);
    });

    it('should never exceed input capacity and should recover from a jam', () => {
      const { syncMachineProcessing } = useMaterialFlowStore.getState();

      // Jam packer-0: it stops processing but sifter-a keeps feeding it
      syncMachineProcessing([{ id: 'packer-0', status: 'idle' }]);

      for (let i = 0; i < 60; i++) {
        useMaterialFlowStore.getState().tickMaterialFlow(1, 1);
      }

      const state = useMaterialFlowStore.getState();
      const packer = state.getMachineBuffer('packer-0')!;
      const totalInput = state.getTotalInputBuffer('packer-0');
      const segment = state.network.segments.find((s) => s.id === 'conv-sifter-a-packer-0')!;

      // Buffer clamped at capacity; belt backed up but within its own capacity
      expect(totalInput).toBeLessThanOrEqual(packer.inputCapacity + 0.001);
      expect(totalInput).toBeGreaterThan(900); // Effectively full (capacity 1000)
      expect(segment.currentLoad).toBeGreaterThan(0);
      expect(segment.currentLoad).toBeLessThanOrEqual(segment.capacity + 0.001);
      // Jammed packer produced nothing while idle
      expect(state.getTotalOutputBuffer('packer-0')).toBe(0);

      // Un-jam: packer resumes processing and works through the backlog
      useMaterialFlowStore
        .getState()
        .syncMachineProcessing([{ id: 'packer-0', status: 'running' }]);
      for (let i = 0; i < 30; i++) {
        useMaterialFlowStore.getState().tickMaterialFlow(1, 1);
      }

      const after = useMaterialFlowStore.getState();
      // Packer output accumulates again (25 kg/s for 30s from a full hopper)
      expect(after.getTotalOutputBuffer('packer-0')).toBeGreaterThan(700);
      // Input still respects capacity while the belt keeps feeding it
      expect(after.getTotalInputBuffer('packer-0')).toBeLessThanOrEqual(
        after.getMachineBuffer('packer-0')!.inputCapacity + 0.001
      );
    });

    it.each([
      { delta: 1 / 60, speed: 0.25, ticks: 240 },
      { delta: 0.1, speed: 1, ticks: 120 },
      { delta: 0.5, speed: 2, ticks: 40 },
      { delta: 1, speed: 4, ticks: 20 },
    ])(
      'should conserve material across ticks at $speed times speed and $delta second steps',
      ({ delta, speed, ticks }) => {
        for (let index = 0; index < ticks; index += 1) {
          useMaterialFlowStore.getState().tickMaterialFlow(delta, speed);
          expect(
            Math.abs(useMaterialFlowStore.getState().getMaterialBalance().errorKg)
          ).toBeLessThan(0.001);
        }
      }
    );

    it('preserves sub-centigram inventory fragments instead of deleting mass', () => {
      const state = useMaterialFlowStore.getState();
      const machineBuffers = new Map(state.machineBuffers);
      const silo = state.getMachineBuffer('silo-0')!;
      const packer = state.getMachineBuffer('packer-0')!;
      const transferredKg = 0.005;
      const source = silo.outputBuffer[0].sourceContributions![0];

      machineBuffers.set('silo-0', {
        ...silo,
        outputBuffer: silo.outputBuffer.map((material, index) =>
          index === 0
            ? {
                ...material,
                amount: material.amount - transferredKg,
                sourceContributions: material.sourceContributions!.map(
                  (contribution, sourceIndex) =>
                    sourceIndex === 0
                      ? { ...contribution, amount: contribution.amount - transferredKg }
                      : { ...contribution }
                ),
              }
            : material
        ),
      });
      machineBuffers.set('packer-0', {
        ...packer,
        isProcessing: false,
        inputBuffer: [
          ...packer.inputBuffer,
          {
            type: 'wheat_grain',
            amount: transferredKg,
            sourceContributions: [
              { lotId: source.lotId, amount: transferredKg, path: ['silo-0', 'packer-0'] },
            ],
          },
        ],
      });
      useMaterialFlowStore.setState({ machineBuffers });

      useMaterialFlowStore.getState().tickMaterialFlow(1 / 60, 1);

      const after = useMaterialFlowStore.getState();
      expect(
        after
          .getMachineBuffer('packer-0')
          ?.inputBuffer.find((material) => material.type === 'wheat_grain')?.amount
      ).toBeCloseTo(transferredKg, 8);
      expect(Math.abs(after.getMaterialBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(after.getGenealogyBalance().errorKg)).toBeLessThan(0.001);
    });
  });

  describe('syncMachineProcessing', () => {
    it('should stop processing for idle/critical machines and resume for running/warning', () => {
      const { syncMachineProcessing, getMachineBuffer } = useMaterialFlowStore.getState();

      syncMachineProcessing([
        { id: 'rm-101', status: 'idle' },
        { id: 'rm-102', status: 'critical' },
        { id: 'rm-103', status: 'warning' },
      ]);

      expect(getMachineBuffer('rm-101')?.isProcessing).toBe(false);
      expect(getMachineBuffer('rm-102')?.isProcessing).toBe(false);
      expect(getMachineBuffer('rm-103')?.isProcessing).toBe(true);

      syncMachineProcessing([{ id: 'rm-101', status: 'running' }]);
      expect(useMaterialFlowStore.getState().getMachineBuffer('rm-101')?.isProcessing).toBe(true);
    });

    it('should ignore unknown machine ids', () => {
      const before = useMaterialFlowStore.getState().machineBuffers;
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'no-such', status: 'idle' }]);
      expect(useMaterialFlowStore.getState().machineBuffers).toBe(before); // No state change
    });

    it('should stop a stopped mill from consuming input on tick', () => {
      const { syncMachineProcessing, tickMaterialFlow, getTotalInputBuffer } =
        useMaterialFlowStore.getState();

      syncMachineProcessing([{ id: 'rm-101', status: 'idle' }]);
      const before = getTotalInputBuffer('rm-101');
      tickMaterialFlow(1, 1);

      // Input may only grow (upstream deliveries), never shrink via processing
      expect(useMaterialFlowStore.getState().getTotalInputBuffer('rm-101')).toBeGreaterThanOrEqual(
        before
      );
      const rm = useMaterialFlowStore.getState().getMachineBuffer('rm-101');
      expect(rm?.outputBuffer.find((m) => m.type === 'bran')).toBeUndefined();
    });
  });

  describe('a machine that is not processing', () => {
    // Opening work in progress, as finished flour: each mill holds 500 kg of
    // wheat (72% flour, then 95% through the sifter), each sifter 300 kg of
    // flour (95%) and each packer 200 kg. Without rm-101 that is
    // 3 x 342 + 3 x 285 + 3 x 200 = 2,481 kg.
    const HEALTHY_OPENING_WIP_KG = 3 * 500 * 0.72 * 0.95 + 3 * 300 * 0.95 + 3 * 200;
    // A full 2,000 kg rm-101 hopper would yield 2,000 x 0.72 x 0.95 = 1,368 kg.
    const STRANDED_YIELD_KG = 2000 * 0.72 * 0.95;
    const wheatOrder = { sourceMaterial: 'wheat_grain', finishedMaterial: 'flour' } as const;

    /** Top a mill's hopper up to its 2,000 kg capacity from silo-0, genealogy intact. */
    const fillMillHopper = (millId: string) => {
      const state = useMaterialFlowStore.getState();
      const machineBuffers = new Map(state.machineBuffers);
      const silo = state.getMachineBuffer('silo-0')!;
      const mill = state.getMachineBuffer(millId)!;
      const transferredKg = mill.inputCapacity - state.getTotalInputBuffer(millId);
      const source = silo.outputBuffer[0].sourceContributions![0];
      machineBuffers.set('silo-0', {
        ...silo,
        outputBuffer: silo.outputBuffer.map((material, index) =>
          index === 0
            ? {
                ...material,
                amount: material.amount - transferredKg,
                sourceContributions: material.sourceContributions!.map(
                  (contribution, sourceIndex) =>
                    sourceIndex === 0
                      ? { ...contribution, amount: contribution.amount - transferredKg }
                      : { ...contribution }
                ),
              }
            : material
        ),
      });
      machineBuffers.set(millId, {
        ...mill,
        inputBuffer: mill.inputBuffer.map((material) =>
          material.type === 'wheat_grain'
            ? {
                ...material,
                amount: material.amount + transferredKg,
                sourceContributions: [
                  ...material.sourceContributions!,
                  { lotId: source.lotId, amount: transferredKg, path: ['silo-0', millId] },
                ],
              }
            : material
        ),
      });
      useMaterialFlowStore.setState({ machineBuffers });
    };

    const siloKg = () =>
      [...useMaterialFlowStore.getState().machineBuffers.values()]
        .filter((b) => b.machineType === 'silo')
        .reduce((sum, b) => sum + b.outputBuffer.reduce((s, m) => s + m.amount, 0), 0);
    // Everything ever packed: shipped batches leave the retained window.
    const packedKg = () => {
      const state = useMaterialFlowStore.getState();
      return (
        state.shippedKg + state.productionBatches.reduce((sum, batch) => sum + batch.availableKg, 0)
      );
    };

    /** Ticks an order to its end, shipping product as it is packed. */
    const runOrder = (orderKg: number, ticks: number) => {
      const shippedBefore = useMaterialFlowStore.getState().shippedKg;
      const shippedOverTime: number[] = [];
      let healthyLaneFeedKg = 0;
      for (let tick = 0; tick < ticks; tick++) {
        const remainingFinishedKg = Math.max(
          0,
          orderKg - (useMaterialFlowStore.getState().shippedKg - shippedBefore)
        );
        useMaterialFlowStore
          .getState()
          .tickMaterialFlow(0.5, 1, { ...wheatOrder, remainingFinishedKg });
        for (const segment of useMaterialFlowStore.getState().network.segments) {
          if (segment.fromMachineId.startsWith('silo-') && segment.toMachineId !== 'rm-101')
            healthyLaneFeedKg += segment.inTransit.reduce((sum, t) => sum + t.amount, 0);
        }
        const stillNeeded = orderKg - (useMaterialFlowStore.getState().shippedKg - shippedBefore);
        if (stillNeeded > 0)
          useMaterialFlowStore.getState().shipFinishedGoods(stillNeeded, 'flour');
        shippedOverTime.push(useMaterialFlowStore.getState().shippedKg - shippedBefore);
      }
      return { shippedOverTime, healthyLaneFeedKg };
    };

    it('lets the healthy lanes finish an order while a broken mill holds a full hopper', () => {
      fillMillHopper('rm-101');
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-101', status: 'critical' }]);
      // The order needs 331 kg more than the healthy line already holds. The
      // broken mill's 1,368 kg is far more than that, but it is not moving.
      const orderKg = HEALTHY_OPENING_WIP_KG + 331;

      const { shippedOverTime, healthyLaneFeedKg } = runOrder(orderKg, 600);

      const state = useMaterialFlowStore.getState();
      expect(healthyLaneFeedKg).toBeGreaterThan(0);
      expect(shippedOverTime.at(-1)).toBeCloseTo(orderKg, 3);
      for (let index = 1; index < shippedOverTime.length; index++)
        expect(shippedOverTime[index]).toBeGreaterThanOrEqual(shippedOverTime[index - 1]);
      // Nothing more went into the broken mill and nothing came out of it.
      expect(state.getTotalInputBuffer('rm-101')).toBeCloseTo(2000, 6);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(state.getGenealogyBalance().errorKg)).toBeLessThan(0.001);
    });

    it('counts a repaired mill hopper toward the order again, without loss', () => {
      fillMillHopper('rm-101');
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-101', status: 'critical' }]);
      const firstOrder = runOrder(HEALTHY_OPENING_WIP_KG + 331, 600);
      expect(firstOrder.shippedOverTime.at(-1)).toBeCloseTo(HEALTHY_OPENING_WIP_KG + 331, 3);
      const packedBefore = packedKg();
      const siloBefore = siloKg();

      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-101', status: 'running' }]);
      // The repaired hopper alone covers a 1,000 kg order, so the silos stay shut.
      const { shippedOverTime } = runOrder(1000, 600);

      const state = useMaterialFlowStore.getState();
      expect(shippedOverTime.at(-1)).toBeCloseTo(1000, 3);
      expect(siloKg()).toBeCloseTo(siloBefore, 6);
      expect(state.getTotalInputBuffer('rm-101')).toBeLessThan(0.001);
      // All of the stranded grain came out as product, none duplicated.
      expect(packedKg() - packedBefore).toBeCloseTo(STRANDED_YIELD_KG, 3);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(state.getGenealogyBalance().errorKg)).toBeLessThan(0.001);
    });

    it('shares the order among the packers a working mill can still reach', () => {
      // rm-102 is sifter-b's only feed, so packer-1 has no lane from the silos.
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-102', status: 'critical' }]);
      const plan = { ...wheatOrder, remainingFinishedKg: 6000 };
      for (let tick = 0; tick < 600; tick++)
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1, plan);

      const state = useMaterialFlowStore.getState();
      const available = state.productionBatches.reduce((sum, b) => sum + b.availableKg, 0);
      expect(available).toBeCloseTo(6000, 3);
      expect(state.getTotalInputBuffer('rm-102')).toBeCloseTo(500, 6);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });

    it.each(['critical', 'empty', 'missing silo', 'missing packer'])(
      'finishes a corn order over the remaining live routes (%s)',
      (condition) => {
        const flow = useMaterialFlowStore.getState();
        if (condition === 'critical') {
          flow.syncMachineProcessing([{ id: 'silo-1', status: 'critical' }]);
        } else if (condition === 'empty') {
          // Store both opening corn lots in silo 3. It reaches only packer 0.
          const [lot] = flow.getMachineBuffer('silo-1')!.outputBuffer.splice(0);
          const other = flow.getMachineBuffer('silo-3')!.outputBuffer[0];
          other.amount += lot.amount;
          other.sourceContributions!.push(...lot.sourceContributions!);
        } else {
          const missing = condition === 'missing silo' ? 'silo-1' : 'packer-1';
          flow.syncTransportGeometry(canonicalProcessMachines().filter((m) => m.id !== missing));
        }
        const plan = {
          sourceMaterial: 'corn_grain',
          finishedMaterial: 'semolina',
          remainingFinishedKg: 3000,
        } as const;
        const before = siloKg();
        const silo1 = flow.getTotalOutputBuffer('silo-1');
        for (let tick = 0; tick < 400; tick++)
          flow.tickMaterialFlow(0.5, 1, plan, 99, { planFeed: true });

        const packed = useMaterialFlowStore
          .getState()
          .productionBatches.filter((batch) => batch.materialType === 'semolina')
          .reduce((sum, batch) => sum + batch.availableKg, 0);
        if (condition !== 'missing packer') expect(flow.getTotalOutputBuffer('silo-1')).toBe(silo1);
        expect(packed).toBeCloseTo(3000, 6);
        expect(before - siloKg()).toBeCloseTo(3000 / (0.65 * 0.95), 6);
        expect(flow.getMaterialBalance().errorKg).toBeCloseTo(0, 6);
        expect(flow.getGenealogyBalance().errorKg).toBeCloseTo(0, 6);
      }
    );

    it('drains parcels already sent, then resumes silo discharge only on restart', () => {
      const flow = useMaterialFlowStore.getState();
      flow.tickMaterialFlow(0.5, 1);
      const stock = flow.getTotalOutputBuffer('silo-0');
      const belt = 'conv-silo-0-rm-101';
      expect(flow.getConveyorLoad(belt)).toBeGreaterThan(0);
      flow.syncMachineProcessing([{ id: 'silo-0', status: 'idle' }]);
      for (let tick = 0; tick < 40; tick++) flow.tickMaterialFlow(0.5, 1);
      expect(flow.getTotalOutputBuffer('silo-0')).toBe(stock);
      expect(flow.getConveyorLoad(belt)).toBe(0);
      flow.syncMachineProcessing([{ id: 'silo-0', status: 'warning' }]);
      flow.tickMaterialFlow(0.5, 1);
      expect(flow.getConveyorLoad(belt)).toBeGreaterThan(0);
      expect(flow.getMaterialBalance().errorKg).toBeCloseTo(0, 6);
      expect(flow.getGenealogyBalance().errorKg).toBeCloseTo(0, 6);
    });

    it('closes the silo valves to a stopped mill when no order caps the feed', () => {
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-101', status: 'critical' }]);
      for (let tick = 0; tick < 60; tick++)
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);

      const state = useMaterialFlowStore.getState();
      const lanes = state.network.segments.filter((s) => s.fromMachineId.startsWith('silo-'));
      for (const lane of lanes.filter((s) => s.toMachineId === 'rm-101')) {
        expect(lane.currentLoad).toBe(0);
        expect(lane.inTransit).toEqual([]);
      }
      expect(state.getTotalInputBuffer('rm-101')).toBeCloseTo(500, 6);
      expect(state.getTotalInputBuffer('rm-102')).toBeGreaterThan(0);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });

    it('recovers a saved plant whose broken mill holds a full hopper', () => {
      fillMillHopper('rm-101');
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'rm-101', status: 'critical' }]);
      // A save carries the buffers and the processing flag exactly as they are.
      const saved = cloneMaterialFlowData(useMaterialFlowStore.getState());
      const restored = createMaterialFlowStore(saved);
      restored.getState().syncMachineProcessing([{ id: 'rm-101', status: 'critical' }]);
      const orderKg = HEALTHY_OPENING_WIP_KG + 331;
      for (let tick = 0; tick < 600; tick++) {
        const remainingFinishedKg = Math.max(0, orderKg - restored.getState().shippedKg);
        restored.getState().tickMaterialFlow(0.5, 1, { ...wheatOrder, remainingFinishedKg });
        if (remainingFinishedKg > 0)
          restored.getState().shipFinishedGoods(remainingFinishedKg, 'flour');
      }
      expect(restored.getState().shippedKg).toBeCloseTo(orderKg, 3);

      restored.getState().syncMachineProcessing([{ id: 'rm-101', status: 'running' }]);
      // With the order covered no new grain is admitted, so the hopper drains.
      for (let tick = 0; tick < 600; tick++)
        restored.getState().tickMaterialFlow(0.5, 1, { ...wheatOrder, remainingFinishedKg: 0 });
      expect(restored.getState().getTotalInputBuffer('rm-101')).toBeLessThan(0.001);
      expect(Math.abs(restored.getState().getMaterialBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(restored.getState().getGenealogyBalance().errorKg)).toBeLessThan(0.001);
    });
  });

  describe('receiveGrainDelivery', () => {
    it('should top up the emptiest silo with its matching grain type', () => {
      const { receiveGrainDelivery, getTotalOutputBuffer } = useMaterialFlowStore.getState();

      // All silos equal (20000) -> first silo (silo-0, wheat) receives
      receiveGrainDelivery(5000);
      expect(getTotalOutputBuffer('silo-0')).toBe(25000);
      const silo0 = useMaterialFlowStore.getState().getMachineBuffer('silo-0');
      expect(silo0?.outputBuffer.find((m) => m.type === 'wheat_grain')?.amount).toBe(25000);

      // Now silo-1 (corn, 20000) is the emptiest
      receiveGrainDelivery(3000);
      const silo1 = useMaterialFlowStore.getState().getMachineBuffer('silo-1');
      expect(silo1?.outputBuffer.find((m) => m.type === 'corn_grain')?.amount).toBe(23000);
    });

    it('should clamp delivery to silo capacity', () => {
      const { receiveGrainDelivery } = useMaterialFlowStore.getState();
      const received = receiveGrainDelivery(1_000_000); // Way over the 50-ton capacity

      expect(useMaterialFlowStore.getState().getTotalOutputBuffer('silo-0')).toBe(50000);
      expect(received).toBe(30000);
    });

    it('should ignore non-positive amounts', () => {
      const { receiveGrainDelivery, getTotalOutputBuffer } = useMaterialFlowStore.getState();
      receiveGrainDelivery(0);
      receiveGrainDelivery(-100);
      expect(getTotalOutputBuffer('silo-0')).toBe(20000);
    });

    it('should record actual delivery mass in a deterministic manifest and ledger', () => {
      const actual = useMaterialFlowStore.getState().receiveGrainDelivery(5000);
      const state = useMaterialFlowStore.getState();

      expect(actual).toBe(5000);
      expect(state.receivedKg).toBe(5000);
      expect(state.manifests).toEqual([
        expect.objectContaining({
          id: 'receiving-0001',
          kind: 'receiving',
          dock: 'receiving',
          requestedKg: 5000,
          actualKg: 5000,
          materials: [{ type: 'wheat_grain', amount: 5000 }],
          simulationTime: 0,
        }),
      ]);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });
  });

  describe('shipFinishedGoods', () => {
    it('should remove only available packer output and record the actual shipment', () => {
      useMaterialFlowStore.getState().tickMaterialFlow(1, 1);
      const shipped = useMaterialFlowStore.getState().shipFinishedGoods(100);
      const state = useMaterialFlowStore.getState();

      // Three packers make 25 kg each during the first second.
      expect(shipped).toBeCloseTo(75, 5);
      expect(state.shippedKg).toBeCloseTo(75, 5);
      expect(state.manifests.at(-1)).toEqual(
        expect.objectContaining({
          id: 'shipping-0001',
          kind: 'shipping',
          dock: 'shipping',
          requestedKg: 100,
          actualKg: 75,
          materials: [{ type: 'flour', amount: 75 }],
          simulationTime: 1,
        })
      );
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });

    it('should preserve conservation across receiving, production, waste, and shipping', () => {
      expect(useMaterialFlowStore.getState().receiveGrainDelivery(8000)).toBe(8000);
      for (let index = 0; index < 90; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.25, 1.5);
      }
      const shipped = useMaterialFlowStore.getState().shipFinishedGoods(2500);
      const balance = useMaterialFlowStore.getState().getMaterialBalance();

      expect(shipped).toBeGreaterThan(0);
      expect(balance.receivedKg).toBe(8000);
      expect(balance.wasteKg).toBeGreaterThan(0);
      expect(balance.shippedKg).toBeCloseTo(shipped, 5);
      expect(Math.abs(balance.errorKg)).toBeLessThan(0.001);
    });

    it('should load the active order material before other released product', () => {
      const plan = { sourceMaterial: 'corn_grain', finishedMaterial: 'semolina' } as const;
      for (let index = 0; index < 40; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(1, 1, plan);
      }

      expect(
        useMaterialFlowStore
          .getState()
          .productionBatches.some(
            (batch) => batch.materialType === 'semolina' && batch.availableKg > 0
          )
      ).toBe(true);
      const shipped = useMaterialFlowStore.getState().shipFinishedGoods(250, 'semolina');
      const manifest = useMaterialFlowStore.getState().manifests.at(-1);
      expect(shipped).toBeGreaterThan(0);
      expect(manifest?.materials[0]?.type).toBe('semolina');
      expect(Math.abs(useMaterialFlowStore.getState().getMaterialBalance().errorKg)).toBeLessThan(
        0.001
      );
    });
  });

  describe('lot and batch genealogy', () => {
    it('creates deterministic receiving lots and links them to manifests', () => {
      useMaterialFlowStore.getState().receiveGrainDelivery(5000, {
        supplier: 'North Field Cooperative',
        materialType: 'wheat_grain',
      });
      const state = useMaterialFlowStore.getState();
      const lot = state.sourceLots.get('lot-00001');

      expect(lot).toMatchObject({
        id: 'lot-00001',
        origin: 'receiving',
        sourceManifestId: 'receiving-0001',
        supplier: 'North Field Cooperative',
        receivedKg: 5000,
        disposition: 'released',
      });
      expect(state.manifests[0].sourceLots).toEqual([
        { lotId: 'lot-00001', amount: 5000, path: ['silo-0'] },
      ]);
    });

    it('traces a packed batch to exact source lots and ordered process paths', () => {
      for (let index = 0; index < 20; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(1, 1);
      }
      const state = useMaterialFlowStore.getState();
      const batch = state.productionBatches[0];
      const trace = state.getBatchTrace(batch.id);

      expect(batch.id).toBe('batch-00001');
      expect(trace?.batch.id).toBe(batch.id);
      expect(trace?.sourceLots.length).toBeGreaterThan(0);
      expect(trace?.sourceLots[0].amount).toBeGreaterThan(0);
      const upstreamPath = trace?.sourceLots
        .flatMap((source) => source.paths)
        .find((path) => path.length >= 3);
      expect(upstreamPath).toEqual(expect.arrayContaining(['rm-101', 'sifter-a', 'packer-0']));
      expect(trace!.sourceLots.reduce((sum, source) => sum + source.amount, 0)).toBeCloseTo(
        batch.producedKg,
        5
      );
    });

    it('excludes held and recalled batches from dispatch manifests', () => {
      useMaterialFlowStore.getState().tickMaterialFlow(4, 1);
      let state = useMaterialFlowStore.getState();
      const [held, recalled] = state.productionBatches;
      state.setBatchDisposition([held.id], 'hold', 'Investigation');
      state.setBatchDisposition([recalled.id], 'recalled', 'Confirmed foreign material');

      const shipped = useMaterialFlowStore.getState().shipFinishedGoods(1000);
      state = useMaterialFlowStore.getState();
      const manifest = state.manifests.at(-1)!;

      expect(shipped).toBeGreaterThan(0);
      expect(manifest.productBatches.map((batch) => batch.batchId)).not.toContain(held.id);
      expect(manifest.productBatches.map((batch) => batch.batchId)).not.toContain(recalled.id);
      expect(state.productionBatches.find((batch) => batch.id === held.id)?.availableKg).toBe(
        held.availableKg
      );
      // A recall writes its mass off as waste rather than leaving it in the packer.
      const recalledAfter = state.productionBatches.find((batch) => batch.id === recalled.id);
      expect(recalledAfter?.availableKg).toBe(0);
      expect(recalledAfter?.writtenOffKg).toBeCloseTo(recalled.availableKg, 6);
      expect(Math.abs(state.getGenealogyBalance().errorKg)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThanOrEqual(0.01);
    });

    it('conserves source contributions through backpressure, waste, and dispatch', () => {
      useMaterialFlowStore.getState().syncMachineProcessing([{ id: 'packer-0', status: 'idle' }]);
      for (let index = 0; index < 70; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1.5);
        expect(
          Math.abs(useMaterialFlowStore.getState().getGenealogyBalance().errorKg)
        ).toBeLessThan(0.001);
      }
      useMaterialFlowStore
        .getState()
        .syncMachineProcessing([{ id: 'packer-0', status: 'running' }]);
      for (let index = 0; index < 30; index += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1.5);
      }
      useMaterialFlowStore.getState().shipFinishedGoods(2000);

      const genealogy = useMaterialFlowStore.getState().getGenealogyBalance();
      expect(genealogy.wasteKg).toBeGreaterThan(0);
      expect(genealogy.shippedKg).toBeGreaterThan(0);
      expect(Math.abs(genealogy.errorKg)).toBeLessThan(0.001);
    });
  });

  describe('millfeed discharge', () => {
    it('keeps the line running past the point where co-products used to jam the mills', () => {
      // Ten minutes of simulation, with a truck clearing finished goods each
      // minute. Before the millfeed outlet, bran and middlings filled every
      // mill's 2 t output buffer after ~4-5 minutes and packer flow fell to 0.
      for (let tick = 0; tick < 1200; tick += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);
        if (tick % 120 === 119) useMaterialFlowStore.getState().shipFinishedGoods(5000);
      }

      const state = useMaterialFlowStore.getState();
      expect(state.currentPackerFlowRate).toBeGreaterThan(0);
      expect(state.byproductKg).toBeGreaterThan(0);
      for (const millId of ['rm-101', 'rm-102', 'rm-103', 'rm-104']) {
        const millfeedKg =
          state
            .getMachineBuffer(millId)
            ?.outputBuffer.filter((m) => m.type === 'bran' || m.type === 'middlings')
            .reduce((sum, m) => sum + m.amount, 0) ?? 0;
        expect(millfeedKg).toBeLessThan(600);
      }
      expect(state.getMaterialBalance().byproductKg).toBeCloseTo(state.byproductKg, 6);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(state.getGenealogyBalance().errorKg)).toBeLessThan(0.001);
    }, 60_000);
  });

  describe('dispositions', () => {
    it('never reverses a recall, even through an intermediate hold', () => {
      useMaterialFlowStore.getState().tickMaterialFlow(4, 1);
      const state = useMaterialFlowStore.getState();
      const batch = state.productionBatches[0];
      state.setBatchDisposition([batch.id], 'recalled', 'Confirmed foreign material');
      expect(state.setBatchDisposition([batch.id], 'hold', 'Supplier notification')).toEqual([]);
      expect(state.setBatchDisposition([batch.id], 'released', 'Cleared')).toEqual([]);
      expect(
        useMaterialFlowStore.getState().productionBatches.find((b) => b.id === batch.id)
          ?.disposition
      ).toBe('recalled');

      const lotId = [...state.sourceLots.keys()][0];
      state.setLotDisposition([lotId], 'recalled', 'Supplier recall');
      state.setLotDisposition([lotId], 'hold', 'Review');
      state.setLotDisposition([lotId], 'released', 'Cleared');
      expect(useMaterialFlowStore.getState().sourceLots.get(lotId)?.disposition).toBe('recalled');
    });

    it('packs held-lot material into its own held batches, never into released ones', () => {
      const lots = useMaterialFlowStore.getState().sourceLots;
      // Hold everything upstream of the packers; the packers' own opening
      // flour stays released and opens released batches first.
      const heldLotIds = [...lots.keys()].filter((id) => !id.startsWith('lot-opening-packer'));
      useMaterialFlowStore.getState().setLotDisposition(heldLotIds, 'hold', 'Supplier notice');

      for (let tick = 0; tick < 120; tick += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);
      }

      const { productionBatches } = useMaterialFlowStore.getState();
      const held = new Set(heldLotIds);
      const heldBatches = productionBatches.filter((batch) => batch.disposition === 'hold');
      const releasedBatches = productionBatches.filter((batch) => batch.disposition === 'released');
      expect(heldBatches.length).toBeGreaterThan(0);
      for (const batch of releasedBatches) {
        expect(batch.sourceContributions.some((source) => held.has(source.lotId))).toBe(false);
      }
      // Held output fills batches toward the 1 t target instead of opening a
      // fresh fragment every tick for every packer.
      const heldKg = heldBatches.reduce((sum, batch) => sum + batch.producedKg, 0);
      expect(heldBatches.length).toBeLessThanOrEqual(Math.ceil(heldKg / 1000) + 6);
    });

    it('writes off batches packed later from a recalled lot, as the recall itself does', () => {
      const lots = useMaterialFlowStore.getState().sourceLots;
      const recalledLotIds = [...lots.keys()].filter((id) => !id.startsWith('lot-opening-packer'));
      useMaterialFlowStore
        .getState()
        .setLotDisposition(recalledLotIds, 'recalled', 'Supplier recall');
      const wasteBefore = useMaterialFlowStore.getState().wasteKg;

      for (let tick = 0; tick < 120; tick += 1) {
        useMaterialFlowStore.getState().tickMaterialFlow(0.5, 1);
      }

      const state = useMaterialFlowStore.getState();
      const recalled = state.productionBatches.filter((batch) => batch.disposition === 'recalled');
      expect(recalled.length).toBeGreaterThan(0);
      for (const batch of recalled) {
        expect(batch.availableKg).toBe(0);
        expect(batch.writtenOffKg).toBeCloseTo(batch.producedKg, 6);
      }
      // The scrapped mass is waste, not packer stock.
      const recalledIds = new Set(recalled.map((batch) => batch.id));
      for (const packerId of ['packer-0', 'packer-1', 'packer-2']) {
        const held = state
          .getMachineBuffer(packerId)
          ?.outputBuffer.flatMap((material) => material.productBatches ?? [])
          .filter((contribution) => recalledIds.has(contribution.batchId));
        expect(held).toEqual([]);
      }
      const recalledKg = recalled.reduce((sum, batch) => sum + batch.producedKg, 0);
      expect(state.wasteKg - wasteBefore).toBeGreaterThanOrEqual(recalledKg - 1e-6);
      // One open recalled batch fills toward the target, not one per tick.
      expect(recalled.length).toBeLessThanOrEqual(Math.ceil(recalledKg / 1000) + 6);
      expect(Math.abs(state.getGenealogyBalance().errorKg)).toBeLessThan(0.001);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });
  });

  describe('resetMaterialFlow', () => {
    it('should restore initial buffers and clear cumulative stats', () => {
      const { tickMaterialFlow, receiveGrainDelivery, resetMaterialFlow } =
        useMaterialFlowStore.getState();
      tickMaterialFlow(5, 1);
      receiveGrainDelivery(1000);

      resetMaterialFlow();

      const state = useMaterialFlowStore.getState();
      expect(state.simulationTime).toBe(0);
      expect(state.totalMaterialProcessed).toBe(0);
      expect(state.totalFlourProduced).toBe(0);
      expect(state.receivedKg).toBe(0);
      expect(state.wasteKg).toBe(0);
      expect(state.shippedKg).toBe(0);
      expect(state.manifests).toEqual([]);
      expect(state.getTotalOutputBuffer('silo-0')).toBe(20000);
      expect(state.network.segments.every((s) => s.currentLoad === 0)).toBe(true);
      expect(Math.abs(state.getMaterialBalance().errorKg)).toBeLessThan(0.001);
    });
  });

  describe('Wave 202 conveyor over-capacity budget guard', () => {
    it('does not allow negative conveyor headroom to inflate feedBudgetKg on downstream silo segments', () => {
      const store = useMaterialFlowStore.getState();
      const segments = store.network.segments.map((segment, index) =>
        index === 0 ? { ...segment, currentLoad: segment.capacity + 500 } : segment
      );
      useMaterialFlowStore.setState((state) => ({
        network: { ...state.network, segments },
      }));

      const wheatBefore = ['silo-0', 'silo-2', 'silo-4'].reduce(
        (sum, id) => sum + (useMaterialFlowStore.getState().getTotalOutputBuffer(id) ?? 0),
        0
      );

      useMaterialFlowStore.getState().tickMaterialFlow(
        10,
        1,
        {
          sourceMaterial: 'wheat_grain',
          finishedMaterial: 'flour',
          remainingFinishedKg: 10,
        },
        undefined,
        true
      );

      const wheatAfter = ['silo-0', 'silo-2', 'silo-4'].reduce(
        (sum, id) => sum + (useMaterialFlowStore.getState().getTotalOutputBuffer(id) ?? 0),
        0
      );
      const fedKg = wheatBefore - wheatAfter;
      // 10 kg finished flour at ~0.73+ yield requires ~13.7 kg wheat; previously
      // negative spaceOnConveyor (-500) inflated feedBudgetKg by ~+365 kg.
      expect(fedKg).toBeGreaterThanOrEqual(0);
      expect(fedKg).toBeLessThan(20);
    });
  });
});
