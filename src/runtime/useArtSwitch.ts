import { useCallback, useSyncExternalStore } from 'react';
import { artOn, type ArtEntry } from './artSwitches';
import { onVisualTerm } from './visualTerms';

/** Whether an art entry is on, following `setVisualTerm` while the page runs. */
export function useArtSwitch(entry: ArtEntry): boolean {
  const subscribe = useCallback(
    (changed: () => void) => onVisualTerm(`art${entry}`, changed),
    [entry]
  );
  const read = () => artOn(entry);
  return useSyncExternalStore(subscribe, read, read);
}
