import { useEffect } from 'react';
import { useUIStore } from '../stores/uiStore';

/**
 * Applies the interface scale chosen in Settings to the page's own text size
 * (src/index.css), and has what goes by the window's size look again: larger
 * text leaves it less room (useMobileDetection).
 * Working if 150% in a 1024 px window brings the compact layout at once.
 */
export function useInterfaceScale(): void {
  const uiScale = useUIStore((state) => state.uiScale);

  useEffect(() => {
    const safeScale = Number.isFinite(uiScale) && uiScale > 0 ? uiScale : 1;
    document.documentElement.style.setProperty('--ui-scale', safeScale.toString());
    window.dispatchEvent(new Event('resize'));
  }, [uiScale]);
}
