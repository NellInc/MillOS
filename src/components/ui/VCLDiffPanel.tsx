/**
 * VCLDiffPanel Component
 *
 * Shows side-by-side comparison of VCL encodings to debug
 * what changed between strategic decision contexts.
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { ArrowRight, RefreshCw, Copy, Check, X, GitCompare } from 'lucide-react';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useProductionStore } from '../../stores/productionStore';
import { useGameSimulationStore, useUIStore } from '../../stores';
import { encodeFactoryContextVCL } from '../../utils/vclEncoder';
import { useT } from '../../i18n';
import { clockMinuteOfDay } from '../../utils/timeFormatting';
import { vclDiffPanelMessages } from './VCLDiffPanel.messages';

// VCP glyphs are mostly astral emoji, many with a U+FE0F variation selector, so
// a UTF-16 split('') cuts one glyph into 2-3 units: highlights land on lone
// surrogates and the change count inflates. Diff by user-perceived character.
const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function graphemes(value: string): string[] {
  return graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(value), (part) => part.segment)
    : Array.from(value);
}

const VCLDiffPanelBody: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const t = useT(vclDiffPanelMessages);
  const [previousVCL, setPreviousVCL] = useState<string>('');
  const [currentVCL, setCurrentVCL] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  // Cleanup timer on unmount to prevent memory leaks
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const machines = useProductionStore((state) => state.machines);
  const alerts = useUIStore((state) => state.alerts);
  const clockMinute = useGameSimulationStore((state) => clockMinuteOfDay(state.gameTime, 12));
  const gameTime = clockMinute / 60;
  const weather = useGameSimulationStore((state) => state.weather);
  const currentShift = useGameSimulationStore((state) => state.currentShift);

  // Generate current VCL and track changes
  useEffect(() => {
    try {
      const newVCL = encodeFactoryContextVCL(
        machines,
        currentShift,
        weather,
        gameTime,
        alerts.map((a) => ({
          type: a.type,
          acknowledged: a.acknowledged,
          returnedToNormal: a.returnedToNormal,
        }))
      );

      // Only update if VCL changed
      if (newVCL !== currentVCL && currentVCL) {
        setPreviousVCL(currentVCL);
      }
      setCurrentVCL(newVCL);
    } catch {
      // Ignore encoding errors
    }
  }, [machines, currentShift, weather, gameTime, alerts, currentVCL]);

  const handleCopy = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      if (!navigator.clipboard) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(
        t('clipboard', { previous: previousVCL, current: currentVCL })
      );
      if (!mountedRef.current) return;
      setCopyFailed(false);
      setCopied(true);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      if (!mountedRef.current) return;
      setCopied(false);
      setCopyFailed(true);
      copyTimerRef.current = setTimeout(() => setCopyFailed(false), 2000);
    }
  };

  const prevChars = graphemes(previousVCL);
  const currChars = graphemes(currentVCL);

  // Simple positional diff over graphemes
  const added = new Set<number>();
  const removed = new Set<number>();
  if (previousVCL && currentVCL) {
    currChars.forEach((char, i) => {
      if (i >= prevChars.length || char !== prevChars[i]) added.add(i);
    });
    prevChars.forEach((char, i) => {
      if (i >= currChars.length || char !== currChars[i]) removed.add(i);
    });
  }
  const hasChanges = added.size > 0 || removed.size > 0;
  // Positions that differ: a glyph replaced counts once, one dropped counts too.
  const changeCount = new Set([...added, ...removed]).size;

  return (
    <AnimatePresence>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: 'auto' }}
        exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className="bg-slate-900/90 rounded-lg border border-cyan-500/30 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 bg-cyan-500/10 border-b border-cyan-500/20">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <span className="text-xs font-medium text-cyan-300">{t('title')}</span>
            {hasChanges && (
              <span className="px-1.5 py-0.5 rounded-full bg-green-500/20 text-[0.6875rem] tabular-nums text-green-300">
                {t('changeCount', { count: changeCount })}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? t('copied') : copyFailed ? t('copyFailed') : t('copy')}
            className="min-h-11 min-w-11 flex items-center justify-center p-1.5 hover:bg-cyan-500/20 rounded transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-green-400" aria-hidden="true" />
            ) : copyFailed ? (
              <X className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            )}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copied ? t('copied') : copyFailed ? t('copyFailed') : ''}
          </span>
        </div>

        {/* Diff Content */}
        <div className="p-3 space-y-2">
          {previousVCL ? (
            <div className="grid grid-cols-2 gap-2">
              {/* Previous */}
              <div>
                <div className="flex items-center gap-1 mb-1">
                  <span className="text-[0.6875rem] text-red-300 uppercase">{t('previous')}</span>
                </div>
                <div className="font-mono text-[0.6875rem] text-slate-300 bg-slate-800/50 rounded p-2 break-all">
                  {prevChars.map((char, i) => (
                    <span key={i} className={removed.has(i) ? 'bg-red-500/30 text-red-200' : ''}>
                      {char}
                    </span>
                  ))}
                </div>
              </div>

              {/* Current */}
              <div>
                <div className="flex items-center gap-1 mb-1">
                  <span className="text-[0.6875rem] text-green-300 uppercase">{t('current')}</span>
                  <ArrowRight className="w-2.5 h-2.5 text-slate-400" aria-hidden="true" />
                </div>
                <div className="font-mono text-[0.6875rem] text-slate-200 bg-slate-800/50 rounded p-2 break-all">
                  {currChars.map((char, i) => (
                    <span key={i} className={added.has(i) ? 'bg-green-500/30 text-green-200' : ''}>
                      {char}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-4">
              <RefreshCw className="w-5 h-5 text-slate-400 mx-auto mb-2" aria-hidden="true" />
              <p className="text-[0.6875rem] text-slate-300">{t('waiting')}</p>
              <div className="font-mono text-[0.6875rem] text-slate-300 bg-slate-800/50 rounded p-2 mt-2 break-all">
                {currentVCL || t('noVcpYet')}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

// Off by default: keep the tick-rate subscriptions and VCL diffing inside the
// body so a hidden debug card costs zero CPU and re-renders.
export const VCLDiffPanel: React.FC = () => {
  const showVCLDebug = useAIConfigStore((state) => state.showVCLDebug);
  return showVCLDebug ? <VCLDiffPanelBody /> : null;
};
