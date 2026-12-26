import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_ENGINE_TIMING, initializeAIEngine } from './aiEngine';
import { cloudAIClient } from './cloudAIClient';
import {
  STRATEGIC_CALLS_PER_HOUR,
  STRATEGIC_HEARTBEAT_MS,
  STRATEGIC_INTERVAL_MS,
} from './strategicCadence';
import { useAIConfigStore } from '../stores/aiConfigStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useProductionStore } from '../stores/productionStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useUIStore } from '../stores/uiStore';
import { resetUnifiedTickState, unifiedGameTick } from '../systems/UnifiedGameTick';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { mockMachines } from '../test/fixtures/mockMachines';

vi.mock('./onDeviceOperator', () => ({ initializeOnDeviceOperator: () => () => {} }));

// LS3: a connected model was asked for a plan every 45 seconds whether or not
// anything had happened, on the player's own account. Working if a quiet plant
// asks once in ten minutes, news is asked about, and no two requests are ever
// closer than the interval the hourly figure is worked out from.
const plan = {
  text: '{"priorities":["Protect the mill"],"reasoning":"Load"}',
  inputTokens: 100,
  outputTokens: 50,
};
const MINUTE = 60_000;

describe('when a connected model is asked for a plan', () => {
  let release: () => void;
  let asked: ReturnType<typeof vi.spyOn>;
  const backend = useAIConfigStore.getState().llmBackend;
  const initialMetrics = useProductionStore.getState().metrics;

  beforeEach(() => {
    vi.useFakeTimers();
    resetUnifiedTickState();
    useMaterialFlowStore.getState().resetMaterialFlow();
    useOperationsCampaignStore.getState().resetCampaign();
    useTruckScheduleStore.getState().resetTruckSchedule();
    usePartnerProposalStore.getState().reset();
    useGameSimulationStore.getState().resetGameState();
    useGameSimulationStore.getState().setGameSpeed(STANDARD_GAME_SPEED);
    useGameSimulationStore.setState({ isTabVisible: true });
    useUIStore.setState({ alerts: [] });
    useProductionStore.setState({ aiDecisions: [] });
    useProductionStore.getState().setMachines(
      mockMachines.map((m) => ({
        ...m,
        status: 'running' as const,
        metrics: { ...m.metrics, temperature: 50, vibration: 1.5, load: 70, wear: 5 },
      }))
    );
    vi.spyOn(cloudAIClient, 'hasKey').mockReturnValue(true);
    asked = vi.spyOn(cloudAIClient, 'generateContent').mockResolvedValue(plan);
    useAIConfigStore.setState((state) => ({
      aiMode: 'hybrid',
      llmBackend: 'haiku',
      modelFailure: null,
      connectedProviders: { ...state.connectedProviders, haiku: true },
    }));
    release = initializeAIEngine();
  });
  afterEach(() => {
    release();
    vi.restoreAllMocks();
    vi.useRealTimers();
    useAIConfigStore.setState((state) => ({
      aiMode: 'heuristic',
      llmBackend: backend,
      modelFailure: null,
      connectedProviders: { ...state.connectedProviders, haiku: false },
    }));
    useProductionStore.setState({ aiDecisions: [], metrics: initialMetrics });
    useProductionStore.getState().setMachines([]);
    useOperationsCampaignStore.getState().resetCampaign();
  });

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('asks once in ten quiet minutes, though the readings drift', async () => {
    for (let i = 0; i < 60; i++) {
      await wait(10_000);
      const { machines, setMachines } = useProductionStore.getState();
      setMachines(
        machines.map((m) => ({
          ...m,
          metrics: { ...m.metrics, load: 65 + (i % 9), wear: 5 + i / 60 },
        }))
      );
    }
    expect(asked).toHaveBeenCalledTimes(1);
    // The slow heartbeat still brings a plan round.
    await wait(STRATEGIC_HEARTBEAT_MS);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('asks about a new incident', async () => {
    await wait(5 * MINUTE);
    expect(asked).toHaveBeenCalledTimes(1);
    useOperationsCampaignStore.getState().triggerIncident('delayed_truck');
    await wait(2 * AI_ENGINE_TIMING.loopInterval);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('never asks twice inside the interval, however much changes', async () => {
    const times: number[] = [];
    asked.mockImplementation(async () => {
      times.push(Date.now());
      return plan;
    });
    let status: 'warning' | 'running' = 'warning';
    for (let i = 0; i < 360; i++) {
      await wait(10_000);
      const { machines, setMachines } = useProductionStore.getState();
      setMachines(machines.map((m, at) => (at === 0 ? { ...m, status } : m)));
      status = status === 'warning' ? 'running' : 'warning';
    }
    expect(times.length).toBeGreaterThan(10);
    // The hour just played holds no more calls than the figure on the tile allows for.
    expect(times.length).toBeLessThanOrEqual(STRATEGIC_CALLS_PER_HOUR);
    for (let i = 1; i < times.length; i++)
      expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(STRATEGIC_INTERVAL_MS);
  });

  it('asks about a change that came while an answer was still out', async () => {
    let answer!: (value: typeof plan) => void;
    asked.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await wait(STRATEGIC_INTERVAL_MS + AI_ENGINE_TIMING.loopInterval);
    expect(asked).toHaveBeenCalledTimes(1);
    useOperationsCampaignStore.getState().triggerIncident('delayed_truck');
    await wait(2 * MINUTE);
    expect(asked).toHaveBeenCalledTimes(1);
    answer(plan);
    await wait(2 * AI_ENGINE_TIMING.loopInterval);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('does not press a model that refused until something changes', async () => {
    asked.mockRejectedValue(new Error('429'));
    await wait(10 * MINUTE);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(useAIConfigStore.getState().modelFailure?.message).toBe('429');
  });

  it('dates the plan by the plant as the model was told it', async () => {
    useGameSimulationStore.setState({ gameDay: 0, gameTime: 10 });
    const { machines, metrics, updateMachineMetrics, updateMetrics } =
      useProductionStore.getState();
    const focusMachine = machines[0].id;
    asked.mockImplementationOnce(async () => {
      useGameSimulationStore.setState({ gameTime: 10.5 });
      updateMachineMetrics(focusMachine, { temperature: 73 });
      updateMetrics({ throughput: metrics.throughput + 1 });
      return { ...plan, text: JSON.stringify({ ...JSON.parse(plan.text), focusMachine }) };
    });
    await wait(MINUTE);
    expect(useAIConfigStore.getState().strategic.asOf).toMatchObject({ hour: 10 });
    const card = useProductionStore
      .getState()
      .aiDecisions.find((d) => d.id.startsWith('strategic-'));
    expect(card?.gameClock?.hour).toBe(10.5);
    expect(card?.provenance?.observations).toContainEqual(
      expect.objectContaining({ unit: '°C', value: 50 })
    );
    expect(card?.provenance?.inputSnapshot.throughput).toBe(metrics.throughput);
    expect(card?.advisory).toMatchObject({
      state: 'recorded',
      execution: 'not-applicable',
      input: {
        asOf: { hour: 10 },
        telemetry: expect.arrayContaining([
          expect.objectContaining({ id: focusMachine, temperature: 50 }),
        ]),
      },
    });
    expect(JSON.stringify(card)).not.toContain('Equipment telemetry:');
    expect(card?.measuredOutcome).toBeUndefined();
  });

  it('on the live plant, asks far less often than every interval', async () => {
    // Ten real minutes at 1x on the real tick, two ticks a second.
    for (let i = 0; i < 1200; i++) {
      unifiedGameTick({
        deltaSeconds: 0.5,
        gameTime: useGameSimulationStore.getState().gameTime,
        gameSpeed: STANDARD_GAME_SPEED,
        elapsedTime: i / 2,
        tickCount: i,
      });
      await wait(500);
    }
    const everyInterval = Math.floor((10 * MINUTE) / STRATEGIC_INTERVAL_MS);
    expect(asked.mock.calls.length).toBeGreaterThan(0);
    expect(asked.mock.calls.length).toBeLessThan(everyInterval);
  }, 600_000);
});
