/**
 * The player's three choices about the clock (stores/playRhythmStore.ts):
 *
 * - Run on: play at the fastest pace, and return to the pace before it when the
 *   partner asks something new, a machine faults, an order is delivered or the
 *   shift ends. Any hold or chosen pace ends it too (gameSimulationStore).
 * - Stop after this shift: hold the clock ('shiftEnd') on the tick that files
 *   the shift's report, then switch itself off.
 * - Pause for questions: hold the clock ('question') on the tick a question
 *   opens, and release it the moment it is answered, booked or withdrawn.
 *
 * The tick only takes holds and ends Run on; it does not run while the clock is
 * held, so a question's release follows the proposal store. A question holds
 * once, on the tick it is raised: one the player walked past with P, one open
 * when the setting was switched on and one a save brought back never stop a
 * running clock.
 *
 * No way out is ever lost: P or any pace ends both holds (isPlayerHold), and a
 * release goes through releaseClock, which starts nothing a feature still holds.
 * Working if, with all three off, the step reads one store and does nothing.
 */
import { MAX_GAME_SPEED, STANDARD_GAME_SPEED } from '../simulation/pace';
import { onPlantRollback } from './plantStep';
import type { PartnerProposal } from '../simulation/partnerProposals';
import { useBreakdownStore } from '../stores/breakdownStore';
import {
  endRunOn,
  isPlayerHold,
  releasePlayerHolds,
  selectPaceUnderPause,
  useGameSimulationStore,
  type ClockHolder,
} from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import {
  openQuestions,
  usePartnerProposalStore,
  type PartnerProposalStore,
} from '../stores/partnerProposalStore';
import { usePlayRhythmStore } from '../stores/playRhythmStore';
import { routineIntake } from './partnerProposalRuntime';

/** What was already so when Run on began: only what is new since ends it. */
interface Marks {
  faults: ReadonlySet<string>;
  delivered: ReadonlySet<string>;
  report: string | undefined;
}
let runOnMarks: Marks | null = null;
let stopAfterReport: string | undefined;
/** The questions the present 'question' hold waits on. */
let pausedFor: readonly string[] = [];

const lastReportId = () => useOperationsCampaignStore.getState().reports.at(-1)?.id;

const readMarks = (): Marks => ({
  faults: new Set(useBreakdownStore.getState().activeBreakdowns.map((fault) => fault.id)),
  delivered: new Set(
    useOperationsCampaignStore
      .getState()
      .orders.filter((order) => order.status === 'fulfilled')
      .map((order) => order.id)
  ),
  report: lastReportId(),
});

/**
 * The questions put to the player: every open one, less what they told the
 * partner to settle, a routine lot under "ask me only when the grade is at
 * risk" and any kind since set to "decide and tell me".
 */
export function questionsForPlayer(
  {
    proposals,
    delegation,
    delegationChosen,
  }: Pick<
    PartnerProposalStore,
    'proposals' | 'delegation' | 'delegationChosen'
  > = usePartnerProposalStore.getState()
): PartnerProposal[] {
  return openQuestions(proposals).filter(
    (proposal) =>
      !(delegation[proposal.kind] === 'decide' && delegationChosen?.includes(proposal.kind)) &&
      !(delegation.intake === 'grade' && routineIntake(proposal))
  );
}

/**
 * Start Run on. A feature's hold refuses it, as it refuses a pace, and is
 * returned for the control to name. From the fastest pace it returns to
 * standard: returning to where it already is would do nothing.
 */
export function startRunOn(): ClockHolder | null {
  const sim = useGameSimulationStore.getState();
  if (usePlayRhythmStore.getState().runOnFrom !== null) return null;
  // Under a player's own pause too: the pause goes, the feature's hold stays.
  if (sim.gameSpeed === 0 && sim.clockHolds.some((hold) => !isPlayerHold(hold.holder)))
    return releasePlayerHolds();
  const before = selectPaceUnderPause(sim);
  const refused = sim.choosePace(MAX_GAME_SPEED);
  if (refused !== null) return refused;
  runOnMarks = readMarks();
  usePlayRhythmStore.setState({
    runOnFrom: before > 0 && before < MAX_GAME_SPEED ? before : STANDARD_GAME_SPEED,
  });
  // Rewrites the saved pace, which the line above has just changed.
  useGameSimulationStore.setState({});
  return null;
}

export function setStopAfterShift(on: boolean): void {
  if (on) stopAfterReport = lastReportId();
  usePlayRhythmStore.setState({ stopAfterShift: on });
}

export function setPauseForQuestions(on: boolean): void {
  usePlayRhythmStore.setState({ pauseForQuestions: on });
  if (!on) releaseQuestionHold();
}

function releaseQuestionHold(): void {
  pausedFor = [];
  while (useGameSimulationStore.getState().releaseClock('question')) {
    /* every acquisition */
  }
}

usePartnerProposalStore.subscribe(() => {
  if (!useGameSimulationStore.getState().clockHolds.some((hold) => hold.holder === 'question'))
    return;
  const waiting = questionsForPlayer();
  if (!waiting.some((proposal) => pausedFor.includes(proposal.id))) releaseQuestionHold();
});

function runOnIsOver(asked: boolean): boolean {
  if (asked) return true;
  if (!runOnMarks) {
    runOnMarks = readMarks();
    return false;
  }
  const { faults, delivered, report } = runOnMarks;
  return (
    lastReportId() !== report ||
    useBreakdownStore.getState().activeBreakdowns.some((fault) => !faults.has(fault.id)) ||
    useOperationsCampaignStore
      .getState()
      .orders.some((order) => order.status === 'fulfilled' && !delivered.has(order.id))
  );
}

/**
 * Once per tick, last, so a fault this tick raised is seen by it. The caller
 * skips it in benchmarks and replays.
 */
export function stepPlayRhythm(): void {
  const { runOnFrom, stopAfterShift, pauseForQuestions } = usePlayRhythmStore.getState();
  if (runOnFrom === null && !stopAfterShift && !pauseForQuestions) return;
  const marks = runOnMarks;
  const questions = pausedFor;
  onPlantRollback(() => {
    runOnMarks = marks;
    pausedFor = questions;
  });

  // Raised on this tick: a proposal carries the campaign minute it was raised at.
  const minute = useOperationsCampaignStore.getState().elapsedMinutes;
  const asked =
    runOnFrom !== null || pauseForQuestions
      ? questionsForPlayer().filter((proposal) => proposal.raisedAtMinute >= minute - 1e-9)
      : [];

  // First, so both holds below keep the pace before Run on.
  if (runOnFrom !== null && runOnIsOver(asked.length > 0)) endRunOn();

  if (stopAfterShift) {
    const report = lastReportId();
    if (report !== undefined && report !== stopAfterReport) {
      usePlayRhythmStore.setState({ stopAfterShift: false });
      useGameSimulationStore.getState().holdClock('shiftEnd');
    }
  }
  // Last, so the clock names the question first and the shift's end once it is answered.
  if (pauseForQuestions && asked.length > 0) {
    pausedFor = asked.map((proposal) => proposal.id);
    useGameSimulationStore.getState().holdClock('question');
  }
}
