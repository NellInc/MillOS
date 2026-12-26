/**
 * Plant measurement (review instrument, not a gate; plan item 0.2). Runs the
 * real central tick and the real stores for ten whole shifts at the standard
 * pace, with no browser and no renderer, and writes what the plant made, sold
 * and spent per shift. Inert in the ordinary suite: it runs only when an
 * output path is given in MILLOS_PLANT_MEASURE_OUT.
 *
 * WHAT IS DRIVEN, AND FROM WHERE
 * - The central tick: `unifiedGameTick` every 0.5 s of real time (the
 *   CentralTickSystem interval), at pace 30 (`STANDARD_GAME_SPEED`).
 * - The machine roster: the real `machines` useMemo in MillScene.tsx, executed
 *   from source as UnifiedGameTick.playableJourney.test.ts does.
 * - Line rate 0.8: a fresh session boots at 80% (App.tsx:279-281). The
 *   playableJourney tests pin 1.0; this harness measures what a player gets.
 * - Three steps advance only inside components, so this file makes the same
 *   store calls those components make:
 *   1. Trucks. TruckBay's useFrame (TruckBay.tsx:3222-3240) calls tickTrucks,
 *      which per render frame advances each dock's controller through
 *      advanceTruckClock and stepTruckController (:3286-3332), consumes a
 *      ready arrival (:3337-3339), records a departure (:3340-3342) and writes
 *      docked, transfer-ready and lifecycle from its own predicates on the
 *      interpolated pose (:3344-3357, :3413-3414, :3459-3471). Controllers
 *      start as TruckBay builds them (:3054-3066). The predicates are executed
 *      from TruckBay's source, not copied. Render frames are 1/60 s, 30 per tick.
 *   2. Machine load, temperature, vibration and trips. MachineSimulationController's
 *      useFrame (MachineSimulationController.tsx:211-230) calls
 *      updateOfflineMachineMetrics with the plant seconds accumulated since its
 *      last call, once every two real seconds (every 30 frames, at least 2 s
 *      apart): here every 4 ticks. Load drives wear and site energy demand.
 *   3. Player presses. Accepting a programme mirrors PlayableShift.tsx's debrief
 *      button "Accept next delivery programme" (acceptNextProgramme('operator'),
 *      gated on its canNext, deriveOperationsPlay(...).canAcceptNextProgramme). Repairs mirror the three work-order buttons in
 *      PredictiveMaintenancePanel.tsx:412-470: Dispatch service unit when
 *      missingPartsForOrder is empty (:352-355, :415), Verify repair, Restart
 *      (with its recordOperatorAction). A press happens on the first tick its
 *      button would be enabled.
 *
 * MIRRORED COMPONENT LINES. Each is a store call this file makes because a
 * component, not the tick, makes it in the game. When any of these changes,
 * change the mirror here, or the measurement describes a different game.
 * - App.tsx:279-281: setProductionSpeed(0.8) at boot (the line-rate levers use
 *   the same call, as the slider does at SettingsPanel.tsx:257).
 * - MillScene.tsx: the `machines` useMemo roster (executed from source).
 * - MillScene.tsx:1015 mounts MachineSimulationController; its useFrame,
 *   MachineSimulationController.tsx:211-230, calls updateOfflineMachineMetrics
 *   every 30 frames at least 2 s apart.
 * - TruckBay.tsx:3054-3066 controller construction; :3222-3240 useFrame into
 *   tickTrucks; :3262-3263 shippingServiceComplete; :3286-3332 clock and
 *   controller steps; :3337-3342 consumeTruckArrival / recordTruckDeparture;
 *   :3344-3357 interpolated pose; :3413-3414, :3459-3471 docked, transfer-ready
 *   and lifecycle writes; :3549-3575 shipping before receiving. The three
 *   predicates (isTruckPhysicallyDocked, isTruckTransferReady,
 *   getTruckLifecycle) are executed from TruckBay's source.
 * - PlayableShift.tsx: canNext (deriveOperationsPlay(...).canAcceptNextProgramme)
 *   and the debrief's acceptNextProgramme('operator') button.
 * - PartnerProposalCards.tsx: each card button is answerPartnerProposal(id,
 *   option, 'operator'); each delegation toggle is setDelegation(kind, value).
 *   An arm that answers a kind sets it to "ask" first, as a player must
 *   (a kind's default follows the delegation rule, DELEGATION_EVIDENCE).
 * - PredictiveMaintenancePanel.tsx:352-355 unavailable parts, :412-470 the
 *   Dispatch service unit, Verify repair and Restart buttons (Restart also
 *   records recordOperatorAction).
 * - MachineInspector.tsx handleMaintenance: beginUnitService (systems/unitService.ts)
 *   then recordOperatorAction. The service takes the unit offline for its type's
 *   serviceMinutes on the game clock and one part at the start; the tick brings
 *   it back (stepUnitWork). No wall-clock delay is left to mirror (D7).
 * - The tick, not a component, takes in each grain delivery: the grain is
 *   bought (grainPrice.ts) and the parts the reorder rule has on order arrive
 *   (breakdownStore PARTS_REORDER_RULE). Nothing here mirrors it.
 * - The outage lever takes a unit down as the tick does for a fault that is not
 *   wear: UnifiedGameTick.ts:174-182 (updateMachineStatus critical, then
 *   triggerBreakdown), with the mill wear type from inferBreakdownType (:472-477).
 *
 * ARMS (identical starting state)
 * - a: every programme accepted when offered; every repair pressed when available.
 * - b: nothing accepted; the same repair presses. The guided three-order
 *      programme (18 t) is loaded at reset and needs no acceptance, so a and b
 *      are the same run until it is fulfilled.
 * - c: arm a with no input beyond acceptance (no repairs).
 *
 * LEVERS (MILLOS_PLANT_LEVERS_OUT; each is arm a with one thing changed)
 * - Outage: rm-102 (the only mill feeding sifter-b and packer-1) down for 60,
 *   120 and 240 game minutes, and rm-102 with rm-103 (the only feed of
 *   sifter-c and packer-2) down for 240, from the first tick at least an hour
 *   into shift 2 with an order open and the packers running. The player holds
 *   the service unit back so that hold plus the breakdown's own repair time
 *   equals the outage; the restart then services the mill (performMaintenance
 *   no longer services the mill: it returns just below its breakdown wear
 *   (productionStore repairedWear) with a wear prediction open.
 * - Line rate 0.6, 1.0, 1.2 for the whole run.
 * - Routine service: Maintain on every unit with an open wear prediction.
 *
 * SHIPMENT POLICIES (MILLOS_PLANT_SHIPMENT_OUT; plan item 3.0a)
 * - Arm a with routine service, under the shipment plan's default, 'fill' and
 *   'partial' policies (src/simulation/shipmentPlan.ts). The policy is passed
 *   as unifiedGameTick's second argument; the game's central tick passes
 *   only its context, so it runs DEFAULT_SHIPMENT_POLICY ('fill' since plan
 *   item 3.4; 'default' is the old rule, kept to be measured), and no save
 *   carries it.
 *
 * DISPATCH BY GRADE AND THE BENCH (MILLOS_PLANT_GRADE_OUT; plan items 3.2, 3.4)
 * - Every arm runs the lab's bench (stepLabBench in the tick) unless its
 *   policy sets labBench false, passed as unifiedGameTick's third argument
 *   (measurement only, like the shipment policy). A grade ledger reads every
 *   shipping manifest's orderLoads against the orders' minimums.
 *
 * WHAT THIS HARNESS DOES NOT MODEL
 * - Yard holds that need rendered positions: the dock forklift in its lane
 *   keeping the doors open (TruckBay.tsx:3326-3327), a manually driven
 *   forklift in a truck's path and the village bus on the south road
 *   (:3305-3320). Without them dispatch cadence here is an upper bound.
 * - Safety holds, drills, E-stops, clock holds and pauses (none are raised).
 * - Routine Maintain, Schedule / Complete of a predicted service, Restart
 *   unit, the line-rate slider and the + / - keys: no ARM presses them. The
 *   LEVERS below press Maintain (service) and set the line rate, one each.
 * - QC lab tests: only OverviewPanel.tsx:576-582 starts one, on a press. No
 *   arm presses it, so tests run and failed are 0 by construction.
 * - Incidents and recovery challenges: without a Chronicle charter only a
 *   self-started challenge raises one, and no arm starts one. No charter is signed.
 * - SCADA. Every graphics preset enables it (graphicsStore enableSCADA), and
 *   once its sync pushes values it sets scadaLive (store.ts:901-903), after
 *   which the useFrame above returns early (MachineSimulationController.tsx:213)
 *   and the SCADA adapter writes temperature and vibration; load still follows
 *   storeOwnedLoad. This harness runs the offline model throughout, so wear,
 *   trip and breakdown timing and energy demand may differ from a session
 *   with SCADA live. Shipped kg is bounded by orders and the yard, not by it.
 * - The workplace agreement, AI agents and the on-device AI: all left at
 *   their defaults.
 * - The Chronicle, except in an arm with `charter`: there a sandbox charter is
 *   signed before the first tick (chronicleStore sign) and the crop year is
 *   held at the arm's kind on every tick (test-side: the crop otherwise
 *   changes at shift 9). Sandbox draws no events or forecasts.
 * - Frame-rate variation: render frames are a fixed 1/60 s.
 * - Network: fetch is stubbed to reject, as playableJourney does.
 */
import { readFileSync } from 'node:fs';
import * as ts from 'typescript';
import { vi } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { MachineType, type MachineData } from '../../types';
import { centralTick } from '../CentralTickSystem';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';
import { DEFAULT_SHIPMENT_POLICY, type ShipmentPolicy } from '../../simulation/shipmentPlan';
import { minimumServiceWear, useProductionStore } from '../../stores/productionStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import {
  programmeOfOrder,
  recordOperatorAction,
  useOperationsCampaignStore,
  type ShiftCampaignReport,
} from '../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useTruckScheduleStore, type TruckLifecyclePhase } from '../../stores/truckScheduleStore';
import { missingPartsForOrder, useBreakdownStore } from '../../stores/breakdownStore';
import { beginUnitService } from '../unitService';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import {
  priceOption,
  projectDock,
  PROPOSAL_KIND_IDS,
  type CommitmentFacts,
  type PartnerProposal,
} from '../../simulation/partnerProposals';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import type { ImprovementId } from '../../chronicle/types';
import { answerPartnerProposal, dockState } from '../partnerProposalRuntime';
import { largerOrderKg, orderUntouched } from '../../simulation/programmes';
import {
  BENCH_CONTROL_SOURCE,
  OPERATOR_CONTROL_SOURCE,
  useQCLabStore,
} from '../../stores/qcLabStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useLogisticsLayoutStore } from '../../stores/logisticsLayoutStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { useUIStore } from '../../stores/uiStore';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { deriveOperationsPlay } from '../../simulation/operationsPlay';
import { getMachineOperationalState } from '../../simulation/machineMotion';
import { shiftMargin } from '../../simulation/shiftReview';
import { toSimulationMinutes } from '../../simulation/simulationClock';
import { plantSecondsForRealSeconds } from '../../simulation/pace';
import { updateOfflineMachineMetrics } from '../../components/machines/MachineSimulationController';
import {
  createTruckController,
  getTruckControllerPose,
  interpolateTruckControllerState,
  stepTruckController,
  type TruckControllerState,
} from '../../components/truckbay/truckController';
import type { TruckAnimState } from '../../components/truckbay/useTruckPhysics';
import {
  advanceTruckClock,
  TRUCK_CONTROLLER_STEP_SECONDS,
} from '../../components/truckbay/truckClock';

export const LINE_RATE = 0.8;
export const RENDER_FRAME_SECONDS = 1 / 60;
export const TICK_SECONDS = centralTick.getStats().tickInterval;
const FRAMES_PER_TICK = Math.round(TICK_SECONDS / RENDER_FRAME_SECONDS);
/** MachineSimulationController updates every 30 frames, at least 2 s apart. */
const METRIC_UPDATE_TICKS = Math.round(2 / TICK_SECONDS);
/** TruckBay advances shipping, then receiving, each frame (TruckBay.tsx:3549-3575). */
const DOCKS = ['shipping', 'receiving'] as const;
type Dock = (typeof DOCKS)[number];

// ---------------------------------------------------------------------------
// Source-executed pieces of components (the roster and the dock predicates)
// ---------------------------------------------------------------------------

export function extractRoster() {
  const file = ts.createSourceFile(
    'MillScene.tsx',
    readFileSync('src/components/MillScene.tsx', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const bodies: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(file) === 'machines' &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      node.initializer.expression.getText(file) === 'useMemo'
    ) {
      const factory = node.initializer.arguments[0];
      if (factory && ts.isArrowFunction(factory)) bodies.push(factory.body.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (bodies.length !== 1) throw new Error(`MillScene roster: found ${bodies.length} factories`);
  const js = ts.transpileModule(`function buildRoster() ${bodies[0]}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  return new Function('SITE_LAYOUT', 'MachineType', `${js}; return buildRoster();`) as (
    layout: typeof SITE_LAYOUT,
    types: typeof MachineType
  ) => MachineData[];
}

export function extractDockPredicates() {
  const file = ts.createSourceFile(
    'TruckBay.tsx',
    readFileSync('src/components/TruckBay.tsx', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const names = ['isTruckPhysicallyDocked', 'isTruckTransferReady', 'getTruckLifecycle'];
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(file)))
      found.push(`const ${node.getText(file)};`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (found.length !== names.length)
    throw new Error(`TruckBay predicates: found ${found.length} of ${names.length}`);
  return new Function(
    ts.transpileModule(found.join('\n'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText + `;return {${names.join(',')}};`
  )() as {
    isTruckPhysicallyDocked: (pose: TruckAnimState) => boolean;
    isTruckTransferReady: (pose: TruckAnimState) => boolean;
    getTruckLifecycle: (pose: TruckAnimState) => TruckLifecyclePhase;
  };
}

// ---------------------------------------------------------------------------
// Measurement
// ---------------------------------------------------------------------------

export type Arm = 'a' | 'b' | 'c';

/** A player policy and the one floor lever it moves. */
export interface Policy {
  label: string;
  accepts: boolean;
  repairs: boolean;
  lineRate: number;
  /** Press Maintain on a unit whenever it carries an open wear prediction. */
  service: boolean;
  /** Units taken down mid-order in shift 2, held down for this many game minutes. */
  outage?: {
    machineIds: string[];
    minutes: number;
    /** Default mid-order (packers running); dispatch-wait: line idle, all owed packed. */
    placement?: 'mid-order' | 'dispatch-wait' | 'at-minute';
    /** With placement 'at-minute': game minutes since the start of the run. */
    atMinute?: number;
  };
  /** Test-side: every order accepted after the guided programme scaled in kg. */
  demandScale?: number;
  /** Test-side: every order accepted after the guided programme, its due window scaled. */
  dueScale?: number;
  /** Test-side: each packer's processingRate (kg per plant s at line rate 1; product: 25). */
  packerRate?: number;
  /**
   * Test-side: the shipment plan's policy (src/simulation/shipmentPlan.ts),
   * passed as unifiedGameTick's second argument. The game passes none and
   * runs the default; no save carries it.
   */
  shipment?: ShipmentPolicy;
  /**
   * How the player meets the partner's proposals (plan item 3.0). Absent, as
   * the arm's buttons did before proposals existed: every `service` proposal
   * answered "run on" unless the arm services, every `programme` proposal
   * "hold" unless it accepts. So every older arm measures the plant it
   * measured. 'leave': no answer, the partner's choice runs at the window's
   * close. 'run-on': `service` answered "run on", programmes left to the partner.
   * 'delegate': both kinds set to "decide and tell me" before the first tick.
   * 'service' / 'quiet': every `service` proposal answered "service now" or
   * "service at the quiet spell" (quiet answered "service now" where the card
   * does not offer it), programmes left to the partner (plan item 3.3).
   */
  proposals?: 'leave' | 'run-on' | 'delegate' | 'service' | 'quiet';
  /** Test-side: false runs the tick without the lab's bench (plan item 3.2). */
  labBench?: boolean;
  /** How the player answers `dispatch` proposals (plan item 3.4); absent, left to the partner. */
  dispatch?: 'hold' | 'send';
  /**
   * How the player answers `commitment` proposals, the next programme offered
   * early (plan item 3.7): 'eager' takes it as soon as offered; 'slack' takes
   * it only when its button prices no lateness (the dock has the room);
   * 'never' waits; 'priced' takes it exactly when the take button's price
   * (projectDock, plan wave 3d) shows no order made late, re-priced with the
   * arm's demand scale on the offer as the arm scales the orders taken.
   * Absent, left to the partner (its default waits).
   */
  commitment?: 'eager' | 'slack' | 'never' | 'priced';
  /**
   * Test-side: every programme accepted after the guided one grown to `factor`
   * times its size the moment it is accepted, same customers and due times
   * (programmes.ts largerOrderKg, orders nobody has started to load).
   * 'always' grows every one; 'safe' only where the dock projection puts no
   * order at risk (projectDock). What each decision saw is kept in
   * `sizeDecisions`.
   */
  grow?: { factor: number; when: 'always' | 'safe' };
  /** How the player answers `size` proposals (GW1): the larger programme, or as the partner advises; absent, left. */
  sizeAnswer?: 'larger' | 'partner';
  /** How the player answers ordinary `programme` proposals; absent, as `proposals` says. */
  programmeAnswer?: 'hold';
  /** How the player answers `forfeit` proposals (plan item 3.7); absent, left to the partner. */
  forfeitAnswer?: 'keep';
  /** A sandbox charter signed before the first tick, its crop year held at this kind. */
  charter?: 'wet' | 'sprouted' | 'typical' | 'dry';
  /** Test-side, with `charter`: these Chronicle plans installed before the first tick. */
  chroniclePlans?: string[];
  /**
   * How the player meets `temper` proposals (plan item 7.7); absent, left to
   * the partner. 'partner': its own choice, pressed on the first tick;
   * 'lapse': asked, never answered (the window runs out); 'skilled': dry
   * only while an open order the standard stamp misses still lacks flour
   * that meets it (skilledTemper).
   */
  temperAnswer?: 'standard' | 'dry-first' | 'partner' | 'lapse' | 'skilled';
  /**
   * How the player meets `capacity` proposals (FE1); absent, left unanswered,
   * which signs nothing. 'sign': every card signed; 'partner': its own advice,
   * pressed on the first tick.
   */
  capacityAnswer?: 'sign' | 'partner';
  /**
   * With `charter`: the charter is signed on this seed for an unsettled mill
   * (finding GW1), and its two cards a truck prices, the early programme and
   * the programme's size, are met by `answer`, tried on every open one every
   * tick; null leaves it open (unsettled.playtest.test.ts).
   */
  unsettled?: { seed: number; answer: (card: PartnerProposal) => string | null };
  /**
   * Test-side, with `charter`: the crop year is held 'typical' for this many
   * whole shifts first, then at the charter's kind, as a chronicle's year
   * turns (plan item 3.1: the silos then hold sound grain to blend with).
   */
  cropTurn?: number;
  /** Measurement only: false runs the tick with the plant-wide crop penalty and no intake card. */
  intake?: boolean;
  /** How the player meets `intake` proposals (plan item 3.1); absent, left to the partner. */
  /** 'partner': the partner's own choice, pressed on the first tick (the window's cost apart). */
  intakeAnswer?: 'accept' | 'blend' | 'refuse' | 'partner';
  /** Measurement only: false raises no plant incident from an ignored wear warning. */
  plantIncidents?: boolean;
  /**
   * Test-side (plan item 3.5): one incident raised by the plant, on the first
   * tick from `fromShift` whole shifts on where `when` holds, answered
   * `answer` (absent, left to the partner).
   */
  incident?: {
    kind: 'delayed_truck' | 'dust_filter_pressure' | 'power_sag';
    when: 'due-soon' | 'slack' | 'worn' | 'fresh';
    fromShift: number;
    answer?: string;
  };
}

export const ARM_POLICY: Record<Arm, Policy> = {
  a: { label: 'a', accepts: true, repairs: true, lineRate: LINE_RATE, service: false },
  b: { label: 'b', accepts: false, repairs: true, lineRate: LINE_RATE, service: false },
  c: { label: 'c', accepts: true, repairs: false, lineRate: LINE_RATE, service: false },
};

export interface ShiftRow {
  shift: number;
  shiftKey: string;
  partial: boolean;
  windowMinutes: number;
  gameMinutesTicked: number;
  milledKg: number;
  packedKg: number;
  shippedKg: number;
  dispatchedKgReported: number;
  ordersOnTime: number;
  ordersLate: number;
  ordersOverdueOpen: number;
  /** Orders forfeited in the window at their lateness bound (plan item 3.7). */
  ordersForfeited: number;
  programmesAccepted: number;
  revenue: number;
  energyCost: number;
  automationCost: number;
  wasteCost: number;
  maintenanceCost: number;
  demurrageCost: number;
  latePenalties: number;
  grainCost: number;
  partsCost: number;
  stockHeld: number;
  net: number;
  grade: string | null;
  qualityFailureKg: number;
  minProductQuality: number;
  breakdowns: number;
  minutesAnyMachineDown: number;
  machineDownMinutes: number;
  packerIdleMinutes: number;
  qcTests: number;
  qcFailed: number;
  qcBench: number;
  qcOperator: number;
  qcOther: number;
  repairPresses: number;
  breakdownMachines: string;
  servicePresses: number;
  servicePartsUsed: number;
  outageMinutes: number;
  /** Slack: game minutes in each state (see output.definitions). */
  idleNoOrder: number;
  idleOwedPacked: number;
  idleOwedUnpacked: number;
  runMillLimited: number;
  runSifterLimited: number;
  runPackerLimited: number;
  packerUtilisationRunning: number;
  stockWaitingForTruck: number;
  truckLoading: number;
  truckWaitingForMaterial: number;
  shippingDepartures: number;
  receivingDeliveries: number;
  minSiloKg: number;
  grainRefusedKg: number;
  noGrainMinutes: number;
  blockedUnitMinutes: number;
  dockScheduled: number;
  dockApproaching: number;
  dockDocked: number;
  dockServicing: number;
  dockDeparting: number;
}

export interface ArmResult {
  arm: string;
  pace: number;
  lineRate: number;
  rows: ShiftRow[];
  totals: Record<string, number>;
  end: {
    programmesAccepted: number;
    openOrders: number;
    machinesDown: string[];
    wear: Record<string, number>;
    parts: Record<string, number>;
    /** The least stock of each part seen on any tick of the run. */
    minParts: Record<string, number>;
    /** Parts taken from stock over the run (every fall in a part's count). */
    partsUsed: number;
    materialBalanceErrorKg: number;
    materialBalance: Record<string, number>;
    genealogyRecordsOverflowTicks: number;
    fetchCalls: number;
    outageStart: Record<string, unknown> | null;
    orders: {
      tracked: number;
      /** Per order: first tick seen (accepted), due and completion, in game minutes. */
      log: Record<string, { seen: number; due: number; completed: number | null }>;
      shortAtDue: number;
      shortAtDueKg: number;
      overdueOpenAtEnd: number;
      forfeited: number;
      tightestMarginMinutes: number | null;
      tightestOrder: string | null;
      fulfilled: number;
    };
    qualityFirstBelow: Record<string, number | null>;
    /** Packed kg per packer in 10-game-minute bins of campaign time. */
    packedByPacker10: Record<string, number[]>;
  };
}

export const round = (value: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/** Test-side: the charter arm's crop year, held (the Chronicle moves it at shift 9). */
function holdCrop(kind: NonNullable<Policy['charter']>) {
  const crop = useChronicleStore.getState().chronicle.crop;
  if (crop?.kind === kind && !crop.treated) return;
  useChronicleStore.setState((state) => ({
    chronicle: {
      ...state.chronicle,
      crop: { index: state.chronicle.crop?.index ?? 0, kind, treated: false },
    },
  }));
}

function resetPlant(makeRoster: ReturnType<typeof extractRoster>, pace: number, lineRate: number) {
  resetUnifiedTickState();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useWorkplaceStore.setState(useWorkplaceStore.getInitialState(), true);
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useLogisticsLayoutStore.setState(useLogisticsLayoutStore.getInitialState(), true);
  useSafetyStore.setState(useSafetyStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useAnnouncementsStore.setState(useAnnouncementsStore.getInitialState(), true);
  usePartnerProposalStore.getState().reset();
  useProductionStore.setState({
    ...useProductionStore.getInitialState(),
    machines: makeRoster(SITE_LAYOUT, MachineType),
  });
  // The line-rate control's call (App.tsx:280 at boot, SettingsPanel.tsx:257 on the slider).
  useProductionStore.getState().setProductionSpeed(lineRate);
  useGameSimulationStore.getState().setGameSpeed(pace);
}

/**
 * The player's answers to the partner's open proposals (Policy.proposals),
 * through the card's own call. Each open proposal is answered on the first
 * tick it is seen, as a press on the first tick a button is enabled.
 */
function answerProposals(policy: Policy): number {
  if (
    (policy.proposals === 'leave' || policy.proposals === 'delegate') &&
    !policy.commitment &&
    !policy.programmeAnswer &&
    !policy.forfeitAnswer &&
    !policy.dispatch &&
    !policy.intakeAnswer &&
    !policy.temperAnswer &&
    !policy.capacityAnswer &&
    !policy.sizeAnswer &&
    !policy.unsettled &&
    !policy.incident?.answer
  )
    return 0;
  let answers = 0;
  for (const proposal of usePartnerProposalStore.getState().proposals) {
    if (proposal.status !== 'open') continue;
    if (policy.unsettled && (proposal.kind === 'commitment' || proposal.kind === 'size')) {
      const answer = policy.unsettled.answer(proposal);
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'capacity') {
      const answer =
        policy.capacityAnswer === 'sign'
          ? 'sign-contract'
          : policy.capacityAnswer && proposal.defaultOptionId;
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'size') {
      const answer =
        policy.sizeAnswer === 'larger'
          ? 'larger-programme'
          : policy.sizeAnswer && proposal.defaultOptionId;
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'temper') {
      const asked = policy.temperAnswer;
      const answer =
        asked === 'partner'
          ? proposal.defaultOptionId
          : asked === 'skilled'
            ? skilledTemper(proposal as PartnerProposal<'temper'>)
            : asked === 'lapse'
              ? null
              : (asked ?? null);
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'intake' || proposal.kind === 'incident') {
      const asked = proposal.kind === 'intake' ? policy.intakeAnswer : policy.incident?.answer;
      const wanted = asked === 'partner' ? proposal.defaultOptionId : asked;
      // Blend where the card offers it, else accept: the player's two buttons.
      const answer =
        wanted && proposal.options.some((option) => option.id === wanted)
          ? wanted
          : wanted === 'blend'
            ? 'accept'
            : null;
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'commitment') {
      const take = proposal.options.find((option) => option.id === 'take');
      const priced = () => {
        // The button's price on the offer the arm will take: its orders scaled
        // as scaleNewOrders scales them once taken.
        const facts = proposal.facts as CommitmentFacts;
        const scale = policy.demandScale ?? 1;
        const orders = facts.orders.map((order) => ({
          ...order,
          kg: Math.round(order.kg * scale),
        }));
        const price = priceOption('commitment', 'take', {
          ...facts,
          orders,
          committedKg: orders.reduce((sum, order) => sum + order.kg, 0),
        });
        return (price.lateOrders ?? 1) === 0 ? 'take' : 'wait';
      };
      const answer =
        policy.commitment === 'priced'
          ? priced()
          : policy.commitment === 'eager'
            ? 'take'
            : policy.commitment === 'slack'
              ? (take?.price.minutes ?? 0) <= 0.5
                ? 'take'
                : 'wait'
              : policy.commitment === 'never'
                ? 'wait'
                : null;
      if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
      continue;
    }
    if (proposal.kind === 'forfeit') {
      if (
        policy.forfeitAnswer &&
        answerPartnerProposal(proposal.id, policy.forfeitAnswer, 'operator')
      )
        answers++;
      continue;
    }
    if (proposal.kind === 'programme' && policy.programmeAnswer) {
      if (answerPartnerProposal(proposal.id, policy.programmeAnswer, 'operator')) answers++;
      continue;
    }
    const leaves = policy.proposals === 'leave' || policy.proposals === 'delegate';
    const answer =
      proposal.kind === 'dispatch'
        ? (policy.dispatch ?? null)
        : leaves
          ? null
          : proposal.kind === 'service'
            ? policy.proposals === 'service'
              ? 'service'
              : policy.proposals === 'quiet'
                ? proposal.options.some((option) => option.id === 'quiet')
                  ? 'quiet'
                  : 'service'
                : policy.service
                  ? null
                  : 'run-on'
            : policy.proposals === undefined && !policy.accepts
              ? 'hold'
              : null;
    if (answer && answerPartnerProposal(proposal.id, answer, 'operator')) answers++;
  }
  return answers;
}

/**
 * Test-side 'skilled' temper (plan item 7.7): read the card's own stamp for
 * the standard temper and the orders and stock, and dry only while an open
 * flour order that stamp misses still lacks released flour that meets it.
 */
function skilledTemper(proposal: PartnerProposal<'temper'>): string {
  const standard = proposal.options.find((option) => option.id === 'standard')?.price.quality ?? 0;
  const batches = useMaterialFlowStore.getState().productionBatches;
  const lacking = useOperationsCampaignStore.getState().orders.some((order) => {
    if (order.status === 'fulfilled' || order.status === 'cancelled') return false;
    const minimum = order.recipe.minimumQuality;
    if (order.recipe.finishedMaterial !== 'flour' || standard >= minimum - 1e-6) return false;
    const meeting = batches
      .filter(
        (batch) =>
          batch.materialType === 'flour' &&
          batch.disposition === 'released' &&
          (batch.qualityScore ?? 0) >= minimum - 1e-6
      )
      .reduce((sum, batch) => sum + Math.max(0, batch.availableKg), 0);
    return order.requiredKg - order.shippedKg > meeting + 1e-6;
  });
  return lacking ? 'dry-first' : 'standard';
}

/** The three work-order buttons (PredictiveMaintenancePanel.tsx:412-470), each pressed once enabled. */
function pressRepairs(holdDispatch: (breakdownId: string) => boolean = () => false): number {
  let presses = 0;
  const store = useBreakdownStore.getState();
  for (const breakdown of store.activeBreakdowns) {
    const live = useBreakdownStore.getState();
    const workOrder = live.workOrders.find((w) => w.id === breakdown.workOrderId);
    if (!workOrder) continue;
    if (
      (workOrder.phase === 'diagnosed' || workOrder.phase === 'awaiting_parts') &&
      !holdDispatch(breakdown.id) &&
      missingPartsForOrder(live.workOrders, live.partsInventory, workOrder).length === 0
    ) {
      if (live.startRepair(breakdown.id).started) presses++;
    } else if (workOrder.phase === 'verification') {
      if (live.verifyRepair(breakdown.id)) presses++;
    } else if (workOrder.phase === 'ready_to_restart') {
      if (live.requestMachineRestart(breakdown.id)) {
        recordOperatorAction({ kind: 'restart', machine: breakdown.machineName });
        presses++;
      }
    }
  }
  return presses;
}

/**
 * The Inspector's Maintain (MachineInspector.tsx handleMaintenance): refused
 * during a stop or an open fault; beginUnitService takes the unit offline for
 * its service minutes and one free part, and closes its predictions. Pressed
 * for every unit with an open wear prediction, on the first tick it is open.
 */
function pressMaintain(): number {
  let started = 0;
  const store = useBreakdownStore.getState();
  for (const alert of store.predictiveAlerts) {
    if (alert.acknowledged) continue;
    if (useBreakdownStore.getState().getBreakdownForMachine(alert.machineId)) continue;
    if (useGameSimulationStore.getState().emergencyActive) continue;
    const machine = useProductionStore.getState().machines.find((m) => m.id === alert.machineId);
    if (!machine || (machine.metrics.wear ?? 0) < minimumServiceWear(machine.type)) continue;
    if (!beginUnitService(alert.machineId).started) continue;
    recordOperatorAction({ kind: 'maintenance', machine: machine.name });
    started++;
  }
  return started;
}

/**
 * Where the slack is, one tick at a time, from what the stores can say.
 * Line idle (zero packer flow): no open order; every owed kg already packed
 * (the order book binds); or owed work still unpacked (filling, changeover,
 * starvation, a unit down). Line running: the stage whose processed kg came
 * nearest its rated capacity (processingRate x plant seconds x effective line
 * speed over running units) is the limiting one. Dock: released stock owed to
 * a customer with no truck at the door; a truck loading; a truck at the door
 * waiting for product.
 */
function classifySlack(
  acc: {
    idleNoOrder: number;
    idleOwedPacked: number;
    idleOwedUnpacked: number;
    runMillLimited: number;
    runSifterLimited: number;
    runPackerLimited: number;
    packerUtilisationSum: number;
    stockWaitingForTruck: number;
    truckLoading: number;
    truckWaitingForMaterial: number;
  },
  flow: ReturnType<typeof useMaterialFlowStore.getState>,
  processed: { roller_mill: number; plansifter: number; packer: number },
  gameMinutes: number,
  pace: number
) {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled');
  const owed = { flour: 0, semolina: 0 };
  for (const o of open) owed[o.recipe.finishedMaterial] += Math.max(0, o.requiredKg - o.shippedKg);
  const packed = { flour: 0, semolina: 0 };
  const released = { flour: 0, semolina: 0 };
  for (const b of flow.productionBatches) {
    if (b.availableKg <= 0 || (b.materialType !== 'flour' && b.materialType !== 'semolina'))
      continue;
    packed[b.materialType] += b.availableKg;
    if (b.disposition === 'released') released[b.materialType] += b.availableKg;
  }
  const unpacked =
    Math.max(0, owed.flour - packed.flour) + Math.max(0, owed.semolina - packed.semolina);
  if (flow.currentPackerFlowRate === 0) {
    if (open.length === 0) acc.idleNoOrder += gameMinutes;
    else if (unpacked <= 1) acc.idleOwedPacked += gameMinutes;
    else acc.idleOwedUnpacked += gameMinutes;
  } else {
    const plantSeconds = plantSecondsForRealSeconds(TICK_SECONDS, pace);
    const speed =
      useProductionStore.getState().productionSpeed * campaign.getProductionMultiplier();
    const machines = useProductionStore.getState().machines;
    const capacity = { roller_mill: 0, plansifter: 0, packer: 0 };
    for (const m of machines) {
      if (m.status !== 'running' && m.status !== 'warning') continue;
      const buffer = flow.machineBuffers.get(m.id);
      if (!buffer || buffer.machineType === 'silo' || !buffer.isProcessing) continue;
      capacity[buffer.machineType] += buffer.processingRate * plantSeconds * speed;
    }
    const utilisation = (k: keyof typeof capacity) =>
      capacity[k] > 0 ? processed[k] / capacity[k] : processed[k] > 0 ? Infinity : 0;
    const u = {
      mills: utilisation('roller_mill'),
      sifters: utilisation('plansifter'),
      packers: utilisation('packer'),
    };
    acc.packerUtilisationSum += Math.min(1, u.packers) * gameMinutes;
    if (u.packers >= u.mills && u.packers >= u.sifters) acc.runPackerLimited += gameMinutes;
    else if (u.mills >= u.sifters) acc.runMillLimited += gameMinutes;
    else acc.runSifterLimited += gameMinutes;
  }
  const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
  const releasedOwed =
    Math.min(owed.flour, released.flour) + Math.min(owed.semolina, released.semolina);
  if (!shipping.transferReady) {
    if (releasedOwed > 1) acc.stockWaitingForTruck += gameMinutes;
  } else if (campaign.execution.dispatchLoad.status === 'loading') acc.truckLoading += gameMinutes;
  else if (campaign.execution.dispatchLoad.blockCode === 'waitingForMaterial')
    acc.truckWaitingForMaterial += gameMinutes;
}

/** Owed finished kg (open orders) not yet packed, over both products. */
function owedUnpackedKg(flow: ReturnType<typeof useMaterialFlowStore.getState>): number {
  const owed = { flour: 0, semolina: 0 };
  for (const o of useOperationsCampaignStore.getState().orders)
    if (o.status !== 'fulfilled' && o.status !== 'cancelled')
      owed[o.recipe.finishedMaterial] += Math.max(0, o.requiredKg - o.shippedKg);
  const packed = { flour: 0, semolina: 0 };
  for (const b of flow.productionBatches)
    if (b.availableKg > 0 && (b.materialType === 'flour' || b.materialType === 'semolina'))
      packed[b.materialType] += b.availableKg;
  return Math.max(0, owed.flour - packed.flour) + Math.max(0, owed.semolina - packed.semolina);
}

/**
 * Test-side demand and lead-time arms. Orders accepted after the guided
 * programme are scaled as soon as acceptNextProgramme returns, before any tick
 * reads them: requiredKg by `kg`, and the window from acceptance to due by
 * `due`. The execution's remainder follows its lead order. order-001 and the
 * guided programme are never touched. There is no product seam for this; the
 * store accepts the write as state.
 */
function scaleNewOrders(known: Set<string>, kg: number, due: number) {
  const state = useOperationsCampaignStore.getState();
  const fresh = new Set(state.orders.filter((o) => !known.has(o.id)).map((o) => o.id));
  fresh.forEach((id) => known.add(id));
  if ((kg === 1 && due === 1) || fresh.size === 0) return;
  const now = state.elapsedMinutes;
  const orders = state.orders.map((o) =>
    fresh.has(o.id)
      ? {
          ...o,
          requiredKg: Math.round(o.requiredKg * kg),
          dueAtMinute: now + (o.dueAtMinute - now) * due,
        }
      : o
  );
  const lead = orders.find((o) => o.id === state.execution.orderId);
  useOperationsCampaignStore.setState({
    orders,
    execution: { ...state.execution, remainingKg: lead?.requiredKg ?? state.execution.remainingKg },
  });
}

/** What one programme's size decision saw and did (Policy.grow). */
export interface SizeDecision {
  minute: number;
  programme: string;
  early: boolean;
  addedKg: number;
  heldOrders: number;
  grown: boolean;
  risk: [number, number];
  late: [number, number];
  lateCost: [number, number];
  finishes: [number, number];
}
export const sizeDecisions: SizeDecision[] = [];

/** Test-side: `policy.grow` on the programme accepted this tick. */
function growNewProgramme(known: ReadonlySet<string>, grow: NonNullable<Policy['grow']>) {
  const state = useOperationsCampaignStore.getState();
  const fresh = state.orders.filter((order) => !known.has(order.id));
  if (fresh.length === 0) return;
  const growths = fresh
    .filter((order) => orderUntouched(order, state.execution.dispatchLoad))
    .map((order) => ({
      orderId: order.id,
      toKg: largerOrderKg(order.requiredKg, grow.factor),
    }));
  const dock = dockState(undefined);
  const open = state.orders.filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled');
  const added = open.map((order) => {
    const growth = growths.find((candidate) => candidate.orderId === order.id);
    return growth ? growth.toKg - order.requiredKg : 0;
  });
  const ordinary = projectDock(dock.orders, dock, state.elapsedMinutes, true);
  const larger = projectDock(
    dock.orders.map((order, i) => ({ ...order, remainingKg: order.remainingKg + added[i] })),
    dock,
    state.elapsedMinutes,
    true
  );
  const take = grow.when === 'always' || larger.lateOrders === 0;
  sizeDecisions.push({
    minute: round(state.elapsedMinutes, 1),
    programme: programmeOfOrder(fresh[0].id),
    early: open.length > fresh.length,
    addedKg: added.reduce((sum, kg) => sum + kg, 0),
    heldOrders: fresh.length - growths.length,
    grown: take,
    risk: [ordinary.lateOrders, larger.lateOrders],
    late: [ordinary.lateDeliveries, larger.lateDeliveries],
    lateCost: [ordinary.lateCost, larger.lateCost],
    finishes: [round(ordinary.finishAt, 1), round(larger.finishAt, 1)],
  });
  if (!take) return;
  const size = new Map(growths.map((growth) => [growth.orderId, growth.toKg]));
  const orders = state.orders.map((order) =>
    size.has(order.id) ? { ...order, requiredKg: size.get(order.id)! } : order
  );
  const lead = orders.find((order) => order.id === state.execution.orderId);
  useOperationsCampaignStore.setState({
    orders,
    execution: {
      ...state.execution,
      remainingKg: lead
        ? Math.max(0, lead.requiredKg - lead.shippedKg)
        : state.execution.remainingKg,
    },
  });
}

/** Receiving, buffers and the shipping dock's lifecycle, one tick at a time. */
function observeSupplyAndDock(
  acc: {
    minSiloKg: number;
    noGrainMinutes: number;
    blockedUnitMinutes: number;
    dockScheduled: number;
    dockApproaching: number;
    dockDocked: number;
    dockServicing: number;
    dockDeparting: number;
  },
  flow: ReturnType<typeof useMaterialFlowStore.getState>,
  gameMinutes: number
) {
  let silos = 0;
  const bySource = { wheat_grain: 0, corn_grain: 0 } as Record<string, number>;
  flow.machineBuffers.forEach((buffer) => {
    if (buffer.machineType !== 'silo') return;
    for (const m of buffer.outputBuffer) {
      silos += m.amount;
      bySource[m.type] = (bySource[m.type] ?? 0) + m.amount;
    }
  });
  acc.minSiloKg = Math.min(acc.minSiloKg, silos);
  const plan = useOperationsCampaignStore.getState().getActiveProductionPlan();
  if (plan && (bySource[plan.sourceMaterial] ?? 0) < 1) acc.noGrainMinutes += gameMinutes;
  const blocked = useProductionStore
    .getState()
    .machines.some(
      (m) => getMachineOperationalState(m.status, flow.machineBuffers.get(m.id), flow) === 'blocked'
    );
  if (blocked) acc.blockedUnitMinutes += gameMinutes;
  const phase = useTruckScheduleStore.getState().truckSchedule.shipping.lifecyclePhase;
  if (phase === 'scheduled') acc.dockScheduled += gameMinutes;
  else if (phase === 'approaching') acc.dockApproaching += gameMinutes;
  else if (phase === 'docked') acc.dockDocked += gameMinutes;
  else if (phase === 'servicing') acc.dockServicing += gameMinutes;
  else acc.dockDeparting += gameMinutes;
}

/**
 * Test-side situations for a plant incident (plan item 3.5): 'due-soon' an
 * order not yet shipped is due within an hour after the next truck arrives; 'slack' every open
 * order is due 300 or more minutes on; 'worn' the line stamps 97.9 or less
 * with a 95 order open; 'fresh' 99 or more with one open.
 */
function incidentSituation(when: NonNullable<Policy['incident']>['when']): boolean {
  const campaign = useOperationsCampaignStore.getState();
  const open = campaign.orders.filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled');
  if (open.length === 0) return false;
  const quality = useProductionStore.getState().metrics.quality;
  const strong = open.some((o) => o.recipe.minimumQuality >= 95);
  switch (when) {
    case 'due-soon': {
      // The next truck is not yet on its way, and an order it would carry is
      // due between its arrival and 45 minutes after: delayed, it is late.
      const shipping = useTruckScheduleStore.getState().truckSchedule.shipping;
      if (shipping.truckActive) return false;
      const arrives = shipping.nextArrivalMinutes;
      return open.some(
        (o) =>
          o.requiredKg - o.shippedKg > 1 &&
          o.dueAtMinute - campaign.elapsedMinutes > arrives &&
          o.dueAtMinute - campaign.elapsedMinutes < arrives + 60
      );
    }
    case 'slack':
      return open.every((o) => o.dueAtMinute - campaign.elapsedMinutes >= 300);
    case 'worn':
      return strong && quality <= 97.9;
    case 'fresh':
      return strong && quality >= 99;
  }
}

export function runPolicy(
  policy: Policy,
  pace: number,
  wholeShifts: number,
  makeRoster: ReturnType<typeof extractRoster>,
  predicates: ReturnType<typeof extractDockPredicates>,
  /** Called after every central tick, for ledgers kept by a describe block. */
  onTick?: () => void
): ArmResult {
  resetPlant(makeRoster, pace, policy.lineRate);
  sizeDecisions.length = 0;
  // The card's delegation toggles (PartnerProposalCards setDelegation). An arm
  // that answers a kind asks for it, as a player must; the arms from before
  // the delegation rule were measured with every kind asking, and keep that.
  const proposalStore = usePartnerProposalStore.getState();
  if (policy.proposals === 'delegate')
    for (const kind of PROPOSAL_KIND_IDS) proposalStore.setDelegation(kind, 'decide');
  else if (policy.proposals === undefined)
    for (const kind of PROPOSAL_KIND_IDS) proposalStore.setDelegation(kind, 'ask');
  if (
    policy.proposals === 'run-on' ||
    policy.proposals === 'service' ||
    policy.proposals === 'quiet'
  )
    proposalStore.setDelegation('service', 'ask');
  if (policy.dispatch) proposalStore.setDelegation('dispatch', 'ask');
  if (policy.commitment) proposalStore.setDelegation('commitment', 'ask');
  if (policy.programmeAnswer) proposalStore.setDelegation('programme', 'ask');
  if (policy.forfeitAnswer) proposalStore.setDelegation('forfeit', 'ask');
  if (policy.intakeAnswer) proposalStore.setDelegation('intake', 'ask');
  if (policy.temperAnswer) proposalStore.setDelegation('temper', 'ask');
  if (policy.capacityAnswer) proposalStore.setDelegation('capacity', 'ask');
  if (policy.incident?.answer) proposalStore.setDelegation('incident', 'ask');
  const cropNow = (wholeShiftsDone: number) =>
    policy.charter && policy.cropTurn !== undefined && wholeShiftsDone < policy.cropTurn
      ? ('typical' as const)
      : policy.charter;
  if (policy.charter) {
    useChronicleStore.getState().sign(
      {
        ...DEFAULT_CHARTER,
        mode: 'sandbox',
        ...(policy.unsettled ? { mill: 'unsettled' as const } : {}),
      },
      policy.unsettled?.seed ?? 21
    );
    holdCrop(cropNow(0)!);
    if (policy.chroniclePlans?.length)
      useChronicleStore.setState((state) => ({
        chronicle: {
          ...state.chronicle,
          improvements: policy.chroniclePlans!.map((id) => ({
            id: id as ImprovementId,
            phase: 'installed' as const,
            contractorId: null,
            startedShift: 0,
            completesShift: 0,
            paidFund: 0,
            effectScale: 1,
            initiatedBy: 'player' as const,
          })),
        },
      }));
  }
  let incidentRaisedAt: number | null = null;
  if (policy.packerRate !== undefined) {
    // The buffers are store state; the product sets 25 (materialFlowStore.ts:830).
    const buffers = new Map(useMaterialFlowStore.getState().machineBuffers);
    buffers.forEach((buffer, id) => {
      if (buffer.machineType === 'packer')
        buffers.set(id, { ...buffer, processingRate: policy.packerRate! });
    });
    useMaterialFlowStore.setState({ machineBuffers: buffers });
  }
  const lab = measureLabTests();
  let fetchCalls = 0;
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    fetchCalls++;
    return Promise.reject(new Error('Optional services unavailable for plant measurement'));
  });
  try {
    const { accepts, repairs } = policy;
    let totalMinutes = 0;
    let outageStart: Record<string, unknown> | null = null;
    let outageStartMinute: number | null = null;
    const outageBreakdowns = new Map<string, number>();
    const knownOrderIds = new Set(useOperationsCampaignStore.getState().orders.map((o) => o.id));
    const tracked = new Map<
      string,
      {
        due: number;
        required: number;
        shortfall: number | null;
        completed: number | null;
        seen: number;
        forfeited?: boolean;
      }
    >();
    const qualityFirstBelow: Record<string, number | null> = { '95': null, '92': null, '90': null };
    let lastReceivingReady = false;
    const packedByPacker10: Record<string, number[]> = {};
    const controllers: Record<Dock, TruckControllerState> = {
      receiving: createTruckController('receiving', true, 'entering'),
      shipping: createTruckController('shipping', true, 'entering'),
    };
    const previous: Record<Dock, TruckControllerState> = { ...controllers };
    const accumulators: Record<Dock, number> = { receiving: 0, shipping: 0 };
    let metricPlantSeconds = 0;
    let tickCount = 0;
    let overflowTicks = 0;
    const seenWorkOrders = new Set<string>();
    const rows: ShiftRow[] = [];
    let lastReportId: string | undefined;
    let programmesTotal = 0;
    let programmeCountAtLastRow = useOperationsCampaignStore.getState().programmeCount;
    const minParts: Record<string, number> = { ...useBreakdownStore.getState().partsInventory };
    let lastParts: Record<string, number> = { ...useBreakdownStore.getState().partsInventory };
    let partsUsed = 0;

    const fresh = () => ({
      gameMinutesTicked: 0,
      milledKg: 0,
      packedKg: 0,
      shippedKg: 0,
      breakdowns: 0,
      minutesAnyMachineDown: 0,
      machineDownMinutes: 0,
      packerIdleMinutes: 0,
      minProductQuality: Infinity,
      programmesAccepted: 0,
      repairPresses: 0,
      breakdownMachines: [] as string[],
      servicePresses: 0,
      servicePartsUsed: 0,
      outageMinutes: 0,
      idleNoOrder: 0,
      idleOwedPacked: 0,
      idleOwedUnpacked: 0,
      runMillLimited: 0,
      runSifterLimited: 0,
      runPackerLimited: 0,
      packerUtilisationSum: 0,
      stockWaitingForTruck: 0,
      truckLoading: 0,
      truckWaitingForMaterial: 0,
      shippingDepartures: 0,
      receivingDeliveries: 0,
      minSiloKg: Infinity,
      grainRefusedKg: 0,
      noGrainMinutes: 0,
      blockedUnitMinutes: 0,
      dockScheduled: 0,
      dockApproaching: 0,
      dockDocked: 0,
      dockServicing: 0,
      dockDeparting: 0,
    });
    let acc = fresh();

    const maxTicks = Math.ceil(((4 + 8 * wholeShifts + 1) * 3600) / (pace * TICK_SECONDS));
    for (let tick = 0; tick < maxTicks && rows.length < wholeShifts + 1; tick++) {
      const departuresBefore = {
        shipping: useTruckScheduleStore.getState().truckSchedule.shipping.departureCount,
        receiving: useTruckScheduleStore.getState().truckSchedule.receiving.departureCount,
      };
      // --- Render frames between central ticks: the yard (TruckBay tickTrucks)
      // and the machine-metric controller's accumulation.
      for (let frame = 0; frame < FRAMES_PER_TICK; frame++) {
        const shippingServiceComplete =
          useOperationsCampaignStore.getState().execution.dispatchLoad.status === 'ready';
        const vehicleSpeedMultiplier = useOperationsCampaignStore
          .getState()
          .getIncidentEffect().vehicleSpeedMultiplier;
        for (const dock of DOCKS) {
          const scheduleBefore = useTruckScheduleStore.getState().truckSchedule[dock];
          let controller = controllers[dock];
          let previousController = previous[dock];
          const clock = advanceTruckClock(
            accumulators[dock],
            RENDER_FRAME_SECONDS,
            pace,
            controller.motion.speed
          );
          let departed = false;
          for (let step = 0; step < clock.steps; step++) {
            previousController = controller;
            const result = stepTruckController(controller, {
              deltaSeconds: TRUCK_CONTROLLER_STEP_SECONDS,
              arrivalReady: scheduleBefore.arrivalReady,
              safetyHold: false,
              serviceComplete: dock === 'receiving' || shippingServiceComplete,
              speedMultiplier: vehicleSpeedMultiplier,
            });
            controller = result.state;
            departed ||= result.departedThisStep;
          }
          controllers[dock] = controller;
          previous[dock] = previousController;
          accumulators[dock] = clock.accumulator;
          const schedule = useTruckScheduleStore.getState();
          if (scheduleBefore.arrivalReady && controller.active) schedule.consumeTruckArrival(dock);
          if (departed) {
            const game = useGameSimulationStore.getState();
            schedule.recordTruckDeparture(
              dock,
              toSimulationMinutes({ day: game.gameDay, hour: game.gameTime })
            );
          }
          const pose = getTruckControllerPose(
            interpolateTruckControllerState(previousController, controller, clock.alpha),
            false,
            false
          );
          const docked = predicates.isTruckPhysicallyDocked(pose);
          const transferReady = predicates.isTruckTransferReady(pose);
          const lifecycle = predicates.getTruckLifecycle(pose);
          const live = useTruckScheduleStore.getState();
          if (live.truckSchedule[dock].truckDocked !== docked) live.setTruckDocked(dock, docked);
          if (useTruckScheduleStore.getState().truckSchedule[dock].transferReady !== transferReady)
            live.setTruckTransferReady(dock, transferReady);
          if (useTruckScheduleStore.getState().truckSchedule[dock].lifecyclePhase !== lifecycle)
            live.setTruckLifecycle(dock, lifecycle);
        }
        metricPlantSeconds += plantSecondsForRealSeconds(RENDER_FRAME_SECONDS, pace);
      }
      if ((tick + 1) % METRIC_UPDATE_TICKS === 0) {
        updateOfflineMachineMetrics(metricPlantSeconds);
        metricPlantSeconds = 0;
      }

      // --- The central tick.
      const flowBefore = useMaterialFlowStore.getState();
      const sequenceBefore = flowBefore.processSequence;
      const shippedBefore = flowBefore.shippedKg;
      const receivedBefore = flowBefore.receivedKg;
      const receivingReady = useTruckScheduleStore.getState().truckSchedule.receiving.transferReady;
      const deliveryThisTick = receivingReady && !lastReceivingReady;
      lastReceivingReady = receivingReady;
      if (policy.charter) holdCrop(cropNow(Math.max(0, rows.length - 1))!);
      unifiedGameTick(
        {
          deltaSeconds: TICK_SECONDS,
          gameSpeed: pace,
          gameTime: useGameSimulationStore.getState().gameTime,
          elapsedTime: tickCount * TICK_SECONDS,
          tickCount: ++tickCount,
        },
        policy.shipment ?? DEFAULT_SHIPMENT_POLICY,
        {
          ...(policy.labBench === undefined ? {} : { labBench: policy.labBench }),
          ...(policy.intake === undefined ? {} : { intake: policy.intake }),
          ...(policy.plantIncidents === undefined ? {} : { plantIncidents: policy.plantIncidents }),
        }
      );
      onTick?.();
      const gameMinutes = (TICK_SECONDS * pace) / 60;

      // --- What the tick made.
      const flow = useMaterialFlowStore.getState();
      const newRecords = flow.processSequence - sequenceBefore;
      if (newRecords > flow.processGenealogy.length) overflowTicks++;
      const tickRecords = newRecords > 0 ? flow.processGenealogy.slice(-newRecords) : [];
      const processed = { roller_mill: 0, plansifter: 0, packer: 0 };
      for (const record of tickRecords) {
        const type = flow.machineBuffers.get(record.machineId)?.machineType;
        if (type && type !== 'silo') processed[type] += record.inputKg;
        if (type === 'roller_mill') acc.milledKg += record.inputKg;
        if (type === 'packer')
          for (const output of record.outputs)
            if (output.type === 'flour' || output.type === 'semolina') {
              acc.packedKg += output.amount;
              const bin = Math.floor(useOperationsCampaignStore.getState().elapsedMinutes / 10);
              const series = (packedByPacker10[record.machineId] ??= []);
              while (series.length <= bin) series.push(0);
              series[bin] += output.amount;
            }
      }
      acc.shippedKg += flow.shippedKg - shippedBefore;
      for (const [part, count] of Object.entries(useBreakdownStore.getState().partsInventory)) {
        minParts[part] = Math.min(minParts[part] ?? count, count);
        partsUsed += Math.max(0, (lastParts[part] ?? count) - count);
      }
      lastParts = { ...useBreakdownStore.getState().partsInventory };
      acc.minProductQuality = Math.min(
        acc.minProductQuality,
        useProductionStore.getState().metrics.quality
      );
      acc.gameMinutesTicked += gameMinutes;
      totalMinutes += gameMinutes;
      // Departures recorded in this tick's render frames (TruckBay's calls).
      const trucksNow = useTruckScheduleStore.getState().truckSchedule;
      acc.shippingDepartures += trucksNow.shipping.departureCount - departuresBefore.shipping;
      acc.receivingDeliveries += trucksNow.receiving.departureCount - departuresBefore.receiving;
      if (flow.currentPackerFlowRate === 0) acc.packerIdleMinutes += gameMinutes;
      classifySlack(acc, flow, processed, gameMinutes, pace);
      observeSupplyAndDock(acc, flow, gameMinutes);
      // The tick receives GRAIN_DELIVERY_KG on the receiving dock's transfer
      // edge (UnifiedGameTick.ts); what the emptiest silo had no room for is refused.
      if (deliveryThisTick)
        acc.grainRefusedKg += Math.max(0, 15000 - (flow.receivedKg - receivedBefore));
      const quality = useProductionStore.getState().metrics.quality;
      for (const key of Object.keys(qualityFirstBelow))
        if (qualityFirstBelow[key] === null && quality < Number(key))
          qualityFirstBelow[key] = round(totalMinutes, 2);
      {
        const campaign = useOperationsCampaignStore.getState();
        for (const o of campaign.orders) {
          const t = tracked.get(o.id);
          if (!t)
            tracked.set(o.id, {
              due: o.dueAtMinute,
              required: o.requiredKg,
              shortfall: null,
              seen: campaign.elapsedMinutes,
              completed: o.completedAtMinute ?? null,
            });
          else {
            t.due = o.dueAtMinute;
            t.required = o.requiredKg;
            t.completed = o.completedAtMinute ?? null;
            t.forfeited = o.forfeitedAtMinute !== undefined;
          }
          const tr = tracked.get(o.id)!;
          if (tr.shortfall === null && campaign.elapsedMinutes >= tr.due)
            tr.shortfall = Math.max(0, o.requiredKg - o.shippedKg);
        }
      }
      if (
        policy.outage &&
        useProductionStore
          .getState()
          .machines.some((m) => policy.outage!.machineIds.includes(m.id) && m.status === 'critical')
      )
        acc.outageMinutes += gameMinutes;
      const down = useProductionStore
        .getState()
        .machines.filter((m) => m.status === 'critical').length;
      if (down > 0) acc.minutesAnyMachineDown += gameMinutes;
      acc.machineDownMinutes += down * gameMinutes;
      for (const workOrder of useBreakdownStore.getState().workOrders)
        if (!seenWorkOrders.has(workOrder.id)) {
          seenWorkOrders.add(workOrder.id);
          acc.breakdowns++;
          acc.breakdownMachines.push(workOrder.machineId);
        }
      // --- A closed shift.
      const report: ShiftCampaignReport | undefined = useOperationsCampaignStore
        .getState()
        .reports.at(-1);
      if (report && report.id !== lastReportId) {
        lastReportId = report.id;
        const outcomes = report.orderOutcomes ?? [];
        const m = report.metrics;
        const windowMinutes = report.endedAtMinute - report.startedAtMinute;
        rows.push({
          shift: rows.length,
          shiftKey: report.shiftKey,
          partial: rows.length === 0,
          windowMinutes: round(windowMinutes, 2),
          gameMinutesTicked: round(acc.gameMinutesTicked, 2),
          milledKg: round(acc.milledKg),
          packedKg: round(acc.packedKg),
          shippedKg: round(acc.shippedKg),
          dispatchedKgReported: round(m.dispatchedKg),
          ordersOnTime: outcomes.filter(
            (o) =>
              o.completedAtMinute !== null &&
              o.completedAtMinute >= report.startedAtMinute &&
              o.completedAtMinute <= o.dueAtMinute
          ).length,
          ordersLate: outcomes.filter(
            (o) =>
              o.completedAtMinute !== null &&
              o.completedAtMinute >= report.startedAtMinute &&
              o.completedAtMinute > o.dueAtMinute
          ).length,
          ordersOverdueOpen: outcomes.filter(
            (o) =>
              o.completedAtMinute === null && !o.forfeit && o.dueAtMinute < report.endedAtMinute
          ).length,
          ordersForfeited: outcomes.filter((o) => !!o.forfeit).length,
          // Every acceptance, the arm's own presses and the partner's alike.
          programmesAccepted:
            useOperationsCampaignStore.getState().programmeCount - programmeCountAtLastRow,
          revenue: round(m.revenue, 2),
          energyCost: round(m.energyCost, 2),
          automationCost: round(m.automationCost, 2),
          wasteCost: round(m.wasteCost, 2),
          maintenanceCost: round(m.maintenanceCost, 2),
          demurrageCost: round(m.demurrageCost, 2),
          latePenalties: round(m.latePenalties, 2),
          grainCost: round(m.grainCost ?? 0, 2),
          partsCost: round(m.partsCost ?? 0, 2),
          stockHeld: round(m.stockHeld ?? 0, 2),
          net: round(shiftMargin(m), 2),
          grade: report.grade,
          qualityFailureKg: round(m.qualityFailureKg),
          minProductQuality: round(acc.minProductQuality),
          breakdowns: acc.breakdowns,
          minutesAnyMachineDown: round(acc.minutesAnyMachineDown, 2),
          machineDownMinutes: round(acc.machineDownMinutes, 2),
          packerIdleMinutes: round(acc.packerIdleMinutes, 2),
          ...lab.closeShift(),
          repairPresses: acc.repairPresses,
          breakdownMachines: acc.breakdownMachines.join(' '),
          servicePresses: acc.servicePresses,
          servicePartsUsed: acc.servicePartsUsed,
          outageMinutes: round(acc.outageMinutes, 2),
          idleNoOrder: round(acc.idleNoOrder, 2),
          idleOwedPacked: round(acc.idleOwedPacked, 2),
          idleOwedUnpacked: round(acc.idleOwedUnpacked, 2),
          runMillLimited: round(acc.runMillLimited, 2),
          runSifterLimited: round(acc.runSifterLimited, 2),
          runPackerLimited: round(acc.runPackerLimited, 2),
          packerUtilisationRunning: round(
            acc.packerUtilisationSum /
              Math.max(1e-9, acc.runMillLimited + acc.runSifterLimited + acc.runPackerLimited),
            3
          ),
          stockWaitingForTruck: round(acc.stockWaitingForTruck, 2),
          truckLoading: round(acc.truckLoading, 2),
          truckWaitingForMaterial: round(acc.truckWaitingForMaterial, 2),
          shippingDepartures: acc.shippingDepartures,
          receivingDeliveries: acc.receivingDeliveries,
          minSiloKg: round(acc.minSiloKg),
          grainRefusedKg: round(acc.grainRefusedKg),
          noGrainMinutes: round(acc.noGrainMinutes, 2),
          blockedUnitMinutes: round(acc.blockedUnitMinutes, 2),
          dockScheduled: round(acc.dockScheduled, 2),
          dockApproaching: round(acc.dockApproaching, 2),
          dockDocked: round(acc.dockDocked, 2),
          dockServicing: round(acc.dockServicing, 2),
          dockDeparting: round(acc.dockDeparting, 2),
        });
        acc = fresh();
        programmeCountAtLastRow = useOperationsCampaignStore.getState().programmeCount;
      }

      // --- The player, between ticks.
      if (accepts) {
        const campaign = useOperationsCampaignStore.getState();
        if (
          deriveOperationsPlay(campaign).canAcceptNextProgramme &&
          campaign.acceptNextProgramme('operator')
        ) {
          acc.programmesAccepted++;
          programmesTotal++;
          scaleNewOrders(knownOrderIds, policy.demandScale ?? 1, policy.dueScale ?? 1);
        }
      }
      // A unit taken down mid-order in shift 2, the way the tick takes one down
      // for a fault that is not wear (UnifiedGameTick.ts:174-182): status
      // critical, then a breakdown with its work order. 'mechanical' is the type
      // a mill's own wear breakdown takes (inferBreakdownType, :472-477).
      const inWait = policy.outage?.placement === 'dispatch-wait';
      const atMinute = policy.outage?.placement === 'at-minute';
      if (
        policy.outage &&
        outageStartMinute === null &&
        (atMinute
          ? useOperationsCampaignStore.getState().elapsedMinutes >= (policy.outage.atMinute ?? 0)
          : inWait
            ? rows.length >= 2
            : rows.length === 2)
      ) {
        const campaign = useOperationsCampaignStore.getState();
        const active = campaign.orders.find((o) => o.id === campaign.activeOrderId);
        const packing = useMaterialFlowStore.getState().currentPackerFlowRate > 0;
        // Mid-order: an hour into shift 2, the first tick the packers are
        // running with an order open. Dispatch wait: from shift 2, the first
        // tick the line is idle with an order open and every owed kg packed.
        const midOrder =
          !!active &&
          active.status !== 'fulfilled' &&
          (atMinute ||
            (inWait
              ? !packing && owedUnpackedKg(useMaterialFlowStore.getState()) <= 1
              : acc.gameMinutesTicked >= 60 && packing));
        if (midOrder) {
          outageStartMinute = totalMinutes;
          outageStart = {
            gameDay: useGameSimulationStore.getState().gameDay,
            gameTime: round(useGameSimulationStore.getState().gameTime, 3),
            orderId: active.id,
            customer: active.customer,
            shippedKg: active.shippedKg,
            requiredKg: active.requiredKg,
            shift: rows.length,
            placement: policy.outage.placement ?? 'mid-order',
            campaignMinute: campaign.elapsedMinutes,
          };
          for (const id of policy.outage.machineIds) {
            const machine = useProductionStore.getState().machines.find((m) => m.id === id)!;
            useProductionStore.getState().updateMachineStatus(id, 'critical');
            // inferBreakdownType's choice for the unit (UnifiedGameTick.ts:472-477).
            const type =
              machine.type === MachineType.PLANSIFTER
                ? 'vibration_failure'
                : machine.type === MachineType.SILO
                  ? 'electrical'
                  : 'mechanical';
            const breakdown = useBreakdownStore.getState().triggerBreakdown(id, machine.name, type);
            if (breakdown) {
              // An outage shorter than the breakdown's own repair estimate
              // (30-59 min, breakdownStore triggerBreakdown) shortens that
              // estimate, so the service unit dispatched at once restores the
              // unit at the outage length.
              const minutes = policy.outage.minutes;
              if (minutes < breakdown.estimatedRepairTime)
                useBreakdownStore.setState((state) => ({
                  activeBreakdowns: state.activeBreakdowns.map((b) =>
                    b.id === breakdown.id ? { ...b, estimatedRepairTime: minutes } : b
                  ),
                }));
              outageBreakdowns.set(breakdown.id, Math.min(minutes, breakdown.estimatedRepairTime));
            }
          }
        }
      }
      // The player dispatches the service unit late enough that repair ends at
      // the outage length: down = wait + the breakdown's own repair minutes.
      const holdDispatch = (breakdownId: string) =>
        outageBreakdowns.has(breakdownId) &&
        totalMinutes <
          (outageStartMinute ?? 0) +
            policy.outage!.minutes -
            (outageBreakdowns.get(breakdownId) ?? 0);
      if (repairs) acc.repairPresses += pressRepairs(holdDispatch);
      if (policy.service) {
        const pressed = pressMaintain();
        acc.servicePresses += pressed;
        acc.servicePartsUsed += pressed;
      }
      answerProposals(policy);
      if (
        policy.incident &&
        incidentRaisedAt === null &&
        rows.length - 1 >= policy.incident.fromShift
      )
        if (incidentSituation(policy.incident.when)) {
          const raised = useOperationsCampaignStore
            .getState()
            .triggerIncident(policy.incident.kind, { origin: 'plant' });
          if (raised) incidentRaisedAt = useOperationsCampaignStore.getState().elapsedMinutes;
        }
      if (policy.grow) growNewProgramme(knownOrderIds, policy.grow);
      // Orders the partner accepted (a decided or expired card, or one taken
      // early) are scaled as the arm's own acceptance scales them.
      scaleNewOrders(knownOrderIds, policy.demandScale ?? 1, policy.dueScale ?? 1);
    }

    const whole = rows.filter((r) => !r.partial);
    const sum = (key: keyof ShiftRow) =>
      round(
        whole.reduce((s, r) => s + (typeof r[key] === 'number' ? (r[key] as number) : 0), 0),
        2
      );
    const machines = useProductionStore.getState().machines;
    return {
      arm: policy.label,
      pace,
      lineRate: policy.lineRate,
      rows,
      totals: {
        wholeShifts: whole.length,
        milledKg: sum('milledKg'),
        packedKg: sum('packedKg'),
        shippedKg: sum('shippedKg'),
        dispatchedKgReported: sum('dispatchedKgReported'),
        revenue: sum('revenue'),
        energyCost: sum('energyCost'),
        net: sum('net'),
        ordersOnTime: sum('ordersOnTime'),
        ordersLate: sum('ordersLate'),
        breakdowns: sum('breakdowns'),
        minutesAnyMachineDown: sum('minutesAnyMachineDown'),
        packerIdleMinutes: sum('packerIdleMinutes'),
        ordersOverdueOpen: sum('ordersOverdueOpen'),
        ordersForfeited: sum('ordersForfeited'),
        qualityFailureKg: sum('qualityFailureKg'),
        maintenanceCost: sum('maintenanceCost'),
        latePenalties: sum('latePenalties'),
        automationCost: sum('automationCost'),
        wasteCost: sum('wasteCost'),
        demurrageCost: sum('demurrageCost'),
        grainCost: sum('grainCost'),
        partsCost: sum('partsCost'),
        stockHeld: sum('stockHeld'),
        servicePartsUsed: sum('servicePartsUsed'),
        outageMinutes: sum('outageMinutes'),
        gradeA: whole.filter((r) => r.grade === 'A').length,
        grainRefusedKg: sum('grainRefusedKg'),
        noGrainMinutes: sum('noGrainMinutes'),
        blockedUnitMinutes: sum('blockedUnitMinutes'),
        minSiloKg: Math.min(...whole.map((r) => r.minSiloKg)),
        shippingDepartures: sum('shippingDepartures'),
        idleOwedPacked: sum('idleOwedPacked'),
        lineLimitedOpenOrder: round(
          sum('runMillLimited') +
            sum('runSifterLimited') +
            sum('runPackerLimited') +
            sum('idleOwedUnpacked'),
          2
        ),
        cumulativeMilledKg: round(
          rows.reduce((s, r) => s + r.milledKg, 0),
          1
        ),
        cumulativePackedKg: round(
          rows.reduce((s, r) => s + r.packedKg, 0),
          1
        ),
        cumulativeShippedKg: round(
          rows.reduce((s, r) => s + r.shippedKg, 0),
          1
        ),
      },
      end: {
        // Every acceptance in the run; `programmesTotal` counts the arm's own presses.
        programmesAccepted: Math.max(
          programmesTotal,
          useOperationsCampaignStore.getState().programmeCount
        ),
        openOrders: useOperationsCampaignStore
          .getState()
          .orders.filter((o) => o.status !== 'fulfilled' && o.status !== 'cancelled').length,
        machinesDown: machines.filter((m) => m.status === 'critical').map((m) => m.id),
        wear: Object.fromEntries(machines.map((m) => [m.id, m.metrics.wear ?? 0])),
        parts: { ...useBreakdownStore.getState().partsInventory },
        minParts: { ...minParts },
        partsUsed,
        materialBalanceErrorKg: useMaterialFlowStore.getState().getMaterialBalance().errorKg,
        materialBalance: Object.fromEntries(
          Object.entries(useMaterialFlowStore.getState().getMaterialBalance()).map(([k, v]) => [
            k,
            round(v, 1),
          ])
        ),
        genealogyRecordsOverflowTicks: overflowTicks,
        fetchCalls,
        outageStart,
        orders: (() => {
          const list = [...tracked.entries()].filter(([id]) => id !== undefined);
          const now = useOperationsCampaignStore.getState().elapsedMinutes;
          const margins = list
            .filter(([, t]) => t.completed !== null)
            .map(([id, t]) => ({ id, margin: t.due - (t.completed as number) }))
            .sort((x, y) => x.margin - y.margin);
          return {
            tracked: list.length,
            log: Object.fromEntries(
              list.map(([id, t]) => [id, { seen: t.seen, due: t.due, completed: t.completed }])
            ),
            shortAtDue: list.filter(([, t]) => (t.shortfall ?? 0) > 1e-6).length,
            shortAtDueKg: round(
              list.reduce((sum, [, t]) => sum + (t.shortfall ?? 0), 0),
              1
            ),
            overdueOpenAtEnd: list.filter(
              ([, t]) => t.completed === null && !t.forfeited && t.due < now
            ).length,
            forfeited: list.filter(([, t]) => t.forfeited).length,
            tightestMarginMinutes: margins[0] ? round(margins[0].margin, 2) : null,
            tightestOrder: margins[0]?.id ?? null,
            fulfilled: margins.length,
          };
        })(),
        qualityFirstBelow,
        packedByPacker10: Object.fromEntries(
          Object.entries(packedByPacker10).map(([id, series]) => [
            id,
            series.map((kg) => round(kg, 1)),
          ])
        ),
      },
    };
  } finally {
    lab.stop();
    fetchSpy.mockRestore();
  }
}

// Every result is appended individually, even after the two bounded
// histories fill. Observe the append itself, including manual work between
// ticks. An alert also advances auditSequence but never adds a test.
export function measureLabTests() {
  const blank = () => ({ qcTests: 0, qcFailed: 0, qcBench: 0, qcOperator: 0, qcOther: 0 });
  let counts = blank();
  const stop = useQCLabStore.subscribe(({ qcLab }, previous) => {
    const before = previous.qcLab.testHistory;
    if (qcLab.testHistory === before) return;
    const test = qcLab.testHistory.at(-1);
    if (!test || test.id === before.at(-1)?.id) return;
    counts.qcTests++;
    if (!test.passed) counts.qcFailed++;
    if (test.controlSource === BENCH_CONTROL_SOURCE) counts.qcBench++;
    else if (test.controlSource === OPERATOR_CONTROL_SOURCE) counts.qcOperator++;
    else counts.qcOther++;
  });
  return {
    stop,
    closeShift() {
      const measured = counts;
      counts = blank();
      return measured;
    },
  };
}
