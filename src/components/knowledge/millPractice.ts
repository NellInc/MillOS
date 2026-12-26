import { createMaterialFlowStore, useMaterialFlowStore } from '../../stores/materialFlowStore';
import { airBalance } from '../../simulation/airBalance';
import { customerFit, flourProfile } from '../../simulation/flourProfile';
import { alarmLoad } from '../../scada/alarmReview';
import { formatFixed as n } from '../../i18n';
import { cases, type Case } from './caseList';
import type { schoolCopy } from './MillSchool.messages';

export { cases, type Case };

// Freeze the figures, never the running mill. The clone contains no live actions.
export function transferRun(id: Case) {
  // The held-out conditions are independent of the practice sequence.
  return practiceRun(id, ['grey', 'bakers', 'mass', 'near'].includes(id), true);
}

export function practiceRun(id: Case, second: boolean, transfer = false) {
  const base = {
    moisturePct: 14,
    proteinPct: transfer ? 11 : 10.5,
    rate: 1,
    sieveEfficiency: 95,
    restHours: 12,
  };
  const higher = { ...base, moisturePct: 12, proteinPct: transfer ? 12.5 : 13 };
  const shortRest = transfer && id === 'grey' ? 6 : 2;
  const trialInput =
    id === 'wheat' || (id === 'grey' && second) || (id === 'partner' && transfer)
      ? { ...base, restHours: shortRest }
      : id === 'grey'
        ? { ...base, sieveEfficiency: 70 }
        : (id === 'partner' || id === 'bakers') && !second
          ? higher
          : base;
  const biscuit = flourProfile(base);
  const bread = flourProfile(higher);
  const short = flourProfile({ ...base, restHours: shortRest });

  const pair = second ? [biscuit, bread] : [bread, biscuit];
  const feed = second ? 5 : 10;
  const fan = airBalance(feed, second ? 0 : transfer ? 0.55 : 0.7);
  const control = airBalance(feed, 0);
  const alarms = second ? alarmLoad(10, 10) : transfer ? alarmLoad(9, 11) : alarmLoad(4, 14);
  const hours = transfer ? 12 : second ? 4 : 14;
  const lot = transfer && id === 'partner' ? short : second ? biscuit : bread;
  const values = {
    grey: [flourProfile(trialInput), biscuit],
    wheat: [short, biscuit],
    bakers: pair,
    partner: [lot, biscuit],
  };
  // Exercise manifest, in tonnes. Already on the truck is part of its capacity.
  const owed = second ? 6 : 4;
  const answers = {
    dispatch: owed <= 5 ? 0 : 1,
    grey: second ? 1 : 0,
    wheat: hours >= base.restHours && customerFit(biscuit, 'biscuit') ? 0 : 1,
    bakers: customerFit(pair[0], 'bread') && customerFit(pair[1], 'biscuit') ? 0 : 1,
    energy: fan.deliveredTph < feed ? 0 : 1,
    noise: alarms.flood ? 1 : 0,
    partner: customerFit(lot, 'biscuit') ? 0 : 1,
    near: second ? 1 : 0,
    mass: 0,
  };
  let balance;
  if (id === 'mass') {
    // A stopped or empty line can have two zero accounts. Use a fresh
    // exercise mill when the live copy cannot produce a unique answer.
    for (const trial of [
      createMaterialFlowStore(useMaterialFlowStore.getState()),
      createMaterialFlowStore(),
    ]) {
      // Hold out a later ledger, after several discharges. A change in
      // tick speed alone can still give the same first parcel of bran.
      let discharges = 0;
      for (let i = 0; i < 360; i++) {
        const before = trial.getState().byproductKg;
        trial.getState().tickMaterialFlow(0.5, transfer ? 0.75 : 1);
        const state = trial.getState();
        if (state.byproductKg > before) discharges++;
        if (state.byproductKg <= 0 || (transfer && discharges < 4)) continue;
        balance = state.getMaterialBalance();
        if (
          Math.abs(balance.errorKg) < 0.005 &&
          balance.inTransitKg > 1 &&
          Math.abs(balance.inTransitKg - balance.byproductKg) > 1
        )
          break;
        balance = undefined;
      }
      if (balance) break;
    }
    // Omit one ledger account from the clerk's return.
    answers.mass = second ? 1 : 0;
  }
  return {
    id,
    second,
    transfer,
    owed,
    trialInput,
    base,
    higher,
    values,
    feed,
    fan,
    control,
    alarms,
    hours,
    balance,
    answer: answers[id],
  };
}
export type Run = ReturnType<typeof practiceRun>;

export function figures(run: Run) {
  const { id, second, values, feed, fan, control, alarms, hours, balance: b } = run;
  const p = id in values ? values[id as keyof typeof values][0] : undefined;
  const q = id in values ? values[id as keyof typeof values][1] : undefined;
  const sample = (s: typeof p) =>
    s ? [n(s.proteinPct, 1), n(s.ashContent, 2), n(s.particleSize), n(s.damagedStarch, 1)] : [];
  const [protein, ash, size, damage] = sample(p);
  const [proteinB, ashB, sizeB, damageB] = sample(q);
  const omitted = b ? (second ? b.byproductKg : b.inTransitKg) : 0;
  return {
    owed: n(run.owed),
    protein,
    ash,
    size,
    damage,
    proteinB,
    ashB,
    sizeB,
    damageB,
    rest: n(run.trialInput.restHours),
    sieve: n(run.trialInput.sieveEfficiency),
    hours: n(hours),
    feed: n(feed),
    kw: n(fan.fanKw, 1),
    out: n(fan.deliveredTph, 1),
    cost: n(fan.fanKw / fan.deliveredTph, 2),
    ref: n(control.fanKw / control.deliveredTph, 2),
    minute: n(alarms.minute),
    ten: n(alarms.tenMinutes),
    input: n(b?.expectedKg ?? 0, 1),
    reported: n((b?.accountedKg ?? 0) - omitted, 1),
    transit: n(b?.inTransitKg ?? 0, 1),
    bran: n(b?.byproductKg ?? 0, 1),
    wrongResidual: n(
      Math.abs(
        (b?.errorKg ?? 0) + omitted - (second ? (b?.inTransitKg ?? 0) : (b?.byproductKg ?? 0))
      ),
      1
    ),
    missing: n(omitted, 1),
    error: n(b?.errorKg ?? 0, 2),
  };
}

export const checks = ['A', 'B', 'C'] as const;
type SchoolKey = keyof typeof schoolCopy.en;

/** What the case's record `i` is called. */
export const recordKey = (id: Case, i: number): SchoolKey => `${id}${checks[i]}`;

/** What it says on this run: the near miss has records of its own later on. */
export function evidenceKey(run: Run, i: number): SchoolKey {
  if (run.id === 'near' && run.transfer)
    return (['nearTransfer1', 'nearTransfer2', 'nearTransfer3'] as const)[i];
  if (run.id === 'near' && run.second && i === 2) return 'later';
  return `${run.id}${([1, 2, 3] as const)[i]}`;
}

/** The two decisions a case offers. */
export const decisionKey = (id: Case, i: number): SchoolKey => (i === 0 ? `${id}X` : `${id}Y`);
