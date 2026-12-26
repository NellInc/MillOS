import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { getMobileDetection, useMobileDetection } from '../useMobileDetection';

const originalWidth = window.innerWidth;
const originalHeight = window.innerHeight;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: height,
  });
}

afterEach(() => {
  setViewport(originalWidth, originalHeight);
  document.documentElement.style.fontSize = '';
});

describe('mobile and compact viewport detection', () => {
  it('classifies a narrow viewport as compact independently of touch capability', () => {
    setViewport(390, 844);

    expect(getMobileDetection().isSmallScreen).toBe(true);
  });

  it('does not treat a short desktop viewport as narrow', () => {
    setViewport(1280, 720);

    expect(getMobileDetection().isSmallScreen).toBe(false);
  });

  it('counts a window by the room its text leaves, as the browser zoom does', () => {
    setViewport(1024, 768);
    const { result } = renderHook(() => useMobileDetection());
    expect(result.current.isCompactLayout).toBe(false);

    // 150% interface text: the room of a 683 px window.
    act(() => {
      document.documentElement.style.fontSize = '24px';
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.isCompactLayout).toBe(true);

    // The same text in a larger window has room for the wide layout. It is 800 px high
    // because jsdom has touch, and a touch screen under 768 px either way is a handheld.
    act(() => {
      setViewport(1280, 800);
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.isCompactLayout).toBe(false);
  });

  it('never makes a small window a large one for having smaller text', () => {
    setViewport(700, 800);
    document.documentElement.style.fontSize = '14.4px';

    expect(getMobileDetection().isCompactLayout).toBe(true);
  });
});
