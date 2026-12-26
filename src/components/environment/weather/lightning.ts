/**
 * Soft lightning (art E10): when a storm's cloud lights up, and how much.
 *
 * A pure function of the render clock, so a paused shift keeps its weather, a
 * held frame holds its light and two captures agree. Each spell of `SPELL`
 * seconds has at most one flash, of two or three soft swells. Swells stand at
 * least `APART` seconds apart, so nothing flashes three times in a second.
 */
export const LIGHTNING = {
  spell: 11,
  /** Share of spells with a flash in them. */
  often: 0.8,
  apart: 0.42,
  /** Seconds a swell takes to rise and to fall by two thirds: a glow, not a strobe. */
  rise: 0.09,
  fall: 0.24,
} as const;

const chance = (n: number, slot: number): number => {
  let h = Math.imul((n | 0) + 0x51ed, 0x9e3779b1) ^ Math.imul(slot + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export interface Flash {
  /** 0 to 1. */
  light: number;
  /** Compass bearing in the site's plane, radians, and height as a sine. */
  bearing: number;
  height: number;
}

/** Seconds into its spell, and how strong, each swell of spell `n` is. Empty when it stays dark. */
export function swells(n: number): readonly (readonly [number, number])[] {
  if (chance(n, 0) > LIGHTNING.often) return [];
  const at = 1 + chance(n, 1) * 7;
  const second = at + LIGHTNING.apart + chance(n, 2) * 0.25;
  const list: [number, number][] = [
    [at, 0.45 + 0.35 * chance(n, 3)],
    [second, 0.7 + 0.3 * chance(n, 4)],
  ];
  if (chance(n, 5) < 0.5) list.push([second + LIGHTNING.apart + chance(n, 6) * 0.4, 0.5]);
  return list;
}

const kept = new Map<number, ReturnType<typeof swells>>();

export function lightningAt(seconds: number, out: Flash): Flash {
  const n = Math.floor(seconds / LIGHTNING.spell);
  const t = seconds - n * LIGHTNING.spell;
  let list = kept.get(n);
  if (!list) {
    if (kept.size > 8) kept.clear();
    kept.set(n, (list = swells(n)));
  }
  out.light = 0;
  for (const [at, strength] of list) {
    const since = t - at;
    if (since <= 0) continue;
    const rise = Math.min(1, since / LIGHTNING.rise);
    const glow =
      rise *
      rise *
      (3 - 2 * rise) *
      Math.exp(-Math.max(0, since - LIGHTNING.rise) / LIGHTNING.fall);
    out.light = Math.max(out.light, strength * glow);
  }
  out.bearing = chance(n, 8) * Math.PI * 2;
  out.height = 0.12 + 0.3 * chance(n, 9);
  return out;
}
