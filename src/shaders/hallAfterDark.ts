/**
 * How far the hall has gone over to its own lamps (endNight): 0 by day, 1 once the sky is dark.
 * Written every frame by `MillFrontage`. Three things read it: the windows turn to dark mirrors
 * (`components/infrastructure/nightGlass.ts`), the moon draws no window on a lit wall
 * (`SceneEnvironmentIBL`), and what covers the floor shades it from the lamps overhead
 * (`ContactOcclusionBake`). No imports: the sky and the first file may read it.
 */
export const HALL_AFTER_DARK = { value: 0 };

const ease = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * By the hour. The lamps are full on at 18:30 with the west still bright, so this follows the sky,
 * half an hour behind them, and leaves before the dawn does.
 */
export function afterDark(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return h > 12 ? ease(h, 18.1, 19.4) : 1 - ease(h, 4.7, 5.9);
}
