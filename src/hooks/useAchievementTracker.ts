/**
 * Achievement Tracker Hook
 *
 * Bridges live simulation stores to the achievements store. Subscribes to
 * production, equipment-safety, drill and decision state and drives
 * useAchievementsStore progress/unlocks for:
 *
 * - first-bag / century / thousand  (productionStore.totalBagsProduced, since the last Reset)
 * - zero-incidents                  (24 game hours without a blocked-route stop or near miss)
 * - full-capacity                   (the line rate held while every machine runs clear)
 * - safety-first                    (an egress verification drill completes)
 * - maintenance-master              (a service the operator's log entry says they asked for,
 *                                   finished on a machine with no active breakdown)
 * - first-preference / boundary-setter / collaborative-spirit
 *                                   (answers recorded against AI decisions)
 * - vote-participant                (decisions deferred for another look)
 * - first-on-time-delivery / first-a-shift / first-programme / first-challenge
 *                                   (operationsCampaignStore: an order fulfilled by its
 *                                   due time, an A report, a programme accepted, a
 *                                   recovery challenge completed)
 * - first-early-programme           (one the operator took early, every order open then on time)
 * - first-contract-met              (the book: a buyer's capacity agreement settled as met)
 * - first-hold-resolved             (qcLabStore: a contamination alert the operator settled)
 * - first-season                    (workplaceStore: a season reaches its final review)
 * - charter-signed                  (chronicleStore: a charter signed)
 * - first-hand-delivery             (handDelivery: a pallet set down from the cab)
 * - first-meadow-shift              (walkShift: home again from a shift on foot)
 * - first-drill-prediction          (drillHistory: a drill found the named route blocked)
 *
 * Achievements with no live signal carry `tracked: false` and are hidden by
 * the panel rather than shown as unreachable goals.
 *
 * Also watches the achievements store itself and fires a success toast +
 * celebration whenever a person's achievement unlocks. The mill's own record
 * (category 'record': bags, the first A shift) is earned with nobody touching
 * anything, "Century" 42 seconds in, so it is filed in the panel and
 * interrupts nobody.
 *
 * Tracking is reference-counted: every mount shares one set of subscriptions,
 * so mounting the tracker in more than one place never doubles a toast or a
 * progress increment.
 */

import { useEffect } from 'react';
import { onPlantRollback } from '../systems/plantStep';
import {
  awaitedOf,
  BAG_ACHIEVEMENT_IDS,
  setAwaited,
  useAchievementsStore,
} from '../stores/achievementsStore';
import { useProductionStore } from '../stores/productionStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useSafetyStore } from '../stores/safetyStore';
import { useBreakdownStore } from '../stores/breakdownStore';
import { useUIStore } from '../stores/uiStore';
import {
  programmeOfOrder,
  useOperationsCampaignStore,
  type CampaignLogEntry,
  type CustomerOrder,
} from '../stores/operationsCampaignStore';
import { OPERATOR_CONTROL_SOURCE, useQCLabStore } from '../stores/qcLabStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { KNOWLEDGE_ENTRIES, useKnowledgeStore } from '../stores/knowledgeStore';
import { useHandDeliveries } from '../stores/handDelivery';
import { useWalkShift } from '../stores/walkShift';
import { predictedBlockFound } from '../systems/drillHistory';
import { capacityBooking } from '../simulation/capacityProposal';
import { result as contractResult, type Book, type Booking } from '../simulation/millTerms';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import type { AIDecision } from '../types';
import type { WorkplaceState } from '../types/workplace';
import { translate } from '../i18n';
import { achievementTrackerMessages } from './useAchievementTracker.messages';
import { registerAlertCatalog } from '../i18n/alertCopy';

const ACHIEVEMENT_ALERT_CATALOG = 'achievementTracker';
registerAlertCatalog(ACHIEVEMENT_ALERT_CATALOG, achievementTrackerMessages);

/**
 * Campaign state that moved backwards, or jumped further than a tick ever
 * moves the plant clock, was replaced (a reset, a checkpoint restore or its
 * rollback), and is not an event.
 */
const MAX_EVENT_STEP_MINUTES = 60;
/** The shift review's on-time rule (describeOrderOutcome). */
const ON_TIME_EPSILON_MINUTES = 1e-6;

/**
 * The entries `next` appended after the newest entry of `previous`, by id.
 * A list that no longer holds that entry was replaced rather than appended to,
 * and yields nothing. Read by id, never by length: these lists are capped.
 */
const appendedSince = <T extends { id: string }>(
  previous: readonly T[],
  next: readonly T[]
): readonly T[] => {
  if (next === previous) return [];
  const last = previous.at(-1);
  if (!last) return next;
  const at = next.findIndex((entry) => entry.id === last.id);
  return at < 0 ? [] : next.slice(at + 1);
};

/** A season's final review: its third shift has ended (the archive's own test). */
const atFinalReview = (workplace: WorkplaceState): boolean =>
  workplace.mode === 'game' &&
  workplace.phase === 'review' &&
  workplace.campaign?.shift === 2 &&
  workplace.campaign.history.length === 2;

type CampaignState = ReturnType<typeof useOperationsCampaignStore.getState>;

const orderOpen = (order: CustomerOrder): boolean =>
  order.status !== 'fulfilled' && order.status !== 'cancelled';
const deliveredOnTime = (order: CustomerOrder): boolean =>
  order.status === 'fulfilled' &&
  order.completedAtMinute !== null &&
  order.completedAtMinute <= order.dueAtMinute + ON_TIME_EPSILON_MINUTES;

/** The player's own acceptance only: the partner (logged as the controller) and an agent also take programmes. */
const operatorTookProgramme = (entry: CampaignLogEntry): boolean =>
  entry.wording?.key === 'logProgrammeAccepted' && entry.actor === 'operator';

/** The unit an operator's service entry names, or null (recordOperatorAction). */
const operatorServicedUnit = (entry: CampaignLogEntry): string | null =>
  entry.actor === 'operator' &&
  entry.wording?.key === 'operatorAction' &&
  (entry.wording.action.kind === 'maintenance' || entry.wording.action.kind === 'maintenanceBooked')
    ? entry.wording.action.machine
    : null;

/**
 * True when the partner or an agent signed this contract from its card. One
 * signed in the contracts book carries no such record: the player signed it.
 */
const signedByAnother = (booking: Booking): boolean =>
  usePartnerProposalStore
    .getState()
    .proposals.some(
      (proposal) =>
        proposal.kind === 'capacity' &&
        proposal.resolution?.optionId === 'sign-contract' &&
        proposal.resolution.decidedBy !== 'operator' &&
        capacityBooking(proposal as PartnerProposal<'capacity'>, [booking]) !== null
    );

/**
 * True when the capacity agreement running before this update settled in it, was
 * met, and was the player's own signature.
 */
const contractMet = (state: CampaignState, previous: CampaignState): boolean => {
  const was = previous.shiftMetrics.book?.active;
  if (!was) return false;
  const settled = (book: Book | undefined) =>
    book?.closed.find((booking) => booking.buyer === was.buyer && booking.start === was.start);
  // One that settles as its shift closes is already in that shift's report.
  const booking =
    settled(state.shiftMetrics.book) ??
    appendedSince(previous.reports, state.reports)
      .map((report) => settled(report.metrics.book))
      .find(Boolean);
  return !!booking && contractResult(booking) > 0 && !signedByAnother(booking);
};

/**
 * True when the player settled this hold: a release or recall pressed in
 * Quality, or their own answer to the supplier's notice, whose recall the
 * plant's controller then carries out.
 */
const operatorSettledHold = (alertId: string): boolean => {
  const record = useQCLabStore
    .getState()
    .qcLab.dispositionHistory.filter(
      (entry) =>
        entry.referenceId === alertId && (entry.action === 'release' || entry.action === 'recall')
    )
    .at(-1);
  if (record?.controlSource === OPERATOR_CONTROL_SOURCE) return true;
  const { incidents, logbook } = useOperationsCampaignStore.getState();
  const answered = incidents
    .filter(
      (i) => i.kind === 'supplier_contamination' && i.response === 'recall' && i.responseActed
    )
    .at(-1);
  return (
    !!answered && logbook.filter((e) => e.relatedId === answered.id).at(-1)?.actor === 'operator'
  );
};

/** Polling cadence for aggregate checks (full-capacity and safety streaks). */
const POLL_INTERVAL_MS = 5000;
const MAINTENANCE = 'maintenance-master';
const EARLY_PROGRAMME = 'first-early-programme';
/** Makes each unlock notice's id unique within a millisecond. */
let unlockSerial = 0;

/**
 * The incidents that break the zero-incidents streak: the same two lapses that
 * reset Days Safe (a blocked-route stop and a near miss). The operator's own
 * E-STOP and a crisis stop are logged as 'emergency' but are not lapses;
 * counting them taught the player that pressing the stop costs an achievement.
 */
const STREAK_BREAKING_INCIDENTS: ReadonlySet<string> = new Set(['stop', 'near_miss']);

/**
 * Adds `delta` to an achievement's CURRENT progress. Counting from the store
 * rather than a local tally keeps "Reset all achievements" honest.
 */
const addProgress = (achievementId: string, delta: number): void => {
  if (!Number.isFinite(delta) || delta <= 0) return;
  const store = useAchievementsStore.getState();
  const achievement = store.getAchievement(achievementId);
  if (!achievement || achievement.unlocked) return;
  store.updateAchievementProgress(achievementId, achievement.progress + delta);
};

/** A response a person made, as opposed to the engine's own auto-execution. */
const humanDisposition = (decision: AIDecision) => {
  const disposition = decision.response?.disposition;
  return disposition && disposition !== 'automatic' ? disposition : null;
};

const startTracking = (): (() => void) => {
  const cleanups: Array<() => void> = [];

  // --- Unlock notifications (toast + celebration) for ALL achievements ------
  const announcedUnlocks = new Set(
    useAchievementsStore
      .getState()
      .achievements.filter((a) => a.unlocked)
      .map((a) => a.id)
  );
  cleanups.push(
    useAchievementsStore.subscribe(
      (state) => state.achievements,
      (achievements) => {
        achievements.forEach((a) => {
          if (!a.unlocked) {
            // Forget it after a reset so a re-earned unlock toasts again.
            announcedUnlocks.delete(a.id);
            return;
          }
          if (announcedUnlocks.has(a.id)) return;
          announcedUnlocks.add(a.id);
          if (a.category === 'record') return;

          useUIStore.getState().addAlert({
            // The serial keeps two unlocks in one millisecond (a re-earn after a
            // reset) as two notices: the bell keeps one row per id.
            id: `achievement-${a.id}-${Date.now()}-${++unlockSerial}`,
            type: 'success',
            title: translate(achievementTrackerMessages, 'unlockedTitle'),
            message: translate(achievementTrackerMessages, 'unlockedMessage', {
              name: a.name,
              description: a.description,
            }),
            timestamp: new Date(),
            acknowledged: false,
            // Keyed so the bell follows a language switch (a restored session keeps it).
            copy: {
              catalog: ACHIEVEMENT_ALERT_CATALOG,
              title: 'unlockedTitle',
              message: 'unlockedNoticeMessage',
              params: { id: a.id },
            },
          });

          useGameSimulationStore.getState().triggerCelebration('milestone', {
            message: translate(achievementTrackerMessages, 'unlockedCelebration', { name: a.name }),
          });
        });
      }
    )
  );

  // --- Production milestones (first-bag / century / thousand) ---------------
  // Counted from each achievement's reset baseline, so a Reset does not hand
  // back every bag achievement on the next bag.
  const applyBagProgress = (total: number) => {
    if (!Number.isFinite(total) || total <= 0) return;
    const store = useAchievementsStore.getState();
    for (const id of BAG_ACHIEVEMENT_IDS) {
      const rawBaseline = store.getAchievement(id)?.countedFromBags ?? 0;
      const baseline = Number.isFinite(rawBaseline) ? Math.max(0, rawBaseline) : 0;
      // A total below the baseline means the counter itself restarted.
      const sinceReset = total >= baseline ? total - baseline : total;
      if (sinceReset > 0) store.updateAchievementProgress(id, sinceReset);
    }
  };
  applyBagProgress(useProductionStore.getState().totalBagsProduced);
  cleanups.push(useProductionStore.subscribe((state) => state.totalBagsProduced, applyBagProgress));

  // --- safety-first: an egress verification drill runs to completion --------
  cleanups.push(
    useGameSimulationStore.subscribe((state, previous) => {
      if (state.drillMetrics.verificationComplete && !previous.drillMetrics.verificationComplete) {
        useAchievementsStore.getState().unlockAchievement('safety-first');
      }
    })
  );

  // --- maintenance-master: preventive service the player asked for -----------
  // The operator's log entry (written when a service starts, waits for the
  // season's Maintenance or is booked for a quiet spell) puts the unit on the
  // achievement's waiting list; the service that then finishes on it counts.
  // The partner's own services write no such entry, so they count nothing.
  // performMaintenance is the only writer of lastMaintenance. The post-breakdown
  // restart also calls it, but its breakdown is still active at that moment, so
  // only service on a machine with no active breakdown counts as preventive.
  const lastServiceById = new Map(
    useProductionStore.getState().machines.map((m) => [m.id, m.lastMaintenance])
  );
  cleanups.push(
    useProductionStore.subscribe(
      (state) => state.machines,
      (machines) => {
        const waiting = awaitedOf(useAchievementsStore.getState().getAchievement(MAINTENANCE));
        let served = 0;
        let preventive = 0;
        for (const machine of machines) {
          const seen = lastServiceById.get(machine.id);
          if (seen === machine.lastMaintenance) continue;
          lastServiceById.set(machine.id, machine.lastMaintenance);
          if (seen === undefined) continue; // first sighting, not a service
          // A replay checkpoint restores an OLDER record: time going back is
          // not a service. Working if a restore leaves the count unchanged.
          const servicedAt = Date.parse(machine.lastMaintenance);
          const seenAt = Date.parse(seen);
          if (Number.isFinite(servicedAt) && Number.isFinite(seenAt) && servicedAt <= seenAt) {
            continue;
          }
          const brokenDown = useBreakdownStore
            .getState()
            .activeBreakdowns.some((breakdown) => breakdown.machineId === machine.id);
          // Any service meets the request, a repair's restart included; only
          // one before a breakdown is preventive.
          const asked = waiting.findIndex(([id]) => id === machine.id);
          if (asked < 0) continue;
          waiting.splice(asked, 1);
          served += 1;
          if (!brokenDown) preventive += 1;
        }
        if (served === 0) return;
        setAwaited(MAINTENANCE, waiting);
        addProgress(MAINTENANCE, preventive);
      }
    )
  );

  // --- Decision responses (bilateral achievements) ---------------------------
  // An answer (accept, modify, reject) counts toward first-preference,
  // boundary-setter and collaborative-spirit; a deferral, a decision held back
  // for another look, toward vote-participant (Decision Review). They counted
  // the same response once (report 09 D4). Each decision counts once per kind,
  // so a deferred card answered on its return counts both. Ids persist here
  // after the decision is evicted from the bounded aiDecisions list, so
  // eviction cannot recount it.
  const countedResponses = new Map<string, Set<'deferred' | 'answered'>>();
  for (const decision of useProductionStore.getState().aiDecisions) {
    const disposition = humanDisposition(decision);
    if (!disposition) continue;
    countedResponses.set(
      decision.id,
      new Set(disposition === 'deferred' ? ['deferred'] : ['deferred', 'answered'])
    );
  }
  cleanups.push(
    useProductionStore.subscribe(
      (state) => state.aiDecisions,
      (decisions) => {
        for (const decision of decisions) {
          // Only a replay checkpoint restore takes a person's response away (a
          // lapsed deferral keeps its 'deferred'): the restored achievements no
          // longer hold it, so the next response counts again.
          if (!decision.response) {
            countedResponses.delete(decision.id);
            continue;
          }
          const disposition = humanDisposition(decision);
          if (!disposition) continue;
          const counted = countedResponses.get(decision.id) ?? new Set();
          countedResponses.set(decision.id, counted);
          if (disposition === 'deferred') {
            // Restored back to its deferral: the answer it had is gone with it.
            counted.delete('answered');
            if (counted.has('deferred')) continue;
            counted.add('deferred');
            addProgress('vote-participant', 1);
            continue;
          }
          if (counted.has('answered')) continue;
          counted.add('answered');
          addProgress('first-preference', 1);
          if (disposition === 'rejected') addProgress('boundary-setter', 1);
          if (disposition === 'accepted' || disposition === 'modified') {
            addProgress('collaborative-spirit', 1);
          }
        }
      }
    )
  );

  // --- Partner proposal answers (bilateral achievements) --------------------
  // Operator answers on live partner proposal cards count toward the same
  // bilateral achievements as AI Command Center decisions: agreeing with the
  // partner's recommendation counts toward collaborative-spirit, overriding it
  // counts toward boundary-setter, and either counts toward first-preference.
  const countedProposals = new Set<string>(
    usePartnerProposalStore
      .getState()
      .proposals.filter((p) => p.status === 'resolved' && p.resolution?.decidedBy === 'operator')
      .map((p) => p.id)
  );
  cleanups.push(
    usePartnerProposalStore.subscribe((state, previous) => {
      if (state.proposals.length === 0) countedProposals.clear();
      if ((state.delegationChosen?.length ?? 0) > (previous.delegationChosen?.length ?? 0)) {
        addProgress('first-preference', 1);
      }
      for (const proposal of state.proposals) {
        if (proposal.status === 'open') {
          countedProposals.delete(proposal.id);
          continue;
        }
        if (proposal.status !== 'resolved' || proposal.resolution?.decidedBy !== 'operator') {
          continue;
        }
        if (countedProposals.has(proposal.id)) continue;
        countedProposals.add(proposal.id);
        addProgress('first-preference', 1);
        if (proposal.resolution.optionId !== proposal.defaultOptionId) {
          addProgress('boundary-setter', 1);
        } else {
          addProgress('collaborative-spirit', 1);
        }
      }
    })
  );

  // --- The game's own milestones (plan 2.3) ----------------------------------
  // Each unlocks on its event as its store records it, never on a count that
  // something else also moves. A state that was already true when tracking
  // began, or that arrives by a wholesale replace, earns nothing.
  const unlock = (id: string) => useAchievementsStore.getState().unlockAchievement(id);
  // Taken early, a programme joins orders still open, and pressing it on early
  // may be what makes one of those late: every order open at that moment, old
  // and new, has to arrive on time. The list waits on the achievement, saved
  // with it, until the last of them closes.
  const awaitEarlyProgramme = (orders: readonly CustomerOrder[]) => {
    const taken = programmeOfOrder(orders.at(-1)?.id ?? '');
    const open = orders.filter(orderOpen);
    if (!open.some((order) => programmeOfOrder(order.id) !== taken)) return;
    setAwaited(EARLY_PROGRAMME, [
      ...awaitedOf(useAchievementsStore.getState().getAchievement(EARLY_PROGRAMME)),
      open.map((order) => order.id),
    ]);
  };
  const settleEarlyProgrammes = (orders: readonly CustomerOrder[]) => {
    const waiting = awaitedOf(useAchievementsStore.getState().getAchievement(EARLY_PROGRAMME));
    if (waiting.length === 0) return;
    const byId = new Map(orders.map((order) => [order.id, order]));
    // An order closed late or forfeited, or gone from the book, ends its attempt.
    const alive = waiting.filter((ids) =>
      ids.every((id) => {
        const order = byId.get(id);
        return !!order && (orderOpen(order) || deliveredOnTime(order));
      })
    );
    const met = alive.some((ids) => ids.every((id) => !orderOpen(byId.get(id)!)));
    if (alive.length !== waiting.length) setAwaited(EARLY_PROGRAMME, alive);
    if (met) unlock(EARLY_PROGRAMME);
  };
  cleanups.push(
    useOperationsCampaignStore.subscribe((state, previous) => {
      const advanced = state.elapsedMinutes - previous.elapsedMinutes;
      if (!(advanced >= 0 && advanced <= MAX_EVENT_STEP_MINUTES)) {
        // A new campaign uses the old one's order ids again, so nothing from the
        // old one may wait on them. A checkpoint brings its own waiting lists.
        if (!isWorkplaceReplayActive() && advanced < 0) {
          setAwaited(EARLY_PROGRAMME, []);
          setAwaited(MAINTENANCE, []);
        }
        return;
      }
      if (state.orders !== previous.orders) {
        const before = new Map(previous.orders.map((order) => [order.id, order.status]));
        const onTime = state.orders.some(
          (order) =>
            before.has(order.id) && before.get(order.id) !== 'fulfilled' && deliveredOnTime(order)
        );
        if (onTime) unlock('first-on-time-delivery');
        // A replay earns nothing here; its plant, if kept, settles afterwards.
        if (!isWorkplaceReplayActive()) settleEarlyProgrammes(state.orders);
      }
      if (appendedSince(previous.reports, state.reports).some((report) => report.grade === 'A'))
        unlock('first-a-shift');
      if (
        appendedSince(previous.challengeHistory, state.challengeHistory).some(
          (run) => run.status === 'completed'
        )
      )
        unlock('first-challenge');
      const logged = appendedSince(previous.logbook, state.logbook);
      if (logged.some(operatorTookProgramme)) {
        unlock('first-programme');
        awaitEarlyProgramme(state.orders);
      }
      for (const entry of logged) {
        const name = operatorServicedUnit(entry);
        const unit =
          name && useProductionStore.getState().machines.find((machine) => machine.name === name);
        if (!unit) continue;
        const waiting = awaitedOf(useAchievementsStore.getState().getAchievement(MAINTENANCE));
        if (!waiting.some(([id]) => id === unit.id))
          setAwaited(MAINTENANCE, [...waiting, [unit.id]]);
      }
      if (!isWorkplaceReplayActive() && contractMet(state, previous)) unlock('first-contract-met');
    })
  );
  // --- The rest of what only a person does (GP4, FH5) ------------------------
  cleanups.push(
    useHandDeliveries.subscribe((state, previous) => {
      if (state.count > previous.count) unlock('first-hand-delivery');
    })
  );
  // Only checkHome ends a shift, and only from the walk home; a shift given up
  // or put away with the first-person view goes another way.
  cleanups.push(
    useWalkShift.subscribe((state, previous) => {
      if (state.stage === 'shiftDone' && previous.stage === 'walkHome')
        unlock('first-meadow-shift');
    })
  );
  cleanups.push(
    useGameSimulationStore.subscribe((state, previous) => {
      if (state.safetyEvents === previous.safetyEvents || isWorkplaceReplayActive()) return;
      const drill = state.safetyEvents.find((event) => event.id === state.activeSafetyEventId);
      if (!drill || !predictedBlockFound(drill)) return;
      const before = previous.safetyEvents.find((event) => event.id === drill.id);
      if (before && !predictedBlockFound(before)) unlock('first-drill-prediction');
    })
  );
  // A hold is settled when its investigation closes (release or recall).
  cleanups.push(
    useQCLabStore.subscribe((state, previous) => {
      const alerts = state.qcLab.contaminationAlerts;
      const before = previous.qcLab.contaminationAlerts;
      if (alerts === before) return;
      const open = new Set(before.filter((alert) => !alert.resolved).map((alert) => alert.id));
      if (
        alerts.some(
          (alert) => alert.resolved && open.has(alert.id) && operatorSettledHold(alert.id)
        )
      )
        unlock('first-hold-resolved');
    })
  );
  // Run or taken over, a season is through when its third shift ends; archiving
  // the review afterwards is bookkeeping. The same season (seed) must have been
  // in that shift, so a replaced workplace earns nothing.
  cleanups.push(
    useWorkplaceStore.subscribe((state, previous) => {
      const next = state.workplace;
      const before = previous.workplace;
      if (
        next !== before &&
        next.seed === before.seed &&
        before.campaign?.shift === 2 &&
        !atFinalReview(before) &&
        atFinalReview(next)
      )
        unlock('first-season');
    })
  );
  cleanups.push(
    useChronicleStore.subscribe((state, previous) => {
      if (state.chronicle.status === 'active' && previous.chronicle.status !== 'active')
        unlock('charter-signed');
    })
  );

  // --- Learning & independent-judgement mastery milestones ----------------
  const millingEntryIds = new Set(
    KNOWLEDGE_ENTRIES.filter((entry) => entry.category === 'milling').map((entry) => entry.id)
  );
  const countMilling = (read: ReadonlySet<string>): number => {
    let count = 0;
    read.forEach((id) => {
      if (millingEntryIds.has(id)) count += 1;
    });
    return count;
  };
  cleanups.push(
    useKnowledgeStore.subscribe((state, previous) => {
      if (state.completedLessons !== previous.completedLessons) {
        const addedLessons = state.completedLessons.size - previous.completedLessons.size;
        if (addedLessons > 0) addProgress('cutaway-explorer', addedLessons);
      }
      if (state.readEntries !== previous.readEntries) {
        const addedMilling = countMilling(state.readEntries) - countMilling(previous.readEntries);
        if (addedMilling > 0) addProgress('mill-scholar', addedMilling);
      }
      if (state.completedChecks !== previous.completedChecks) {
        const addedChecks =
          countMilling(state.completedChecks) - countMilling(previous.completedChecks);
        if (addedChecks > 0) addProgress('master-miller', addedChecks);
      }
    })
  );
  cleanups.push(
    useQCLabStore.subscribe((state, previous) => {
      const addedTests = appendedSince(previous.qcLab.testHistory, state.qcLab.testHistory);
      if (addedTests.some((test) => test.controlSource === OPERATOR_CONTROL_SOURCE)) {
        unlock('batch-detective');
      }
    })
  );
  const checkedComparisons = new Set(
    usePartnerProposalStore
      .getState()
      .proposals.filter((proposal) => proposal.status === 'resolved' && proposal.comparison)
      .map((proposal) => proposal.id)
  );
  cleanups.push(
    usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals) {
        if (proposal.status !== 'resolved' || !proposal.comparison || !proposal.resolution)
          continue;
        if (checkedComparisons.has(proposal.id)) continue;
        checkedComparisons.add(proposal.id);
        onPlantRollback(() => checkedComparisons.delete(proposal.id));
        if (
          proposal.resolution.decidedBy === 'operator' &&
          proposal.resolution.optionId !== proposal.defaultOptionId &&
          proposal.comparison.bestOptionId !== null &&
          proposal.comparison.chosenOptionId === proposal.comparison.bestOptionId
        ) {
          unlock('independent-judgement');
        }
      }
    })
  );

  // --- Polled aggregates: zero-incidents and full-capacity -------------------
  // Game hours without a safety incident. Whole hours live in the achievement's
  // progress (restored by a reload, cleared by Reset), so only the fraction of
  // an hour not yet credited is kept here.
  let incidentFreeCarry = 0;
  // Absolute game hours (day x 24 + time). Read from the time of day alone, a
  // reset from 14:00 to 10:00 looked like a 20-hour wrap past midnight.
  let lastGameHours: number | null = null;
  // Newest incident id, not the count: the list is capped at 50 and can be
  // cleared, so a count stops rising while incidents keep happening.
  let lastIncidentId: string | null | undefined = undefined;
  // Its log time. When that incident is gone from the log (a replay checkpoint
  // restored an older one), only entries logged after it are new: the older
  // ones are already behind the streak the restore brought back.
  let lastIncidentAt = Number.NEGATIVE_INFINITY;

  const intervalId = setInterval(() => {
    const achievements = useAchievementsStore.getState();

    // zero-incidents: accumulate game hours without a new safety incident
    const { gameTime, gameDay } = useGameSimulationStore.getState();
    const gameHours = gameDay * 24 + gameTime;
    const incidents = useSafetyStore.getState().safetyIncidents;
    const newestIncidentId = incidents[0]?.id ?? null;
    // Every entry logged since the last poll (newest first), so an operator
    // stop logged after a near miss cannot hide it.
    const seenAt = incidents.findIndex((incident) => incident.id === lastIncidentId);
    const sinceLastPoll =
      lastIncidentId === undefined
        ? []
        : seenAt >= 0
          ? incidents.slice(0, seenAt)
          : incidents.filter((incident) => incident.timestamp > lastIncidentAt);

    // A plant-stopping crisis (a duct fire) logs an 'emergency' with its type;
    // it resets Days Safe, so it breaks the streak too.
    if (
      sinceLastPoll.some(
        (incident) => STREAK_BREAKING_INCIDENTS.has(incident.type) || Boolean(incident.crisisType)
      )
    ) {
      // New incident - reset the streak
      incidentFreeCarry = 0;
      achievements.updateAchievementProgress('zero-incidents', 0);
    }
    lastIncidentId = newestIncidentId;
    lastIncidentAt = incidents[0]?.timestamp ?? Number.NEGATIVE_INFINITY;

    if (lastGameHours !== null) {
      // A backwards step is a reset or restore, not elapsed time: re-baseline.
      const deltaHours = gameHours - lastGameHours;
      if (Number.isFinite(deltaHours) && deltaHours > 0 && deltaHours < 24) {
        incidentFreeCarry += deltaHours;
        const wholeHours = Math.floor(incidentFreeCarry);
        const streak = achievements.getAchievement('zero-incidents');
        if (wholeHours > 0 && streak && !streak.unlocked) {
          incidentFreeCarry -= wholeHours;
          achievements.updateAchievementProgress('zero-incidents', streak.progress + wholeHours);
        }
      }
    }
    lastGameHours = Number.isFinite(gameHours) ? gameHours : null;

    // full-capacity: the line rate (percent) held while every machine runs
    // clear, none in warning. It read the least-loaded unit once, which a
    // session at its 80 % boot rate never brought past 72.
    const { machines, productionSpeed } = useProductionStore.getState();
    if (machines.length > 0 && machines.every((m) => m.status === 'running')) {
      const ratePercent = Math.round(productionSpeed * 100);
      // Drawn as a bar toward its mark: keep the best reading, so it never runs back.
      const best = achievements.getAchievement('full-capacity')?.progress ?? 0;
      if (Number.isFinite(ratePercent) && ratePercent > best) {
        achievements.updateAchievementProgress('full-capacity', ratePercent);
      }
    }
  }, POLL_INTERVAL_MS);
  cleanups.push(() => clearInterval(intervalId));

  return () => cleanups.forEach((cleanup) => cleanup());
};

let trackerMounts = 0;
let stopTracking: (() => void) | null = null;

export const useAchievementTracker = (): void => {
  useEffect(() => {
    trackerMounts += 1;
    if (trackerMounts === 1) stopTracking = startTracking();
    return () => {
      trackerMounts = Math.max(0, trackerMounts - 1);
      if (trackerMounts === 0) {
        stopTracking?.();
        stopTracking = null;
      }
    };
  }, []);
};

/**
 * Tiny always-rendered mount point for the tracker.
 * Render once anywhere in the React tree (DOM or R3F).
 */
export const AchievementTracker = (): null => {
  useAchievementTracker();
  return null;
};
