import { describe, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../charter';
import {
  chooseEventOption,
  closeShift,
  createInitialState,
  signCharter,
  type ChronicleState,
} from '../engine';
import { ERAS, IMPROVEMENTS } from '../plans';
import { chronicleShifts } from '../schedule';
import { FEDERATION_ADMINISTRATOR_EVENT_ID } from '../stewardDeck';
import type { ImprovementProgress } from '../types';
import { OFFER_DECK } from './administratorOffer';
import { pinEvidence } from './chronicleRun';

// The last close settles what the chronicle still owes. Working if the closing QC
// review counts for the era, nobody is said to have run a mill they never reached,
// and a plan is said to cost upkeep only when it does.
const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };
const signed = (): ChronicleState =>
  signCharter(createInitialState(), { ...DEFAULT_CHARTER, mode: 'no_trials' }, 11, baseline).state;
const lastShift = chronicleShifts(signed().charter) - 1;
const plan = (
  id: string,
  phase: ImprovementProgress['phase'],
  completesShift: number
): ImprovementProgress => ({
  id,
  phase,
  contractorId: null,
  startedShift: 0,
  completesShift,
  paidFund: 0,
  effectScale: 1,
  initiatedBy: 'player',
});
const close = (state: ChronicleState) =>
  closeShift(state, pinEvidence(11, state.shift, 3000), OFFER_DECK).state;

describe('the closing shift', () => {
  const regional = ERAS.find((era) => era.id === 'regional')!;
  const waiting = (): ChronicleState => {
    const state = signed();
    return {
      ...state,
      shift: lastShift,
      era: ERAS[ERAS.indexOf(regional) - 1].id,
      improvements: IMPROVEMENTS.slice(0, regional.requires.improvements).map((p) =>
        plan(p.id, 'installed', 1)
      ),
      ledger: {
        ...state.ledger,
        fund: { ...state.ledger.fund, charter: 9000 },
        knowHow: { ...state.ledger.knowHow, grades: 900 },
      },
      certifier: {
        score: regional.minStanding! * 100 - 5,
        suspended: false,
        review: { batches: 5, hundredths: 40 },
      },
    };
  };

  it('reads the era again after the QC review filed with it', () => {
    const ended = close(waiting());
    expect(ended.status).toBe('ended');
    expect(ended.certifier.score).toBeGreaterThanOrEqual(regional.minStanding! * 100);
    expect(ended.era).toBe('regional');
  });

  it('leaves the era where it was when the review does not bring the standing', () => {
    const state = waiting();
    const ended = close({ ...state, certifier: { score: 200, suspended: false } });
    expect(ended.era).toBe(state.era);
  });

  it('does not say an administrator ran a mill whose chronicle was over', () => {
    const offered = (shift: number): ChronicleState => ({
      ...signed(),
      shift,
      pendingEvents: [
        {
          instanceId: 'offer',
          eventId: FEDERATION_ADMINISTRATOR_EVENT_ID,
          appearedShift: shift - 1,
          lapsesShift: shift + 1,
        },
      ],
    });
    const ended = close(offered(lastShift));
    expect(ended.status).toBe('ended');
    expect(ended.pendingEvents).toEqual([]);
    expect(Object.keys(ended.marks)).not.toContain('administered');
    // Accepted while there are shifts left, it still arrives.
    const taken = chooseEventOption(offered(20), 'offer', 'accept', 'player', OFFER_DECK).state;
    expect(Object.keys(taken.marks)).toContain('administered');
  });
});

describe('a plan coming into service', () => {
  it.each([
    ['with upkeep', (upkeep: number) => upkeep > 0, 'its upkeep now applies'],
    ['without upkeep', (upkeep: number) => upkeep === 0, 'The plan is in service.'],
  ])('%s says what it costs', (_name, wanted, text) => {
    const definition = IMPROVEMENTS.find((p) => wanted(p.upkeep))!;
    // A commissioning snag puts it back one shift, so a few closes are allowed.
    let state: ChronicleState = {
      ...signed(),
      shift: 5,
      improvements: [plan(definition.id, 'installing', 6)],
    };
    const title = `${definition.label} installed`;
    for (let i = 0; i < 4 && !state.notices.some((n) => n.title === title); i++)
      state = close(state);
    expect(state.notices.find((n) => n.title === title)?.body).toContain(text);
    expect(state.notices.find((n) => n.title === title)?.body.includes('upkeep')).toBe(
      definition.upkeep > 0
    );
  });
});
