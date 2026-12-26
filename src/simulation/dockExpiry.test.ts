import { expect, it, describe } from 'vitest';
import { shippedBy, type ContractPlant } from './contractForecast';
import { projectDock, type DockOrder, type DockState } from './partnerProposals';
describe('contract', () => {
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
  it.each([
    [0, 0, 0],
    [850, 0, 850],
    [5000, 0, 5000],
    [0, 5000, 5000],
    [300, 100, 400],
  ])(
    'ships only tested and released stock while stopped (%i tested, %i on bench)',
    (tested, bench, kg) => {
      const stopped = plant({
        minute: 0,
        dock: dock({
          orders: [order({ active: true, remainingKg: 5000, dueAtMinute: 100 })],
          nextTruckInMinutes: bench ? 5 : 15,
          stock: { flour: { tested, bench }, semolina: { tested: 0, bench: 0 } },
          lineKgPerMinute: 0,
        }),
      });
      if (bench) expect(shippedBy(stopped, 19)).toBe(0);
      expect(shippedBy(stopped, 120)).toBe(kg);
    }
  );

  it('preserves yard-only forecasts when legacy readings are missing', () => {
    const stock = { flour: { tested: 0, bench: 0 }, semolina: { tested: 0, bench: 0 } };
    expect(
      shippedBy(plant({ dock: dock({ stock, lineKgPerMinute: undefined }) }), MINUTE + 60)
    ).toBe(5000);
    expect(
      shippedBy(plant({ dock: dock({ stock: undefined, lineKgPerMinute: 0 }) }), MINUTE + 60)
    ).toBe(5000);
  });

  it('never credits a truck leaving after the order was forfeited', () => {
    const expired = plant({
      minute: 230,
      dock: dock({
        orders: [order({ remainingKg: 1000, dueAtMinute: 0 })],
        nextTruckInMinutes: 85,
        forfeitAfterMinutes: 240,
      }),
    });
    expect(shippedBy(expired, 350)).toBe(0);
  });
});
describe('projection', () => {
  const dockOrder = (overrides: Partial<DockOrder>): DockOrder => ({
    remainingKg: 5000,
    dueAtMinute: 200,
    priority: 'normal',
    product: 'flour',
    programme: 'programme-1',
    reachable: true,
    active: false,
    ...overrides,
  });
  /** A dock with stock always there (no stock reading): the yard alone binds. */
  const dock = (orders: DockOrder[], overrides: Partial<DockState> = {}): DockState => ({
    orders,
    nextTruckInMinutes: 10,
    cycleMinutes: 81,
    capacityKg: 5000,
    latestProgramme: orders.length ? orders[orders.length - 1].programme : null,
    forfeitAfterMinutes: 240,
    ...overrides,
  });
  it('releases the truck and stock at the exact bound, including while waiting for stock', () => {
    const expired = dockOrder({ active: true, dueAtMinute: 0, remainingKg: 1000 });
    const next = dockOrder({ remainingKg: 1000 });
    const stock = { flour: { tested: 1000, bench: 0 }, semolina: { tested: 1000, bench: 0 } };
    const state = dock([], { capacityKg: 1000, stock, lineKgPerMinute: 0 });
    expect(projectDock([expired, next], state, 230)).toMatchObject({
      completesAt: [null, 240],
      shipments: [[], [{ at: 240, kg: 1000 }]],
      forfeitedAt: [240, null],
      forfeitedKg: [1000, 0],
      outstandingKg: [0, 0],
    });
    // The first truck is still waiting on flour at 240. Switch it to the tested semolina.
    const waiting = dock([], { stock, nextTruckInMinutes: 1, lineKgPerMinute: 10 });
    expect(
      projectDock(
        [
          { ...expired, remainingKg: 5000 },
          { ...next, product: 'semolina' },
        ],
        waiting,
        230
      )
    ).toMatchObject({
      completesAt: [null, 240],
      forfeitedKg: [5000, 0],
      finishAt: 240,
    });
  });

  it('accounts for every kilogram of a partially shipped order, with and without a bound', () => {
    const order = dockOrder({ remainingKg: 6000, dueAtMinute: 0 });
    const state = dock([], {
      lineKgPerMinute: 0,
      stock: { flour: { tested: 5000, bench: 0 }, semolina: { tested: 0, bench: 0 } },
    });
    expect(projectDock([order], state, 200)).toMatchObject({
      completesAt: [null],
      shipments: [[{ at: 210, kg: 5000 }]],
      forfeitedKg: [1000],
      outstandingKg: [0],
      finishAt: 240,
    });
    expect(projectDock([order], { ...state, forfeitAfterMinutes: undefined }, 200)).toMatchObject({
      completesAt: [null],
      forfeitedKg: [0],
      outstandingKg: [1000],
    });
  });

  it('grants only the current load one bounded turn and only without another taker', () => {
    const order = dockOrder({ remainingKg: 1000, dueAtMinute: 0, active: true });
    const load = {
      materialType: 'flour' as const,
      status: 'ready' as const,
      loadedKg: 700,
      docked: false,
    };
    const state = dock([], { load, nextTruckInMinutes: 15 });
    expect(projectDock([order], state, 230)).toMatchObject({
      shipments: [[{ at: 245, kg: 700 }]],
      forfeitedAt: [245],
      forfeitedKg: [300],
      finishAt: 245,
    });
    expect(
      projectDock(
        [order],
        { ...state, load: { ...load, status: 'loading', docked: true, loadedKg: 1000 } },
        230
      )
    ).toMatchObject({
      completesAt: [245],
      forfeitKg: 0,
    });
    expect(projectDock([order, dockOrder({ remainingKg: 700 })], state, 230)).toMatchObject({
      completesAt: [null, 245],
      forfeitedKg: [1000, 0],
    });
    expect(projectDock([order], state, 306)).toMatchObject({ shipments: [[]], forfeitedAt: [321] });
  });
});
