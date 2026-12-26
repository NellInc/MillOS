/**
 * THE COMBINES STAND WHILE IT RAINS (art entry C11). E10 stops them for the calendar's own
 * showers; this stops them for a storm of any other kind too: they slow, stop where they
 * are, and go on when it is dry. The hours stood are given back a whole round of the field
 * at a time, so nothing about the harvest itself changes: it is only what is seen.
 */
const ROUND = 2;
/** Seconds to come to a stand, and to be off again. */
const SLOWS = 2.2;

export class HarvestInRain {
  /** 1 at work, 0 standing. */
  pace = 1;
  private hours = NaN;
  private shown = 0;

  /** The hour the machine is at, `seconds` after the last call. */
  step(hours: number, wet: boolean, seconds: number): number {
    const gone = hours - this.hours;
    this.hours = hours;
    if (!(gone >= 0 && gone < 0.5)) {
      this.pace = wet ? 0 : 1;
      this.shown = hours;
      return hours;
    }
    // A still clock with a new sky: it has been raining all along.
    if (gone === 0 && !seconds) this.pace = wet ? 0 : 1;
    this.pace = Math.max(0, Math.min(1, this.pace + ((wet ? -1 : 1) * seconds) / SLOWS));
    this.shown += gone * this.pace;
    const behind = this.hours - this.shown;
    if (behind >= ROUND) this.shown += ROUND * Math.floor(behind / ROUND);
    return this.shown;
  }
}
