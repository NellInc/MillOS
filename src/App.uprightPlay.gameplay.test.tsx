import { act, cleanup, render } from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Same harness as App.mobileWalkJourney, with a phone that can be turned.
vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@react-three/fiber')>()),
  Canvas: ({ children }: { children?: ReactNode }) => (void children, null),
}));
vi.mock('./utils/recoverableLazy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/recoverableLazy')>();
  return {
    ...actual,
    recoverableLazy: () => Object.assign(() => null, { preload: () => Promise.resolve() }),
  };
});
vi.mock('./components/LoadingScreen', () => ({ LoadingScreen: () => null }));

const originalSize = { width: window.innerWidth, height: window.innerHeight };
const setSize = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};
const turn = (width: number, height: number) =>
  act(() => {
    setSize(width, height);
    window.dispatchEvent(new Event('resize'));
  });

const { default: App } = await import('./App');
const { useUIStore } = await import('./stores/uiStore');

const lock = vi.fn(() => Promise.resolve());
const unlock = vi.fn();

// Upright play is the overview camera only. Working if an upright phone never
// starts a walk by itself, turning it gives the landscape game as before, and
// the browser is asked to hold landscape only until the player chooses upright.
describe('a phone played upright', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
    Object.defineProperty(screen, 'orientation', {
      configurable: true,
      value: { lock, unlock, addEventListener: vi.fn(), removeEventListener: vi.fn() },
    });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    setSize(390, 844);
    useUIStore.setState({ journeyVisible: false, fpsMode: false, playUpright: false });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    setSize(originalSize.width, originalSize.height);
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
    Reflect.deleteProperty(screen, 'orientation');
    useUIStore.setState({ journeyVisible: false, fpsMode: false, playUpright: false });
  });

  it('stays in the overview upright and walks when turned to landscape', async () => {
    useUIStore.setState({ playUpright: true });
    render(<App />);
    await act(async () => {});
    expect(useUIStore.getState().fpsMode).toBe(false);
    turn(844, 390);
    expect(useUIStore.getState().fpsMode).toBe(true);
    // Upright again, the walk is kept for RotateDeviceOverlay to ask about.
    turn(390, 844);
    expect(useUIStore.getState().fpsMode).toBe(true);
  });

  it('asks the browser to hold landscape only until upright is chosen', async () => {
    render(<App />);
    await act(async () => {});
    expect(lock).toHaveBeenCalledTimes(1);
    act(() => useUIStore.getState().setPlayUpright(true));
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(lock).toHaveBeenCalledTimes(1);
  });
});
