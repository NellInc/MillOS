import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { History, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { incidentDescription, useSafetyStore } from '../../stores/safetyStore';
import { useUIStore } from '../../stores/uiStore';
import { formatFixed, useLocale, useT } from '../../i18n';
import { formatPlantStamp } from '../../utils/timeFormatting';
import { incidentHistoryPanelMessages } from './IncidentHistoryPanel.messages';

type IncidentFilter = 'all' | 'emergency' | 'near_miss' | 'stop' | 'evasion';

export const IncidentHistoryPanel: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [typeFilter, setTypeFilter] = useState<IncidentFilter>('all');
  const safetyIncidents = useSafetyStore((state) => state.safetyIncidents);
  const clearSafetyIncidents = useSafetyStore((state) => state.clearSafetyIncidents);
  const theme = useUIStore((state) => state.theme);
  const t = useT(incidentHistoryPanelMessages);
  const locale = useLocale();
  // Each step of the clear removes the button that was pressed. Focus follows
  // to the control that replaces it, once that control has mounted.
  // Working if a keyboard user never lands on <body> during a clear.
  const toggleRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<React.RefObject<HTMLButtonElement | null> | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current.current?.focus();
    focusNext.current = null;
  });

  const handleClearClick = () => {
    if (confirmingClear) {
      clearSafetyIncidents();
      setConfirmingClear(false);
      setTypeFilter('all');
      focusNext.current = toggleRef;
    } else {
      setConfirmingClear(true);
      focusNext.current = confirmRef;
    }
  };

  const typeCounts = useMemo(() => {
    let emergency = 0;
    let nearMiss = 0;
    let stop = 0;
    let evasion = 0;
    for (const incident of safetyIncidents) {
      if (incident.type === 'emergency') emergency += 1;
      else if (incident.type === 'near_miss') nearMiss += 1;
      else if (incident.type === 'stop') stop += 1;
      else if (incident.type === 'evasion') evasion += 1;
    }
    return { all: safetyIncidents.length, emergency, near_miss: nearMiss, stop, evasion };
  }, [safetyIncidents]);

  const filteredIncidents = useMemo(
    () =>
      typeFilter === 'all'
        ? safetyIncidents
        : safetyIncidents.filter((incident) => incident.type === typeFilter),
    [safetyIncidents, typeFilter]
  );

  const formatTime = (timestamp: number) => {
    if (!Number.isFinite(timestamp)) return '--:--:--';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '--:--:--';
    // pt-BR reads clock times as 24-hour.
    return date.toLocaleTimeString(locale === 'en' ? 'en-US' : 'pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const getIncidentColor = (type: string) => {
    if (theme === 'light') {
      switch (type) {
        case 'emergency':
          return 'text-red-700 bg-red-100';
        case 'stop':
          return 'text-amber-800 bg-amber-100';
        case 'evasion':
          return 'text-blue-700 bg-blue-100';
        case 'near_miss':
          return 'text-orange-800 bg-orange-100';
        default:
          return 'text-slate-700 bg-slate-100';
      }
    }
    switch (type) {
      case 'emergency':
        return 'text-red-300 bg-red-500/20';
      case 'stop':
        return 'text-amber-300 bg-amber-500/20';
      case 'evasion':
        return 'text-blue-300 bg-blue-500/20';
      case 'near_miss':
        return 'text-orange-300 bg-orange-500/20';
      default:
        return 'text-slate-300 bg-slate-500/20';
    }
  };

  return (
    <div
      className={`border-t pt-2 mt-2 ${theme === 'light' ? 'border-slate-200' : 'border-cyan-200/15'}`}
    >
      <button
        type="button"
        ref={toggleRef}
        onClick={() => {
          setExpanded(!expanded);
          setConfirmingClear(false);
        }}
        aria-expanded={expanded}
        aria-controls="incident-log-content"
        className={`w-full min-h-11 flex items-center justify-between text-xs font-medium transition-colors motion-reduce:transition-none py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          theme === 'light'
            ? 'text-slate-600 hover:text-slate-800'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2 tabular-nums">
          <History className="w-4 h-4 text-blue-500" aria-hidden="true" />
          {t('incidentLog', { count: formatFixed(safetyIncidents.length, 0) })}
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            id="incident-log-content"
            initial={reducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            className="space-y-1 pt-2 overflow-hidden"
          >
            {safetyIncidents.length === 0 ? (
              <div
                className={`text-center text-xs py-2 ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
              >
                {t('noIncidents')}
              </div>
            ) : (
              <>
                <div
                  role="group"
                  aria-label={t('filterLabel')}
                  data-testid="incident-history-filters"
                  className="flex flex-wrap gap-1 pb-1"
                >
                  {(
                    [
                      ['all', t('filterAll'), typeCounts.all],
                      ['emergency', t('filterEmergency'), typeCounts.emergency],
                      ['near_miss', t('filterNearMiss'), typeCounts.near_miss],
                      ['stop', t('filterStop'), typeCounts.stop],
                      ['evasion', t('filterEvasion'), typeCounts.evasion],
                    ] as const
                  ).map(([key, label, count]) => {
                    const active = typeFilter === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTypeFilter(key)}
                        className={`min-h-8 rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-medium tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          active
                            ? theme === 'light'
                              ? 'border-cyan-600 bg-cyan-100 text-cyan-900'
                              : 'border-cyan-300/45 bg-cyan-400/18 text-cyan-100'
                            : theme === 'light'
                              ? 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                              : 'millos-well text-slate-300 hover:border-cyan-200/30 hover:text-white'
                        }`}
                      >
                        {label} ({formatFixed(count, 0)})
                      </button>
                    );
                  })}
                </div>
                {filteredIncidents.length === 0 ? (
                  <div
                    className={`text-center text-xs py-2 ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                  >
                    {t('noMatchingIncidents')}
                  </div>
                ) : (
                  <div
                    tabIndex={0}
                    className="max-h-40 overflow-y-auto overscroll-contain space-y-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                  >
                    {filteredIncidents.slice(0, 20).map((incident) => {
                      // Read now, so a language switch after the incident applies;
                      // an entry without a plant clock keeps its wall time.
                      const description = incidentDescription(incident);
                      return (
                        <div
                          key={incident.id}
                          className={`flex items-start gap-2 p-2 rounded-xl text-[0.6875rem] ${getIncidentColor(incident.type)}`}
                        >
                          <Clock className="w-3 h-3 mt-0.5 flex-shrink-0" aria-hidden="true" />
                          <div className="flex-1 min-w-0">
                            <div className="font-medium tabular-nums">
                              {formatPlantStamp(incident.gameClock) ??
                                formatTime(incident.timestamp)}
                            </div>
                            <div
                              title={description}
                              className={`truncate ${theme === 'light' ? 'text-slate-700' : 'text-slate-200'}`}
                            >
                              {description}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {filteredIncidents.length > 20 && (
                  <div
                    className={`text-center text-[0.6875rem] tabular-nums ${theme === 'light' ? 'text-slate-600' : 'text-slate-300'}`}
                  >
                    {t('showingLatest', { total: formatFixed(filteredIncidents.length, 0) })}
                  </div>
                )}
                {safetyIncidents.length > 0 &&
                  (confirmingClear ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        ref={confirmRef}
                        onClick={handleClearClick}
                        className={`flex-1 min-h-11 text-[0.6875rem] font-medium transition-colors motion-reduce:transition-none py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          theme === 'light'
                            ? 'text-red-700 bg-red-100 hover:bg-red-200'
                            : 'text-red-300 bg-red-500/20 hover:bg-red-500/30'
                        }`}
                      >
                        {t('confirmClear')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingClear(false);
                          focusNext.current = clearRef;
                        }}
                        className={`flex-1 min-h-11 text-[0.6875rem] transition-colors motion-reduce:transition-none py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          theme === 'light'
                            ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                            : 'text-slate-200 bg-slate-500/20 hover:bg-slate-500/30'
                        }`}
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      ref={clearRef}
                      onClick={handleClearClick}
                      className={`w-full min-h-11 text-[0.6875rem] transition-colors motion-reduce:transition-none py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        theme === 'light'
                          ? 'text-slate-600 hover:text-red-600'
                          : 'text-slate-300 hover:text-red-400'
                      }`}
                    >
                      {t('clearHistory')}
                    </button>
                  ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
