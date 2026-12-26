import { afterEach, describe, expect, it } from 'vitest';
import fresh from '../../utils/__tests__/fixtures/physical-saves/2026-11-09-bb193231-fresh-session.json';
import played from '../../utils/__tests__/fixtures/physical-saves/2026-11-09-bb193231-mid-charter.json';
import { MILL_MEMORY, millMemoryNow } from '../../runtime/millMemoryNow';
import { useAchievementsStore } from '../../stores/achievementsStore';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { millMemory, NOTHING_YET, PHOTOGRAPHS, sampleHistory } from '../millMemory';

type Save = typeof played;
/** Puts what a save holds of the past into the stores that read it back. */
function open(save: Save | typeof fresh) {
  const { elapsedMinutes, programmeCount, orders, reports } = save.operations;
  useOperationsCampaignStore.setState({
    elapsedMinutes,
    programmeCount,
    orders,
    reports,
  } as never);
  useAchievementsStore.setState({ achievements: save.achievements.achievements } as never);
  useBreakdownStore.setState({ breakdownHistory: save.maintenance.breakdownHistory } as never);
  return millMemoryNow();
}

afterEach(() => {
  MILL_MEMORY.value = -1;
});

describe('what the mill remembers', () => {
  it('shows two saved games of different ages apart in the staff room, by the gate and on the barn', () => {
    const young = open(fresh);
    // Under a shift old, with one order away: its photograph, a bare door and no tree.
    expect(young).toEqual({ ...NOTHING_YET, photographs: ['first-load'] });
    const old = open(played);
    expect(old.photographs).toEqual(['first-load', 'good-shift', 'first-programme']);
    expect(old.treeDays).toBeGreaterThan(0.5);
    expect(old.shifts).toBe(played.operations.reports.length);
  });

  it('goes on growing for as long as the mill runs', () => {
    let before = millMemory(sampleHistory(0));
    expect(before).toEqual(NOTHING_YET);
    for (let days = 0.25; days <= 90; days += 0.25) {
      const now = millMemory(sampleHistory(days));
      for (const kind of before.photographs) expect(now.photographs, `day ${days}`).toContain(kind);
      expect(now.treeDays ?? -1).toBeGreaterThanOrEqual(before.treeDays ?? -1);
      expect(now.shifts).toBeGreaterThanOrEqual(before.shifts);
      expect(now.harvests).toBeGreaterThanOrEqual(before.harvests);
      before = now;
    }
    expect(before.photographs).toEqual(PHOTOGRAPHS);
  });

  it('loses nothing when the save lets go of old orders and reports', () => {
    const kept = { ...sampleHistory(6), milestones: new Set<string>() };
    const before = millMemory(kept);
    const after = millMemory({ ...kept, orders: [], reports: [] });
    expect(after.photographs).toEqual(before.photographs);
    expect(after.treeDays).toBeGreaterThanOrEqual(before.treeDays!);
    expect(after.shifts).toBe(before.shifts);
  });

  it('plants nothing for a programme that is open or was called off', () => {
    const [first, ...rest] = sampleHistory(2).orders;
    const but = (status: string) => ({
      ...sampleHistory(2),
      programmeCount: 0,
      milestones: new Set<string>(),
      orders: [{ ...first, status }, ...rest],
    });
    expect(millMemory(but('active')).treeDays).toBeNull();
    expect(millMemory(but('fulfilled')).treeDays).not.toBeNull();
    const none = but('fulfilled');
    none.orders = none.orders.map((order) => ({ ...order, status: 'cancelled' }));
    expect(millMemory(none).treeDays).toBeNull();
  });

  it('keeps the same marks, as one object, from tick to tick', () => {
    const now = open(played);
    useOperationsCampaignStore.setState(({ elapsedMinutes }) => ({
      elapsedMinutes: elapsedMinutes + 0.5,
    }));
    expect(millMemoryNow()).toBe(now);
  });
});
