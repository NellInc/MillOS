import { useCallback, useSyncExternalStore } from 'react';

/**
 * Which of the partner's questions the player can already see: the proposal
 * cards and the guide's decision button say when they are in view, so the HUD
 * never asks the same question twice. A place that is mounted but hidden or
 * scrolled away does not count.
 */
const shown = new Map<string, Set<Element>>();
const listeners = new Set<() => void>();

const set = (id: string, element: Element, inView: boolean) => {
  const places = shown.get(id) ?? new Set();
  if (inView) places.add(element);
  else places.delete(element);
  if (places.size > 0) shown.set(id, places);
  else shown.delete(id);
  listeners.forEach((listener) => listener());
};

/**
 * True while some place shows question `id`. An observer reports position only,
 * so a place under `visibility: hidden` (the upright layout, src/index.css) is
 * asked each time this is read: the HUD reads it again every game minute.
 */
const isShown = (id: string): boolean =>
  [...(shown.get(id) ?? [])].some(
    (element) => element.checkVisibility?.({ visibilityProperty: true }) ?? true
  );

/** Count `element` as showing question `id` while it is in view; returns the stop. */
export function watchQuestionOnScreen(id: string, element: Element): () => void {
  let counted = false;
  const count = (inView: boolean) => {
    if (inView === counted) return;
    counted = inView;
    set(id, element, inView);
  };
  if (typeof IntersectionObserver === 'undefined') {
    count(true);
    return () => count(false);
  }
  const observer = new IntersectionObserver((entries) => {
    count(entries[entries.length - 1]?.isIntersecting ?? false);
  });
  observer.observe(element);
  return () => {
    observer.disconnect();
    count(false);
  };
}

/** A ref for the one element that shows question `id`. */
export const useWatchQuestion = (id: string | undefined) =>
  useCallback(
    (element: Element | null) => (element && id ? watchQuestionOnScreen(id, element) : undefined),
    [id]
  );

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The first of these questions the player cannot already see. */
export const useFirstUnseen = <T extends { id: string }>(questions: readonly T[]): T | undefined =>
  useSyncExternalStore(subscribe, () => questions.find(({ id }) => !isShown(id)));
