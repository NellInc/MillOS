import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMobileDetection } from '../useMobileDetection';
import { useWalkingTouch } from '../useDragLook';

const width = window.innerWidth,
  height = window.innerHeight;
const touch = Object.getOwnPropertyDescriptor(navigator, 'maxTouchPoints');
function viewport(w: number, h: number, coarse = true) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && (query === '(pointer: coarse)' || query === '(hover: none)'),
  }));
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  if (touch) Object.defineProperty(navigator, 'maxTouchPoints', touch);
  else Reflect.deleteProperty(navigator, 'maxTouchPoints');
});

it('retains the touch controller across the layout threshold and reselects only on the next walk', () => {
  viewport(1024, 740);
  const { result, rerender } = renderHook(
    (walking) => {
      const device = useMobileDetection();
      return { compact: device.isCompactLayout, touch: useWalkingTouch(walking, device) };
    },
    { initialProps: true }
  );
  expect(result.current).toEqual({ compact: true, touch: true });
  viewport(1024, 800);
  expect(result.current).toEqual({ compact: false, touch: true });
  viewport(1024, 800, false);
  rerender(false);
  rerender(true);
  expect(result.current.touch).toBe(false);
  viewport(844, 390);
  expect(result.current).toEqual({ compact: true, touch: false });
});

it('gives a large touch-only tablet walking controls while keeping its desktop orbit layout', () => {
  viewport(1180, 820);
  const { result, rerender } = renderHook(
    (walking) => useWalkingTouch(walking, useMobileDetection()),
    { initialProps: false }
  );
  expect(result.current).toBe(false);
  rerender(true);
  expect(result.current).toBe(true);
});
