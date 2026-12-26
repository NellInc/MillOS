import { formatGrouped } from '../../i18n';
import { getEras, getImprovements } from '../../chronicle/plans';
import { getForecasts } from '../../chronicle/forecasts';
import { getEventDeck } from '../../chronicle/eventDeck';
import { getFronts } from '../../chronicle/longNight';
import { planLinks } from '../../chronicle/planLinks';
import { getCropYears } from '../../chronicle/cropYears';
import { localizedTraitLabel } from '../../chronicle/contractors';
import { useT, createTranslator, getLocale } from '../../i18n';
import { messages } from './PlansTab.messages';
import { useShallow } from 'zustand/react/shallow';
import { BookOpen, HardHat } from 'lucide-react';
import { dispatchOpenDatalinks } from '../../utils/millosNavigation';

import {
  canAfford,
  installBlockReason,
  installPrice,
  installShifts,
  knowHowOf,
  type ChronicleState,
} from '../../chronicle/engine';
import { planAvailability } from '../../chronicle/plans';
import type { ImprovementDefinition, ModifierValues } from '../../chronicle/types';

import { PlanBuyer } from '../ui-new/onboarding/MillBook';
import { useChronicleStore } from '../../stores/chronicleStore';
import {
  BUTTON,
  CHIP,
  CostTag,
  FundAmount,
  HeldReason,
  plural,
  Section,
  useStoppedReason,
} from './shared';
import { useId } from 'react';

export function effectSummary(plan: ImprovementDefinition): string {
  const t = createTranslator(messages, getLocale());
  const parts: string[] = [];
  const e: ModifierValues = plan.effect;
  if (e.production) parts.push(t('p12', { value: formatGrouped(e.production) }));
  if (e.energy) parts.push(t('p13', { value: formatGrouped(e.energy) }));
  if (e.wear) parts.push(t('p14', { value: formatGrouped(e.wear) }));
  if (e.qualityPenalty) parts.push(t('p15', { value: formatGrouped(-e.qualityPenalty) }));
  if (e.upkeep) parts.push(t('p16', { value: formatGrouped(e.upkeep) }));
  // Relief comes off the forecast's chance in points, as the forecast card counts it.
  const forecasts = getForecasts();
  for (const [kind, relief] of Object.entries(plan.forecastRelief ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(forecasts, kind)) continue;
    parts.push(
      t('p17', {
        forecast: forecasts[kind as keyof typeof forecasts].title.toLowerCase(),
        relief: formatGrouped(Math.round((relief ?? 0) * 100)),
      })
    );
  }
  const crops = getCropYears();
  for (const kind of plan.cropRelief ?? []) {
    if (!Object.prototype.hasOwnProperty.call(crops, kind)) continue;
    const left = crops[kind].treatedPenalty;
    parts.push(
      left > 0
        ? t('p18', { crop: crops[kind].label.toLowerCase(), value: formatGrouped(left) })
        : t('p19', { crop: crops[kind].label.toLowerCase() })
    );
  }
  if (plan.knowHowPerShift) parts.push(t('p20', { value: formatGrouped(plan.knowHowPerShift) }));
  parts.push(plan.upkeep > 0 ? t('p21', { value: formatGrouped(plan.upkeep) }) : t('noUpkeep'));
  return parts.join(', ');
}

/**
 * What else a plan counts towards. A sandbox has no long night and draws no
 * events. The contracts a plan opens are `PlanBuyer`'s line on the same card.
 */
export function linkSummary(plan: ImprovementDefinition, sandbox: boolean): string {
  const t = createTranslator(messages, getLocale());
  const links = planLinks(plan.id);
  let text = '';
  if (!sandbox) {
    if (links.front) text += t('preparesNight', { front: getFronts()[links.front].subject });
    const answered = new Set(links.answers.map((answer) => answer.eventId));
    for (const event of answered.size ? getEventDeck() : [])
      if (answered.has(event.id)) text += t('answersEvent', { event: event.title });
  }
  if (links.plans.length)
    text += t('opensPlans', {
      plans: getImprovements()
        .filter((other) => links.plans.includes(other.id))
        .map((other) => other.label)
        .join(', '),
    });
  return text;
}

const PLAN_SCIENCE_GUIDE: Readonly<Record<string, string>> = {
  'moisture-meters': 'milling-cleaning-tempering',
  'grain-dryer': 'milling-cleaning-tempering',
  'blending-bins': 'milling-baker-needs',
  'aspiration-upgrade': 'milling-dust-explosions',
  'sifter-retrofit': 'milling-purifiers',
  'roll-regrinding-shop': 'milling-break-reduction',
  'vibration-monitoring': 'predictive-maintenance',
  'spare-parts-store': 'predictive-maintenance',
};

export function PlansTab({ state }: { state: ChronicleState }) {
  const t = useT(messages);
  const actions = useChronicleStore(
    useShallow((s) => ({ plan: s.plan, install: s.install, cancel: s.cancel, hire: s.hire }))
  );
  const installing = state.improvements.some((p) => p.phase === 'installing');
  // An ended chronicle takes no more plans or contractors; the engine refuses them.
  const active = state.status === 'active';
  const stopped = useStoppedReason();
  const heldId = useId();
  return (
    <div className="space-y-3">
      {!active && <HeldReason id={heldId}>{stopped}</HeldReason>}
      <Section
        title={t('m7')}
        action={
          <span className={CHIP}>
            <HardHat className="h-3.5 w-3.5" aria-hidden="true" />
            {state.contractor?.name ?? t('m0')}
          </span>
        }
      >
        {state.contractor && (
          <ul className="text-xs">
            <li className="text-emerald-300">{localizedTraitLabel(state.contractor.strength)}</li>
            <li className="text-rose-300">{localizedTraitLabel(state.contractor.weakness)}</li>
          </ul>
        )}
        {installing && (
          <p id={`${heldId}-installing`} role="status" className="text-[0.6875rem] text-amber-200">
            {t('m1')}
          </p>
        )}
        <div className="grid gap-2">
          {state.contractorOffers
            .filter((offer) => offer.id !== state.contractor?.id)
            .map((offer) => (
              <div key={offer.id} className="rounded-lg border border-slate-700 p-2">
                <div className="font-medium text-white">{offer.name}</div>
                <ul className="text-xs">
                  <li className="text-emerald-300">{localizedTraitLabel(offer.strength)}</li>
                  <li className="text-rose-300">{localizedTraitLabel(offer.weakness)}</li>
                </ul>
                <button
                  type="button"
                  className={`${BUTTON} mt-2`}
                  disabled={!active || installing || !canAfford(state, { fund: offer.retainer })}
                  aria-describedby={
                    !active ? heldId : installing ? `${heldId}-installing` : undefined
                  }
                  onClick={() => actions.hire(offer.id)}
                >
                  {t('m3')}
                  <CostTag state={state} cost={{ fund: offer.retainer }} />
                </button>
              </div>
            ))}
        </div>
      </Section>

      {getEras().map((era) => {
        const plans = getImprovements().filter((plan) => plan.column === era.order);
        if (!plans.length) return null;
        return (
          <Section key={era.id} title={era.label}>
            {plans.map((plan) => {
              const availability = planAvailability(plan, state.era, state.improvements);
              const progress = state.improvements.find((p) => p.id === plan.id);
              const block =
                availability === 'planned' ? localizedInstallBlockReason(state, plan.id) : null;
              return (
                <article
                  key={plan.id}
                  aria-label={plan.label}
                  className={`rounded-lg border p-2 ${
                    availability === 'installed'
                      ? 'border-emerald-400/40'
                      : availability.startsWith('locked')
                        ? 'border-slate-800 opacity-60'
                        : 'border-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-medium text-white">
                      {plan.label}
                      <span className="font-normal text-slate-300">
                        : {effectSummary(plan)}
                        {linkSummary(plan, state.charter?.mode === 'sandbox')}
                      </span>
                    </h4>
                    <span className="text-[0.6875rem] tabular-nums text-slate-300">
                      {availability === 'installed'
                        ? t('m8')
                        : availability === 'installing' && progress?.completesShift !== null
                          ? t('p10', {
                              shifts: plural(
                                Math.max(0, (progress?.completesShift ?? 0) - state.shift),
                                'shift'
                              ),
                            })
                          : availability === 'planned'
                            ? t('m9')
                            : availability === 'locked_era'
                              ? era.label
                              : availability === 'locked_requires'
                                ? t('p11', {
                                    plans: plan.requires
                                      .map(
                                        (r) => getImprovements().find((p) => p.id === r)?.label ?? r
                                      )
                                      .join(', '),
                                  })
                                : ''}
                    </span>
                  </div>
                  <PlanBuyer id={plan.id} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {availability === 'available' && (
                      <button
                        type="button"
                        className={BUTTON}
                        disabled={!active || knowHowOf(state) < plan.planCost}
                        aria-describedby={active ? undefined : heldId}
                        onClick={() => actions.plan(plan.id)}
                      >
                        {t('m4')}
                        <CostTag state={state} cost={{ knowHow: plan.planCost }} />
                      </button>
                    )}
                    {availability === 'planned' && (
                      <button
                        type="button"
                        className={BUTTON}
                        disabled={block !== null}
                        aria-describedby={block !== null ? `${heldId}-${plan.id}` : undefined}
                        onClick={() => actions.install(plan.id)}
                      >
                        {t('m5')} {plural(installShifts(state, plan.id), 'shift')}
                        <span className="ml-2">
                          <FundAmount value={installPrice(state, plan.id)} />
                        </span>
                      </button>
                    )}
                    {availability === 'installing' && (
                      <button
                        type="button"
                        className={BUTTON}
                        onClick={() => actions.cancel(plan.id)}
                      >
                        {t('m6')}
                      </button>
                    )}
                    {Object.prototype.hasOwnProperty.call(PLAN_SCIENCE_GUIDE, plan.id) && (
                      <button
                        type="button"
                        aria-label={t('readGuideAria', { plan: plan.label })}
                        onClick={() => dispatchOpenDatalinks(PLAN_SCIENCE_GUIDE[plan.id])}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-950/30 px-3 text-xs font-medium text-cyan-200 transition-colors motion-reduce:transition-none hover:bg-cyan-900/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('readGuide')}
                      </button>
                    )}
                  </div>
                  {block && availability === 'planned' && (
                    <p
                      id={`${heldId}-${plan.id}`}
                      role="status"
                      className="mt-1 text-[0.6875rem] text-amber-200"
                    >
                      {block}
                    </p>
                  )}
                </article>
              );
            })}
          </Section>
        );
      })}
    </div>
  );
}

function localizedInstallBlockReason(state: ChronicleState, id: string): string | null {
  const t = createTranslator(messages, getLocale());
  const reason = installBlockReason(state, id);
  if (reason === null) return null;
  const fixed: Record<string, string> = {
    'Plan it first.': t('x22'),
    'Installing.': t('x23'),
    'Installed.': t('x24'),
    'The in-house crew is busy.': t('x25'),
    'Too late to finish before the chronicle ends.': t('x26'),
    'Not enough fund.': t('x27'),
  };
  if (Object.prototype.hasOwnProperty.call(fixed, reason)) return fixed[reason];
  if (state.contractor && reason === state.contractor.name + ' is busy.')
    return t('x28', { name: state.contractor.name });
  const plan = getImprovements().find((p) => p.id === id);
  if (plan && reason.startsWith('Needs ')) {
    const missing = plan.requires.filter(
      (r) => !state.improvements.some((p) => p.id === r && p.phase === 'installed')
    );
    return t('x29', {
      plans: missing.map((r) => getImprovements().find((p) => p.id === r)?.label ?? r).join(', '),
    });
  }
  return reason;
}
