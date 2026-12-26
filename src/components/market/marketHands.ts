/**
 * HANDS AT THE MARKET (art entry C10). A seller picks, weighs, wraps and hands
 * over; a shopper points, takes the bag, drops it in the basket and pays. Both
 * read the same second of the same sale, so the bag changes hands in one place.
 *
 * Plain numbers in the person's own frame, as the flour test has them: +z ahead
 * over the counter, +x to their left, y from the ground. Nothing here keeps any
 * state: a pose follows from the hour alone, and a replay shows it again.
 */
import { MARKET_SALES, saleSecond, type Sale } from '../../simulation/marketDay';
import type { StallId } from '../../constants/marketLayout';
import type { FlourTestState, TestHand } from '../workers/flourTest';

export type Grip = readonly [
  x: number,
  y: number,
  z: number,
  fx: number,
  fy: number,
  fz: number,
  px: number,
  py: number,
  pz: number,
  curl: number,
];
export type Row = readonly [second: number, grip: Grip];
export type Look = readonly [
  second: number,
  lean: number,
  twist: number,
  yaw: number,
  pitch: number,
];

export const mirror = (g: Grip): Grip => [
  -g[0],
  g[1],
  g[2],
  -g[3],
  g[4],
  g[5],
  -g[6],
  g[7],
  g[8],
  g[9],
];

/** Of a sale: when the bag is filled, when it changes hands, and when it is in the basket. */
export const SALE = { filled: 9.6, given: 14.7, stowed: 17.3, seconds: 23 } as const;

const EDGE: Grip = [-0.21, 0.98, 0.27, 0.3, -0.12, 0.94, 0, -1, -0.1, 0.18];
const OVER_TRAY: Grip = [-0.14, 1.2, 0.6, 0.1, -0.35, 0.93, 0, -0.95, -0.3, 0.12];
const IN_TRAY: Grip = [-0.12, 1.1, 0.66, 0.05, -0.72, 0.69, 0, -0.7, -0.72, 0.62];
const OVER_PAN: Grip = [0.27, 1.26, 0.36, 0.72, -0.4, 0.56, 0, -1, -0.2, 0.62];
const PAN_OPEN: Grip = [0.29, 1.23, 0.36, 0.72, -0.42, 0.55, 0, -1, -0.2, 0.14];
const BAG_SIDE: Grip = [-0.085, 1.1, 0.33, 0.16, -0.12, 0.98, 1, -0.05, 0, 0.32];
const BAG_FOLD: Grip = [-0.06, 1.19, 0.34, 0.55, -0.25, 0.8, 0.8, -0.5, 0, 0.6];
const OFFER: Grip = [-0.12, 1.2, 0.92, 0.05, -0.1, 0.98, 0.9, 0.42, 0, 0.5];
const PALM_UP: Grip = [-0.12, 1.16, 0.86, 0.04, 0.02, 0.99, 0.1, 1, 0, 0.3];

const SELLER_RIGHT: readonly Row[] = [
  [0, EDGE],
  [1.3, EDGE],
  [2.3, OVER_TRAY],
  [2.8, IN_TRAY],
  [3.2, IN_TRAY],
  [4.1, OVER_PAN],
  [4.5, PAN_OPEN],
  [5.3, OVER_TRAY],
  [5.7, IN_TRAY],
  [6, IN_TRAY],
  [6.9, OVER_PAN],
  [7.2, PAN_OPEN],
  [8, EDGE],
  [8.8, EDGE],
  [9.6, BAG_SIDE],
  [10.6, BAG_SIDE],
  [11.3, BAG_FOLD],
  [12.8, BAG_FOLD],
  [13.9, OFFER],
  [15, OFFER],
  [16.1, EDGE],
  [17.4, EDGE],
  [18.3, PALM_UP],
  [19.5, PALM_UP],
  [20.6, EDGE],
  [23, EDGE],
];
const SELLER_LEFT: readonly Row[] = [
  [0, mirror(EDGE)],
  [8.6, mirror(EDGE)],
  [9.6, mirror(BAG_SIDE)],
  [10.6, mirror(BAG_SIDE)],
  [11.3, mirror(BAG_FOLD)],
  [12.9, mirror(BAG_FOLD)],
  [14, mirror(EDGE)],
  [23, mirror(EDGE)],
];
/** To the customer, the tray, the pan's dial, the bag, and the customer again. */
const SELLER_LOOK: readonly Look[] = [
  [0, 0.04, 0, 0, 0.02],
  [1.4, 0.04, 0, 0, 0.02],
  [2.4, 0.26, 0.06, -0.05, 0.42],
  [3.4, 0.26, 0.06, -0.05, 0.42],
  [4.2, 0.08, 0.12, 0.42, 0.34],
  [5.4, 0.26, 0.06, -0.05, 0.42],
  [6.2, 0.26, 0.06, -0.05, 0.42],
  [7, 0.08, 0.1, 0.44, 0.3],
  [8.4, 0.05, 0.04, 0.42, 0.26],
  [9.6, 0.08, 0, 0, 0.42],
  [12.8, 0.08, 0, 0, 0.42],
  [13.9, 0.62, 0.42, -0.3, -0.3],
  [15, 0.62, 0.42, -0.3, -0.32],
  [16.2, 0.04, 0, 0, 0],
  [17.6, 0.05, 0, 0, 0.04],
  [18.4, 0.6, 0.4, -0.3, -0.05],
  [19.5, 0.6, 0.4, -0.3, -0.2],
  [20.6, 0.04, 0, 0, 0],
  [23, 0.04, 0, 0, 0],
];

export const SIDE: Grip = [-0.25, 0.8, 0.05, 0.02, -0.99, 0.1, 1, 0, 0, 0.22];
const POINT: Grip = [-0.12, 1.2, 0.5, 0.12, -0.3, 0.95, 0, -0.95, -0.3, 0.42];
const CHIN: Grip = [-0.07, 1.36, 0.2, 0.5, 0.75, 0.05, 0.1, 0.1, -1, 0.55];
const TAKE: Grip = [-0.12, 1.18, 0.9, 0.05, 0.06, 0.99, 0.72, 0.68, 0, 0.5];
const TO_CHEST: Grip = [-0.02, 1.08, 0.34, 0.5, -0.2, 0.84, 0.8, 0.5, 0, 0.5];
const IN_BASKET: Grip = [0.16, 0.98, 0.27, 0.62, -0.72, 0.3, 0.3, -0.2, -0.92, 0.45];
const COIN: Grip = [-0.12, 1.24, 0.86, 0.04, -0.2, 0.97, 0, -1, -0.1, 0.6];
/** The basket hangs from the left hand. */
const HANDLE: Grip = [0.27, 0.8, 0.06, 0, -1, 0.02, -1, 0, 0, 0.85];
const HANDLE_UP: Grip = [0.24, 0.9, 0.24, 0, -0.96, 0.28, -1, 0, 0, 0.85];

const BUYER_RIGHT: readonly Row[] = [
  [0, SIDE],
  [1, SIDE],
  [2, POINT],
  [3.6, POINT],
  [4.7, SIDE],
  [6.4, SIDE],
  [7.4, CHIN],
  [9.4, CHIN],
  [10.6, SIDE],
  [12.8, SIDE],
  [13.9, TAKE],
  [15, TAKE],
  [15.9, TO_CHEST],
  [17, IN_BASKET],
  [17.4, IN_BASKET],
  [18.3, COIN],
  [19.2, COIN],
  [20.4, SIDE],
  [23, SIDE],
];
const BUYER_LEFT: readonly Row[] = [
  [0, HANDLE],
  [15.4, HANDLE],
  [16.5, HANDLE_UP],
  [17.6, HANDLE_UP],
  [18.6, HANDLE],
  [23, HANDLE],
];
const BUYER_LOOK: readonly Look[] = [
  [0, 0.02, 0, 0, 0.02],
  [1.6, 0.1, 0.04, -0.1, 0.38],
  [3.8, 0.1, 0.04, -0.1, 0.34],
  [5, 0.02, 0, 0, 0.04],
  [6.4, 0.08, 0, 0.22, 0.36],
  [9.4, 0.05, 0, -0.2, 0.32],
  [11, 0.02, 0, 0, 0.12],
  [12.8, 0.03, 0, 0, 0.02],
  [13.9, 0.6, 0.42, -0.3, -0.2],
  [15, 0.6, 0.42, -0.3, -0.24],
  [16.6, 0.08, -0.05, 0.42, 0.5],
  [17.4, 0.08, -0.05, 0.42, 0.5],
  [18.3, 0.58, 0.4, -0.3, -0.05],
  [19.2, 0.58, 0.4, -0.3, -0.2],
  [20.4, 0.01, 0, 0, 0],
  [23, 0.01, 0, 0, 0],
];

/** Between two rows, starting and stopping at rest; the rows before `t` found by walking on. */
function between(rows: readonly (readonly [number, ...unknown[]])[], t: number): [number, number] {
  let i = 0;
  while (i < rows.length - 2 && t >= rows[i + 1][0]) i++;
  const from = rows[i][0];
  const s = Math.max(0, Math.min(1, (t - from) / (rows[i + 1][0] - from)));
  at[0] = i;
  at[1] = s * s * (3 - 2 * s);
  return at;
}
const at: [number, number] = [0, 0];

export function put(hand: TestHand, a: Grip, b: Grip, s: number) {
  const m = (k: number) => a[k] + (b[k] - a[k]) * s;
  hand.x = m(0);
  hand.y = m(1);
  hand.z = m(2);
  hand.fx = m(3);
  hand.fy = m(4);
  hand.fz = m(5);
  hand.px = m(6);
  hand.py = m(7);
  hand.pz = m(8);
  hand.curl = m(9);
}
export function follow(hand: TestHand, rows: readonly Row[], t: number) {
  const [i, s] = between(rows, t);
  put(hand, rows[i][1], rows[i + 1][1], s);
}
export function look(out: FlourTestState, rows: readonly Look[], t: number) {
  const [i, s] = between(rows, t);
  const a = rows[i];
  const b = rows[i + 1];
  out.lean = a[1] + (b[1] - a[1]) * s;
  out.twist = a[2] + (b[2] - a[2]) * s;
  out.lookYaw = a[3] + (b[3] - a[3]) * s;
  out.lookPitch = a[4] + (b[4] - a[4]) * s;
}

/** Moves a hand from where it is toward a grip. */
export function ease(hand: TestHand, to: Grip, s: number) {
  const m = (from: number, k: number) => from + (to[k] - from) * s;
  hand.x = m(hand.x, 0);
  hand.y = m(hand.y, 1);
  hand.z = m(hand.z, 2);
  hand.fx = m(hand.fx, 3);
  hand.fy = m(hand.fy, 4);
  hand.fz = m(hand.fz, 5);
  hand.px = m(hand.px, 6);
  hand.py = m(hand.py, 7);
  hand.pz = m(hand.pz, 8);
  hand.curl = m(hand.curl, 9);
}

export const wave = (seconds: number, period: number) => Math.sin((seconds / period) * 2 * Math.PI);
export const bump = (t: number, from: number, to: number, soft = 0.7) => {
  const rise = Math.max(0, Math.min(1, (t - from) / soft));
  const fall = Math.max(0, Math.min(1, (to - t) / soft));
  const s = Math.min(rise, fall);
  return s * s * (3 - 2 * s);
};

export interface MarketRole {
  readonly seller?: StallId;
  readonly seated?: boolean;
}

/** The sale at a counter now, whoever is buying. `second` counts within the script. */
export interface SaleNow {
  sale: Sale | null;
  second: number;
}
/** The script ends a little before the customer turns away. */
export const scriptStart = ({ from, until }: Sale) => until - from - SALE.seconds - 1.5;

export function saleAt(stall: StallId, hour: number, out: SaleNow): SaleNow {
  out.sale = null;
  out.second = 0;
  for (const sale of MARKET_SALES) {
    if (sale.stall !== stall) continue;
    const into = saleSecond(sale, hour);
    if (into < 0) continue;
    out.sale = sale;
    out.second = Math.max(0, Math.min(SALE.seconds, into - scriptStart(sale)));
  }
  return out;
}

const SMOOTH_CLOTH = 5.2;
/** Alone at the stall: hands on the boards, a cloth along the edge, a look round the square. */
function minding(out: FlourTestState, seconds: number, own: number) {
  const t = (seconds + own * 7.3) % 26;
  put(out.right, EDGE, EDGE, 0);
  put(out.left, mirrorEdge, mirrorEdge, 0);
  const wiping = bump(t, 4, 14, 1);
  out.right.x += wiping * 0.13 * wave(t, SMOOTH_CLOTH / 2);
  out.right.z += wiping * (0.05 + 0.03 * wave(t, SMOOTH_CLOTH));
  const tidying = bump(t, 16, 23, 1.1);
  if (tidying > 0) {
    const reach = 0.5 + 0.5 * wave(t - 16, 3.5);
    ease(out.right, IN_TRAY, tidying * (0.55 + 0.45 * reach));
    ease(out.left, mirrorTray, tidying * (1 - 0.35 * reach));
  }
  out.lean = 0.04 + 0.05 * wiping + 0.2 * tidying;
  out.twist = 0.05 * wiping * wave(t, SMOOTH_CLOTH / 2);
  out.lookYaw = 0.45 * bump(t, 0.4, 3.6, 0.9) - 0.4 * bump(t, 23.2, 26, 0.8);
  out.lookPitch = 0.36 * wiping + 0.42 * tidying;
}
const mirrorEdge = mirror(EDGE);
const mirrorTray = mirror(IN_TRAY);

export function sellerHands(out: FlourTestState, stall: StallId, hour: number, now: SaleNow) {
  const own = MARKET_SALES.findIndex((sale) => sale.stall === stall);
  saleAt(stall, hour, now);
  const seconds = (hour % 24) * 120;
  if (!now.sale || now.second <= 0) {
    minding(out, seconds, own);
    return;
  }
  follow(out.right, SELLER_RIGHT, now.second);
  follow(out.left, SELLER_LEFT, now.second);
  look(out, SELLER_LOOK, now.second);
  // The paper is worked, not held still.
  const folding = bump(now.second, 9.8, 12.8, 0.5);
  out.right.y += folding * 0.018 * wave(now.second, 0.9);
  out.left.y -= folding * 0.018 * wave(now.second, 0.9);
}

/**
 * Drawing the sheet over the goods, or off them: both hands on its edge as far as
 * they reach. It goes along the counter, from the seller's left end to the right, as
 * `over` goes from 0 to 1; `stands` is how far right of the middle they stand.
 */
export function drawingHands(out: FlourTestState, over: number, height: number, stands: number) {
  const at = Math.min(1, 6 * Math.min(over, 1 - over));
  if (at <= 0) return;
  const reach = Math.max(-0.5, Math.min(0.5, stands + 1.17 - 2.34 * over));
  edge[1] = held[1] = height;
  edge[0] = reach - 0.1;
  held[0] = reach + 0.1;
  ease(out.right, edge as unknown as Grip, at);
  ease(out.left, held as unknown as Grip, at);
  out.twist += (0.5 * reach - out.twist) * at;
  out.lean += (0.16 - out.lean) * at;
  out.lookYaw += (0.5 * reach - out.lookYaw) * at;
  out.lookPitch += (0.4 - out.lookPitch) * at;
}
const edge: number[] = [0, 1.2, 0.42, 0, -0.3, 0.95, 0, -1, -0.2, 0.75];
const held: number[] = [...edge];

/** Cutting, wrapping and holding out cheese at the low board, over and over. */
export function cheeseHands(out: FlourTestState, hour: number, buyer: boolean) {
  const t = ((hour % 24) * 120) % 24;
  const right = (g: Grip) => ease(out.right, g, 1);
  put(out.right, KNIFE, KNIFE, 0);
  put(out.left, HOLDS_CHEESE, HOLDS_CHEESE, 0);
  const cutting = bump(t, 0.8, 9, 0.8);
  out.right.z += cutting * 0.05 * wave(t, 1.3);
  out.right.y -= cutting * 0.028 * (0.5 + 0.5 * wave(t, 2.6));
  const wrapping = bump(t, 10, 17, 0.9);
  ease(out.right, LOW_WRAP, wrapping);
  ease(out.left, mirrorWrap, wrapping);
  out.right.y += wrapping * 0.018 * wave(t, 1.1);
  out.left.y -= wrapping * 0.018 * wave(t, 1.1);
  const giving = buyer ? bump(t, 17.6, 22.6, 1) : 0;
  if (giving >= 1) right(LOW_OFFER);
  else ease(out.right, LOW_OFFER, giving);
  out.lean = 0.12 + 0.05 * cutting + 0.1 * giving;
  out.twist = 0.08 * giving;
  out.lookYaw = -0.1 * giving;
  out.lookPitch = 0.42 * Math.max(cutting, wrapping) - 0.04 * giving;
}
const KNIFE: Grip = [-0.1, 0.9, 0.5, 0.3, -0.35, 0.88, 0.75, -0.65, 0, 0.75];
const HOLDS_CHEESE: Grip = [0.13, 0.87, 0.53, -0.5, -0.3, 0.8, -0.2, -0.97, 0, 0.45];
const LOW_WRAP: Grip = [-0.08, 0.86, 0.5, 0.35, -0.3, 0.88, 0.9, -0.4, 0, 0.45];
const mirrorWrap = mirror(LOW_WRAP);
const LOW_OFFER: Grip = [-0.05, 1.14, 0.8, 0.1, 0.02, 0.99, 0.9, 0.42, 0, 0.5];

/** A shopper standing: in a sale, in talk, or looking at something. */
export function shopperHands(out: FlourTestState, id: string, task: string, hour: number): number {
  const seconds = (hour % 24) * 120;
  put(out.left, HANDLE, HANDLE, 0);
  put(out.right, SIDE, SIDE, 0);
  out.lean = out.twist = out.lookYaw = out.lookPitch = 0;
  for (const sale of MARKET_SALES) {
    if (sale.buyer !== id) continue;
    const into = saleSecond(sale, hour);
    if (into < 0) continue;
    const second = into - scriptStart(sale);
    if (second > 0) {
      const t = Math.min(SALE.seconds, second);
      follow(out.right, BUYER_RIGHT, t);
      follow(out.left, BUYER_LEFT, t);
      look(out, BUYER_LOOK, t);
      return second;
    }
    // Not served yet: along the trays and back.
    out.lookYaw = 0.34 * wave(into, 6.4);
    out.lookPitch = 0.34;
    out.lean = 0.07;
    return second;
  }
  if (task.startsWith('Talking')) {
    telling(out, seconds, id === 'market-shopper-tall' || id === 'market-shopper-west');
  } else if (task.startsWith('Choosing flowers')) {
    const t = seconds % 9;
    const reach = bump(t, 1.2, 6.4, 1.1);
    ease(out.right, TOWARD_FLOWERS, reach);
    out.right.x += reach * 0.12 * wave(t, 5);
    out.lean = 0.05 + 0.16 * reach;
    out.lookPitch = 0.42;
    out.lookYaw = 0.16 * wave(t, 9);
  } else {
    ease(out.right, HANDLE_TOO, bump(seconds % 14, 2, 12, 1.2));
    out.lookYaw = 0.22 * wave(seconds, 11);
    out.lookPitch = 0.08;
  }
  return -1;
}
/** Two people in talk take turns, five seconds each, the hand open while they tell it. */
export function telling(out: FlourTestState, seconds: number, first: boolean) {
  const t = (seconds + (first ? 0 : 5.4)) % 10.8;
  const tells = bump(t, 0.5, 5.2, 0.8);
  ease(out.right, TELLS, tells);
  out.right.y += tells * 0.05 * wave(t, 1.7);
  out.right.x -= tells * 0.06 * (0.5 + 0.5 * wave(t, 2.9));
  out.lookYaw = -0.24 * bump(t, 1.8, 3.4, 0.6) + 0.12 * bump(t, 7, 8.4, 0.5);
  // The one who listens nods.
  out.lookPitch = 0.02 + 0.1 * bump(t, 6.4, 7.1, 0.3) + 0.08 * bump(t, 8.9, 9.5, 0.28);
  out.twist = 0.05 * tells * wave(t, 4.1);
}
const TELLS: Grip = [-0.2, 1.13, 0.34, 0.12, 0.28, 0.95, 0.5, 0.82, 0, 0.22];
const TOWARD_FLOWERS: Grip = [-0.1, 0.98, 0.56, 0.1, -0.5, 0.86, 0.6, -0.7, 0, 0.5];
const HANDLE_TOO: Grip = [0.02, 0.98, 0.24, 0.9, -0.2, 0.3, 0, -0.3, -1, 0.5];

/** On the way: the free arm swings against the legs, the basket hardly at all. */
export function walkingHands(out: FlourTestState, walk: number, stride: number, carries: boolean) {
  if (walk <= 0) return;
  const s = Math.max(-1, Math.min(1, stride));
  swing[0] = -0.24;
  swing[1] = 0.8 + 0.05 * s * s;
  swing[2] = 0.05 + 0.25 * s;
  swing[4] = -0.95;
  swing[5] = 0.1 + 0.5 * s;
  ease(out.right, swing as unknown as Grip, walk);
  if (carries) {
    ease(out.left, HANDLE, walk);
    out.left.z -= 0.05 * s * walk;
  } else {
    other[1] = swing[1];
    other[2] = 0.05 - 0.25 * s;
    other[5] = 0.1 - 0.5 * s;
    ease(out.left, other as unknown as Grip, walk);
  }
  out.lean *= 1 - walk;
  out.twist *= 1 - walk;
  out.lookYaw *= 1 - walk;
  out.lookPitch = out.lookPitch * (1 - walk) + 0.05 * walk;
}
const swing: number[] = [...SIDE];
const other: number[] = [...mirror(SIDE)];
other[4] = -0.95;
