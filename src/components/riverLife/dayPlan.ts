/**
 * A day as a list of things done one after another (art entry G6). It is made once from
 * a fixed row of chances, so the same moment always shows the same animal in the same
 * pose: a pause, a jump of the clock and a picture page need no memory.
 */
export interface Doing<Act extends string> {
  readonly act: Act;
  readonly from: number;
  readonly to: number;
}

/** A fixed row of chances, 0 to 1. */
export function chances(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The number of what is being done at `time`; -1 before the first and in a gap. */
export function doingAt(plan: readonly { from: number; to: number }[], time: number): number {
  let low = 0,
    high = plan.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (time < plan[mid].from) high = mid - 1;
    else if (time >= plan[mid].to) low = mid + 1;
    else return mid;
  }
  return -1;
}

export const smooth = (x: number, a = 0, b = 1): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 to 1 and back to 0 with soft shoulders `edge` long. */
export const swell = (x: number, long: number, edge: number): number =>
  smooth(x, 0, edge) * (1 - smooth(x, long - edge, long));
export const blend = (a: number, b: number, t: number): number => a + (b - a) * t;
/** From one heading to another the short way round. */
export function turnTo(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
