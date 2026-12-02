import type {
  ImprovementId,
  ImprovementTerms,
  WorkplaceMission,
  WorkplaceState,
  ImprovementEpisode,
} from '../types/workplace';
import { campaignTotals, chairBreaksTie, formatKg, shiftResumable } from './workplaceCampaign';
import { displayAdviceText } from './workplaceAdvice';
import { formatFixed, translate } from '../i18n';
import { workplaceImprovementMessages as msg } from './workplaceImprovement.messages';

/**
 * Paid ordinary work only; no new individual duty, qualification or release authority.
 * 5.4 (D4): cooperating is never the slow option and grants no capacity bonus,
 * so after the briefing's own paid minutes every arrangement, and a stopped
 * one, runs the line at the plant's rate (1.0). Earlier saves were forecast at
 * the paces in LEGACY_HANDOFF_CAPACITY and still restore.
 */
export const HANDOFF_ARRANGEMENTS = [
  {
    id: 'briefing' as const,
    author: 'packing',
    get title() {
      return translate(msg, 'briefingTitle');
    },
    get detail() {
      return translate(msg, 'briefingDetail');
    },
    cost: 8,
    capacity: 1,
    briefingMinutes: 5,
  },
  {
    id: 'buffer' as const,
    author: 'maintenance',
    get title() {
      return translate(msg, 'bufferTitle');
    },
    get detail() {
      return translate(msg, 'bufferDetail');
    },
    cost: 32,
    capacity: 1,
    briefingMinutes: 0,
  },
];
/** The paces a handoff was forecast at before 5.4, by arrangement, and stopped. */
export const LEGACY_HANDOFF_CAPACITY = { briefing: 0.9, buffer: 1.02, stopped: 0.78 } as const;
/** A stopped arrangement runs ordinary work at the plant's rate. */
const STOPPED_CAPACITY = 1;
export const IMPROVEMENT_VERDICTS = ['adopt', 'amend', 'stop'] as const;
export const IMPROVEMENT_CHALLENGES = ['forecast', 'cost', 'qualification'] as const;
export const MAX_IMPROVEMENT_CYCLES = 8;
export const HANDOFF_EPISODES = [
  {
    id: 'late-truck' as const,
    get title() {
      return translate(msg, 'lateTruckTitle');
    },
    get premise() {
      return translate(msg, 'lateTruckPremise');
    },
    get recommendation() {
      return translate(msg, 'lateTruckRecommendation');
    },
  },
  {
    id: 'quality-hold' as const,
    get title() {
      return translate(msg, 'qualityHoldTitle');
    },
    get premise() {
      return translate(msg, 'qualityHoldPremise');
    },
    get recommendation() {
      return translate(msg, 'qualityHoldRecommendation');
    },
  },
  {
    id: 'tight-cash' as const,
    get title() {
      return translate(msg, 'tightCashTitle');
    },
    get premise() {
      return translate(msg, 'tightCashPremise');
    },
    get recommendation() {
      return translate(msg, 'tightCashRecommendation');
    },
  },
];
/**
 * Every answer a handoff episode has ever been given, so an old save's answer
 * restores and its receipt keeps its label.
 */
export const HANDOFF_EPISODE_ANSWERS = [
  {
    id: 'ordinary' as const,
    get label() {
      return translate(msg, 'choiceOrdinary');
    },
  },
  {
    id: 'smaller-delivery' as const,
    get label() {
      return translate(msg, 'choiceSmallerDelivery');
    },
  },
  {
    id: 'defer' as const,
    get label() {
      return translate(msg, 'choiceDefer');
    },
  },
  {
    id: 'decline' as const,
    get label() {
      return translate(msg, 'choiceDecline');
    },
  },
];
/**
 * 5.9: the answers offered are the ones with an effect the engine has. Keep
 * qualified ordinary work runs the trial as proposed, bought; defer runs the
 * shift as ordinary paid work and buys nothing. "Discuss a smaller delivery"
 * and "Decline extra duty" changed nothing: a conversation cannot renegotiate
 * an order, and a handoff trial asks no one for extra duty (its plan is
 * steady). They are no longer offered.
 */
export const HANDOFF_EPISODE_CHOICES = HANDOFF_EPISODE_ANSWERS.filter(
  (c) => c.id === 'ordinary' || c.id === 'defer'
);

/** Scenario choices retain public learning only, without changing physical or financial facts. */
export function validImprovementEpisode(input: unknown): ImprovementEpisode | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const e = input as ImprovementEpisode;
  if (
    Object.keys(e).sort().join(',') !== 'actorId,choice,id' ||
    !HANDOFF_EPISODES.some((item) => item.id === e.id) ||
    (e.actorId !== null &&
      !['packing', 'quality', 'maintenance', 'coordinator'].includes(e.actorId)) ||
    (e.choice !== null && !HANDOFF_EPISODE_ANSWERS.some((item) => item.id === e.choice)) ||
    (e.choice === null) !== (e.actorId === null)
  )
    return undefined;
  return { id: e.id, actorId: e.actorId, choice: e.choice };
}

export function improvementEpisodeOutcome(s: WorkplaceState, releasedKg: number | null = null) {
  const e = s.improvement?.episode;
  if (!e?.choice) return null;
  if (e.choice === 'decline') return translate(msg, 'outcomeDecline');
  if (e.choice === 'defer') return translate(msg, 'outcomeDefer');
  if (e.id === 'quality-hold') return translate(msg, 'outcomeQualityHold');
  if (e.id === 'tight-cash') return translate(msg, 'outcomeTightCash');
  if (e.choice === 'smaller-delivery') {
    const remaining =
      s.improvement?.mission &&
      Number.isFinite(s.improvement.mission.originalTargetKg) &&
      Number.isFinite(s.improvement.mission.creditedKg)
        ? Math.max(0, s.improvement.mission.originalTargetKg - s.improvement.mission.creditedKg)
        : null;
    return remaining !== null && releasedKg !== null && Number.isFinite(releasedKg)
      ? translate(msg, 'outcomeSmallerKnown', {
          kg: formatKg(Math.min(remaining / 2, Math.max(0, releasedKg))),
        })
      : translate(msg, 'outcomeSmallerUnknown');
  }
  return translate(msg, 'outcomeOrdinary');
}

/** A public account of conduct, never a numerical relationship or wellbeing score. */
export function improvementConduct(s: WorkplaceState) {
  const declined = [
    ...new Set(
      s.events
        .filter((e) => e.kind === 'ballot' && e.detail.startsWith('Plan declined'))
        .map((e) => e.actorId)
    ),
  ];
  return {
    challenges: s.improvement?.challenges.length ?? 0,
    adviceChanges: s.events.filter((e) => e.kind === 'improvement-advice-changed').length,
    declined,
    stopped: s.events.some((e) => ['improvement-stopped', 'withdrawn', 'stopped'].includes(e.kind)),
    roles: s.members.map((m) => ({
      id: m.id,
      role: m.role,
      earnedPay: m.earnedPay,
      restMinutes: m.restMinutes,
      extraMinutes: m.extraMinutes,
      compensationPaid: m.compensationPaid,
      recoveryMinutes: m.recoveryMinutes,
      recoveryOwedMinutes: m.recoveryOwedMinutes,
    })),
    openObjections: s.objections.filter((o) => o.status === 'open'),
    receipts: s.events.filter(
      (e) =>
        e.kind.startsWith('improvement-') ||
        ['ballot', 'withdrawn', 'objection', 'objection-resolved'].includes(e.kind)
    ),
  };
}
export const workplaceMission = (s: WorkplaceState): WorkplaceMission | undefined =>
  s.campaign?.mission ?? s.improvement?.mission;
export const improvementArrangement = (s: WorkplaceState) =>
  HANDOFF_ARRANGEMENTS.find((a) => a.id === s.improvement?.proposalId);
export function improvementTerms(s: WorkplaceState): ImprovementTerms {
  const i = s.improvement;
  if (!i) return freshImprovementTerms();
  return {
    proposalId: i.proposalId,
    proposerId: i.proposerId,
    challenges: structuredClone(i.challenges),
    acknowledged: i.acknowledged,
    forecastKg: i.forecastKg,
    funded: i.funded,
    stopped: i.stopped,
    reviewAcknowledged: i.reviewAcknowledged,
    ballots: { ...i.ballots },
    verdict: i.verdict,
    ...(i.advice ? { advice: structuredClone(i.advice) } : {}),
    ...(i.episode ? { episode: { ...i.episode } } : {}),
  };
}
export const freshImprovementTerms = (): ImprovementTerms => ({
  proposalId: null,
  proposerId: null,
  challenges: [],
  acknowledged: false,
  forecastKg: null,
  funded: false,
  stopped: false,
  reviewAcknowledged: false,
  ballots: {},
  verdict: null,
});
/**
 * 5.9: an adopted arrangement outlives its cycle. It stays in place, bought
 * once, until a later cycle that ran it ends with another verdict; trying the
 * other arrangement meanwhile does not undo it. Returns the arrangement now
 * proposed if it is in place, else the most recently adopted one still in place.
 */
export function retainedArrangements(s: WorkplaceState, withCurrent = false): ImprovementId[] {
  const latest = new Map<ImprovementId, string | null>();
  // Adopted in an experiment since closed (kept on the workplace itself).
  for (const id of s.arrangementsInPlace ?? []) latest.set(id, 'adopt');
  for (const h of s.improvement?.history ?? [])
    if (h.proposalId) latest.set(h.proposalId, h.verdict);
  const i = s.improvement;
  if (withCurrent && i?.proposalId && i.verdict) latest.set(i.proposalId, i.verdict);
  return [...latest].filter(([, verdict]) => verdict === 'adopt').map(([id]) => id);
}
/** A known, unique list of arrangements in place, as saved; anything else is dropped. */
export function validArrangementsInPlace(input: unknown): ImprovementId[] | undefined {
  if (
    !Array.isArray(input) ||
    input.some((id) => !HANDOFF_ARRANGEMENTS.some((a) => a.id === id)) ||
    new Set(input).size !== input.length
  )
    return undefined;
  return [...(input as ImprovementId[])].sort();
}
export function retainedImprovement(s: WorkplaceState): ImprovementId | null {
  const retained = retainedArrangements(s);
  const proposed = s.improvement?.proposalId ?? null;
  if (proposed && retained.includes(proposed)) return proposed;
  const adopted = [...(s.improvement?.history ?? [])]
    .reverse()
    .find((h) => h.verdict === 'adopt' && h.proposalId && retained.includes(h.proposalId));
  return adopted?.proposalId ?? retained[0] ?? null;
}
/** `legacy` prices as an earlier build did (only the last cycle's adoption was free). */
export function improvementCost(s: WorkplaceState, legacy = false): number {
  const a = improvementArrangement(s);
  if (!a || (s.improvement?.stopped && !s.improvement.funded)) return 0;
  const previous = s.improvement?.history.at(-1);
  const retained = legacy
    ? previous?.verdict === 'adopt' && previous.proposalId === a.id
    : retainedArrangements(s).includes(a.id);
  return retained ? 0 : a.cost;
}
/** Sampled by the existing unified physical tick, never a shipment generator. */
export function improvementCapacity(s: WorkplaceState, minute = s.minute): number | null {
  if (!s.improvement || s.phase !== 'active' || s.mode !== 'game') return null;
  const a = improvementArrangement(s);
  if (!a || s.improvement.stopped) return STOPPED_CAPACITY;
  return minute < a.briefingMinutes ? 0 : a.capacity;
}
/** `legacy` gives the forecast an earlier build froze, so its saves still restore. */
export function improvementForecast(s: WorkplaceState, legacy = false) {
  const a = improvementArrangement(s);
  const supply = 430 + (((Math.imul(s.seed, 1664525) + 1013904223) >>> 0) % 281);
  const pace = a ? (legacy ? LEGACY_HANDOFF_CAPACITY[a.id] : a.capacity) : STOPPED_CAPACITY;
  const stoppedPace = legacy ? LEGACY_HANDOFF_CAPACITY.stopped : STOPPED_CAPACITY;
  const nominal =
    a && !s.improvement?.stopped
      ? Math.min(600, supply, (90 - a.briefingMinutes) * pace * 8)
      : Math.min(600, supply, 90 * stoppedPace * 8);
  const previous = s.improvement?.history.at(-1);
  // A bounded correction to a teaching forecast, derived from the last actual
  // shift. It never fabricates an outcome or claims a causal improvement.
  const prevShipped =
    previous && Number.isFinite(previous.snapshot.shippedKg) ? previous.snapshot.shippedKg : null;
  const prevForecast =
    previous && Number.isFinite(previous.forecastKg ?? nominal)
      ? (previous.forecastKg ?? nominal)
      : nominal;
  const adjustment =
    prevShipped !== null && s.mode === 'game'
      ? Math.max(-100, Math.min(100, prevShipped - prevForecast)) * 0.25
      : 0;
  const safeForecast =
    typeof s.improvement?.forecastKg === 'number' && Number.isFinite(s.improvement.forecastKg)
      ? s.improvement.forecastKg
      : null;
  return {
    kg: safeForecast ?? Math.max(0, nominal + adjustment),
    adjustment,
    uncertainty: 'Supply, quality holds and truck timing can dominate this illustrative forecast.',
  };
}
export function improvementReviewWinner(s: WorkplaceState) {
  const i = s.improvement;
  const ballotOf = (id: string) =>
    i && Object.prototype.hasOwnProperty.call(i.ballots, id) ? i.ballots[id] : undefined;
  if (!i || s.members.some((m) => !ballotOf(m.id))) return null;
  if (s.governance === 'consultative') return ballotOf('coordinator') ?? null;
  const threshold = s.governance === 'team-consent' ? s.members.length : 3;
  return (
    IMPROVEMENT_VERDICTS.find(
      (v) => s.members.filter((m) => ballotOf(m.id) === v).length >= threshold
    ) ??
    // 5.9: under member governance the elected chair breaks a two-two tie.
    chairBreaksTie(s, i.ballots)
  );
}
export function improvementObligations(s: WorkplaceState): string[] {
  const reasons: string[] = [];
  if (s.members.some((m) => m.recoveryOwedMinutes > 0))
    reasons.push(translate(msg, 'obligationRecovery'));
  if (s.objections.some((o) => o.status === 'open'))
    reasons.push(translate(msg, 'obligationObjections'));
  if (
    s.finance.wageReserve > 0 ||
    s.finance.compensationReserve > 0 ||
    s.activeCoverMemberId ||
    s.coverRemainingMinutes > 0
  )
    reasons.push(translate(msg, 'obligationSettle'));
  return reasons;
}
/**
 * The handoff experiment holds the plant clock while it is being decided: its
 * adviser forecast is frozen on the current plant inputs. The trial itself
 * runs, owed recovery runs on an explicit resume, and a verdict releases it.
 * Working if the clock is held exactly when the tick grants a handoff no time.
 */
export function handoffHoldsClock(s: WorkplaceState): boolean {
  const i = s.improvement;
  return (
    s.mode === 'game' &&
    !!i &&
    (s.phase === 'deliberating' ||
      (s.phase === 'review' && !i.verdict && !s.members.some((m) => m.recoveryOwedMinutes > 0)))
  );
}
/**
 * Whether the cooperative agreement owns the HUD guidance slot (companion)
 * instead of the daily production target. A review that owes nothing, and is
 * not an undecided handoff, hands the slot back.
 * Working if a finished season no longer hides the daily target for good.
 */
export function workplaceOwnsGuidance(s: WorkplaceState): boolean {
  if (s.mode !== 'game' || s.phase === 'idle') return false;
  if (s.phase !== 'review') return true;
  return improvementObligations(s).length > 0 || (!!s.improvement && !s.improvement.verdict);
}
export function improvementSummary(s: WorkplaceState) {
  const i = s.improvement;
  if (!i) return null;
  const origin = campaignTotals(i.origin);
  const records = [...i.history.map((h) => h.snapshot), s];
  const safeNum = (v: number) => (Number.isFinite(v) ? v : 0);
  return {
    cycle: i.history.length + 1,
    ...improvementTerms(s),
    arrangement: improvementArrangement(s)?.title ?? null,
    forecast: improvementForecast(s),
    actualKg: s.shippedKg,
    cost: improvementCost(s),
    retained: retainedImprovement(s),
    mission: i.mission ? structuredClone(i.mission) : null,
    remainingKg: i.mission
      ? Math.max(0, safeNum(i.mission.originalTargetKg) - safeNum(i.mission.creditedKg))
      : null,
    lifetimeWages:
      origin.members.reduce((n, m) => n + safeNum(m.earnedPay), 0) +
      records.reduce(
        (n, r) => n + safeNum(r.finance.wagesPaid) + safeNum(r.finance.distributed),
        0
      ),
    lifetimeCompensation:
      origin.members.reduce((n, m) => n + safeNum(m.compensationPaid), 0) +
      records.reduce((n, r) => n + safeNum(r.finance.compensationPaid), 0),
    lifetimeRecoveryMinutes:
      origin.members.reduce((n, m) => n + safeNum(m.recoveryMinutes), 0) +
      records.reduce(
        (n, r) => n + r.members.reduce((sum, m) => sum + safeNum(m.recoveryMinutes), 0),
        0
      ),
    currentRecoveryOwedMinutes: s.members.reduce((n, m) => n + safeNum(m.recoveryOwedMinutes), 0),
    history: i.history.map((h, n) => ({
      cycle: n + 1,
      proposalId: h.proposalId,
      verdict: h.verdict,
      shippedKg: h.snapshot.shippedKg,
      closingCash: h.snapshot.finance.cash,
      wages: h.snapshot.finance.wagesPaid,
      spend: h.snapshot.finance.improvementSpend,
    })),
    next:
      s.phase === 'deliberating'
        ? !i.proposalId
          ? translate(msg, 'nextChooseProposal')
          : !i.acknowledged
            ? translate(msg, 'nextChallenge')
            : translate(msg, 'nextConfirm')
        : s.phase === 'active'
          ? translate(msg, 'nextWatch')
          : shiftResumable(s)
            ? translate(msg, 'nextResume')
            : !i.reviewAcknowledged
              ? translate(msg, 'nextHearComparison')
              : !i.verdict
                ? translate(msg, 'nextVerdicts')
                : translate(
                    msg,
                    i.history.length + 1 >= MAX_IMPROVEMENT_CYCLES
                      ? 'nextCloseExperiment'
                      : 'nextOpenShift'
                  ),
  };
}

/** Public review prompts, never a score, causal verdict or new permission.
 * Working if the finished horizon and evidence gaps stay visible without changing state.
 */
export function improvementLearningReview(s: WorkplaceState) {
  if (!s.improvement || s.phase !== 'review') return null;
  const summary = improvementSummary(s);
  if (!summary) return null;
  const mission = workplaceMission(s);
  const open = s.objections.filter((o) => o.status === 'open');
  const early = s.minute < 90;
  const evidence = [
    translate(msg, 'evidenceHorizon', {
      prefix: translate(msg, early ? 'evidenceEndedAfter' : 'evidenceCompleted'),
      minute: formatFixed(s.minute, 1),
      status: translate(msg, s.improvement.stopped ? 'evidenceStopped' : 'evidenceAvailable'),
    }),
    s.mode === 'game'
      ? translate(msg, 'evidenceDispatch', {
          // Grouped like the delivery lines beside this review (formatKg).
          kg: formatKg(s.shippedKg, 1),
          receipts: mission
            ? translate(msg, 'evidenceReceipts', {
                credited: formatKg(mission.creditedKg, 1),
                owed: formatKg(Math.max(0, mission.originalTargetKg - mission.creditedKg), 1),
                evidence: mission.evidence,
              })
            : translate(msg, 'evidenceTeachingCounter'),
        })
      : translate(msg, 'evidenceWorkshop'),
  ];
  const advice = s.improvement.advice;
  evidence.push(
    advice
      ? advice.reasonToAbstain
        ? // Frozen sentences, shown in the language chosen now (as beside it).
          translate(msg, 'evidenceAbstained', {
            reason: displayAdviceText(advice.reasonToAbstain),
          })
        : translate(msg, 'evidenceBound', { kg: formatKg(advice.dispatchUpperKg, 1) })
      : translate(msg, 'evidenceNoForecast')
  );
  const focus = open.length
    ? 'remedy'
    : summary.currentRecoveryOwedMinutes > 0
      ? 'recovery'
      : mission && mission.evidence !== 'current'
        ? 'evidence'
        : early || s.improvement.stopped
          ? 'trial'
          : summary.remainingKg !== null && summary.remainingKg > 0
            ? 'delivery'
            : 'comparison';
  const questions = {
    remedy: translate(msg, 'questionRemedy', {
      count: formatFixed(open.length, 0),
      n: open.length,
    }),
    recovery: translate(msg, 'questionRecovery', {
      minutes: formatFixed(summary.currentRecoveryOwedMinutes, 1),
    }),
    evidence: translate(msg, 'questionEvidence'),
    trial: translate(msg, 'questionTrial'),
    delivery: translate(msg, 'questionDelivery'),
    comparison: translate(msg, 'questionComparison'),
  };
  // D14: the evidence's first line says whether the trial ran its 90 minutes;
  // the caveat that followed it is cut.
  return { evidence, focus, question: questions[focus] };
}
