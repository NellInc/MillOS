import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Locale } from '../../i18n';
import { preparePAVoice } from '../../audio/paVoice';
import {
  connectionConstrained,
  PA_VOICE_PLAY_MS,
  paVoiceFetchReason,
  paVoiceHeld,
  subscribeConnection,
} from '../../audio/paVoicePolicy';

interface PAVoiceLoadingInput {
  /** The voice could sound now (on, audio started, unmuted, no benchmark). */
  audible: boolean;
  /** The plant is being played with its sound on. */
  playingWithSound: boolean;
  machineWarned: boolean;
  stopHeld: boolean;
  locale: Locale;
}

/** True once it has been true on this visit. */
function useSeen(now: boolean): boolean {
  const [seen, setSeen] = useState(now);
  useEffect(() => {
    if (now) setSeen(true);
  }, [now]);
  return seen || now;
}

/**
 * Loads the PA's voice when paVoicePolicy.ts says it is likely to be heard.
 * A warning or stop seen while muted counts for the visit, but nothing is
 * loaded until the sound is on.
 */
export function usePAVoiceLoading(input: PAVoiceLoadingInput): void {
  const { audible, playingWithSound, locale } = input;
  const machineWarned = useSeen(input.machineWarned);
  const stopBegan = useSeen(input.stopHeld);
  const constrained = useSyncExternalStore(
    subscribeConnection,
    connectionConstrained,
    connectionConstrained
  );

  const [heldLocale, setHeldLocale] = useState<Locale | null>(null);
  useEffect(() => {
    if (!audible) return undefined;
    let live = true;
    void paVoiceHeld(locale).then((held) => {
      if (live && held) setHeldLocale(locale);
    });
    return () => {
      live = false;
    };
  }, [audible, locale]);

  const [playedLong, setPlayedLong] = useState(false);
  const playedMs = useRef(0);
  useEffect(() => {
    if (!playingWithSound || playedLong) return undefined;
    const from = performance.now();
    const timer = setTimeout(() => setPlayedLong(true), PA_VOICE_PLAY_MS - playedMs.current);
    return () => {
      clearTimeout(timer);
      playedMs.current = Math.min(
        PA_VOICE_PLAY_MS,
        playedMs.current + Math.max(0, performance.now() - from)
      );
    };
  }, [playingWithSound, playedLong]);

  const reason = paVoiceFetchReason({
    audible,
    held: heldLocale === locale,
    constrained,
    machineWarned,
    stopBegan,
    playedLong,
  });
  useEffect(() => {
    if (reason) void preparePAVoice(locale);
  }, [reason, locale]);
}
