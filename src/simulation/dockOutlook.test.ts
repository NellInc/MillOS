import { describe, expect, it } from 'vitest';
import { programmeRisk, RISK_FROM_MINUTES, truckLeavesInMinutes } from './dockOutlook';
import { DOCK_PROJECTION, projectDock, type DockOrder, type DockState } from './partnerProposals';

// GP7: the warning before an order is late, on plain facts.

const NONE = { tested: 0, bench: 0 };
const dockOrder = (overrides: Partial<DockOrder>): DockOrder => ({
  remainingKg: 2500,
  dueAtMinute: 125,
  priority: 'normal',
  product: 'flour',
  programme: 'programme-9',
  reachable: true,
  active: false,
  ...overrides,
});
const dock = (orders: DockOrder[], overrides: Partial<DockState> = {}): DockState => ({
  orders,
  nextTruckInMinutes: 79,
  cycleMinutes: 81,
  capacityKg: 5000,
  latestProgramme: 'programme-9',
  forfeitAfterMinutes: 240,
  stock: { flour: NONE, semolina: NONE },
  lineKgPerMinute: 90,
  lineProduct: 'flour',
  ...overrides,
});
const order = (k: number, dueAtMinute: number, status: 'planned' | 'late' = 'planned') => ({
  id: `programme-9-order-${k}`,
  customer: `Customer ${k}`,
  status,
  dueAtMinute,
});
/** An ordinary programme just taken: the rush and the bulk order share a product. */
const ORDINARY = [
  dockOrder({ active: true, priority: 'critical' }),
  dockOrder({ remainingKg: 3000, dueAtMinute: 300, priority: 'high', product: 'semolina' }),
  dockOrder({ remainingKg: 6000, dueAtMinute: 420 }),
];
const OPEN = [order(1, 125), order(2, 300), order(3, 420)];

describe('the outlook for the running programme', () => {
  it('stays quiet over an ordinary programme, where the priced forecast reads the rush as late', () => {
    // The rush is packed before the truck is due out, and the truck takes what
    // there is; the partner's prices have it wait for the bulk order's flour.
    expect(projectDock(ORDINARY, dock(ORDINARY), 0).completesAt[0]!).toBeGreaterThan(125);
    expect(programmeRisk(OPEN, dock(ORDINARY), 0)).toBeNull();
  });

  it('names the first order forecast to leave late, and by how much past its due time', () => {
    // The truck leaves at 79: due at 60 it goes 19 minutes late, and due at 65, 14.
    const orders = [
      dockOrder({ active: true, dueAtMinute: 65 }),
      dockOrder({ dueAtMinute: 60 }),
      dockOrder({ dueAtMinute: 500 }),
    ];
    const open = [order(1, 65), order(2, 60), order(3, 500)];
    expect(programmeRisk(open, dock(orders), 0)).toEqual({
      orderId: 'programme-9-order-2',
      customer: 'Customer 2',
      lateMinutes: 19,
    });
  });

  it("reads the due time, not the partner's safety margin", () => {
    // Leaving ten minutes inside its due time counts as at risk in the partner's prices only.
    const orders = [dockOrder({ active: true, dueAtMinute: 89 })];
    expect(projectDock(orders, dock(orders), 0).lateOrders).toBe(1);
    expect(DOCK_PROJECTION.lateMarginMinutes).toBeGreaterThan(10);
    expect(programmeRisk([order(1, 89)], dock(orders), 0)).toBeNull();
  });

  it('clears once the stock or the truck puts the order back on time', () => {
    const orders = [dockOrder({ active: true, remainingKg: 5000, dueAtMinute: 80 })];
    const open = [order(1, 80)];
    // A slow line: 5,000 kg are not packed by then.
    const slow = dock(orders, { lineKgPerMinute: 45 });
    expect(programmeRisk(open, slow, 0)?.lateMinutes).toBeGreaterThan(30);
    const packed = { ...slow, stock: { flour: { tested: 5000, bench: 0 }, semolina: NONE } };
    expect(programmeRisk(open, packed, 0)).toBeNull();
  });

  it('says nothing of an order already late, and warns of one taken early beside it', () => {
    const orders = [dockOrder({ active: true, dueAtMinute: -5 }), dockOrder({ dueAtMinute: 20 })];
    const early = { ...order(1, 20), id: 'programme-12-order-1' };
    expect(programmeRisk([order(1, -5, 'late')], dock(orders.slice(0, 1)), 0)).toBeNull();
    expect(programmeRisk([order(1, -5, 'late'), early], dock(orders), 0)?.orderId).toBe(early.id);
    expect(programmeRisk([], dock([]), 0)).toBeNull();
  });

  it('waits until an order is some minutes late, then holds until it is on time', () => {
    const late = (minutes: number, shown: string | null) => {
      const orders = [dockOrder({ active: true, dueAtMinute: 79 - minutes })];
      return programmeRisk([order(1, 79 - minutes)], dock(orders), 0, null, shown)?.lateMinutes;
    };
    expect(late(RISK_FROM_MINUTES - 1, null)).toBeUndefined();
    expect(late(RISK_FROM_MINUTES, null)).toBe(RISK_FROM_MINUTES);
    expect(late(1, 'programme-9-order-1')).toBe(1);
    expect(late(1, 'programme-9-order-2')).toBeUndefined();
    expect(late(0, 'programme-9-order-1')).toBeUndefined();
  });

  it('takes a loaded truck’s orders as leaving with it, and the rest a cycle later', () => {
    // 2,500 kg aboard, leaving in 6 minutes: the order it is for is on time,
    // though the stock it stands on still reads as packed for the next truck.
    const orders = [
      dockOrder({ active: true, dueAtMinute: 40 }),
      dockOrder({ remainingKg: 5000, dueAtMinute: 60 }),
    ];
    const open = [order(1, 40), order(2, 60)];
    const loaded = dock(orders, {
      nextTruckInMinutes: 6,
      stock: { flour: { tested: 7500, bench: 0 }, semolina: NONE },
    });
    const load = { status: 'ready' as const, loadedKg: 2500, materialType: 'flour' as const };
    expect(programmeRisk(open, loaded, 0, load)).toMatchObject({
      orderId: 'programme-9-order-2',
      lateMinutes: 6 + 81 - 60,
    });
    expect(programmeRisk(open, loaded, 0, { ...load, loadedKg: 7500 })).toBeNull();
    // A truck that has left has nothing more to take.
    const gone = programmeRisk(open, loaded, 0, { ...load, status: 'departed' });
    expect(gone).toEqual(programmeRisk(open, loaded, 0));
  });
});

describe('when the truck in the yard leaves', () => {
  const shipping = {
    truckActive: true,
    lifecyclePhase: 'approaching' as const,
    nextArrivalMinutes: 0,
    lastDepartureSimulationMinutes: 1000,
    departureCount: 1, // the next one drives in 20 minutes after the first departure
  };

  it('counts down from when it drove in, within what its phase allows', () => {
    expect(truckLeavesInMinutes(shipping, 1020)).toBe(62);
    expect(truckLeavesInMinutes(shipping, 1050)).toBe(32);
    // Held on the road past its hour, it still has the bay to come.
    expect(truckLeavesInMinutes(shipping, 1100)).toBe(22);
    expect(truckLeavesInMinutes({ ...shipping, lifecyclePhase: 'servicing' }, 1062)).toBe(20);
    expect(truckLeavesInMinutes({ ...shipping, lifecyclePhase: 'departing' }, 1100)).toBe(0);
  });

  it('reads the schedule while it is away, and the phase before any truck has left', () => {
    const away = { ...shipping, truckActive: false, lifecyclePhase: 'scheduled' as const };
    expect(truckLeavesInMinutes({ ...away, nextArrivalMinutes: 9 }, 1011)).toBe(
      9 + DOCK_PROJECTION.arrivalToDepartureMinutes
    );
    expect(truckLeavesInMinutes({ ...shipping, lastDepartureSimulationMinutes: null }, 10)).toBe(
      DOCK_PROJECTION.approachingToDepartureMinutes
    );
  });
});
