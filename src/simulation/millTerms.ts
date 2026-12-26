// Capacity agreements pay for measured work on the existing order book.
// They never mint an order, consume stock or claim a second delivery.
export const mandates = ['balanced', 'reserve', 'surplus', 'energy', 'quality', 'growers'] as const;
export type Mandate = (typeof mandates)[number];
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
export function stepBook(book: Book, minute: number, delta: number, work: Work) {
  if (!book.active) return { book, amount: 0 };
  const { start, buyer } = book.active;
  const end = start + duration(book.active);
  const fraction = Math.min(1, Math.max(0, (end - minute + delta) / delta));
  const measured = { ...book.active.work };
  for (const key of Object.keys(blank) as (keyof Work)[]) {
    // Departures are discrete events at this tick, never prorated.
    const part = key === 'shipped' ? Number(minute <= end + 1e-6) : fraction;
    if (Number.isFinite(work[key]) && work[key] > 0) measured[key] += work[key] * part;
  }
  const active = { ...book.active, work: measured };
  // Match the plant meter, including incident loads. Use the complete tick,
  // even if the deadline cuts its billable share short.
  if (buyer === 'grid' && delta > 0 && Number.isFinite(work.power) && work.power >= 0)
    active.drawKw = (work.power * 60) / delta;
  if (minute + 1e-6 < end) return { book: { ...book, active }, amount: 0 };
  const amount = result(active);
  const invitations = book.invitations.filter((id) => id !== buyer);
  if (amount > 0) invitations.push(buyer);
  return { book: { mandate: book.mandate, invitations, closed: [...book.closed, active] }, amount };
}

export function readBook(raw: Book | undefined, minute: number): Book | undefined {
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
  return raw;
}
