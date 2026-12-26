/**
 * TimelinePlayback Component for MillOS
 *
 * Provides timeline scrubber for historical playback mode.
 * Features:
 * - Time range slider (last 24h)
 * - Current time indicator
 * - Decision markers on timeline
 * - Replay controls (play/pause, speed)
 */

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PlayCircle,
  PauseCircle,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  X,
  Clock,
  Activity,
  Brain,
} from 'lucide-react';
import { useHistoricalMode } from '../../hooks/useHistoricalMode';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  plantClockAt,
  useHistoricalPlaybackStore,
  type DecisionHistoryEntry,
} from '../../stores/historicalPlaybackStore';
import { decisionCardText } from '../../utils/aiEngine';
import { formatPlantStamp, readPlantClock, type PlantClock } from '../../utils/timeFormatting';
import { formatFixed, useLocale, useT, type Locale } from '../../i18n';
import { timelinePlaybackMessages } from './TimelinePlayback.messages';
import { aiCommandCenterMessages } from '../AICommandCenter.messages';

/** A recorded decision's action in `locale`, from its keyed copy when it has one. */
const recordedAction = (entry: DecisionHistoryEntry, locale: Locale): string =>
  decisionCardText(
    {
      id: entry.id,
      timestamp: new Date(entry.timestamp),
      type: entry.type,
      action: entry.action,
      reasoning: '',
      confidence: 0,
      impact: '',
      status: 'completed',
      priority: entry.priority,
      copy: entry.copy,
    },
    locale
  ).action;

const plantHours = (clock: PlantClock): number => clock.day * 24 + clock.hour;

/** Plant milliseconds from `from` to `to`, or null when either is unknown or the clock was reset. */
const plantSpanMs = (from: PlantClock | undefined, to: PlantClock | undefined): number | null => {
  if (!from || !to) return null;
  const ms = (plantHours(to) - plantHours(from)) * 3_600_000;
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
};

interface TimelinePlaybackProps {
  className?: string;
}

export const TimelinePlayback: React.FC<TimelinePlaybackProps> = ({ className = '' }) => {
  const reducedMotion = useReducedMotion();
  const t = useT(timelinePlaybackMessages);
  const tAi = useT(aiCommandCenterMessages);
  const locale = useLocale();
  const {
    isReplaying,
    playbackTime,
    availableRange,
    rangeLoaded,
    enterReplay,
    exitReplay,
    scrubTo,
    getDecisionsAt,
  } = useHistoricalMode();

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const decisionHistory = useHistoricalPlaybackStore((s) => s.decisionHistory);

  // The close button unmounts this timeline with focus in it. Hand focus back
  // to whatever opened the replay (Overview's Replay toggle, SCADA's Open
  // recent replay) instead of <body>, where the next Space is the forklift
  // emergency stop.
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isReplaying) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, [isReplaying]);
  const handleExit = useCallback(() => {
    const opener = openerRef.current;
    openerRef.current = null;
    exitReplay();
    if (opener?.isConnected) opener.focus();
  }, [exitReplay]);

  // Format timestamp for display
  // English keeps the browser default ([]), so its output is unchanged; pt-BR is 24-hour.
  const formatWallTime = (ts: number): string => {
    if (!Number.isFinite(ts)) return '--:--:--';
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return '--:--:--';
    return date.toLocaleTimeString(locale === 'en' ? [] : locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };
  // "Day N, HH:MM" on the plant clock, as every other surface stamps the plant's
  // events; the wall clock only for a moment from before this page load.
  const formatTime = (ts: number): string =>
    formatPlantStamp(plantClockAt(ts)) ?? formatWallTime(ts);

  const formatDuration = (ms: number): string => {
    const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    const totalSec = Math.floor(safeMs / 1000);
    if (totalSec < 60) return t('justNow');
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    if (hours > 0) {
      return t('hoursMinutesAgo', { hours: formatFixed(hours, 0), minutes: formatFixed(mins, 0) });
    }
    return t('minutesAgo', { minutes: formatFixed(mins, 0) });
  };

  const formatSpan = (ms: number): string => {
    const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    const totalMins = Math.floor(safeMs / 60000);
    if (totalMins < 60) return t('spanMinutes', { minutes: formatFixed(totalMins, 0) });
    return t('spanHoursMinutes', {
      hours: formatFixed(Math.floor(totalMins / 60), 0),
      minutes: formatFixed(totalMins % 60, 0).padStart(2, '0'),
    });
  };

  // Auto-play logic: read playbackTime from the store inside the interval so
  // playback runs on one steady timer instead of tearing down every 100 ms.
  useEffect(() => {
    if (!isPlaying || !isReplaying || !availableRange) return;
    playIntervalRef.current = setInterval(() => {
      const current = useHistoricalPlaybackStore.getState().playbackTime;
      if (current === null || !Number.isFinite(current)) return;
      const newTime = current + 1000 * playbackSpeed;
      if (newTime >= availableRange.end) {
        setIsPlaying(false);
      } else {
        scrubTo(newTime);
      }
    }, 100);

    return () => {
      if (playIntervalRef.current) {
        clearInterval(playIntervalRef.current);
        playIntervalRef.current = null;
      }
    };
  }, [isPlaying, isReplaying, availableRange, playbackSpeed, scrubTo]);

  // Handle slider change
  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseInt(e.target.value, 10);
      if (!Number.isFinite(value)) return;
      scrubTo(value);
      setIsPlaying(false); // Pause when manually scrubbing
    },
    [scrubTo]
  );

  // Jump to start
  const jumpToStart = useCallback(() => {
    if (availableRange) {
      scrubTo(availableRange.start);
      setIsPlaying(false);
    }
  }, [availableRange, scrubTo]);

  // Decisions near current playback time
  const hasPlaybackTime = playbackTime !== null && Number.isFinite(playbackTime);
  const nearbyDecisions = isReplaying && hasPlaybackTime ? getDecisionsAt(playbackTime) : [];

  const rangeDecisions = useMemo(() => {
    if (!availableRange) return [];
    return decisionHistory
      .filter(
        (d) =>
          Number.isFinite(d.timestamp) &&
          d.timestamp >= availableRange.start &&
          d.timestamp <= availableRange.end
      )
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [availableRange, decisionHistory]);

  const currentTs = hasPlaybackTime ? playbackTime : (availableRange?.end ?? 0);
  const previousDecision = useMemo(() => {
    for (let i = rangeDecisions.length - 1; i >= 0; i -= 1) {
      if (rangeDecisions[i].timestamp < currentTs - 500) return rangeDecisions[i];
    }
    return null;
  }, [currentTs, rangeDecisions]);

  const nextDecision = useMemo(() => {
    for (const d of rangeDecisions) {
      if (d.timestamp > currentTs + 500) return d;
    }
    return null;
  }, [currentTs, rangeDecisions]);

  const jumpToDecision = useCallback(
    (timestamp: number) => {
      scrubTo(timestamp);
      setIsPlaying(false);
    },
    [scrubTo]
  );

  const endsOnPlantClock =
    !!availableRange &&
    plantClockAt(availableRange.start) !== undefined &&
    plantClockAt(availableRange.end) !== undefined;
  const formatEnd = (ts: number): string =>
    endsOnPlantClock ? formatTime(ts) : formatWallTime(ts);

  // If not replaying and no available range, show minimal enter button
  if (!isReplaying) {
    return (
      <motion.button
        type="button"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        onClick={() => enterReplay()}
        className={`min-h-11 flex items-center gap-2 px-3.5 py-2 millos-glass rounded-xl border-cyan-300/25 hover:border-cyan-300/45 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${className}`}
      >
        <Clock className="w-4 h-4 text-cyan-300" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-200">{t('history')}</span>
      </motion.button>
    );
  }

  // Full playback UI
  return (
    <AnimatePresence>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reducedMotion ? undefined : { opacity: 0, y: 20 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className={`millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 shadow-2xl p-4 ${className}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-cyan-300/25 bg-cyan-400/12 p-1.5">
              <Clock className="w-4 h-4 text-cyan-300" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold tracking-[-0.015em] text-white">
              {t('replayMode')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleExit}
            aria-label={t('exitReplay')}
            className="min-h-11 min-w-11 flex items-center justify-center hover:bg-white/10 rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-4 h-4 text-slate-300 hover:text-white" aria-hidden="true" />
          </button>
        </div>

        {/* Empty state: replay entered but no telemetry recorded yet */}
        {!availableRange ? (
          // Blank while the store answers: "nothing recorded" would be false.
          <div className="text-center py-6 px-2 text-sm text-slate-300">
            {rangeLoaded ? t('nothingRecorded') : null}
          </div>
        ) : (
          <>
            {/* Current Time Display */}
            <div className="millos-well rounded-xl py-2.5 px-3 text-center mb-3">
              <div className="text-2xl font-mono tabular-nums text-white">
                {hasPlaybackTime ? formatTime(playbackTime) : '--:--:--'}
              </div>
              {hasPlaybackTime && availableRange && (
                <div className="text-xs tabular-nums text-slate-300">
                  {formatDuration(
                    plantSpanMs(plantClockAt(playbackTime), readPlantClock()) ??
                      Date.now() - playbackTime
                  )}
                </div>
              )}
            </div>

            {/* Timeline Slider */}
            {availableRange && (
              <div className="mb-3">
                <input
                  type="range"
                  aria-label={t('timeline')}
                  min={availableRange.start}
                  max={availableRange.end}
                  // Milliseconds: the default step of 1 made each arrow key a
                  // no-op on a clock read in seconds.
                  step={1000}
                  value={hasPlaybackTime ? playbackTime : availableRange.end}
                  aria-valuetext={
                    hasPlaybackTime ? formatTime(playbackTime) : formatTime(availableRange.end)
                  }
                  onChange={handleSliderChange}
                  className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
                [&::-webkit-slider-thumb]:appearance-none
                [&::-webkit-slider-thumb]:w-4
                [&::-webkit-slider-thumb]:h-4
                [&::-webkit-slider-thumb]:rounded-full
                [&::-webkit-slider-thumb]:bg-cyan-500
                [&::-webkit-slider-thumb]:shadow-lg
                [&::-webkit-slider-thumb]:cursor-pointer"
                />
                <div className="flex justify-between text-[0.6875rem] text-slate-300 tabular-nums mt-1">
                  {/* Both ends on one clock: plant only when both have a stamp. */}
                  <span>{formatEnd(availableRange.start)}</span>
                  <span>{formatEnd(availableRange.end)}</span>
                </div>
                {rangeDecisions.length > 0 && availableRange.end > availableRange.start && (
                  <div
                    role="group"
                    aria-label={t('decisionMarkersLabel')}
                    data-testid="timeline-decision-markers"
                    className="millos-well relative mt-1.5 h-5 w-full rounded-lg"
                  >
                    {rangeDecisions.map((decision) => {
                      const pct = Math.min(
                        100,
                        Math.max(
                          0,
                          ((decision.timestamp - availableRange.start) /
                            (availableRange.end - availableRange.start)) *
                            100
                        )
                      );
                      return (
                        <button
                          key={decision.id}
                          type="button"
                          onClick={() => jumpToDecision(decision.timestamp)}
                          aria-label={t('jumpToDecision', {
                            action: recordedAction(decision, locale),
                          })}
                          style={{ left: `${pct}%` }}
                          className="absolute top-1/2 h-4 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-purple-400/80 transition-colors motion-reduce:transition-none hover:bg-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Playback Controls */}
            <div className="flex items-center justify-center gap-2 mb-3">
              <button
                type="button"
                onClick={jumpToStart}
                className="min-h-11 min-w-11 flex items-center justify-center p-2 hover:bg-slate-700/50 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                aria-label={t('jumpToStart')}
                title={t('jumpToStart')}
              >
                <SkipBack className="w-5 h-5 text-slate-300" aria-hidden="true" />
              </button>
              {rangeDecisions.length > 0 && (
                <button
                  type="button"
                  data-testid="timeline-prev-decision"
                  disabled={!previousDecision}
                  onClick={() => previousDecision && jumpToDecision(previousDecision.timestamp)}
                  aria-label={t('previousDecision')}
                  className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-lg text-purple-300 hover:bg-slate-700/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  // At the end, Play would stop on its first step and do
                  // nothing visible; start the recording over instead.
                  if (
                    !isPlaying &&
                    availableRange &&
                    playbackTime !== null &&
                    playbackTime + 1000 * playbackSpeed >= availableRange.end
                  ) {
                    scrubTo(availableRange.start);
                  }
                  setIsPlaying(!isPlaying);
                }}
                aria-label={isPlaying ? t('pausePlayback') : t('playPlayback')}
                className="min-h-11 min-w-11 flex items-center justify-center p-2 hover:bg-slate-700/50 rounded-lg transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {isPlaying ? (
                  <PauseCircle className="w-8 h-8 text-cyan-400" aria-hidden="true" />
                ) : (
                  <PlayCircle className="w-8 h-8 text-cyan-400" aria-hidden="true" />
                )}
              </button>
              {rangeDecisions.length > 0 && (
                <button
                  type="button"
                  data-testid="timeline-next-decision"
                  disabled={!nextDecision}
                  onClick={() => nextDecision && jumpToDecision(nextDecision.timestamp)}
                  aria-label={t('nextDecision')}
                  className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-lg text-purple-300 hover:bg-slate-700/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
              <select
                value={playbackSpeed}
                onChange={(e) => {
                  const speed = Number(e.target.value);
                  if (Number.isFinite(speed) && speed > 0) setPlaybackSpeed(speed);
                }}
                aria-label={t('playbackSpeed')}
                className="min-h-11 bg-slate-700 text-slate-200 text-xs tabular-nums rounded px-2 py-1 border border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {/* Each 100ms step advances 1s x speed of history, so value 1 replays at 10x. */}
                <option value={1}>10x</option>
                <option value={2}>20x</option>
                <option value={5}>50x</option>
                <option value={10}>100x</option>
              </select>
            </div>

            {/* Decision Markers */}
            {nearbyDecisions.length > 0 && (
              <div className="border-t border-slate-700/50 pt-3">
                <div className="flex items-center gap-1.5 mb-2">
                  <Brain className="w-3 h-3 text-purple-400" aria-hidden="true" />
                  <span className="text-[0.6875rem] text-purple-300 uppercase tracking-wider">
                    {t('aiDecisions', { count: formatFixed(nearbyDecisions.length, 0) })}
                  </span>
                </div>
                <div
                  tabIndex={0}
                  className="space-y-1.5 max-h-24 overflow-y-auto overscroll-contain rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                >
                  {nearbyDecisions.slice(0, 3).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-start gap-2 text-xs bg-slate-800/50 rounded px-2 py-1.5"
                    >
                      <Activity
                        className="w-3 h-3 text-cyan-400 mt-0.5 flex-shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-slate-200 truncate">{recordedAction(d, locale)}</div>
                        <div className="text-[0.6875rem] tabular-nums text-slate-300">
                          {formatPlantStamp(d.gameClock) ?? formatTime(d.timestamp)} ·{' '}
                          {tAi('decisionType', { value: d.type })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Stats */}
            <div className="flex items-center justify-center gap-4 mt-3 pt-3 border-t border-slate-700/50">
              <div className="text-center">
                <div className="text-lg font-mono tabular-nums text-cyan-400">
                  {formatFixed(decisionHistory.length, 0)}
                </div>
                <div className="text-[0.6875rem] text-slate-300 uppercase">{t('decisions')}</div>
              </div>
              {availableRange && (
                <div className="text-center">
                  <div className="text-lg font-mono tabular-nums text-cyan-400">
                    {formatSpan(
                      plantSpanMs(
                        plantClockAt(availableRange.start),
                        plantClockAt(availableRange.end)
                      ) ?? availableRange.end - availableRange.start
                    )}
                  </div>
                  <div className="text-[0.6875rem] text-slate-300 uppercase">{t('history')}</div>
                </div>
              )}
            </div>
          </>
        )}
      </motion.div>
    </AnimatePresence>
  );
};

export default TimelinePlayback;
