import { describe, expect, it } from 'vitest';
import {
  compareProposal,
  priceOption,
  projectDock,
  proposalEffect,
  raiseProposals,
  resolveProposal,
  sanitizeProposal,
  settleProposal,
  type DockOrder,
  type DockState,
  type PartnerProposal,
  type PlantWorld,
} from './partnerProposals';
import {
  formatProposalPrice,
  proposalKindLabel,
  proposalOptionLabel,
  proposalReasonText,
  proposalSubject,
} from './partnerProposalText';
import type { SizeWorld } from './sizeProposal';

// The size of a programme just taken (finding GW1), on plain facts: one truck
// every 80 minutes from minute 10, 5,000 kg a truck, stock always there.

type Card = PartnerProposal<'size'>;
const order = (
  remainingKg: number,
  dueAtMinute: number,
  priority: DockOrder['priority']
): DockOrder => ({
  remainingKg,
  dueAtMinute,
  priority,
  product: 'flour',
  programme: 'programme-9',
  reachable: true,
  active: false,
  latePerKgHour: 0.03,
});
const dockOf = (orders: DockOrder[], latestProgramme = 'programme-9'): DockState => ({
  orders,
  nextTruckInMinutes: 10,
  cycleMinutes: 80,
  capacityKg: 5000,
  latestProgramme,
  forfeitAfterMinutes: 240,
});
/** Three orders that fill two trucks and a bit, or five larger; `slack` stretches the due times. */
const programme = (slack = 0): DockOrder[] => [
  order(2500, 125, 'critical'),
  order(3000, 260 + slack, 'high'),
  order(6000, 330 + slack, 'normal'),
];
const IDS = ['programme-9-order-1', 'programme-9-order-2', 'programme-9-order-3'];
const size: SizeWorld = {
  programmeNumber: 5,
  programme: 'programme-9',
  orders: [
    { orderId: IDS[0], fromKg: 2500, toKg: 5000, at: 0 },
    { orderId: IDS[1], fromKg: 3000, toKg: 6000, at: 1 },
    { orderId: IDS[2], fromKg: 6000, toKg: 12000, at: 2 },
  ],
  next: [
    { kg: 2500, dueInMinutes: 125, priority: 'critical', product: 'flour', latePerKgHour: 0.07 },
    { kg: 3000, dueInMinutes: 300, priority: 'high', product: 'flour', latePerKgHour: 0.03 },
    { kg: 6000, dueInMinutes: 420, priority: 'normal', product: 'flour', latePerKgHour: 0.02 },
  ],
};
const world = (
  orders: DockOrder[],
  overrides: Partial<PlantWorld> = {},
  latest?: string
): PlantWorld => ({
  sessionId: 'mill',
  minute: 0,
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
  units: [],
  commitment: { canTakeEarly: false, offer: null, dock: dockOf(orders, latest) },
  size,
  openOrderIds: IDS,
  ...overrides,
});
const raise = (orders: DockOrder[], history: PartnerProposal[] = []) =>
  raiseProposals(world(orders), history, (i) => `card-${i}`).find(
    (proposal): proposal is Card => proposal.kind === 'size'
  );

describe('the size card', () => {
  it('comes once a programme, and not when no programme can change size', () => {
    const card = raise(programme(200))!;
    expect(card).toMatchObject({ status: 'open', subject: 'size-programme-9' });
    expect(raise(programme(200), [{ ...card, status: 'withdrawn' }])).toBeUndefined();
    expect(
      raiseProposals(world(programme(), { size: null }), [], String).some((p) => p.kind === 'size')
    ).toBe(false);
  });

  it('prices both answers on the forecast that prices the early programme', () => {
    const card = raise(programme(200))!;
    const { dock } = card.facts;
    const [ordinary, larger] = ['ordinary-programme', 'larger-programme'].map((id) =>
      priceOption('size', id, card.facts)
    );
    const twice = dock.orders.map((o) => ({ ...o, remainingKg: o.remainingKg * 2 }));
    expect(ordinary).toMatchObject({
      kg: 0,
      net: 0,
      lateOrders: projectDock(dock.orders, dock, 0, true).lateOrders,
    });
    expect(larger).toMatchObject({
      kg: 11500,
      lateOrders: projectDock(twice, dock, 0, true).lateOrders,
      currency: projectDock(twice, dock, 0, true).lateCost,
    });
    // Fuller trucks than the ordinary programme and the next one would send.
    expect(larger.net).toBeGreaterThan(0);
  });

  it('advises the larger programme only where no order is at risk; silence never takes it', () => {
    const roomy = raise(programme(200))!;
    expect(priceOption('size', 'larger-programme', roomy.facts).lateOrders).toBe(0);
    expect(roomy.defaultOptionId).toBe('larger-programme');
    // 23,000 kg on five trucks, the last away at minute 330: too close to call.
    const tight = raise(programme())!;
    expect(priceOption('size', 'larger-programme', tight.facts)).toMatchObject({ lateOrders: 1 });
    expect(tight.defaultOptionId).toBe('ordinary-programme');
    for (const card of [roomy, tight]) {
      const closed = resolveProposal(card, 'ordinary-programme', 'nobody', 24, true);
      expect(closed.resolution).toMatchObject({ decidedBy: 'nobody' });
    }
  });

  it('grows the same orders and makes none; the ordinary answer does nothing', () => {
    const { facts } = raise(programme(200))!;
    expect(proposalEffect('size', 'ordinary-programme', facts)).toEqual({ type: 'none' });
    expect(proposalEffect('size', 'larger-programme', facts)).toEqual({
      type: 'grow-programme',
      programmeNumber: 5,
      orders: [
        { orderId: IDS[0], toKg: 5000 },
        { orderId: IDS[1], toKg: 6000 },
        { orderId: IDS[2], toKg: 12000 },
      ],
    });
  });

  it('is withdrawn once the programme’s size stands', () => {
    const card = raise(programme(200))!;
    expect(settleProposal(card, world(programme(200)))).toBeNull();
    expect(settleProposal(card, world(programme(200), { size: null }))).toEqual({
      type: 'withdrawn',
    });
    expect(
      settleProposal(card, world(programme(200), { size: { ...size, programme: 'programme-12' } }))
    ).toEqual({ type: 'withdrawn' });
  });

  describe('an hour on', () => {
    const compared = (card: Card, optionId: string, left: number[]) => {
      const now = card.facts.dock.orders.map((o, i) => ({ ...o, remainingKg: left[i] }));
      return compareProposal(
        resolveProposal(card, optionId, 'operator', 5, true),
        world(now, { minute: 65, size: null, openOrderIds: IDS }),
        65
      ).comparison!;
    };

    it('names the larger programme better where its orders kept their times', () => {
      // The first truck took 5,000 kg of it, at either size.
      const card = raise(programme(200))!;
      const took = compared(card, 'larger-programme', [0, 6000, 12000]);
      const left = compared(card, 'ordinary-programme', [0, 500, 6000]);
      expect(took.bestOptionId).toBe('larger-programme');
      expect(left.bestOptionId).toBe('larger-programme');
      // The same trucks, so either answer is priced on the same work.
      const priceOf = (comparison: typeof took, id: string) =>
        comparison.prices.find((priced) => priced.id === id)!.price;
      for (const id of ['ordinary-programme', 'larger-programme'])
        expect(priceOf(took, id)).toEqual(priceOf(left, id));
    });

    it('names the ordinary one better where the larger runs late', () => {
      const late = programme().map((o) => ({ ...o, dueAtMinute: Math.min(o.dueAtMinute, 200) }));
      const card = raise(late)!;
      expect(compared(card, 'larger-programme', [0, 6000, 12000]).bestOptionId).toBe(
        'ordinary-programme'
      );
    });

    it('prices an order that has left as finished', () => {
      const card = raise(programme(200))!;
      const comparison = compareProposal(
        resolveProposal(card, 'larger-programme', 'operator', 5, true),
        world(
          card.facts.dock.orders.slice(1).map((o) => ({ ...o, remainingKg: o.remainingKg * 2 })),
          { minute: 65, size: null, openOrderIds: IDS.slice(1) }
        ),
        65
      ).comparison!;
      expect(comparison.prices).toHaveLength(2);
      expect(comparison.prices.every(({ price }) => Number.isFinite(price.net))).toBe(true);
    });
  });

  it('reads back from a save, and refuses one it cannot read', () => {
    const card = raise(programme(200))!;
    const saved = JSON.parse(JSON.stringify(card));
    expect(sanitizeProposal(saved)?.facts).toEqual(card.facts);
    for (const broken of [
      { ...saved.facts, largerKg: [1] },
      { ...saved.facts, orders: [{ ...saved.facts.orders[0], at: 9 }] },
      { ...saved.facts, next: [{ kg: 'lots' }] },
      { ...saved.facts, dock: null },
    ])
      expect(sanitizeProposal({ ...saved, facts: broken })).toBeNull();
  });

  it('reads in English and Brazilian Portuguese', () => {
    const card = raise(programme(200))!;
    const words = (locale: 'en' | 'pt-BR') => [
      proposalKindLabel('size', locale),
      proposalOptionLabel('ordinary-programme', locale),
      proposalOptionLabel('larger-programme', locale),
      proposalSubject(card, locale),
      proposalReasonText(card, locale),
    ];
    expect(words('en')).toEqual([
      'Programme size',
      'Ordinary programme',
      'Larger programme',
      'the size of programme 5',
      'Programme 5 is 11,500 kg. The same customers would take 23,000 kg by the same times.',
    ]);
    expect(words('pt-BR')).toEqual([
      'Tamanho do programa',
      'Programa normal',
      'Programa maior',
      'o tamanho do programa 5',
      'O programa 5 tem 11.500 kg. Os mesmos clientes aceitariam 23.000 kg nos mesmos prazos.',
    ]);
    const larger = card.options.find((option) => option.id === 'larger-programme')!.price;
    expect(formatProposalPrice(larger, 'en')).toBe('11,500 kg · none late · net +£700');
  });
});
