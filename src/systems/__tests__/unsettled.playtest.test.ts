/**
 * The unsettled mill on the real tick (finding GW1): an instrument beside
 * plantMeasure.playtest.test.ts on the same plantDriver.ts. Inert in the
 * ordinary suite: it runs only when MILLOS_PLANT_UNSETTLED_OUT names a file.
 * MILLOS_PLANT_UNSETTLED_ARMS picks arms by label, separated by commas
 * (`<how>-<seed>`; absent, all of them); a second run on one file adds its arms.
 *
 * Every arm signs the same charter (crop held typical) and leaves every kind
 * but the two a truck prices to the partner: taking the next programme early,
 * and the programme's size. Those cards are met one way per arm:
 *   agree    the partner's mark, pressed as the card opens
 *   ring     the haulier rung first, then the mark on the card as priced again
 *   against  always the other answer
 *   leave    never answered: an early programme runs the partner's mark, a size stays ordinary
 * and `settled` leaves everything on a settled charter.
 *
 * Written per arm: late and forfeited orders, net and grades, and per card the
 * road it met, whether the partner knew it, its mark as raised and at the end,
 * the answer, and the answer an hour on that the record calls better.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { extractDockPredicates, extractRoster, LINE_RATE, runPolicy } from './plantDriver';
import { canRingHaulier, haulierRingsIn, knownRoad, ringHaulier } from '../unsettledRuntime';
import { roadPace, roadStretch, roadUnknown } from '../../simulation/unsettled';
import { cardRoad } from '../../simulation/unsettledProposal';
import type { PartnerProposal } from '../../simulation/partnerProposals';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';

vi.setConfig({ testTimeout: 3_600_000 });

const OUT = process.env.MILLOS_PLANT_UNSETTLED_OUT;
const SHIFTS = Number(process.env.MILLOS_PLANT_MEASURE_SHIFTS ?? 5);
/** Fixed before any run on the plant; nobody looked at their roads first. */
const SEEDS = [101, 102, 103, 104];

const HOW: Record<string, (card: PartnerProposal) => string | null> = {
  agree: (card) => card.defaultOptionId,
  ring: (card) => {
    if (!roadUnknown(cardRoad(card))) return card.defaultOptionId;
    if (haulierRingsIn() === null && canRingHaulier(card)) ringHaulier();
    return haulierRingsIn() === null ? card.defaultOptionId : null;
  },
  against: (card) => card.options.find((option) => option.id !== card.defaultOptionId)?.id ?? null,
  leave: () => null,
};
const ARMS = [
  ...SEEDS.flatMap((seed) => ['agree', 'ring', 'against'].map((how) => `${how}-${seed}`)),
  'leave-101',
  'settled-101',
];

interface Met {
  kind: string;
  minute: number;
  road: string;
  /** The partner knew this shift's road when it raised the card. */
  knew: boolean;
  raisedMark: string;
  mark: string;
  answer?: string;
  by?: string;
  best?: string | null;
  expected?: { net?: number; late?: number };
  came?: { net?: number; late?: number };
}

describe.skipIf(!OUT)('an unsettled mill, answered four ways', () => {
  const output: { shifts: number; arms: Record<string, unknown> } =
    OUT && existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { shifts: SHIFTS, arms: {} };
  const wanted = process.env.MILLOS_PLANT_UNSETTLED_ARMS?.split(',').filter(Boolean) ?? ARMS;

  it.each(wanted)('arm %s', (label) => {
    const [how, seedText] = label.split('-');
    const seed = Number(seedText);
    const met = new Map<string, Met>();
    const result = runPolicy(
      {
        label,
        accepts: false,
        repairs: false,
        lineRate: LINE_RATE,
        service: false,
        proposals: 'leave',
        charter: 'typical',
        ...(how === 'settled' ? {} : { unsettled: { seed, answer: HOW[how] } }),
      },
      STANDARD_GAME_SPEED,
      SHIFTS,
      extractRoster(),
      extractDockPredicates(),
      () => {
        const { gameDay, gameTime } = useGameSimulationStore.getState();
        for (const card of usePartnerProposalStore.getState().proposals) {
          if (card.kind !== 'commitment' && card.kind !== 'size') continue;
          let seen = met.get(card.id);
          if (!seen) {
            seen = {
              kind: card.kind,
              minute: Math.round(card.raisedAtMinute),
              road:
                how === 'settled'
                  ? 'settled'
                  : roadPace(seed, roadStretch(gameDay * 1440 + gameTime * 60)),
              knew: (cardRoad(card)?.pace ?? null) !== null,
              raisedMark: card.defaultOptionId,
              mark: card.defaultOptionId,
            };
            met.set(card.id, seen);
          }
          seen.mark = card.defaultOptionId;
          if (!card.resolution) continue;
          seen.answer = card.resolution.optionId;
          seen.by = card.resolution.decidedBy;
          if (!card.comparison) continue;
          const figures = (options: PartnerProposal['options']) => {
            const more = options.find(
              ({ id }) => id === 'take' || id === 'larger-programme'
            )?.price;
            return { net: more?.net, late: more?.lateOrders };
          };
          seen.best = card.comparison.bestOptionId;
          seen.expected = figures(card.options);
          seen.came = figures(card.comparison.prices);
        }
      }
    );
    const whole = result.rows.filter((row) => !row.partial);
    const cards = [...met.values()];
    // Only a card the partner priced without the road tests its unread advice.
    const unread = cards.filter((card) => !card.knew && card.best);
    const summary = {
      onTime: result.totals.ordersOnTime,
      late: result.totals.ordersLate,
      forfeited: whole.reduce((sum, row) => sum + row.ordersForfeited, 0),
      net: result.totals.net,
      shippedKg: result.totals.shippedKg,
      grades: whole.map((row) => row.grade ?? '-').join(''),
      breakdowns: whole.reduce((sum, row) => sum + row.breakdowns, 0),
      cards: cards.length,
      unreadCompared: unread.length,
      unreadWon: unread.filter((card) => card.best === card.raisedMark).length,
      unreadLost: unread.filter((card) => card.best !== card.raisedMark).length,
      markMoved: cards.filter((card) => card.mark !== card.raisedMark).length,
    };
    output.arms[label] = { summary, cards, rows: result.rows, end: result.end };
    writeFileSync(OUT!, JSON.stringify(output, null, 1));
    process.stdout.write(`UNSETTLED ${label} ${JSON.stringify(summary)}\n`);
    expect(whole).toHaveLength(SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    // A road is never without a way out: trucks still leave in every shift.
    if (how !== 'settled')
      for (const row of whole) expect(row.shippingDepartures).toBeGreaterThan(0);
    // What was known at the end is this clock's, never a later shift's.
    expect(knownRoad().road === undefined).toBe(how === 'settled');
  });
});
