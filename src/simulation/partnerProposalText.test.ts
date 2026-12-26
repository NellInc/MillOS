/**
 * What the partner's cards say (findings FE5, FE7, SL7, FE4's saved field):
 * the words are read off facts the price already carries, so nothing here may
 * move an answer, a price or a mark.
 */
import { describe, expect, it } from 'vitest';
import { askWindow, partnerProposalMessages } from './partnerProposals.messages';
import {
  priceAll,
  raiseProposals,
  sanitizeProposal,
  type CommitmentOrder,
  type PartnerProposal,
  type PlantWorld,
} from './partnerProposals';
import {
  proposalAnswerText,
  proposalHeadline,
  proposalReasonText,
  proposalRushText,
} from './partnerProposalText';
import type { IntakeFacts } from './intakeProposal';
import { mandates, type Mandate } from './millTerms';

const nbsp = (text: string) => text.replace(/\u00a0/g, ' ');
const empty: PlantWorld = {
  sessionId: 's',
  minute: 0,
  units: [],
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
};
const orders: CommitmentOrder[] = [
  {
    kg: 2500,
    dueInMinutes: 125,
    priority: 'critical',
    product: 'semolina',
    latePerKgHour: 0.07,
    customer: 'Community Pasta Works',
    recipeId: 'fine_semolina',
  },
  { kg: 9000, dueInMinutes: 420, priority: 'normal', product: 'flour', latePerKgHour: 0.02 },
];
const early = (
  offered: CommitmentOrder[] = orders,
  extra: Partial<PlantWorld> = {}
): PlantWorld => ({
  ...empty,
  ...extra,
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
      programmeNumber: 4,
      programmeCount: 2,
      committedKg: 11500,
      revenue: 9000,
      lateMinutes: 0,
      orders: offered,
    },
  },
});
const lot = (overrides: Partial<IntakeFacts> = {}): PlantWorld => ({
  ...empty,
  intake: {
    deliveryIndex: 14,
    amountKg: 15000,
    supplier: null,
    cropYear: 1,
    cropKind: 'sprouted',
    moisturePct: 14.6,
    proteinPct: 11,
    fallingNumberS: 190,
    siloId: 'silo-2',
    blendSiloId: 'silo-0',
    base: 99.2,
    straightPenalty: 5.1,
    blendPenalty: 2.1,
    refusePenalty: 0,
    openMinimums: [95, 92],
    refusalFee: 120,
    shortMinutes: 0,
    ...overrides,
  },
});
const raise = (world: PlantWorld) => raiseProposals(world, [], () => 'p-1')[0];
const reload = (proposal: PartnerProposal) =>
  sanitizeProposal(JSON.parse(JSON.stringify(proposal)))!;
const answers = (proposal: PartnerProposal, locale: 'en' | 'pt-BR') =>
  proposal.options.map((option) => nbsp(proposalAnswerText(proposal, option, locale)));

describe('the early programme names its rush order (FE7)', () => {
  it('says who, what and when in one line, in both languages, and no sale value', () => {
    const card = raise(early());
    expect(proposalRushText(card, 'en')).toBe(
      'Rush order: Community Polenta Kitchen, Cornmeal, due 2.1 h after you take it.'
    );
    expect(proposalRushText(card, 'pt-BR')).toBe(
      'Pedido urgente: Community Polenta Kitchen, Fubá, prazo de 2,1 h após o aceite.'
    );
    for (const locale of ['en', 'pt-BR'] as const)
      expect(`${proposalReasonText(card, locale)} ${proposalRushText(card, locale)}`).not.toMatch(
        /£|9[.,]000/
      );
  });

  it('survives a save, and a card saved without the names reads as it did', () => {
    const card = raise(early());
    expect(proposalRushText(reload(card), 'en')).toBe(proposalRushText(card, 'en'));
    const bare = orders.map(({ customer: _c, recipeId: _r, ...order }) => order);
    const old = reload(raise(early(bare)));
    expect(proposalRushText(old, 'en')).toBeNull();
    expect(proposalReasonText(old, 'en')).toBe(proposalReasonText(card, 'en'));
    const unknown = raise(early([{ ...orders[0], recipeId: 'toString' }, orders[1]]));
    expect(proposalRushText(unknown, 'en')).toBeNull();
    const damaged = JSON.parse(JSON.stringify(card));
    damaged.facts.orders[0].customer = 7;
    expect(proposalRushText(sanitizeProposal(damaged)!, 'en')).toBeNull();
  });

  it('prices and marks the card exactly as without the names', () => {
    const bare = orders.map(({ customer: _c, recipeId: _r, ...order }) => order);
    const [named, plain] = [raise(early()), raise(early(bare))];
    expect(named.options).toEqual(plain.options);
    expect(named.defaultOptionId).toBe(plain.defaultOptionId);
  });
});

describe('each grain intake answer prints its grade and the strictest minimum (FE5)', () => {
  it('in both languages, on every button', () => {
    const card = raise(lot());
    const english = answers(card, 'en');
    expect(english[0]).toBe('grade 94.1 · below 95');
    expect(english[1]).toBe('grade 97.1 · minimum 95');
    expect(english[2]).toMatch(/^grade 99\.2 · minimum 95 · £120 · 15,000 kg · 50% chance/);
    const portuguese = answers(card, 'pt-BR');
    expect(portuguese[0]).toBe('nota 94,1 · abaixo de 95');
    expect(portuguese[1]).toBe('nota 97,1 · mínimo 95');
    expect(portuguese[2]).toMatch(/^nota 99,2 · mínimo 95 · £120 · 15\.000 kg · 50% de chance/);
  });

  it('lists every minimum a grade misses, the strictest first', () => {
    expect(answers(raise(lot({ straightPenalty: 9 })), 'en')[0]).toBe('grade 90.2 · below 95, 92');
  });

  it('refused with too little wheat, blames the wheat and not a grade that is met', () => {
    const card = raise(lot({ shortMinutes: 40 }));
    const refuse = card.options.find((option) => option.id === 'refuse')!;
    expect(refuse.price.belowMinimums).toEqual([95, 92]);
    const english = nbsp(proposalAnswerText(card, refuse, 'en'));
    expect(english).toMatch(
      /^grade 99\.2 · minimum 95 · too little wheat for the open flour orders · £120/
    );
    expect(english).not.toMatch(/below/);
    expect(nbsp(proposalAnswerText(card, refuse, 'pt-BR'))).toMatch(
      /^nota 99,2 · mínimo 95 · trigo insuficiente para os pedidos de farinha em aberto/
    );
  });

  it('with no flour order open, prints the grade alone', () => {
    expect(answers(raise(lot({ openMinimums: [] })), 'en')[0]).toBe('grade 94.1');
  });

  it('leaves the price itself, and every other kind’s button, as they were', () => {
    const card = raise(lot());
    expect(card.options).toEqual(priceAll('intake', lot().intake!));
    expect(answers(raise(early()), 'en')[1]).toBe('none late · net £0');
  });
});

describe('the standing instruction is kept on the card it marked (FE4)', () => {
  it.each([
    ['reserve', early(), 'wait'],
    ['energy', early(orders, { peakTariff: true }), 'wait'],
    ['quality', lot(), 'blend'],
    ['growers', lot({ blendSiloId: null, blendPenalty: null }), 'accept'],
  ] as [Mandate, PlantWorld, string][])('%s', (mandate, world, marked) => {
    const card = raise({ ...world, mandate });
    expect(card.defaultOptionId).toBe(marked);
    expect(card.instruction).toBe(mandate);
    expect(reload(card).instruction).toBe(mandate);
  });

  it('surplus, where taking pays though it puts an order at risk', () => {
    const late = orders.map((order, i) => ({
      ...order,
      latePerKgHour: 1e-6,
      ...(i === 0 ? { dueInMinutes: 1 } : {}),
    }));
    const own = raise(early(late));
    const card = raise(early(late, { mandate: 'surplus' }));
    expect(own.defaultOptionId).toBe('wait');
    expect(card.defaultOptionId).toBe('take');
    expect(card.instruction).toBe('surplus');
  });

  it('is absent where the partner’s own rule marked the answer', () => {
    expect(raise(early()).instruction).toBeUndefined();
    expect(raise(early(orders, { mandate: 'balanced' })).instruction).toBeUndefined();
    // Off peak the tariff instruction decides nothing; nor does the grain one here.
    expect(raise(early(orders, { mandate: 'energy' })).instruction).toBeUndefined();
    expect(raise(early(orders, { mandate: 'growers' })).instruction).toBeUndefined();
    const damaged = { ...JSON.parse(JSON.stringify(raise(early()))), instruction: 'everything' };
    expect(sanitizeProposal(damaged)).not.toHaveProperty('instruction');
    expect(mandates).toHaveLength(6);
  });
});

describe('the bell gives the window in game minutes (SL7)', () => {
  it('in both languages, singular and plural, and nothing without a window', () => {
    expect(askWindow('en', 10)).toBe(' You have 10 game minutes to answer.');
    expect(askWindow('en', 0.4)).toBe(' You have 1 game minute to answer.');
    expect(askWindow('pt-BR', 10)).toBe(' Você tem 10 minutos de jogo para responder.');
    expect(askWindow('pt-BR', 1)).toBe(' Você tem 1 minuto de jogo para responder.');
    expect(askWindow('en', undefined)).toBe('');
    const told = partnerProposalMessages['pt-BR'].bellAsked as (p: unknown) => string;
    expect(told({ asked: 'bellProgrammeProposed', number: 2, kg: 18000, window: 30 })).toMatch(
      /30 minutos de jogo para responder\.$/
    );
  });
});

it('a headline is the card’s own heading, with the unit or buyer where there is one', () => {
  expect(proposalHeadline(raise(early()), 'en')).toBe('Next programme early');
  expect(proposalHeadline(raise(lot()), 'pt-BR')).toBe('Recebimento de grãos');
  const service = { kind: 'service', facts: { machineName: 'R.M. 101' } } as PartnerProposal;
  expect(proposalHeadline(service, 'en')).toBe('Unit service: R.M. 101');
});
