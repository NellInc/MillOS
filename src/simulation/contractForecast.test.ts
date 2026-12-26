import { describe, expect, it } from 'vitest';
import { bookingEnd, offer, terms, type Booking, type Buyer } from './millTerms';
import {
  forecastContract,
  GRAIN_PER_PACKED_KG,
  shippedBy,
  STAGE,
  type ContractPlant,
} from './contractForecast';
import type { DockOrder, DockState } from './partnerProposals';

const MINUTE = 1000;
const order = (overrides: Partial<DockOrder> = {}): DockOrder => ({
  remainingKg: 6000,
  dueAtMinute: MINUTE + 400,
  priority: 'normal',
  product: 'flour',
  programme: 'programme-2',
  reachable: true,
  active: false,
  ...overrides,
});
const dock = (overrides: Partial<DockState> = {}): DockState => ({
  orders: [order({ active: true })],
  nextTruckInMinutes: 50,
  cycleMinutes: 81,
  capacityKg: 5000,
  latestProgramme: 'programme-2',
  stock: { flour: { tested: 60_000, bench: 0 }, semolina: { tested: 60_000, bench: 0 } },
  lineKgPerMinute: 100,
  lineProduct: 'flour',
  ...overrides,
});
const plant = (overrides: Partial<ContractPlant> = {}): ContractPlant => ({
  minute: MINUTE,
  dock: dock(),
  loading: null,
  held: false,
  unpackedKg: { flour: 0, semolina: 0 },
  pastMillsKg: { flour: 0, semolina: 0 },
  pastSiftersKg: { flour: 0, semolina: 0 },
  premiumGrade: true,
  idleKwh: (minutes) => minutes,
  workingKw: { mills: 120, sifters: 30, packers: 30 },
  ...overrides,
});
const booking = (buyer: Buyer, start = MINUTE): Booking => offer(buyer, start, false);

describe('what leaves on trucks by a deadline', () => {
  it('counts what is owed, not the slots: a 2,500 kg semolina rush is 2,500 kg', () => {
    // The panel once read two slots of 5,000 kg here and quoted 10,000 kg.
    const rush = plant({
      dock: dock({
        orders: [order({ product: 'semolina', remainingKg: 2500, active: true })],
        lineProduct: 'semolina',
      }),
    });
    const { kg } = forecastContract(booking('grid'), rush);
    expect(kg).toBeCloseTo(2500, 6);
    expect(kg).toBeLessThan(terms(booking('grid')).target);
  });

  it('counts goods already aboard once', () => {
    // The order still owes its 3,000 kg while they stand on the truck.
    const aboard = plant({
      loading: 'flour',
      dock: dock({ orders: [order({ remainingKg: 3000, active: true })], nextTruckInMinutes: 5 }),
    });
    expect(shippedBy(aboard, MINUTE + 120)).toBeCloseTo(3000, 6);
  });

  it('carries one product a truck, and only the trucks that leave in time', () => {
    const two = plant({
      dock: dock({
        orders: [
          order({ product: 'semolina', remainingKg: 2500, active: true }),
          order({ remainingKg: 9000 }),
        ],
      }),
    });
    // The first truck takes the semolina, the second (81 minutes on) a full load of flour.
    expect(shippedBy(two, MINUTE + 60)).toBeCloseTo(2500, 6);
    expect(shippedBy(two, MINUTE + 120)).toBeCloseTo(2500, 6);
    expect(shippedBy(two, MINUTE + 131)).toBeCloseTo(7500, 6);
  });

  it('sends the loaded truck with what it has aboard, whatever the line has moved to', () => {
    const turned = plant({
      loading: 'flour',
      dock: dock({
        orders: [
          order({ product: 'semolina', remainingKg: 2500, active: true }),
          order({ remainingKg: 4000 }),
        ],
        nextTruckInMinutes: 10,
      }),
    });
    expect(shippedBy(turned, MINUTE + 60)).toBeCloseTo(4000, 6);
  });

  it('counts nothing while a quality question holds dispatch, nor what the line cannot make', () => {
    expect(shippedBy(plant({ held: true }), MINUTE + 120)).toBe(0);
    const unreachable = plant({
      dock: dock({ orders: [order({ active: true, reachable: false })] }),
    });
    expect(shippedBy(unreachable, MINUTE + 120)).toBe(0);
  });

  it('reads the time left of a running contract, not its whole length', () => {
    const late = booking('grid', MINUTE - 100);
    expect(bookingEnd(late)).toBe(MINUTE + 20);
    expect(forecastContract(late, plant()).kg).toBe(0);
  });
});

describe('what the line works, and the power it takes', () => {
  it('works only what the orders still need, less what is already past the stage', () => {
    const line = plant({
      unpackedKg: { flour: 6000, semolina: 0 },
      pastMillsKg: { flour: 4000, semolina: 0 },
      pastSiftersKg: { flour: 1000, semolina: 0 },
    });
    expect(forecastContract(booking('bakers'), line).kg).toBeCloseTo(6000, 6);
    expect(forecastContract(booking('growers'), line).kg).toBeCloseTo(
      2000 * GRAIN_PER_PACKED_KG.flour,
      6
    );
    expect(forecastContract(booking('sifters'), line).kg).toBeCloseTo(5000, 6);
  });

  it('is bounded by the stage’s pace and a changeover', () => {
    const both = plant({ unpackedKg: { flour: 5000, semolina: 20_000 } });
    // Two hours at the packers' pace, less the time lost changing over.
    const { pace, changeoverMinutes } = STAGE.packers;
    expect(forecastContract(booking('bakers'), both).kg).toBeCloseTo(
      (120 - changeoverMinutes) * 100 * pace,
      6
    );
    expect(forecastContract(booking('premium'), both).kg).toBeCloseTo(5000, 6);
  });

  it('counts premium flour only at the buyer’s grade', () => {
    const plain = plant({ unpackedKg: { flour: 5000, semolina: 0 }, premiumGrade: false });
    expect(forecastContract(booking('premium'), plain).kg).toBe(0);
  });

  it('adds each stage’s power for as long as it works to the site standing idle', () => {
    expect(forecastContract(booking('grid'), plant()).kwh).toBeCloseTo(120, 6);
    const busy = plant({ unpackedKg: { flour: 6000, semolina: 0 } });
    // 6,000 kg through each stage at its own pace, over two idle hours.
    const hours = (stage: keyof typeof STAGE) => 6000 / (100 * STAGE[stage].pace) / 60;
    expect(forecastContract(booking('grid'), busy).kwh).toBeCloseTo(
      120 + 120 * hours('mills') + 30 * hours('sifters') + 30 * hours('packers'),
      6
    );
  });

  it('stays finite on a stopped line', () => {
    const stopped = plant({
      dock: dock({ lineKgPerMinute: 0 }),
      unpackedKg: { flour: 6000, semolina: 0 },
    });
    expect(forecastContract(booking('bakers'), stopped)).toEqual({ kg: 0, kwh: 120 });
  });
});
