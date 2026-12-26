/**
 * FE4: a standing instruction marked the card, so the challenge names it in
 * both languages, and names it again wherever it argues for another answer.
 */
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PartnerProposalCards } from './PartnerProposalCards';
import { setLocale } from '../i18n';
import {
  raiseProposals,
  type DockOrder,
  type PlantWorld,
  type PricedOption,
} from '../simulation/partnerProposals';
import { supposedTrouble, whatWouldChange } from '../simulation/partnerQuestions';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';

const base: PlantWorld = {
  sessionId: 's',
  minute: 0,
  units: [],
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
};
/** One order in hand and an offer whose rush order is late, and later still if a truck is missed. */
const early = (inHand: Partial<DockOrder> = {}): PlantWorld => ({
  ...base,
  peakTariff: true,
  commitment: {
    canTakeEarly: true,
    dock: {
      orders: [
        {
          remainingKg: 3000,
          dueAtMinute: 400,
          priority: 'normal',
          product: 'flour',
          programme: 'first',
          reachable: true,
          active: true,
          ...inHand,
        },
      ],
      nextTruckInMinutes: 10,
      cycleMinutes: 81,
      capacityKg: 5000,
      latestProgramme: 'first',
    },
    offer: {
      programmeNumber: 2,
      programmeCount: 1,
      committedKg: 11500,
      revenue: 9000,
      lateMinutes: 0,
      orders: [
        { kg: 2500, dueInMinutes: 1, priority: 'critical', product: 'flour', latePerKgHour: 0.07 },
        { kg: 3000, dueInMinutes: 300, priority: 'high', product: 'semolina', latePerKgHour: 0.03 },
        { kg: 6000, dueInMinutes: 420, priority: 'normal', product: 'flour', latePerKgHour: 0.02 },
      ],
    },
  },
});
const grain = (over: Partial<NonNullable<PlantWorld['intake']>> = {}): PlantWorld => ({
  ...base,
  intake: {
    deliveryIndex: 1,
    amountKg: 4000,
    supplier: null,
    cropYear: 1,
    cropKind: 'wet',
    moisturePct: 18,
    proteinPct: 12.5,
    fallingNumberS: 200,
    siloId: 'a',
    blendSiloId: 'b',
    base: 97,
    straightPenalty: 1,
    blendPenalty: 0,
    refusePenalty: 0,
    openMinimums: [95],
    refusalFee: 40,
    shortMinutes: 0,
    ...over,
  },
});
const raise = (world: PlantWorld) => raiseProposals(world, [], () => 'p')[0];
const show = (card: ReturnType<typeof raise>) => {
  usePartnerProposalStore.getState().setProposals([card], 1);
  render(<PartnerProposalCards show="cards" />);
};
const ask = (question: string) => fireEvent.click(screen.getByRole('button', { name: question }));

afterEach(() => {
  cleanup();
  usePartnerProposalStore.getState().reset();
  setLocale('en');
});

it.each([
  ['energy', early(), 'Avoid peak tariffs', 'Evitar tarifa de ponta'],
  ['reserve', early(), 'Decline early programmes', 'Recusar programas antecipados'],
  ['surplus', early(), 'Profit before deadlines', 'Lucro antes dos prazos'],
  ['quality', grain(), 'Blend for grade', 'Misturar para manter a nota'],
  [
    'growers',
    grain({ straightPenalty: 5, blendSiloId: null, blendPenalty: null }),
    'Keep every lot',
    'Aceitar todos os lotes',
  ],
] as const)('names the %s instruction in both languages', (mandate, world, en, pt) => {
  const card = raise({ ...world, mandate });
  expect(card.instruction).toBe(mandate);
  show(card);
  ask('Why this one?');
  expect(screen.getByText(`Your instruction “${en}” set this recommendation.`)).toBeVisible();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(`Sua instrução “${pt}” definiu esta recomendação.`)).toBeVisible();
});

it('names the instruction wherever it argues for the answer that was not marked', () => {
  const net = (options: readonly PricedOption[]) =>
    options.find(({ id }) => id === 'take')!.price.net;
  // The order in hand is dear when late: the sale pays today, and loses money once a missed
  // truck pushes that order past its time.
  const card = raise({ ...early({ dueAtMinute: 100, latePerKgHour: 1 }), mandate: 'surplus' });
  expect(net(card.options)).toBeGreaterThan(0);
  expect(net(supposedTrouble(card)!.options)).toBeLessThan(0);
  expect(card).toMatchObject({ defaultOptionId: 'take', instruction: 'surplus' });
  expect(supposedTrouble(card)!.marked).toBe('wait');
  expect(whatWouldChange(card)).toMatchObject({ by: 'flip', to: 'wait' });
  show(card);
  const named = 'Your instruction “Profit before deadlines” set this recommendation.';
  ask('What if we miss the next truck?');
  expect(screen.getByText(/switch to “Wait”/)).toBeVisible();
  expect(screen.getByText(named)).toBeVisible();
  ask('What would change your mind?');
  expect(screen.getByText(/I’d mark “Wait”/)).toBeVisible();
  expect(screen.getByText(named)).toBeVisible();
  act(() => setLocale('pt-BR'));
  expect(
    screen.getByText('Sua instrução “Lucro antes dos prazos” definiu esta recomendação.')
  ).toBeVisible();
});
