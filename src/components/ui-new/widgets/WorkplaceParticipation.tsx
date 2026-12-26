import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { useMobileDetection } from '../../../hooks/useMobileDetection';
import { defaultSeasonMayStart, useWorkplaceAutoplay } from '../../../simulation/workplaceAutoplay';
import {
  firstDeliveryFulfilled,
  useWorkplaceStore,
  workplaceReasonText,
} from '../../../stores/workplaceStore';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useUIStore } from '../../../stores/uiStore';
import { useAnnouncementsStore } from '../../../stores/announcementsStore';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { dispatchOpenWorkspace } from '../../../utils/millosNavigation';
import { turnChecks } from '../../../simulation/workplaceParticipation';
import {
  demonstrationBeats,
  fairnessReceipt,
  participationReceipt,
} from '../../../simulation/workplaceFairness';
import {
  campaignOutcomes,
  formatKg,
  MANAGEMENT_APPROACHES,
  pressureObjectionText,
  seasonSobrasPool,
  shiftResumable,
} from '../../../simulation/workplaceCampaign';
import type { WorkplaceProfile, WorkplaceTransitionResult } from '../../../types/workplace';
import { formatFixed, useT } from '../../../i18n';
import { workplaceParticipationMessages } from './WorkplaceParticipation.messages';
import { workplaceAutoplayMessages } from '../../../simulation/workplaceAutoplay.messages';
import { customerDisplayName } from '../../../stores/customerNames';
import { CAMERA_PRESETS, useCameraStore } from '../../CameraController';
import { walkMapOwnsSlot } from '../../productionTargetSlot';
import { getStartupSnapshot } from '../../../utils/startupReadiness';

const button =
  'min-h-11 rounded-md border border-cyan-300/25 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-900/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-50';
const input =
  'min-h-11 w-full min-w-0 rounded-md border border-slate-600 bg-slate-950 px-2 py-2 text-sm text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
export function WorkplaceParticipation({
  report,
}: {
  report: (result: WorkplaceTransitionResult) => void;
}) {
  const t = useT(workplaceParticipationMessages);
  const store = useWorkplaceStore(
    useShallow((state) => ({
      workplace: state.workplace,
      turn: state.turn,
      participationMode: state.participationMode,
      setParticipationMode: state.setParticipationMode,
      answerTurnCheck: state.answerTurnCheck,
      endTurn: state.endTurn,
      startTurn: state.startTurn,
    }))
  );
  const s = store.workplace;
  const [role, setRole] = useState('packing');
  const [detailsOpen, setDetailsOpen] = useState(store.participationMode === 'separate-turns');
  useEffect(() => {
    if (store.participationMode === 'separate-turns') setDetailsOpen(true);
  }, [store.participationMode]);
  const current = store.turn;
  const turnInstructions = useRef<HTMLParagraphElement>(null);
  const handover = useRef<HTMLSelectElement>(null);
  const checks = turnChecks(s);
  const completedChecks = checks.filter((q) => current?.answers[q.id] === q.correct).length;
  // A role's own decision that changes the terms (its work choice, a handoff
  // proposal, a campaign decision) ends its turn and disables that role's
  // controls under focus; a browser drops focus to <body>, where Space is the
  // forklift emergency stop. The handover, the next step, takes it.
  // Working if Tab and Space continue from the handover after such a decision.
  const hadTurn = useRef(current !== null);
  useEffect(() => {
    const had = hadTurn.current;
    hadTurn.current = current !== null;
    if (!had || current !== null) return;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected && !active.matches(':disabled'))
        return;
      handover.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [current]);
  return (
    <section aria-label={t('regionLabel')} className="space-y-3 border-b border-slate-700 pb-4">
      <details open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer rounded py-2 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          {t('ownershipPrefix')}{' '}
          {store.participationMode === 'solo'
            ? t('soloRolePlay')
            : current
              ? t('roleTurn', {
                  role: s.members.find((m) => m.id === current.actorId)?.role ?? t('adviser'),
                })
              : t('facilitatorHandover')}
        </summary>
        <label className="block">
          {t('interactionMode')}
          <select
            aria-label={t('interactionMode')}
            className={input}
            disabled={s.phase !== 'idle'}
            value={store.participationMode}
            onChange={(e) =>
              report(store.setParticipationMode(e.target.value as 'solo' | 'separate-turns'))
            }
          >
            <option value="solo">{t('optionSolo')}</option>
            <option value="separate-turns">{t('optionSeparate')}</option>
          </select>
        </label>
        {store.participationMode === 'separate-turns' && s.phase !== 'idle' && (
          <div className="mt-3 space-y-2">
            {current ? (
              <>
                <p
                  ref={turnInstructions}
                  tabIndex={-1}
                  className="font-medium text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  {t('turnOnly', {
                    role: s.members.find((m) => m.id === current.actorId)?.role ?? t('adviser'),
                  })}
                </p>
                {s.phase === 'deliberating' && (
                  <fieldset className="space-y-2">
                    <legend className="font-semibold text-white">{t('mandateChecksLegend')}</legend>
                    <p role="status" className="text-cyan-100">
                      {t('mandateChecksStatus', {
                        done: formatFixed(completedChecks, 0),
                        total: formatFixed(checks.length, 0),
                      })}
                    </p>
                    {checks.map((q) => (
                      <label key={q.id} className="block">
                        {q.prompt}
                        <select
                          className={input}
                          // The question names the select; the wrapping label
                          // also holds the answer and its clarification.
                          aria-label={t('turnCheckLabel', { prompt: q.prompt })}
                          aria-invalid={
                            current.answers[q.id] ? current.answers[q.id] !== q.correct : undefined
                          }
                          aria-describedby={
                            current.answers[q.id] ? `turn-answer-${q.id}` : undefined
                          }
                          value={current.answers[q.id] ?? ''}
                          onChange={(e) =>
                            report(store.answerTurnCheck(current.token, q.id, e.target.value))
                          }
                        >
                          <option value="" disabled>
                            {t('selectAnswer')}
                          </option>
                          {q.options.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        {current.answers[q.id] && (
                          <span
                            id={`turn-answer-${q.id}`}
                            aria-live="polite"
                            className="mt-1 block whitespace-normal break-words text-slate-300"
                          >
                            {q.options.find((o) => o.value === current.answers[q.id])?.label}
                            <span
                              className={`mt-1 block ${current.answers[q.id] === q.correct ? 'text-cyan-100' : 'text-amber-100'}`}
                            >
                              <strong>
                                {current.answers[q.id] === q.correct
                                  ? t('matchesTerms')
                                  : t('needsAnotherLook')}
                              </strong>
                              {q.clarification}
                            </span>
                          </span>
                        )}
                      </label>
                    ))}
                  </fieldset>
                )}
                <button
                  type="button"
                  className={button}
                  onClick={() => {
                    const result = store.endTurn();
                    report(result);
                    if (result.changed) requestAnimationFrame(() => handover.current?.focus());
                  }}
                >
                  {t('endTurn')}
                </button>
              </>
            ) : (
              <>
                <label className="block">
                  {t('handOver')}
                  <select
                    className={input}
                    aria-label={t('handOver')}
                    ref={handover}
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    {s.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.role}
                      </option>
                    ))}
                    <option value="mind">{t('adviser')}</option>
                  </select>
                </label>
                <button
                  type="button"
                  className={button}
                  onClick={() => {
                    const result = store.startTurn(role);
                    report(result);
                    if (result.changed)
                      requestAnimationFrame(() => turnInstructions.current?.focus());
                  }}
                >
                  {t('beginTurn')}
                </button>
              </>
            )}
          </div>
        )}
      </details>
    </section>
  );
}
export function WorkplaceSeasonEntry({
  profile,
  setProfile,
  report,
  onStart,
}: {
  profile: WorkplaceProfile;
  setProfile: (p: WorkplaceProfile) => void;
  report: (r: WorkplaceTransitionResult) => void;
  onStart: () => void;
}) {
  const t = useT(workplaceParticipationMessages);
  const store = useWorkplaceStore(
    useShallow((state) => ({
      workplace: state.workplace,
      startMission: state.startMission,
    }))
  );
  // D4: a season is offered once the first delivery is in.
  const firstDone = useOperationsCampaignStore((s) => firstDeliveryFulfilled(s.orders));
  if (store.workplace.phase !== 'idle' || !firstDone) return null;
  return (
    <details className="space-y-3 border-t border-slate-700 pt-3">
      <summary className="min-h-11 cursor-pointer rounded py-2 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
        {t('seasonSummary')}
      </summary>
      <label className="block">
        {t('seasonRoute')}
        <select
          aria-label={t('seasonRoute')}
          className={input}
          value={profile}
          onChange={(e) => setProfile(e.target.value as WorkplaceProfile)}
        >
          {MANAGEMENT_APPROACHES.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </label>
      <p>{MANAGEMENT_APPROACHES.find((a) => a.id === profile)?.detail}</p>
      <button
        type="button"
        className={button}
        onClick={() => {
          const r = store.startMission(profile, store.workplace.seed);
          report(r);
          if (r.changed) onStart();
        }}
      >
        {t('startSeason')}
      </button>
    </details>
  );
}
export function WorkplaceFairness() {
  const t = useT(workplaceParticipationMessages);
  const s = useWorkplaceStore((state) => state.workplace);
  return (
    <details className="border-t border-slate-700 pt-3">
      <summary className="min-h-11 cursor-pointer rounded py-2 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
        {t('fairnessSummary')}
      </summary>
      {fairnessReceipt(s).map((r) => (
        <section
          key={r.id}
          aria-label={t('fairnessLabel', { role: r.role })}
          className="space-y-1 border-t border-slate-800 py-3"
        >
          <h5 className="font-semibold text-white">{r.role}</h5>
          <p>
            {t('qualifiedTasks', {
              tasks: r.qualifiedTasks.map((task) => t('taskLabel', { task })).join(', '),
              task: t('taskLabel', { task: r.currentTask }),
            })}
          </p>
          <p className="tabular-nums">
            {t('dutyLine', {
              duty:
                r.currentCoverConsent === null
                  ? t('dutyNoDecision')
                  : r.currentCoverConsent
                    ? t('dutyVolunteered')
                    : t('dutyDeclined'),
              extra: formatFixed(r.extraMinutes, 1),
              shifts: formatFixed(r.shiftsWithExtraDuty, 0),
              shiftsCount: r.shiftsWithExtraDuty,
              earlier: formatFixed(r.earlierExtraMinutes, 1),
            })}
          </p>
          <p className="tabular-nums">
            {t('payLine', {
              earned: formatFixed(r.earnedPayAndMemberDistributions, 2),
              paid: formatFixed(r.compensationPaid, 2),
              wages: formatFixed(r.wagesReserved, 2),
              reserved: formatFixed(r.compensationReserved, 2),
            })}
          </p>
          <p className="tabular-nums">
            {t('restLine', {
              rest: formatFixed(r.restMinutes, 1),
              recovery: formatFixed(r.recoveryDelivered, 1),
              owed: formatFixed(r.recoveryOwed, 1),
            })}
          </p>
          <p>
            {t('openObjections', {
              count: r.openObjections.length,
              formatted: formatFixed(r.openObjections.length, 0),
            })}{' '}
            {r.historicalObjectionDetail}
          </p>
          {r.openObjections.map((o, n) => (
            <p key={n} className="text-amber-100">
              {t('objectionKind', { kind: o.kind })}: {pressureObjectionText(o.statement)}
            </p>
          ))}
        </section>
      ))}
    </details>
  );
}
export function WorkplaceDemonstration({
  navigate,
  report,
}: {
  navigate: (section: 'Handoff' | 'Shift' | 'Agreement / Voices' | 'Review') => void;
  report: (r: WorkplaceTransitionResult) => void;
}) {
  const t = useT(workplaceParticipationMessages);
  const store = useWorkplaceStore(
    useShallow((state) => ({
      workplace: state.workplace,
      participationMode: state.participationMode,
      rehearseReload: state.rehearseReload,
    }))
  );
  const [enabled, setEnabled] = useState(false);
  const beats = demonstrationBeats(store.workplace);
  return (
    <section aria-label={t('demoLabel')} className="space-y-2">
      <button
        type="button"
        className={button}
        aria-pressed={enabled}
        onClick={() => setEnabled(!enabled)}
      >
        {enabled ? t('closeGuide') : t('openGuide')}
      </button>
      {enabled && (
        <div className="space-y-3">
          {beats.map((b) => (
            <div key={b.title} className="space-y-1 border-t border-slate-800 pt-3">
              <h5 className="font-semibold text-white">{b.title}</h5>
              <p>{b.detail}</p>
              <p className="text-cyan-100">{b.observed ? b.evidence : t('availableToExplore')}</p>
              <button type="button" className={button} onClick={() => navigate(b.section)}>
                {t('goTo', { section: t('sectionLabel', { section: b.section }) })}
              </button>
            </div>
          ))}
        </div>
      )}
      {store.workplace.phase !== 'idle' && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={button}
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob(
                  [
                    JSON.stringify(
                      participationReceipt(store.workplace, store.participationMode),
                      null,
                      2
                    ),
                  ],
                  { type: 'application/json' }
                )
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = `millos-cooperative-receipt-${store.workplace.seed}-r${store.workplace.revision}.json`;
              a.style.display = 'none';
              document.body.appendChild(a);
              try {
                a.click();
              } finally {
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }
            }}
          >
            {t('downloadReceipt')}
          </button>
          <button
            type="button"
            className={button}
            onClick={() => report(store.rehearseReload(store.workplace.revision))}
          >
            {t('saveReload')}
          </button>
        </div>
      )}
    </section>
  );
}

/** Idle/skip automation is visible, interruptible and restricted to fictional solo roles. */
export function WorkplaceAutomaticDemo({ profile }: { profile: WorkplaceProfile }) {
  const t = useT(workplaceParticipationMessages);
  const tAuto = useT(workplaceAutoplayMessages);
  const store = useWorkplaceStore(
    useShallow((state) => ({
      participationMode: state.participationMode,
      workplace: state.workplace,
    }))
  );
  const automatic = useWorkplaceAutoplay(
    useShallow((state) => ({
      running: state.running,
      manual: state.manual,
      resumeProfile: state.resumeProfile,
      messageKey: state.messageKey,
      reasonCopy: state.reasonCopy,
      message: state.message,
      start: state.start,
      pause: state.pause,
    }))
  );
  const running = automatic.running;
  const pauseRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  // Stopped and already manual, with no season waiting to resume, keeping
  // decisions manual changes nothing, so the control is disabled.
  const keepManualInert = !running && automatic.manual && !automatic.resumeProfile;
  // The runner can stop by itself (season finished, a refusal, Take over),
  // disabling the focused Pause; move focus on before it drops to <body>.
  // Working if focus stays on the demo controls when the season stops itself.
  useLayoutEffect(() => {
    if (keepManualInert && document.activeElement === pauseRef.current) startRef.current?.focus();
  }, [keepManualInert]);
  // The runner's own status is a key, so a language change reaches it.
  const message = automatic.messageKey
    ? tAuto(automatic.messageKey)
    : automatic.reasonCopy
      ? workplaceReasonText({ reason: automatic.message, reasonCopy: automatic.reasonCopy })
      : automatic.message;

  const eligible =
    store.participationMode === 'solo' &&
    store.workplace.mode === 'game' &&
    !store.workplace.improvement;
  if (!eligible) return null;
  return (
    <section aria-label={t('autoLabel')} className="space-y-2 border-b border-slate-700 pb-3">
      {message && (
        <p className="text-cyan-100" role="status">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          ref={startRef}
          className={button}
          disabled={running}
          onClick={() => {
            // Rendered at once, so Pause is enabled before it takes focus.
            flushSync(() => automatic.start(profile));
            // Starting disables this button, and a browser then drops focus to
            // <body> (Space = forklift emergency stop). Pause is the next step.
            // Working if Tab and Space continue from the demo controls.
            if (useWorkplaceAutoplay.getState().running) pauseRef.current?.focus();
          }}
        >
          {t('skipGuide')}
        </button>
        <button
          type="button"
          ref={pauseRef}
          className={button}
          disabled={keepManualInert}
          onClick={() => {
            flushSync(() => automatic.pause());
            // Pausing disables this control (it is then inert), so focus moves
            // back to the hand-back control rather than dropping to <body>.
            startRef.current?.focus();
          }}
        >
          {' '}
          {running ? t('pauseDemo') : t('keepManual')}{' '}
        </button>
      </div>
    </section>
  );
}

export function WorkplaceAutoplayStatus() {
  const t = useT(workplaceParticipationMessages);
  const { isMobile, isUpright, isCompactLayout } = useMobileDetection();
  const automatic = useWorkplaceAutoplay(
    useShallow((state) => ({
      running: state.running,
      manual: state.manual,
      resumeProfile: state.resumeProfile,
      start: state.start,
      pause: state.pause,
    }))
  );
  const store = useWorkplaceStore(
    useShallow((state) => ({
      participationMode: state.participationMode,
      workplace: state.workplace,
    }))
  );
  const orderId = useOperationsCampaignStore((s) => s.activeOrderId);
  // GameInterface publishes `introStep !== null` as the PA onboarding context;
  // both stores are leaves, so reading them here adds no import cycle.
  const tourShowing = useAnnouncementsStore((s) => s.context.onboarding);
  const journeyVisible = useUIStore((s) => s.journeyVisible);
  const guideCardShowing = tourShowing || journeyVisible;
  const besideWalkMap = useUIStore(walkMapOwnsSlot);
  // The compact-layout sheet is modal and inerts its own siblings, but this
  // notice is rendered outside them: at 390 px wide it sat over the sheet's
  // throughput and efficiency values. It yields while a sheet is open.
  // Working if the sheet's metrics are uncovered and the notice returns on close.
  const mobileSheetOpen = useMobileControlStore((s) => s.mobilePanelVisible);
  // Closing the tour with X leaves hasSeenIntro unset, so remember that this
  // mount has seen the tour rather than waiting for the persisted flag.
  const tourSeen = useRef(false);
  useEffect(() => {
    if (useAnnouncementsStore.getState().context.onboarding) tourSeen.current = true;
    return useAnnouncementsStore.subscribe((state) => {
      if (state.context.onboarding) tourSeen.current = true;
    });
  }, []);
  // A season that was running when the page reloaded resumes with its own
  // profile; otherwise admission starts a fresh default season once.
  const resumeProfile = automatic.resumeProfile;
  useEffect(() => {
    if (
      automatic.running ||
      store.participationMode !== 'solo' ||
      store.workplace.mode !== 'game' ||
      // A new season binds an active order; a resumed one outlives it.
      (!resumeProfile && (!orderId || automatic.manual || store.workplace.phase !== 'idle'))
    )
      return;
    const admit = () => {
      if (isBenchmarkRuntime()) return;
      // The tour holds the shift clock. Admission waits until it is neither
      // pending (first load, before its card appears) nor showing, so the
      // season never restarts the clock under it or binds the order mid-tour.
      // Working if a fresh profile starts autonomous play only after the tour
      // closes, skips or finishes, and the guided first delivery keeps it.
      if (useAnnouncementsStore.getState().context.onboarding) return;
      if (!useUIStore.getState().hasSeenIntro && !tourSeen.current) return;
      // The game is open once its cover is gone, however slowly it draws: the
      // clean start-up signal also asks for a frame rate some machines never hold.
      if (!getStartupSnapshot().opened) return;
      // A new season waits for a shift boundary after the first delivery and a
      // calm moment; a resumed one carries on whatever it is bound to.
      if (!resumeProfile && !defaultSeasonMayStart()) return;
      automatic.start(resumeProfile ?? 'toe-dip');
    };
    admit();
    const timer = window.setInterval(admit, 1000);
    return () => window.clearInterval(timer);
  }, [
    automatic.manual,
    automatic.running,
    automatic.start,
    resumeProfile,
    orderId,
    store.participationMode,
    store.workplace.mode,
    store.workplace.phase,
  ]);
  // The season's end is a debrief that stays in the same place until the
  // season is archived, read from the workplace itself, so a reload, a
  // take-over or a manual finish shows it as the runner's own stop does.
  // Working if the debrief is on screen after a season ends, and after a reload.
  const s = store.workplace;
  const seasonEnded =
    s.mode === 'game' && s.phase === 'review' && s.campaign?.shift === 2 && !shiftResumable(s);
  if ((!automatic.running && !seasonEnded) || mobileSheetOpen) return null;
  // The tour and first-delivery cards sit from bottom-[11.5rem] in the same
  // bottom-left column. Beside them the notice collapses to its one 44px
  // takeover control, which ends below the card instead of under it.
  // Working if the takeover control stays fully visible while either card shows.
  // On foot the open map owns the corner, and its lowest row is a button: the
  // notice stands beside the map, level with its foot, which is below the tour
  // card and the walker's prompts and above the dock. The offset is the map's
  // own width (MiniMap's walking frame) and margin, plus a gap.
  // Working if the map's foot and the takeover control never overlap.
  const compact = isCompactLayout || guideCardShowing || besideWalkMap;
  const seasonNotice = isUpright ? 'bottom' : isMobile ? 'corner' : 'left';
  const frame = isUpright
    ? // On an upright phone, its own row above the dock (src/index.css).
      'pointer-events-auto fixed left-3 z-40 max-w-[calc(100vw-1.5rem)] text-xs text-cyan-100'
    : isMobile
      ? // Held sideways, the corner right of the dock, whose half is 108px and
        // 2.35rem: at the top left it lay over the clock and the bell.
        'pointer-events-auto fixed bottom-[max(0.375rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 max-w-[calc(50vw-108px-2.85rem-max(1rem,env(safe-area-inset-right)))] text-xs text-cyan-100'
      : besideWalkMap
        ? 'pointer-events-auto fixed bottom-24 left-[calc(1.75rem+clamp(11rem,100dvh-17rem,min(18rem,38vw)))] z-40 max-w-[calc(100vw-1.5rem)] text-xs text-cyan-100'
        : compact
          ? 'pointer-events-auto fixed bottom-[8rem] left-3 z-40 max-w-[calc(100vw-1.5rem)] text-xs text-cyan-100'
          : 'pointer-events-auto fixed bottom-[8rem] left-3 z-40 max-w-[calc(100vw-1.5rem)] rounded-lg border border-cyan-300/25 bg-slate-950 p-3 text-xs text-cyan-100';
  const openAutonomy = () => dispatchOpenWorkspace('autonomy');
  if (!automatic.running) {
    const outcome = campaignOutcomes(s);
    const { deliveredKg, targetKg, status } = outcome.delivery;
    const customer = customerDisplayName(outcome.delivery.customer);
    return (
      <aside aria-label={t('debriefLabel')} data-season-notice={seasonNotice} className={frame}>
        {!compact && (
          <>
            <p className="font-semibold text-white">{t('debriefLabel')}</p>
            <p className="mt-1 max-w-xs text-slate-300">
              {status === 'met'
                ? t('debriefDeliveryMet', { customer, kg: formatKg(deliveredKg) })
                : status === 'blocked'
                  ? t('debriefDeliveryBlocked', { customer })
                  : t('debriefDeliveryShort', {
                      customer,
                      delivered: formatKg(deliveredKg),
                      target: formatKg(targetKg),
                    })}
            </p>
            <p className="max-w-xs text-slate-300">
              {outcome.agreement.status === 'honoured'
                ? t('debriefAgreementHonoured')
                : t('debriefAgreementIncomplete')}
            </p>
            {/* 5.5: the season's sobras and where they went; the community's
                share is shown here until the village can show it. */}
            {s.sobras ? (
              <>
                <p className="max-w-xs tabular-nums text-slate-300">
                  {t('debriefSobras', {
                    pool: formatFixed(s.sobras.pool, 2),
                    reserve: formatFixed(s.sobras.reserve, 2),
                    fates: formatFixed(s.sobras.fates, 2),
                  })}
                </p>
                {/* Split by destination, never an amount per member (D-058). */}
                <p className="max-w-xs tabular-nums text-slate-300">
                  {t(
                    s.sobras.destination === 'members'
                      ? 'debriefSobrasMembers'
                      : s.sobras.destination === 'community'
                        ? 'debriefSobrasCommunity'
                        : 'debriefSobrasReserve',
                    { amount: formatFixed(s.sobras.remainder, 2) }
                  )}
                </p>
              </>
            ) : (
              seasonSobrasPool(s) > 1e-8 && (
                <p className="max-w-xs tabular-nums text-slate-300">
                  {t('debriefSobrasOpen', { pool: formatFixed(seasonSobrasPool(s), 2) })}
                </p>
              )
            )}
          </>
        )}
        <button
          type="button"
          className={`${button} ${compact ? 'max-w-full bg-slate-950 shadow-lg' : 'mt-2'}`}
          onClick={openAutonomy}
        >
          {t('debriefOpen')}
        </button>
      </aside>
    );
  }
  return (
    <aside
      aria-label={t('demoRunningLabel')}
      // src/index.css places the upright one and sizes a low window's words.
      data-season-notice={seasonNotice}
      // The bottom-left touch pad owns movement, including the return route.
      // Working if the season notice leaves every D-pad button hit-testable.
      className={frame}
    >
      <p className={compact ? 'sr-only' : undefined}>{t('autonomousSeason')}</p>
      {/* Taking over hands the decisions to the player where they can make
          them, and never freezes the plant: the shift keeps its pace. Running
          the demo again from that panel reverses it. Working if Take over opens
          the season in Autonomy with the clock still running. */}
      {/* No aria-label: the visible words are the name in both wordings, so a
          voice-control user can say what they see (WCAG 2.5.3). */}
      <button
        type="button"
        className={`${button} ${compact ? 'max-w-full bg-slate-950 shadow-lg' : 'mt-2'}`}
        onClick={() => {
          automatic.pause();
          openAutonomy();
          // 5.11: the player is Packing; the camera goes to the packing line
          // (walk mode has no camera controller, so it is left first).
          if (useUIStore.getState().fpsMode) useUIStore.getState().setFpsMode(false);
          const packingIndex = CAMERA_PRESETS.findIndex((preset) => preset.name === 'Packing');
          if (packingIndex >= 0) useCameraStore.getState().setPreset(packingIndex);
        }}
      >
        {compact ? t('takeOverCompact') : t('takeOver')}
      </button>
    </aside>
  );
}
