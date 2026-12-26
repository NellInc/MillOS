import type { CustomerOrder } from '../stores/operationsCampaignStore';

/**
 * The delivery programmes a player accepts after the first. Pure and
 * deterministic: the same programme number and shift always give the same
 * commitments, so a shift is replayable and its review comparable.
 *
 * Every programme carries the same three customers (there are no others), but
 * not the same day: which customer is the rush rotates with the programme
 * number, a night programme carries a larger bulk order with more time, and
 * each programme has one choice the card names. The rush pays more but is due
 * soon and costs double the usual late penalty; the controller runs it first,
 * and it leaves on the first truck. Choosing a commitment for another product
 * first keeps the line on its grain but holds the rush back a truck, past its
 * due time. When the rush is the only order on its grain, running it first
 * means changing the line over to that grain and back.
 *
 * Feasibility: every deadline asks for no more kilograms per minute than the
 * first programme's guided delivery (6,000 kg in 240 min from a cold start,
 * 25 kg/min), which the real-truck journey test meets at standard pace.
 * Working if programmes.test.ts pins that ratio for every programme and shift
 * and UnifiedGameTick.playableJourney.test.ts delivers programmes 2 to 4 on
 * time through real truck travel at pace 30.
 */

export type ProgrammeShift = 'morning' | 'afternoon' | 'night';

/**
 * A one-truck rush: due soon, paid more, late at twice the usual rate.
 *
 * The window is one truck wide. At standard pace the yard, not the line, sets
 * the pace: a shipping truck leaves about every 77 game minutes, and the
 * changeover to the rush's grain hides inside that wait. Run first, the rush
 * leaves on the first truck (about 83 min after acceptance); deferred behind
 * a commitment for another product it waits for the next (about 160 min).
 * At 150 min the deferred rush was 10 min late, a rounding error; at 125 it
 * is about 35 min late. 125 is also the floor the feasibility margin allows
 * (2,500 kg at 80% of the guided 25 kg/min).
 * Working if UnifiedGameTick.playableJourney.test.ts ships the rush run first
 * with at least 20 min to spare and the deferred rush at least 20 min late.
 */
export const PROGRAMME_RUSH = {
  kg: 2500,
  windowMinutes: 125,
  premiumPercent: 30,
  latePenaltyFactor: 2,
} as const;
/** The second commitment, at its customer's usual terms. */
export const PROGRAMME_STANDARD = { kg: 3000, windowMinutes: 300 } as const;
/** A two-truck bulk order; larger, with more time, on the night shift. */
export const PROGRAMME_BULK = {
  kg: 6000,
  windowMinutes: 420,
  nightKg: 8000,
  nightWindowMinutes: 540,
} as const;

/** The shift a window key names (`day-N-<shift>`); morning when unknown. */
export function programmeShift(shiftKey: string | null | undefined): ProgrammeShift {
  const shift = shiftKey?.split('-').at(-1);
  return shift === 'afternoon' || shift === 'night' ? shift : 'morning';
}

const roundMoney = (value: number) =>
  Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0;

/**
 * Programme `programmeNumber` (2 for the first one accepted after the guided
 * programme) from the customers' own terms (`templates`, the first
 * programme's orders, one per customer), due relative to `elapsedMinutes`.
 * Orders are returned in the order the controller runs them: rush, standard,
 * bulk. `idPrefix` keeps ids unique across a long session.
 */
export function buildProgramme(
  templates: readonly CustomerOrder[],
  programmeNumber: number,
  shift: ProgrammeShift,
  elapsedMinutes: number,
  idPrefix = `programme-${programmeNumber}`
): CustomerOrder[] {
  const count = templates.length;
  if (count === 0) return [];
  const number = Number.isFinite(programmeNumber) ? Math.max(2, Math.floor(programmeNumber)) : 2;
  const startMinute = Number.isFinite(elapsedMinutes) ? Math.max(0, elapsedMinutes) : 0;
  // Programme 2 leads with the second customer, so the guided programme's
  // lead is not the first rush.
  const rushIndex = (number - 1) % count;
  const pick = (offset: number) => templates[(rushIndex + offset) % count];
  const night = shift === 'night';
  const fresh = (template: CustomerOrder, index: number): CustomerOrder => ({
    ...template,
    id: `${idPrefix}-order-${index + 1}`,
    shippedKg: 0,
    qualityFailureKg: 0,
    status: index === 0 ? 'active' : 'planned',
    batchIds: [],
    manifestIds: [],
    completedAtMinute: null,
  });
  const rush = pick(0);
  return [
    {
      ...fresh(rush, 0),
      requiredKg: PROGRAMME_RUSH.kg,
      dueAtMinute: startMinute + PROGRAMME_RUSH.windowMinutes,
      priority: 'critical',
      revenuePerKg: roundMoney(rush.revenuePerKg * (1 + PROGRAMME_RUSH.premiumPercent / 100)),
      latePenaltyPerKgHour: roundMoney(
        rush.latePenaltyPerKgHour * PROGRAMME_RUSH.latePenaltyFactor
      ),
      rushPremiumPercent: PROGRAMME_RUSH.premiumPercent,
    },
    {
      ...fresh(pick(1), 1),
      requiredKg: PROGRAMME_STANDARD.kg,
      dueAtMinute: startMinute + PROGRAMME_STANDARD.windowMinutes,
      priority: 'high',
    },
    {
      ...fresh(pick(2), 2),
      requiredKg: night ? PROGRAMME_BULK.nightKg : PROGRAMME_BULK.kg,
      dueAtMinute:
        startMinute + (night ? PROGRAMME_BULK.nightWindowMinutes : PROGRAMME_BULK.windowMinutes),
      priority: 'normal',
    },
  ];
}

/** A larger order goes up in half tonnes, the step every amount above is written in. */
export const PROGRAMME_STEP_KG = 500;

/** One order grown: the weight it asks for once the larger programme is agreed. */
export interface OrderGrowth {
  orderId: string;
  toKg: number;
}

/**
 * What an order of `kg` asks for in a programme `factor` times the size, to the
 * nearest half tonne and never less than it asked for.
 */
export function largerOrderKg(kg: number, factor: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  if (!Number.isFinite(factor) || factor <= 1) return kg;
  return Math.max(kg, Math.round((kg * factor) / PROGRAMME_STEP_KG) * PROGRAMME_STEP_KG);
}

/** What a truck at the dock holds, as far as an order's own start is read from it. */
export interface DockLoad {
  status: string;
  loadedKg: number;
  materialType: string | null;
}

/**
 * Whether nothing of an order has been started at the dock: it is open, no
 * kilogram of it has shipped, and no truck is loading its product (a truck
 * fills across every open order of its product, so any load of it may be this
 * order's). Only such an order may still change size.
 */
export function orderUntouched(
  order: Pick<CustomerOrder, 'status' | 'shippedKg' | 'manifestIds' | 'recipe'>,
  load: DockLoad | null | undefined
): boolean {
  if (order.status === 'fulfilled' || order.status === 'cancelled') return false;
  if (order.shippedKg > 0 || order.manifestIds.length > 0) return false;
  const loading =
    !!load &&
    (load.status === 'loading' || load.status === 'ready' || load.status === 'held') &&
    load.loadedKg > 1e-6 &&
    load.materialType === order.recipe.finishedMaterial;
  return !loading;
}

/**
 * The open rush order of the running programme, whether another open order is
 * for a different product (so putting that one first holds the rush back a
 * truck), and whether it is the only open order on its grain (so running it
 * first means a changeover each way).
 */
export function openRush(orders: readonly CustomerOrder[]) {
  const open = orders.filter(
    (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
  );
  const rush = open.find((order) => (order.rushPremiumPercent ?? 0) > 0);
  if (!rush) return null;
  const others = open.filter((order) => order.id !== rush.id);
  return {
    order: rush,
    // Shipped product is credited to the rush before any other order of it,
    // so only a commitment for another product can make it wait for a truck.
    deferrable: others.some(
      (order) => order.recipe.finishedMaterial !== rush.recipe.finishedMaterial
    ),
    onlyOnItsGrain:
      others.length > 0 &&
      others.every((order) => order.recipe.sourceMaterial !== rush.recipe.sourceMaterial),
  };
}
