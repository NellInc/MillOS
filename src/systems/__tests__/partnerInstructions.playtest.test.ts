/**
 * The partner's standing instructions as ten-shift arms (finding FE8): the
 * no-input plant, with one instruction chosen before the first card. An
 * instruction that never leads `balanced` on net, lateness, energy or grade is
 * dominated and is not offered (simulation/millTerms.ts `offeredMandates`).
 *
 * Runs only with MILLOS_PLANT_INSTRUCTIONS_OUT=<file.json> set, on this file.
 * MILLOS_PLANT_INSTRUCTIONS_ARMS picks arms, separated by commas (absent: the
 * four that act without a charter). A second run on the same file adds its arms.
 * Energy is read a tonne shipped: a plant that ships less burns less in all.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { extractDockPredicates, extractRoster, LINE_RATE, round, runPolicy } from './plantDriver';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { emptyBook, type Mandate } from '../../simulation/millTerms';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import type { PartnerProposal } from '../../simulation/partnerProposals';

vi.setConfig({ testTimeout: 3_600_000 });

const OUT = process.env.MILLOS_PLANT_INSTRUCTIONS_OUT;
const SHIFTS = Number(process.env.MILLOS_PLANT_MEASURE_SHIFTS ?? 10);

describe.skipIf(!OUT)('the partner’s standing instructions', () => {
  const wanted = process.env.MILLOS_PLANT_INSTRUCTIONS_ARMS?.split(',').filter(Boolean) ?? [
    'balanced',
    'reserve',
    'surplus',
    'energy',
  ];
  const output: { shifts: number; arms: Record<string, unknown> } =
    OUT && existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { shifts: SHIFTS, arms: {} };

  it.each(wanted)('arm %s', (label) => {
    const cards = new Map<string, PartnerProposal>();
    const result = runPolicy(
      {
        label,
        accepts: false,
        repairs: false,
        lineRate: LINE_RATE,
        service: false,
        proposals: 'leave',
      },
      STANDARD_GAME_SPEED,
      SHIFTS,
      extractRoster(),
      extractDockPredicates(),
      () => {
        // Written straight to the book, so a retired instruction can still be measured.
        const { shiftMetrics } = useOperationsCampaignStore.getState();
        if (label !== 'balanced' && shiftMetrics.book?.mandate !== label)
          useOperationsCampaignStore.setState({
            shiftMetrics: {
              ...shiftMetrics,
              book: { ...(shiftMetrics.book ?? emptyBook()), mandate: label as Mandate },
            },
          });
        for (const proposal of usePartnerProposalStore.getState().proposals)
          if (proposal.kind === 'commitment') cards.set(proposal.id, proposal);
      }
    );
    const whole = result.rows.filter((row) => !row.partial);
    const asked = [...cards.values()];
    const summary = {
      net: result.totals.net,
      onTime: result.totals.ordersOnTime,
      late: result.totals.ordersLate,
      overdueOpen: result.totals.ordersOverdueOpen,
      forfeited: result.totals.ordersForfeited,
      latePenalties: result.totals.latePenalties,
      grades: whole.map((row) => row.grade ?? '-').join(''),
      shippedKg: result.totals.shippedKg,
      energyCost: result.totals.energyCost,
      energyPerTonne: round((result.totals.energyCost / result.totals.shippedKg) * 1000, 3),
      programmes: result.end.programmesAccepted,
      cards: asked.length,
      // An arm with none is inert, not beaten.
      instructed: asked.filter((card) => card.instruction).length,
      taken: asked.filter((card) => card.resolution?.optionId === 'take').length,
      mandateAtEnd: useOperationsCampaignStore.getState().shiftMetrics.book?.mandate ?? null,
    };
    output.arms[label] = { summary, nets: whole.map((row) => row.net) };
    writeFileSync(OUT!, JSON.stringify(output, null, 1));
    process.stdout.write(`${label} ${JSON.stringify(summary)}\n`);
    expect(whole).toHaveLength(SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
  });
});
