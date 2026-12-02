import { useState, useEffect } from 'react';
import {
  selectInAppReducedMotion,
  useMotionPreferenceStore,
} from '../stores/motionPreferenceStore';

/**
 * Hook to detect user's reduced motion preference.
 * Respects the prefers-reduced-motion media query and the in-app
 * Reduce motion setting (Settings, Interface accessibility).
 *
 * @returns true if user prefers reduced motion
 */
export function useReducedMotion(): boolean {
  const inAppReducedMotion = useMotionPreferenceStore(selectInAppReducedMotion);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    // SSR- and jsdom-safe initial value
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!mediaQuery || typeof mediaQuery.addEventListener !== 'function') return;

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    // Modern browsers
    mediaQuery.addEventListener('change', handleChange);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  return prefersReducedMotion || inAppReducedMotion;
}
