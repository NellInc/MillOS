/**
 * The last finished Chronicles (chronicle/keptChronicles.ts), oldest first, in a
 * record of their own: a build from before they were kept, opened over a newer
 * save, writes the Chronicle's record back without anything it does not know.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  addKept,
  isKept,
  keepChronicle,
  readKeptChronicles,
  type KeptChronicle,
} from '../chronicle/keptChronicles';
import type { ChronicleState } from '../chronicle/engine';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { safeJSONStorage } from './storage';

export const useKeptChroniclesStore = create<{ kept: KeptChronicle[] }>()(
  persist((): { kept: KeptChronicle[] } => ({ kept: [] }), {
    name: 'millos-kept-chronicles',
    version: 1,
    storage: safeJSONStorage,
    merge: (saved) => ({ kept: readKeptChronicles((saved as { kept?: unknown } | null)?.kept) }),
  })
);

/**
 * File an ended chronicle, once; a running one is left alone. One too damaged to
 * describe is left out rather than stop the game.
 */
export function fileEndedChronicle(chronicle: ChronicleState): void {
  const { kept } = useKeptChroniclesStore.getState();
  if (chronicle.status !== 'ended' || isBenchmarkRuntime() || isKept(kept, chronicle)) return;
  try {
    const entry = keepChronicle(chronicle);
    if (entry) useKeptChroniclesStore.setState({ kept: addKept(kept, entry) });
  } catch {
    // Nothing to file.
  }
}
