import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/startupReadiness', async (original) => ({
  ...(await original<typeof import('../../utils/startupReadiness')>()),
  getStartupSnapshot: () => ({ ready: true, opened: true }),
}));

// A block outlives the watch once the player has been told, as only a reload may
// end it; each test here stands for a page of its own.
const releases = vi.hoisted((): (() => void)[] => []);
vi.mock('../../stores/storage', async (original) => {
  const real = await original<typeof import('../../stores/storage')>();
  return {
    ...real,
    suspendShiftWrites: () => {
      const release = real.suspendShiftWrites();
      releases.push(release);
      return release;
    },
  };
});

import { centralTick, TICK_PRIORITY } from '../CentralTickSystem';
import { onPlantRollback } from '../plantStep';
import { PLANT_FAULT_LIMIT, watchPlantFaults } from '../plantFaultWatch';
import { unifiedGameTick } from '../UnifiedGameTick';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  installPhysicalSession,
  PHYSICAL_SESSION_KEY,
} from '../../utils/physicalSession';
import { FEED_WINDOW_PLANT_SECONDS, useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { useUIStore } from '../../stores/uiStore';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../../simulation/workplaceReplayRuntime';
import { selectClockHolder, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePageTrouble } from '../../stores/pageTroubleStore';
import { shiftWritesBlocked } from '../../stores/storage';

const realTickCampaign = useOperationsCampaignStore.getState().tickCampaign;
const breakCampaign = () =>
  useOperationsCampaignStore.setState({
    tickCampaign: () => {
      throw new Error('campaign step failed');
    },
  });
const mendCampaign = () => useOperationsCampaignStore.setState({ tickCampaign: realTickCampaign });
const holder = () => selectClockHolder(useGameSimulationStore.getState());

// The proof that this can happen: the real plant tick, with one step throwing.
describe('a plant whose update fails', () => {
  let now = 0;
  let undo: (() => void)[] = [];
  const run = (ticks: number) => {
    for (let i = 0; i < ticks; i += 1) {
      now += 0.5;
      const { gameTime, gameSpeed } = useGameSimulationStore.getState();
      centralTick.tick(now, gameTime, gameSpeed);
    }
  };
  const save = () => {
    window.dispatchEvent(new Event('pagehide'));
    return localStorage.getItem(PHYSICAL_SESSION_KEY);
  };

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    localStorage.clear();
    now = 0;
    centralTick.reset();
    useGameSimulationStore.getState().resetGameState();
    useGameSimulationStore.getState().setGameSpeed(30);
    useOperationsCampaignStore.getState().resetCampaign();
    usePageTrouble.setState({ trouble: null, unsaved: false });
    undo = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
      registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
    );
    undo.push(installPhysicalSession(), watchPlantFaults());
    centralTick.register('unified-game-tick', unifiedGameTick, TICK_PRIORITY.CRITICAL);
  });
  afterEach(() => {
    mendCampaign();
    undo.reverse().forEach((f) => f());
    releases.splice(0).forEach((release) => release());
    centralTick.reset();
    vi.restoreAllMocks();
  });

  it('without the watch, lets the clock run on over a campaign that has stopped', () => {
    undo.pop()?.();
    run(1);
    breakCampaign();
    const before = useGameSimulationStore.getState().gameTime;
    const minutes = useOperationsCampaignStore.getState().elapsedMinutes;
    run(20);
    expect(useGameSimulationStore.getState().gameTime).toBeGreaterThan(before);
    expect(useOperationsCampaignStore.getState().elapsedMinutes).toBe(minutes);
    expect(holder()).toBeNull();
  });

  it('stops the clock by the third failure, says so once, and keeps the last good save', () => {
    run(4);
    expect(shiftWritesBlocked()).toBe(false);
    const good = save();
    expect(good).toBeTruthy();
    breakCampaign();
    run(1);
    expect(shiftWritesBlocked()).toBe(true);
    expect(save()).toBe(good);
    expect(holder()).toBeNull();

    const shown: unknown[] = [];
    const listen = usePageTrouble.subscribe((state) => shown.push(state.trouble));
    run(PLANT_FAULT_LIMIT - 1);
    expect(holder()).toBe('gameError');
    const stoppedAt = useGameSimulationStore.getState().gameTime;
    run(20);
    listen();
    expect(shown).toEqual(['gameError']);
    expect(usePageTrouble.getState().unsaved).toBe(false);
    expect(useGameSimulationStore.getState().gameTime).toBe(stoppedAt);
    expect(save()).toBe(good);
  });

  // A reload would lose what such a mill did since its last save, so the card
  // must be able to say so; the watch stopping saves is not the reason.
  it('says when the mill was not being saved before the fault', () => {
    run(1);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    save();
    full.mockRestore();
    breakCampaign();
    run(PLANT_FAULT_LIMIT);
    expect(usePageTrouble.getState()).toMatchObject({ trouble: 'gameError', unsaved: true });
  });

  // A held tick returns at once. Read as a clean one it would end the hold, and
  // the mill would flicker between stopped and running.
  it('does not take a held tick for a recovery, and holds again if something starts the clock', () => {
    run(1);
    expect(shiftWritesBlocked()).toBe(false);
    breakCampaign();
    run(PLANT_FAULT_LIMIT + 5);
    expect(holder()).toBe('gameError');
    expect(shiftWritesBlocked()).toBe(true);
    useGameSimulationStore.getState().setGameSpeed(30);
    run(1);
    expect(holder()).toBe('gameError');
  });

  it('lets a single stumble pass, and saves again after the next clean tick', () => {
    run(1);
    breakCampaign();
    run(PLANT_FAULT_LIMIT - 1);
    mendCampaign();
    run(1);
    expect(holder()).toBeNull();
    expect(usePageTrouble.getState().trouble).toBeNull();
    expect(shiftWritesBlocked()).toBe(false);
    expect(save()).toBeTruthy();
    // The count starts again.
    breakCampaign();
    run(PLANT_FAULT_LIMIT - 1);
    expect(holder()).toBeNull();
  });

  it('holds immediately on an incomplete rollback, even after a feature selects a pace', () => {
    run(1);
    useOperationsCampaignStore.setState({
      tickCampaign: () => {
        onPlantRollback(() => {
          throw new Error('restoration failed');
        });
        throw new Error('step failed');
      },
    });
    run(1);
    expect(holder()).toBe('gameError');
    const stoppedAt = useGameSimulationStore.getState().gameTime;
    mendCampaign();
    useGameSimulationStore.getState().setGameSpeed(30);
    run(1);
    expect(holder()).toBe('gameError');
    expect(shiftWritesBlocked()).toBe(true);
    expect(useGameSimulationStore.getState().gameTime).toBe(stoppedAt);
  });

  it('does not count a rejected material sample towards a full feed window', () => {
    useMaterialFlowStore.getState().resetMaterialFlow();
    const ready = () => useMaterialFlowStore.getState().hasFeedRecord();
    const samples = FEED_WINDOW_PLANT_SECONDS / centralTick.getStats().tickInterval;
    run(samples - 1);
    expect(ready()).toBe(false);
    breakCampaign();
    run(1);
    expect(shiftWritesBlocked()).toBe(true);
    expect(ready()).toBe(false);
    mendCampaign();
    run(1);
    expect(ready()).toBe(true);
  });

  it.each([1, 2])(
    'rolls back %i failed step(s) at every plant boundary before resuming saves',
    (attempts) => {
      run(1);
      const boundaries = [
        () => vi.spyOn(useTruckScheduleStore.getState(), 'tickArrivals'),
        () => vi.spyOn(useMaterialFlowStore.getState(), 'tickMaterialFlow'),
        () => vi.spyOn(useOperationsCampaignStore.getState(), 'tickCampaign'),
        () => vi.spyOn(useChronicleStore.getState(), 'observe'),
        () => vi.spyOn(useWorkplaceStore.getState(), 'tick'),
      ];
      for (const boundary of boundaries) {
        const before = structuredClone(capturePhysicalSession());
        const chronicle = structuredClone(useChronicleStore.getState().chronicle);
        const fault = boundary();
        fault.mockImplementation(() => {
          useUIStore.getState().addAlert({
            id: 'uncommitted',
            type: 'warning',
            title: 'test',
            message: 'test',
            timestamp: new Date(),
            acknowledged: false,
          });
          throw new Error('injected plant failure');
        });
        run(attempts);
        fault.mockRestore();
        expect(shiftWritesBlocked()).toBe(true);
        expect(capturePhysicalSession()).toEqual(before);
        expect(useChronicleStore.getState().chronicle).toEqual(chronicle);
        run(1);
        expect(shiftWritesBlocked()).toBe(false);
        const reopened = decodePhysicalSession(save()!);
        expect(reopened.game.gameTime).toBeCloseTo(before.game.gameTime + 15 / 3600);
        expect(reopened.operations.elapsedMinutes).toBeCloseTo(
          before.operations.elapsedMinutes + 0.25
        );
        expect(reopened.material.simulationTime).toBeCloseTo(before.material.simulationTime + 0.5);
        expect(reopened.clock.tickCount).toBe(before.clock.tickCount + 1);
        expect(reopened.material.manifests).toEqual(before.material.manifests);
        expect(reopened.alerts?.some((alert) => alert.id === 'uncommitted')).toBe(false);
      }
    }
  );
});
