import React, { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, RadioTower, Shield, AlertTriangle, Package } from 'lucide-react';
// Use announcementsStore directly - productionStore.announcements is a stale snapshot
import {
  isUnresolvedPALine,
  useAnnouncementsStore,
  type Announcement,
  type PAChannel,
} from '../../stores/announcementsStore';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { lineMotionRate } from '../../simulation/lineFlow';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { useEventAnnouncementScheduler } from './shared';
import { useMobileDetection } from '../../hooks/useMobileDetection';
import { useClockRowEdge } from '../mobile/useClockRowEdge';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useAudioMuted } from '../../hooks/useAudioState';
import { audioManager } from '../../utils/audioManager';
import { logger } from '../../utils/logger';
import { formatFixed, useLocale, useT } from '../../i18n';
import { paDeliverySpeed, releasePAVoice, speakPAVoice, stopPAVoice } from '../../audio/paVoice';
import { paVoiceFor } from '../../audio/paVoiceCatalog';
import { hallHumLevel } from '../../audio/hallHum';
import { usePAVoiceLoading } from './usePAVoiceLoading';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { keyedText } from '../../i18n/alertCopy';
import { paAnnouncementSystemMessages } from './PAAnnouncementSystem.messages';
import { LiveRegionPortal } from '../ui/LiveRegionPortal';
import { focusDockItem } from '../ui-new/dock/focusDockItem';

// Retain captions long enough to read before advancing the queue.
const FALLBACK_TIMEOUT_MS = 10000;
// A spoken line keeps its caption until the voice has finished, plus this.
const VOICE_TAIL_MS = 1200;
/*
 * A caption with no voice (muted, voice off, or the model still loading) is
 * held for its own reading time: this many milliseconds a character, 12.5
 * characters a second, a relaxed pace for a line read once. A long line gets
 * longer than the 10 s floor. Working if a muted player can read every line.
 */
export const CAPTION_MS_PER_CHARACTER = 80;
export const captionShowMs = (text: string): number =>
  Math.max(FALLBACK_TIMEOUT_MS, text.length * CAPTION_MS_PER_CHARACTER);

// Audio starts on the first unmuted gesture (App.tsx); the voice loads once it
// is likely to be heard (usePAVoiceLoading.ts).
// Optional calls: test doubles of the audio manager carry only what they need.
const subscribeAudio = (listener: () => void) =>
  audioManager.subscribe?.(listener) ?? (() => undefined);
const readAudioReady = () => audioManager.initialized === true;
const readAudioNotReady = () => false;
// Master at 0 is silence too: nothing spoken could be heard.
const readMasterUp = () => audioManager.volume !== 0;

// A phone or a small window shows its line whole and still, beside or under the
// clock and the bell. Both figures are held by uprightLayout.test.ts.
/** Longer than this, the line is set a size smaller. */
export const PHONE_LONG_LINE = 72;
/** The least room before the clock, in rem, that holds the longest line in three rows. */
export const PA_BESIDE_CLOCK_REM = 14;

/**
 * Where that line stands beside the clock or over an open sheet; null where too
 * little room is left before the clock, and it is a row of the column instead.
 */
function smallLinePlace(
  sheetOpen: boolean,
  clockRowEdge: number | null
): React.CSSProperties | null {
  const top = 'max(4px, env(safe-area-inset-top))';
  // In calc(), since jsdom drops a bare env() and keeps the old value.
  const left = 'calc(env(safe-area-inset-left))';
  const right = 'calc(env(safe-area-inset-right))';
  if (sheetOpen) {
    // A sheet takes the clock and the bell away. In a low window it comes up to
    // the top edge, and the line stands in its title row, between the title and
    // the close button.
    return window.innerHeight < 520
      ? {
          top: `calc(${top} + 1.6rem)`,
          left: 'calc(50% - 1rem)',
          right: 'calc(env(safe-area-inset-right) + 5rem)',
        }
      : { top, left, right };
  }
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  if (clockRowEdge !== null && clockRowEdge < PA_BESIDE_CLOCK_REM * rem) return null;
  // Half the row's 121 px short of the middle until the clock is measured.
  return {
    top,
    left,
    right: clockRowEdge === null ? 'calc(50% + 4rem)' : `calc(100% - ${clockRowEdge}px)`,
  };
}

/**
 * Rendered inside a caption card. The card leaves with its Dismiss button,
 * whether pressed or timed out, and focus on it fell to <body>, where the next
 * Space is the forklift emergency stop. A layout cleanup runs while the card is
 * still in the document, so it can see focus inside and hand it to the dock.
 * Working if Tab continues from the dock after a caption goes.
 */
const CaptionFocusHandoff: React.FC = () => {
  const markerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const card = markerRef.current?.parentElement ?? null;
    return () => {
      if (card?.contains(document.activeElement)) focusDockItem('overview');
    };
  }, []);
  return <span ref={markerRef} hidden />;
};

const PA_CHANNEL_RANK: Record<PAChannel, number> = {
  safety: 5,
  operational: 4,
  logistics: 3,
  flavor: 1,
};

/**
 * Selects one deterministic PA item without mutating the stored transcript.
 * Severity wins first, then operational channel, then FIFO order. During a
 * safety state, any queued safety item becomes the only eligible class so a
 * routine update cannot obscure evacuation or interlock guidance.
 */
export function selectAnnouncementForDisplay(
  announcements: readonly Announcement[],
  safetyStateActive: boolean
): Announcement | null {
  // A line that is only its catalogue key is never shown (or spoken).
  const active = announcements.filter(
    (announcement) => !announcement.dismissed && !isUnresolvedPALine(announcement)
  );
  const safety = safetyStateActive
    ? active.filter((announcement) => announcement.channel === 'safety')
    : [];
  const eligible = safety.length > 0 ? safety : active;
  if (eligible.length === 0) return null;

  const channelRank = (channel: PAChannel): number =>
    Object.prototype.hasOwnProperty.call(PA_CHANNEL_RANK, channel) ? PA_CHANNEL_RANK[channel] : 0;
  const safePriority = (priority: number): number => (Number.isFinite(priority) ? priority : 0);
  const safeTimestamp = (ts: Date | string | number): number => {
    const ms = ts instanceof Date ? ts.getTime() : new Date(ts).getTime();
    return Number.isFinite(ms) ? ms : 0;
  };

  return [...eligible].sort((left, right) => {
    const priorityDifference = safePriority(right.priority) - safePriority(left.priority);
    if (priorityDifference !== 0) return priorityDifference;
    const channelDifference = channelRank(right.channel) - channelRank(left.channel);
    if (channelDifference !== 0) return channelDifference;
    return safeTimestamp(left.timestamp) - safeTimestamp(right.timestamp);
  })[0];
}

// HudResult's column starts 3.5rem down, 6.75rem under a stop's banner; in a
// window under 80rem across, 8rem and 10.75rem. It holds a timed question (44px), a
// result line (36px) or both, one under the other; the caption stands under them.
// With neither, it stands under the music player, 7.625rem down and 20.75rem
// from the left, where it is wide enough to reach over it.
// The middle of each clamp is far under its first length or far over its last,
// so it picks one of them. It counts in rem, as no media query can, so that
// large interface text does what a smaller window does.
const CAPTION_TOP = {
  clear:
    'top-16 [:where(html)_&]:top-[clamp(4rem,calc((37.25rem-50vw)*1000),8rem)] [[data-sidebar-visible=true]_&]:top-[clamp(4rem,calc((21.25rem+min(16rem,max(8rem,50vw-var(--millos-sidebar-width)-1rem))-50vw)*1000),8rem)] [body:has([data-hud-notes]_[data-kind])_&]:top-[clamp(6.25rem,calc((80rem-100vw)*1000),10.75rem)] [body:has([data-question-id])_&]:top-[clamp(7rem,calc((80rem-100vw)*1000),11.25rem)] [body:has([data-question-id]):has([data-hud-notes]_[data-kind])_&]:top-[clamp(9.5rem,calc((80rem-100vw)*1000),14rem)]',
  // The stop's banner is under the music player too in a window under 80rem.
  stop: 'top-28 [:where(html)_&]:top-[clamp(7rem,calc((80rem-100vw)*1000),10.75rem)] [body:has([data-hud-notes]_[data-kind])_&]:top-[clamp(9.5rem,calc((80rem-100vw)*1000),13.5rem)] [body:has([data-question-id])_&]:top-[clamp(10rem,calc((80rem-100vw)*1000),14rem)] [body:has([data-question-id]):has([data-hud-notes]_[data-kind])_&]:top-[clamp(12.75rem,calc((80rem-100vw)*1000),16.75rem)]',
};

// A Chronicle decision, or the Chronicle's ending, stands in the middle of the
// window, up to 32rem wide and, when its text is long, as high up as the caption,
// which lay over its title. The caption goes to its left, under the music player.
const CAPTION_BESIDE_DECISION =
  'lg:[body:has([data-chronicle-card])_&]:left-3! lg:[body:has([data-chronicle-card])_&]:top-32! lg:[body:has([data-chronicle-card])_&]:w-[max(16rem,calc(50vw-17.5rem))]! lg:[body:has([data-chronicle-card])_&]:translate-x-0!';

/**
 * Mute silences sound only (D15)
 * ------------------------------
 * A muted player must not miss a fault, a drill or a shift end, so muted lines
 * are still filed (shared.tsx), captioned and read to screen readers. What the
 * mute guards is sound, on two paths, because useSyncExternalStore can lag
 * behind a direct `audioManager.muted` change:
 *
 * - The voice never starts while muted: speech is gated on BOTH the hook and
 *   the direct property, and src/audio/paVoice.ts refuses to load a model or
 *   speak while muted. Master gain alone is not enough: a silenced source would
 *   resume mid-line on unmute.
 * - A line speaking when mute is pressed stops at once; its caption stays for
 *   its own reading time (captionShowMs), not for the voice that stopped.
 * - Each line is offered to the voice once, when it is first shown, so an
 *   unmute never speaks a line already on screen.
 */

export const PAAnnouncementSystem: React.FC = () => {
  const t = useT(paAnnouncementSystemMessages);
  // CRITICAL: Must use useAnnouncementsStore directly for reactivity
  // productionStore.announcements is a static snapshot from store creation
  const announcements = useAnnouncementsStore((state) => state.announcements);
  const dismissAnnouncement = useAnnouncementsStore((state) => state.dismissAnnouncement);
  const captionsEnabled = useAnnouncementsStore((state) => state.captionsEnabled);
  const voiceEnabled = useAnnouncementsStore((state) => state.voiceEnabled);
  const setPAContext = useAnnouncementsStore((state) => state.setContext);
  const locale = useLocale();
  const audioReady = useSyncExternalStore(subscribeAudio, readAudioReady, readAudioNotReady);
  const { isCompactLayout, isUpright } = useMobileDetection();
  const isMuted = useAudioMuted();
  const masterUp = useSyncExternalStore(subscribeAudio, readMasterUp, readMasterUp);
  // Benchmarks and captures never start audio; the check keeps them off the GPU
  // too. Muted, no model is loaded (D15).
  const soundOn =
    audioReady && masterUp && !isMuted && !audioManager.muted && !isBenchmarkRuntime();
  const voiceActive = voiceEnabled && soundOn;
  const prefersReducedMotion = useReducedMotion();
  const gameSafetyStateActive = useGameSimulationStore(
    (state) => state.emergencyActive || state.emergencyDrillMode || state.crisisState.active
  );
  const forkliftEmergencyStop = useSafetyStore((state) => state.forkliftEmergencyStop);
  const safetyOverlayActive = gameSafetyStateActive || forkliftEmergencyStop;

  // Track which announcement is currently being displayed
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncementIdRef = useRef<string | null>(null);
  // The line the voice took, and until when its caption stays for it.
  const spokenIdRef = useRef<string | null>(null);
  const voiceHoldRef = useRef<{ id: string; until: number } | null>(null);

  // Load the language's model when it is likely to be heard, ahead of the line
  // that will need it: a warning precedes the breakdown. Free it when off.
  const plantPaused = useGameSimulationStore((state) => state.gameSpeed === 0);
  const tabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const machineWarned = useProductionStore((state) =>
    (state.machines ?? []).some(({ status }) => status === 'warning' || status === 'critical')
  );
  usePAVoiceLoading({
    audible: voiceActive,
    playingWithSound: soundOn && !plantPaused && tabVisible,
    machineWarned,
    stopHeld: safetyOverlayActive,
    locale,
  });
  useEffect(() => {
    if (!voiceEnabled) releasePAVoice();
  }, [voiceEnabled]);
  useEffect(() => () => releasePAVoice(), []);

  // Keep the opening view clear while the world and primary controls settle.
  const [isStartupSuppressed, setIsStartupSuppressed] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsStartupSuppressed(false);
    }, 10000); // 10 second startup suppression
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const updateInputContext = () => {
      const active = document.activeElement;
      const isUserInput =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      setPAContext({ userInput: isUserInput });
    };
    document.addEventListener('focusin', updateInputContext);
    document.addEventListener('focusout', updateInputContext);
    return () => {
      document.removeEventListener('focusin', updateInputContext);
      document.removeEventListener('focusout', updateInputContext);
      setPAContext({ userInput: false });
    };
  }, [setPAContext]);

  // Its own key: GameInterface writes safetyCritical for a standing critical
  // alert, and on one shared key a forklift-stop release cleared that hold
  // (or a GameInterface re-run cleared the forklift stop's). Working if routine
  // PA stays held while either holder still has a safety state standing.
  useEffect(() => {
    setPAContext({ safetyHold: safetyOverlayActive });
    return () => setPAContext({ safetyHold: false });
  }, [safetyOverlayActive, setPAContext]);

  // A paused plant (P, the pace menu or any clock hold) is not cycling, so the
  // routine cycle bells and tones wait with it.
  useEffect(() => {
    setPAContext({ plantPaused });
    return () => setPAContext({ plantPaused: false });
  }, [plantPaused, setPAContext]);

  // The factory's production hum follows the line, as the belts and spouts
  // do: no machinery drone through a stop, a drill, a paused clock or a 0%
  // line. Working if pressing E-STOP leaves only the ventilation running.
  const productionSpeed = useProductionStore((state) => state.productionSpeed);
  const lineMoving = useGameSimulationStore(
    (state) => lineMotionRate(productionSpeed, state.gameSpeed, selectSafetyHoldActive(state)) > 0
  );
  // Optional call: test doubles of the audio manager carry only what they need.
  useEffect(() => {
    audioManager.setPlantMotion?.(lineMoving);
  }, [lineMoving]);
  useEffect(() => () => audioManager.setPlantMotion?.(true), []);
  // A trial (SL8): a hall with machines standing hums lower (audio/hallHum.ts).
  const hallHum = useProductionStore((state) => hallHumLevel(state.machines));
  useEffect(() => {
    audioManager.setHallHum?.(hallHum);
  }, [hallHum]);

  // Event-triggered announcements only (D-054): machine faults and recoveries,
  // drills and stops, the day's target. Nothing is said on a timer.
  useEventAnnouncementScheduler();

  // Severity-aware queue selection preserves FIFO order only within an equal
  // priority and channel class.
  const activeAnnouncements = announcements.filter((a) => !a.dismissed);
  const currentAnnouncement = selectAnnouncementForDisplay(announcements, safetyOverlayActive);
  // A keyed line reads in the language active now (a line queued before a
  // switch, or restored from the transcript); `message` is its fallback.
  // useT above re-renders this on a language switch.
  const currentText = currentAnnouncement
    ? keyedText(currentAnnouncement.copy, currentAnnouncement.message)
    : '';
  const showForMs = captionShowMs(currentText);
  const showForMsRef = useRef(showForMs);
  showForMsRef.current = showForMs;

  // When the line on screen is due to go at its own reading time, without the
  // voice's hold.
  const shownUntilRef = useRef<{ id: string; at: number } | null>(null);

  // Mute stops the voice at once (D15, D-070). The caption stays: the hold the
  // voice placed on it goes, so it leaves at its own reading time, and one
  // already past that time, kept up only by the voice, goes now.
  // Working if muting mid-line silences it at once and the caption stays.
  useEffect(() => {
    if (!isMuted) return;
    if (spokenIdRef.current !== null) stopPAVoice();
    const hold = voiceHoldRef.current;
    voiceHoldRef.current = null;
    const shown = shownUntilRef.current;
    if (hold && shown?.id === hold.id && Date.now() >= shown.at) {
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      dismissAnnouncement(hold.id);
    }
  }, [isMuted, dismissAnnouncement]);

  // A line shown is spoken once; the caption waits for the voice to finish.
  // No browser or operating-system speech API is used.
  const currentTextRef = useRef(currentText);
  currentTextRef.current = currentText;
  const voiceActiveRef = useRef(voiceActive);
  voiceActiveRef.current = voiceActive;
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  useEffect(() => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    if (!currentAnnouncement || isStartupSuppressed) return;

    if (currentAnnouncement.id !== lastAnnouncementIdRef.current) {
      // A more urgent line took the screen. The one it displaced has been
      // shown, and would otherwise return with a fresh interval once the queue
      // drains, minutes after the moment it described. The transcript keeps it.
      const displacedId = lastAnnouncementIdRef.current;
      if (
        displacedId &&
        useAnnouncementsStore
          .getState()
          .announcements.some(
            (announcement) => announcement.id === displacedId && !announcement.dismissed
          )
      ) {
        dismissAnnouncement(displacedId);
      }
      logger.debug(
        '[PA] New announcement:',
        currentAnnouncement.id,
        currentAnnouncement.message.substring(0, 40)
      );
      lastAnnouncementIdRef.current = currentAnnouncement.id;
    }

    const announcementId = currentAnnouncement.id;
    const armDismiss = (delayMs: number) => {
      fallbackTimerRef.current = setTimeout(() => {
        const hold = voiceHoldRef.current;
        const wait = hold?.id === announcementId ? hold.until - Date.now() : 0;
        if (wait > 0) {
          armDismiss(wait);
          return;
        }
        dismissAnnouncement(announcementId);
      }, delayMs);
    };
    shownUntilRef.current = { id: announcementId, at: Date.now() + showForMsRef.current };
    armDismiss(showForMsRef.current);

    // Offered to the voice once, as it is first shown: a line shown while muted
    // is not spoken on unmute. Both mute paths, as the hook can lag (D15).
    if (
      voiceActiveRef.current &&
      !isMutedRef.current &&
      !audioManager.muted &&
      spokenIdRef.current !== announcementId
    ) {
      spokenIdRef.current = announcementId;
      const speakLocale = localeRef.current;
      const voice = paVoiceFor(speakLocale, useAnnouncementsStore.getState().voiceNames ?? {});
      const speed = paDeliverySpeed(currentAnnouncement.priority, currentAnnouncement.type);
      void speakPAVoice(currentTextRef.current, speakLocale, voice, speed)
        .then((spoken) => {
          if (!spoken || lastAnnouncementIdRef.current !== announcementId) return;
          // Muted while the line was being prepared: no sound, no hold.
          if (isMutedRef.current || audioManager.muted) {
            stopPAVoice();
            return;
          }
          if (Number.isFinite(spoken.seconds) && spoken.seconds > 0) {
            voiceHoldRef.current = {
              id: announcementId,
              until: Date.now() + spoken.seconds * 1000 + VOICE_TAIL_MS,
            };
          }
        })
        .catch(() => undefined);
    }

    return () => {
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
      // The line left (dismissed or displaced): its voice stops with it.
      if (spokenIdRef.current === announcementId) stopPAVoice();
    };
  }, [currentAnnouncement?.id, isStartupSuppressed, dismissAnnouncement]);

  // Urgent announcements (emergency type or critical priority) should interrupt
  // the screen reader; routine ones are polite.
  const isUrgent =
    !!currentAnnouncement &&
    (currentAnnouncement.type === 'emergency' || currentAnnouncement.priority >= 4);

  // On a landscape phone or in a small window the line shares the top row and
  // ends before the clock and the bell; the sheet takes both away, and its
  // closing brings them back.
  const sheetOpen = useMobileControlStore((state) => state.mobilePanelVisible);
  const clockRowEdge = useClockRowEdge(
    isCompactLayout && !isUpright && !sheetOpen && currentAnnouncement !== null
  );

  // Whether an announcement should currently be surfaced (visually + to SR).
  // Muted or not (D15): mute silences sound only.
  const isShowing = !!currentAnnouncement && !isStartupSuppressed;

  // Persistent screen-reader live region. Always mounted (even when no visible
  // announcement) so insertions are announced; visually hidden via sr-only.
  // Empty text while the opening quiet holds or nothing is queued (the
  // visible container is gated the same way below).
  // The visible containers are aria-hidden to avoid double announcement.
  // Portaled out of the HUD root, which a compact sheet makes aria-hidden and inert.
  const liveRegion = (
    <LiveRegionPortal>
      <div
        className="sr-only"
        role={isUrgent ? 'alert' : 'status'}
        aria-live={isUrgent ? 'assertive' : 'polite'}
        aria-atomic="true"
      >
        {isShowing && !currentAnnouncement.captionOnly ? currentText : ''}
      </div>
    </LiveRegionPortal>
  );

  // Non-visible paths still return a Fragment with the live region at position 0,
  // so the component root type never changes (div<->Fragment would remount the
  // sr-only node and defeat the live region — text present at mount is not announced).
  // Keeping a stable fiber lets text mutate in place so screen readers announce.
  if (isStartupSuppressed) return <>{liveRegion}</>;
  if (!currentAnnouncement) return <>{liveRegion}</>;
  if (!captionsEnabled && !isUrgent) return <>{liveRegion}</>;

  // On compact screens the emergency overlay already owns the scarce visual
  // hierarchy with the alarm state and response instructions. Keep the live
  // region and the PA voice active, but let the duplicate PA line yield rather
  // than obscure either safety surface.
  if (isCompactLayout && safetyOverlayActive) return <>{liveRegion}</>;

  // Compact: one line at the top, clear of the clock, the bell and the view
  // buttons. In landscape and in a small window it ends where the clock begins
  // (smallLinePlace). Upright, and where too little room is left before the
  // clock, it is the last row of the column (order-last, so its coming and going
  // moves nothing above it).
  // Working if the bell opens under a line, at every size, and an open sheet can
  // still be read and closed under one.
  if (isCompactLayout) {
    const place = isUpright ? null : smallLinePlace(sheetOpen, clockRowEdge);
    return (
      <>
        {liveRegion}
        <div
          data-pa-line=""
          className={`pointer-events-auto z-[60] ${place ? 'fixed' : 'relative order-last w-full'}`}
          style={place ?? undefined}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={currentAnnouncement.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
              transition={prefersReducedMotion ? { duration: 0 } : undefined}
              className={`bg-slate-900/90 backdrop-blur-md rounded-lg border border-slate-700/50 ${place ? 'mx-2' : ''}`}
            >
              <CaptionFocusHandoff />
              {/* The line is its own dismiss button, so all its width is words. */}
              <button
                type="button"
                onClick={() => dismissAnnouncement(currentAnnouncement.id)}
                aria-label={t('dismiss')}
                className="flex min-h-11 w-full items-center gap-1 rounded-lg px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <span
                  aria-hidden="true"
                  className={`min-w-0 flex-1 break-words leading-snug text-slate-200 line-clamp-3 ${
                    currentText.length > PHONE_LONG_LINE ? 'text-[0.6875rem]' : 'text-xs'
                  }`}
                >
                  {currentText}
                </span>
                <X className="h-3 w-3 shrink-0 text-slate-300" aria-hidden="true" />
              </button>
            </motion.div>
          </AnimatePresence>
        </div>
      </>
    );
  }

  // Priority is stored as number: 1=low, 2=medium, 3=high, 4=critical
  const getPriorityStyles = (priority: number) => {
    switch (priority) {
      case 4: // critical
        return `bg-red-700/95 border-red-400 text-white ${
          prefersReducedMotion ? '' : 'animate-pulse motion-reduce:animate-none'
        }`;
      case 3: // high
        return 'bg-amber-700/95 border-amber-400 text-white';
      case 2: // medium
        return 'bg-blue-700/95 border-blue-400 text-white';
      default: // low (1) or unknown
        return 'bg-slate-800/95 border-slate-600 text-white';
    }
  };

  const getTypeIcon = (type: string) => {
    // Keyed to the stored Announcement.type union ('info'|'warning'|'success'
    // |'emergency'). The previous keys ('shift_change'|'safety'|'production')
    // were never stored, so only the emergency and default icons ever showed.
    switch (type) {
      case 'warning':
        return <Shield className="w-5 h-5" aria-hidden="true" />;
      case 'success':
        return <Package className="w-5 h-5" aria-hidden="true" />;
      case 'emergency':
        return <AlertTriangle className="w-5 h-5" aria-hidden="true" />;
      default: // 'info'
        return <RadioTower className="w-5 h-5" aria-hidden="true" />;
    }
  };

  // PA channel styling is priority-based blue/slate with a signal icon.
  const getAnnouncementStyles = (priority: number) => {
    return getPriorityStyles(priority);
  };

  // Get icon based on announcement type
  const getAnnouncementIcon = (type: string) => {
    return getTypeIcon(type);
  };

  // Show queue count if there are more announcements waiting
  const queueCount = activeAnnouncements.length - 1;

  return (
    <>
      {liveRegion}
      {/* Working if the caption never covers the 48px status bar (top-16 clears
          it), the stop's banner (top-16, about 38px tall; top-28 clears it),
          the music player or the HUD's own column of a timed question and a
          result line (CAPTION_TOP), or an open side panel: the width cap lives on the
          centred container, so the card is truly centred, and while a side
          panel is open it narrows by the panel width on both sides. */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-[60] pointer-events-auto w-[min(32rem,90vw)] [[data-sidebar-visible=true]_&]:w-[min(32rem,max(16rem,calc(100vw-2*var(--millos-sidebar-width)-2rem)))] ${CAPTION_BESIDE_DECISION} ${
          safetyOverlayActive ? CAPTION_TOP.stop : CAPTION_TOP.clear
        }`}
        data-safety-offset={safetyOverlayActive ? 'true' : 'false'}
      >
        <AnimatePresence mode="wait">
          {/* Show only ONE announcement at a time */}
          <motion.div
            key={currentAnnouncement.id}
            initial={prefersReducedMotion ? false : { opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -20, scale: 0.9 }}
            transition={prefersReducedMotion ? { duration: 0 } : undefined}
            className={`flex items-start gap-3.5 px-5 py-4 rounded-xl border-2 backdrop-blur-xl shadow-2xl w-full ${getAnnouncementStyles(currentAnnouncement.priority)}`}
          >
            <CaptionFocusHandoff />
            <div className="flex-shrink-0 mt-0.5" aria-hidden="true">
              {getAnnouncementIcon(currentAnnouncement.type)}
            </div>
            <div className="flex-1 min-w-0 text-left space-y-2" aria-hidden="true">
              <p className="font-medium text-base leading-relaxed text-balance hyphens-auto">
                {currentText}
              </p>
              <div className="flex items-center gap-2.5 opacity-80">
                <div className="h-[1px] bg-current flex-1 opacity-70" />
                <p className="text-[0.6875rem] uppercase tracking-[0.2em] font-semibold whitespace-nowrap">
                  {t('system')}
                  {queueCount > 0 ? t('queued', { count: formatFixed(queueCount, 0) }) : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissAnnouncement(currentAnnouncement.id)}
              aria-label={t('dismiss')}
              className="flex-shrink-0 w-11 h-11 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
};
