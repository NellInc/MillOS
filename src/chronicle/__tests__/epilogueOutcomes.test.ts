/**
 * The epilogue tells what the mill became, won and built (CS3), and every line
 * of that is reached in seeded play on the plant as measured.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { DEFAULT_CHARTER } from '../charter';
import {
  canAfford,
  choiceAvailable,
  chooseEventOption,
  closeShift,
  createInitialState,
  planImprovement,
  signCharter,
  startInstall,
  type ChronicleState,
} from '../engine';
import {
  EPILOGUE_SECTIONS,
  epilogue,
  epilogueSlides,
  GOVERNANCE_EPILOGUE_SECTIONS,
  localizedEpilogue,
  OUTCOME_EPILOGUE_SECTIONS,
  SEASON_EPILOGUE_SECTIONS,
} from '../epilogue';
import { epilogueKey } from '../epilogue.messages';
import { EVENT_DECK } from '../eventDeck';
import { MEASURED_PLANT } from '../measuredPlant';
import { IMPROVEMENTS } from '../plans';
import { chronicleChance } from '../rng';
import type { Charter } from '../types';

const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };

/** One seeded player on the measured plant: some build and ship well, some do neither. */
function play(seed: number, charter: Partial<Omit<Charter, 'seed'>> = {}): ChronicleState {
  const skill = chronicleChance(seed, 'test-skill', 0);
  let state = signCharter(
    createInitialState(),
    { ...DEFAULT_CHARTER, ...charter },
    seed,
    baseline
  ).state;
  for (let i = 0; state.status === 'active'; i++) {
    const energyCost = MEASURED_PLANT.shiftEnergyCost;
    state = closeShift(
      state,
      {
        report: {
          id: `outcome-${seed}-${i}`,
          grade: skill > 0.4 ? 'A' : 'C',
          endedAtMinute: (i + 1) * 480,
          metrics: {
            revenue: MEASURED_PLANT.shiftNet + energyCost,
            energyCost,
            automationCost: 0,
            wasteCost: 0,
            maintenanceCost: 0,
            demurrageCost: 0,
            latePenalties: 0,
            // From half the measured pace to a quarter over it.
            dispatchedKg: Math.round(MEASURED_PLANT.shiftKg * (0.5 + 0.75 * skill)),
            qualityFailureKg: skill < 0.3 && i % 4 === 0 ? 500 : 0,
            incidentsResolved: 0,
            automaticActions: 0,
            commitmentMinutes: 480,
          },
        },
        orders: [],
        incidents: [],
        challengeActive: false,
        challengeHistory: [],
        qcTests: skill > 0.2 ? [{ id: `qc-${seed}-${i}`, passed: true }] : [],
      },
      EVENT_DECK
    ).state;
    if (skill < 0.2) continue;
    for (const pending of state.pendingEvents) {
      const event = EVENT_DECK.find((candidate) => candidate.id === pending.eventId);
      const choice = event?.choices.find(
        (option) => choiceAvailable(state, option) && canAfford(state, option.cost)
      );
      if (choice)
        state = chooseEventOption(state, pending.instanceId, choice.id, 'player', EVENT_DECK).state;
    }
    for (const plan of [...IMPROVEMENTS].sort((a, b) => a.installCost - b.installCost)) {
      state = planImprovement(state, plan.id).state;
      state = startInstall(state, plan.id, 'player').state;
    }
  }
  return state;
}

const texts = (entries: ReturnType<typeof epilogue>) =>
  Object.fromEntries(entries.map((entry) => [entry.id, entry.text]));

describe('what the mill became, won and built', () => {
  afterEach(() => setLocale('en'));

  it('reaches every outcome slide in 300 seeded chronicles', () => {
    const shown = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const state = play(seed, { length: seed % 2 ? 'short' : 'full' });
      for (const { text } of epilogueSlides(state)) shown.add(text);
    }
    const missing = OUTCOME_EPILOGUE_SECTIONS.flatMap(({ id, slides }) =>
      slides.flatMap(({ text }, index) =>
        shown.has(epilogueKey(text) ?? '') ? [] : [`${id}:${index}`]
      )
    );
    expect(missing).toEqual([]);
  });

  it('gives every slide a key of its own, since a kept record names it by that', () => {
    const lines = [
      ...OUTCOME_EPILOGUE_SECTIONS,
      ...EPILOGUE_SECTIONS,
      ...GOVERNANCE_EPILOGUE_SECTIONS,
      ...SEASON_EPILOGUE_SECTIONS,
    ].flatMap((section) => (section.slides as readonly { text: string }[]).map(({ text }) => text));
    const keys = lines.map(epilogueKey);
    expect(keys).not.toContain(undefined);
    expect(new Set(keys).size).toBe(lines.length);
  });

  it('differs in at least three places when only the medals, plans and era differ', () => {
    const ended = play(5, { length: 'short' });
    const poor: ChronicleState = {
      ...ended,
      era: 'village',
      improvements: [],
      trials: ended.trials.map((trial) => ({ ...trial, phase: 'failed', medal: null })),
    };
    const rich: ChronicleState = {
      ...poor,
      era: 'district',
      improvements: [
        {
          id: 'grain-dryer',
          phase: 'installed',
          contractorId: null,
          startedShift: 9,
          completesShift: 12,
          paidFund: 100,
          effectScale: 1,
          initiatedBy: 'player',
        },
        {
          id: 'moisture-meters',
          phase: 'installed',
          contractorId: null,
          startedShift: 1,
          completesShift: 3,
          paidFund: 60,
          effectScale: 1,
          initiatedBy: 'player',
        },
      ],
      trials: poor.trials.map((trial) =>
        trial.id === 'wet_harvest'
          ? { ...trial, phase: 'passed', medal: 'silver' }
          : trial.id === 'grid_winter'
            ? { ...trial, phase: 'passed', medal: 'gold' }
            : trial
      ),
    };
    expect(rich.marks).toEqual(poor.marks);
    for (const locale of ['en', 'pt-BR'] as const) {
      setLocale(locale);
      const [a, b] = [texts(localizedEpilogue(poor)), texts(localizedEpilogue(rich))];
      const changed = Object.keys(b).filter((id) => a[id] !== b[id]);
      expect(changed).toEqual(expect.arrayContaining(['era', 'trials', 'works']));
    }
    setLocale('en');
    const told = texts(localizedEpilogue(rich));
    expect(told.era).toContain('a district mill');
    expect(told.trials).toContain('Grid Winter');
    expect(told.trials).toContain('gold');
    expect(told.works).toContain('grain dryer');
    setLocale('pt-BR');
    const contado = texts(localizedEpilogue(rich));
    expect(contado.era).toContain('como moinho distrital');
    expect(contado.trials).toContain('ouro');
    expect(contado.works).toContain('secador de grãos');
    expect(Object.values(contado).join(' ')).not.toMatch(/\{\w+\}/);
  });

  it('tells of no trials under a charter that has none', () => {
    const state = play(8, { mode: 'no_trials', length: 'short' });
    expect(epilogue(state).some((entry) => entry.id === 'trials')).toBe(false);
  });
});
