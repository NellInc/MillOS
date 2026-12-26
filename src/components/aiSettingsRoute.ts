import { useEffect, useSyncExternalStore } from 'react';
import { dispatchOpenWorkspace } from '../utils/millosNavigation';

/**
 * The route from anywhere to the AI settings dialog, which lives inside the AI
 * workspace: open the workspace and leave a one-shot request for whichever
 * panel mounts there (AICommandCenter, or AIContent on a phone). The same
 * pattern as proposalCardFocus.ts.
 */
let wanted = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (wanted === next) return;
  wanted = next;
  listeners.forEach((listener) => listener());
};

export function openAISettings(): void {
  set(true);
  dispatchOpenWorkspace('ai');
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const pending = () => wanted;

/** Runs `open` once for each request, including one made before this panel mounted. */
export function useAISettingsRequest(open: () => void): void {
  const request = useSyncExternalStore(subscribe, pending, pending);
  useEffect(() => {
    if (!request) return;
    set(false);
    open();
  }, [request, open]);
}
