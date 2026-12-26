import type { Locale } from '../i18n';

/**
 * When the PA's voice (about 54 MB a language) is fetched: when it is likely
 * to be heard, not at the first click. Until it is ready a line is captioned
 * and not spoken. Play a sample in Settings asks for it directly and does not
 * pass through here.
 */

/** Played this long with the sound on, a visit is not a short one. */
export const PA_VOICE_PLAY_MS = 5 * 60_000;

export interface PAVoiceVisit {
  /** The PA voice could sound now: switched on, audio started, not muted, no benchmark. */
  audible: boolean;
  /** This language's model is already in the browser's cache. */
  held: boolean;
  /** Data saving, or a connection too slow to spend on it. */
  constrained: boolean;
  /** A machine has given a warning (or failed) on this visit. */
  machineWarned: boolean;
  /** A stop or a drill has begun on this visit. */
  stopBegan: boolean;
  /** Five minutes have been played with the sound on. */
  playedLong: boolean;
}

export type PAVoiceFetchReason = 'held' | 'warning' | 'stop' | 'play';

/** Why the voice should be loaded now, or null to leave it. */
export function paVoiceFetchReason(visit: PAVoiceVisit): PAVoiceFetchReason | null {
  if (!visit.audible) return null;
  // Nothing to download, so the connection does not matter.
  if (visit.held) return 'held';
  if (visit.constrained) return null;
  if (visit.machineWarned) return 'warning';
  if (visit.stopBegan) return 'stop';
  return visit.playedLong ? 'play' : null;
}

interface ConnectionLike extends Partial<EventTarget> {
  saveData?: boolean;
  effectiveType?: string;
}

const connection = (): ConnectionLike | undefined =>
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { connection?: ConnectionLike }).connection;

const SLOW: readonly (string | undefined)[] = ['slow-2g', '2g', '3g'];

/** False where the browser reports nothing (Safari, Firefox). */
export function connectionConstrained(): boolean {
  const link = connection();
  return link?.saveData === true || SLOW.includes(link?.effectiveType);
}

export function subscribeConnection(listener: () => void): () => void {
  const link = connection();
  link?.addEventListener?.('change', listener);
  return () => link?.removeEventListener?.('change', listener);
}

/**
 * phonon-webgpu keeps each file in Cache Storage under its pinned URL
 * (its src/cache.ts and src/files.ts). The addresses are written out because
 * asking the package for them would itself fetch its code;
 * paVoicePolicy.test.ts fails if the package pins another revision.
 */
const VOICE_CACHE = 'phonon-webgpu';
const WEIGHTS =
  'https://huggingface.co/blixt/phonon-40m-webgpu/resolve/dde41aa27ed6bed7c874621d8b17e77dfece21bf';
export const PA_VOICE_WEIGHTS: Record<Locale, string> = {
  en: `${WEIGHTS}/phonon-40m-en.int8.bin`,
  'pt-BR': `${WEIGHTS}/phonon-40m-pt.int8.bin`,
};

/** Whether the browser already holds a language's model. Reads the cache only; never fetches. */
export async function paVoiceHeld(locale: Locale): Promise<boolean> {
  try {
    // By name: `caches.open` would create an empty cache.
    return Boolean(await caches.match(PA_VOICE_WEIGHTS[locale], { cacheName: VOICE_CACHE }));
  } catch {
    return false; // No Cache Storage: an insecure page or a blocked one.
  }
}
