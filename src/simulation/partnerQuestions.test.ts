import { describe, expect, it } from 'vitest';
import { rankTerms, whatWouldChange, whyMarked, type RankTerm } from './partnerQuestions';
import {
  answerRank,
  markAgain,
  priceAll,
  PROPOSAL_KIND_IDS,
  PROPOSAL_KINDS,
  raiseProposals,
  type OptionPrice,
  type PartnerProposal,
  type PlantWorld,
} from './partnerProposals';
import type { CapacityFacts } from './capacityProposal';
import type { IncidentFacts } from './incidentProposal';
import type { IntakeFacts } from './intakeProposal';
import type { TemperFacts } from './temperProposal';

const base: OptionPrice = {
  currency: 10,
  parts: { belts: 1 },
  kg: 10,
  minutes: 10,
  quality: 90,
  gradeRisk: false,
  belowMinimums: [],
  waitMinutes: 10,
  lateOrders: 0,
  lateDeliveries: 0,
  net: 10,
};
/** Each figure, made worse. */
const WORSE: Record<RankTerm, Partial<OptionPrice>> = {
  lateOrders: { lateOrders: 1 },
  lateDeliveries: { lateDeliveries: 1 },
  grade: { gradeRisk: true },
  minimums: { belowMinimums: [95] },
  money: { currency: 11 },
  net: { net: 9 },
  parts: { parts: { belts: 2 } },
  minutes: { minutes: 11 },
  waitMinutes: { waitMinutes: 11 },
  kg: { kg: 11 },
};

describe('what a kind ranks its answers on', () => {
  it.each(PROPOSAL_KIND_IDS)('%s: each named figure moves its own place, and no other', (kind) => {
    const id = PROPOSAL_KINDS[kind].optionIds[0];
    const rank = (price: OptionPrice) => answerRank(kind, { id, price });
    const before = rank(base);
    const terms = rankTerms(kind);
    // A kind whose rule gains a place has to name it here too.
    expect(terms).toHaveLength(before.length);
    terms.forEach((term, place) => {
      const after = rank({ ...base, ...WORSE[term] });
      expect(
        after.map((value, i) => (value === before[i] ? null : i)).filter((i) => i !== null)
      ).toEqual([place]);
      expect(after[place]).toBeGreaterThan(before[place]);
    });
  });
});

const intake: IntakeFacts = {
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
};
const world: PlantWorld = {
  sessionId: 's',
  minute: 0,
  units: [],
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
};
const raise = (over: Partial<PlantWorld>) =>
  raiseProposals({ ...world, ...over }, [], () => 'p')[0];
/** A card of a kind on given facts, marked by the partner's own rule. */
function cardOf<K extends 'incident' | 'temper' | 'capacity'>(
  kind: K,
  facts: PartnerProposal<K>['facts']
): PartnerProposal {
  const card = { ...raise({ intake }), kind, facts, options: [] } as unknown as PartnerProposal;
  return markAgain(card, priceAll(kind, facts as never), facts as never);
}

describe('why this one, and what would change it', () => {
  it('names the figure that parted the marked answer from each other one', () => {
    // Straight, 95.0 less 3 is under the minimum; blended it is not.
    const card = raise({ intake: { ...intake, straightPenalty: 3, blendPenalty: 2 } });
    expect(card.defaultOptionId).toBe('blend');
    // One reason for each answer it beat, by what each one loses on.
    expect(whyMarked(card)).toEqual({
      by: 'price',
      reasons: [
        { term: 'grade', rival: 'accept', amount: 1 },
        { term: 'money', rival: 'refuse', amount: 40 },
      ],
    });
    expect(whyMarked(raise({ intake }))).toEqual({
      by: 'price',
      reasons: [
        { term: 'tie', rival: 'blend', amount: 0 },
        { term: 'money', rival: 'refuse', amount: 40 },
      ],
    });
  });

  it('names an instruction only while it decides the mark', () => {
    const card = raise({ intake, mandate: 'quality' }) as PartnerProposal<'intake'>;
    expect(whyMarked(card)).toEqual({ by: 'instruction', instruction: 'quality' });
    // Kept either way the lot now misses the minimum, and "quality" pays for no
    // refusal of its own: the partner marks this one.
    const facts = { ...intake, straightPenalty: 10, blendPenalty: 10 };
    const marked = markAgain(card, priceAll('intake', facts), facts);
    expect(marked.defaultOptionId).toBe('refuse');
    expect(marked).not.toHaveProperty('instruction');
    expect(whyMarked(marked).by).toBe('price');
  });

  it('finds the least change that moves the mark, and one step less leaves it', () => {
    const card = raise({ intake });
    const change = whatWouldChange(card);
    if (change.by !== 'flip') throw new Error(`no flip: ${change.by}`);
    // Accepting stamps 96.0 against 95: blending wins once the line loses more than a point.
    expect(change).toMatchObject({ lever: 'stamp', now: 97, to: 'blend' });
    expect(change.value).toBeCloseTo(95.9, 6);
    const markAt = (value: number) =>
      PROPOSAL_KINDS.intake.chooseDefault!(priceAll('intake', { ...intake, base: value }), intake);
    expect(markAt(change.value)).toBe('blend');
    expect(markAt(change.value + 0.1)).toBe('accept');
  });

  it('answers for each other judged kind from its own prices', () => {
    const incident: IncidentFacts = {
      incidentId: 'i',
      incidentKind: 'delayed_truck',
      origin: 'plant',
      machineId: null,
      qualityPenalty: 0,
      energyMultiplier: 1,
      minutes: 120,
      lineStamp: 98,
      openMinimums: [95],
      energyCostPerHour: 40,
      delayLateMinutes: 0,
      delayLateCost: 50,
      reliefCost: 40,
      servicePartPrice: 0,
      serviceMinutes: 0,
      recallKg: 0,
      recallCost: 0,
    };
    const delayed = cardOf('incident', incident);
    expect(delayed.defaultOptionId).toBe('relief');
    expect(whyMarked(delayed)).toMatchObject({
      by: 'price',
      reasons: [{ term: 'money', amount: 10 }],
    });
    expect(whatWouldChange(delayed)).toMatchObject({ by: 'flip' });

    const temper: TemperFacts = {
      shiftIndex: 1,
      cropYear: 1,
      moisturePct: 18,
      base: 97,
      standardPenalty: 5,
      driedPenalty: 0,
      openMinimums: [95],
      dryingCost: 30,
      dryingKwh: 200,
      inForce: 'standard',
    };
    const wet = cardOf('temper', temper);
    expect(wet.defaultOptionId).toBe('dry-first');
    expect(whyMarked(wet)).toMatchObject({
      by: 'price',
      reasons: [{ term: 'grade', rival: 'standard' }],
    });
    expect(whatWouldChange(wet)).toMatchObject({ by: 'flip', lever: 'stamp', to: 'standard' });

    const contract: CapacityFacts = {
      shiftStart: 0,
      buyer: 'bakers',
      repeat: false,
      call: false,
      metric: 'packed',
      targetKg: 10000,
      capKwh: null,
      fee: 200,
      penalty: 100,
      minutes: 120,
      workKg: 9000,
      workKwh: null,
    };
    const short = cardOf('capacity', contract);
    expect(short.defaultOptionId).toBe('no-contract');
    expect(whyMarked(short)).toEqual({
      by: 'price',
      reasons: [{ term: 'net', rival: 'sign-contract', amount: 100 }],
    });
    expect(whatWouldChange(short)).toEqual({
      by: 'flip',
      lever: 'workKg',
      now: 9000,
      value: 10000,
      to: 'sign-contract',
    });
  });

  it('names the orders at risk for a programme’s size, though it is recorded on orders late', () => {
    const programme = 'programme-9';
    const orders = [
      { kg: 2500, dueAtMinute: 125, priority: 'critical' as const },
      { kg: 3000, dueAtMinute: 260, priority: 'high' as const },
      { kg: 6000, dueAtMinute: 330, priority: 'normal' as const },
    ];
    const cardAt = (slack: number) =>
      raise({
        commitment: {
          canTakeEarly: false,
          offer: null,
          dock: {
            orders: orders.map(({ kg, dueAtMinute, priority }, i) => ({
              remainingKg: kg,
              dueAtMinute: dueAtMinute + (i > 0 ? slack : 0),
              priority,
              product: 'flour',
              programme,
              reachable: true,
              active: false,
            })),
            nextTruckInMinutes: 10,
            cycleMinutes: 80,
            capacityKg: 5000,
            latestProgramme: programme,
            forfeitAfterMinutes: 240,
          },
        },
        size: {
          programmeNumber: 5,
          programme,
          orders: orders.map(({ kg }, at) => ({
            orderId: `${programme}-order-${at + 1}`,
            fromKg: kg,
            toKg: kg * 2,
            at,
          })),
          next: [],
        },
      });
    // The larger one nets more here and none of it is forecast late: the risk is the reason.
    const tight = cardAt(25);
    const larger = tight.options.find((option) => option.id === 'larger-programme')!.price;
    expect(larger).toMatchObject({ lateOrders: 1, lateDeliveries: 0 });
    expect(larger.net).toBeGreaterThan(0);
    expect(whyMarked(tight)).toEqual({
      by: 'price',
      reasons: [{ term: 'lateOrders', rival: 'larger-programme', amount: 1 }],
    });
    // The next truck five minutes sooner gets the last order away half an hour before its time.
    expect(whatWouldChange(tight)).toEqual({
      by: 'flip',
      lever: 'truck',
      now: 10,
      value: 5,
      to: 'larger-programme',
    });
    // Tighter still, no truck sooner would do it.
    expect(whatWouldChange(cardAt(0))).toEqual({ by: 'none' });
    expect(whyMarked(cardAt(200))).toMatchObject({
      by: 'price',
      reasons: [{ term: 'net', rival: 'ordinary-programme' }],
    });
  });

  it('says plainly when nothing near would, and claims no reason it does not have', () => {
    // No blend to be had, and the lot three points clear of a low minimum either way.
    expect(
      whatWouldChange(
        raise({ intake: { ...intake, blendSiloId: null, refusalFee: 0, amountKg: 1, base: 110 } })
      )
    ).toEqual({ by: 'none' });
    const programme = raise({
      programme: {
        canAccept: true,
        programmeCount: 0,
        lastAcceptedBy: null,
        offer: {
          programmeNumber: 2,
          programmeCount: 0,
          committedKg: 5000,
          revenue: 100,
          firstDueMinutes: 60,
          stockReadyKg: 0,
        },
      },
    });
    expect(whatWouldChange(programme)).toEqual({ by: 'fixed' });
    const agreed = raise({ intake, agreements: { intake: 'blend' } });
    expect(whyMarked(agreed)).toEqual({ by: 'agreed', own: 'accept' });
    expect(whatWouldChange(agreed)).toEqual({ by: 'agreed' });
    // An instruction nobody kept the name of.
    const nameless = { ...raise({ intake }), defaultOptionId: 'refuse' };
    expect(whyMarked(nameless)).toEqual({ by: 'unknown' });
    expect(whatWouldChange(nameless)).toEqual({ by: 'unknown' });
  });
});
