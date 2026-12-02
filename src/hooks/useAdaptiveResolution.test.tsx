import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGraphicsStore } from '../stores/graphicsStore';
import { useAdaptiveResolutionStore } from '../stores/adaptiveResolutionStore';
import { RESOLUTION_FACTOR_MIN } from '../utils/adaptiveResolution';

// The real hook, driven frame by frame through a captured useFrame callback.
// Working if it steps only while switched on, active and on the 'always'
// frameloop, and restarts at full resolution when a visitor-owned input moves.
type FrameCallback = (state: { frameloop: string }, delta: number) => void;
const harness = vi.hoisted(() => ({
  frame: null as FrameCallback | null,
  ready: true,
  listeners: new Set<() => void>(),
}));
vi.mock('../utils/startupReadiness', () => ({
  getStartupSnapshot: () => ({ ready: harness.ready }),
  subscribeStartup: (listener: () => void) => {
    harness.listeners.add(listener);
    return () => harness.listeners.delete(listener);
  },
}));
const setStartupReady = (ready: boolean) => {
  harness.ready = ready;
  harness.listeners.forEach((listener) => listener());
};
vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@react-three/fiber')>()),
  useFrame: (cb: FrameCallback) => {
    harness.frame = cb;
  },
}));

const { useAdaptiveResolution } = await import('./useAdaptiveResolution');

const Probe = ({ active }: { active: boolean }) => {
  useAdaptiveResolution(active);
  return null;
};

const factor = () => useAdaptiveResolutionStore.getState().factor;

/** GPU-bound frames: cost follows pixel count, 60 ms at full resolution. */
function play(seconds: number, frameloop = 'always') {
  act(() => {
    for (let t = 0; t < seconds * 1000; ) {
      const ms = 60 * factor() * factor();
      harness.frame?.({ frameloop }, ms / 1000);
      t += ms;
    }
  });
}

const originalDpr = window.devicePixelRatio;
let storedGraphics: ReturnType<typeof useGraphicsStore.getState>['graphics'];

describe('useAdaptiveResolution', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    storedGraphics = useGraphicsStore.getState().graphics;
    useGraphicsStore.getState().setGraphicsQuality('high');
    useGraphicsStore.getState().setGraphicsSetting('resolutionScale', 1);
    useAdaptiveResolutionStore.setState({ enabled: false, factor: 1 });
  });
  afterEach(() => {
    cleanup();
    harness.frame = null;
    harness.ready = true;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: originalDpr });
    useGraphicsStore.setState({ graphics: storedGraphics });
    useAdaptiveResolutionStore.setState({ enabled: false, factor: 1 });
  });

  it('never changes the canvas while switched off', () => {
    render(<Probe active />);
    play(90);
    expect(factor()).toBe(1);
  });

  it('lowers a GPU-bound canvas to the floor when switched on', () => {
    useAdaptiveResolutionStore.getState().setEnabled(true);
    render(<Probe active />);
    play(90);
    expect(factor()).toBe(RESOLUTION_FACTOR_MIN);
  });

  it('stays inert while inactive (benchmark) or while the frame is held', () => {
    useAdaptiveResolutionStore.getState().setEnabled(true);
    const { rerender } = render(<Probe active={false} />);
    play(90);
    expect(factor()).toBe(1);
    rerender(<Probe active />);
    play(90, 'never');
    expect(factor()).toBe(1);
  });

  it('waits for startup, then starts from full resolution', () => {
    harness.ready = false;
    useAdaptiveResolutionStore.getState().setEnabled(true);
    render(<Probe active />);
    play(90);
    expect(factor()).toBe(1);
    act(() => setStartupReady(true));
    play(90);
    expect(factor()).toBe(RESOLUTION_FACTOR_MIN);
  });

  it('governs a demand frameloop too; only a held frame is skipped', () => {
    useAdaptiveResolutionStore.getState().setEnabled(true);
    render(<Probe active />);
    play(90, 'demand');
    expect(factor()).toBe(RESOLUTION_FACTOR_MIN);
  });

  it('restores full resolution when the visitor changes the scale or switches it off', () => {
    useAdaptiveResolutionStore.getState().setEnabled(true);
    render(<Probe active />);
    play(90);
    expect(factor()).toBeLessThan(1);
    act(() => useGraphicsStore.getState().setGraphicsSetting('resolutionScale', 0.9));
    expect(factor()).toBe(1);
    play(90);
    expect(factor()).toBeLessThan(1);
    act(() => useAdaptiveResolutionStore.getState().setEnabled(false));
    expect(factor()).toBe(1);
  });
});
