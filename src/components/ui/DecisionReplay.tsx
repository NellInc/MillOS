/**
 * DecisionReplay Component
 *
 * Modal that shows historical decision details with factory state snapshot.
 * Allows users to understand what the factory looked like when AI made a decision.
 */

import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  X,
  Clock,
  Target,
  Factory,
  Gauge,
  PenLine,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  MapPin,
} from 'lucide-react';
import { AIDecision } from '../../types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { dispatchFocusMachine } from '../../utils/millosNavigation';
import {
  capitalizeIn,
  createTranslator,
  formatFixed,
  LOCALES,
  useLocale,
  useT,
  type Locale,
} from '../../i18n';
import { DecisionAuthorTag, decisionAuthor } from './DecisionAuthorTag';
import { decisionAuthorMessages } from './DecisionAuthorTag.messages';
import { decisionReplayMessages } from './DecisionReplay.messages';
import { formatPlantStamp } from '../../utils/timeFormatting';
import { useProductionStore } from '../../stores/productionStore';
import { productionStoreMessages } from '../../stores/productionStore.messages';
import { decisionCardText } from '../../utils/aiEngine';
import { aiEngineMessages } from '../../utils/aiEngine.messages';

/** The keys productionStore writes a decision's evidence from (enrichDecisionProvenance). */
const EVIDENCE_KEYS = [
  'observationThroughput',
  'observationEfficiency',
  'observationQuality',
  'observationMachineStatus',
  'observationMachineTemperature',
  'observationMachineLoad',
  'assumptionTelemetryCurrent',
  'affectedSystemAutonomousControl',
  'affectedEquipmentProductionSystem',
  'alternativeMaintainAction',
  'alternativeMaintainTradeoff',
] as const;
const MACHINE_SLOT = '\u0000';

/**
 * Evidence copy in `locale`. productionStore stores it worded in the language
 * active when the decision was made, and a save keeps it; matched against its
 * key in every language, it reads in the language active now. Anything else
 * (an engine's own assumption, a designation) is shown as stored.
 */
const evidenceText = (text: string, locale: Locale): string => {
  for (const from of LOCALES) {
    const wordedIn = createTranslator(productionStoreMessages, from);
    for (const key of EVIDENCE_KEYS) {
      const [prefix, suffix] = wordedIn(key, { machine: MACHINE_SLOT }).split(MACHINE_SLOT);
      if (suffix === undefined) {
        if (text === prefix) return createTranslator(productionStoreMessages, locale)(key);
        continue;
      }
      if (
        text.length > prefix.length + suffix.length &&
        text.startsWith(prefix) &&
        text.endsWith(suffix)
      ) {
        const machine = text.slice(prefix.length, text.length - suffix.length);
        return createTranslator(productionStoreMessages, locale)(key, { machine });
      }
    }
  }
  return text;
};

/** The engine's closing lines (aiEngine updateDecisionStatus), stored worded. */
const OUTCOME_KEYS = ['completedAutomatic', 'completedConfirmed', 'completedModified'] as const;

/**
 * A measured outcome's summary in `locale`. The engine stores it in the language
 * active when the decision closed, and a save keeps it; matched against its key
 * in every language, it reads in the language active now. A lapsed deferral's
 * line comes keyed from decisionCardText (`lapsed`); anything else is as stored.
 */
const outcomeSummaryText = (summary: string, locale: Locale, lapsed: string | undefined) => {
  if (lapsed !== undefined) return lapsed;
  for (const from of LOCALES) {
    const wordedIn = createTranslator(aiEngineMessages, from);
    const key = OUTCOME_KEYS.find((candidate) => wordedIn(candidate) === summary);
    if (key) return createTranslator(aiEngineMessages, locale)(key);
  }
  return summary;
};

interface DecisionReplayProps {
  decision: AIDecision | null;
  onClose: () => void;
}

export const DecisionReplay: React.FC<DecisionReplayProps> = ({ decision, onClose }) => {
  const reducedMotion = useReducedMotion();
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef as React.RefObject<HTMLElement>, !!decision, onClose);
  const t = useT(decisionReplayMessages);
  const tAuthor = useT(decisionAuthorMessages);
  const locale = useLocale();
  // The designation the rest of the game shows ('R.M. 103'); the id is the fallback.
  const machineName = useProductionStore((state) =>
    decision?.machineId
      ? state.machines.find((machine) => machine.id === decision.machineId)?.name
      : undefined
  );

  if (!decision) return null;
  // The card's keyed copy, in the language active now, as on the card itself.
  const text = decisionCardText(decision, locale);
  const plan = decisionAuthor(decision) === 'model';
  const input = decision.advisory?.input;

  const formatTime = (date: Date) => {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return '';
    // pt-BR reads clock times as 24-hour.
    return parsed.toLocaleTimeString(locale === 'en' ? 'en-US' : 'pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'coordination':
        return 'text-blue-300 bg-blue-500/20';
      case 'optimization':
        return 'text-green-300 bg-green-500/20';
      case 'prediction':
        return 'text-purple-300 bg-purple-500/20';
      case 'maintenance':
        return 'text-amber-300 bg-amber-500/20';
      case 'safety':
        return 'text-red-300 bg-red-500/20';
      default:
        return 'text-slate-300 bg-slate-500/20';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-400" aria-hidden="true" />;
      case 'in_progress':
        return <Clock className="w-4 h-4 text-blue-400" aria-hidden="true" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />;
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reducedMotion ? undefined : { opacity: 0 }}
        transition={reducedMotion ? { duration: 0 } : undefined}
        className="fixed inset-0 bg-[#030b14]/65 backdrop-blur-sm z-[1000] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('dialogLabel')}
          // Focusable, so a click on its text keeps focus (and Escape) in the dialog.
          tabIndex={-1}
          initial={reducedMotion ? false : { scale: 0.95, opacity: 0, y: 15 }}
          animate={{
            scale: 1,
            opacity: 1,
            y: 0,
            transition: reducedMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 350, damping: 25 },
          }}
          exit={
            reducedMotion
              ? undefined
              : { scale: 0.95, opacity: 0, y: 15, transition: { duration: 0.15 } }
          }
          className="millos-glass millos-glass-thick rounded-2xl border-cyan-300/25 shadow-2xl max-w-lg w-full max-h-[80vh] overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-cyan-400/[0.08] to-transparent border-b border-cyan-200/15">
            <div className="flex items-center gap-2.5">
              <span className="rounded-xl border border-cyan-300/25 bg-cyan-400/12 p-1.5">
                <Target className="w-4 h-4 text-cyan-300" aria-hidden="true" />
              </span>
              <span className="font-semibold tracking-[-0.015em] text-white">{t('title')}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="min-h-11 min-w-11 flex items-center justify-center hover:bg-white/10 rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="w-5 h-5 text-slate-300" aria-hidden="true" />
            </button>
          </div>

          {/* Content */}
          <div
            tabIndex={0}
            className="p-4 space-y-4 overflow-y-auto overscroll-contain max-h-[60vh] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
          >
            {/* Decision Summary */}
            <div className="millos-card rounded-xl p-3.5">
              <div className="flex items-start justify-between mb-2">
                <span
                  className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${getTypeColor(decision.type)}`}
                >
                  {t('type', { value: decision.type })}
                </span>
                <div className="flex items-center gap-2">
                  {!plan && getStatusIcon(decision.status)}
                  <span className="text-xs text-slate-300">
                    {plan ? t('advice') : t('status', { value: decision.status })}
                  </span>
                </div>
              </div>
              <p className="text-sm text-white font-medium">{text.action}</p>
              <p className="text-xs text-slate-300 mt-1">{text.reasoning}</p>
            </div>

            {/* Metadata */}
            <div className="grid grid-cols-2 gap-3">
              <div className="millos-well rounded-xl p-3">
                <div className="flex items-center gap-2 text-slate-300 mb-1">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="text-[0.6875rem] uppercase">
                    {plan ? t('adviceReceived') : t('timestamp')}
                  </span>
                </div>
                <p className="text-sm text-white font-mono tabular-nums">
                  {formatPlantStamp(decision.gameClock) ?? formatTime(decision.timestamp)}
                </p>
              </div>
              <div className="millos-well rounded-xl p-3">
                <div className="flex items-center gap-2 text-slate-300 mb-1">
                  <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="text-[0.6875rem] uppercase">{tAuthor('writtenBy')}</span>
                </div>
                <DecisionAuthorTag decision={decision} className="text-sm text-white" />
              </div>
            </div>

            {/* Impact */}
            <div className="bg-green-900/20 rounded-lg p-3 border border-green-500/20">
              <div className="flex items-center gap-2 text-green-400 mb-1">
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="text-[0.6875rem] uppercase tracking-wider">
                  {plan ? t('advice') : t('expectedImpact')}
                </span>
              </div>
              <p className="text-sm text-green-300">{text.impact}</p>
            </div>

            {/* Machine Context (if available) */}
            {decision.machineId && (
              <div className="millos-well rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-slate-300 mb-1">
                      <Factory className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="text-[0.6875rem] uppercase">
                        {plan ? t('focusMachine') : t('affectedMachine')}
                      </span>
                    </div>
                    <p className="text-sm text-cyan-400 font-mono">
                      {machineName || decision.machineId}
                    </p>
                  </div>
                  {machineName && (
                    <button
                      type="button"
                      data-testid="replay-focus-machine"
                      aria-label={t('inspectMachine', { machine: machineName })}
                      onClick={() => {
                        onClose();
                        if (decision.machineId) dispatchFocusMachine(decision.machineId);
                      }}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 text-xs font-medium text-cyan-200 transition-colors motion-reduce:transition-none hover:bg-cyan-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('inspectOnFloor')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {plan && (!input || !decision.provenance) && (
              <p className="text-xs text-slate-300">{t('readingsUnavailable')}</p>
            )}
            {decision.provenance && (!plan || input) && (
              <>
                <section
                  className="millos-card rounded-xl border-cyan-300/25 p-3.5"
                  aria-labelledby={`decision-evidence-${decision.id}`}
                >
                  <div className="mb-2 flex items-center gap-2 text-cyan-300">
                    <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                    <h3
                      id={`decision-evidence-${decision.id}`}
                      className="text-[0.6875rem] uppercase tracking-wider"
                    >
                      {plan ? t('originalReadings') : t('evidenceSnapshot')}
                    </h3>
                    {input && (
                      <span className="text-xs tabular-nums">
                        {formatPlantStamp(input.asOf) ?? formatTime(new Date(input.capturedAt))}
                      </span>
                    )}
                  </div>
                  <div
                    tabIndex={0}
                    className="overflow-x-auto overscroll-contain rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                  >
                    <table
                      className="w-full text-left text-[0.6875rem]"
                      aria-labelledby={`decision-evidence-${decision.id}`}
                    >
                      <thead className="text-slate-300">
                        <tr>
                          <th scope="col" className="pb-1 pr-2 font-medium">
                            {t('observation')}
                          </th>
                          <th scope="col" className="pb-1 pr-2 font-medium">
                            {t('value')}
                          </th>
                          <th scope="col" className="pb-1 font-medium">
                            {t('sourceAndQuality')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {decision.provenance.observations.map((observation, index) => (
                          <tr key={`${observation.label}-${index}`}>
                            <th scope="row" className="py-1.5 pr-2 font-normal text-slate-300">
                              {evidenceText(observation.label, locale)}
                            </th>
                            <td className="py-1.5 pr-2 font-mono tabular-nums text-white">
                              {/* Stored raw: a metric, or a machine status. */}
                              {typeof observation.value === 'number' &&
                              Number.isFinite(observation.value)
                                ? formatFixed(
                                    observation.value,
                                    Number.isInteger(observation.value) ? 0 : 1
                                  )
                                : t('observationText', { value: String(observation.value) })}
                              {observation.unit
                                ? ` ${t('observationUnit', { unit: observation.unit })}`
                                : ''}
                            </td>
                            <td className="py-1.5 text-slate-300">
                              {t('sourceQuality', {
                                source: observation.source,
                                quality: observation.quality,
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
            {decision.provenance && !plan && (
              <>
                <section className="rounded-lg bg-slate-800/30 p-3">
                  <h3 className="mb-2 text-[0.6875rem] uppercase tracking-wider text-slate-300">
                    {t('assumptions')}
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {decision.provenance.assumptions.map((assumption) => (
                      <li key={assumption} className="flex gap-2">
                        <span className="text-amber-400" aria-hidden="true">
                          •
                        </span>
                        <span>{evidenceText(assumption, locale)}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-lg bg-slate-800/30 p-3">
                  <h3 className="mb-2 text-[0.6875rem] uppercase tracking-wider text-slate-300">
                    {t('alternativesConsidered')}
                  </h3>
                  <div className="space-y-2">
                    {decision.provenance.alternatives.map((alternative) => (
                      <div key={`${alternative.action}-${alternative.tradeoff}`}>
                        <p className="text-xs font-medium text-slate-200">
                          {evidenceText(alternative.action, locale)}
                        </p>
                        <p className="text-[0.6875rem] text-slate-300">
                          {evidenceText(alternative.tradeoff, locale)}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-800/30 p-3">
                    <div className="mb-1 text-[0.6875rem] uppercase text-slate-300">
                      {t('affectedSystems')}
                    </div>
                    <p className="text-xs text-slate-200">
                      {decision.provenance.affectedSystems
                        .map((system) => evidenceText(system, locale))
                        .join(', ')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-800/30 p-3">
                    <div className="mb-1 text-[0.6875rem] uppercase text-slate-300">
                      {t('affectedEquipment')}
                    </div>
                    <p className="text-xs text-slate-200">
                      {decision.provenance.affectedEquipment
                        .map((equipment) => evidenceText(equipment, locale))
                        .join(', ')}
                    </p>
                  </div>
                </div>
              </>
            )}

            <section className="rounded-lg border border-slate-700/60 bg-slate-800/30 p-3">
              <h3 className="mb-2 text-[0.6875rem] uppercase tracking-wider text-slate-300">
                {t('decisionResponse')}
              </h3>
              {decision.response ? (
                <div className="space-y-1">
                  <p className={`text-xs font-medium ${capitalizeIn(locale)} text-slate-200`}>
                    {t('disposition', { value: decision.response.disposition })}
                  </p>
                  {text.note && <p className="text-[0.6875rem] text-slate-300">{text.note}</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  {plan
                    ? t('adviceOnly')
                    : decision.status === 'pending'
                      ? t('awaitingResponse')
                      : t('noControlResponse')}
                </p>
              )}
            </section>

            <section
              className={`rounded-lg border p-3 ${
                decision.measuredOutcome
                  ? 'border-emerald-500/20 bg-emerald-950/15'
                  : 'border-slate-700/60 bg-slate-800/30'
              }`}
            >
              <h3 className="mb-2 text-[0.6875rem] uppercase tracking-wider text-slate-300">
                {t('measuredOutcome')}
              </h3>
              {decision.measuredOutcome ? (
                <>
                  <p className="mb-2 text-xs text-emerald-200">
                    {outcomeSummaryText(
                      decision.measuredOutcome.summary,
                      locale,
                      decision.status === 'superseded' &&
                        decision.response?.disposition === 'deferred'
                        ? text.outcome
                        : undefined
                    )}
                  </p>
                  <dl className="grid grid-cols-2 gap-2">
                    {Object.entries(decision.measuredOutcome.measurements).map(([label, value]) => (
                      <div key={label} className="rounded bg-slate-950/35 p-2">
                        <dt className={`text-[0.6875rem] ${capitalizeIn(locale)} text-slate-300`}>
                          {t('measurementLabel', { key: label })}
                        </dt>
                        <dd className="font-mono tabular-nums text-[0.6875rem] text-slate-200">
                          {typeof value === 'number' && Number.isFinite(value)
                            ? formatFixed(value, Number.isInteger(value) ? 0 : 1)
                            : String(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className="text-xs text-slate-300">{t('noMeasuredResult')}</p>
              )}
            </section>
          </div>

          {/* Footer */}
          <div className="px-4 py-3 border-t border-slate-700/50 bg-slate-800/30">
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-11 py-2 px-4 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-400 rounded-lg text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {t('closeReplay')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
