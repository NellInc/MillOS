/**
 * CostEstimationOverlay Component
 *
 * Shows estimated BYOK API cost from provider-reported token usage.
 * The provider invoice is authoritative.
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { DollarSign, Zap, Brain, TrendingUp, GripVertical, X, Settings } from 'lucide-react';
import { getActiveCloudPricing, useAIConfigStore } from '../../stores/aiConfigStore';
import { capitalizeIn, formatFixed, useLocale, useT } from '../../i18n';
import { spendDigits } from '../../utils/spendBudget';
import { costEstimationOverlayMessages } from './CostEstimationOverlay.messages';
import { dispatchOpenWorkspace } from '../../utils/millosNavigation';

export const CostEstimationOverlay: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const t = useT(costEstimationOverlayMessages);
  const locale = useLocale();
  const showCostOverlay = useAIConfigStore((state) => state.showCostOverlay);
  const setShowCostOverlay = useAIConfigStore((state) => state.setShowCostOverlay);
  const llmBackend = useAIConfigStore((state) => state.llmBackend);
  const connectedProviders = useAIConfigStore((state) => state.connectedProviders);
  const chatgptStatus = useAIConfigStore((state) => state.chatgptStatus);
  const webgpuModelReady = useAIConfigStore((state) => state.webgpuModelReady);
  const isConnected =
    llmBackend === 'chatgpt'
      ? Boolean(
          chatgptStatus?.accounts.some(
            (account) => account.id === chatgptStatus.activeId && account.signedIn && account.model
          )
        )
      : llmBackend === 'webgpu'
        ? webgpuModelReady
        : Boolean(
            connectedProviders &&
            Object.prototype.hasOwnProperty.call(connectedProviders, llmBackend) &&
            connectedProviders[llmBackend]
          );
  const aiMode = useAIConfigStore((state) => state.aiMode);
  const costTracking = useAIConfigStore((state) => state.costTracking);
  const spendCapUsd = useAIConfigStore((state) => state.spendCapUsd);

  const dragConstraintsRef = useRef<HTMLDivElement>(null);
  // The overlay re-renders on a charge only, so the session length needs its
  // own clock or it freezes between calls.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!showCostOverlay) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [showCostOverlay]);

  if (!showCostOverlay) return null;

  const pricing = getActiveCloudPricing();

  const {
    sessionCost,
    reservedCost,
    uncertainCost,
    totalInputTokens,
    totalOutputTokens,
    requestCount,
    lastRequestCost,
    sessionStartTime,
  } = costTracking;

  // Calculate session duration
  const safeStart = Number.isFinite(sessionStartTime) ? sessionStartTime : now;
  const sessionDurationMs = Math.max(0, Math.max(now, Date.now()) - safeStart);
  const sessionMinutes = Math.floor(sessionDurationMs / 60000);
  const sessionHours = Math.floor(sessionMinutes / 60);
  const displayDuration =
    sessionHours > 0
      ? t('durationHours', {
          hours: formatFixed(sessionHours, 0),
          minutes: formatFixed(sessionMinutes % 60, 0),
        })
      : t('durationMinutes', { minutes: formatFixed(sessionMinutes, 0) });

  // Format cost display
  const formatCost = (cost: number) => {
    const safe = Number.isFinite(cost) ? Math.max(0, cost) : 0;
    if (safe === 0) return t('usd', { amount: formatFixed(0, 2) });
    if (safe < 0.0001) return t('usd', { amount: formatFixed(safe, 6) });
    if (safe < 0.01) return t('usd', { amount: formatFixed(safe, 4) });
    return t('usd', { amount: formatFixed(safe, 2) });
  };

  // Format token count
  const formatTokens = (tokens: number) => {
    const safe = Number.isFinite(tokens) ? Math.max(0, tokens) : 0;
    if (safe >= 1000000) return `${formatFixed(safe / 1000000, 2)}M`;
    if (safe >= 1000) return `${formatFixed(safe / 1000, 1)}K`;
    return formatFixed(safe, 0);
  };

  const safeRequestCount = Number.isFinite(requestCount) ? Math.max(0, requestCount) : 0;
  const safeSessionCost = Number.isFinite(sessionCost) ? Math.max(0, sessionCost) : 0;
  const inFlightCost =
    (Number.isFinite(reservedCost) ? Math.max(0, reservedCost) : 0) +
    (Number.isFinite(uncertainCost) ? Math.max(0, uncertainCost) : 0);
  const hasSpendCap = spendCapUsd !== null && Number.isFinite(spendCapUsd) && spendCapUsd > 0;
  const capUsedPct = hasSpendCap
    ? Math.min(100, Math.max(0, ((safeSessionCost + inFlightCost) / spendCapUsd) * 100))
    : 0;
  const capBarColor =
    capUsedPct >= 90 ? 'bg-rose-500' : capUsedPct >= 75 ? 'bg-amber-400' : 'bg-cyan-400';

  return (
    <div ref={dragConstraintsRef} className="fixed inset-0 z-40 pointer-events-none">
      <motion.div
        role="region"
        aria-label={t('title')}
        initial={reducedMotion ? false : { opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        drag
        dragMomentum={false}
        dragElastic={0.1}
        dragConstraints={dragConstraintsRef}
        className="absolute top-20 right-4 w-56 millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 pointer-events-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-cyan-200/12 bg-gradient-to-b from-cyan-400/[0.08] to-transparent cursor-move select-none touch-none">
          <div className="flex items-center gap-2">
            <div className="p-1 rounded bg-cyan-500/20">
              <DollarSign className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-white">{t('title')}</span>
          </div>
          <div className="flex items-center gap-1">
            <GripVertical className="w-3 h-3 text-slate-400" aria-hidden="true" />
            <button
              type="button"
              onPointerDownCapture={(e) => e.stopPropagation()}
              onClick={() => setShowCostOverlay(false)}
              aria-label={t('close')}
              className="min-h-8 min-w-8 -mr-1.5 rounded flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700/80 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Connection Status */}
        <div className="px-3 py-2 border-b border-slate-700/30">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <div
                className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-slate-500'}`}
                aria-hidden="true"
              />
              <span className="text-[0.6875rem] text-slate-300">
                {isConnected ? t('connected') : t('disconnected')}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Brain className="w-3 h-3 text-amber-400" aria-hidden="true" />
              <span className={`text-[0.6875rem] text-amber-300 ${capitalizeIn(locale)}`}>
                {t('aiMode', { mode: aiMode })}
              </span>
            </div>
          </div>
        </div>

        {/* Main Cost Display */}
        <div className="p-3">
          <div className="text-center mb-3">
            <div className="text-3xl font-bold tabular-nums text-cyan-400">
              {formatCost(sessionCost)}
            </div>
            <div className="text-[0.6875rem] tabular-nums text-slate-300 mt-0.5">
              {t('sessionCostLabel', { duration: displayDuration })}
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-2 text-[0.6875rem]">
            {/* Request Count */}
            <div className="millos-well rounded-lg p-2">
              <div className="flex items-center gap-1 text-slate-300 mb-1">
                <Zap className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                <span>{t('requests')}</span>
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-white">
                {formatFixed(safeRequestCount, 0)}
              </div>
            </div>

            {/* Last Request */}
            <div className="millos-well rounded-lg p-2">
              <div className="flex items-center gap-1 text-slate-300 mb-1">
                <TrendingUp className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                <span>{t('lastCall')}</span>
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-emerald-400">
                {formatCost(lastRequestCost)}
              </div>
            </div>
          </div>

          {/* Token Breakdown */}
          <div className="millos-well mt-2 p-2 rounded-lg">
            <div className="flex justify-between text-[0.6875rem] mb-1">
              <span className="text-slate-300">{t('inputTokens')}</span>
              <span className="text-cyan-300 font-mono tabular-nums">
                {formatTokens(totalInputTokens)}
              </span>
            </div>
            <div className="flex justify-between text-[0.6875rem]">
              <span className="text-slate-300">{t('outputTokens')}</span>
              <span className="text-amber-300 font-mono tabular-nums">
                {formatTokens(totalOutputTokens)}
              </span>
            </div>
          </div>

          <div className="mt-2 text-[0.6875rem] tabular-nums text-slate-300 text-center">
            {spendCapUsd === null || !Number.isFinite(spendCapUsd)
              ? t('noCap')
              : t('cap', { amount: formatFixed(spendCapUsd, 2) })}
            {inFlightCost > 0
              ? t('inFlight', {
                  // A Jev advisory is about $0.00002: fixed digits would read it as zero.
                  amount: formatFixed(inFlightCost, spendDigits(inFlightCost)),
                })
              : ''}
          </div>
          {hasSpendCap && (
            <div data-testid="cost-cap-progress" className="mt-1.5">
              <div className="millos-meter-track h-1.5 w-full rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${capBarColor}`}
                  style={{ width: `${capUsedPct}%` }}
                />
              </div>
              <div className="mt-0.5 text-right text-[0.6875rem] tabular-nums text-slate-300">
                {t('capUsed', { pct: formatFixed(capUsedPct, 0) })}
              </div>
            </div>
          )}
        </div>

        {/* Pricing Note & Settings Jump */}
        <div className="px-3 pb-2.5 space-y-2">
          <div className="text-[0.6875rem] text-slate-300 text-center">
            {llmBackend === 'webgpu'
              ? t('onDevice')
              : llmBackend === 'chatgpt'
                ? t('chatgptNote')
                : t('pricingNote', {
                    model: pricing.model,
                    input: formatFixed(pricing.input, 2),
                    output: formatFixed(pricing.output, 2),
                  })}
          </div>
          <button
            type="button"
            data-testid="cost-open-ai"
            onPointerDownCapture={(e) => e.stopPropagation()}
            onClick={() => dispatchOpenWorkspace('ai')}
            className="w-full min-h-8 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[0.6875rem] font-medium text-cyan-200 hover:bg-cyan-500/20 flex items-center justify-center gap-1.5 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Settings className="w-3 h-3" aria-hidden="true" />
            <span>{t('openAi')}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
