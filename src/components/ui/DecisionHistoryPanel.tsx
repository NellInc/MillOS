/**
 * DecisionHistoryPanel Component
 *
 * Scrollable, paginated history of past strategic AI decisions.
 * Displays in the AI Partner sidebar.
 */

import React, { useState, useMemo, useEffect, useId, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { History, ChevronLeft, ChevronRight } from 'lucide-react';
import { useProductionStore } from '../../stores/productionStore';
import type { AIDecision } from '../../types';
import { DecisionReplay } from './DecisionReplay';
import { decisionReplayMessages } from './DecisionReplay.messages';
import {
  getDecisionTypeIcon,
  getDecisionStatusIcon,
  getDecisionPriorityBadge,
} from '../../utils/decisionIcons';
import { formatPlantStamp, formatTime } from '../../utils/timeFormatting';
import { formatFixed, useLocale, useT } from '../../i18n';
import { decisionCardText } from '../../utils/aiEngine';
import { decisionHistoryPanelMessages } from './DecisionHistoryPanel.messages';

const ITEMS_PER_PAGE = 5;
type HistoryFilter = 'all' | 'pending' | 'completed' | 'superseded';

export const DecisionHistoryPanel: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const t = useT(decisionHistoryPanelMessages);
  const tReplay = useT(decisionReplayMessages);
  const locale = useLocale();
  const [currentPage, setCurrentPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>('all');
  const [expanded, setExpanded] = useState(true);
  const contentId = useId();

  const aiDecisions = useProductionStore((state) => state.aiDecisions);

  // One evidence dialog for the panel, not one per card: the list is newest
  // first in pages of five, so every new card moves the others along, and a
  // dialog owned by its card closed (dropping focus to <body>) when that card
  // left the page. It reads the card as it stands now.
  const [replay, setReplay] = useState<AIDecision | null>(null);
  const [closedReplayId, setClosedReplayId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!closedReplayId) return;
    setClosedReplayId(null);
    // The dialog hands focus back to its opener; when that card has left the
    // page, its own button (if on screen) or the panel header takes it.
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const cards = panelRef.current?.querySelectorAll<HTMLElement>('[data-history-decision]') ?? [];
    (
      Array.from(cards).find((card) => card.dataset.historyDecision === closedReplayId) ??
      toggleRef.current
    )?.focus();
  }, [closedReplayId]);

  // Sort by timestamp descending (most recent first)
  const sortedDecisions = useMemo(() => {
    const timeOf = (ts: Date | string | number): number => {
      const ms = new Date(ts).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };
    return [...aiDecisions].sort((a, b) => timeOf(b.timestamp) - timeOf(a.timestamp));
  }, [aiDecisions]);

  const filterCounts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let superseded = 0;
    for (const decision of sortedDecisions) {
      if (decision.status === 'pending' || decision.status === 'in_progress') pending += 1;
      else if (decision.status === 'completed') completed += 1;
      else if (decision.status === 'superseded') superseded += 1;
    }
    return { all: sortedDecisions.length, pending, completed, superseded };
  }, [sortedDecisions]);

  const filteredDecisions = useMemo(() => {
    if (statusFilter === 'all') return sortedDecisions;
    if (statusFilter === 'pending') {
      return sortedDecisions.filter(
        (decision) => decision.status === 'pending' || decision.status === 'in_progress'
      );
    }
    return sortedDecisions.filter((decision) => decision.status === statusFilter);
  }, [sortedDecisions, statusFilter]);

  const totalPages = Math.ceil(filteredDecisions.length / ITEMS_PER_PAGE);

  // Clamp the page when the decision list shrinks so the user is never stranded
  // on an out-of-range (empty) page with the pagination controls hidden.
  useEffect(() => {
    if (currentPage > totalPages - 1) {
      setCurrentPage(Math.max(0, totalPages - 1));
    }
  }, [currentPage, totalPages]);

  const paginatedDecisions = filteredDecisions.slice(
    currentPage * ITEMS_PER_PAGE,
    (currentPage + 1) * ITEMS_PER_PAGE
  );

  // A page button disables itself at its end, and a disabled button loses
  // focus to <body>: the other page button takes it instead.
  // Moved after the render that enables it.
  const prevPageRef = useRef<HTMLButtonElement | null>(null);
  const nextPageRef = useRef<HTMLButtonElement | null>(null);
  const [pageFocus, setPageFocus] = useState<'prev' | 'next' | null>(null);
  useEffect(() => {
    if (!pageFocus) return;
    setPageFocus(null);
    (pageFocus === 'prev' ? prevPageRef : nextPageRef).current?.focus();
  }, [pageFocus]);
  const goToNextPage = () => {
    if (currentPage < totalPages - 1) {
      setCurrentPage(currentPage + 1);
      if (currentPage + 1 === totalPages - 1 && document.activeElement === nextPageRef.current) {
        setPageFocus('prev');
      }
    }
  };

  const goToPrevPage = () => {
    if (currentPage > 0) {
      setCurrentPage(currentPage - 1);
      if (currentPage - 1 === 0 && document.activeElement === prevPageRef.current) {
        setPageFocus('next');
      }
    }
  };

  return (
    <div ref={panelRef} className="millos-card rounded-xl overflow-hidden">
      {/* Header */}
      <button
        type="button"
        ref={toggleRef}
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={contentId}
        aria-label={t('toggle')}
        className="w-full min-h-11 flex items-center justify-between p-3 hover:bg-white/[0.05] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
      >
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-cyan-400" aria-hidden="true" />
          <span className="text-sm font-medium text-slate-200">{t('title')}</span>
          <span className="text-xs tabular-nums text-slate-300">({sortedDecisions.length})</span>
        </div>
        <motion.div
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
        >
          <ChevronLeft className="w-4 h-4 text-slate-300 rotate-[-90deg]" aria-hidden="true" />
        </motion.div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            id={contentId}
            initial={reducedMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reducedMotion ? undefined : { height: 0, opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
          >
            {/* Outcome Filter */}
            {sortedDecisions.length > 0 && (
              <div
                role="group"
                aria-label={t('filterLabel')}
                data-testid="decision-history-filters"
                className="flex flex-wrap gap-1 px-3 pb-2"
              >
                {(
                  [
                    ['all', t('filterAll'), filterCounts.all],
                    ['pending', t('filterPending'), filterCounts.pending],
                    ['completed', t('filterCompleted'), filterCounts.completed],
                    ['superseded', t('filterSuperseded'), filterCounts.superseded],
                  ] as const
                ).map(([key, label, count]) => {
                  const active = statusFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setStatusFilter(key);
                        setCurrentPage(0);
                      }}
                      className={`min-h-8 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        active
                          ? 'border-cyan-300/45 bg-cyan-400/18 text-cyan-100'
                          : 'millos-well text-slate-300 hover:border-cyan-200/30 hover:text-white'
                      }`}
                    >
                      {label} ({formatFixed(count, 0)})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Decision List */}
            <div className="px-3 pb-2 space-y-2 max-h-64 overflow-y-auto overscroll-contain">
              {paginatedDecisions.length === 0 ? (
                <div className="text-center text-slate-300 text-xs py-4">
                  {sortedDecisions.length === 0 ? t('empty') : t('noMatchingDecisions')}
                </div>
              ) : (
                paginatedDecisions.map((decision) => {
                  const text = decisionCardText(decision, locale);
                  return (
                    <button
                      key={decision.id}
                      type="button"
                      data-history-decision={decision.id}
                      onClick={() => setReplay(decision)}
                      aria-label={tReplay('viewDetails', {
                        action: text.action,
                      })}
                      className="cursor-pointer w-full text-left bg-transparent border-0 p-0 m-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <div className="millos-well rounded-xl p-2.5 hover:border-cyan-300/35 hover:bg-[#081c2b]/90 transition-colors motion-reduce:transition-none cursor-pointer">
                        <div className="flex items-start gap-2">
                          {getDecisionTypeIcon(decision.type, 'sm')}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-slate-200 truncate">
                                {text.action}
                              </span>
                              {getDecisionStatusIcon(decision.status, 'sm')}
                            </div>
                            <p className="text-[10px] text-slate-300 line-clamp-2 mt-0.5">
                              {text.reasoning}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] tabular-nums text-slate-300">
                                {formatPlantStamp(decision.gameClock) ??
                                  formatTime(decision.timestamp)}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded border ${getDecisionPriorityBadge(decision.priority)}`}
                              >
                                {t('priority', { value: decision.priority })}
                              </span>
                              {typeof decision.confidence === 'number' &&
                                Number.isFinite(decision.confidence) &&
                                decision.confidence > 0 && (
                                  <span className="text-[10px] tabular-nums text-cyan-300">
                                    {formatFixed(
                                      Math.min(
                                        100,
                                        Math.max(
                                          0,
                                          decision.confidence <= 1
                                            ? decision.confidence * 100
                                            : decision.confidence
                                        )
                                      ),
                                      0
                                    )}
                                    %
                                  </span>
                                )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-3 py-2 border-t border-slate-700/50">
                <button
                  type="button"
                  ref={prevPageRef}
                  onClick={goToPrevPage}
                  disabled={currentPage === 0}
                  aria-label={t('previousPage')}
                  className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded hover:bg-slate-700/50 disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-300" aria-hidden="true" />
                </button>
                <span className="text-[10px] tabular-nums text-slate-300">
                  {currentPage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  ref={nextPageRef}
                  onClick={goToNextPage}
                  disabled={currentPage >= totalPages - 1}
                  aria-label={t('nextPage')}
                  className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded hover:bg-slate-700/50 disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <ChevronRight className="w-4 h-4 text-slate-300" aria-hidden="true" />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <DecisionReplay
        decision={
          replay ? (aiDecisions.find((decision) => decision.id === replay.id) ?? replay) : null
        }
        onClose={() => {
          if (replay) setClosedReplayId(replay.id);
          setReplay(null);
        }}
      />
    </div>
  );
};
