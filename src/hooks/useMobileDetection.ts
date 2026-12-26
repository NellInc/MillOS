import { useState, useEffect } from 'react';

interface MobileDetectionResult {
  isMobile: boolean;
  isSmallScreen: boolean;
  isCompactLayout: boolean;
  isTouchDevice: boolean;
  isLandscape: boolean;
  isUpright: boolean;
}

const NO_WINDOW: MobileDetectionResult = {
  isMobile: false,
  isSmallScreen: false,
  isCompactLayout: false,
  isTouchDevice: false,
  isLandscape: false,
  isUpright: false,
};

/**
 * A touchscreen laptop has touch but steers with a mouse or trackpad; giving it
 * the touch-only controls (D-pad, touch look, no mouse orbit) left its pointer
 * moving nothing. Only a coarse primary pointer reads as handheld. Without
 * matchMedia, touch support stands in for it.
 * Working if a 1280x600 touch laptop orbits by mouse and a phone keeps the D-pad.
 */
function primaryPointerIsCoarse(): boolean {
  if (typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * The interface's text over its usual 16 px: the size set in Settings, on top of the
 * browser's own. Larger text leaves a window the room of a smaller one, as the
 * browser's zoom does.
 * Working if a 1024 px window at 150% text has the compact layout, where the wide one
 * set the partner's question one letter to a line.
 */
function textScale(): number {
  const size = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
  return size > 16 ? size / 16 : 1;
}

/**
 * Mobile detection state now, for use outside React components.
 * - isTouchDevice: true if device supports touch input
 * - isSmallScreen: true when the viewport is as narrow as one below 768px at the usual text size
 * - isMobile: true when the primary pointer is touch and either dimension is below 768px
 * - isCompactLayout: true for a narrow viewport or handheld landscape device
 * - isLandscape: true if a touch device is in landscape orientation
 * - isUpright: true for a phone or small tablet that is not in landscape
 */
export function getMobileDetection(): MobileDetectionResult {
  if (typeof window === 'undefined') return NO_WINDOW;
  const isTouchDevice =
    'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const isLandscape = isTouchDevice && window.innerWidth > window.innerHeight;
  const isSmallScreen = window.innerWidth / textScale() < 768;
  const isMobile =
    isTouchDevice &&
    primaryPointerIsCoarse() &&
    Math.min(window.innerWidth, window.innerHeight) < 768;
  return {
    isTouchDevice,
    isMobile,
    isSmallScreen,
    isCompactLayout: isSmallScreen || isMobile,
    isLandscape,
    isUpright: isMobile && !isLandscape,
  };
}

const KEYS = Object.keys(NO_WINDOW) as (keyof MobileDetectionResult)[];

/**
 * The same state in a component, kept current as the window is resized or turned.
 * A new text size sends a resize too (useInterfaceScale).
 */
export function useMobileDetection(): MobileDetectionResult {
  const [state, setState] = useState(getMobileDetection);

  useEffect(() => {
    const handleResize = () => {
      const next = getMobileDetection();
      setState((prev) => (KEYS.every((key) => prev[key] === next[key]) ? prev : next));
    };

    // Initial check
    handleResize();

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    const coarseQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    coarseQuery?.addEventListener?.('change', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      coarseQuery?.removeEventListener?.('change', handleResize);
    };
  }, []);

  return state;
}
