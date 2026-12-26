import { describe, expect, it } from 'vitest';
import type { ShiftCampaignReport } from '../stores/operationsCampaignStore';
import { FIRST_SHIFTS, firstShifts } from './firstShifts';
import { offer, result, terms, type Booking, type Buyer } from './millTerms';

/** A settled contract: paid when its target was reached. */
function booking(buyer: Buyer, paid = true): Booking {
  const b = offer(buyer, 0, false);
  const { metric, target } = terms(b);
  b.work[metric] = paid ? target : target / 2;
  expect(result(b) > 0).toBe(paid);
  return b;
}

const report = (deliveries: number, closed: Booking[] = [], more: object = {}) =>
  ({
    completedOrderIds: Array.from({ length: deliveries }, (_, i) => `order-${i}`),
    metrics: { revenue: 1000, book: { mandate: 'balanced', invitations: [], closed, ...more } },
  }) as unknown as ShiftCampaignReport;

const met = (closed: ShiftCampaignReport[], current: ShiftCampaignReport | null = null) =>
  firstShifts(closed, current)?.met;

describe('the first shifts', () => {
  // Working if deliveries alone never finish the list: a mill left to itself
  // delivers, and signs nothing (capacityProposal.test.ts, 'nobody').
  it('are never done by a mill left to itself', () => {
    const shifts = Array.from({ length: FIRST_SHIFTS }, () => report(5));
    expect(firstShifts(shifts, report(5))).toMatchObject({
      met: { delivery: true, contract: false, buyer: false },
      done: false,
      deliveries: 5 * (FIRST_SHIFTS + 1),
    });
    // What an unsigned offer would have paid is measured, and is no contract.
    expect(met([report(1, [], { watched: [booking('grid'), booking('bakers')] })])).toEqual({
      delivery: true,
      contract: false,
      buyer: false,
    });
  });

  it('count a contract once it is paid, and a second buyer only when it is another', () => {
    expect(met([report(0)])).toEqual({ delivery: false, contract: false, buyer: false });
    expect(met([report(1, [booking('grid', false), booking('bakers', false)])])?.contract).toBe(
      false
    );
    const again = met([report(1, [booking('grid')]), report(1, [booking('grid')])]);
    expect(again).toEqual({ delivery: true, contract: true, buyer: false });
    // The shift under way counts too.
    const { done, buyers, net } = firstShifts(
      [report(1, [booking('grid')])],
      report(0, [booking('growers')])
    )!;
    expect([done, buyers, net]).toEqual([true, 2, 2000]);
  });

  it('start with the first closed shift and end with the seventh', () => {
    expect(firstShifts([], report(1))).toBeNull();
    const shifts = Array.from({ length: FIRST_SHIFTS }, () => report(1));
    expect(firstShifts(shifts, null)).not.toBeNull();
    expect(firstShifts([...shifts, report(1)], null)).toBeNull();
  });

  it('do not come back for an old mill whose save kept only its last reports', () => {
    // A mill opens at 10:00, so its first shift is four hours and the rest eight.
    const ending = (shift: number) => ({
      ...report(1),
      endedAtMinute: 240.25 + (shift - 1) * 480,
    });
    expect(firstShifts([2, 3, 4, 5, 6, 7].map(ending), null)).not.toBeNull();
    expect(firstShifts([3, 4, 5, 6, 7, 8].map(ending), null)).toBeNull();
    expect(firstShifts([30].map(ending), null)).toBeNull();
  });

  it('read a report from before its figures were kept', () => {
    const bare = { id: 'old' } as unknown as ShiftCampaignReport;
    expect(firstShifts([bare], null)).toMatchObject({ done: false, deliveries: 0, net: 0 });
  });
});
