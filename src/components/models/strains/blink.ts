import { sampleAmbientSequence } from '../../../simulation/ambientWorld';

/** Seconds from open to shut to open again: slow enough to see, as cattle blink. */
const SHUT = 0.12;
const OPEN = 0.24;

/**
 * How far the lids are down at a moment of the farm's own time, 0 to 1. Each
 * animal has its own beat, and one blink in four is a double one.
 */
export function blinkAt(time: number, seed: number): number {
  const beat = 3.1 + 2.6 * sampleAmbientSequence(seed, 71);
  const now = Math.max(0, time) / beat + sampleAmbientSequence(seed, 72);
  const turn = Math.floor(now);
  const start = 0.5 * beat * sampleAmbientSequence(seed, 80 + (turn % 97));
  const once = (t: number) => {
    if (t <= 0 || t >= SHUT + OPEN) return 0;
    const u = t < SHUT ? t / SHUT : (SHUT + OPEN - t) / OPEN;
    return u * u * (3 - 2 * u);
  };
  const t = (now - turn) * beat - start;
  const twice = sampleAmbientSequence(seed, 180 + (turn % 89)) < 0.25;
  return Math.max(once(t), twice ? once(t - 0.5) : 0);
}
