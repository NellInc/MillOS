import { describe, expect, it } from 'vitest';
import { charterScore, DEFAULT_CHARTER, CHARTER_COLUMNS, UNSTORED_CHOICES } from '../charter';
import {
  contractorCandidates,
  contractorCostMultiplier,
  contractorInstallShifts,
  contractorSnagChance,
  TRAIT_DEFINITIONS,
  BASE_SNAG_CHANCE,
} from '../contractors';
import {
  CHRONICLE_SHIFTS,
  cropKindForYear,
  cropWheatPenalty,
  DEFAULT_QC_READINGS,
  qcReadingsForLots,
  stampDelivery,
} from '../cropYears';
import { chronicleEffect, NEUTRAL_EFFECT } from '../effects';
import { FORECAST_ISSUE_CHANCE, FORECAST_KINDS, FORECASTS, forecastChance } from '../forecasts';
import {
  economicsLines,
  emptyLedger,
  fundBalance,
  knowHowEarned,
  recordFund,
  recordKnowHow,
} from '../ledger';
import { ERAS, IMPROVEMENTS, improvementById, reachedEra } from '../plans';
import { planLinks } from '../planLinks';
import { chronicleChance, weightedPick } from '../rng';
import { gradeSetback, scoreChronicle } from '../scoring';
import {
  advanceTrial,
  challengeMedal,
  emptyTrialProgress,
  medalFor,
  nextMedalTarget,
  trialById,
} from '../trials';
import type { Charter, EraId, ImprovementProgress, TrialProgress } from '../types';
import { requiresPlan } from '../../simulation/millTerms';
import { MILL_RECIPES } from '../../stores/operationsCampaignStore';

const charter = (overrides: Partial<Charter> = {}): Charter => ({
  ...DEFAULT_CHARTER,
  seed: 42,
  ...overrides,
});

describe('seeded chance', () => {
  it('is deterministic per key and independent of draw order', () => {
    const a = chronicleChance(7, 'event', 3);
    chronicleChance(7, 'forecast', 3);
    expect(chronicleChance(7, 'event', 3)).toBe(a);
    expect(chronicleChance(8, 'event', 3)).not.toBe(a);
    for (let i = 0; i < 50; i++) {
      const value = chronicleChance(i, 'x', i);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
  it('picks by weight and returns null when nothing is weighted', () => {
    expect(weightedPick(['a', 'b'], (x) => (x === 'b' ? 1 : 0), 0.1)).toBe('b');
    expect(weightedPick(['a'], () => 0, 0.5)).toBeNull();
    // Draw at upper boundary never falls back to a zero-weight trailing item, and NaN weights are ignored.
    expect(weightedPick(['a', 'b'], (x) => (x === 'a' ? 1 : 0), 1)).toBe('a');
    expect(weightedPick(['a', 'b'], (x) => (x === 'a' ? Number.NaN : 2), 0.5)).toBe('b');
  });
});

describe('charter', () => {
  it('defaults to the beginner choices with no score bonus', () => {
    expect(charterScore(DEFAULT_CHARTER)).toBe(0);
    // A charter without a length is the full chronicle (item 4.2), and one without a mill is settled.
    const defaults = { ...UNSTORED_CHOICES, ...DEFAULT_CHARTER };
    for (const column of CHARTER_COLUMNS) {
      const chosen = column.options.find((o) => o.id === defaults[column.key]);
      expect(chosen?.score).toBe(0);
    }
  });
  it('scores the hardest charter at nine', () => {
    expect(
      charterScore({
        grain: 'marginal',
        plant: 'tired',
        customers: 'demanding',
        fortune: 'hard',
        mode: 'historical',
      })
    ).toBe(9);
  });
});

describe('crop years and the recipe thresholds', () => {
  it('opens on an ordinary year and gives a historical chronicle its wet second year', () => {
    expect(cropKindForYear(charter(), 0)).toBe('typical');
    expect(cropKindForYear(charter(), 1)).toBe('wet');
    expect(cropKindForYear(charter({ mode: 'sandbox' }), 0)).toBe('typical');
  });
  it('fails strong white but not community flour in a wet year, and every wheat recipe when sprouted', () => {
    // Read against the plant's ceiling, 99.5 (`productPathQuality`), not 100 (item 4.6).
    const wet = cropWheatPenalty({ index: 1, kind: 'wet', treated: false }, []);
    expect(99.5 - wet).toBeLessThan(MILL_RECIPES.strong_white.minimumQuality);
    expect(99.5 - wet).toBeGreaterThanOrEqual(MILL_RECIPES.community_flour.minimumQuality);
    const sprouted = cropWheatPenalty({ index: 2, kind: 'sprouted', treated: false }, []);
    expect(100 - sprouted).toBeLessThan(MILL_RECIPES.community_flour.minimumQuality);
    // Treatment, or the plan that relieves it, makes every recipe viable again.
    expect(
      100 - cropWheatPenalty({ index: 2, kind: 'sprouted', treated: true }, [])
    ).toBeGreaterThanOrEqual(MILL_RECIPES.strong_white.minimumQuality);
    expect(cropWheatPenalty({ index: 1, kind: 'wet', treated: false }, ['wet'])).toBe(0);
  });
  it('keeps the long-standing QC readings for unstamped lots and weights stamped ones by mass', () => {
    expect(qcReadingsForLots([{ amountKg: 100 }])).toEqual(DEFAULT_QC_READINGS);
    const dry = {
      cropYear: 0,
      kind: 'dry' as const,
      moisturePct: 11,
      proteinPct: 13,
      fallingNumberS: 350,
    };
    const wet = {
      cropYear: 1,
      kind: 'wet' as const,
      moisturePct: 16,
      proteinPct: 11,
      fallingNumberS: 250,
    };
    const readings = qcReadingsForLots([
      { crop: dry, amountKg: 100 },
      { crop: wet, amountKg: 300 },
    ]);
    expect(readings.moistureContent).toBe(14.8);
    expect(readings.grade).toBe('A');
  });
  it('stamps deliveries deterministically from the crop year', () => {
    const c = charter();
    const crop = { index: 1, kind: 'wet' as const, treated: false };
    expect(stampDelivery(c, crop, 3)).toEqual(stampDelivery(c, crop, 3));
    expect(stampDelivery(c, crop, 3).moisturePct).toBeGreaterThan(14.9);
  });
});

describe('contractors', () => {
  it('pairs one strength and one weakness from different groups within the Old Kingdom ranges', () => {
    for (let year = 0; year < 7; year++) {
      const offers = contractorCandidates(99, year);
      expect(offers).toHaveLength(3);
      expect(new Set(offers.map((o) => o.name)).size).toBe(3);
      for (const offer of offers) {
        expect(offer.strength.group).not.toBe(offer.weakness.group);
        for (const trait of [offer.strength, offer.weakness]) {
          const definition = TRAIT_DEFINITIONS.find((d) => d.id === trait.id)!;
          expect(trait.magnitude).toBeGreaterThanOrEqual(definition.min);
          expect(trait.magnitude).toBeLessThanOrEqual(definition.max);
        }
      }
    }
    expect(contractorCandidates(99, 2)).toEqual(contractorCandidates(99, 2));
  });
  it('applies traits to cost, speed and snag chance', () => {
    const offer = contractorCandidates(5, 0)[0];
    const thrifty = {
      ...offer,
      strength: { id: 'thrifty' as const, group: 'cost' as const, positive: true, magnitude: 20 },
    };
    expect(contractorCostMultiplier(thrifty)).toBeCloseTo(0.8);
    expect(contractorInstallShifts(null, 4)).toBe(6);
    expect(contractorSnagChance(null)).toBe(BASE_SNAG_CHANCE);
  });
});

describe('effects', () => {
  const installed = (id: string): ImprovementProgress => ({
    id,
    phase: 'installed',
    contractorId: null,
    startedShift: 0,
    completesShift: 0,
    paidFund: 0,
    effectScale: 1,
    initiatedBy: 'player',
  });
  const base = {
    charter: charter({ plant: 'working' }),
    era: 'village' as const,
    improvements: [] as ImprovementProgress[],
    modifiers: [],
    austerity: false,
    crop: { index: 0, kind: 'typical' as const, treated: false },
  };
  it('is neutral without a charter', () => {
    expect(chronicleEffect({ ...base, charter: null }, true)).toBe(NEUTRAL_EFFECT);
    expect(chronicleEffect(base, true)).toEqual({
      productionMultiplier: 1,
      energyMultiplier: 1,
      wearMultiplier: 1,
      qualityPenalty: 0,
      dryingEnergyMultiplier: 1,
    });
    // Non-finite quality penalty falls back to 0 (neutral), never 1.
    expect(
      chronicleEffect(
        {
          ...base,
          modifiers: [
            {
              id: 'm-nan',
              sourceId: 's',
              label: 'Corrupt',
              qualityPenalty: Number.NaN,
              remainingShifts: 1,
            },
          ],
        },
        true
      ).qualityPenalty
    ).toBe(0);
  });
  it('carries the drying multiplier through the effect, clamped to 0..1 (review 2, finding 2)', () => {
    const withModifier = (dryingEnergy: number) =>
      chronicleEffect(
        {
          ...base,
          modifiers: [
            { id: 'm', sourceId: 's', label: 'Mobile dryer', dryingEnergy, remainingShifts: 3 },
          ],
        },
        true
      ).dryingEnergyMultiplier;
    expect(withModifier(0)).toBe(0);
    expect(withModifier(0.5)).toBe(0.5);
    expect(withModifier(1.4)).toBe(1);
    expect(withModifier(-2)).toBe(0);
  });
  it('combines charter, plans, austerity and the crop year only for wheat', () => {
    const effect = chronicleEffect(
      {
        ...base,
        charter: charter({ plant: 'tired' }),
        improvements: [installed('vibration-monitoring'), installed('moisture-meters')],
        austerity: true,
        crop: { index: 1, kind: 'wet', treated: false },
      },
      true
    );
    expect(effect.wearMultiplier).toBeCloseTo(1.25 * 0.92 * 1.2, 5);
    expect(effect.productionMultiplier).toBeCloseTo(0.92, 5);
    // Wet 5 (item 4.6) less the meters' 1.
    expect(effect.qualityPenalty).toBe(4);
    const corn = chronicleEffect(
      { ...base, crop: { index: 1, kind: 'wet', treated: false } },
      false
    );
    expect(corn.qualityPenalty).toBe(0);
  });
});

describe('forecasts', () => {
  it('clamps chance and subtracts mitigation and plan relief', () => {
    const raw = forecastChance('severe_rain', { shift: 0, relief: 0, mitigated: false });
    const mitigated = forecastChance('severe_rain', { shift: 0, relief: 0.25, mitigated: true });
    expect(raw).toBeCloseTo(0.6);
    expect(mitigated).toBeLessThan(raw);
    expect(forecastChance('severe_rain', { shift: -5, relief: 0, mitigated: false })).toBe(0.05);
  });
});

describe('ledger', () => {
  it('sums signed sources and excludes spending from know-how earned', () => {
    let ledger = recordFund(emptyLedger(), 'charter', 300, false);
    ledger = recordFund(ledger, 'upkeep', -20);
    ledger = recordKnowHow(ledger, 'grades', 10);
    ledger = recordKnowHow(ledger, 'plans', -8);
    expect(fundBalance(ledger)).toBe(280);
    expect(knowHowEarned(ledger)).toBe(10);
    // Only a shift close turns the running tally into the last close's.
    expect(ledger.sinceCloseFund).toEqual({ upkeep: -20 });
    expect(ledger.lastShiftFund).toEqual({});
  });
  it('renders the plant economics as revenue in and costs out', () => {
    const lines = economicsLines({
      revenue: 1000,
      energyCost: 100,
      automationCost: 50,
      wasteCost: 0,
      maintenanceCost: 0,
      demurrageCost: 0,
      latePenalties: 25,
    });
    expect(lines[0]).toMatchObject({ key: 'revenue', value: 1000 });
    expect(lines.find((l) => l.key === 'energyCost')?.value).toBe(-100);
    expect(lines.some((l) => l.key === 'wasteCost')).toBe(false);
  });
});

describe('the four protective works (CS5)', () => {
  const works = ['drainage-works', 'aspiration-upgrade', 'standby-generator', 'haulage-agreement'];

  it('keeps each for no more than buying off every warning it is built against', () => {
    // Installed at mid-run, for the shifts that remain. A close issues a
    // warning at FORECAST_ISSUE_CHANCE, of any kind alike.
    const remaining = Math.ceil(CHRONICLE_SHIFTS / 2);
    const expected = (remaining * FORECAST_ISSUE_CHANCE) / FORECAST_KINDS.length;
    for (const id of works) {
      const plan = improvementById(id)!;
      const kinds = FORECAST_KINDS.filter((kind) => plan.forecastRelief?.[kind]);
      expect(kinds, id).toHaveLength(1);
      expect(plan.upkeep * remaining, id).toBeLessThanOrEqual(
        expected * FORECASTS[kinds[0]].mitigationCost
      );
    }
  });

  it('counts each towards something beyond the warning', () => {
    expect(planLinks('drainage-works')).toEqual({
      front: 'intake',
      answers: [{ eventId: 'evt-culvert-mason', choiceId: 'works-crew' }],
      plans: [],
    });
    expect(planLinks('standby-generator').front).toBe('floor');
    expect(planLinks('aspiration-upgrade').plans).toEqual(['sifter-retrofit']);
    expect(requiresPlan.carriers).toBe('haulage-agreement');
  });

  it('leaves every other plan its upkeep', () => {
    for (const plan of IMPROVEMENTS)
      if (!works.includes(plan.id)) expect(plan.upkeep, plan.id).toBeGreaterThan(0);
  });
});

describe('eras', () => {
  it('advances one era at a time and never backwards', () => {
    expect(reachedEra('village', 3, 40, 0, 'historical')).toBe('cooperative');
    expect(reachedEra('village', 12, 500, 0, 'historical')).toBe('cooperative');
    expect(reachedEra('district', 0, 0, 0, 'historical')).toBe('district');
    expect(reachedEra('cooperative', 6, 90, 1, 'historical')).toBe('district');
    // Without trials, know-how stands in for them.
    expect(reachedEra('cooperative', 6, 90, 0, 'no_trials')).toBe('cooperative');
    expect(reachedEra('cooperative', 6, 150, 0, 'no_trials')).toBe('district');
    expect(ERAS.map((e) => e.order)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('trials', () => {
  const wet = trialById('wet_harvest');
  const evidence = {
    dispatchedKg: 0,
    qualityFailureKg: 0,
    energyCost: 0,
    grade: 'A' as const,
    qcPassedThisShift: true,
    unresolvedHighIncident: false,
  };
  // Windows and tonnage from the measured plant (item 4.1): seven shifts, gold
  // with two to spare, silver with one; half the goal a shift passes in two.
  const half = wet.goal.kind === 'dispatch' ? wet.goal.kg / 2 : 0;
  it('grades by shifts to spare in the Predynastic manner', () => {
    expect(wet.durationShifts).toBe(7);
    expect(medalFor(wet, 1)).toBe('gold');
    expect(medalFor(wet, 5)).toBe('gold');
    expect(medalFor(wet, 6)).toBe('silver');
    expect(medalFor(wet, 7)).toBe('bronze');
    expect(nextMedalTarget(wet, 'bronze')).toEqual({ medal: 'silver', shiftsUsed: 6 });
  });
  it('passes, fails on a quality failure, and fails at the window', () => {
    let progress: TrialProgress = { ...emptyTrialProgress('wet_harvest'), phase: 'active' };
    progress = advanceTrial(wet, progress, { ...evidence, dispatchedKg: half });
    expect(progress.phase).toBe('active');
    const passed = advanceTrial(wet, progress, { ...evidence, dispatchedKg: half });
    expect(passed).toMatchObject({ phase: 'passed', medal: 'gold' });
    const failed = advanceTrial(wet, progress, {
      ...evidence,
      dispatchedKg: half,
      qualityFailureKg: 10,
    });
    expect(failed.phase).toBe('failed');
    let slow: TrialProgress = { ...emptyTrialProgress('wet_harvest'), phase: 'active' };
    for (let i = 0; i < wet.durationShifts; i++)
      slow = advanceTrial(wet, slow, { ...evidence, dispatchedKg: 100 });
    expect(slow.phase).toBe('failed');
    expect(slow.failureReason).toContain(
      `700 of ${half === 0 ? 0 : (half * 2).toLocaleString('en-GB')} kg`
    );
  });
  it('reads an idle window (no grade) as no evidence about the grade', () => {
    const graded = {
      ...wet,
      goal: { ...wet.goal, minAverageGrade: 'B' as const },
    } as typeof wet;
    let progress: TrialProgress = { ...emptyTrialProgress('wet_harvest'), phase: 'active' };
    progress = advanceTrial(graded, progress, { ...evidence, dispatchedKg: half });
    progress = advanceTrial(graded, progress, { ...evidence, grade: null });
    expect(progress).toMatchObject({ gradePoints: 4, gradedShifts: 1, shiftsUsed: 2 });
    const passed = advanceTrial(graded, progress, { ...evidence, dispatchedKg: half });
    expect(passed.phase).toBe('passed');
    // A save from before gradedShifts reads every shift used as graded.
    const legacy = advanceTrial(
      graded,
      { ...progress, gradedShifts: undefined, shiftsUsed: 1 },
      { ...evidence, grade: null }
    );
    expect(legacy.gradedShifts).toBe(1);
  });
  it('requires consecutive clean closes for the inspection', () => {
    const inspection = trialById('inspection');
    let progress: TrialProgress = { ...emptyTrialProgress('inspection'), phase: 'active' };
    progress = advanceTrial(inspection, progress, evidence);
    progress = advanceTrial(inspection, progress, { ...evidence, qcPassedThisShift: false });
    expect(progress.cleanCloses).toBe(0);
    progress = advanceTrial(inspection, progress, evidence);
    progress = advanceTrial(inspection, progress, evidence);
    expect(progress.phase).toBe('failed');
  });
  it('awards recovery challenge medals by minutes to spare', () => {
    expect(challengeMedal({ status: 'completed', deadlineMinute: 400, endedAtMinute: 200 })).toBe(
      'gold'
    );
    expect(challengeMedal({ status: 'completed', deadlineMinute: 400, endedAtMinute: 300 })).toBe(
      'silver'
    );
    expect(challengeMedal({ status: 'completed', deadlineMinute: 400, endedAtMinute: 390 })).toBe(
      'bronze'
    );
    expect(
      challengeMedal({ status: 'failed', deadlineMinute: 400, endedAtMinute: 410 })
    ).toBeNull();
  });
});

describe('scoring', () => {
  it('charges only sustained poor shifts and gives the mill a way back', () => {
    expect(gradeSetback([1, 0, 2, 1, 1])).toBe(0);
    expect(gradeSetback([1, 0, Number.NaN, 1])).toBe(1);
    const slump = Array(12).fill(1);
    expect(gradeSetback(slump)).toBe(3);
    expect(gradeSetback([...slump, 2])).toBe(2);
    expect(gradeSetback([...slump, 2, 3, 4])).toBe(0);
    const score = (gradePoints: number[]) =>
      scoreChronicle({
        charter: DEFAULT_CHARTER,
        trialMedals: ['gold'],
        challengeMedals: [],
        era: 'village',
        gradePoints,
        trainingMode: false,
      });
    expect(score(slump)).toMatchObject({ grades: 0, total: 3 });
    expect(score([4, 4, 4, 1, 1, 1]).grades).toBe(4);
    expect(score([1, 1, 1, 4, 4, 4]).grades).toBe(5);
  });

  it('ranks a perfect hard chronicle at the top and a bare one at the bottom', () => {
    const top = scoreChronicle({
      charter: {
        grain: 'marginal',
        plant: 'tired',
        customers: 'demanding',
        fortune: 'hard',
        mode: 'historical',
      },
      trialMedals: ['gold', 'gold', 'gold', 'gold', 'gold'],
      challengeMedals: ['gold', 'gold', 'gold', 'gold'],
      era: 'federated',
      gradePoints: [4, 4, 4],
      trainingMode: false,
      standing: 4,
      longNight: 3,
    });
    expect(top.total).toBe(15 + 9 + 12 + 8 + 9 + 4 + 3);
    expect(top.rank).toBe('the spirit of the millstream');
    // Part one's perfect run, without standing or the long night, is one rank short.
    const partOne = scoreChronicle({
      charter: {
        grain: 'marginal',
        plant: 'tired',
        customers: 'demanding',
        fortune: 'hard',
        mode: 'historical',
      },
      trialMedals: ['gold', 'gold', 'gold', 'gold', 'gold'],
      challengeMedals: ['gold', 'gold', 'gold'],
      era: 'federated',
      gradePoints: [4],
      trainingMode: false,
    });
    expect(partOne.total).toBe(53);
    expect(partOne.rank).toBe('the keeper of the millstream');
    const bare = scoreChronicle({
      charter: DEFAULT_CHARTER,
      trialMedals: [],
      challengeMedals: [],
      era: 'village',
      gradePoints: [],
      trainingMode: true,
    });
    expect(bare.total).toBe(0);
    expect(bare.rank).toBe('a sack-carrier');
    const guarded = scoreChronicle({
      charter: DEFAULT_CHARTER,
      trialMedals: [],
      challengeMedals: [],
      era: 'village',
      gradePoints: [Number.NaN, 3],
      standing: Number.NaN,
      longNight: Number.POSITIVE_INFINITY,
      trainingMode: false,
    });
    expect(guarded.grades).toBe(6);
    expect(guarded.standing).toBe(0);
    expect(guarded.longNight).toBe(0);
    expect(guarded.total).toBe(6);
  });

  // Review 2, finding 10: a 27-shift chronicle tops out at Regional, so the
  // top of its ladder is worth what Federated is in 63 shifts.
  it('scores an era as the share of its length’s own ladder', () => {
    const score = (id: EraId, charter: typeof DEFAULT_CHARTER) =>
      scoreChronicle({
        charter,
        trialMedals: [],
        challengeMedals: [],
        era: id,
        gradePoints: [],
        trainingMode: false,
      }).era;
    const short = { ...DEFAULT_CHARTER, length: 'short' as const };
    const era = (id: EraId) => [score(id, DEFAULT_CHARTER), score(id, short)];
    expect(era('village')).toEqual([0, 0]);
    expect(era('cooperative')).toEqual([3, 4]);
    expect(era('district')).toEqual([6, 8]);
    expect(era('regional')).toEqual([9, 12]);
    expect(era('federated')).toEqual([12, 12]);
  });

  it('ignores unknown or prototype-key medals and avoids negative zero in ledger balances', () => {
    const scored = scoreChronicle({
      charter: DEFAULT_CHARTER,
      trialMedals: ['gold', 'toString' as unknown as 'gold', 'platinum' as unknown as 'gold'],
      challengeMedals: ['silver', 'constructor' as unknown as 'silver'],
      era: 'village',
      gradePoints: [],
      trainingMode: false,
    });
    expect(scored.trials).toBe(3);
    expect(scored.challenges).toBe(2);
    expect(scored.total).toBe(5);

    const ledger = recordFund(emptyLedger(), 'events', -0.001);
    expect(Object.is(ledger.fund.events, 0)).toBe(true);
    expect(Object.is(fundBalance(ledger), 0)).toBe(true);
  });
});
