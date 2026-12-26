/**
 * The hour the picture shows while the opening film plays (art entry F1).
 *
 * The film is set in the late afternoon and the first shift starts at ten. The
 * plant's clock is never touched for it: whatever draws light, a dial or the
 * farm's year of work asks here which hour to draw, and gets the plant's own
 * back whenever no film is on. Nothing that decides anything reads this.
 */
import { STANDARD_GAME_SPEED } from '../simulation/pace';

const shown = { hour: null as number | null, crop: null as number | null, fresh: false };

/** The hour to draw: the film's, or else the plant's. */
export const shownHour = (plantHour: number): number => shown.hour ?? plantHour;

/** The hour the wheat stands at: in the film it is whole, whatever the light. */
export const shownCropHour = (plantHour: number): number => shown.crop ?? shownHour(plantHour);

/** The pace to draw at: a newcomer's clock is held by the tour, but the sails turn in the film. */
export const shownPace = (gameSpeed: number): number =>
  shown.hour === null ? gameSpeed : STANDARD_GAME_SPEED;

/** `null` hands the picture back to the plant's clock. A jump of the hour is `fresh` once. */
export function showHour(hour: number | null, crop: number | null = null): void {
  if ((hour === null) !== (shown.hour === null)) shown.fresh = true;
  shown.hour = hour;
  shown.crop = hour === null ? null : crop;
}

/**
 * The seconds the sky eases over in this frame. It takes about two to follow a
 * new hour, so after the film's own jump it is handed enough to arrive at once.
 * Asked by the sky alone, which clears the mark.
 */
export function skySeconds(delta: number): number {
  if (!shown.fresh) return delta;
  shown.fresh = false;
  return 30;
}
