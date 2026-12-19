/**
 * Teaching rig only. The fan regulates air flow until its pressure limit at
 * 40% restriction. Beyond that point the fraction of feed it can carry falls
 * to zero. The illustrative power curve assumes 4 kW overhead and 0.8 kW
 * per requested t/h, with 50% headroom. No plant or billing side effects.
 */
export function airBalance(feedTph: number, restriction: number) {
  if (!Number.isFinite(feedTph) || feedTph <= 0) return { fanKw: 0, deliveredTph: 0 };
  const blocked = Number.isFinite(restriction) ? Math.min(1, Math.max(0, restriction)) : 0;
  const limit = 0.4;
  const fanKw = (4 + 0.8 * feedTph) * (1 + 0.5 * Math.min(1, blocked / limit));
  const deliveredTph = feedTph * Math.min(1, (1 - blocked) / (1 - limit));
  return { fanKw, deliveredTph };
}
