import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useProductionStore } from '../../stores/productionStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { createWorkplace } from '../../simulation/bilateralWorkplace';
import { beginReplayClock, endReplayClock } from '../../simulation/workplaceReplayRuntime';
import { MachineType, type MachineData } from '../../types';
import type { TickContext } from '../CentralTickSystem';
import {
  captureUnifiedTickState,
  resetUnifiedTickState,
  restoreUnifiedTickState,
  unifiedGameTick,
} from '../UnifiedGameTick';

const minimalMachine: MachineData = {
  id: 'rm-101',
  name: 'Roller Mill 101',
  type: MachineType.ROLLER_MILL,
  position: [0, 0, 0],
  size: [2, 2, 2],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 1400, temperature: 55, vibration: 1.2, load: 80, wear: 0, efficiency: 100 },
  lastMaintenance: '2026-01-01',
  nextMaintenance: '2026-06-01',
  maintenanceHistory: [],
  fillLevel: 50,
};

const context: TickContext = {
  deltaSeconds: 0.5,
  gameTime: 0,
  gameSpeed: 60,
  elapsedTime: 0,
  tickCount: 1,
};

describe('UnifiedGameTick Wave 202 guards', () => {
  beforeEach(() => {
    endReplayClock();
    resetUnifiedTickState();
    useOperationsCampaignStore.getState().resetCampaign();
    useTruckScheduleStore.getState().resetTruckSchedule();
    useMaterialFlowStore.getState().resetMaterialFlow();
    useBreakdownStore.getState().resetBreakdownStore();
    useQCLabStore.getState().resetQCLab();
    useGameSimulationStore.getState().resetGameState();
    useGameSimulationStore.getState().setWeather('clear');
    useWorkplaceStore.setState({ workplace: createWorkplace() });
    useUIStore.setState({ alerts: [] });
    useProductionStore.setState({
      ...useProductionStore.getInitialState(),
      machines: [minimalMachine],
    });
  });

  afterEach(() => {
    endReplayClock();
    vi.restoreAllMocks();
  });

  it('self-heals non-finite gameTime and gameDay on tick', () => {
    useGameSimulationStore.setState({
      gameTime: Number.NaN,
      gameDay: Number.NaN,
      gameSpeed: 60,
      timeOfDayHeld: true,
    });

    unifiedGameTick({ ...context, gameSpeed: 60, tickCount: 1 });

    const { gameTime, gameDay } = useGameSimulationStore.getState();
    expect(Number.isFinite(gameTime)).toBe(true);
    expect(gameTime).toBe(0);
    expect(gameDay).toBe(1);
  });

  it('prevents non-finite workplace recoveryOwedMinutes from propagating NaN into deltaSeconds', () => {
    const base = createWorkplace();
    useWorkplaceStore.setState({
      workplace: {
        ...base,
        phase: 'review',
        members: base.members.map((member, index) =>
          index === 0 ? { ...member, recoveryOwedMinutes: Number.NaN } : member
        ),
      },
    });
    beginReplayClock(1, Date.UTC(2026, 8, 30, 8));
    useGameSimulationStore.setState({ gameTime: 8, gameSpeed: 60 });

    unifiedGameTick({ ...context, tickCount: 1 });

    expect(Number.isFinite(useGameSimulationStore.getState().gameTime)).toBe(true);
    expect(useGameSimulationStore.getState().gameTime).toBe(8);
  });

  it('clamps uptime within [0, 100] and avoids NaN when metric tracking is corrupt', () => {
    useProductionStore.setState({
      _metricTracking: {
        totalRunningSeconds: 999999,
        totalElapsedSeconds: 10,
      },
    });
    unifiedGameTick({ ...context, tickCount: 1 });
    expect(useProductionStore.getState().metrics.uptime).toBe(100);

    useProductionStore.setState({
      _metricTracking: {
        totalRunningSeconds: Number.NaN,
        totalElapsedSeconds: 10,
      },
    });
    unifiedGameTick({ ...context, tickCount: 2 });
    expect(useProductionStore.getState().metrics.uptime).toBe(100);
  });

  it('sanitizes corrupt shippingLoad snapshots in restoreUnifiedTickState', () => {
    const saved = captureUnifiedTickState();
    restoreUnifiedTickState({
      ...saved,
      shippingLoad: {
        cycleId: '',
        status: 'corrupt-status',
        loadedKg: Number.NaN,
        capacityKg: -100,
        materialType: 'gravel',
        blockReason: 42,
        blockCode: 99,
        lastDispatchKg: Number.POSITIVE_INFINITY,
      } as unknown as typeof saved.shippingLoad,
    });

    const restored = captureUnifiedTickState();
    expect(restored.shippingLoad).toEqual({
      cycleId: 'shipping-0',
      status: 'away',
      loadedKg: 0,
      capacityKg: 5000,
      materialType: 'flour',
      blockReason: null,
      blockCode: null,
      lastDispatchKg: 0,
    });

    restoreUnifiedTickState({
      ...saved,
      shippingLoad: null as unknown as typeof saved.shippingLoad,
    });
    expect(captureUnifiedTickState().shippingLoad).toEqual({
      cycleId: 'shipping-0',
      status: 'away',
      loadedKg: 0,
      capacityKg: 5000,
      materialType: 'flour',
      blockReason: null,
      blockCode: null,
      lastDispatchKg: 0,
    });
  });
});
