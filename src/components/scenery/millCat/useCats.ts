import { useCallback, useSyncExternalStore } from 'react';
import { artOn } from '../../../runtime/artSwitches';
import { useArtSwitch } from '../../../runtime/useArtSwitch';
import { onVisualTerm, visualTerm } from '../../../runtime/visualTerms';

/** The sleeping cat can win or lose its comparison apart from the walking one. */
const curled = visualTerm('artG3curl');

export const useWalkingCat = () => useArtSwitch('G3');

export function useCurledCat(): boolean {
  const subscribe = useCallback((changed: () => void) => {
    const stops = [onVisualTerm('artG3', changed), onVisualTerm('artG3curl', changed)];
    return () => stops.forEach((stop) => stop());
  }, []);
  const read = () => artOn('G3') && curled.value > 0;
  return useSyncExternalStore(subscribe, read, read);
}
