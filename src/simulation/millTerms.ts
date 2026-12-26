// Capacity agreements pay for measured work on the existing order book.
// They never mint an order, consume stock or claim a second delivery.
export const mandates = ['balanced', 'reserve', 'surplus', 'energy', 'quality', 'growers'] as const;
export type Mandate = (typeof mandates)[number];
/**
 * Instructions no longer offered. Over ten shifts with no input, against
 * `balanced`, each led on nothing: declining early programmes made 38,507
 * against 42,593, avoiding the peak tariff 40,102, both with more energy a tonne
 * and no order or grade better (systems/__tests__/partnerInstructions.playtest.test.ts).
 * They stay in `mandates` because a card saved under one still names it.
 */
const retired: readonly Mandate[] = ['reserve', 'energy'];
export const offeredMandates = mandates.filter((mandate) => !retired.includes(mandate));
export const buyers = ['growers', 'bakers', 'grid', 'carriers', 'sifters', 'premium'] as const;
export type Buyer = (typeof buyers)[number];
export const requiresPlan: Partial<Record<Buyer, string>> = {
  carriers: 'haulage-agreement',
  sifters: 'sifter-retrofit',
  premium: 'blending-bins',
};
export const termMinutes = 120;
export interface Work {
  grain: number;
  packed: number;
  shipped: number;
  power: number;
  screened: number;
  premium: number;
}
export interface Booking {
  buyer: Buyer;
  start: number;
  repeat: boolean;
  variant?: 'call' | 'raised' | 'trial';
  drawKw?: number;
  work: Work;
}
export interface Book {
  mandate: Mandate;
  // A fulfilled booking earns an invitation to a larger run. Breaking the
  // promise restores the small offer; no buyer is ever lost permanently.
  invitations: Buyer[];
  active?: Booking;
  closed: Booking[];
  /**
   * Offers nobody signed, measured by the same meters over the time they would
   * have run, so the partner's record says what signing would have paid. They
   * move no money, never enter `closed` and earn no invitation. Absent when
   * none is measured, and on a book saved before they were kept.
   */
  watched?: Booking[];
}
export const emptyBook = (): Book => ({ mandate: 'balanced', invitations: [], closed: [] });
const blank = { grain: 0, packed: 0, shipped: 0, power: 0, screened: 0, premium: 0 };
export function offer(buyer: Buyer, start: number, repeat: boolean): Booking {
  return { buyer, start, repeat, work: { ...blank } };
}

// The opening two hours at 80% packed 11.75t on 583kWh; 120% packed
// 17.87t on 776kWh. Match grid relief to dispatch, so stopping pays nothing.
export const duration = (b: Booking) =>
  b.variant === 'call' || b.variant === 'trial' ? 60 : termMinutes;

// One chance to underwrite the larger run. The new target must still be at risk.
export function raiseOffer(b: Booking, minute: number): Booking | null {
  const age = minute - b.start;
  if (b.repeat || b.variant || age < 30 || age >= 75) return null;
  const raised: Booking = { ...b, variant: 'raised' };
  const { metric, target, cap } = terms(raised);
  if (b.work[metric] >= target - 1e-6 || (cap !== null && b.work.power >= cap)) return null;
  return raised;
}

export function terms({ buyer, repeat, variant }: Booking) {
  const [metric, base, stretch, fee] = (
    {
      growers: ['grain', 16000, 22000, 180],
      bakers: ['packed', 14000, 17000, 265],
      grid: ['shipped', 4000, 5000, 205],
      carriers: ['shipped', 6500, 9000, 300],
      sifters: ['screened', 9000, 12000, 260],
      premium: ['premium', 6000, 8500, 245],
    } as const
  )[buyer];
  // Calls and handover trials give a buyer a single hour of the line. One lorry
  // can cover the dispatch asks; missing its slot is the risk.
  if (variant === 'call' || variant === 'trial')
    return {
      metric,
      target: buyer === 'carriers' ? 5000 : buyer === 'grid' ? 3500 : base * 0.5,
      fee: Math.round(fee * 0.65),
      penalty: 115,
      cap: buyer === 'grid' ? 285 : null,
    };
  const large = repeat || variant === 'raised';
  return {
    metric,
    target: large ? stretch : base,
    fee: large ? fee + 120 : fee,
    penalty: large ? 190 : 95,
    cap: buyer === 'grid' ? (large ? 510 : 610) : null,
  };
}
export function result(b: Booking) {
  const { metric, target, cap, fee, penalty } = terms(b);
  return b.work[metric] + 1e-6 >= target && (cap === null || b.work.power <= cap + 1e-6)
    ? fee
    : -penalty;
}
/** Whether the plant's work must be metered this tick: a contract runs, or an unsigned offer is measured. */
export const metersWork = (book: Book | undefined): boolean =>
  !!book && (!!book.active || !!book.watched?.length);

/** The game minute a booking is settled at. */
export const bookingEnd = (b: Booking) => b.start + duration(b);
/** An unsigned offer's measurement is kept this long past its end, for the record to read. */
const WATCH_KEPT_MINUTES = 480;

/** A booking with this tick's share of the work added. */
function measured(booking: Booking, minute: number, delta: number, work: Work): Booking {
  const end = bookingEnd(booking);
  const fraction = Math.min(1, Math.max(0, (end - minute + delta) / delta));
  const total = { ...booking.work };
  for (const key of Object.keys(blank) as (keyof Work)[]) {
    // Departures are discrete events at this tick, never prorated.
    const part = key === 'shipped' ? Number(minute <= end + 1e-6) : fraction;
    if (Number.isFinite(work[key]) && work[key] > 0) total[key] += work[key] * part;
  }
  return { ...booking, work: total };
}

export function stepBook(before: Book, minute: number, delta: number, work: Work) {
  let book = before;
  if (book.watched) {
    const { watched, ...rest } = book;
    const kept = watched
      .filter((b) => minute <= bookingEnd(b) + WATCH_KEPT_MINUTES)
      .map((b) => (minute - delta >= bookingEnd(b) ? b : measured(b, minute, delta, work)));
    book = kept.length > 0 ? { ...rest, watched: kept } : rest;
  }
  if (!book.active) return { book, amount: 0 };
  const { buyer } = book.active;
  const active = measured(book.active, minute, delta, work);
  // Match the plant meter, including incident loads. Use the complete tick,
  // even if the deadline cuts its billable share short.
  if (buyer === 'grid' && delta > 0 && Number.isFinite(work.power) && work.power >= 0)
    active.drawKw = (work.power * 60) / delta;
  if (minute + 1e-6 < bookingEnd(active)) return { book: { ...book, active }, amount: 0 };
  const amount = result(active);
  const invitations = book.invitations.filter((id) => id !== buyer);
  if (amount > 0) invitations.push(buyer);
  return {
    book: {
      mandate: book.mandate,
      invitations,
      closed: [...book.closed, active],
      ...(book.watched ? { watched: book.watched } : {}),
    },
    amount,
  };
}

export function readBook(saved: Book | undefined, minute: number): Book | undefined {
  // An instruction retired since the save goes back to the partner's own rule.
  const raw = saved && retired.includes(saved.mandate) ? { ...saved, mandate: mandates[0] } : saved;
  if (
    !raw ||
    !mandates.includes(raw.mandate) ||
    !Array.isArray(raw.closed) ||
    !Array.isArray(raw.invitations)
  )
    return;
  const valid = (b: Booking) =>
    b &&
    buyers.includes(b.buyer) &&
    typeof b.repeat === 'boolean' &&
    (b.variant === undefined ||
      (b.repeat ? b.variant === 'call' : b.variant === 'raised' || b.variant === 'trial')) &&
    (b.drawKw === undefined || (Number.isFinite(b.drawKw) && b.drawKw >= 0)) &&
    Number.isFinite(b.start) &&
    b.start >= 0 &&
    b.start <= minute &&
    Object.keys(blank).every((k) => {
      const n = b.work?.[k as keyof Work];
      return Number.isFinite(n) && n >= 0;
    });
  if (
    raw.invitations.some((id) => !buyers.includes(id)) ||
    new Set(raw.invitations).size !== raw.invitations.length ||
    raw.closed.some((b) => !valid(b) || b.start + duration(b) > minute + 1e-6) ||
    (raw.active !== undefined &&
      (!valid(raw.active) || raw.active.start + duration(raw.active) <= minute))
  )
    return;
  if (raw.watched === undefined) return raw;
  // A measurement only informs a record: an unreadable one is dropped, never the book.
  const { watched, ...book } = raw;
  const kept = Array.isArray(watched) ? watched.filter(valid) : [];
  return kept.length > 0 ? { ...book, watched: kept } : book;
}
