import { writeFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { MEASURED_PLANT } from '../../chronicle/measuredPlant';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { projectDock } from '../../simulation/partnerProposals';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { dockState } from '../partnerProposalRuntime';
import {
  extractDockPredicates,
  extractRoster,
  LINE_RATE,
  runPolicy,
  TICK_SECONDS,
} from './plantDriver';

// The opening 10:00 to 14:00 window of the partner instrument. Its four
// hours are not comparable with the eight-hour MEASURED_PLANT reference.
it('balances the opening shift and measures the first 90 minutes of dock advice', () => {
  const seed = 21;
  let state = seed;
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  });
  let deadline = 0;
  let startKg = 0;
  let expectedKg = 0;
  let actualKg: number | undefined;
  const policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    service: false,
    lineRate: LINE_RATE,
    proposals: 'leave',
  } as const;
  try {
    const result = runPolicy(
      policy,
      STANDARD_GAME_SPEED,
      0,
      extractRoster(),
      extractDockPredicates(),
      () => {
        const now = useOperationsCampaignStore.getState().elapsedMinutes;
        const shipped = useMaterialFlowStore.getState().shippedKg;
        if (!deadline) {
          deadline = now + 90;
          startKg = shipped;
          const dock = dockState(undefined);
          for (const legs of projectDock(dock.orders, dock, now).shipments)
            for (const leg of legs) if (leg.at <= deadline) expectedKg += leg.kg;
        }
        if (now >= deadline && actualKg === undefined) actualKg = shipped - startKg;
      }
    );
    const [opening] = result.rows;
    expect(result.rows).toHaveLength(1);
    expect(opening.partial).toBe(true);
    // Shift closure samples the clock at tick boundaries. Use the instrument's
    // one-tick tolerance, and require the ledger to account for every tick.
    const tickMinutes = (TICK_SECONDS * STANDARD_GAME_SPEED) / 60;
    expect(opening.windowMinutes).toBeGreaterThanOrEqual(240);
    expect(opening.windowMinutes).toBeLessThanOrEqual(240 + tickMinutes);
    expect(opening.windowMinutes).toBe(opening.gameMinutesTicked);
    expect(opening.shippedKg).toBeGreaterThan(0);
    expect(opening.dispatchedKgReported).toBeCloseTo(opening.shippedKg, 1);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(1);
    expect(result.end.fetchCalls).toBe(0);
    expect(Number.isFinite(opening.net)).toBe(true);
    expect(Number.isFinite(actualKg)).toBe(true);
    expect(expectedKg).toBeGreaterThan(0);
    expect(actualKg).toBeGreaterThan(0);
    const output = process.env.MILLOS_COMPACT_OUT;
    if (output)
      writeFileSync(
        output,
        JSON.stringify(
          {
            revision: process.env.GITHUB_SHA ?? null,
            seed,
            policy,
            pace: STANDARD_GAME_SPEED,
            opening,
            fullShiftReference: MEASURED_PLANT,
            forecast: {
              horizonMinutes: 90,
              deadline,
              expectedKg,
              actualKg,
              errorKg: expectedKg - actualKg!,
            },
          },
          null,
          2
        )
      );
  } finally {
    random.mockRestore();
  }
}, 120_000);
