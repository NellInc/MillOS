import type { Buyer } from '../../../simulation/millTerms';
import { dispatchOpenWorkspace } from '../../../utils/millosNavigation';

/**
 * The route to the contracts book (MillBook, in Overview): open, at one buyer,
 * with focus on it. A settled contract's line and the debrief's offer both take
 * it. A one-shot request between components, held here rather than in a store,
 * as the proposal cards' is (proposalCardFocus.ts).
 * Working if a press on "Grid operator paid £205" lands on the open book.
 */
let pending: Buyer | null = null;
const listeners = new Set<() => void>();

export function openContractsBook(buyer: Buyer): void {
  pending = buyer;
  listeners.forEach((listener) => listener());
  dispatchOpenWorkspace('overview');
}

export const subscribeContractsBook = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Consume the request: the buyer asked for, once; null when none is. */
export function takeContractsBook(): Buyer | null {
  const buyer = pending;
  pending = null;
  return buyer;
}
