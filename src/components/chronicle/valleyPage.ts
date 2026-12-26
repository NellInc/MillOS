/**
 * The page's own `?valley=` link (GW4). It fills in the charter screen and does
 * nothing else: a chronicle already signed is left alone, and signing the next
 * charter spends the link.
 */
import { useEffect } from 'react';
import { readValleyOffer, VALLEY_PARAM, type ValleyOffer } from '../../chronicle/valley';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useUIStore } from '../../stores/uiStore';
import { dispatchOpenWorkspace } from '../../utils/millosNavigation';

const linkValue = () =>
  typeof window === 'undefined'
    ? null
    : new URLSearchParams(window.location.search).get(VALLEY_PARAM);

export function pageValleyOffer(): ValleyOffer | null {
  return isBenchmarkRuntime() ? null : readValleyOffer(linkValue());
}

export function spendPageValley(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(VALLEY_PARAM)) return;
    url.searchParams.delete(VALLEY_PARAM);
    window.history.replaceState(window.history.state, '', url);
  } catch {
    // No history API (or a sandboxed frame): the link fills in the next charter too.
  }
}

/** The link this page has already opened the charter for. */
let opened: string | null = null;

/**
 * Someone who followed a link came for that valley: open the charter it filled
 * in, once, when the interface is clear and no charter is signed.
 */
export function useValleyInvitation(hidden: boolean): void {
  const unsigned = useChronicleStore((s) => s.chronicle.status === 'unsigned');
  const introduced = useUIStore((s) => s.hasSeenIntro);
  useEffect(() => {
    if (hidden || !unsigned || !introduced || !pageValleyOffer() || opened === linkValue()) return;
    // After this commit: the interface listens for the request from its own effect.
    const timer = setTimeout(() => {
      opened = linkValue();
      dispatchOpenWorkspace('chronicle');
    }, 0);
    return () => clearTimeout(timer);
  }, [hidden, unsigned, introduced]);
}
