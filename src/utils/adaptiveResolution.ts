/**
 * Adaptive resolution: the pure core.
 *
 * A session-only factor on the canvas resolution, stepped down when frames are
 * slow and back up when they are fast. It never touches the graphics tier
 * (D-052) or the saved Resolution Scale: the factor multiplies the scale inside
 * `canvasDpr`'s clamp, lives only in memory, and resets to 1 whenever the
 * visitor changes the scale, the tier or the screen. Off unless switched on.
 *
 * Shape borrowed from Cinderwatch (MIT, Kevin Ngo): two-second windows, two
 * slow windows to step down, three fast ones to step back up, and a hold after
 * each step down that doubles every time, so a resolution that cannot be held
 * stops being retried. Added here: a step down that does not make the next
 * window at least 10% faster is undone and stepping down stops for the
 * session. A CPU-bound frame or a display capped at 30 Hz gains nothing from
 * fewer pixels, and the picture should not pay for nothing.
 *
 * Working if, with the switch on, a GPU-bound slowdown lowers the canvas a
 * step at a time to the floor and restores it once frames recover; a slowdown
 * fewer pixels cannot fix leaves the canvas where it was after one probe; and
 * with the switch off the canvas never changes.
 */
import { ADAPTIVE_FRAME_BANDS } from './adaptiveQuality';

export const RESOLUTION_FACTOR_STEP = 0.15;
/** Two steps: 1, 0.85, 0.7. */
export const RESOLUTION_FACTOR_MIN = 0.7;
export const GOVERNOR_WINDOW_MS = 2000;
export const SLOW_WINDOWS_TO_LOWER = 2;
export const FAST_WINDOWS_TO_RAISE = 3;
/**
 * Windows are judged by their MEDIAN frame, so a compile or GC hitch moves
 * nothing at any frame rate, and a device drawing three frames a second is
 * still judged. A gap this long is a pause (tab return, debugger), not a
 * frame, and starts the window again.
 */
export const PAUSE_FRAME_MS = 2000;
/** A window needs this many frames before it is judged. */
export const MIN_WINDOW_FRAMES = 3;
/** A window ends here even short of its time (the sample buffer's size). */
export const MAX_WINDOW_FRAMES = 240;
/** Ignored after any canvas change: the composer reallocates its targets. */
export const SETTLE_MS = 3000;
export const FIRST_HOLD_MS = ADAPTIVE_FRAME_BANDS.cooldownMs;
export const MAX_HOLD_MS = 480_000;
/** A step down must make the next window at least this much faster. */
export const MIN_STEP_GAIN = 0.1;

export const SLOW_FRAME_MS = 1000 / ADAPTIVE_FRAME_BANDS.downgradeFps;
export const FAST_FRAME_MS = 1000 / ADAPTIVE_FRAME_BANDS.upgradeFps;

export interface ResolutionGovernorState {
  factor: number;
  settleMs: number;
  windowMs: number;
  windowFrames: number;
  /** This window's frame times; allocated once, so a frame allocates nothing. */
  readonly samples: Float64Array;
  slowWindows: number;
  fastWindows: number;
  /** Time left before a step up is allowed. */
  holdMs: number;
  /** The hold the next step down will set. */
  nextHoldMs: number;
  /** A step down awaiting its gain check. */
  probe: { fromFactor: number; beforeMs: number } | null;
  /** A step down bought nothing this session; stepping down has stopped. */
  noGain: boolean;
}

export const createResolutionGovernor = (): ResolutionGovernorState => ({
  factor: 1,
  settleMs: SETTLE_MS,
  windowMs: 0,
  windowFrames: 0,
  samples: new Float64Array(MAX_WINDOW_FRAMES),
  slowWindows: 0,
  fastWindows: 0,
  holdMs: 0,
  nextHoldMs: FIRST_HOLD_MS,
  probe: null,
  noGain: false,
});

const roundFactor = (value: number): number => Math.round(value * 100) / 100;

const clearWindow = (state: ResolutionGovernorState): void => {
  state.windowMs = 0;
  state.windowFrames = 0;
};

/** Median of the window, sorted in place: the buffer is refilled from zero next. */
const windowMedian = (state: ResolutionGovernorState): number => {
  const n = state.windowFrames;
  const window = state.samples.subarray(0, n).sort();
  return n % 2 === 1 ? window[(n - 1) / 2] : (window[n / 2 - 1] + window[n / 2]) / 2;
};

const changeFactor = (state: ResolutionGovernorState, factor: number): void => {
  clearWindow(state);
  state.factor = factor;
  state.settleMs = SETTLE_MS;
  state.slowWindows = 0;
  state.fastWindows = 0;
};

/**
 * One frame, updated in place (it runs inside useFrame, so it allocates only
 * when it steps). `canLower` says whether a step down would change the canvas
 * at all: it may already sit at the device-pixel floor. Compare `factor`
 * before and after to see whether the canvas must change.
 */
export function stepResolutionGovernor(
  state: ResolutionGovernorState,
  frameMs: number,
  canLower: boolean
): void {
  if (!Number.isFinite(frameMs) || frameMs <= 0) return;
  state.holdMs = Math.max(0, state.holdMs - frameMs);
  if (frameMs >= PAUSE_FRAME_MS) {
    clearWindow(state);
    return;
  }
  if (state.settleMs > 0) {
    state.settleMs = Math.max(0, state.settleMs - frameMs);
    return;
  }

  if (state.windowFrames < 0 || state.windowFrames >= state.samples.length) {
    clearWindow(state);
  }
  state.samples[state.windowFrames] = frameMs;
  state.windowMs += frameMs;
  state.windowFrames += 1;
  const full = state.windowFrames >= MAX_WINDOW_FRAMES;
  if (!full && (state.windowMs < GOVERNOR_WINDOW_MS || state.windowFrames < MIN_WINDOW_FRAMES)) {
    return;
  }

  const medianMs = windowMedian(state);
  clearWindow(state);

  if (state.probe) {
    const { fromFactor, beforeMs } = state.probe;
    state.probe = null;
    if (medianMs > beforeMs * (1 - MIN_STEP_GAIN)) {
      changeFactor(state, fromFactor);
      state.noGain = true;
      state.holdMs = 0;
      return;
    }
  }

  if (medianMs > SLOW_FRAME_MS) {
    state.fastWindows = 0;
    state.slowWindows += 1;
    const lowered = roundFactor(state.factor - RESOLUTION_FACTOR_STEP);
    if (
      state.slowWindows >= SLOW_WINDOWS_TO_LOWER &&
      !state.noGain &&
      canLower &&
      lowered >= RESOLUTION_FACTOR_MIN - 1e-9
    ) {
      const fromFactor = state.factor;
      changeFactor(state, lowered);
      state.probe = { fromFactor, beforeMs: medianMs };
      state.holdMs = state.nextHoldMs;
      state.nextHoldMs = Math.min(state.nextHoldMs * 2, MAX_HOLD_MS);
    }
    return;
  }

  if (medianMs < FAST_FRAME_MS) {
    state.slowWindows = 0;
    state.fastWindows += 1;
    if (state.fastWindows >= FAST_WINDOWS_TO_RAISE && state.factor < 1 && state.holdMs <= 0) {
      changeFactor(state, Math.min(1, roundFactor(state.factor + RESOLUTION_FACTOR_STEP)));
    }
    return;
  }

  state.slowWindows = 0;
  state.fastWindows = 0;
}
