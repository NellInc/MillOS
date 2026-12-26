/** One kind of small wings (art entry G9) where it is on, and what was there before where it is not. */
import { useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { onVisualTerm } from '../../runtime/visualTerms';
import { wingsOn, type SmallWing } from './wingTime';

export function WingsOr({
  kind,
  wings = null,
  children,
}: {
  kind: SmallWing;
  wings?: ReactNode;
  children: ReactNode;
}) {
  const subscribe = useCallback(
    (changed: () => void) => {
      const stops = ['artG9', `artG9${kind}`].map((term) => onVisualTerm(term, changed));
      return () => stops.forEach((stop) => stop());
    },
    [kind]
  );
  const read = () => wingsOn(kind);
  return useSyncExternalStore(subscribe, read, read) ? wings : children;
}
