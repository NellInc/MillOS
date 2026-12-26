/**
 * GP4 and FH5: the achievements a person earns, each through the event its
 * store already records and only by the player's own act. Every case has its
 * twin in which the plant, the partner or a restore does the same thing and
 * earns nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAchievementTracker } from '../hooks/useAchievementTracker';
import { awaitedOf, useAchievementsStore, type Achievement } from './achievementsStore';
import { useBreakdownStore } from './breakdownStore';
import { forkliftCargoStation, resetForkliftCargoStations } from './forkliftCargoStore';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { useGameSimulationStore } from './gameSimulationStore';
import { useMaterialFlowStore } from './materialFlowStore';
import {
  recordOperatorAction,
  useOperationsCampaignStore,
  type CampaignActor,
  type CustomerOrder,
} from './operationsCampaignStore';
import { observePallet } from './palletJob';
import { usePartnerProposalStore } from './partnerProposalStore';
import { useProductionStore } from './productionStore';
import { useQCLabStore } from './qcLabStore';
import { useUIStore } from './uiStore';
import { useWalkShift } from './walkShift';
import { bookingEnd, stepBook, type Work } from '../simulation/millTerms';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { signCapacity } from '../systems/millBook';
import { runProposalEffect } from '../systems/partnerProposalRuntime';
import { stepUnitWork, unitServiceMinutes } from '../systems/unitService';
import { ALL_ROUTES_CLEAR, predictDrillRoute } from '../systems/drillHistory';
import { beginReplayClock, endReplayClock } from '../simulation/workplaceReplayRuntime';
import { MachineType, type MachineData } from '../types';

const achievement = (id: string) => useAchievementsStore.getState().getAchievement(id)!;
const earned = (id: string) => achievement(id).unlocked;
const campaign = () => useOperationsCampaignStore.getState();
const notices = (id: string) =>
  useUIStore.getState().alerts.filter((alert) => alert.id.startsWith(`achievement-${id}-`)).length;

let unmount: (() => void) | null = null;
const track = () => {
  unmount?.();
  unmount = renderHook(() => useAchievementTracker()).unmount;
};
/** What a reload does to the list: written as JSON, read before the tracker mounts. */
const reload = () => {
  unmount?.();
  unmount = null;
  const saved = JSON.parse(JSON.stringify(useAchievementsStore.getState().achievements));
  useAchievementsStore.getState().resetAchievements();
  useAchievementsStore.setState({ achievements: saved as Achievement[] });
  track();
};

beforeEach(() => {
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign().resetCampaign();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useGameSimulationStore.getState().resetGameState();
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  resetForkliftCargoStations();
  useAchievementsStore.getState().resetAchievements();
  useUIStore.setState({ alerts: [] });
  track();
});
afterEach(() => {
  unmount?.();
  unmount = null;
  endReplayClock();
  useForkliftDriveStore.setState({ drivenId: null });
  useWalkShift.setState({ stage: null });
  useGameSimulationStore.getState().endEmergencyDrill();
  useGameSimulationStore.getState().resetGameState();
});

describe('By Hand', () => {
  const drop = () => forkliftCargoStation('forklift-2', 'dropoff')!;
  const setDown = () => {
    drop().pose = { x: 0, y: 0, z: 0, heading: 0 };
    observePallet(drop(), false);
  };

  it('is earned once by a pallet the player sets down, and a reload awards nothing', () => {
    useForkliftDriveStore.setState({ drivenId: 'forklift-2' });
    observePallet(forkliftCargoStation('forklift-2', 'pickup')!, true);
    expect(earned('first-hand-delivery')).toBe(false);
    setDown();
    expect(earned('first-hand-delivery')).toBe(true);
    const when = JSON.stringify(achievement('first-hand-delivery').unlockedAt);
    setDown();
    expect(notices('first-hand-delivery')).toBe(1);
    reload();
    expect(notices('first-hand-delivery')).toBe(1);
    setDown();
    expect(notices('first-hand-delivery')).toBe(1);
    expect(JSON.stringify(achievement('first-hand-delivery').unlockedAt)).toBe(when);
  });

  it('is not earned by the autopilot, the other forklift, a put-back or a replay', () => {
    setDown();
    useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
    setDown();
    useForkliftDriveStore.setState({ drivenId: 'forklift-2' });
    observePallet(forkliftCargoStation('forklift-2', 'pickup')!, false);
    beginReplayClock(1, 0);
    setDown();
    endReplayClock();
    expect(earned('first-hand-delivery')).toBe(false);
  });
});

describe('There and Back', () => {
  it('is earned at the door at home, not by giving the shift up on the way', () => {
    useWalkShift.setState({ stage: 'walkHome' });
    useWalkShift.setState({ stage: null });
    expect(earned('first-meadow-shift')).toBe(false);
    useWalkShift.setState({ stage: 'walkHome' });
    useWalkShift.setState({ stage: 'shiftDone' });
    expect(earned('first-meadow-shift')).toBe(true);
    expect(notices('first-meadow-shift')).toBe(1);
  });
});

describe('Saw It Coming', () => {
  const game = () => useGameSimulationStore.getState();
  const west = (result: 'clear' | 'alternative' | 'blocked') =>
    game().recordDrillZoneCheck({
      zoneId: 'west',
      result,
      ...(result === 'clear' ? {} : { blockedBy: ['FLT01'] }),
    });

  it.each(['alternative', 'blocked'] as const)(
    'is earned when the named route is found %s',
    (result) => {
      game().startEmergencyDrill();
      predictDrillRoute('west');
      expect(earned('first-drill-prediction')).toBe(false);
      west(result);
      expect(earned('first-drill-prediction')).toBe(true);
    }
  );

  it('is not earned by another route, a clear one, "all clear" or no prediction', () => {
    for (const route of ['east', ALL_ROUTES_CLEAR, null]) {
      game().startEmergencyDrill();
      if (route) predictDrillRoute(route);
      west('alternative');
      game().endEmergencyDrill();
    }
    game().startEmergencyDrill();
    predictDrillRoute('west');
    west('clear');
    game().endEmergencyDrill();
    expect(earned('first-drill-prediction')).toBe(false);
  });

  it('is not earned by a drill restored with its result', () => {
    game().startEmergencyDrill();
    predictDrillRoute('west');
    const before = structuredClone(game().safetyEvents);
    unmount?.();
    unmount = null;
    west('alternative');
    const after = structuredClone(game().safetyEvents);
    track();
    beginReplayClock(1, 0);
    useGameSimulationStore.setState({ safetyEvents: before });
    useGameSimulationStore.setState({ safetyEvents: after });
    endReplayClock();
    expect(earned('first-drill-prediction')).toBe(false);
  });
});

describe('Ahead of Time', () => {
  /** The guided delivery made, its programme's other two orders still open; then the next is taken. */
  const takeEarly = (actor: CampaignActor) => {
    useOperationsCampaignStore.setState((state) => ({
      orders: state.orders.map((order) =>
        order.id === 'order-001' ? { ...order, status: 'fulfilled', completedAtMinute: 10 } : order
      ),
    }));
    expect(campaign().acceptNextProgramme(actor, { early: true })).toBe(true);
  };
  const close = (id: string, change: (order: CustomerOrder) => Partial<CustomerOrder>) =>
    useOperationsCampaignStore.setState((state) => ({
      orders: state.orders.map((order) =>
        order.id === id ? { ...order, ...change(order) } : order
      ),
    }));
  const onTime = (order: CustomerOrder): Partial<CustomerOrder> => ({
    status: 'fulfilled',
    completedAtMinute: order.dueAtMinute,
  });
  const openIds = () =>
    campaign()
      .orders.filter((order) => order.status !== 'fulfilled' && order.status !== 'cancelled')
      .map((order) => order.id);

  it('is earned when the last order open at the time arrives on time, a reload in between', () => {
    takeEarly('operator');
    const ids = openIds();
    expect(new Set(ids.map((id) => id.startsWith('programme-'))).size).toBe(2);
    close(ids[0], onTime);
    reload();
    for (const id of ids.slice(1, -1)) close(id, onTime);
    expect(earned('first-early-programme')).toBe(false);
    close(ids.at(-1)!, onTime);
    expect(earned('first-early-programme')).toBe(true);
  });

  it.each([
    [
      'late',
      (order: CustomerOrder) => ({
        status: 'fulfilled' as const,
        completedAtMinute: order.dueAtMinute + 1,
      }),
    ],
    ['forfeited', () => ({ status: 'cancelled' as const, forfeitedAtMinute: 1 })],
  ])('is not earned with one order %s', (_label, ending) => {
    takeEarly('operator');
    const [first, ...rest] = openIds();
    close(first, ending);
    for (const id of rest) close(id, onTime);
    expect(earned('first-early-programme')).toBe(false);
    expect(awaitedOf(achievement('first-early-programme'))).toEqual([]);
  });

  it('is not earned by a programme the partner took early', () => {
    takeEarly('controller');
    for (const id of openIds()) close(id, onTime);
    expect(earned('first-early-programme')).toBe(false);
  });

  it('is not earned by a programme taken when everything was already delivered', () => {
    for (const id of openIds()) close(id, onTime);
    expect(campaign().acceptNextProgramme('operator')).toBe(true);
    for (const id of openIds()) close(id, onTime);
    expect(earned('first-programme')).toBe(true);
    expect(earned('first-early-programme')).toBe(false);
  });

  it('forgets the attempt when the campaign starts again with the same order ids', () => {
    useOperationsCampaignStore.setState({ elapsedMinutes: 30 });
    takeEarly('operator');
    expect(awaitedOf(achievement('first-early-programme'))).toHaveLength(1);
    campaign().resetCampaign();
    expect(awaitedOf(achievement('first-early-programme'))).toEqual([]);
  });
});

describe('Contract Met', () => {
  const work = (packed: number): Work => ({
    grain: 0,
    packed,
    shipped: 0,
    power: 0,
    screened: 0,
    premium: 0,
  });
  /** Two hours on, in steps the plant clock could take. */
  const toTheDeadline = () => {
    for (const elapsedMinutes of [40, 80]) useOperationsCampaignStore.setState({ elapsedMinutes });
  };
  const settledBook = (packed: number) =>
    stepBook(campaign().shiftMetrics.book!, 120, 40, work(packed)).book;

  it.each([
    [14_000, true],
    [13_000, false],
  ])('a bakery contract closed with %d kg packed earns it: %s', (packed, met) => {
    expect(signCapacity('bakers')).toBe(true);
    toTheDeadline();
    expect(earned('first-contract-met')).toBe(false);
    useOperationsCampaignStore.setState((state) => ({
      elapsedMinutes: 120,
      shiftMetrics: { ...state.shiftMetrics, book: settledBook(packed) },
    }));
    expect(earned('first-contract-met')).toBe(met);
  });

  // The card can be left to the partner ("decide and tell me"), or answered by an agent.
  it.each([
    ['operator', true],
    ['partner', false],
    ['agent', false],
  ] as const)('signed from its card by the %s, a met contract earns it: %s', (decidedBy, own) => {
    signCapacity('bakers');
    const active = campaign().shiftMetrics.book!.active!;
    const minutes = bookingEnd(active) - active.start;
    expect(minutes).toBe(120);
    usePartnerProposalStore.setState({
      proposals: [
        {
          id: 'proposal-00001',
          kind: 'capacity',
          status: 'resolved',
          raisedAtMinute: 0,
          facts: { buyer: 'bakers', minutes },
          resolution: { optionId: 'sign-contract', decidedBy, atMinute: 0, ran: true },
        } as unknown as PartnerProposal,
      ],
    });
    toTheDeadline();
    useOperationsCampaignStore.setState((state) => ({
      elapsedMinutes: 120,
      shiftMetrics: { ...state.shiftMetrics, book: settledBook(14_000) },
    }));
    usePartnerProposalStore.getState().reset();
    expect(earned('first-contract-met')).toBe(own);
  });

  it('is earned by one that settles as its shift closes, in that shift’s report', () => {
    signCapacity('bakers');
    toTheDeadline();
    const book = settledBook(14_000);
    useOperationsCampaignStore.setState((state) => ({
      elapsedMinutes: 120,
      shiftMetrics: { ...state.shiftMetrics, book: { ...book, closed: [] } },
      reports: [
        { id: 'shift-report-1', grade: 'B', metrics: { ...state.shiftMetrics, book } } as never,
      ],
    }));
    expect(earned('first-contract-met')).toBe(true);
  });

  it('is not earned by a book put in place already settled', () => {
    signCapacity('bakers');
    toTheDeadline();
    const book = settledBook(14_000);
    unmount?.();
    unmount = null;
    useOperationsCampaignStore.setState((state) => ({
      shiftMetrics: { ...state.shiftMetrics, book },
    }));
    track();
    useOperationsCampaignStore.setState({ elapsedMinutes: 121 });
    expect(earned('first-contract-met')).toBe(false);
  });
});

describe('Maintenance Master counts the services the player asked for', () => {
  const mill = (n: number): MachineData => ({
    id: `rm-10${n}`,
    name: `R.M. 10${n}`,
    type: MachineType.ROLLER_MILL,
    position: [0, 0, 0],
    size: [1, 1, 1],
    rotation: 0,
    status: 'warning',
    metrics: { rpm: 450, temperature: 50, vibration: 1, load: 80, wear: 70, efficiency: 86 },
    lastMaintenance: '2024-01-15',
    nextMaintenance: '2024-01-22',
  });
  const units = [1, 2, 3, 4, 5, 6].map((n) => mill(n));
  const progress = () => achievement('maintenance-master').progress;
  const serveOut = () => stepUnitWork(unitServiceMinutes(MachineType.ROLLER_MILL) * 60 + 60);

  beforeEach(() => {
    useProductionStore.setState({ machines: units });
    useBreakdownStore.setState((state) => ({
      partsInventory: {
        ...state.partsInventory,
        ...Object.fromEntries(Object.keys(state.partsInventory).map((part) => [part, 20])),
      },
    }));
    track();
  });

  it('stays at zero through six services carried out by the partner', () => {
    for (const unit of units)
      expect(runProposalEffect({ type: 'service-unit', machineId: unit.id }, 'partner')).toBe(true);
    serveOut();
    for (const unit of useProductionStore.getState().machines)
      expect(unit.lastMaintenance).not.toBe('2024-01-15');
    expect(progress()).toBe(0);
  });

  it('counts the player’s own as each finishes, beside the partner’s, and across a reload', () => {
    runProposalEffect({ type: 'service-unit', machineId: 'rm-101' }, 'operator');
    runProposalEffect({ type: 'service-unit', machineId: 'rm-102' }, 'partner');
    runProposalEffect({ type: 'service-unit', machineId: 'rm-103' }, 'agent');
    expect(progress()).toBe(0);
    reload();
    serveOut();
    expect(progress()).toBe(1);
    expect(awaitedOf(achievement('maintenance-master'))).toEqual([]);
    reload();
    expect(progress()).toBe(1);
  });

  it('does not count a service asked for that a breakdown overtook', () => {
    recordOperatorAction({ kind: 'maintenance', machine: 'R.M. 101' });
    useBreakdownStore.setState({
      activeBreakdowns: [{ id: 'b-1', machineId: 'rm-101' }] as never,
    });
    useProductionStore.setState({
      machines: units.map((unit) =>
        unit.id === 'rm-101' ? { ...unit, lastMaintenance: '2026-12-01T10:00:00Z' } : unit
      ),
    });
    expect(progress()).toBe(0);
    expect(awaitedOf(achievement('maintenance-master'))).toEqual([]);
  });
});

describe('Hold Cleared is the player’s own', () => {
  const settle = (source: string) => {
    const alertId = useQCLabStore.getState().triggerContaminationAlert({
      batchIds: ['batch-1'],
      severity: 'high',
    });
    useQCLabStore.getState().resolveContaminationAlert(alertId, 'recalled', source);
  };
  const recallAnswer = (actor: CampaignActor) => {
    const incident = campaign().triggerIncident('supplier_contamination', { origin: 'plant' })!;
    campaign().respondToIncident(incident.id, 'recall', actor);
    campaign().markIncidentResponseActed(incident.id);
    settle('Operations campaign controller');
  };

  it('not when the partner answers the supplier’s notice with a recall', () => {
    recallAnswer('controller');
    expect(earned('first-hold-resolved')).toBe(false);
  });

  it('when the player answers it with a recall, or settles one in Quality', () => {
    recallAnswer('operator');
    expect(earned('first-hold-resolved')).toBe(true);
    useAchievementsStore.getState().resetAchievements();
    campaign().resetCampaign();
    settle('Operator');
    expect(earned('first-hold-resolved')).toBe(true);
  });
});

describe('a list with damaged or older entries', () => {
  it('drops a waiting list it cannot read and keeps what was earned, under today’s headings', () => {
    const older = structuredClone(useAchievementsStore.getState().achievements)
      .filter((entry) => !/hand-delivery|meadow|prediction|early|contract/.test(entry.id))
      .map((entry): Achievement => {
        if (entry.id === 'century') return { ...entry, category: 'production', unlocked: true };
        if (entry.id === 'maintenance-master') {
          const { basis: _basis, ...rest } = entry;
          return { ...rest, progress: 6, awaiting: [[], 'rm-101', [4]] as never };
        }
        return entry;
      });
    useAchievementsStore.setState({ achievements: older });
    expect(achievement('century')).toMatchObject({ category: 'record', unlocked: true });
    // Six counted under the old rule, which took the partner's services too.
    expect(achievement('maintenance-master')).toMatchObject({ progress: 0, unlocked: false });
    expect(awaitedOf(achievement('maintenance-master'))).toEqual([]);
    for (const id of [
      'first-hand-delivery',
      'first-meadow-shift',
      'first-drill-prediction',
      'first-early-programme',
      'first-contract-met',
    ])
      expect(achievement(id)).toMatchObject({ unlocked: false, progress: 0 });
    // Restoring files nothing in the bell.
    expect(useUIStore.getState().alerts).toEqual([]);
  });

  it('keeps an earned Maintenance Master earned', () => {
    const older = structuredClone(useAchievementsStore.getState().achievements).map(
      (entry): Achievement => {
        if (entry.id !== 'maintenance-master') return entry;
        const { basis: _basis, ...rest } = entry;
        return { ...rest, progress: 10, unlocked: true };
      }
    );
    unmount?.();
    unmount = null;
    useAchievementsStore.setState({ achievements: older });
    track();
    expect(achievement('maintenance-master')).toMatchObject({ progress: 10, unlocked: true });
  });
});
