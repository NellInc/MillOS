/**
 * What a plan counts towards besides its own effect, read from the code that
 * uses it so a plan card can never promise a link that is gone (CS5): the long
 * night's fronts (longNight.ts), the event answers that ask for the plan
 * (eventDeck.ts, stewardDeck.ts) and the plans built on it (plans.ts). The
 * contracts a plan opens are read the same way by `PlanBuyer`, from
 * millTerms.ts `requiresPlan`.
 */
import { EVENT_DECK } from './eventDeck';
import { frontPreparedByPlan } from './longNight';
import { IMPROVEMENTS } from './plans';
import type { ChronicleCondition, FrontId, ImprovementId } from './types';

export interface PlanLinks {
  /** The long-night front the plan prepares. */
  front: FrontId | null;
  /** Event answers open only to a mill with the plan installed. */
  answers: Array<{ eventId: string; choiceId: string }>;
  /** Plans that need this one first. */
  plans: ImprovementId[];
}

const asksForPlan = (condition: ChronicleCondition | undefined, id: ImprovementId): boolean =>
  condition !== undefined &&
  (condition.plan === id || (condition.anyOf ?? []).some((option) => asksForPlan(option, id)));

export function planLinks(id: ImprovementId): PlanLinks {
  return {
    front: frontPreparedByPlan(id),
    answers: EVENT_DECK.flatMap((event) =>
      event.choices
        .filter((choice) => asksForPlan(choice.requires, id))
        .map((choice) => ({ eventId: event.id, choiceId: choice.id }))
    ),
    plans: IMPROVEMENTS.filter((plan) => plan.requires.includes(id)).map((plan) => plan.id),
  };
}
