import type { QualityTestResult } from '../stores/qcLabStore';
import { customerFit, type FlourCustomer } from './flourProfile';
import { projectDock, DOCK_PROJECTION, type DockState } from './partnerProposals';
import {
  allocateStock,
  compareDispatchOrder,
  loadableStock,
  meetsMinimum,
  gradedStock,
  trimLoads,
  type ShipmentLoad,
  type ShipmentOrder,
  type ShipmentStockBatch,
} from './shipmentPlan';

type Stock = ShipmentStockBatch & { id: string };
type Assay = Pick<
  QualityTestResult,
  'disposition' | 'proteinLevel' | 'ashContent' | 'particleSize' | 'damagedStarch'
>;

export function assayFits(test: Assay, customer: FlourCustomer) {
  return (
    test.disposition === 'released' &&
    typeof test.damagedStarch === 'number' &&
    test.ashContent >= 0 &&
    test.particleSize > 0 &&
    test.damagedStarch >= 0 &&
    customerFit(
      {
        proteinPct: test.proteinLevel,
        ashContent: test.ashContent,
        particleSize: test.particleSize,
        damagedStarch: test.damagedStarch,
      },
      customer
    )
  );
}

interface TrialInput {
  stock: readonly Stock[];
  tests: ReadonlyMap<string, Assay>;
  customer: FlourCustomer;
  requiredKg: number;
  minimumQuality: number;
  minute: number;
  dueAtMinute: number;
  orders: readonly ShipmentOrder[];
  activeOrderId: string | null;
  dock: Pick<
    DockState,
    'nextTruckInMinutes' | 'cycleMinutes' | 'capacityKg' | 'lineKgPerMinute' | 'lineProduct'
  >;
  blocked: boolean;
}

/** A snapshot. Existing orders take current stock by the fill policy first.
 * The trial only bids for separate trucks after those orders; it never counts
 * future production as buyer stock or assumes a commitment is forfeited. */
export function flourAllocationTrial(input: TrialInput) {
  const { stock, tests, customer, requiredKg, minimumQuality, minute, dueAtMinute, dock } = input;
  const orders = input.orders
    .filter((order) => order.remainingKg > 0)
    .sort((a, b) => a.dueAtMinute - b.dueAtMinute || compareDispatchOrder(a, b));
  const prior = allocateStock(orders, stock, 'flour', loadableStock);
  const reserved = new Map<string, number>();
  let reservedKg = 0;
  for (const { batchId, kg } of prior.loads) {
    reserved.set(batchId, (reserved.get(batchId) ?? 0) + kg);
    reservedKg += kg;
  }
  let rejectedKg = 0;
  const eligible = stock.flatMap((batch) => {
    if (
      batch.materialType !== 'flour' ||
      !loadableStock(batch) ||
      !Number.isFinite(batch.availableKg)
    )
      return [];
    const availableKg = batch.availableKg - (reserved.get(batch.id) ?? 0);
    if (availableKg <= 1e-6) return [];
    const test = tests.get(batch.id);
    if (
      !test ||
      !assayFits(test, customer) ||
      !Number.isFinite(batch.qualityScore) ||
      !meetsMinimum(batch.qualityScore, minimumQuality)
    ) {
      rejectedKg += availableKg;
      return [];
    }
    return [{ ...batch, availableKg }];
  });
  const { loads, eligibleKg } = allocateStock(
    [{ id: customer, product: 'flour', minimumQuality, remainingKg: requiredKg }],
    eligible,
    'flour',
    loadableStock
  );
  // Project the commitments using only stock that covers their minimums.
  const released = stock.filter((batch) => batch.disposition === 'released');
  const byGrade = (product: ShipmentOrder['product']) => {
    const { releasedKg, availableKg } = gradedStock(orders, released, product);
    return { tested: releasedKg, bench: Math.max(0, availableKg - releasedKg) };
  };
  const projectedDock = {
    ...dock,
    stock: { flour: byGrade('flour'), semolina: byGrade('semolina') },
  };
  const priorDock = projectDock(
    orders.map((order) => ({
      ...order,
      reachable: true,
      active: order.id === input.activeOrderId,
    })),
    projectedDock,
    minute
  );
  const owed = { flour: 0, semolina: 0 };
  for (const order of orders) owed[order.product] += order.remainingKg;
  const stalled =
    !(Number(dock.lineKgPerMinute) > 0) &&
    (owed.flour > projectedDock.stock.flour.tested + 1e-6 ||
      owed.semolina > projectedDock.stock.semolina.tested + 1e-6);
  const unavailable =
    input.blocked ||
    stalled ||
    priorDock.completesAt.some((at) => at === null) ||
    !Number.isFinite(dock.capacityKg) ||
    !(dock.capacityKg > 0) ||
    !Number.isFinite(dock.cycleMinutes) ||
    !(dock.cycleMinutes > 0);
  let atMinute = orders.length
    ? priorDock.finishAt + dock.cycleMinutes
    : minute + Math.max(0, dock.nextTruckInMinutes);
  const deliveries: { atMinute: number; kg: number; loads: ShipmentLoad[] }[] = [];
  let deliveredKg = 0;
  // allocateStock returns fresh load records. Consume only that private plan.
  while (
    !unavailable &&
    atMinute <= dueAtMinute &&
    loads.length &&
    deliveries.length < DOCK_PROJECTION.maxTrucks
  ) {
    const parts = trimLoads(loads, dock.capacityKg);
    let kg = 0;
    for (const part of parts) {
      kg += part.kg;
      loads[0].kg -= part.kg;
      if (loads[0].kg <= 1e-6) loads.shift();
    }
    if (kg <= 1e-6) break;
    deliveries.push({ atMinute, kg, loads: parts });
    deliveredKg += kg;
    atMinute += dock.cycleMinutes;
  }
  const stockShortKg = Math.max(0, requiredKg - eligibleKg);
  const releasedKg = Math.max(0, Math.min(requiredKg, eligibleKg) - deliveredKg);
  return {
    minute,
    dueAtMinute,
    deliveries,
    deliveredKg,
    reservedKg,
    rejectedKg,
    stockShortKg,
    releasedKg,
    shortageKg: stockShortKg + releasedKg,
    unavailable,
  };
}
