/**
 * A GOOD SHIFT, NOTICED (art entry C14): what the mill has to be glad of.
 *
 * Two questions, asked of the campaign's own orders and of nothing else:
 *
 *  - has a programme been delivered? Then a flag flies from the clock tower for the
 *    rest of that day. An order counts when the plant has credited it, which is when
 *    the lorry has left the site, so this one is a fact.
 *  - does the lorry that is about to pull out finish a programme, or get an order away
 *    only just in time? The credit comes too late for anybody at the dock to raise a
 *    thumb, so this one is a forecast from what the lorry has aboard.
 *
 * It is the shift that is praised, never a person (D-008), and nothing is said (D-012).
 * Nothing here is stored: a reload, a pause or a replay reads the same orders and sees
 * the same flag. No React, no three.js.
 */
import {
  programmeOfOrder,
  type CustomerOrder,
  type DispatchLoadSnapshot,
} from '../../stores/operationsCampaignStore';
import { STANDARD_GAME_SPEED } from '../pace';
import { compareDispatchOrder } from '../shipmentPlan';

type Order = Pick<
  CustomerOrder,
  'id' | 'status' | 'requiredKg' | 'shippedKg' | 'dueAtMinute' | 'priority' | 'completedAtMinute'
> & { readonly recipe: Pick<CustomerOrder['recipe'], 'finishedMaterial'> };

const isOpen = ({ status }: Order) => status !== 'fulfilled' && status !== 'cancelled';
const EPSILON_KG = 1e-6;

/**
 * The campaign minute at which the newest whole programme was delivered, or null. Whole:
 * every order of it has gone out and none was given up. A late one still counts, because
 * the customer has the flour; what lateness costs is in the books.
 */
export function programmeDeliveredAt(orders: readonly Order[], elapsedMinutes: number) {
  let newest: number | null = null;
  for (const order of orders) {
    const at = order.completedAtMinute;
    if (order.status !== 'fulfilled' || at === null || !(at <= elapsedMinutes)) continue;
    if (newest !== null && at <= newest) continue;
    // The last of its programme to go, with nothing of it open or given up.
    const programme = programmeOfOrder(order.id);
    const whole = orders.every(
      (other) =>
        programmeOfOrder(other.id) !== programme ||
        (other.status === 'fulfilled' && (other.completedAtMinute ?? 0) <= at)
    );
    if (whole) newest = at;
  }
  return newest;
}

/** Hours a flag flies at the least, for a programme delivered late in the evening. */
const FLIES_AT_LEAST = 6;
/** Seconds of standard pace: from the word to the bundle's start, up the pole, and out of its folds. */
export const FLAG_TIMES = { waits: 1.5, climbs: 7, opens: 3.6, folds: 3.4 } as const;
const SECONDS_AN_HOUR = 3600 / STANDARD_GAME_SPEED;
const smooth = (s: number) => {
  const t = Math.max(0, Math.min(1, s));
  return t * t * (3 - 2 * t);
};

export interface FlagNow {
  /** 0 at the pole's foot, 1 at its top; and 0 rolled up, 1 flying. */
  climb: number;
  open: number;
}

/**
 * The flag at `hour`, counted from day 0. It goes up rolled, is broken out at the top,
 * and is folded and brought down at midnight.
 */
export function flagAt(
  orders: readonly Order[],
  elapsedMinutes: number,
  hour: number,
  out: FlagNow
): FlagNow {
  out.climb = out.open = 0;
  const delivered = programmeDeliveredAt(orders, elapsedMinutes);
  if (delivered === null) return out;
  const up = hour - (elapsedMinutes - delivered) / 60;
  const down = Math.max((Math.floor(up / 24) + 1) * 24, up + FLIES_AT_LEAST);
  const { waits, climbs, opens, folds } = FLAG_TIMES;
  const since = (hour - up) * SECONDS_AN_HOUR - waits;
  const left = (down - hour) * SECONDS_AN_HOUR;
  if (since <= 0 || left <= 0) return out;
  out.climb = Math.min(smooth(since / climbs), smooth(left / climbs));
  out.open = Math.min(
    smooth((since - climbs - 0.4) / opens),
    smooth((left - climbs - 0.4) / folds)
  );
  return out;
}

/**
 * Game minutes from a lorry's getting ready to leave until it is in the tunnel, where the
 * plant credits its load. Only this forecast reads it (`goodShift.test.ts` drives one out).
 */
export const DRIVE_OUT_MINUTES = 13.3;

/** Closer to its due time than this, in game minutes, and an order got away just in time. */
export const JUST_IN_TIME = 15;

/**
 * Whether the lorry with this load aboard is one to be glad of as it pulls out.
 * `driveMinutes`: until the plant will credit it. The load goes to the open orders of its
 * product in the plant's own order.
 */
export function goodDeparture(
  orders: readonly Order[],
  load: Pick<DispatchLoadSnapshot, 'status' | 'loadedKg' | 'materialType'>,
  elapsedMinutes: number,
  driveMinutes: number
): 'last' | 'just-in-time' | null {
  if (load.status !== 'ready' || !(load.loadedKg > EPSILON_KG)) return null;
  const queue = orders
    .filter((order) => isOpen(order) && order.recipe.finishedMaterial === load.materialType)
    .sort(compareDispatchOrder);
  let left = load.loadedKg;
  let justInTime = false;
  const finished = new Set<string>();
  for (const order of queue) {
    const owed = Math.max(0, order.requiredKg - order.shippedKg);
    if (left + EPSILON_KG < owed) break;
    left -= owed;
    finished.add(order.id);
    const spare = order.dueAtMinute - (elapsedMinutes + driveMinutes);
    justInTime ||= spare >= 0 && spare < JUST_IN_TIME;
  }
  for (const id of finished) {
    const programme = programmeOfOrder(id);
    const whole = orders.every(
      (order) =>
        programmeOfOrder(order.id) !== programme ||
        order.status === 'fulfilled' ||
        finished.has(order.id)
    );
    if (whole) return 'last';
  }
  return justInTime ? 'just-in-time' : null;
}
