import { useLayoutEffect, useState } from 'react';

/**
 * Where the centred clock and bell of a landscape phone or a small window begin,
 * in px from the left; null while they are not on screen or not measured. The
 * row widens when a pause is named in it, so its place is read, not assumed.
 * Working if a public address line that ends here never lies over the bell.
 */
export function useClockRowEdge(active: boolean): number | null {
  const [edge, setEdge] = useState<number | null>(null);
  useLayoutEffect(() => {
    const clock = active
      ? document.querySelector<HTMLElement>('[data-compact-hud] [data-testid="hud-clock"]')
      : null;
    if (!clock) {
      setEdge(null);
      return;
    }
    const measure = () => {
      const { left } = clock.getBoundingClientRect();
      setEdge(left > 0 ? Math.floor(left) : null);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(clock);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active]);
  return edge;
}
