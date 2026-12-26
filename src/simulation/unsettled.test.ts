import { describe, expect, it } from 'vitest';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { WEAR_CONFIG } from '../stores/productionStore';
import {
  failureOutlook,
  failureWear,
  MAX_READINGS,
  minutesOnRoad,
  readKnowledge,
  readRoad,
  ROAD_GAP_FACTOR,
  ROAD_PACES,
  ROAD_STRETCH_MINUTES,
  roadPace,
  SLOW_AT_MOST,
  roadStretch,
  roadStretchEnds,
  type DockRoad,
} from './unsettled';

const YARD = 62;

describe('the road', () => {
  it('changes with the shift, at 06:00, 14:00 and 22:00', () => {
    const at = (day: number, hour: number) => day * 1440 + hour * 60;
    expect(roadStretch(at(3, 6))).toBe(roadStretch(at(3, 13.99)));
    expect(roadStretch(at(3, 14))).toBe(roadStretch(at(3, 6)) + 1);
    // The night runs past midnight on one road.
    expect(roadStretch(at(3, 22))).toBe(roadStretch(at(4, 5.99)));
    expect(roadStretchEnds(roadStretch(at(3, 23)))).toBe(at(4, 6));
  });

  it('is the same road from the same seed, and every pace comes up', () => {
    const roads = (seed: number) => Array.from({ length: 60 }, (_, i) => roadPace(seed, i));
    expect(roads(5)).toEqual(roads(5));
    expect(roads(5)).not.toEqual(roads(6));
    for (let seed = 1; seed <= 40; seed++) expect(new Set(roads(seed)).size).toBe(3);
  });

  it('always clears: no charter has more than three slow shifts in a row', () => {
    let longest = 0;
    const seen = { quick: 0, ordinary: 0, slow: 0 };
    for (let seed = 1; seed <= 500; seed++) {
      let run = 0;
      for (let stretch = 1; stretch <= 63; stretch++) {
        const pace = roadPace(seed, stretch);
        seen[pace]++;
        run = pace === 'slow' ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    }
    expect(longest).toBe(SLOW_AT_MOST);
    expect(seen.slow / (500 * 63)).toBeCloseTo(0.34, 1);
    expect(seen.quick / (500 * 63)).toBeCloseTo(0.35, 1);
  });

  it('leaves a settled dock and an ordinary road exactly as booked', () => {
    expect(minutesOnRoad(undefined, 17, 81.25, YARD)).toBe(81.25);
    const ordinary: DockRoad = { pace: 'ordinary', until: 100, next: 'ordinary' };
    expect(minutesOnRoad(ordinary, 17, 81.25, YARD)).toBeCloseTo(81.25, 9);
    // Unknown is taken as booked.
    expect(minutesOnRoad({ pace: null, until: 100 }, 17, 81, YARD)).toBeCloseTo(81, 9);
    // A truck already in the yard is not on the road.
    expect(minutesOnRoad({ pace: 'slow', until: 900 }, 0, 41, YARD)).toBe(41);
  });

  // The partner's projection and the plant's countdown are one road: a truck
  // comes when a dock that knew the road said it would.
  it.each([
    ['mid-shift, slow', { pace: 'slow', until: 900, next: 'quick' }, 10, 20],
    ['mid-shift, quick', { pace: 'quick', until: 900, next: 'slow' }, 10, 26],
    ['over the change, slow to quick', { pace: 'slow', until: 30, next: 'quick' }, 10, 26],
    ['over the change, quick to slow', { pace: 'quick', until: 12, next: 'slow' }, 10, 26],
  ] as const)('is the countdown the dock runs: %s', (_label, road, from, gap) => {
    const store = useTruckScheduleStore.getState();
    store.resetTruckSchedule();
    store.setTruckActive('shipping', false);
    store.updateNextArrival('shipping', gap);
    const step = 0.05;
    let minute: number = from;
    while (!useTruckScheduleStore.getState().truckSchedule.shipping.truckActive && minute < 900) {
      const pace = minute < road.until ? road.pace : road.next;
      store.tickArrivals(step, 1 / ROAD_GAP_FACTOR[pace]);
      minute += step;
    }
    const projected = from + minutesOnRoad(road, from, gap + YARD, YARD) - YARD;
    expect(Math.abs(minute - projected)).toBeLessThan(2 * step);
  });

  it('runs out of what is known two shifts on, and takes the rest as supposed', () => {
    const road: DockRoad = { pace: 'slow', until: 100, next: 'slow' };
    const later = 100 + ROAD_STRETCH_MINUTES + 5;
    expect(minutesOnRoad(road, later, YARD + 10, YARD)).toBeCloseTo(YARD + 10, 9);
    for (const supposed of ROAD_PACES)
      expect(minutesOnRoad({ ...road, supposed }, later, YARD + 10, YARD)).toBeCloseTo(
        YARD + 10 * ROAD_GAP_FACTOR[supposed],
        9
      );
  });

  it('is read back from a save, or not at all', () => {
    expect(
      readRoad({ pace: 'slow', until: 40, next: 'quick', was: 'take', supposed: 'slow' })
    ).toEqual({ pace: 'slow', until: 40, next: 'quick', was: 'take' });
    expect(readRoad({ pace: null, until: 40 })).toEqual({ pace: null, until: 40 });
    for (const bad of [
      undefined,
      null,
      7,
      {},
      { pace: 'fast', until: 4 },
      { pace: null, until: 'x' },
    ])
      expect(readRoad(bad)).toBeUndefined();
  });
});

describe('where a worn unit fails', () => {
  const units = Object.entries(WEAR_CONFIG);

  it.each(units)('%s: always after its warning, never past its limit', (type, limits) => {
    let least = Infinity;
    let most = -Infinity;
    for (let seed = 1; seed <= 400; seed++)
      for (const wear of [0, limits.warningThreshold * 0.5, limits.breakdownThreshold - 5]) {
        const at = failureWear(seed, type, limits, { key: `svc-${seed}`, wear });
        expect(at).toBeGreaterThan(limits.warningThreshold);
        expect(at).toBeLessThanOrEqual(limits.breakdownThreshold);
        // A unit back from repair still worn has wear left to run on.
        expect(at - wear).toBeGreaterThanOrEqual(5 - 0.011);
        if (wear === 0) {
          least = Math.min(least, at);
          most = Math.max(most, at);
        }
      }
    // Worth being unsure about: it uses most of its band.
    const band = limits.breakdownThreshold - limits.warningThreshold;
    expect(most - least).toBeGreaterThan(0.45 * band);
  });

  it('is drawn afresh after each service, the same on a reload', () => {
    const limits = WEAR_CONFIG.ROLLER_MILL;
    const at = (key: string) => failureWear(9, 'rm-101', limits, { key, wear: 0 });
    expect(at('a')).toBe(at('a'));
    expect(new Set(['a', 'b', 'c', 'd', 'e'].map(at)).size).toBeGreaterThan(3);
  });

  it('is a range to the partner, which a reading narrows to a quarter around the draw', () => {
    const limits = WEAR_CONFIG.ROLLER_MILL;
    for (let seed = 1; seed <= 300; seed++) {
      const service = { key: 'k', wear: 0 };
      const at = failureWear(seed, 'rm-101', limits, service);
      const wide = failureOutlook(seed, 'rm-101', limits, service, 61, false);
      const read = failureOutlook(seed, 'rm-101', limits, service, 61, true);
      expect(wide.from).toBeGreaterThan(61);
      expect(wide.to).toBe(limits.breakdownThreshold);
      expect(read.to - read.from).toBeCloseTo((wide.to - wide.from) / 4, 6);
      for (const range of [wide, read]) {
        expect(at).toBeGreaterThanOrEqual(range.from - 0.011);
        expect(at).toBeLessThanOrEqual(range.to + 0.011);
        expect(range.expected).toBeCloseTo((range.from + range.to) / 2, 9);
      }
      // Still running, it has outlived the part of the range below its wear.
      expect(
        failureOutlook(seed, 'rm-101', limits, service, at - 0.5, false).from
      ).toBeGreaterThanOrEqual(at - 0.5);
      // Past its draw already (worn before the charter), it runs to its limit.
      if (at < limits.breakdownThreshold - 1)
        expect(failureOutlook(seed, 'rm-101', limits, service, at + 0.5, true)).toMatchObject({
          from: limits.breakdownThreshold,
          to: limits.breakdownThreshold,
        });
    }
  });
});

describe('what the mill has found out, saved', () => {
  it('reads back what it wrote and drops the rest', () => {
    const known = { roadTo: 14, ringAt: 612.5, read: { 'rm-101': 'rm-101-svc-3-540' } };
    expect(readKnowledge(JSON.parse(JSON.stringify(known)))).toEqual(known);
    expect(
      readKnowledge({ roadTo: 1.5, ringAt: 'soon', read: { a: 4 }, other: 1 })
    ).toBeUndefined();
    for (const bad of [undefined, null, 'x', []]) expect(readKnowledge(bad)).toBeUndefined();
  });

  it('stays small however long the chronicle runs', () => {
    const read = Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [`packer-${i}`, `packer-${i}-svc-${i}-1439-2`])
    );
    const kept = readKnowledge({ roadTo: 9999, ringAt: 123456.789, read })!;
    expect(Object.keys(kept.read!)).toHaveLength(MAX_READINGS);
    expect(JSON.stringify(kept).length).toBeLessThan(800);
  });
});
