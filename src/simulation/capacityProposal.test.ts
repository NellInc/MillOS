import { describe, expect, it } from 'vitest';
import { boundProposals } from '../stores/partnerProposalStore';
import {
  bestOffer,
  CAPACITY_WINDOW_MINUTES,
  capacityOffer,
  type CapacityOffer,
  type CapacityWorld,
} from './capacityProposal';
import { offer, type Buyer } from './millTerms';
import {
  choiceAtClose,
  compareProposal,
  decidedAtClose,
  MAX_RESOLVED_PROPOSALS,
  priceOption,
  proposalEffect,
  raiseProposals,
  resolveProposal,
  repriceOnForecast,
  sanitizeProposal,
  withdrawProposal,
  type PartnerProposal,
  type PlantWorld,
} from './partnerProposals';
import { formatProposalPrice, proposalReasonText } from './partnerProposalText';
import { describeProposalRecord } from './shiftReview';

type Card = PartnerProposal<'capacity'>;
const quote = (buyer: Buyer, kg: number, kwh = 400, repeat = false): CapacityOffer =>
  capacityOffer(offer(buyer, 0, repeat), { kg, kwh });
const world = (capacity: Partial<CapacityWorld> | null, minute = 700): PlantWorld => ({
  sessionId: 'session-1',
  minute,
  programme: { canAccept: false, programmeCount: 2, lastAcceptedBy: null, offer: null },
  units: [],
  capacity: capacity && {
    shiftStart: 600,
    offers: [quote('grid', 5000)],
    settledAt: null,
    active: null,
    ...capacity,
  },
});
const ask = (at: PlantWorld, history: PartnerProposal[] = [], settled: string[] = []) =>
  raiseProposals(at, history, (index) => `proposal-${history.length + index + 1}`, settled).filter(
    (proposal): proposal is Card => proposal.kind === 'capacity'
  );
const answered = (card: Card, optionId: string, atMinute = 705) =>
  resolveProposal(
    card,
    optionId,
    optionId === 'sign-contract' ? 'operator' : 'nobody',
    atMinute,
    true
  );

describe('a buyer’s contract as the partner’s card', () => {
  it('carries one buyer, the one that nets most, and advises signing when the forecast meets it', () => {
    const [card, ...others] = ask(
      world({ offers: [quote('growers', 16_000), quote('grid', 5000), quote('bakers', 13_000)] })
    );
    expect(others).toEqual([]);
    expect(card.facts).toMatchObject({ buyer: 'grid', targetKg: 4000, fee: 205, penalty: 95 });
    expect(card.options.map(({ id, price }) => [id, price.net ?? 0])).toEqual([
      ['sign-contract', 205],
      ['no-contract', 0],
    ]);
    expect(card.defaultOptionId).toBe('sign-contract');
    expect(card.windowMinutes).toBe(CAPACITY_WINDOW_MINUTES);
  });

  it('advises signing nothing when the forecast falls short or runs over the grid’s limit', () => {
    const [short] = ask(world({ offers: [quote('grid', 3700)] }));
    expect(short.defaultOptionId).toBe('no-contract');
    expect(short.options[0].price).toMatchObject({ net: -95, currency: 95 });
    const [over] = ask(world({ offers: [quote('grid', 5000, 611)] }));
    expect(over.defaultOptionId).toBe('no-contract');
    expect(priceOption('capacity', 'sign-contract', over.facts).net).toBe(-95);
  });

  it('asks only about work within reach: nine tenths of the target', () => {
    expect(ask(world({ offers: [quote('grid', 3599)] }))).toEqual([]);
    expect(ask(world({ offers: [quote('grid', 3600)] }))).toHaveLength(1);
    expect(bestOffer([quote('grid', 10)], 0)?.buyer).toBe('grid');
  });

  it('is never raised while a contract runs or nothing can be signed', () => {
    expect(ask(world(null))).toEqual([]);
    expect(ask(world({ active: { buyer: 'bakers', start: 650 } }))).toEqual([]);
    expect(ask(world({ offers: [] }))).toEqual([]);
  });

  it('signs nothing when nobody answers, whatever it advised', () => {
    const [card] = ask(world({}));
    expect(card.defaultOptionId).toBe('sign-contract');
    expect([choiceAtClose(card), decidedAtClose(card)]).toEqual(['no-contract', 'nobody']);
    expect(proposalEffect('capacity', 'no-contract', card.facts)).toEqual({
      type: 'watch-capacity',
      buyer: 'grid',
      call: false,
    });
    expect(proposalEffect('capacity', 'sign-contract', card.facts)).toMatchObject({
      type: 'sign-capacity',
    });
  });
});

describe('while it waits for an answer', () => {
  it('follows the forecast once that moves its advice', () => {
    const [card] = ask(world({ offers: [quote('grid', 5000)] }));
    expect(card.defaultOptionId).toBe('sign-contract');
    // Still enough: the same card, so nothing on it flickers.
    expect(repriceOnForecast(card, [quote('grid', 4200)])).toBe(card);
    // The truck it counted on has gone.
    const late = repriceOnForecast(card, [quote('grid', 1200)]);
    expect(late).toMatchObject({ defaultOptionId: 'no-contract', facts: { workKg: 1200 } });
    expect(late.options.find((option) => option.id === 'sign-contract')?.price.net).toBe(-95);
    expect(repriceOnForecast(late, [quote('grid', 5000)]).defaultOptionId).toBe('sign-contract');
    // Another buyer's forecast, and a card already answered, change nothing.
    expect(repriceOnForecast(card, [quote('bakers', 0)])).toBe(card);
    const done = answered(card, 'no-contract');
    expect(repriceOnForecast(done, [quote('grid', 1200)])).toBe(done);
  });
});

describe('how often it asks', () => {
  it('asks once a shift, and never again about a buyer turned down in it', () => {
    const [card] = ask(world({}));
    const history = [answered(card, 'no-contract')];
    expect(ask(world({}, 720), history)).toEqual([]);
    // A contract signed in the book has settled since: one more ask, another buyer.
    const settled = { settledAt: 900, offers: [quote('grid', 5000), quote('growers', 16_000)] };
    expect(ask(world(settled, 905), history).map((next) => next.facts.buyer)).toEqual(['growers']);
    expect(ask(world({ ...settled, offers: [quote('grid', 5000)] }, 905), history)).toEqual([]);
    // The next shift starts afresh.
    expect(ask(world({ shiftStart: 1080 }, 1085), history)).toHaveLength(1);
  });

  it('leaves the card still open from the shift before as the only one', () => {
    const [card] = ask(world({}));
    expect(card.status).toBe('open');
    expect(ask(world({ shiftStart: 1080 }, 1085), [card])).toEqual([]);
  });

  it('asks once more after a contract settles, the same buyer included, then stops', () => {
    const [first] = ask(world({}));
    const history: PartnerProposal[] = [answered(first, 'sign-contract')];
    expect(ask(world({ settledAt: 650 }, 830), history)).toEqual([]);
    const again = { settledAt: 825, offers: [quote('grid', 5000, 400, true)] };
    const [second] = ask(world(again, 830), history);
    expect(second.facts).toMatchObject({ buyer: 'grid', targetKg: 5000, fee: 325 });
    history.push(answered(second, 'sign-contract', 835));
    expect(ask(world({ ...again, settledAt: 960 }, 970), history)).toEqual([]);
  });

  it('counts a card whose record has left the list', () => {
    const [card] = ask(world({}));
    expect(ask(world({}, 760), [], [`capacity:${card.subject}`])).toEqual([]);
  });
});

describe('its record', () => {
  const measured = (kg: number, kwh: number, start = 705) => ({
    ...offer('grid', start, false),
    work: { grain: 0, packed: 0, shipped: kg, power: kwh, screened: 0, premium: 0 },
  });

  it('says what the meters measured, signed or not, in both languages', () => {
    const [card] = ask(world({}));
    const signed = compareProposal(
      answered(card, 'sign-contract'),
      { ...world({}), capacitySettled: { signed: [measured(2500, 400)], unsigned: [] } },
      826
    );
    expect(signed.comparison).toMatchObject({ bestOptionId: 'no-contract' });
    expect(describeProposalRecord(signed, 'en')).toBe(
      'You signed with Grid operator and paid a £95 penalty.'
    );
    const left = compareProposal(
      answered(card, 'no-contract'),
      { ...world({}), capacitySettled: { signed: [], unsigned: [measured(5000, 400)] } },
      826
    );
    expect(left.comparison).toMatchObject({ bestOptionId: 'sign-contract' });
    expect(describeProposalRecord(left, 'en')).toBe(
      'No answer to Grid operator. Signing would have earned £205.'
    );
    expect(describeProposalRecord(left, 'pt-BR')).toBe(
      'Operador da rede elétrica: sem resposta. Assinar teria rendido £205.'
    );
  });

  it('is never dropped from the list before it is compared', () => {
    const [card] = ask(world({}));
    const waiting = answered(card, 'no-contract');
    const others = Array.from({ length: MAX_RESOLVED_PROPOSALS + 6 }, (_, index) =>
      withdrawProposal({ ...card, id: `other-${index}`, subject: `capacity-0-1-x${index}` })
    );
    const kept = boundProposals([waiting, ...others]);
    expect(kept).toContain(waiting);
    expect(kept).toHaveLength(MAX_RESOLVED_PROPOSALS + 1);
  });

  it('reads back from a save, and a card this build cannot read is refused', () => {
    const [card] = ask(world({}));
    const saved = JSON.parse(JSON.stringify(card));
    expect(sanitizeProposal(saved)?.facts).toEqual(card.facts);
    expect(sanitizeProposal({ ...saved, facts: { ...saved.facts, buyer: 'nobody' } })).toBeNull();
    expect(sanitizeProposal({ ...saved, facts: { ...saved.facts, fee: 'x' } })).toBeNull();
  });
});

describe('its words', () => {
  it('names the work, the terms and the forecast in both languages', () => {
    const [card] = ask(world({ offers: [quote('grid', 5000, 520.4)] }));
    expect(proposalReasonText(card, 'en')).toBe(
      'Dispatch 4,000 kg in 120 min on at most 610 kWh. Pays £205, a miss costs £95. Forecast: 5,000 kg, 521 kWh.'
    );
    expect(proposalReasonText(card, 'pt-BR')).toBe(
      'Expedir 4.000 kg em 120 min com no máximo 610 kWh. Paga £205; se não cumprir, multa de £95. Previsão: 5.000 kg, 521 kWh.'
    );
    expect(formatProposalPrice(card.options[0].price, 'en')).toContain('205');
  });
});
