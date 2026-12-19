import type { MaterialFlowState } from '../stores/materialFlowStore';
import { airBalance } from './airBalance';

export interface MeterFlow {
  grainKg: number;
  wheatKg: number;
  millFlourKg: number;
  sieveFeedKg: number;
  screenedKg: number;
  coProductKg: number;
  siftLossKg: number;
}

// Read each transformation once. A staged sifter may process yesterday's
// flour, so never divide its output by today's mill feed to quote extraction.
export function meterFlow(
  before: MaterialFlowState,
  after: MaterialFlowState
): MeterFlow | undefined {
  const count = after.processSequence - before.processSequence;
  if (before.sessionId !== after.sessionId || count < 0 || count > after.processGenealogy.length)
    return;
  const flow = {
    grainKg: 0,
    wheatKg: 0,
    millFlourKg: 0,
    sieveFeedKg: 0,
    screenedKg: 0,
    coProductKg: 0,
    siftLossKg: 0,
  };
  for (let i = after.processGenealogy.length - count; i < after.processGenealogy.length; i++) {
    const row = after.processGenealogy[i];
    const kind = after.machineBuffers.get(row.machineId)?.machineType;
    if (kind === 'roller_mill') {
      flow.grainKg += row.inputKg;
      if (row.inputType !== 'wheat_grain') continue;
      flow.wheatKg += row.inputKg;
      for (const output of row.outputs) {
        if (output.type === 'flour') flow.millFlourKg += output.amount;
        if (output.type === 'bran' || output.type === 'middlings')
          flow.coProductKg += output.amount;
      }
    } else if (kind === 'plansifter' && row.inputType === 'flour') {
      flow.sieveFeedKg += row.inputKg;
      flow.siftLossKg += row.wasteKg;
      for (const output of row.outputs)
        if (output.type === 'flour') flow.screenedKg += output.amount;
    }
  }
  return flow;
}

const empty = {
  grainKg: 0,
  wheatKg: 0,
  millFlourKg: 0,
  sieveFeedKg: 0,
  screenedKg: 0,
  coProductKg: 0,
  siftLossKg: 0,
  hours: 0,
  kwh: 0,
  cost: 0,
  fanKwh: 0,
  fanCost: 0,
};
export type ShiftMeter = typeof empty;
const fields = Object.keys(empty) as (keyof ShiftMeter)[];
export function validMeter(value: unknown): value is ShiftMeter {
  if (!value || typeof value !== 'object') return false;
  return fields.every((k) => {
    const n = (value as ShiftMeter)[k];
    return Number.isFinite(n) && n >= 0;
  });
}

// Already adjusted for both campaign and Chronicle. Cost is integrated at
// each tick's price. The clean-duct counterfactual is never billed twice.
export function stepMeter(
  previous: ShiftMeter | undefined,
  flow: MeterFlow,
  hours: number,
  kw: number,
  tariff: number
): ShiftMeter {
  const m = { ...(previous ?? empty) };
  if (!(hours > 0)) return m;
  for (const key of Object.keys(flow) as (keyof MeterFlow)[]) m[key] += flow[key];
  const fan = airBalance(flow.grainKg / 1000 / hours, 0).fanKw * hours;
  m.hours += hours;
  m.kwh += kw * hours;
  m.cost += kw * hours * tariff;
  m.fanKwh += fan;
  m.fanCost += fan * tariff;
  return m;
}
