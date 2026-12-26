// The shared driver documents the measurement model and runs no tests on import.
import {
  extractDockPredicates,
  extractRoster,
  LINE_RATE,
  runPolicy,
  type ArmResult,
  type Policy,
  type ShiftRow,
  type Arm,
  ARM_POLICY,
  sizeDecisions,
  round,
  TICK_SECONDS,
  RENDER_FRAME_SECONDS,
} from './plantDriver';
import { runWithDefaultSeason } from './seasonDriver';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { useProductionStore } from '../../stores/productionStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { FIRST_ORDER_ID, useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { dockState } from '../partnerProposalRuntime';
import { programmeRiskNow } from '../dockOutlookRuntime';
import {
  DELEGATION_EVIDENCE,
  priceOption,
  projectDock,
  PROPOSAL_KIND_IDS,
  SERVICE_CARD,
  type CommitmentFacts,
  type PartnerProposal,
  type ProposalKind,
} from '../../simulation/partnerProposals';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { shiftMargin } from '../../simulation/shiftReview';
import { grainValueOnSite } from '../../simulation/grainPrice';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import {
  duration as contractMinutes,
  result as contractResult,
  type Buyer,
} from '../../simulation/millTerms';
import { signCapacity } from '../millBook';

vi.setConfig({ testTimeout: 3_600_000 });

const OUT = process.env.MILLOS_PLANT_MEASURE_OUT;
/** Ten by the plan; MILLOS_PLANT_MEASURE_SHIFTS shortens a smoke run. */
const WHOLE_SHIFTS = Number(process.env.MILLOS_PLANT_MEASURE_SHIFTS ?? 10);
// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

function provenance() {
  const run = (cmd: string) => {
    try {
      return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return null;
    }
  };
  return {
    head: run('git rev-parse HEAD'),
    modifiedFiles: run('git status --porcelain')?.split('\n').filter(Boolean) ?? null,
    measuredAt: new Date().toISOString(),
  };
}

function table(result: ArmResult): string {
  const header =
    'shift key                   min  milled   packed  shipped ontime late  revenue  energy      net grd qfail  bkdn down idle';
  const lines = result.rows.map((r) =>
    [
      String(r.shift).padStart(5),
      r.shiftKey.padEnd(20),
      String(Math.round(r.windowMinutes)).padStart(4),
      String(Math.round(r.milledKg)).padStart(7),
      String(Math.round(r.packedKg)).padStart(8),
      String(Math.round(r.shippedKg)).padStart(8),
      String(r.ordersOnTime).padStart(6),
      String(r.ordersLate).padStart(4),
      String(Math.round(r.revenue)).padStart(8),
      String(Math.round(r.energyCost)).padStart(7),
      String(Math.round(r.net)).padStart(8),
      String(r.grade ?? '-').padStart(3),
      String(Math.round(r.qualityFailureKg)).padStart(5),
      String(r.breakdowns).padStart(5),
      String(Math.round(r.minutesAnyMachineDown)).padStart(4),
      String(Math.round(r.packerIdleMinutes)).padStart(4),
    ].join(' ')
  );
  return [
    `arm ${result.arm} (pace ${result.pace}, line rate ${result.lineRate})`,
    header,
    ...lines,
  ].join('\n');
}

const output: Record<string, unknown> = {
  instrument: 'src/systems/__tests__/plantMeasure.playtest.test.ts',
  pace: STANDARD_GAME_SPEED,
  lineRate: LINE_RATE,
  tickSeconds: TICK_SECONDS,
  renderFrameSeconds: RENDER_FRAME_SECONDS,
  definitions: {
    milledKg: 'grain fed into the roller mills (process-genealogy inputKg on roller_mill units)',
    packedKg: 'flour and semolina leaving the packers (process-genealogy outputs on packer units)',
    shippedKg: 'materialFlowStore.shippedKg delta over the window (departed manifests)',
    dispatchedKgReported: 'the shift report metrics.dispatchedKg (campaign credit)',
    net: 'shiftMargin(report.metrics): revenue less every cost line',
    minutesAnyMachineDown: 'game minutes with at least one machine in critical status',
    machineDownMinutes: 'sum over machines of game minutes in critical status',
    packerIdleMinutes: 'game minutes with zero packer flow',
    qualityFailureKg:
      'the shift report metrics.qualityFailureKg (shipped below the recipe minimum)',
    minProductQuality: 'lowest productionStore metrics.quality stamped on a tick in the window',
    shift0: 'the 10:00-14:00 opening window, partial; the ten whole shifts follow it',
  },
};

function writeOut() {
  if (OUT) writeFileSync(OUT, JSON.stringify(output, null, 1));
}

describe.skipIf(!OUT)('plant measurement at the standard pace', () => {
  // Parsed on first use, so a skipped run reads no source.
  let parsed: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>];
  const sources = () => (parsed ??= [extractRoster(), extractDockPredicates()]);
  const measure = (arm: Arm, pace: number, shifts: number) =>
    runPolicy(ARM_POLICY[arm], pace, shifts, ...sources());
  const arms: Partial<Record<Arm, ArmResult>> = {};

  it('runs arms a, b and c for ten whole shifts and writes what the plant did', () => {
    output.provenance = provenance();
    for (const arm of ['a', 'b', 'c'] as Arm[]) {
      arms[arm] = measure(arm, STANDARD_GAME_SPEED, WHOLE_SHIFTS);
      output.arms = arms;
      writeOut();
      process.stdout.write(`${table(arms[arm]!)}\n`);
    }
    for (const arm of ['a', 'b', 'c'] as Arm[]) {
      const result = arms[arm]!;
      expect(result.rows.filter((r) => !r.partial)).toHaveLength(WHOLE_SHIFTS);
      expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
      expect(result.end.genealogyRecordsOverflowTicks).toBe(0);
      // Cumulatively a mill cannot pack more than it milled or ship more than it packed.
      expect(result.totals.cumulativePackedKg).toBeLessThanOrEqual(
        result.totals.cumulativeMilledKg + 1
      );
      expect(result.totals.cumulativeShippedKg).toBeLessThanOrEqual(
        result.totals.cumulativePackedKg + 1
      );
    }
  });

  it('control: arm a run twice from identical state gives identical rows', () => {
    const again = measure('a', STANDARD_GAME_SPEED, WHOLE_SHIFTS);
    const first = arms.a ?? measure('a', STANDARD_GAME_SPEED, WHOLE_SHIFTS);
    const differing = first.rows.flatMap((row, i) =>
      (Object.keys(row) as (keyof ShiftRow)[])
        .filter((key) => row[key] !== again.rows[i]?.[key])
        .map((key) => ({ shift: i, key, first: row[key], second: again.rows[i]?.[key] }))
    );
    output.controlRepeat = { identical: differing.length === 0, differing };
    writeOut();
    expect(differing).toEqual([]);
    expect(again.rows).toEqual(first.rows);
  });

  it('control: one whole shift at pace 60 matches pace 30 in game-time totals', () => {
    const fast = measure('a', 60, 1);
    const standard = arms.a ?? measure('a', STANDARD_GAME_SPEED, WHOLE_SHIFTS);
    const [s30, f60] = [standard.rows[1], fast.rows[1]];
    const relative = (x: number, y: number) =>
      Math.max(Math.abs(x), Math.abs(y)) < 1e-9 ? 0 : Math.abs(x - y) / Math.max(Math.abs(x), 1);
    const compared = (
      [
        'windowMinutes',
        'gameMinutesTicked',
        'milledKg',
        'packedKg',
        'shippedKg',
        'revenue',
        'energyCost',
        'net',
      ] as const
    ).map((key) => ({
      key,
      pace30: s30[key],
      pace60: f60[key],
      difference: round((f60[key] as number) - (s30[key] as number), 2),
      relative: round(relative(f60[key] as number, s30[key] as number), 4),
    }));
    const cumulative = {
      pace30: {
        milledKg: round(standard.rows[0].milledKg + s30.milledKg),
        packedKg: round(standard.rows[0].packedKg + s30.packedKg),
        shippedKg: round(standard.rows[0].shippedKg + s30.shippedKg),
      },
      pace60: {
        milledKg: round(fast.rows[0].milledKg + f60.milledKg),
        packedKg: round(fast.rows[0].packedKg + f60.packedKg),
        shippedKg: round(fast.rows[0].shippedKg + f60.shippedKg),
      },
    };
    const tolerance = {
      windowMinutes: 'within one pace-60 tick (0.5 game minutes)',
      milledKg: 'within 2%',
      packedKg: 'within 2%',
      shippedKg: 'within one 5,000 kg truckload',
      energyCost: 'within 2%',
    };
    output.controlPace60 = {
      shift: s30.shiftKey,
      compared,
      cumulativeAtShiftEnd: cumulative,
      grades: { pace30: s30.grade, pace60: f60.grade },
      tolerance,
      fastRows: fast.rows,
    };
    writeOut();
    process.stdout.write(
      'pace-60 control (shift 1):\n' +
        compared
          .map((c) => `${c.key.padEnd(18)} 30x ${c.pace30}  60x ${c.pace60}  rel ${c.relative}`)
          .join('\n') +
        '\n'
    );
    expect(Math.abs(f60.windowMinutes - s30.windowMinutes)).toBeLessThanOrEqual(0.5);
    expect(relative(f60.milledKg, s30.milledKg)).toBeLessThanOrEqual(0.02);
    expect(relative(f60.packedKg, s30.packedKg)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(f60.shippedKg - s30.shippedKg)).toBeLessThanOrEqual(5000);
    expect(relative(f60.energyCost, s30.energyCost)).toBeLessThanOrEqual(0.02);
  });
});

// ---------------------------------------------------------------------------
// Levers: which floor levers move shipped kg (MILLOS_PLANT_LEVERS_OUT)
// ---------------------------------------------------------------------------

const LEVERS_OUT = process.env.MILLOS_PLANT_LEVERS_OUT;

describe.skipIf(!LEVERS_OUT)('plant levers on arm a at the standard pace', () => {
  it('measures mill downtime, line rate and routine service against arm a', () => {
    const sources: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>] = [
      extractRoster(),
      extractDockPredicates(),
    ];
    const base = ARM_POLICY.a;
    const policies: Policy[] = [
      { ...base, label: 'baseline a, line 0.8' },
      { ...base, label: 'rm-102 down 60', outage: { machineIds: ['rm-102'], minutes: 60 } },
      { ...base, label: 'rm-102 down 120', outage: { machineIds: ['rm-102'], minutes: 120 } },
      { ...base, label: 'rm-102 down 240', outage: { machineIds: ['rm-102'], minutes: 240 } },
      {
        ...base,
        label: 'rm-102+rm-103 down 240',
        outage: { machineIds: ['rm-102', 'rm-103'], minutes: 240 },
      },
      { ...base, label: 'line 0.6', lineRate: 0.6 },
      { ...base, label: 'line 1.0', lineRate: 1.0 },
      { ...base, label: 'line 1.2', lineRate: 1.2 },
      { ...base, label: 'service on prediction', service: true },
    ];
    const leverOutput: Record<string, unknown> = {
      instrument: output.instrument,
      pace: STANDARD_GAME_SPEED,
      definitions: {
        ...(output.definitions as Record<string, string>),
        idleNoOrder: 'packer flow zero, no open order',
        idleOwedPacked: 'packer flow zero, every owed kg already packed (the order book binds)',
        idleOwedUnpacked:
          'packer flow zero with owed kg unpacked (filling, changeover, starvation, a unit down)',
        runMillLimited:
          'packers running, mills nearest their rated capacity (processed / rate x plant s x speed)',
        runSifterLimited: 'packers running, sifters nearest their rated capacity',
        runPackerLimited: 'packers running, packers nearest their rated capacity',
        packerUtilisationRunning: 'mean packer processed / rated capacity while the line runs',
        stockWaitingForTruck: 'released packed stock owed to a customer, no truck at the door',
        truckLoading: 'shipping truck at the door, loading',
        truckWaitingForMaterial: 'shipping truck at the door, held waiting for product',
        outageMinutes: 'game minutes with a lever outage unit in critical status',
        servicePartsUsed: 'parts consumed by Maintain presses (one each)',
      },
      provenance: provenance(),
      levers: {} as Record<string, unknown>,
    };
    const results: ArmResult[] = [];
    for (const policy of policies) {
      const result = runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources);
      results.push(result);
      const baseline = results[0];
      const shiftDelta = result.rows.map((row, i) => ({
        shift: i,
        shippedKg: round(row.shippedKg - (baseline.rows[i]?.shippedKg ?? 0)),
        ordersOnTime: row.ordersOnTime - (baseline.rows[i]?.ordersOnTime ?? 0),
        ordersLate: row.ordersLate - (baseline.rows[i]?.ordersLate ?? 0),
        net: round(row.net - (baseline.rows[i]?.net ?? 0), 2),
        grade: `${baseline.rows[i]?.grade ?? '-'}>${row.grade ?? '-'}`,
      }));
      (leverOutput.levers as Record<string, unknown>)[policy.label] = {
        policy,
        result,
        againstBaseline: {
          shippedIdenticalEveryShift: result.rows.every(
            (row, i) => row.shippedKg === baseline.rows[i]?.shippedKg
          ),
          totalShippedDeltaKg: round(result.totals.shippedKg - baseline.totals.shippedKg),
          totalNetDelta: round(result.totals.net - baseline.totals.net, 2),
          shiftDelta,
        },
      };
      if (LEVERS_OUT) writeFileSync(LEVERS_OUT, JSON.stringify(leverOutput, null, 1));
      process.stdout.write(`${table(result)}\n`);
    }
    for (const result of results) {
      expect(result.rows.filter((r) => !r.partial)).toHaveLength(WHOLE_SHIFTS);
      expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    }
    // Every outage lever actually took its units down.
    for (const result of results.slice(1, 5))
      expect(result.totals.outageMinutes).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Demand and lead time: what makes the line matter (MILLOS_PLANT_DEMAND_OUT)
// ---------------------------------------------------------------------------

const DEMAND_OUT = process.env.MILLOS_PLANT_DEMAND_OUT;

describe.skipIf(!DEMAND_OUT)('plant demand and lead-time arms at the standard pace', () => {
  it('runs four arms per demand and lead-time setting and checks the four proofs', () => {
    const sources: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>] = [
      extractRoster(),
      extractDockPredicates(),
    ];
    const settings: Array<{
      name: string;
      demandScale: number;
      dueScale: number;
      lineRate?: number;
      packerRate?: number;
    }> = [
      { name: 'demand 1', demandScale: 1, dueScale: 1 },
      { name: 'demand 1.5', demandScale: 1.5, dueScale: 1 },
      { name: 'demand 2', demandScale: 2, dueScale: 1 },
      { name: 'demand 3', demandScale: 3, dueScale: 1 },
      { name: 'due 0.75', demandScale: 1, dueScale: 0.75 },
      { name: 'due 0.5', demandScale: 1, dueScale: 0.5 },
      // Packing capacity below the dock's: the line rate stands in for the
      // packer rate (packers are the rated bottleneck of the line), since
      // every stage scales with it and only packers limit while it runs.
      { name: 'demand 1, line 0.5', demandScale: 1, dueScale: 1, lineRate: 0.5 },
      { name: 'demand 1, line 0.4', demandScale: 1, dueScale: 1, lineRate: 0.4 },
      { name: 'demand 1, line 0.3', demandScale: 1, dueScale: 1, lineRate: 0.3 },
      { name: 'demand 1.5, line 0.5', demandScale: 1.5, dueScale: 1, lineRate: 0.5 },
      // The packers alone at line 0.5's packing capacity, every other stage as shipped.
      { name: 'demand 1, packer 15.625', demandScale: 1, dueScale: 1, packerRate: 15.625 },
    ].filter(
      (setting) =>
        !process.env.MILLOS_PLANT_DEMAND_ONLY ||
        process.env.MILLOS_PLANT_DEMAND_ONLY.split('|').includes(setting.name)
    );
    const demandOutput: Record<string, unknown> = {
      instrument: output.instrument,
      pace: STANDARD_GAME_SPEED,
      lineRate: LINE_RATE,
      provenance: provenance(),
      definitions: {
        armI: 'arm a (every programme accepted, repairs pressed) plus Maintain on every wear prediction',
        armII: 'arm i plus rm-102 down 240 game minutes mid-order in shift 2',
        armIII:
          'arm i plus rm-102 down 60 game minutes from the first dispatch wait in or after shift 2',
        armIV: 'arm a, no routine service',
        shortAtDue: 'orders with kg still unshipped at their due minute',
        tightestMarginMinutes: 'least (due - completed) game minutes over fulfilled orders',
        lineLimitedOpenOrder:
          'runMillLimited + runSifterLimited + runPackerLimited + idleOwedUnpacked (whole shifts)',
        idleOwedPacked: 'line idle with every owed kg packed: the dock or order book binds',
        grainRefusedKg: '15,000 kg per receiving transfer less what the emptiest silo took',
        noGrainMinutes: 'line plan source grain absent from the silos',
        blockedUnitMinutes: 'any mill, sifter or packer judged blocked (machineMotion)',
        qualityFirstBelow:
          'game minutes from the start until product quality first fell below 95/92/90',
      },
      settings: {} as Record<string, unknown>,
    };
    const all: ArmResult[] = [];
    for (const setting of settings) {
      const scaled = {
        demandScale: setting.demandScale,
        dueScale: setting.dueScale,
        lineRate: setting.lineRate ?? LINE_RATE,
        packerRate: setting.packerRate,
      };
      const serviced: Policy = { ...ARM_POLICY.a, ...scaled, service: true, label: '' };
      const policies: Policy[] = [
        { ...serviced, label: `${setting.name} / i serviced` },
        {
          ...serviced,
          label: `${setting.name} / ii mid-order outage 240`,
          outage: { machineIds: ['rm-102'], minutes: 240, placement: 'mid-order' },
        },
        {
          ...serviced,
          label: `${setting.name} / iii in-wait outage 60`,
          outage: { machineIds: ['rm-102'], minutes: 60, placement: 'dispatch-wait' },
        },
        { ...ARM_POLICY.a, ...scaled, label: `${setting.name} / iv no service` },
      ];
      const [i, ii, iii, iv] = policies.map((policy) => {
        const result = runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources);
        all.push(result);
        process.stdout.write(`${table(result)}\n`);
        return result;
      });
      const sameShipping = (x: ArmResult, y: ArmResult) =>
        x.rows.every((row, n) => row.shippedKg === y.rows[n]?.shippedKg) &&
        x.totals.ordersOnTime === y.totals.ordersOnTime &&
        x.totals.ordersLate === y.totals.ordersLate &&
        x.end.orders.shortAtDue === y.end.orders.shortAtDue;
      const proofs = {
        p1MidOrderOutageMovesDelivery:
          ii.totals.ordersOnTime !== i.totals.ordersOnTime ||
          ii.totals.shippedKg !== i.totals.shippedKg ||
          ii.end.orders.shortAtDue !== i.end.orders.shortAtDue,
        p2InWaitOutageMovesNothing: iii.end.outageStart !== null && sameShipping(iii, i),
        p3LineLimitsWhileOrderOpen: i.totals.lineLimitedOpenOrder > i.totals.idleOwedPacked,
        p4ServicedDeliversOnTime:
          i.totals.ordersLate === 0 &&
          i.end.orders.overdueOpenAtEnd === 0 &&
          i.end.orders.shortAtDue === 0,
        tightestMarginMinutes: i.end.orders.tightestMarginMinutes,
      };
      const summary = (r: ArmResult) => ({
        shippedKg: r.totals.shippedKg,
        ordersOnTime: r.totals.ordersOnTime,
        ordersLate: r.totals.ordersLate,
        overdueOpenAtEnd: r.end.orders.overdueOpenAtEnd,
        shortAtDue: r.end.orders.shortAtDue,
        shortAtDueKg: r.end.orders.shortAtDueKg,
        tightestMarginMinutes: r.end.orders.tightestMarginMinutes,
        net: r.totals.net,
        grades: r.rows
          .filter((row) => !row.partial)
          .map((row) => row.grade ?? '-')
          .join(''),
        lineLimitedOpenOrder: r.totals.lineLimitedOpenOrder,
        idleOwedPacked: r.totals.idleOwedPacked,
        shippingDepartures: r.totals.shippingDepartures,
        grainRefusedKg: r.totals.grainRefusedKg,
        noGrainMinutes: r.totals.noGrainMinutes,
        blockedUnitMinutes: r.totals.blockedUnitMinutes,
        minSiloKg: r.totals.minSiloKg,
        outageMinutes: r.totals.outageMinutes,
        outageStart: r.end.outageStart,
        qualityFirstBelow: r.end.qualityFirstBelow,
        programmesAccepted: r.end.programmesAccepted,
      });
      (demandOutput.settings as Record<string, unknown>)[setting.name] = {
        setting,
        proofs,
        arms: { i: summary(i), ii: summary(ii), iii: summary(iii), iv: summary(iv) },
        results: { i, ii, iii, iv },
      };
      if (DEMAND_OUT) writeFileSync(DEMAND_OUT, JSON.stringify(demandOutput, null, 1));
      process.stdout.write(`${setting.name} proofs ${JSON.stringify(proofs)}\n`);
    }
    for (const result of all) {
      expect(result.rows.filter((r) => !r.partial)).toHaveLength(WHOLE_SHIFTS);
      expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    }
  });
});

// ---------------------------------------------------------------------------
// Packer and sifter outages: the units downstream of the buffers
// (MILLOS_PLANT_PACKER_OUT)
// ---------------------------------------------------------------------------

const PACKER_OUT = process.env.MILLOS_PLANT_PACKER_OUT;

describe.skipIf(!PACKER_OUT)('packer and sifter outages on arm i at the standard pace', () => {
  it('takes packers and a sifter down mid-order and in a dispatch wait', () => {
    const sources: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>] = [
      extractRoster(),
      extractDockPredicates(),
    ];
    const armI: Policy = { ...ARM_POLICY.a, service: true, label: 'i serviced' };
    const baseline = runPolicy(armI, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources);
    const tightId = baseline.end.orders.tightestOrder!;
    const tight = baseline.end.orders.log[tightId];
    const tightMid = tight.seen + ((tight.completed ?? tight.due) - tight.seen) / 2;
    // packer-0 takes sifter-a, the line two mills feed (materialFlowStore.ts
    // addSegment rm-101/rm-104 -> sifter-a -> packer-0); every packer packs the
    // active order, its share set by rated capacity.
    const P = 'packer-0';
    const tightOutage = (minutes: number): Policy => ({
      ...armI,
      label: `${P} down ${minutes} mid tightest order`,
      outage: { machineIds: [P], minutes, placement: 'at-minute', atMinute: tightMid },
    });
    const midOutage = (ids: string[], minutes: number): Policy => ({
      ...armI,
      label: `${ids.join('+')} down ${minutes} mid-order shift 2`,
      outage: { machineIds: ids, minutes, placement: 'mid-order' },
    });
    const waitOutage = (minutes: number): Policy => ({
      ...armI,
      label: `${P} down ${minutes} in dispatch wait`,
      outage: { machineIds: [P], minutes, placement: 'dispatch-wait' },
    });
    const policies: Policy[] = [
      ...[30, 60, 120, 240].map(tightOutage),
      ...[30, 60, 120, 240].map((m) => midOutage([P], m)),
      ...[60, 240].map(waitOutage),
      ...[60, 240].map((m) => midOutage(['sifter-a'], m)),
      midOutage([P, 'packer-1'], 120),
    ];
    const window = (series: number[] | undefined, from: number, to: number) => {
      let kg = 0;
      for (let bin = Math.floor(from / 10); bin < Math.ceil(to / 10); bin++)
        kg += series?.[bin] ?? 0;
      return round(kg, 1);
    };
    const arms: Record<string, unknown> = {};
    const out: Record<string, unknown> = {
      instrument: output.instrument,
      pace: STANDARD_GAME_SPEED,
      lineRate: LINE_RATE,
      provenance: provenance(),
      tightestOrder: { id: tightId, ...tight, outageStartMinute: tightMid },
      baseline: {
        totals: baseline.totals,
        orders: baseline.end.orders,
        rows: baseline.rows,
        packedByPacker10: baseline.end.packedByPacker10,
      },
      arms,
    };
    for (const policy of policies) {
      const result = runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources);
      const start = Number(
        (result.end.outageStart as { campaignMinute?: number } | null)?.campaignMinute ?? NaN
      );
      const affected =
        policy.outage?.placement === 'at-minute'
          ? tightId
          : String((result.end.outageStart as { orderId?: string } | null)?.orderId ?? '');
      const before = baseline.end.orders.log[affected];
      const after = result.end.orders.log[affected];
      const end = start + (policy.outage?.minutes ?? 0);
      const pickup = Object.fromEntries(
        ['packer-0', 'packer-1', 'packer-2'].map((id) => [
          id,
          {
            baselineKg: window(baseline.end.packedByPacker10[id], start, end),
            outageKg: window(result.end.packedByPacker10[id], start, end),
          },
        ])
      );
      // Programme ids follow the logbook sequence, which a breakdown's log
      // lines advance, so orders are compared by (due, completed), not by id.
      const schedule = (r: ArmResult) =>
        Object.values(r.end.orders.log)
          .map((o) => [round(o.due, 2), o.completed === null ? null : round(o.completed, 2)])
          .sort((x, y) => (x[0] as number) - (y[0] as number));
      const baseSchedule = schedule(baseline);
      const armSchedule = schedule(result);
      const completionDiffs = armSchedule
        .map((o, n) => ({ due: o[0], baseline: baseSchedule[n]?.[1] ?? null, outage: o[1] }))
        .filter((_, n) => JSON.stringify(armSchedule[n]) !== JSON.stringify(baseSchedule[n]));
      const identical =
        result.rows.every((row, n) => row.shippedKg === baseline.rows[n]?.shippedKg) &&
        armSchedule.length === baseSchedule.length &&
        completionDiffs.length === 0;
      arms[policy.label] = {
        policy,
        outageStart: result.end.outageStart,
        outageMinutes: result.totals.outageMinutes,
        shippedKg: result.totals.shippedKg,
        shippedDeltaKg: round(result.totals.shippedKg - baseline.totals.shippedKg),
        ordersOnTime: result.totals.ordersOnTime,
        ordersLate: result.totals.ordersLate,
        shortAtDue: result.end.orders.shortAtDue,
        overdueOpenAtEnd: result.end.orders.overdueOpenAtEnd,
        net: result.totals.net,
        netDelta: round(result.totals.net - baseline.totals.net, 2),
        affectedOrder: affected,
        affectedBaseline: before,
        affectedOutage: after,
        completionDelayMinutes:
          before?.completed != null && after?.completed != null
            ? round(after.completed - before.completed, 2)
            : null,
        marginBaseline: before?.completed != null ? round(before.due - before.completed, 2) : null,
        marginOutage: after?.completed != null ? round(after.due - after.completed, 2) : null,
        tightestMarginRun: result.end.orders.tightestMarginMinutes,
        identicalToBaseline: identical,
        shiftShippedDeltaKg: result.rows.map((row, n) =>
          round(row.shippedKg - (baseline.rows[n]?.shippedKg ?? 0))
        ),
        completionDiffs,
        packedDuringOutage: pickup,
        grades: result.rows
          .filter((r) => !r.partial)
          .map((r) => r.grade ?? '-')
          .join(''),
      };
      if (PACKER_OUT) writeFileSync(PACKER_OUT, JSON.stringify(out, null, 1));
      process.stdout.write(
        `${policy.label}: ${JSON.stringify({
          d: (arms[policy.label] as { completionDelayMinutes: unknown }).completionDelayMinutes,
          late: result.totals.ordersLate,
          ship: result.totals.shippedKg,
          identical,
        })}\n`
      );
      expect(result.totals.outageMinutes).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Shipment policies: what the truck's load decision moves (MILLOS_PLANT_SHIPMENT_OUT)
// ---------------------------------------------------------------------------

const SHIPMENT_OUT = process.env.MILLOS_PLANT_SHIPMENT_OUT;

describe.skipIf(!SHIPMENT_OUT)('shipment policies on arm a with routine service', () => {
  it('runs the default, fill and partial truck policies and compares them', () => {
    const sources: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>] = [
      extractRoster(),
      extractDockPredicates(),
    ];
    const base: Policy = { ...ARM_POLICY.a, service: true };
    const policies: Policy[] = [
      { ...base, label: 'default', shipment: 'default' },
      { ...base, label: 'fill', shipment: 'fill' },
      { ...base, label: 'partial', shipment: 'partial' },
    ];
    const shipmentOutput: Record<string, unknown> = {
      instrument: output.instrument,
      pace: STANDARD_GAME_SPEED,
      definitions: {
        ...(output.definitions as Record<string, string>),
        loadsPerShift: 'shipping departures over the whole shifts, per shift',
        averageLoadKg: 'shipped kg over shipping departures',
      },
      provenance: provenance(),
      policies: {} as Record<string, unknown>,
    };
    const results: ArmResult[] = [];
    for (const policy of policies) {
      const result = runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources);
      results.push(result);
      const baseline = results[0];
      const t = result.totals;
      const summary = {
        shippedKg: t.shippedKg,
        ordersOnTime: t.ordersOnTime,
        ordersLate: t.ordersLate,
        ordersOverdueOpen: t.ordersOverdueOpen,
        loadsPerShift: round(t.shippingDepartures / Math.max(1, t.wholeShifts), 2),
        averageLoadKg: round(t.shippedKg / Math.max(1, t.shippingDepartures), 1),
        net: t.net,
        gradeA: t.gradeA,
        grades: result.rows
          .filter((r) => !r.partial)
          .map((r) => r.grade ?? '-')
          .join(''),
      };
      (shipmentOutput.policies as Record<string, unknown>)[policy.label] = {
        policy,
        summary,
        result,
        againstDefault: {
          identicalRows: JSON.stringify(result.rows) === JSON.stringify(baseline.rows),
          shippedDeltaKg: round(t.shippedKg - baseline.totals.shippedKg),
          netDelta: round(t.net - baseline.totals.net, 2),
          shiftShippedDeltaKg: result.rows.map((row, i) =>
            round(row.shippedKg - (baseline.rows[i]?.shippedKg ?? 0))
          ),
        },
      };
      if (SHIPMENT_OUT) writeFileSync(SHIPMENT_OUT, JSON.stringify(shipmentOutput, null, 1));
      process.stdout.write(`${policy.label}: ${JSON.stringify(summary)}\n`);
    }
    for (const result of results) {
      expect(result.rows.filter((r) => !r.partial)).toHaveLength(WHOLE_SHIFTS);
      expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    }
  });
});

// ---------------------------------------------------------------------------
// The partner's proposals (plan item 3.0; MILLOS_PLANT_PARTNER_OUT)
// ---------------------------------------------------------------------------

const PARTNER_OUT = process.env.MILLOS_PLANT_PARTNER_OUT;

describe.skipIf(!PARTNER_OUT)('the partner proposes, the player decides', () => {
  const partnerOutput: Record<string, unknown> = {
    instrument: output.instrument,
    pace: STANDARD_GAME_SPEED,
    lineRate: LINE_RATE,
    definitions: {
      p: 'no input at all: no button, no answer; every proposal runs the partner’s choice at its window',
      q: 'arm p, but the operator answers every service proposal "run on"',
      delegated:
        'arm p with both kinds on "decide and tell me": the partner decides as each is raised',
      season:
        'arm p with the default cooperative season, which starts itself at the first calm moment after the first shift boundary; never archived, so it is the only one',
      seasons:
        'arm season, each season archived as it ends, so the next starts itself: a season nearly always running',
      proposals: 'every proposal of the run, its last version (the store keeps a short tail)',
    },
    arms: {} as Record<string, unknown>,
  };
  let parsed: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>];
  const sources = () => (parsed ??= [extractRoster(), extractDockPredicates()]);
  const noInput: Policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    lineRate: LINE_RATE,
    service: false,
    proposals: 'leave',
  };
  // Every proposal of a run, latest version by id: the store keeps a short tail.
  const ledger = new Map<string, PartnerProposal>();
  const run = (policy: Policy) => {
    ledger.clear();
    const stop = usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals) ledger.set(proposal.id, proposal);
    });
    try {
      return runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources());
    } finally {
      stop();
    }
  };
  const record = (label: string, result: ArmResult) => {
    const proposals = [...ledger.values()];
    const resolved = proposals.filter((p) => p.status === 'resolved');
    const summary = {
      shippedKg: result.totals.shippedKg,
      ordersOnTime: result.totals.ordersOnTime,
      ordersLate: result.totals.ordersLate,
      shortAtDue: result.end.orders.shortAtDue,
      overdueOpenAtEnd: result.end.orders.overdueOpenAtEnd,
      grades: result.rows
        .filter((row) => !row.partial)
        .map((row) => row.grade ?? '-')
        .join(''),
      programmesAccepted: result.end.programmesAccepted,
      breakdowns: result.totals.breakdowns,
      machinesDownAtEnd: result.end.machinesDown,
      // Proposal record lines that reached a closed shift review: under
      // "Your decisions" (operator, agent) or the plant's narration (partner),
      // which keeps only its last eight lines.
      reviewLines: (() => {
        const reports = useOperationsCampaignStore.getState().reports;
        const isRecord = (line: string) => / chose .+ would have cost: /.test(line);
        return {
          reports: reports.length,
          choices: reports.reduce(
            (n, r) => n + (r.choices ?? []).filter((c) => isRecord(c.message)).length,
            0
          ),
          narration: reports.reduce(
            (n, r) => n + (r.narration ?? []).filter((line) => isRecord(line)).length,
            0
          ),
          // The report's own field (plan 3.0 loose end, closed in 3.4).
          reportField: reports.reduce((n, r) => n + (r.proposals?.length ?? 0), 0),
          compared: [...ledger.values()].filter((p) => p.comparison).length,
          written: useOperationsCampaignStore
            .getState()
            .logbook.filter((entry) => entry.relatedId?.startsWith('proposal-')).length,
        };
      })(),
      proposals: {
        raised: proposals.length,
        byKind: Object.fromEntries(
          ['programme', 'service'].map((kind) => [
            kind,
            proposals.filter((p) => p.kind === kind).length,
          ])
        ),
        decidedBy: Object.fromEntries(
          ['partner', 'operator', 'agent'].map((by) => [
            by,
            resolved.filter((p) => p.resolution?.decidedBy === by).length,
          ])
        ),
        notRun: resolved.filter((p) => p.resolution && !p.resolution.ran).length,
        withdrawn: proposals.filter((p) => p.status === 'withdrawn').length,
        compared: resolved.filter((p) => p.comparison).length,
        // Judged choices only. A contract or a larger programme nobody answered
        // is left as it was, which is not the partner's mark (`unansweredOptionId`).
        otherWasBetter: resolved.filter(
          (p) =>
            p.resolution?.decidedBy !== 'nobody' &&
            p.comparison?.bestOptionId &&
            p.comparison.bestOptionId !== p.resolution?.optionId
        ).length,
      },
    };
    (partnerOutput.arms as Record<string, unknown>)[label] = {
      summary,
      result,
      proposals,
      recordLines: useOperationsCampaignStore
        .getState()
        .logbook.filter((entry) => entry.relatedId?.startsWith('proposal-'))
        .map((entry) => ({
          actor: entry.actor,
          minute: entry.simulationMinute,
          line: entry.message,
        })),
    };
    writeFileSync(PARTNER_OUT!, JSON.stringify(partnerOutput, null, 1));
    process.stdout.write(`${table(result)}\n${label} ${JSON.stringify(summary)}\n`);
    return summary;
  };

  it('arm p: with no input at all, every order ships on time in all ten shifts, graded A', () => {
    partnerOutput.provenance = provenance();
    const result = run(noInput);
    const summary = record('p', result);
    const whole = result.rows.filter((row) => !row.partial);
    expect(whole).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    expect(result.totals.ordersLate).toBe(0);
    expect(result.end.orders.shortAtDue).toBe(0);
    expect(result.end.orders.overdueOpenAtEnd).toBe(0);
    for (const row of whole) {
      expect(row.ordersOnTime, `shift ${row.shift}`).toBeGreaterThan(0);
      expect(row.grade, `shift ${row.shift}`).toBe('A');
    }
    expect(summary.proposals.decidedBy.partner).toBeGreaterThan(0);
    expect(summary.proposals.decidedBy.operator).toBe(0);
    // The ledger balances over the run (review 2): its lines are the cash
    // the plant took and paid out, the opening stock bought on day one
    // included, plus stock held; and stock held is the grain cost of what is
    // on site, valued as shipments take it out (grainValueOnSite). Before
    // the opening stock was booked, stock held ran short of it by its value.
    const e = useOperationsCampaignStore.getState().economics;
    const cash =
      e.revenue -
      e.energyCost -
      e.automationCost -
      e.wasteCost -
      e.maintenanceCost -
      e.demurrageCost -
      e.latePenalties -
      (e.grainCost ?? 0) -
      (e.partsCost ?? 0);
    const onSite = grainValueOnSite(useMaterialFlowStore.getState());
    const ledger = {
      cash: round(cash, 2),
      stockHeld: round(e.stockHeld ?? 0, 2),
      onSite,
      net: round(shiftMargin(e), 2),
      grainCost: round(e.grainCost ?? 0, 2),
    };
    process.stdout.write(`LEDGER ${JSON.stringify(ledger)}\n`);
    (partnerOutput as Record<string, unknown>).ledger = ledger;
    writeFileSync(PARTNER_OUT!, JSON.stringify(partnerOutput, null, 1));
    expect(ledger.net).toBeCloseTo(cash + (e.stockHeld ?? 0), 1);
    expect(e.stockHeld ?? 0).toBeGreaterThanOrEqual(0);
    expect(Math.abs((e.stockHeld ?? 0) - onSite)).toBeLessThan(0.01 * (e.grainCost ?? 0));
  });

  it('arm q: answering every service "run on" costs grade and net; its records state the cost and claim no verdict', () => {
    const result = run({ ...noInput, label: 'q', proposals: 'run-on' });
    const summary = record('q', result);
    const whole = result.rows.filter((row) => !row.partial);
    expect(whole).toHaveLength(WHOLE_SHIFTS);
    // Re-pinned for plan item 3.4: off-spec flour no longer ships to the 95
    // order, so no shift is F for a failing kilogram; what now costs the
    // grade is the 95 order left late while the line cannot make it.
    expect(whole.slice(-2).every((row) => row.grade !== 'A')).toBe(true);
    expect(whole.every((row) => row.qualityFailureKg === 0)).toBe(true);
    // Late, still overdue, or forfeited at its lateness bound (plan item 3.7).
    expect(
      result.totals.ordersLate + result.end.orders.overdueOpenAtEnd + result.end.orders.forfeited
    ).toBeGreaterThan(0);
    const runOn = [...ledger.values()].filter(
      (p) => p.kind === 'service' && p.resolution?.optionId === 'run-on' && p.comparison
    );
    expect(runOn.length).toBeGreaterThan(0);
    // Running on always costs the service's part on top of the failure's, so
    // the record says what each answer cost and names no better one (review
    // 2, finding 5); the arm's own totals against arm p are the measure.
    for (const proposal of runOn) {
      expect(proposal.comparison?.bestOptionId).toBeNull();
      const priced = (id: string) =>
        proposal.comparison!.prices.find((option) => option.id === id)!.price;
      expect(priced('run-on').currency).toBeGreaterThan(priced('service').currency);
    }
    const p = (partnerOutput.arms as Record<string, { summary: { shippedKg: number } }>).p;
    if (p) expect(result.totals.shippedKg).toBeLessThan(p.summary.shippedKg);
    // Judged by the partner's own rule (nothing late, then net), no other
    // record of this arm finds the other answer better (review 2, finding 1:
    // 15 early-programme records did, on net alone).
    expect(summary.proposals.otherWasBetter).toBe(0);
  });

  it('delegated: both kinds on "decide and tell me" deliver as arm p does', () => {
    const result = run({ ...noInput, label: 'delegated', proposals: 'delegate' });
    record('delegated', result);
    expect(result.totals.ordersLate).toBe(0);
    expect(result.rows.filter((row) => !row.partial).every((row) => row.grade === 'A')).toBe(true);
  });

  // The path a new player is on: the season the game starts by itself. Last,
  // so the arms above run as they always have.
  it.each([
    ['season', false],
    ['seasons', true],
  ] as const)('arm %s: the default season leaves nothing late', (label, archive) => {
    ledger.clear();
    const stop = usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals) ledger.set(proposal.id, proposal);
    });
    try {
      const { result, started, ended } = runWithDefaultSeason(
        { ...noInput, label },
        STANDARD_GAME_SPEED,
        WHOLE_SHIFTS,
        sources(),
        { archive }
      );
      record(label, result);
      (partnerOutput.arms as Record<string, Record<string, unknown>>)[label].seasons = {
        started,
        ended,
      };
      writeFileSync(PARTNER_OUT!, JSON.stringify(partnerOutput, null, 1));
      process.stdout.write(`${label} seasons ${JSON.stringify({ started, ended })}\n`);
      expect(started.length).toBeGreaterThanOrEqual(archive && WHOLE_SHIFTS > 2 ? 2 : 1);
      expect(result.totals.ordersLate).toBe(0);
      expect(result.end.orders.shortAtDue).toBe(0);
      expect(result.end.orders.overdueOpenAtEnd).toBe(0);
    } finally {
      stop();
    }
  });
});

// ---------------------------------------------------------------------------
// Dispatch by grade and the bench (plan items 3.2, 3.4; MILLOS_PLANT_GRADE_OUT)
// ---------------------------------------------------------------------------

const GRADE_OUT = process.env.MILLOS_PLANT_GRADE_OUT;

/**
 * What left the dock for which order, read against each order's minimum: every
 * shipping manifest's orderLoads at the stamp its batch was packed at, and at
 * the end every order's credited batches. Batch stamps are remembered as seen,
 * since the shipped window drops old batches.
 */
function gradeLedger() {
  const stamps = new Map<string, number | undefined>();
  const minimum = new Map<string, number>();
  const seen = new Set<string>();
  const ledger = {
    manifests: 0,
    ungradedManifests: 0,
    /** kg loaded for an order below that order's minimum, by minimum. */
    underMinimumKg: {} as Record<string, number>,
    /** kg of flour stamped 92 to 95 loaded for a 92 order. */
    offSpecToCommunityKg: 0,
    /** kg of flour stamped 92 to 95 loaded for a 95 order. */
    offSpecToStrongWhiteKg: 0,
    /** Orders credited with a batch under their minimum (read at the end). */
    paidUnderMinimum: 0,
    /** Least stamp of a batch packed in the run. */
    lowestStamp: Infinity,
    benchTests: 0,
    benchMisses: 0,
    /**
     * Ticks on which the dispatch question's conditions held, one by one: a
     * truck docked for the active order's product; that order short of
     * tested in-spec flour; tested flour under its minimum that another open
     * order takes (plan item 3.4).
     */
    dispatchTicks: { docked: 0, activeShort: 0, offSpecTaken: 0 },
  };
  const observe = () => {
    {
      const campaign = useOperationsCampaignStore.getState();
      const load = campaign.execution.dispatchLoad;
      const active = campaign.orders.find((o) => o.id === campaign.activeOrderId);
      if (
        useTruckScheduleStore.getState().truckSchedule.shipping.transferReady &&
        active &&
        load.materialType === active.recipe.finishedMaterial
      ) {
        ledger.dispatchTicks.docked++;
        const batches = useMaterialFlowStore.getState().productionBatches;
        const tested = batches.filter(
          (b) =>
            b.materialType === active.recipe.finishedMaterial &&
            b.disposition === 'released' &&
            !b.awaitingTest &&
            b.availableKg > 0
        );
        const inSpec = tested
          .filter((b) => (b.qualityScore ?? 100) >= active.recipe.minimumQuality - 1e-6)
          .reduce((sum, b) => sum + b.availableKg, 0);
        if (inSpec < active.requiredKg - active.shippedKg - 1e-6) {
          ledger.dispatchTicks.activeShort++;
          const lower = campaign.orders.filter(
            (o) =>
              o.status !== 'fulfilled' &&
              o.status !== 'cancelled' &&
              o.id !== active.id &&
              o.recipe.finishedMaterial === active.recipe.finishedMaterial &&
              o.recipe.minimumQuality < active.recipe.minimumQuality
          );
          if (
            tested.some(
              (b) =>
                (b.qualityScore ?? 100) < active.recipe.minimumQuality - 1e-6 &&
                lower.some((o) => (b.qualityScore ?? 100) >= o.recipe.minimumQuality - 1e-6)
            )
          )
            ledger.dispatchTicks.offSpecTaken++;
        }
      }
    }
    for (const batch of useMaterialFlowStore.getState().productionBatches) {
      stamps.set(batch.id, batch.qualityScore);
      if (batch.qualityScore !== undefined)
        ledger.lowestStamp = Math.min(ledger.lowestStamp, batch.qualityScore);
    }
    for (const order of useOperationsCampaignStore.getState().orders)
      minimum.set(order.id, order.recipe.minimumQuality);
    for (const manifest of useMaterialFlowStore.getState().manifests) {
      if (manifest.kind !== 'shipping' || seen.has(manifest.id)) continue;
      seen.add(manifest.id);
      ledger.manifests++;
      if (!manifest.orderLoads) {
        ledger.ungradedManifests++;
        continue;
      }
      for (const load of manifest.orderLoads) {
        const stamp = stamps.get(load.batchId);
        const min = minimum.get(load.orderId);
        if (stamp === undefined || min === undefined) continue;
        if (stamp < min - 1e-6)
          ledger.underMinimumKg[String(min)] = (ledger.underMinimumKg[String(min)] ?? 0) + load.kg;
        // The plan's own tolerance: a stamp within 1e-6 of a minimum meets it.
        if (stamp >= 92 - 1e-6 && stamp < 95 - 1e-6) {
          if (min === 92) ledger.offSpecToCommunityKg += load.kg;
          if (min === 95) ledger.offSpecToStrongWhiteKg += load.kg;
        }
      }
    }
  };
  const close = () => {
    for (const order of useOperationsCampaignStore.getState().orders)
      for (const batchId of order.batchIds) {
        const stamp = stamps.get(batchId);
        if (stamp !== undefined && stamp < order.recipe.minimumQuality - 1e-6)
          ledger.paidUnderMinimum++;
      }
    const tests = useQCLabStore.getState().qcLab.testHistory;
    ledger.benchTests = tests.filter((t) => t.controlSource === 'Autonomous QC controller').length;
    ledger.benchMisses = tests.filter(
      (t) => t.controlSource === 'Autonomous QC controller' && !t.passed
    ).length;
    return {
      ...ledger,
      lowestStamp: Number.isFinite(ledger.lowestStamp) ? round(ledger.lowestStamp, 2) : null,
      offSpecToCommunityKg: round(ledger.offSpecToCommunityKg),
      offSpecToStrongWhiteKg: round(ledger.offSpecToStrongWhiteKg),
    };
  };
  return { observe, close };
}

describe.skipIf(!GRADE_OUT)('dispatch by grade and the bench', () => {
  const gradeOutput: Record<string, unknown> = {
    instrument: output.instrument,
    pace: STANDARD_GAME_SPEED,
    lineRate: LINE_RATE,
    definitions: {
      p: 'no input at all, with the bench (the game as shipped)',
      p0: 'arm p without the bench: fill and dispatch by grade only',
      q: 'arm p, every service proposal answered "run on"',
      c: 'every programme accepted, no repairs and no service (ARM_POLICY.c)',
      underMinimumKg: "kg loaded for an order below that order's minimum, by minimum",
      paidUnderMinimum: 'orders credited with a batch below their minimum (end of run)',
    },
    arms: {} as Record<string, unknown>,
  };
  let parsed: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>];
  const sources = () => (parsed ??= [extractRoster(), extractDockPredicates()]);
  const noInput: Policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    lineRate: LINE_RATE,
    service: false,
    proposals: 'leave',
  };
  const run = (policy: Policy) => {
    const ledger = gradeLedger();
    // Every dispatch proposal of the run, last version by id (the store keeps a tail).
    const dispatches = new Map<string, PartnerProposal>();
    const stop = usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals)
        if (proposal.kind === 'dispatch') dispatches.set(proposal.id, proposal);
    });
    let result: ArmResult;
    try {
      result = runPolicy(policy, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources(), ledger.observe);
    } finally {
      stop();
    }
    const grade = ledger.close();
    const proposals = [...dispatches.values()];
    const compared = proposals.filter((p) => p.comparison);
    const dispatch = {
      raised: proposals.length,
      withdrawn: proposals.filter((p) => p.status === 'withdrawn').length,
      chosen: {
        send: proposals.filter((p) => p.resolution?.optionId === 'send').length,
        hold: proposals.filter((p) => p.resolution?.optionId === 'hold').length,
      },
      compared: compared.length,
      bestWasHold: compared.filter((p) => p.comparison?.bestOptionId === 'hold').length,
      bestWasSend: compared.filter((p) => p.comparison?.bestOptionId === 'send').length,
      tied: compared.filter((p) => p.comparison?.bestOptionId === null).length,
      otherWasBetter: compared.filter(
        (p) => p.comparison?.bestOptionId && p.comparison.bestOptionId !== p.resolution?.optionId
      ).length,
    };
    const summary = {
      shippedKg: result.totals.shippedKg,
      ordersOnTime: result.totals.ordersOnTime,
      ordersLate: result.totals.ordersLate,
      shortAtDue: result.end.orders.shortAtDue,
      overdueOpenAtEnd: result.end.orders.overdueOpenAtEnd,
      net: result.totals.net,
      grades: result.rows
        .filter((row) => !row.partial)
        .map((row) => row.grade ?? '-')
        .join(''),
      qualityFailureKg: result.totals.qualityFailureKg,
      latePenalties: result.totals.latePenalties,
      grade,
      dispatch,
    };
    (gradeOutput.arms as Record<string, unknown>)[policy.label] = { policy, summary, result };
    gradeOutput.provenance ??= provenance();
    writeFileSync(GRADE_OUT!, JSON.stringify(gradeOutput, null, 1));
    process.stdout.write(`${table(result)}\n${policy.label} ${JSON.stringify(summary)}\n`);
    return { result, summary };
  };

  it('arm p: with no input and the bench, every order ships on time, graded A throughout', () => {
    const { result, summary } = run(noInput);
    const whole = result.rows.filter((row) => !row.partial);
    expect(whole).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    expect(result.totals.ordersLate).toBe(0);
    expect(result.end.orders.shortAtDue).toBe(0);
    for (const row of whole) expect(row.grade, `shift ${row.shift}`).toBe('A');
    expect(summary.grade.paidUnderMinimum).toBe(0);
    expect(summary.grade.benchTests).toBeGreaterThan(0);
  });

  it("arm p0: the same without the bench (the bench's own effect is p against p0)", () => {
    const { result } = run({ ...noInput, label: 'p0', labBench: false });
    expect(result.totals.ordersLate).toBe(0);
  });

  it('arm q: run on, and no failing kilogram ships to the 95 order; the 92 order takes it', () => {
    const { summary } = run({ ...noInput, label: 'q', proposals: 'run-on' });
    expect(summary.grade.underMinimumKg).toEqual({});
    expect(summary.grade.offSpecToStrongWhiteKg).toBe(0);
    expect(summary.grade.paidUnderMinimum).toBe(0);
    expect(summary.qualityFailureKg).toBe(0);
    // Only meaningful once the line wears below 95.
    if ((summary.grade.lowestStamp ?? 100) < 95)
      expect(summary.grade.offSpecToCommunityKg).toBeGreaterThan(0);
  });

  // No hold arm: in arms q and c the dispatch question never arises (0
  // ticks, gradeLedger dispatchTicks.offSpecTaken). Flour under 95 appears
  // only once the line has worn, and by then the strong-white order is the
  // last one open in its programme: no lower-minimum order is open to take
  // it, and the next programme waits for that one. The truck's question is
  // exercised on the real tick in UnifiedGameTick.gradeRecovery.test.ts.
  it('arm c: accepted, never repaired or serviced: the same three proofs', () => {
    const { summary } = run({ ...ARM_POLICY.c, label: 'c' });
    expect(summary.grade.underMinimumKg).toEqual({});
    expect(summary.grade.paidUnderMinimum).toBe(0);
    expect(summary.qualityFailureKg).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The maintenance window, the mill setting and grain's price (plan items 3.3,
// 3.6, 3.8; MILLOS_PLANT_MAINTENANCE_OUT)
// ---------------------------------------------------------------------------

const MAINTENANCE_OUT = process.env.MILLOS_PLANT_MAINTENANCE_OUT;

describe.skipIf(!MAINTENANCE_OUT)('the maintenance window, the mill setting, grain', () => {
  const out: Record<string, unknown> = {
    instrument: output.instrument,
    pace: STANDARD_GAME_SPEED,
    lineRate: LINE_RATE,
    definitions: {
      p: 'no input at all: the partner answers every proposal at its window (service now, accept)',
      'p-service / p-quiet / p-run-on':
        'arm p, every service proposal answered by the operator: service now, the quiet spell (service now where not offered), run on',
      'a-serviced': 'arm a (accept, repair) with Maintain pressed on every wear prediction',
      'a-two-mills-down':
        'arm a, rm-102 and rm-103 down 240 game minutes mid-order in shift 2, no Maintain',
      'a-never-service': 'arm a: repairs pressed, every service proposal answered run on',
      p0: 'arm p without the lab bench (labBench false): the comparisons below run on p0, so the bench (plan item 3.2, tuned in another lane) does not move them',
      sweep: 'arm p0 at line rate 0.6, 0.8, 1.0, 1.2, 1.6 and the slider maximum 2.0',
      netPerTonne: 'net over the ten whole shifts per tonne shipped',
      shares: 'each cost line over the ten whole shifts, as a share of revenue',
      grainShareOfRevenue: 'grain in what shipped (grain bought less stock held) over revenue',
    },
    arms: {} as Record<string, unknown>,
  };
  let parsed: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>];
  const sources = () => (parsed ??= [extractRoster(), extractDockPredicates()]);
  const noInput: Policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    lineRate: LINE_RATE,
    service: false,
    proposals: 'leave',
  };
  const noInput0: Policy = { ...noInput, labBench: false };
  const ledger = new Map<string, PartnerProposal>();
  const results: Record<string, ReturnType<typeof summarise>> = {};
  const summarise = (result: ArmResult) => {
    const t = result.totals;
    const whole = result.rows.filter((row) => !row.partial);
    const costs = {
      grain: t.grainCost - t.stockHeld,
      grainBought: t.grainCost,
      stockHeld: t.stockHeld,
      parts: t.partsCost,
      energy: t.energyCost,
      automation: t.automationCost,
      waste: t.wasteCost,
      maintenance: t.maintenanceCost,
      demurrage: t.demurrageCost,
      late: t.latePenalties,
    };
    const proposals = [...ledger.values()].filter((p) => p.kind === 'service');
    return {
      shippedKg: t.shippedKg,
      ordersOnTime: t.ordersOnTime,
      ordersLate: t.ordersLate,
      shortAtDue: result.end.orders.shortAtDue,
      overdueOpenAtEnd: result.end.orders.overdueOpenAtEnd,
      grades: whole.map((row) => row.grade ?? '-').join(''),
      revenue: t.revenue,
      net: t.net,
      netPerShift: round(t.net / Math.max(1, whole.length), 2),
      netPerTonne: round(t.net / Math.max(1e-9, t.shippedKg / 1000), 2),
      minShiftNet: Math.min(...whole.map((row) => row.net)),
      costs: Object.fromEntries(Object.entries(costs).map(([k, v]) => [k, round(v, 2)])),
      shares: Object.fromEntries(
        Object.entries(costs).map(([k, v]) => [k, round(v / Math.max(1e-9, t.revenue), 4)])
      ),
      grainShareOfRevenue: round((t.grainCost - t.stockHeld) / Math.max(1e-9, t.revenue), 4),
      minProductQuality: Math.min(...whole.map((row) => row.minProductQuality)),
      endQualityBelow95: result.end.qualityFirstBelow['95'],
      breakdowns: t.breakdowns,
      outageMinutes: t.outageMinutes,
      minParts: result.end.minParts,
      partsUsed: result.end.partsUsed,
      energyPerTonne: round(t.energyCost / Math.max(1e-9, t.shippedKg / 1000), 3),
      // Every service started took a part; parts used also counts repairs.
      serviceAnswers: Object.fromEntries(
        ['service', 'quiet', 'run-on'].map((id) => [
          id,
          proposals.filter((p) => p.resolution?.optionId === id).length,
        ])
      ),
      quietOffered: proposals.filter((p) => p.options.some((o) => o.id === 'quiet')).length,
      otherWasBetter: proposals.filter(
        (p) => p.comparison?.bestOptionId && p.comparison.bestOptionId !== p.resolution?.optionId
      ).length,
      bestByComparison: Object.fromEntries(
        ['service', 'quiet', 'run-on', 'tie'].map((id) => [
          id,
          proposals.filter((p) => p.comparison && (p.comparison.bestOptionId ?? 'tie') === id)
            .length,
        ])
      ),
    };
  };
  const run = (label: string, policy: Policy) => {
    ledger.clear();
    const stop = usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals) ledger.set(proposal.id, proposal);
    });
    let result: ArmResult;
    try {
      result = runPolicy({ ...policy, label }, STANDARD_GAME_SPEED, WHOLE_SHIFTS, ...sources());
    } finally {
      stop();
    }
    const summary = summarise(result);
    results[label] = summary;
    (out.arms as Record<string, unknown>)[label] = { policy, summary, rows: result.rows };
    out.provenance ??= provenance();
    writeFileSync(MAINTENANCE_OUT!, JSON.stringify(out, null, 1));
    process.stdout.write(`${table(result)}\n${label} ${JSON.stringify(summary)}\n`);
    expect(result.rows.filter((row) => !row.partial)).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    return { result, summary };
  };

  it('arm p: no input delivers on time, graded A, never runs out of a part; grain is the largest cost and the net stays positive', () => {
    const { summary } = run('p', noInput);
    expect(summary.ordersLate).toBe(0);
    expect(summary.shortAtDue).toBe(0);
    expect(summary.overdueOpenAtEnd).toBe(0);
    expect(summary.grades).toBe('A'.repeat(WHOLE_SHIFTS));
    for (const count of Object.values(summary.minParts)) expect(count).toBeGreaterThan(0);
    const others = Object.entries(summary.costs).filter(
      ([k]) => !['grain', 'grainBought', 'stockHeld'].includes(k)
    );
    for (const [, cost] of others) expect(summary.costs.grain).toBeGreaterThan(cost);
    expect(summary.net).toBeGreaterThan(0);
    expect(summary.minShiftNet).toBeGreaterThan(0);
  });

  it('arm p0: the same, without the bench', () => {
    const { summary } = run('p0', noInput0);
    expect(summary.ordersLate).toBe(0);
    expect(summary.grades).toBe('A'.repeat(WHOLE_SHIFTS));
    for (const count of Object.values(summary.minParts)) expect(count).toBeGreaterThan(0);
    expect(summary.minShiftNet).toBeGreaterThan(0);
  });

  it('the three service answers, each given to every service proposal', () => {
    // The quiet spell is off on the card (partnerProposals SERVICE_CARD); it is
    // turned on here, for this arm only, to measure what it would do.
    for (const answer of ['service', 'quiet', 'run-on'] as const) {
      SERVICE_CARD.quietSpellOffered = answer === 'quiet';
      try {
        run(`p0-${answer}`, { ...noInput0, proposals: answer });
      } finally {
        SERVICE_CARD.quietSpellOffered = false;
      }
    }
  });

  it('breaking two mills for 240 minutes no longer beats servicing them, on grade or on net', () => {
    const serviced = run('a-serviced', { ...ARM_POLICY.a, service: true }).summary;
    const broken = run('a-two-mills-down', {
      ...ARM_POLICY.a,
      outage: { machineIds: ['rm-102', 'rm-103'], minutes: 240 },
    }).summary;
    const gradeRank = (grades: string) =>
      [...grades].reduce((sum, g) => sum + ('ABCDF'.indexOf(g) < 0 ? 5 : 'ABCDF'.indexOf(g)), 0);
    expect(broken.net).toBeLessThan(serviced.net);
    expect(gradeRank(broken.grades)).toBeGreaterThanOrEqual(gradeRank(serviced.grades));
    expect(broken.minProductQuality).toBeLessThanOrEqual(serviced.minProductQuality);
  });

  it('never servicing ends with quality under 95', () => {
    const { summary } = run('a-never-service', ARM_POLICY.a);
    expect(summary.endQualityBelow95).not.toBeNull();
  });

  it.skipIf(!process.env.MILLOS_PLANT_DEBUG_RATE)('debug: end state at one rate', () => {
    const rate = Number(process.env.MILLOS_PLANT_DEBUG_RATE);
    run(`debug-${rate}`, { ...noInput0, lineRate: rate });
    const machines = useProductionStore.getState().machines.map((m) => ({
      id: m.id,
      status: m.status,
      wear: m.metrics.wear,
      load: m.metrics.load,
    }));
    const schedule = useBreakdownStore.getState().maintenanceSchedule.filter((t) => !t.completed);
    const flow = useMaterialFlowStore.getState();
    const campaign = useOperationsCampaignStore.getState();
    process.stdout.write(
      `DEBUG ${JSON.stringify({
        machines,
        schedule,
        parts: useBreakdownStore.getState().partsInventory,
        workOrders: useBreakdownStore
          .getState()
          .workOrders.filter((w) => w.phase !== 'returned_to_service'),
        packerFlow: flow.currentPackerFlowRate,
        open: campaign.orders
          .filter((o) => o.status !== 'fulfilled')
          .map((o) => [o.id, o.status, o.requiredKg, o.shippedKg, o.recipe.minimumQuality]),
        stage: campaign.execution.stage,
        plan: campaign.getActiveProductionPlan(),
        quality: useProductionStore.getState().metrics.quality,
        batches: flow.productionBatches
          .filter((b) => b.availableKg > 0)
          .map((b) => [b.materialType, b.disposition, Math.round(b.availableKg), b.qualityScore]),
        silos: [...flow.machineBuffers.values()]
          .filter((b) => b.machineType === 'silo')
          .map((b) => b.outputBuffer.map((m) => [m.type, Math.round(m.amount)])),
        buffers: [...flow.machineBuffers.values()]
          .filter((b) => b.machineType !== 'silo')
          .map((b) => [
            b.machineId,
            b.isProcessing,
            Math.round(b.inputBuffer.reduce((s2, m) => s2 + m.amount, 0)),
            Math.round(b.outputBuffer.reduce((s2, m) => s2 + m.amount, 0)),
          ]),
        linePlan: campaign.getLineProductionPlan({ flour: 0, semolina: 0 }),
        millOutput: [...flow.machineBuffers.values()]
          .filter((b) => b.machineType !== 'silo')
          .map((b) => [
            b.machineId,
            b.inputBuffer.map((m) => [m.type, Math.round(m.amount)]),
            b.outputBuffer.map((m) => [m.type, Math.round(m.amount)]),
          ]),
        clock: useGameSimulationStore.getState().clockHolds,
        emergency: useGameSimulationStore.getState().emergencyActive,
      })}\n`
    );
  });

  it('the rate sweep has its best net per tonne inside the range', () => {
    // 1.6 is not asked for; it shows the curve short of 2.0, where the line
    // can jam on unsold semolina (reported, not this item's).
    const rates = [0.6, 0.8, 1.0, 1.2, 1.6, 2.0];
    const perTonne = rates.map(
      (rate) => run(`sweep-${rate}`, { ...noInput0, lineRate: rate }).summary.netPerTonne
    );
    out.sweep = Object.fromEntries(rates.map((rate, i) => [rate, perTonne[i]]));
    writeFileSync(MAINTENANCE_OUT!, JSON.stringify(out, null, 1));
    const best = perTonne.indexOf(Math.max(...perTonne));
    expect(best).toBeGreaterThan(0);
    expect(best).toBeLessThan(rates.length - 1);
  });
});

// ---------------------------------------------------------------------------
// Which kinds are asked, the early programme, and the way out (plan items 3.0,
// 3.7 and the delegation rule; MILLOS_PLANT_ASK_OUT)
// ---------------------------------------------------------------------------

const ASK_OUT = process.env.MILLOS_PLANT_ASK_OUT;

describe.skipIf(!ASK_OUT)('which kinds are asked, the early programme, the way out', () => {
  const askOutput: Record<string, unknown> = {
    instrument: output.instrument,
    pace: STANDARD_GAME_SPEED,
    lineRate: LINE_RATE,
    definitions: {
      p: 'no input at all: every kind at its default delegation (the rule), the partner decides',
      q: 'arm p, service on "ask" and every service answered "run on" (the line is never serviced)',
      'p-programme-hold': 'arm p, programme on "ask" and every programme answered "hold"',
      'q-dispatch-hold / -send': 'arm q, dispatch on "ask" and every dispatch answered hold / send',
      'commit-<policy> d<scale>':
        'arm p with commitment on "ask": eager takes the next programme as soon as offered, slack only when its button prices no lateness, never waits; orders after the guided programme scaled in kg by <scale>',
      'p-wet': 'arm p under a sandbox charter whose wet crop year holds wheat flour at 94.5',
      bestByOption: 'per kind, compared proposals by the answer the record ranked best (tie: none)',
      otherWasBetter: 'compared proposals whose best answer was not the one chosen',
      otherBetterByShift: 'otherWasBetter per whole shift, by the minute of the comparison',
    },
    arms: {} as Record<string, unknown>,
  };
  let parsed: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>];
  const sources = () => (parsed ??= [extractRoster(), extractDockPredicates()]);
  const noInput: Policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    lineRate: LINE_RATE,
    service: false,
    proposals: 'leave',
  };
  type Summary = ReturnType<typeof summarise>;
  const summaries: Record<string, Summary> = {};
  const seen = { benchPasses: new Set<string>(), batches: new Set<string>() };
  const summarise = (result: ArmResult, proposals: PartnerProposal[]) => {
    const whole = result.rows.filter((row) => !row.partial);
    const reports = useOperationsCampaignStore.getState().reports;
    const compared = proposals.filter((p) => p.status === 'resolved' && p.comparison);
    const byKind = Object.fromEntries(
      PROPOSAL_KIND_IDS.map((kind) => {
        const ofKind = proposals.filter((p) => p.kind === kind);
        const comparedOfKind = compared.filter((p) => p.kind === kind);
        const count = (pick: (p: PartnerProposal) => string) =>
          comparedOfKind.reduce<Record<string, number>>((acc, p) => {
            acc[pick(p)] = (acc[pick(p)] ?? 0) + 1;
            return acc;
          }, {});
        const defaultId = ofKind[0]?.defaultOptionId ?? null;
        return [
          kind,
          {
            raised: ofKind.length,
            compared: comparedOfKind.length,
            defaultOptionId: defaultId,
            chosenByOption: count((p) => p.resolution!.optionId),
            bestByOption: count((p) => p.comparison!.bestOptionId ?? 'tie'),
            otherWasBetter: comparedOfKind.filter(
              (p) =>
                p.comparison!.bestOptionId && p.comparison!.bestOptionId !== p.resolution!.optionId
            ).length,
            /** The record ranked an answer other than the partner's best. */
            nonDefaultBest: comparedOfKind.filter(
              (p) => p.comparison!.bestOptionId && p.comparison!.bestOptionId !== p.defaultOptionId
            ).length,
            /** The record ranked the partner's answer best. */
            defaultBest: comparedOfKind.filter(
              (p) => p.comparison!.bestOptionId === p.defaultOptionId
            ).length,
          },
        ];
      })
    ) as Record<
      ProposalKind,
      {
        raised: number;
        compared: number;
        defaultOptionId: string | null;
        chosenByOption: Record<string, number>;
        bestByOption: Record<string, number>;
        otherWasBetter: number;
        nonDefaultBest: number;
        defaultBest: number;
      }
    >;
    const otherBetter = compared.filter(
      (p) => p.comparison!.bestOptionId && p.comparison!.bestOptionId !== p.resolution!.optionId
    );
    const otherBetterByShift = reports
      .filter((report) => whole.some((row) => row.shiftKey === report.shiftKey))
      .map(
        (report) =>
          otherBetter.filter(
            (p) =>
              p.comparison!.atMinute > report.startedAtMinute &&
              p.comparison!.atMinute <= report.endedAtMinute
          ).length
      );
    return {
      shippedKg: result.totals.shippedKg,
      ordersOnTime: result.totals.ordersOnTime,
      ordersLate: result.totals.ordersLate,
      ordersForfeited: result.totals.ordersForfeited,
      overdueOpenAtEnd: result.end.orders.overdueOpenAtEnd,
      shortAtDue: result.end.orders.shortAtDue,
      net: result.totals.net,
      latePenalties: result.totals.latePenalties,
      grades: whole.map((row) => row.grade ?? '-').join(''),
      programmesAccepted: result.end.programmesAccepted,
      shippedByShift: whole.map((row) => row.shippedKg),
      programmesByShift: whole.map((row) => row.programmesAccepted),
      minParts: result.end.minParts,
      partsUsed: result.end.partsUsed,
      byKind,
      otherWasBetter: otherBetter.length,
      otherBetterByShift,
      // Under a charter: the Chronicle's know-how by source, the QC passes it
      // credited (once a batch), and the bench's own tests (item 5e).
      chronicle:
        useChronicleStore.getState().chronicle.status === 'active'
          ? {
              knowHow: { ...useChronicleStore.getState().chronicle.ledger.knowHow },
              customers: useChronicleStore
                .getState()
                .chronicle.customers.map((c) => ({ id: c.id, value: c.value })),
              benchPassesSeen: seen.benchPasses.size,
              batchesSeen: seen.batches.size,
              creditedQcBatches:
                useChronicleStore.getState().chronicle.creditedQcBatchIds?.length ?? null,
              benchTestsInRecord: useQCLabStore
                .getState()
                .qcLab.testHistory.filter((t) => t.controlSource === 'Autonomous QC controller')
                .length,
            }
          : null,
      /**
       * The early programme's record where its take button showed no order at
       * risk: how often each answer was judged better (the partner's choice).
       */
      commitmentNoRisk: compared
        .filter(
          (p) =>
            p.kind === 'commitment' &&
            (p.options.find((option) => option.id === 'take')?.price.lateOrders ?? 1) === 0
        )
        .reduce<Record<string, number>>((acc, p) => {
          const key = p.comparison!.bestOptionId ?? 'tie';
          acc[key] = (acc[key] ?? 0) + 1;
          return acc;
        }, {}),
      /** Mean net the take button credited per take (set by `run`). */
      creditedPerTake: null as number | null,
      forfeits: useOperationsCampaignStore
        .getState()
        .orders.filter((o) => o.forfeitedAtMinute !== undefined)
        .map((o) => ({
          id: o.id,
          minimum: o.recipe.minimumQuality,
          reason: o.forfeitReason,
          best: o.forfeitBestQuality ?? null,
          lateMinutes: round((o.forfeitedAtMinute ?? 0) - o.dueAtMinute, 1),
          shippedKg: round(o.shippedKg),
          fee: o.forfeitFee ?? 0,
        })),
    };
  };
  const run = (label: string, policy: Policy) => {
    const ledger = new Map<string, PartnerProposal>();
    const stop = usePartnerProposalStore.subscribe((state) => {
      for (const proposal of state.proposals) ledger.set(proposal.id, proposal);
    });
    let result: ArmResult;
    seen.benchPasses.clear();
    seen.batches.clear();
    // Every batch packed and every bench pass of the run (the stores keep tails).
    const observe = () => {
      for (const batch of useMaterialFlowStore.getState().productionBatches)
        seen.batches.add(batch.id);
      for (const test of useQCLabStore.getState().qcLab.testHistory)
        if (test.passed && test.controlSource === 'Autonomous QC controller')
          seen.benchPasses.add(`${test.id}@${new Date(test.timestamp).getTime()}`);
    };
    try {
      result = runPolicy(
        { ...policy, label },
        STANDARD_GAME_SPEED,
        WHOLE_SHIFTS,
        ...sources(),
        observe
      );
    } finally {
      stop();
    }
    const summary = summarise(result, [...ledger.values()]);
    // What the take button credited, per take the arm made: the price the arm
    // acted on (its offers scaled as it scales the orders it takes).
    const scale = policy.demandScale ?? 1;
    const credited = [...ledger.values()]
      .filter(
        (p) =>
          p.kind === 'commitment' && p.status === 'resolved' && p.resolution?.optionId === 'take'
      )
      .map((p) => {
        const facts = p.facts as CommitmentFacts;
        const orders = facts.orders.map((order) => ({
          ...order,
          kg: Math.round(order.kg * scale),
        }));
        return (
          priceOption('commitment', 'take', {
            ...facts,
            orders,
            committedKg: orders.reduce((sum, order) => sum + order.kg, 0),
          }).net ?? 0
        );
      });
    summary.creditedPerTake = credited.length
      ? round(credited.reduce((sum, net) => sum + net, 0) / credited.length, 0)
      : null;
    summaries[label] = summary;
    (askOutput.arms as Record<string, unknown>)[label] = { policy, summary, rows: result.rows };
    askOutput.provenance ??= provenance();
    writeFileSync(ASK_OUT!, JSON.stringify(askOutput, null, 1));
    process.stdout.write(`${table(result)}\n${label} ${JSON.stringify(summary)}\n`);
    expect(result.rows.filter((row) => !row.partial)).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    return { result, summary };
  };

  it('arm p: with no input every order ships on time, graded A, and no part runs out', () => {
    const { summary } = run('p', noInput);
    expect(summary.ordersLate).toBe(0);
    expect(summary.ordersForfeited).toBe(0);
    expect(summary.overdueOpenAtEnd).toBe(0);
    expect(summary.shortAtDue).toBe(0);
    expect(summary.grades).toBe('A'.repeat(WHOLE_SHIFTS));
    for (const count of Object.values(summary.minParts)) expect(count).toBeGreaterThan(0);
  });

  it("the answer that is not the partner's, kind by kind", () => {
    run('q', { ...noInput, proposals: 'run-on' });
    run('p-programme-hold', { ...noInput, programmeAnswer: 'hold' });
    run('q-dispatch-hold', { ...noInput, proposals: 'run-on', dispatch: 'hold' });
    run('q-dispatch-send', { ...noInput, proposals: 'run-on', dispatch: 'send' });
  });

  it('taking the next programme early: eager, on slack and never, at three demands', () => {
    for (const scale of [1, 1.5, 2])
      for (const commitment of ['eager', 'slack', 'never'] as const)
        run(`commit-${commitment} d${scale}`, { ...noInput, commitment, demandScale: scale });
  });

  it('the true price: taking early exactly when it prices no lateness, at three demands', () => {
    const table: Record<string, unknown>[] = [];
    for (const scale of [1, 1.5, 2])
      for (const commitment of ['never', 'priced', 'eager'] as const) {
        const label = `commit-${commitment} d${scale}`;
        const summary =
          summaries[label] ?? run(label, { ...noInput, commitment, demandScale: scale }).summary;
        table.push({
          demand: scale,
          arm: commitment,
          shippedT: round(summary.shippedKg / 1000, 1),
          onTime: summary.ordersOnTime,
          late: summary.ordersLate,
          forfeited: summary.ordersForfeited,
          net: Math.round(summary.net),
          takes: summary.byKind.commitment.chosenByOption.take ?? 0,
          takeBest: summary.byKind.commitment.bestByOption.take ?? 0,
          waitBest: summary.byKind.commitment.bestByOption.wait ?? 0,
          otherWasBetter: summary.byKind.commitment.otherWasBetter,
          compared: summary.byKind.commitment.compared,
          grades: summary.grades,
          creditedPerTake: summary.creditedPerTake,
          noRisk: summary.commitmentNoRisk,
          measuredPerTake:
            commitment === 'never' || !(summary.byKind.commitment.chosenByOption.take ?? 0)
              ? null
              : Math.round(
                  (summary.net - (summaries[`commit-never d${scale}`]?.net ?? summary.net)) /
                    (summary.byKind.commitment.chosenByOption.take ?? 1)
                ),
        });
      }
    askOutput.commitmentTable = table;
    writeFileSync(ASK_OUT!, JSON.stringify(askOutput, null, 1));
    process.stdout.write(`COMMITMENT ${JSON.stringify(table)}\n`);
    // At most two orders late in ten shifts beyond what the plant runs late
    // with no early take at all (at demand 2 never taking early runs late too).
    for (const scale of [1, 1.5, 2]) {
      const priced = summaries[`commit-priced d${scale}`];
      const never = summaries[`commit-never d${scale}`];
      expect(
        priced.ordersLate + priced.ordersForfeited - (never.ordersLate + never.ordersForfeited),
        `late at demand ${scale}`
      ).toBeLessThanOrEqual(2);
    }
    expect(summaries['commit-priced d1'].net).toBeGreaterThan(summaries['commit-never d1'].net);
  });

  // The dock model was fitted at the boot rate (0.8); the line's rate scales
  // it. Measured, not gated: the same arms at the slider's 1.0 and 1.2.
  it('the true price at line rates 1.0 and 1.2 (measured)', () => {
    const table: Record<string, unknown>[] = [];
    for (const lineRate of [1, 1.2])
      for (const commitment of ['never', 'priced'] as const) {
        const { summary } = run(`commit-${commitment} d1 rate${lineRate}`, {
          ...noInput,
          lineRate,
          commitment,
        });
        table.push({
          lineRate,
          arm: commitment,
          shippedT: round(summary.shippedKg / 1000, 1),
          onTime: summary.ordersOnTime,
          late: summary.ordersLate,
          forfeited: summary.ordersForfeited,
          net: Math.round(summary.net),
          takes: summary.byKind.commitment.chosenByOption.take ?? 0,
        });
      }
    askOutput.commitmentRates = table;
    writeFileSync(ASK_OUT!, JSON.stringify(askOutput, null, 1));
    process.stdout.write(`COMMITMENT-RATES ${JSON.stringify(table)}\n`);
  });

  it('a crop year the line cannot make 95 in: it keeps shipping, forfeits the 95 orders and takes work', () => {
    // Tempered as it comes (plan item 7.7): the partner would dry the wheat.
    const { summary } = run('p-wet', { ...noInput, charter: 'wet', temperAnswer: 'standard' });
    for (const kg of summary.shippedByShift) expect(kg).toBeGreaterThan(0);
    expect(summary.ordersForfeited).toBeGreaterThan(0);
    // Every 95 order is forfeited as one the line cannot make, at 94.5; any
    // other forfeit is an order that ran out of time.
    for (const forfeit of summary.forfeits)
      if (forfeit.minimum === 95) {
        expect(forfeit.reason).toBe('unreachable');
        expect(forfeit.best).toBeCloseTo(94.5, 5);
      } else expect(forfeit.reason).toBe('late');
    expect(summary.programmesAccepted).toBeGreaterThan(2);
    // Kept open to the bound instead, every 95 order runs its lateness out.
    run('p-wet-keep', {
      ...noInput,
      charter: 'wet',
      forfeitAnswer: 'keep',
      temperAnswer: 'standard',
    });
  });

  it('never serviced, without a charter, the plant keeps taking work to the last shift', () => {
    const q = summaries.q ?? run('q', { ...noInput, proposals: 'run-on' }).summary;
    expect(q.shippedByShift.at(-1)).toBeGreaterThan(0);
    expect(q.programmesByShift.slice(-3).some((n) => n > 0)).toBe(true);
  });

  it('the delegation rule holds against these arms (DELEGATION_EVIDENCE)', () => {
    const verdicts: Record<string, unknown> = {};
    for (const kind of PROPOSAL_KIND_IDS) {
      // Evidence labelled 'floor:' is an arm of plantFloor.playtest.test.ts, checked there.
      // Evidence labelled 'contracts:' or 'size:' is an arm of the block below of that name.
      const fromHere = (label: string | null) =>
        /^(floor|contracts|size):/.test(label ?? '') ? null : label;
      const otherBetter = fromHere(DELEGATION_EVIDENCE[kind].otherBetter);
      const otherWorse = fromHere(DELEGATION_EVIDENCE[kind].otherWorse);
      const better = otherBetter ? summaries[otherBetter]?.byKind[kind] : null;
      const worse = otherWorse ? summaries[otherWorse]?.byKind[kind] : null;
      verdicts[kind] = {
        otherBetter,
        otherWorse,
        nonDefaultBestThere: better?.nonDefaultBest ?? null,
        defaultBestThere: worse?.defaultBest ?? null,
        everyArm: Object.fromEntries(
          Object.entries(summaries).map(([label, summary]) => [
            label,
            {
              compared: summary.byKind[kind].compared,
              nonDefaultBest: summary.byKind[kind].nonDefaultBest,
              defaultBest: summary.byKind[kind].defaultBest,
            },
          ])
        ),
      };
      if (otherBetter)
        expect(better?.nonDefaultBest ?? 0, `${kind} in ${otherBetter}`).toBeGreaterThan(0);
      if (otherWorse)
        expect(worse?.defaultBest ?? 0, `${kind} in ${otherWorse}`).toBeGreaterThan(0);
      // Evidence measured in plantFloor.playtest.test.ts is checked there, and
      // an incident is read per incident kind (INCIDENT_DELEGATION_EVIDENCE).
      const elsewhere =
        kind === 'incident' ||
        kind === 'capacity' ||
        kind === 'size' ||
        !!DELEGATION_EVIDENCE[kind].otherBetter?.startsWith('floor:') ||
        !!DELEGATION_EVIDENCE[kind].otherWorse?.startsWith('floor:');
      if (elsewhere) continue;
      // A null claim is a claim: no arm here found it (review 2, finding 5).
      for (const [label, summary] of Object.entries(summaries)) {
        if (!otherBetter)
          expect(summary.byKind[kind].nonDefaultBest, `${kind} other better in ${label}`).toBe(0);
        if (!otherWorse)
          expect(summary.byKind[kind].defaultBest, `${kind} other worse in ${label}`).toBe(0);
      }
      // A record fixed by arithmetic names no answer better in any arm; what
      // its other answer costs is read on the arm's totals.
      const armWorse = DELEGATION_EVIDENCE[kind].armWorse;
      if (armWorse) {
        for (const summary of Object.values(summaries))
          expect(summary.byKind[kind].bestByOption, `${kind}: no verdict`).toEqual(
            summary.byKind[kind].compared > 0 ? { tie: summary.byKind[kind].compared } : {}
          );
        const arm = summaries[armWorse.arm];
        const against = summaries[armWorse.against];
        expect(arm, armWorse.arm).toBeDefined();
        expect(against, armWorse.against).toBeDefined();
        expect(arm.net, `${kind}: ${armWorse.arm} against ${armWorse.against}`).toBeLessThan(
          against.net
        );
        expect(arm.ordersOnTime).toBeLessThanOrEqual(against.ordersOnTime);
        (verdicts[kind] as Record<string, unknown>).armWorse = {
          ...armWorse,
          net: [arm.net, against.net],
          onTime: [arm.ordersOnTime, against.ordersOnTime],
        };
      }
    }
    askOutput.rule = verdicts;
    writeFileSync(ASK_OUT!, JSON.stringify(askOutput, null, 1));
  });
});

// ---------------------------------------------------------------------------
// How much work to take on: every new programme larger, or larger only where
// the dock has the room (finding GW1), and what the goal tracker would have
// said meanwhile (GP7). MILLOS_PLANT_SIZE_OUT; MILLOS_PLANT_SIZE_ARMS picks
// arms by label, separated by commas (absent: the five the rule and the tracker
// rest on). A claim is checked only when its arm is in the run, so a run
// without the card arms says nothing about the rule.
// ---------------------------------------------------------------------------

const SIZE_OUT = process.env.MILLOS_PLANT_SIZE_OUT;

describe.skipIf(!SIZE_OUT)('how much work to take on', () => {
  const noInput: Policy = {
    label: 'p',
    accepts: false,
    repairs: false,
    lineRate: LINE_RATE,
    service: false,
    proposals: 'leave',
  };
  const ARMS: Record<string, Partial<Policy>> = {
    p: {},
    eager: { commitment: 'eager' },
    'card-larger': { sizeAnswer: 'larger' },
    'card-larger-wait': { sizeAnswer: 'larger', commitment: 'never' },
    'card-advice': { sizeAnswer: 'partner' },
    delegate: { proposals: 'delegate' },
    ...Object.fromEntries(
      [1.25, 1.5, 1.75, 2].flatMap((factor) =>
        (['always', 'safe'] as const).map((when) => [
          `grow-${when} x${factor}`,
          { grow: { factor, when } } satisfies Partial<Policy>,
        ])
      )
    ),
  };
  const wanted = process.env.MILLOS_PLANT_SIZE_ARMS?.split(',').filter(Boolean) ?? [
    'p',
    'eager',
    'card-larger',
    'card-larger-wait',
    'card-advice',
  ];
  interface SizeArm {
    summary: {
      net: number;
      late: number;
      grades: string;
      cards: number;
      otherBetter: number;
      otherBetterHeld: number;
      advisedBest: number;
    };
  }
  const sizeOutput: { shifts: number; arms: Record<string, SizeArm & Record<string, unknown>> } =
    SIZE_OUT && existsSync(SIZE_OUT)
      ? JSON.parse(readFileSync(SIZE_OUT, 'utf8'))
      : { shifts: WHOLE_SHIFTS, arms: {} };
  it.each(wanted)('arm %s', (label) => {
    expect(ARMS[label], label).toBeDefined();
    const outlook: unknown[] = [];
    // The goal tracker's own forecast (dockOutlookRuntime.ts), each time it changes.
    const warnings: { minute: number; orderId: string | null; lateMinutes: number }[] = [];
    const cards = new Map<string, PartnerProposal<'size'>>();
    let next = 0;
    const result = runPolicy(
      { ...noInput, ...ARMS[label], label },
      STANDARD_GAME_SPEED,
      WHOLE_SHIFTS,
      extractRoster(),
      extractDockPredicates(),
      () => {
        const campaign = useOperationsCampaignStore.getState();
        const risk = programmeRiskNow();
        if ((risk?.orderId ?? null) !== (warnings.at(-1)?.orderId ?? null))
          warnings.push({
            minute: round(campaign.elapsedMinutes, 1),
            orderId: risk?.orderId ?? null,
            lateMinutes: risk?.lateMinutes ?? 0,
          });
        for (const proposal of usePartnerProposalStore.getState().proposals)
          if (proposal.kind === 'size') cards.set(proposal.id, proposal as PartnerProposal<'size'>);
        if (campaign.elapsedMinutes < next) return;
        next = campaign.elapsedMinutes + 2;
        const dock = dockState(undefined);
        const projection = projectDock(dock.orders, dock, campaign.elapsedMinutes);
        const open = campaign.orders.filter(
          (order) => order.status !== 'fulfilled' && order.status !== 'cancelled'
        );
        const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
        outlook.push([
          round(campaign.elapsedMinutes, 1),
          shipping.lifecyclePhase,
          round(dock.nextTruckInMinutes, 1),
          campaign.getActiveProductionPlan()?.finishedMaterial ?? null,
          open.map((order, i) => [
            order.id,
            round(order.dueAtMinute, 1),
            projection.completesAt[i] === null ? null : round(projection.completesAt[i]!, 1),
            Math.round(order.requiredKg - order.shippedKg),
          ]),
          dock,
          campaign.execution.dispatchLoad,
        ]);
      }
    );
    const whole = result.rows.filter((row) => !row.partial);
    const compared = [...cards.values()].filter((card) => card.comparison);
    const otherBetter = compared.filter(
      (card) => card.comparison!.bestOptionId !== card.defaultOptionId
    );
    const summary = {
      cards: cards.size,
      larger: [...cards.values()].filter(
        (card) => card.resolution?.ran && card.resolution.optionId === 'larger-programme'
      ).length,
      compared: compared.length,
      otherBetter: otherBetter.length,
      otherBetterHeld: otherBetter.filter((card) =>
        Object.entries(result.end.orders.log).every(
          ([id, { due, completed }]) =>
            !id.startsWith(`${card.facts.programme}-`) || (completed !== null && completed <= due)
        )
      ).length,
      advisedBest: compared.length - otherBetter.length,
      shippedKg: result.totals.shippedKg,
      onTime: result.totals.ordersOnTime,
      late: result.totals.ordersLate,
      forfeited: result.totals.ordersForfeited,
      latePenalties: result.totals.latePenalties,
      net: result.totals.net,
      netPerShift: round(result.totals.net / Math.max(1, whole.length), 1),
      grades: whole.map((row) => row.grade ?? '-').join(''),
      programmes: result.end.programmesAccepted,
      grown: sizeDecisions.filter((decision) => decision.grown).length,
      asked: sizeDecisions.length,
      tightest: result.end.orders.tightestMarginMinutes,
    };
    // Late orders the tracker never named before their due time.
    const unwarned = Object.entries(result.end.orders.log)
      .filter(([, { due, completed }]) => completed !== null && completed > due)
      .filter(([id, { due }]) => !warnings.some((w) => w.orderId === id && w.minute < due))
      .map(([id]) => id);
    sizeOutput.arms[label] = {
      summary,
      unwarned,
      rows: result.rows,
      cards: [...cards.values()].map(({ facts: _facts, ...card }) => card),
      nets: whole.map((row) => row.net),
      decisions: [...sizeDecisions],
      orders: result.end.orders.log,
      warnings,
      outlook,
    };
    writeFileSync(SIZE_OUT!, JSON.stringify(sizeOutput));
    process.stdout.write(`${table(result)}\n${label} ${JSON.stringify(summary)}\n`);
    expect(whole).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    // GP7: with nobody touching the plant every order leaves on time, so the
    // tracker never says otherwise.
    if (label === 'p') {
      expect(warnings).toEqual([]);
      if (WHOLE_SHIFTS === 10) expect(result.totals.net).toBeCloseTo(42_593.2, 1);
    }
    // Taken early every time, orders do leave late, and the tracker named each
    // one before it was due.
    if (label === 'eager') {
      expect(result.totals.ordersLate).toBeGreaterThan(0);
      expect(unwarned).toEqual([]);
    }
  });

  it('the delegation rule holds for the programme’s size (DELEGATION_EVIDENCE)', () => {
    if (WHOLE_SHIFTS !== 10) return;
    const armOf = (label: string | null) =>
      sizeOutput.arms[label?.replace(/^size:/, '') ?? '']?.summary;
    const { otherBetter, otherWorse } = DELEGATION_EVIDENCE.size;
    expect([otherBetter, otherWorse]).not.toContain(null);
    // Each claim is read where its arm ran. The other answer won, and what the
    // record said held: every order of those programmes left on time.
    const better = armOf(otherBetter);
    if (better) expect(better.otherBetterHeld, `other better in ${otherBetter}`).toBeGreaterThan(0);
    const worse = armOf(otherWorse);
    if (worse) expect(worse.advisedBest, `other worse in ${otherWorse}`).toBeGreaterThan(0);
    // Taken every time it costs the shift's record; taken as advised it does
    // not, and it nets more than arm p, where nobody answers.
    const [larger, advised] = [armOf('card-larger'), armOf('card-advice')];
    if (larger) expect(larger.late).toBeGreaterThan(0);
    if (advised) {
      expect(advised).toMatchObject({ late: 0, grades: 'A'.repeat(10) });
      expect(advised.net).toBeGreaterThan(42_593.2);
    }
  });
});

// ---------------------------------------------------------------------------
// Buyers' capacity contracts (findings FE1 and FE2): nothing signed, one buyer
// every time it is free, every card signed, and every card answered as the
// partner advises. MILLOS_PLANT_CONTRACTS_OUT; MILLOS_PLANT_CONTRACTS_ARMS
// picks arms by label, separated by commas (absent: all five; empty: none). A
// second run on the same file adds its arms, and the claims are checked once
// all are there.
// ---------------------------------------------------------------------------

const CONTRACTS_OUT = process.env.MILLOS_PLANT_CONTRACTS_OUT;
const CONTRACT_ARMS: Record<string, { policy: Partial<Policy>; buyer?: Buyer }> = {
  'k-none': { policy: {} },
  'k-growers': { policy: {}, buyer: 'growers' },
  'k-grid': { policy: {}, buyer: 'grid' },
  'k-sign': { policy: { capacityAnswer: 'sign' } },
  'k-advice': { policy: { capacityAnswer: 'partner' } },
};

interface ContractArm {
  summary: {
    shippedKg: number;
    onTime: number;
    late: number;
    grades: string;
    net: number;
    nets: number[];
    cards: number;
    asked: { buyer: string; advised: string; answered: string | null; by: string | null }[];
    compared: number;
    otherBetter: number;
    advisedBest: number;
    contracts: { buyer: string; start: number; minutes: number; repeat: boolean; paid: number }[];
    booked: number;
  };
}

describe.skipIf(!CONTRACTS_OUT)('buyers’ capacity contracts', () => {
  const wanted =
    process.env.MILLOS_PLANT_CONTRACTS_ARMS?.split(',').filter(Boolean) ??
    Object.keys(CONTRACT_ARMS);
  const output: { shifts: number; arms: Record<string, ContractArm & Record<string, unknown>> } =
    CONTRACTS_OUT && existsSync(CONTRACTS_OUT)
      ? JSON.parse(readFileSync(CONTRACTS_OUT, 'utf8'))
      : { shifts: WHOLE_SHIFTS, arms: {} };

  it.each(wanted)('arm %s', (label) => {
    const arm = CONTRACT_ARMS[label];
    expect(arm, label).toBeDefined();
    const cards = new Map<string, PartnerProposal<'capacity'>>();
    const result = runPolicy(
      {
        label,
        accepts: false,
        repairs: false,
        lineRate: LINE_RATE,
        service: false,
        proposals: 'leave',
        ...arm.policy,
      },
      STANDARD_GAME_SPEED,
      WHOLE_SHIFTS,
      extractRoster(),
      extractDockPredicates(),
      () => {
        for (const proposal of usePartnerProposalStore.getState().proposals)
          if (proposal.kind === 'capacity')
            cards.set(proposal.id, proposal as PartnerProposal<'capacity'>);
        const open = useOperationsCampaignStore
          .getState()
          .orders.some((order) => order.id === FIRST_ORDER_ID && order.status !== 'fulfilled');
        // The guided first delivery signs nothing, as the card never does.
        if (arm.buyer && !open) signCapacity(arm.buyer);
      }
    );
    const whole = result.rows.filter((row) => !row.partial);
    // The part shift before the first whole one is outside the totals, as its net is.
    const settled = useOperationsCampaignStore
      .getState()
      .reports.slice(1)
      .flatMap((report) => report.metrics.book?.closed ?? []);
    const asked = [...cards.values()];
    const compared = asked.filter((card) => card.comparison);
    const summary: ContractArm['summary'] = {
      shippedKg: result.totals.shippedKg,
      onTime: result.totals.ordersOnTime,
      late: result.totals.ordersLate,
      grades: whole.map((row) => row.grade ?? '-').join(''),
      net: result.totals.net,
      nets: whole.map((row) => row.net),
      cards: asked.length,
      asked: asked.map((card) => ({
        minute: round(card.raisedAtMinute, 1),
        buyer: card.facts.buyer,
        call: card.facts.call,
        targetKg: card.facts.targetKg,
        forecastKg: Math.round(card.facts.workKg),
        forecastKwh: card.facts.workKwh === null ? null : Math.round(card.facts.workKwh),
        advised: card.defaultOptionId,
        answered: card.resolution?.optionId ?? null,
        by: card.resolution?.decidedBy ?? null,
        measured: card.comparison?.prices.find((priced) => priced.id === 'sign-contract')?.price
          .net,
        best: card.comparison?.bestOptionId ?? null,
      })),
      compared: compared.length,
      otherBetter: compared.filter((card) => card.comparison!.bestOptionId !== card.defaultOptionId)
        .length,
      advisedBest: compared.filter((card) => card.comparison!.bestOptionId === card.defaultOptionId)
        .length,
      contracts: settled.map((booking) => ({
        buyer: booking.buyer,
        start: round(booking.start, 1),
        minutes: contractMinutes(booking),
        repeat: booking.repeat,
        paid: contractResult(booking),
        work: Object.fromEntries(
          Object.entries(booking.work).map(([key, value]) => [key, Math.round(value)])
        ),
      })),
      booked: settled.reduce((sum, booking) => sum + contractResult(booking), 0),
    };
    output.arms[label] = { summary, rows: result.rows };
    writeFileSync(CONTRACTS_OUT!, JSON.stringify(output, null, 1));
    process.stdout.write(`${table(result)}\n${label} ${JSON.stringify(summary)}\n`);
    expect(whole).toHaveLength(WHOLE_SHIFTS);
    expect(Math.abs(result.end.materialBalanceErrorKg)).toBeLessThan(0.001);
    if (WHOLE_SHIFTS !== 10) return;
    // A contract pays for work on the orders there are: it moves no kilogram,
    // no due time and no grade, and the net by exactly what it paid or charged.
    expect(summary.shippedKg).toBeCloseTo(209_500, 1);
    expect(summary.onTime).toBe(52);
    expect(summary.late).toBe(0);
    expect(summary.grades).toBe('A'.repeat(10));
    expect(summary.net - summary.booked).toBeCloseTo(42_593.2, 0);
  });

  it('the delegation rule holds for the capacity card (DELEGATION_EVIDENCE)', () => {
    const { otherBetter, otherWorse } = DELEGATION_EVIDENCE.capacity;
    const armOf = (label: string | null) => label?.replace(/^contracts:/, '') ?? '';
    for (const [claim, count] of [
      [otherBetter, 'otherBetter'],
      [otherWorse, 'advisedBest'],
    ] as const) {
      // A named claim needs its own arm; a null one, every arm.
      const needs = claim ? [armOf(claim)] : Object.keys(CONTRACT_ARMS);
      if (!needs.every((label) => output.arms[label])) {
        process.stdout.write(`not checked: ${count} needs ${needs.join(', ')}\n`);
        continue;
      }
      if (claim)
        expect(output.arms[armOf(claim)].summary[count], `${count} in ${claim}`).toBeGreaterThan(0);
      // A null claim is a claim: no arm here found it.
      else
        for (const [label, { summary }] of Object.entries(output.arms))
          expect(summary[count], `${count} in ${label}`).toBe(0);
    }
  });
});

// ---------------------------------------------------------------------------
// The early programme's price against what the dock then did (plan wave 3d;
// MILLOS_PLANT_COMMIT_DEBUG=<out.json>). A diagnostic, not a gate: every
// shipping departure (minute, product, kg, orders loaded) and, at every early
// take, the dock as the stores then stood and the price the button showed.
// ---------------------------------------------------------------------------

const COMMIT_DEBUG = process.env.MILLOS_PLANT_COMMIT_DEBUG;

describe.skipIf(!COMMIT_DEBUG)('the early programme against the dock (diagnostic)', () => {
  it('logs departures and every early take', () => {
    const roster = extractRoster();
    const predicates = extractDockPredicates();
    const scale = Number(process.env.MILLOS_PLANT_COMMIT_SCALE ?? 1);
    const commitment = (process.env.MILLOS_PLANT_COMMIT_POLICY ?? 'slack') as
      | 'eager'
      | 'slack'
      | 'never'
      | 'priced';
    const departures: Record<string, unknown>[] = [];
    const takes: Record<string, unknown>[] = [];
    const seenTakes = new Set<string>();
    const snapshots: Record<string, unknown>[] = [];
    let nextSnapshot = 0;
    let lastManifest = 0;
    const stock = () => {
      const out = { flour: { tested: 0, bench: 0 }, semolina: { tested: 0, bench: 0 } };
      for (const b of useMaterialFlowStore.getState().productionBatches)
        if (b.availableKg > 0 && b.disposition === 'released')
          out[b.materialType][b.awaitingTest ? 'bench' : 'tested'] += Math.round(b.availableKg);
      return out;
    };
    const onTick = () => {
      const flow = useMaterialFlowStore.getState();
      const campaign = useOperationsCampaignStore.getState();
      if (flow.manifestSequence !== lastManifest) {
        lastManifest = flow.manifestSequence;
        const m = flow.manifests.at(-1);
        if (m?.kind === 'shipping')
          departures.push({
            minute: round(campaign.elapsedMinutes, 1),
            kg: Math.round(m.actualKg),
            product: m.materials.map((x) => x.type).join('+'),
            orders: [...new Set((m.orderLoads ?? []).map((l) => l.orderId))].join(' '),
          });
      }
      if (campaign.elapsedMinutes >= nextSnapshot) {
        nextSnapshot += 20;
        const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
        const load = campaign.execution.dispatchLoad;
        snapshots.push({
          minute: round(campaign.elapsedMinutes, 1),
          phase: shipping.lifecyclePhase,
          active: shipping.truckActive,
          nextArrival: round(shipping.nextArrivalMinutes, 1),
          load: { status: load.status, kg: Math.round(load.loadedKg), product: load.materialType },
          line: campaign.getActiveProductionPlan()?.finishedMaterial ?? null,
          stock: stock(),
          open: campaign.orders
            .filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled')
            .map((o) => ({
              id: o.id,
              product: o.recipe.finishedMaterial,
              priority: o.priority,
              left: Math.round(o.requiredKg - o.shippedKg),
              due: round(o.dueAtMinute, 1),
              active: o.id === campaign.activeOrderId,
              rate: o.latePenaltyPerKgHour,
            })),
        });
      }
      for (const p of usePartnerProposalStore.getState().proposals) {
        if (p.kind !== 'commitment' || p.status !== 'resolved' || seenTakes.has(p.id)) continue;
        if (p.resolution?.optionId !== 'take') continue;
        seenTakes.add(p.id);
        const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
        takes.push({
          minute: round(campaign.elapsedMinutes, 1),
          priced: (p.facts as { lateMinutes: number }).lateMinutes,
          price: p.options.find((option) => option.id === 'take')?.price,
          raisedAt: p.raisedAtMinute,
          offer: (p.facts as { orders: unknown[] }).orders,
          truck: {
            docked: shipping.truckDocked,
            ready: shipping.transferReady,
            nextArrival: round(shipping.nextArrivalMinutes, 1),
            load: campaign.execution.dispatchLoad.status,
          },
          stock: stock(),
          open: campaign.orders
            .filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled')
            .map((o) => ({
              id: o.id,
              product: o.recipe.finishedMaterial,
              priority: o.priority,
              left: Math.round(o.requiredKg - o.shippedKg),
              due: round(o.dueAtMinute, 1),
              active: o.id === campaign.activeOrderId,
            })),
        });
      }
    };
    const result = runPolicy(
      {
        label: `debug-${commitment}-d${scale}`,
        accepts: false,
        repairs: false,
        lineRate: LINE_RATE,
        service: false,
        proposals: 'leave',
        commitment,
        demandScale: scale,
      },
      STANDARD_GAME_SPEED,
      WHOLE_SHIFTS,
      roster,
      predicates,
      onTick
    );
    writeFileSync(
      COMMIT_DEBUG!,
      JSON.stringify(
        {
          totals: result.totals,
          orders: result.end.orders.log,
          departures,
          takes,
          snapshots,
        },
        null,
        1
      )
    );
  });
});
