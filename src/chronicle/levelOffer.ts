/**
 * The one matter the AI partner may raise about its own level (finding GW2): to
 * settle routine events once the player has taken its advice on five running, or
 * to ask first once the player has reversed two of its initiatives running.
 *
 * It is read from what the Chronicle records anyway, and nothing is written
 * until the player answers. No event is priced again afterwards, so an offer
 * says what was answered or reversed and never who was right. It stands for the
 * shift after the one that completed its run; left alone it goes, and as many
 * again must follow before the next.
 */
import { canReverse, setDelegation, type ChronicleState, type Step } from './engine';
import type { ChronicleEventDefinition, DelegationLevel } from './types';

export interface LevelOffer {
  because: 'agreed' | 'reversed';
  count: number;
  level: DelegationLevel;
}

const RUN: Record<LevelOffer['because'], number> = { agreed: 5, reversed: 2 };

interface Fact {
  yes: boolean;
  shift: number;
}

/** The facts running up to the last close, if that close's shift completed a run of `need`. */
function completedRun<F extends Fact>(state: ChronicleState, facts: F[], need: number): F[] | null {
  const run: F[] = [];
  for (const fact of facts) {
    if (fact.shift < (state.levelAnsweredShift ?? 0) || fact.shift >= state.shift) continue;
    if (fact.yes) run.push(fact);
    else run.length = 0;
  }
  const before = run.filter(({ shift }) => shift < state.shift - 1).length;
  return Math.floor(run.length / need) > Math.floor(before / need) ? run : null;
}

export function levelOffer(
  state: ChronicleState,
  deck: readonly ChronicleEventDefinition[]
): LevelOffer | null {
  // The federation's administrator sets the level while it is in charge.
  if (state.status !== 'active' || state.governance.administration) return null;
  if (state.delegation === 0) {
    const answers = state.eventHistory.flatMap((entry) => {
      const event = deck.find(({ id }) => id === entry.eventId);
      if (!event?.routine) return [];
      const advised = event.choices.find(({ id }) => id === entry.choiceId)?.aiRecommended;
      return [{ yes: entry.actor === 'player' && advised === true, shift: entry.shift }];
    });
    const run = completedRun(state, answers, RUN.agreed);
    return run && { because: 'agreed', count: run.length, level: 1 };
  }
  // One that can still be reversed has not come out either way.
  const steps = state.initiatives
    .filter((entry) => entry.reversible && !canReverse(state, entry))
    .map(({ kind, reversed, reversedShift, shift }) => ({
      kind,
      yes: reversed,
      shift: reversedShift ?? shift,
    }));
  const run = completedRun(state, steps, RUN.reversed);
  if (!run) return null;
  const level = run.slice(-RUN.reversed).every(({ kind }) => kind === 'install') ? 2 : 1;
  return level < state.delegation ? { because: 'reversed', count: run.length, level } : null;
}

/** The player's answer to the open offer. Only what follows it counts towards another. */
export function answerLevelOffer(
  state: ChronicleState,
  yes: boolean,
  deck: readonly ChronicleEventDefinition[]
): Step {
  const offer = levelOffer(state, deck);
  if (!offer) return { state, commands: [] };
  const step = yes ? setDelegation(state, offer.level) : { state, commands: [] };
  return { ...step, state: { ...step.state, levelAnsweredShift: state.shift } };
}
