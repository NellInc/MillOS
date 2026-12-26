import { expect, it } from 'vitest';
import { extractDockPredicates, extractRoster, runPolicy, ARM_POLICY } from './plantDriver';
import { useOperationsCampaignStore as campaign } from '../../stores/operationsCampaignStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { nextDepartureInMinutes } from '../../simulation/partnerProposals';
import { signCapacity, setMandate, raiseCapacity } from '../millBook';
import { result, type Buyer, type Booking, type Mandate } from '../../simulation/millTerms';
import { shiftMargin } from '../../simulation/shiftReview';

// MILL_TERMS=1 npm test -- millTerms.playtest
it.skipIf(!process.env.MILL_TERMS)(
  'compares actual plant decisions at the same dock',
  () => {
    const roster = extractRoster(),
      dock = extractDockPredicates();
    function play(
      rate: number,
      buyer: Buyer | null,
      mandate: Mandate = 'balanced',
      installed?: string
    ) {
      let signed = false;
      const receipts: Booking[] = [];
      runPolicy(
        {
          ...ARM_POLICY.a,
          lineRate: rate,
          proposals: 'leave',
          ...(installed ? { charter: 'typical' as const, chroniclePlans: [installed] } : {}),
        },
        30,
        1,
        roster,
        dock,
        () => {
          const s = campaign.getState();
          if (!signed) {
            signed = true;
            if (mandate !== 'balanced') expect(setMandate(mandate)).toBe(true);
            if (buyer) expect(signCapacity(buyer)).toBe(true);
          }
          const last = s.shiftMetrics.book?.closed.at(-1);
          if (last && receipts.at(-1)?.start !== last.start) receipts.push(last);
        }
      );
      const state = campaign.getState();
      const net = shiftMargin(state.economics);
      const b = receipts[0];
      const fee = b ? result(b) : 0;
      process.stdout.write(
        JSON.stringify({ rate, buyer, mandate, fee, net, work: b?.work }) + '\n'
      );
      expect(receipts).toHaveLength(buyer ? 1 : 0);
      return { net, fee, work: b?.work };
    }
    for (const rate of [0.6, 0.8, 1.2]) {
      const control = play(rate, null);
      const grid = play(rate, 'grid'),
        bakery = play(rate, 'bakers'),
        mill = play(rate, 'growers');
      for (const run of [grid, bakery, mill]) expect(run.net - control.net).toBeCloseTo(run.fee, 4);
      expect(grid.work).toEqual(bakery.work);
      expect(grid.fee > 0).toBe(rate !== 1.2);
      expect(bakery.fee > 0).toBe(rate === 1.2);
      expect(mill.fee > 0).toBe(rate !== 0.6);
    }
    play(0.8, null, 'reserve');
    play(0.8, null, 'surplus');
    play(1.2, 'sifters', 'balanced', 'sifter-retrofit');
    play(1.2, 'carriers', 'balanced', 'haulage-agreement');
    play(1.2, 'premium', 'quality', 'blending-bins');
  },
  600000
);

it.skipIf(!process.env.MILL_SEQUENCE)(
  'carries a rolling book through handover and measures repeat work',
  () => {
    const roster = extractRoster(),
      dock = extractDockPredicates();
    for (const rate of [0.8, 1.2]) {
      const runs: Booking[] = [];
      let count = 0;
      runPolicy(
        {
          ...ARM_POLICY.a,
          lineRate: rate,
          proposals: 'leave',
          charter: 'typical',
          chroniclePlans: ['haulage-agreement'],
        },
        30,
        2,
        roster,
        dock,
        () => {
          const state = campaign.getState();
          const last =
            state.shiftMetrics.book?.closed.at(-1) ??
            state.reports.at(-1)?.metrics.book?.closed.at(-1);
          if (last && last.start !== runs.at(-1)?.start) runs.push(last);
          if (!state.shiftMetrics.book?.active && state.elapsedMinutes >= 30 && count < 7) {
            if (signCapacity(count < 2 ? 'bakers' : 'carriers')) count++;
          }
        }
      );
      process.stdout.write(
        JSON.stringify({
          rate,
          runs: runs.map((b) => [
            b.start,
            b.buyer,
            b.repeat,
            result(b),
            Math.round(b.work.packed),
            Math.round(b.work.shipped),
            Math.round(b.work.power),
          ]),
        }) + '\n'
      );
      expect(runs).toHaveLength(7);
      expect(runs[1].repeat).toBe(result(runs[0]) > 0);
      expect(new Set(runs.map((b) => b.start)).size).toBe(7);
    }
  },
  600000
);

it.skipIf(!process.env.MILL_ADAPT)(
  'compares reading stock and dock timing with repeating a single buyer',
  () => {
    const roster = extractRoster(),
      dock = extractDockPredicates();
    const totals: number[] = [];
    for (const style of ['bakers', 'grid', 'growers', 'adapt'] as const) {
      const runs: Booking[] = [];
      let next = 0;
      runPolicy({ ...ARM_POLICY.a, lineRate: 1.2, proposals: 'leave' }, 30, 3, roster, dock, () => {
        const s = campaign.getState(),
          book = s.shiftMetrics.book;
        const last = book?.closed.at(-1) ?? s.reports.at(-1)?.metrics.book?.closed.at(-1);
        if (last && last.start !== runs.at(-1)?.start) runs.push(last);
        if (book?.active) {
          const b = book.active;
          if (
            style === 'adapt' &&
            b.buyer === 'bakers' &&
            s.elapsedMinutes - b.start >= 45 &&
            b.work.packed >= 7000
          )
            raiseCapacity();
          return;
        }
        if (s.elapsedMinutes < next) return;
        next = s.elapsedMinutes + 5;
        const stock = useMaterialFlowStore
          .getState()
          .productionBatches.reduce(
            (kg, b) => kg + (b.disposition === 'released' ? b.availableKg : 0),
            0
          );
        const owed = s.orders.reduce(
          (kg, o) => kg + (o.status === 'cancelled' ? 0 : Math.max(0, o.requiredKg - o.shippedKg)),
          0
        );
        const due = nextDepartureInMinutes(useTruckScheduleStore.getState().truckSchedule.shipping);
        if (style !== 'adapt') signCapacity(style);
        else if (owed - stock >= 14000) signCapacity('bakers');
        else if (owed - stock >= 8500 && book?.invitations.includes('bakers'))
          signCapacity('bakers', true);
        else if (stock >= 4000 && due < 85)
          signCapacity('grid', !!book?.invitations.includes('grid') && due < 45);
      });
      totals.push(shiftMargin(campaign.getState().economics));
      process.stdout.write(
        JSON.stringify({
          style,
          net: totals.at(-1),
          runs: runs.map((b) => [
            Math.round(b.start),
            b.buyer,
            b.variant ?? b.repeat,
            result(b),
            Math.round(b.work.power),
            Math.round(b.work.shipped),
            Math.round(b.work.packed),
          ]),
        }) + '\n'
      );
      expect(runs.length).toBeGreaterThan(1);
    }
    expect(totals[3]).toBeGreaterThan(Math.max(...totals.slice(0, 3)));
  },
  600000
);

it.skipIf(!process.env.MILL_HANDOVER)(
  'settles the first trial on actual work, then shuts the opening until the next shift',
  () => {
    const roster = extractRoster(),
      dock = extractDockPredicates();
    const rate = 1.2;
    for (const [first, buyer] of [
      ['bakers', 'growers'],
      ['grid', 'grid'],
    ] as const) {
      for (const wait of [0, 45, 75, 165]) {
        let signed = false;
        let receipt: Booking | undefined;
        runPolicy(
          { ...ARM_POLICY.a, lineRate: rate, proposals: 'leave' },
          30,
          2,
          roster,
          dock,
          () => {
            const s = campaign.getState();
            const book = s.shiftMetrics.book;
            if (!book) {
              expect(signCapacity(first)).toBe(true);
              return;
            }
            const report = s.reports.at(-1);
            if (!report || receipt || book.active || s.elapsedMinutes - report.endedAtMinute < wait)
              return;

            if (!signed) {
              signed = signCapacity(buyer, false, report.id);
              return;
            }
            receipt = book.closed.at(-1);
            expect(signCapacity(buyer, false, report.id)).toBe(false);
          }
        );
        expect(receipt?.variant).toBe('trial');
        // The same hour rewards opposite choices as the dock and mill diverge.
        if (receipt) expect(result(receipt) > 0).toBe(wait === (buyer === 'grid' ? 45 : 75));
        if (receipt)
          process.stdout.write(
            JSON.stringify({
              rate,
              wait,
              trial: receipt.buyer,
              start: receipt.start,
              settled: result(receipt),
              work: receipt.work,
            }) + '\n'
          );
      }
    }
  },
  600000
);
