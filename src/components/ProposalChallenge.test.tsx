import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PartnerProposalCards } from './PartnerProposalCards';
import { setLocale } from '../i18n';
import {
  compareProposal,
  raiseProposals,
  resolveProposal,
  type PlantWorld,
} from '../simulation/partnerProposals';
import { fileComparison } from '../simulation/partnerMemory';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';

const world: PlantWorld = {
  sessionId: 's',
  minute: 0,
  units: [],
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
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
        {
          kg: 2500,
          dueInMinutes: 60,
          priority: 'critical',
          product: 'flour',
          latePerKgHour: 0.07,
        },
        { kg: 3000, dueInMinutes: 300, priority: 'high', product: 'semolina', latePerKgHour: 0.03 },
        { kg: 6000, dueInMinutes: 420, priority: 'normal', product: 'flour', latePerKgHour: 0.02 },
      ],
    },
  },
};
afterEach(() => {
  cleanup();
  usePartnerProposalStore.getState().reset();
  setLocale('en');
});

const WHY = 'Why this one?';
const CHANGE = 'What would change your mind?';
const LAST = 'How did the last one turn out?';
const MISS = 'What if we miss the next truck?';
const LOWER = 'What if the line scores one point lower?';
const ask = (question: string) => fireEvent.click(screen.getByRole('button', { name: question }));

/** Raises the card, asks one thing about it, and checks that asking answered nothing. */
function challenge(snapshot: PlantWorld, question = WHY, legacy = false) {
  const proposals = raiseProposals(snapshot, [], () => 'p');
  if (legacy && 'dock' in proposals[0].facts) delete proposals[0].facts.dock;
  usePartnerProposalStore.getState().setProposals(proposals, 1);
  const before = structuredClone(proposals);
  render(<PartnerProposalCards show="cards" />);
  ask(question);
  expect(usePartnerProposalStore.getState().proposals).toEqual(before);
  return before[0];
}

it('reconsiders after a missed truck, without changing the actual default or answering', () => {
  expect(challenge(world, MISS).defaultOptionId).toBe('take');
  expect(screen.getByText(/switch to “Wait”/)).toBeVisible();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/mudaria para “Esperar”/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Aceitar já/ })).toHaveAttribute(
    'data-default',
    'true'
  );
  ask('Por que esta?');
  expect(screen.getByText(/5.000 kg/)).toBeVisible();
  expect(screen.getByText(/“Aceitar já” rende £.* a mais que “Esperar”/)).toBeVisible();
});

it('gives one answer at a time, by keyboard as by touch, and closes on a second press', () => {
  challenge(world);
  const button = (name: string) => screen.getByRole('button', { name });
  expect(button(WHY)).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText(/No stock reading/)).toBeVisible();
  expect(screen.getByText(/“Take it now” nets £[\d,.]+ more than “Wait”/)).toBeVisible();
  // The plant's clock, not the campaign's own count of minutes.
  expect(screen.getByText(/^At the offer, 10:00:/)).toBeVisible();
  ask(CHANGE);
  expect(button(WHY)).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText(/No stock reading/)).toBeNull();
  expect(screen.getByText(/^If the next truck came in/)).toBeVisible();
  for (const question of [WHY, CHANGE, MISS])
    expect(button(question).className).toContain('min-h-11');
  ask(CHANGE);
  expect(screen.queryByText(/^If the next truck came in/)).toBeNull();
});

it('brings the answer into view, and asks about the last one only once there was one', () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  try {
    challenge(world);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts.at(-1)).toHaveTextContent(/nets £/);
    expect(screen.queryByRole('button', { name: LAST })).toBeNull();
  } finally {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  }
});

it('names the nearest change that would move the mark', () => {
  challenge(world, CHANGE);
  // 10 min to the truck here; a missed one (91 min) moves it, so a nearer time does too.
  const said = screen.getByText(
    /^If the next truck came in \d+ min instead of 10, I’d mark “Wait”\.$/
  );
  const minutes = Number(/in (\d+) min/.exec(said.textContent!)![1]);
  expect(minutes).toBeGreaterThan(10);
  expect(minutes).toBeLessThanOrEqual(91);
});

it('says how the last judged card turned out, and that it was wrong', () => {
  const lot = grain({ straightPenalty: 1 });
  const [first] = raiseProposals(lot, [], () => 'p0');
  expect(first.defaultOptionId).toBe('accept');
  // Asked and answered with the partner's mark; an hour on the line had weakened.
  const weaker = { ...lot, minute: 65, intakeOutcome: { base: 95.5, openMinimums: [95] } };
  const compared = compareProposal(
    resolveProposal(first, 'accept', 'operator', 5, true),
    weaker,
    65
  );
  const store = usePartnerProposalStore.getState();
  store.setMemory(
    fileComparison(undefined, compared, {
      session: 's',
      shiftKey: 'day-0-morning',
      latestReport: null,
    })
  );
  challenge(grain({ deliveryIndex: 2 }), LAST);
  expect(
    screen.getByText('I marked “Accept lot”. I was wrong: “Blend” came out better.')
  ).toBeVisible();
});

it('says an answer was agreed, and that no price would change it', () => {
  const card = challenge({ ...grain({ straightPenalty: 1 }), agreements: { intake: 'blend' } });
  expect(card).toMatchObject({ defaultOptionId: 'blend', agreed: 'accept' });
  expect(screen.getByText('Marked as we agreed: “Blend”')).toBeVisible();
  expect(
    screen.getByText('We agreed on “Blend” for these. My own answer would be “Accept lot”.')
  ).toBeVisible();
  ask(CHANGE);
  expect(screen.getByText('No price would. We agreed on “Blend” for these.')).toBeVisible();
});

// FE4: the mark came from the player's own standing instruction, and the
// challenge argued the partner's rule against it as though nobody had asked.
it.each([
  {
    mandate: 'reserve' as const,
    en: 'Decline early programmes',
    pt: 'Recusar programas antecipados',
  },
  { mandate: 'energy' as const, en: 'Avoid peak tariffs', pt: 'Evitar tarifa de ponta' },
])('names the $mandate instruction and never argues for the other answer', (row) => {
  const card = challenge({ ...world, mandate: row.mandate, peakTariff: true });
  expect(card.defaultOptionId).toBe('wait');
  expect(screen.getByText(`Your instruction “${row.en}” set this recommendation.`)).toBeVisible();
  expect(screen.queryByText(/nets £/)).toBeNull();
  ask(CHANGE);
  expect(
    screen.getByText(
      `Nothing near these figures would. Your instruction “${row.en}” decides this one.`
    )
  ).toBeVisible();
  // A missed truck changes nothing the instruction decides.
  ask(MISS);
  expect(screen.getByText(/still choose “Wait”/)).toBeVisible();
  expect(screen.queryByText(/switch to/)).toBeNull();
  act(() => setLocale('pt-BR'));
  ask('Por que esta?');
  expect(screen.getByText(`Sua instrução “${row.pt}” definiu esta recomendação.`)).toBeVisible();
});

it('names the surplus instruction where the partner alone would have waited', () => {
  const late = structuredClone(world);
  late.commitment!.offer!.orders = late.commitment!.offer!.orders.map((order, i) => ({
    ...order,
    latePerKgHour: 1e-6,
    ...(i === 0 ? { dueInMinutes: 1 } : {}),
  }));
  expect(challenge({ ...late, mandate: 'surplus' }).defaultOptionId).toBe('take');
  expect(
    screen.getByText('Your instruction “Profit before deadlines” set this recommendation.')
  ).toBeVisible();
  expect(screen.queryByText(/at risk of lateness/)).toBeNull();
});

const grain = (over: Partial<NonNullable<PlantWorld['intake']>> = {}): PlantWorld => ({
  ...world,
  commitment: undefined,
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
it.each([
  {
    mandate: 'quality' as const,
    over: {},
    marked: 'blend',
    name: 'Blend for grade',
    still: /still choose “Blend”/,
  },
  {
    mandate: 'growers' as const,
    over: { straightPenalty: 5, blendSiloId: null, blendPenalty: null },
    marked: 'accept',
    name: 'Keep every lot',
    still: /still choose “Accept/,
  },
])('names the $mandate instruction on a grain lot', ({ mandate, over, marked, name, still }) => {
  expect(challenge({ ...grain(over), mandate }).defaultOptionId).toBe(marked);
  expect(screen.getByText(`Your instruction “${name}” set this recommendation.`)).toBeVisible();
  ask(LOWER);
  expect(screen.getByText(still)).toBeVisible();
  expect(screen.queryByText(/switch to/)).toBeNull();
});

it('names none where the partner decided, and claims no choice for an older instructed card', () => {
  challenge(world);
  expect(screen.queryByText(/Your instruction/)).toBeNull();
  expect(screen.getByText(/nets £/)).toBeVisible();
  cleanup();
  const [card] = raiseProposals({ ...world, mandate: 'reserve' }, [], () => 'p');
  delete card.instruction;
  usePartnerProposalStore.getState().setProposals([card], 1);
  render(<PartnerProposalCards show="cards" />);
  ask(WHY);
  expect(screen.getByText('I no longer have the rule that marked this card.')).toBeVisible();
  expect(screen.queryByText(/nets £/)).toBeNull();
  ask(CHANGE);
  expect(screen.getByText('I no longer have the rule that marked this card.')).toBeVisible();
  ask(MISS);
  expect(screen.queryByText(/still choose|switch to/)).toBeNull();
  expect(screen.getByText(/^Take it now:/)).toBeVisible();
});

it('withholds a dock forecast when the saved offer lacks a schedule', () => {
  challenge(world, WHY, true);
  expect(screen.getByText(/no dock schedule/)).toBeVisible();
  expect(screen.queryByRole('button', { name: MISS })).toBeNull();
});

it('shows the grade objection and reprices the lot against a weaker line', () => {
  expect(
    challenge({
      ...world,
      commitment: undefined,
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
        straightPenalty: 3,
        blendPenalty: 2,
        refusePenalty: 0,
        openMinimums: [95],
        refusalFee: 40,
        shortMinutes: 0,
      },
    }).defaultOptionId
  ).toBe('blend');
  expect(
    screen.getByText('“Accept lot” risks missing an order that “Blend” can cover.')
  ).toBeVisible();
  expect(screen.getByText(/Protein 12.5%/)).toBeVisible();
  ask(LOWER);
  expect(screen.getByText(/switch to/)).toBeVisible();
});
