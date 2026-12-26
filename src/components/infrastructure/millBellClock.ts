/**
 * THE MILL'S BELL (art entry F9): when it strikes, and how it swings.
 *
 * It strikes at noon and as each shift changes, as many times as the hour hand
 * says, and is silent otherwise: a game hour is only two minutes long. It starts
 * only when the plant's clock is seen running over the hour. A clock that jumps
 * (a save loaded, an hour chosen by hand) rings nothing and quiets a ringing bell,
 * and a paused plant holds it where it is.
 *
 * The bell is drawn from one number, the seconds since it began to swing, so the
 * swing, the strokes and the birds cannot drift apart. Plain numbers, no three.js.
 */

/** Noon, and the hours at which `getShiftForHour` changes shift. */
export const MILL_BELL_HOURS = [6, 12, 14, 22] as const;

/** Seconds of one swing there and back: a bell of some five tonnes. */
export const SWING_S = 2.2;
/** The clapper meets the bell at the end of a swing; the first swing only builds up. */
export const FIRST_STROKE_S = SWING_S * 1.25;
/** Widest swing, radians. */
export const SWING_MOST = 0.4;
/** How long the swing takes to die to a third once the ringing is over, seconds. */
const DYING_S = 4;
/** How long the bell takes to hang still, seconds. */
const STILL_S = DYING_S * 5.5;
/** A longer step than this between two frames is a jump, game hours. */
const JUMP_HOURS = 0.25;

/** What the clock face counts: 6, 12, 2 and 10. */
export const strokesAt = (hour: number): number => ((Math.floor(hour) + 11) % 12) + 1;

/**
 * What the bell is doing now. Anybody may read it (birds, people in the square);
 * only `MillBell` writes it.
 */
export interface MillBellState {
  /** From the first stroke to the last. */
  striking: boolean;
  /** Seconds since the first stroke; negative while the bell gathers its swing. */
  since: number;
  /** Strokes this hour asks for, and strokes heard so far. */
  strokes: number;
  struck: number;
  /** False once the bell hangs still again. */
  moving: boolean;
  /** The hour of the last frame; NaN before the first. */
  hour: number;
}

export const createMillBell = (): MillBellState => ({
  striking: false,
  since: 0,
  strokes: 0,
  struck: 0,
  moving: false,
  hour: NaN,
});

/** The bell over the shipping dock. */
export const MILL_BELL: Readonly<MillBellState> = createMillBell();

const lastStroke = (strokes: number) => (strokes - 1) * SWING_S;

function quiet(bell: MillBellState) {
  bell.striking = bell.moving = false;
  bell.since = 0;
  bell.strokes = bell.struck = 0;
}

/**
 * Bring the bell to `hour` after `delta` seconds, with the plant's clock running at
 * `speed` game seconds a second. True when a stroke falls now.
 */
export function stepMillBell(
  bell: MillBellState,
  hour: number,
  speed: number,
  delta: number
): boolean {
  const before = bell.hour;
  bell.hour = hour;
  const passed = (hour - before + 24) % 24;
  if (!(passed < JUMP_HOURS)) {
    if (!Number.isNaN(before)) quiet(bell);
    return false;
  }
  if (!(speed > 0)) return false;
  if (!bell.striking && passed > 0) {
    // It begins to swing early enough for the first stroke to fall on the hour.
    const lead = (FIRST_STROKE_S * speed) / 3600;
    for (const at of MILL_BELL_HOURS)
      if ((before < at - lead && hour >= at - lead) || (before < at && hour >= at)) {
        if (bell.moving && bell.strokes === strokesAt(at) && bell.since < STILL_S) continue;
        quiet(bell);
        bell.strokes = strokesAt(at);
        bell.since = -FIRST_STROKE_S;
        bell.moving = bell.striking = true;
        return false;
      }
  }
  if (!bell.moving) return false;
  bell.since += Math.min(Math.max(delta, 0), 0.25);
  if (bell.struck < bell.strokes && bell.since >= bell.struck * SWING_S) {
    bell.struck += 1;
    return true;
  }
  const over = bell.since - lastStroke(bell.strokes);
  bell.striking = bell.struck < bell.strokes;
  bell.moving = over < STILL_S;
  return false;
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** The swing, radians, `since` seconds after the first of `strokes` strokes. */
export function millBellAngle(since: number, strokes: number): number {
  const swinging = since + FIRST_STROKE_S;
  const over = since - lastStroke(strokes);
  if (swinging <= 0 || over >= STILL_S) return 0;
  const gathering = smooth(swinging / (SWING_S * 1.2));
  const dying = over > 0 ? Math.exp(-over / DYING_S) * (1 - smooth(over / STILL_S)) : 1;
  return SWING_MOST * gathering * dying * Math.sin((swinging / SWING_S) * Math.PI * 2);
}

/** The clapper hangs back until the bell stops short, and meets its lip there. */
export const millClapperAngle = (bell: number): number => -bell * 0.76;
