import { LINE_SACK } from './sackPath';

const HALF = LINE_SACK.length / 2;
/** How far the strips hang, and how high their rail is over a sack lying on the belt. */
const HANGS = 0.51;
const OVER_SACK = 0.35;
/** The lean at which a strip's end just lies on the sack, and how far along that is. */
const LIFTED = Math.acos(OVER_SACK / HANGS);
const REACH = HANGS * Math.sin(LIFTED);
/** Metres of travel in which a strip let go swings back still. */
const SETTLE = 0.12;

/**
 * How far a strip curtain leans, in radians, with a sack's middle `past` metres
 * beyond it. The strips lie against the sack's nose, then trail along its top
 * until its tail draws out from under them, and swing back. It follows the
 * sack's place, not a clock, so it stops with the belt.
 */
export function curtainSwing(past: number): number {
  const nose = past + HALF;
  if (nose <= 0) return 0;
  const free = past - HALF - REACH;
  if (free <= 0) return Math.min(LIFTED, Math.atan(nose / OVER_SACK));
  return LIFTED * Math.exp(-free / SETTLE) * Math.cos(free * 11);
}

/** `past` for a curtain with no sack near it. */
export const NO_SACK = -9;

/**
 * The lean of one strip, `across` metres from the middle of a load `half` metres wide
 * to either side. Only the strips over the load are pushed out; the next one is dragged
 * along a little. A sack's nose is round, so the outer ones meet it later, and each has
 * its own moment for falling back.
 */
export function stripSwing(past: number, across: number, half: number): number {
  const out = Math.abs(across) / half;
  const push = out <= 1 ? 1 : Math.max(0.05, 0.3 - 0.8 * (out - 1));
  const meets = 0.09 * Math.min(1, out) ** 2;
  const falls = 0.13 * (0.5 + 0.5 * Math.sin(across * 41 + 1.9));
  return push * curtainSwing(past - meets - (past > HALF ? falls : 0));
}
