import { describe, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../charter';
import {
  chooseEventOption,
  closeShift,
  createInitialState,
  reverseInitiative,
  setDelegation,
  signCharter,
  type ChronicleState,
  type EventRecord,
} from '../engine';
import { EVENT_DECK } from '../eventDeck';
import { answerLevelOffer, levelOffer } from '../levelOffer';
import type { ForecastState, Initiative } from '../types';
import { pinEvidence } from './chronicleRun';

const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };
const signed = (over: Partial<ChronicleState> = {}): ChronicleState => ({
  ...signCharter(createInitialState(), DEFAULT_CHARTER, 3, baseline).state,
  ...over,
});
const offer = (state: ChronicleState) => levelOffer(state, EVENT_DECK);

const routine = EVENT_DECK.filter(
  (event) => event.routine && event.choices.some((choice) => !choice.aiRecommended)
);
/** A routine event as it stands in the record, by the partner's advice or against it. */
const answered = (
  shift: number,
  advised = true,
  actor: EventRecord['actor'] = 'player'
): EventRecord => {
  const event = routine[shift % routine.length];
  const choice = event.choices.find((c) => Boolean(c.aiRecommended) === advised)!;
  return { eventId: event.id, shift, choiceId: choice.id, actor };
};
const five = [1, 2, 4, 5, 7].map((shift) => answered(shift));

describe('the partner’s offer to settle routine events', () => {
  it('comes once at the close after the fifth running, and goes at the next', () => {
    const state = signed({ eventHistory: five });
    expect(offer({ ...state, shift: 7 })).toBeNull();
    expect(offer({ ...state, shift: 8 })).toEqual({ because: 'agreed', count: 5, level: 1 });
    expect(offer({ ...state, shift: 9 })).toBeNull();
    const longer = signed({ eventHistory: [...five, answered(9), answered(10)] });
    expect(offer({ ...longer, shift: 11 })).toBeNull();
    const ten = [9, 10, 12, 13, 14].map((shift) => answered(shift));
    expect(offer(signed({ eventHistory: [...five, ...ten], shift: 15 }))?.count).toBe(10);
  });

  it('is not made where one of the five went against the advice, lapsed or was the partner’s', () => {
    const other = [
      answered(4, false),
      answered(4, true, 'chronicle'),
      answered(4, true, 'ai-partner'),
    ];
    for (const entry of other)
      expect(
        offer(signed({ eventHistory: [...five.slice(0, 2), entry, ...five.slice(3)], shift: 8 }))
      ).toBeNull();
  });

  it('passes over events that are not routine', () => {
    const ruling = EVENT_DECK.find((event) => !event.routine)!;
    const between = {
      eventId: ruling.id,
      shift: 5,
      choiceId: ruling.choices[0].id,
      actor: 'player' as const,
    };
    const eventHistory = [...five.slice(0, 4), between, five[4]];
    expect(offer(signed({ eventHistory, shift: 8 }))?.count).toBe(5);
  });

  it('is not made to a mill that has granted it, that has ended, or under an administrator', () => {
    const state = signed({ eventHistory: five, shift: 8 });
    expect(offer({ ...state, delegation: 1 })).toBeNull();
    expect(offer({ ...state, status: 'ended' })).toBeNull();
    const governance = {
      ...state.governance,
      administration: { previousDelegation: 0 },
    } as unknown as ChronicleState['governance'];
    expect(offer({ ...state, governance })).toBeNull();
  });

  it('accepted, sets the level; declined, waits for five more', () => {
    const state = signed({ eventHistory: five, shift: 8 });
    const yes = answerLevelOffer(state, true, EVENT_DECK).state;
    expect(yes.delegation).toBe(1);
    expect(offer(yes)).toBeNull();
    const no = answerLevelOffer(state, false, EVENT_DECK).state;
    expect(no.delegation).toBe(0);
    expect(offer(no)).toBeNull();
    const more = [8, 9, 10, 11].map((shift) => answered(shift));
    const four = { ...no, eventHistory: [...five, ...more] };
    for (let shift = 9; shift <= 12; shift++) expect(offer({ ...four, shift })).toBeNull();
    const again = { ...four, eventHistory: [...four.eventHistory, answered(12)], shift: 13 };
    expect(offer(again)?.count).toBe(5);
    // Nothing to answer, nothing written.
    expect(answerLevelOffer(four, true, EVENT_DECK).state).toBe(four);
  });

  it('is made to a player of a whole chronicle who takes its advice, and to no other', () => {
    const offers = (advised: boolean) => {
      let state = signed();
      const made: number[] = [];
      for (let i = 0; i < 30 && state.status === 'active'; i++) {
        state = closeShift(state, pinEvidence(3, i, 18_000), EVENT_DECK).state;
        if (offer(state)) made.push(state.shift);
        for (const pending of state.pendingEvents) {
          const event = EVENT_DECK.find(({ id }) => id === pending.eventId)!;
          const choice = event.choices.find((c) => Boolean(c.aiRecommended) === advised);
          if (choice)
            state = chooseEventOption(
              state,
              pending.instanceId,
              choice.id,
              'player',
              EVENT_DECK
            ).state;
        }
      }
      return made;
    };
    expect(offers(true).length).toBeGreaterThan(0);
    expect(offers(false)).toEqual([]);
  });
});

describe('the partner’s offer to ask first', () => {
  const step = (shift: number, over: Partial<Initiative> = {}): Initiative => ({
    id: `initiative-${shift}`,
    shift,
    kind: 'mitigation',
    targetId: `forecast-${shift}`,
    summary: 'Drain cleared ahead of the storm',
    reason: 'Within the delegated budget.',
    reversible: true,
    reversed: true,
    reversedShift: shift,
    ...over,
  });

  it('comes after two of its initiatives running were reversed', () => {
    const state = signed({ delegation: 3, initiatives: [step(3), step(5)] });
    expect(offer({ ...state, shift: 5 })).toBeNull();
    expect(offer({ ...state, shift: 6 })).toEqual({ because: 'reversed', count: 2, level: 1 });
    expect(offer({ ...state, shift: 7 })).toBeNull();
    const yes = answerLevelOffer({ ...state, shift: 6 }, true, EVENT_DECK).state;
    expect(yes.delegation).toBe(1);
    expect(offer(yes)).toBeNull();
  });

  it('gives up installs alone where only installs were reversed', () => {
    const installs = [step(3, { kind: 'install' }), step(5, { kind: 'install' })];
    expect(offer(signed({ delegation: 3, initiatives: installs, shift: 6 }))?.level).toBe(2);
    expect(offer(signed({ delegation: 2, initiatives: installs, shift: 6 }))).toBeNull();
  });

  it('does not count one that was left to stand, and waits for one still open', () => {
    const stood = step(4, { reversed: false, reversedShift: undefined });
    const state = signed({ delegation: 2, initiatives: [step(3), stood, step(5)], shift: 6 });
    expect(offer(state)).toBeNull();
    const forecast = {
      id: stood.targetId,
      status: 'pending',
      mitigated: true,
      mitigatedBy: 'ai-partner',
    } as unknown as ForecastState;
    expect(offer({ ...state, forecasts: [forecast] })?.count).toBe(2);
  });

  it('is fed by the player’s own press', () => {
    const forecast = {
      id: 'forecast-9',
      kind: 'storm',
      status: 'pending',
      mitigated: true,
      mitigatedBy: 'ai-partner',
      paidFund: 4,
    } as unknown as ForecastState;
    const state = signed({
      shift: 9,
      forecasts: [forecast],
      initiatives: [step(8), step(9, { reversed: false, reversedShift: undefined })],
    });
    const before = setDelegation(state, 2).state;
    const after = reverseInitiative(before, 'initiative-9').state;
    expect(after.initiatives.at(-1)).toMatchObject({ reversed: true, reversedShift: 9 });
    expect(offer({ ...after, shift: 10 })).toMatchObject({ because: 'reversed', count: 2 });
  });
});
