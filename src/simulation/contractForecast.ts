/**
 * What a capacity contract's measure will reach by its deadline, as the plant
 * stands (finding FE2). The panel's dispatch window and the partner's card
 * both read it, so the price on the card and the figure in the book are one
 * figure.
 *
 * - What leaves on trucks is the dock projection's own shipments
 *   (partnerProposals projectDock) that leave by the deadline: one product a
 *   truck, never more than its orders still owe. The slots a truck could leave
 *   in say nothing about whether there is anything owed to put on it.
 * - What the line mills, sifts and packs is what the open orders still need,
 *   as fast as the line works it. Work already past a stage is not worked
 *   there again.
 * - Power is the site standing idle, plus each stage for as long as it works.
 *
 * Checked against ten no-input shifts traced every five game minutes: where no
 * programme was taken inside the two hours, the middle error was nil on
 * dispatch and packing, 285 kg over on grain milled and 10 kWh under on power.
 * Of the 583 times it said the grid's smaller contract would be met, 561 were.
 * It is weakest on a one-hour milling contract, where a yes was right about
 * half the time.
 *
 * It reads the orders open now. A programme taken after the contract is signed
 * adds work it does not foresee. Pure: the runtime (systems/capacityRuntime.ts)
 * reads the plant.
 */
import { bookingEnd, duration, terms, type Booking } from './millTerms';
import { projectDock, type DockState } from './partnerProposals';

type Product = 'flour' | 'semolina';
type ByProduct = Record<Product, number>;

/** The plant as the forecast reads it. */
export interface ContractPlant {
  minute: number;
  dock: DockState;
  /** The product aboard the truck at the dock; null when none is. It leaves with that, whatever the line is on. */
  loading: Product | null;
  /** A quality question holds dispatch: nothing leaves until somebody clears it. */
  held: boolean;
  /** Kilograms the open orders need packed, beyond the packed stock that meets them. */
  unpackedKg: ByProduct;
  /** Of those, packed-equivalent kilograms already through the mills. */
  pastMillsKg: ByProduct;
  /** Of those, packed-equivalent kilograms already through the sifters. */
  pastSiftersKg: ByProduct;
  /** Whether flour packs now at the premium buyer's grade. */
  premiumGrade: boolean;
  /** What the site uses standing idle over the next minutes (kWh). */
  idleKwh: (minutes: number) => number;
  /** What each stage draws beyond idle while it works (kW). */
  workingKw: { mills: number; sifters: number; packers: number };
}

/** What the measure reaches by the deadline, and the energy used by then. */
export interface ContractForecast {
  /** Kilograms from now to the deadline, on top of what the contract has already measured. */
  kg: number;
  /** Energy from now to the deadline (kWh). */
  kwh: number;
}

/** Grain milled for each kilogram packed: the mill's extraction times the sifter's (materialFlowStore). */
export const GRAIN_PER_PACKED_KG: ByProduct = {
  flour: 1 / (0.72 * 0.95),
  semolina: 1 / (0.65 * 0.95),
};

/**
 * How fast each stage works an order, as a multiple of the dock projection's
 * line rate (which is packing with its start-up in it), and the minutes it
 * loses between products. Fitted on ten no-input shifts traced every five game
 * minutes (24 December 2026): the mills and sifters run ahead of the packers,
 * so they draw power for less of the time than the packers do.
 */
export const STAGE = {
  mills: { pace: 1.3, changeoverMinutes: 5 },
  sifters: { pace: 1.3, changeoverMinutes: 5 },
  packers: { pace: 1.1, changeoverMinutes: 10 },
} as const;

const positive = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);
const PRODUCTS: readonly Product[] = ['flour', 'semolina'];

/** Kilograms on trucks that leave from now to `deadline`. */
export function shippedBy(plant: ContractPlant, deadline: number): number {
  if (plant.held) return 0;
  let { orders } = plant.dock;
  // The loaded truck leaves with what it has aboard. The line may already be
  // on another product, so the first order owed of the truck's own leads.
  const active = orders.find((order) => order.active);
  if (plant.loading && active && active.product !== plant.loading) {
    const aboard = orders
      .filter(
        (order) => order.product === plant.loading && order.reachable && order.remainingKg > 0
      )
      .sort((a, b) => a.dueAtMinute - b.dueAtMinute)[0];
    if (aboard) orders = orders.map((order) => ({ ...order, active: order === aboard }));
  }
  let kg = 0;
  for (const list of projectDock(orders, plant.dock, plant.minute).shipments)
    for (const shipment of list) if (shipment.at <= deadline + 1e-6) kg += positive(shipment.kg);
  return kg;
}

/**
 * Packed-equivalent kilograms a stage works in `minutes`, and how long it
 * works: the product the line is on first, then the other after a changeover.
 */
function worked(
  left: ByProduct,
  plant: ContractPlant,
  minutes: number,
  { pace, changeoverMinutes }: (typeof STAGE)[keyof typeof STAGE]
) {
  const rate = positive(plant.dock.lineKgPerMinute ?? 0) * pace;
  const kg: ByProduct = { flour: 0, semolina: 0 };
  let busy = 0;
  if (!(rate > 0)) return { kg, busy };
  const first = plant.dock.lineProduct ?? (left.flour > 0 ? 'flour' : 'semolina');
  let clock = 0;
  for (const product of [...PRODUCTS].sort((a) => (a === first ? -1 : 1))) {
    const owed = positive(left[product]);
    if (owed <= 0) continue;
    if (product !== first) clock += changeoverMinutes;
    const spell = Math.min(owed / rate, Math.max(0, minutes - clock));
    kg[product] = spell * rate;
    busy += spell;
    clock += spell;
  }
  return { kg, busy };
}

const beyond = (total: ByProduct, past: ByProduct): ByProduct => ({
  flour: positive(positive(total.flour) - positive(past.flour)),
  semolina: positive(positive(total.semolina) - positive(past.semolina)),
});

/** What `booking` will add to its measure from now to its deadline. */
export function forecastContract(booking: Booking, plant: ContractPlant): ContractForecast {
  const { metric } = terms(booking);
  const deadline = bookingEnd(booking);
  const minutes = Math.min(duration(booking), Math.max(0, deadline - plant.minute));
  const milled = worked(beyond(plant.unpackedKg, plant.pastMillsKg), plant, minutes, STAGE.mills);
  const sifted = worked(
    beyond(plant.unpackedKg, plant.pastSiftersKg),
    plant,
    minutes,
    STAGE.sifters
  );
  const packed = worked(plant.unpackedKg, plant, minutes, STAGE.packers);
  const kwh =
    positive(plant.idleKwh(minutes)) +
    (positive(plant.workingKw.mills) * milled.busy +
      positive(plant.workingKw.sifters) * sifted.busy +
      positive(plant.workingKw.packers) * packed.busy) /
      60;
  const kg =
    metric === 'shipped'
      ? shippedBy(plant, deadline)
      : metric === 'grain'
        ? milled.kg.flour * GRAIN_PER_PACKED_KG.flour +
          milled.kg.semolina * GRAIN_PER_PACKED_KG.semolina
        : metric === 'screened'
          ? sifted.kg.flour
          : metric === 'premium'
            ? plant.premiumGrade
              ? packed.kg.flour
              : 0
            : packed.kg.flour + packed.kg.semolina;
  return { kg, kwh };
}
