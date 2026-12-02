import { describe, expect, it } from 'vitest';
import {
  FIRST_HOLD_MS,
  GOVERNOR_WINDOW_MS,
  MAX_HOLD_MS,
  PAUSE_FRAME_MS,
  RESOLUTION_FACTOR_MIN,
  SETTLE_MS,
  createResolutionGovernor,
  stepResolutionGovernor,
  type ResolutionGovernorState,
} from './adaptiveResolution';
import { useAdaptiveResolutionStore } from '../stores/adaptiveResolutionStore';

const SLOW = 30; // 33 fps
const FAST = 1000 / 60;

/** Feeds `ms` of frames, `frameMs` each; `gpuBound` makes frames cheaper at a lower factor. */
function run(
  g: ResolutionGovernorState,
  ms: number,
  frameMs: number | ((factor: number) => number),
  canLower = true
): void {
  for (let t = 0; t < ms; ) {
    const f = typeof frameMs === 'function' ? frameMs(g.factor) : frameMs;
    stepResolutionGovernor(g, f, canLower);
    t += f;
  }
}

// Frame time scales with pixel count, the GPU-bound case fewer pixels fix.
const gpuBound = (atFull: number) => (factor: number) => atFull * factor * factor;

describe('adaptive resolution governor', () => {
  it('ignores everything while settling', () => {
    const g = createResolutionGovernor();
    run(g, SETTLE_MS - 50, SLOW);
    expect(g.windowFrames).toBe(0);
    expect(g.factor).toBe(1);
  });

  it('lowers one step after two slow windows, not one', () => {
    const g = createResolutionGovernor();
    run(g, SETTLE_MS + GOVERNOR_WINDOW_MS + 10, SLOW);
    expect(g.factor).toBe(1);
    run(g, GOVERNOR_WINDOW_MS, SLOW);
    expect(g.factor).toBe(0.85);
    expect(g.holdMs).toBeGreaterThan(FIRST_HOLD_MS - 2 * SLOW);
    expect(g.nextHoldMs).toBe(FIRST_HOLD_MS * 2);
  });

  it('steps a GPU-bound slowdown down to the floor and no further', () => {
    const g = createResolutionGovernor();
    run(g, 120_000, gpuBound(60)); // 60 ms at full; still slow at 0.7 (29 ms)
    expect(g.factor).toBe(RESOLUTION_FACTOR_MIN);
    expect(g.noGain).toBe(false);
  });

  it('undoes a step that buys nothing and stops stepping down', () => {
    const g = createResolutionGovernor();
    run(g, 60_000, SLOW); // CPU-bound: the same 30 ms at any resolution
    expect(g.factor).toBe(1);
    expect(g.noGain).toBe(true);
  });

  it('comes back up once frames are fast, after the hold', () => {
    const g = createResolutionGovernor();
    run(g, SETTLE_MS + 2 * GOVERNOR_WINDOW_MS + 10, gpuBound(26)); // 26 ms full, 18.8 ms at 0.85
    expect(g.factor).toBe(0.85);
    run(g, FIRST_HOLD_MS - 1000, FAST);
    expect(g.factor).toBe(0.85);
    run(g, 20_000, FAST);
    expect(g.factor).toBe(1);
  });

  it('doubles the hold on every step down, up to the cap', () => {
    const g = createResolutionGovernor();
    for (let i = 0; i < 12; i++) {
      run(g, 20_000, gpuBound(26));
      run(g, MAX_HOLD_MS + 20_000, FAST);
    }
    expect(g.nextHoldMs).toBe(MAX_HOLD_MS);
  });

  it('does not let hitches among fast frames count as a frame rate', () => {
    const g = createResolutionGovernor();
    run(g, SETTLE_MS + 100, FAST);
    for (let w = 0; w < 6; w++) {
      for (let i = 0; i < 3; i++) stepResolutionGovernor(g, 600, true); // compile hitches
      run(g, GOVERNOR_WINDOW_MS, FAST);
    }
    expect(g.slowWindows).toBe(0);
    expect(g.factor).toBe(1);
  });

  it('starts the window again after a pause', () => {
    const g = createResolutionGovernor();
    run(g, SETTLE_MS + 1000, SLOW);
    expect(g.windowFrames).toBeGreaterThan(0);
    stepResolutionGovernor(g, PAUSE_FRAME_MS + 1, true);
    expect(g.windowFrames).toBe(0);
  });

  it('still governs a device drawing three frames a second', () => {
    const g = createResolutionGovernor();
    run(g, 60_000, gpuBound(330));
    expect(g.factor).toBe(RESOLUTION_FACTOR_MIN);
  });

  it('holds when a lower step would not change the canvas', () => {
    const g = createResolutionGovernor();
    run(g, 60_000, SLOW, false);
    expect(g.factor).toBe(1);
    expect(g.probe).toBeNull();
  });

  it('skips non-finite and zero frame times', () => {
    const g = createResolutionGovernor();
    stepResolutionGovernor(g, Number.NaN, true);
    stepResolutionGovernor(g, 0, true);
    expect(g.settleMs).toBe(SETTLE_MS);
  });
});

describe('adaptive resolution store', () => {
  it('starts off, never saves the factor, and resets it when switched off', () => {
    const store = useAdaptiveResolutionStore;
    expect(store.getState().enabled).toBe(false);
    store.getState().setEnabled(true);
    store.getState().setFactor(0.7);
    const persist = store.persist.getOptions().partialize?.(store.getState());
    expect(persist).toEqual({ enabled: true });
    store.getState().setEnabled(false);
    expect(store.getState().factor).toBe(1);
  });

  it('clamps a bad factor', () => {
    useAdaptiveResolutionStore.getState().setFactor(Number.NaN);
    expect(useAdaptiveResolutionStore.getState().factor).toBe(1);
    useAdaptiveResolutionStore.getState().setFactor(5);
    expect(useAdaptiveResolutionStore.getState().factor).toBe(1);
  });
});
