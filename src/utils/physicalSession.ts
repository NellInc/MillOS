import { readBook } from '../simulation/millTerms';
import {
  useProductionStore,
  cleanupThrottledBags,
  resetThrottledBagState,
  PRODUCTION_DELEGATED_KEYS,
} from '../stores/productionStore';
import {
  MAX_MATERIAL_MANIFESTS,
  retainShippedBatchWindow,
  useMaterialFlowStore,
  type MaterialFlowState,
} from '../stores/materialFlowStore';
import {
  compactBatchCreditKeys,
  useOperationsCampaignStore,
  windowStartSequence,
  type CampaignLogEntry,
} from '../stores/operationsCampaignStore';
import { persistedGameSpeed, useGameSimulationStore } from '../stores/gameSimulationStore';
import { migrateLegacyGameSpeed } from '../simulation/pace';
import { promoteCoveredOrders, useBreakdownStore } from '../stores/breakdownStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useQCLabStore } from '../stores/qcLabStore';
import { adoptSavedSpeedZones, useSafetyStore } from '../stores/safetyStore';
import { useAchievementsStore } from '../stores/achievementsStore';
import { useUIStore } from '../stores/uiStore';
import { shiftWritesBlocked, suspendShiftWrites } from '../stores/storage';
import { registerAlertCatalog } from '../i18n/alertCopy';
import { captureUnifiedTickState, restoreUnifiedTickState } from '../systems/UnifiedGameTick';
import { releaseUnheldChronicleFire, resolveOrphanIncidents } from '../systems/incidentRuntime';
import { centralTick } from '../systems/CentralTickSystem';
import { peekSCADAService } from '../scada/SCADAService';
import {
  captureReplayParticipants,
  missingReplayParticipants,
  restoreReplayParticipants,
  isWorkplaceReplayActive,
  onReplayRecordChanged,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../simulation/workplaceReplayRuntime';
import { getStartupSnapshot, subscribeStartup } from './startupReadiness';
import { MachineType } from '../types';
import { SITE_LAYOUT, type Vec3Tuple } from '../constants/siteLayout';
import {
  captureSavedLogisticsLayout,
  useLogisticsLayoutStore,
  validateSavedLogisticsLayout,
} from '../stores/logisticsLayoutStore';
import { translate } from '../i18n';
import { physicalSessionMessages as messages } from './physicalSession.messages';
import {
  captureSavedProposals,
  readSavedProposals,
  usePartnerProposalStore,
} from '../stores/partnerProposalStore';

const INSTALLED_PROCESS_SIZE: Partial<Record<MachineType, Vec3Tuple>> = {
  [MachineType.ROLLER_MILL]: SITE_LAYOUT.machineDimensions.rollerMill,
  [MachineType.PLANSIFTER]: SITE_LAYOUT.machineDimensions.sifter,
  [MachineType.PACKER]: SITE_LAYOUT.machineDimensions.packer,
};

export const PHYSICAL_SESSION_KEY = 'millos-physical-session';
export const MAX_SAVE_BYTES = 3_000_000;
type Data<S> = { [K in keyof S as S[K] extends (...args: never[]) => unknown ? never : K]: S[K] };
function data<S extends object, K extends keyof Data<S> = never>(
  state: S,
  omit: readonly K[] = []
): Omit<Data<S>, K> {
  return structuredClone(
    Object.fromEntries(
      Object.entries(state).filter(
        ([k, v]) =>
          typeof v !== 'function' &&
          v !== undefined &&
          !(omit as readonly PropertyKey[]).includes(k)
      )
    )
  ) as Omit<Data<S>, K>;
}

/**
 * Settled logbook lines a save keeps besides the open shift's. The live log
 * keeps 160, and the partner's proposal lines carry their whole priced record
 * (about 1 K chars each): measured at 280 K bytes of the save by game day 21
 * (plan wave 3c).
 */
export const SAVED_LOGBOOK_TAIL = 40;
/**
 * Closed shift reports a save keeps, newest first in importance. The live
 * campaign keeps 12 (about 7 K chars each with their proposal records); every
 * reader but the review card's list of earlier shifts reads the newest one
 * (the Chronicle, the open window's watermark, the partner).
 */
export const SAVED_REPORTS = 6;
const LOG_SEQUENCE = /^log-(\d+)$/;

/**
 * The logbook a save keeps: every line of the open shift window (the shift
 * report is built from them at close, by the same watermark), the newest
 * SAVED_LOGBOOK_TAIL lines, and the latest programme acceptance (the partner
 * reads who accepted last). Order is kept. Settled history before that is
 * dropped, as the process log is.
 * Working if a reload's next shift report and "last accepted by" read as they
 * would have without the reload.
 */
export function savedLogbookWindow(
  logbook: readonly CampaignLogEntry[],
  reports: Parameters<typeof windowStartSequence>[0],
  shiftStartedAtMinute: number
): CampaignLogEntry[] {
  if (logbook.length <= SAVED_LOGBOOK_TAIL) return [...logbook];
  const watermark = windowStartSequence(reports, shiftStartedAtMinute);
  let lastAccepted = -1;
  for (let i = logbook.length - 1; i >= 0; i--)
    if (logbook[i]?.wording?.key === 'logProgrammeAccepted') {
      lastAccepted = i;
      break;
    }
  const tailFrom = logbook.length - SAVED_LOGBOOK_TAIL;
  return logbook.filter((entry, index) => {
    if (index >= tailFrom || index === lastAccepted) return true;
    const sequence = LOG_SEQUENCE.exec(entry?.id ?? '');
    return watermark !== undefined && sequence
      ? Number(sequence[1]) > watermark
      : Number.isFinite(entry?.simulationMinute) && entry.simulationMinute >= shiftStartedAtMinute;
  });
}

// One record keeps physical stock, quality authority, faults and dispatch credit
// together. Preferences and revocable workplace permissions retain their own
// existing migration rules. Replay checkpoints remain in-memory only.
// Working if a reload retains held batches, parts and in-flight truck loads,
// without re-crediting a departure or restoring expired workplace authority.
export function capturePhysicalSession() {
  return {
    // 2 since lot contributions are written compactly (plan wave 3d). An
    // older build refuses a version 2 record (and cannot parse its compact
    // lists): it keeps the record, holds the shift and offers Reset, and never
    // writes over it. This build reads 1 and 2.
    version: 2 as const,
    logistics: captureSavedLogisticsLayout(),
    // The delegated keys are stale copies of the quality, achievement, PA, replay
    // and truck owners, which save their own domains below.
    production: data(useProductionStore.getState(), PRODUCTION_DELEGATED_KEYS),
    // The process log is an in-memory diagnostic window of ~3 K-char records
    // (1.5 M chars at its cap: the whole save gate). Reload honesty rides on
    // stock, batch contributions and the ledger, so the save carries none of it.
    material: {
      ...data(useMaterialFlowStore.getState(), ['processGenealogy']),
      processGenealogy: [] as MaterialFlowState['processGenealogy'],
    },
    // The logbook and the closed reports are saved as windows: the open
    // shift's lines and a tail (savedLogbookWindow), and the newest
    // SAVED_REPORTS reports. Everything else the campaign holds is kept whole.
    operations: (() => {
      const operations = data(useOperationsCampaignStore.getState());
      return {
        ...operations,
        logbook: savedLogbookWindow(
          operations.logbook,
          operations.reports,
          operations.shiftStartedAtMinute
        ),
        reports: operations.reports.slice(-SAVED_REPORTS),
      };
    })(),
    game: data(useGameSimulationStore.getState()),
    maintenance: data(useBreakdownStore.getState()),
    trucks: data(useTruckScheduleStore.getState()),
    quality: data(useQCLabStore.getState()),
    safety: data(useSafetyStore.getState()),
    achievements: data(useAchievementsStore.getState()),
    tick: captureUnifiedTickState(),
    clock: centralTick.captureClock(),
    participants: captureReplayParticipants().map(({ id, value }) => ({ id, value })),
    // The bell's notices describe the faults, incidents and holds restored above;
    // most are filed only on the transition, so nothing would raise them again.
    alerts: useUIStore.getState().alerts,
    // The partner's proposals name this plant's wear predictions, programme
    // count and game minutes, so they are only true of this record. Optional,
    // as `alerts` is: a record from before them restores with none.
    proposals: captureSavedProposals(),
  };
}
type PhysicalSession = ReturnType<typeof capturePhysicalSession>;
const TAG = '__millosPhysicalType';
/** The record would exceed the save gate. Deterministic: retrying cannot help. */
export class PhysicalSaveTooLargeError extends Error {
  constructor() {
    super('Physical save is too large');
    this.name = 'PhysicalSaveTooLargeError';
  }
}
type SavedContribution = { lotId: string; amount: number; path: string[] };
/**
 * A list of lot contributions ({lotId, amount, path}, in that key order, as
 * every writer in materialFlowStore makes them). Only an exact match is
 * compacted, so the decoded objects stringify as the saved ones did: a batch's
 * credit key digests its contributions' JSON.
 */
function isContributionList(value: unknown): value is SavedContribution[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const keys = Object.keys(entry);
    const c = entry as Record<string, unknown>;
    if (
      keys.length !== 3 ||
      keys[0] !== 'lotId' ||
      keys[1] !== 'amount' ||
      keys[2] !== 'path' ||
      typeof c.lotId !== 'string' ||
      typeof c.amount !== 'number' ||
      !Array.isArray(c.path) ||
      !c.path.every((step) => typeof step === 'string')
    )
      return false;
  }
  return true;
}

/**
 * Lot contributions saved compactly (plan wave 3d): one table of the paths a
 * list uses and a row [lotId, kg, path index] per contribution, about a third
 * of the plain form. Lossless; a record of the plain form still decodes.
 */
function compactContributions(list: readonly SavedContribution[]) {
  const paths: string[][] = [];
  const index = new Map<string, number>();
  const rows = list.map((c) => {
    const key = JSON.stringify(c.path);
    let at = index.get(key);
    if (at === undefined) {
      at = paths.length;
      index.set(key, at);
      paths.push([...c.path]);
    }
    return [c.lotId, c.amount, at] as const;
  });
  return { [TAG]: 'lots', value: [paths, rows] };
}

function expandContributions(value: unknown): SavedContribution[] {
  if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid saved type');
  const [paths, rows] = value as [unknown, unknown];
  if (
    !Array.isArray(paths) ||
    !paths.every((path) => Array.isArray(path) && path.every((step) => typeof step === 'string')) ||
    !Array.isArray(rows)
  )
    throw new Error('Invalid saved type');
  return rows.map((row) => {
    if (
      !Array.isArray(row) ||
      row.length !== 3 ||
      typeof row[0] !== 'string' ||
      typeof row[1] !== 'number' ||
      !Number.isFinite(row[1]) ||
      !Number.isInteger(row[2]) ||
      row[2] < 0 ||
      row[2] >= paths.length
    )
      throw new Error('Invalid saved type');
    return { lotId: row[0], amount: row[1], path: [...(paths[row[2]] as string[])] };
  });
}

export function encodePhysicalSession(value: PhysicalSession): string {
  const encoded = JSON.stringify(value, function (this: Record<string, unknown>, key, v: unknown) {
    const original = this[key];
    if (original instanceof Date) {
      if (!Number.isFinite(original.getTime())) throw new Error(`Invalid saved date at ${key}`);
      return { [TAG]: 'date', value: original.toISOString() };
    }
    if (original instanceof Map) return { [TAG]: 'map', value: [...original] };
    if (typeof v === 'number' && !Number.isFinite(v))
      throw new Error(`Non-finite saved value at ${key}`);
    if (isContributionList(v)) return compactContributions(v);
    return v;
  });
  if (encoded.length * 2 > MAX_SAVE_BYTES) throw new PhysicalSaveTooLargeError();
  return encoded;
}

// Records written before the history windows narrowed carry the whole process
// log and long batch and manifest tails. Trim them to today's windows before
// validation: a reload pauses for consent, so no tick would trim them before the
// first autosave, which would otherwise hit the gate again. Physical stock,
// holds and the ledger are untouched; only settled history is dropped.
function compactSavedHistories(value: unknown): void {
  // A record from before the logbook window carries the whole log.
  const operations = (value as { operations?: unknown } | null)?.operations;
  if (operations && typeof operations === 'object') {
    const o = operations as Record<string, unknown>;
    if (
      Array.isArray(o.logbook) &&
      o.logbook.every((entry) => entry && typeof entry === 'object') &&
      Number.isFinite(o.shiftStartedAtMinute)
    )
      o.logbook = savedLogbookWindow(
        o.logbook as CampaignLogEntry[],
        Array.isArray(o.reports)
          ? (o.reports as Parameters<typeof windowStartSequence>[0])
          : undefined,
        o.shiftStartedAtMinute as number
      );
    if (Array.isArray(o.reports)) o.reports = o.reports.slice(-SAVED_REPORTS);
  }
  const material = (value as { material?: unknown } | null)?.material;
  if (!material || typeof material !== 'object') return;
  const m = material as Record<string, unknown>;
  if (Array.isArray(m.processGenealogy)) m.processGenealogy = [];
  if (Array.isArray(m.manifests)) m.manifests = m.manifests.slice(-MAX_MATERIAL_MANIFESTS);
  if (
    Array.isArray(m.productionBatches) &&
    m.productionBatches.every((batch) => batch && typeof batch === 'object')
  )
    m.productionBatches = retainShippedBatchWindow(
      m.productionBatches as {
        disposition: MaterialFlowState['productionBatches'][number]['disposition'];
      }[]
    );
}

/**
 * Saved fields whose type admits null. The field check compares a saved value
 * with a fresh page's initial value, so a field that starts as a string and
 * clears to null in play (activeOrderId once every order is fulfilled) rejected
 * a genuine record. physicalSession.nullable.test.ts derives this list from the
 * captured type, so a new nullable field cannot be forgotten.
 */
export const NULLABLE_PHYSICAL_FIELDS = {
  production: ['selectedMachine'],
  operations: ['activeChallenge', 'lastMaterialSessionId', 'activeOrderId', 'currentShiftKey'],
  game: ['emergencyMachineId', 'activeSafetyEventId'],
} as const;

const SESSION_ALERT_CATALOG = 'physicalSession';
type SessionMessageKey = keyof (typeof messages)['en'];
registerAlertCatalog(SESSION_ALERT_CATALOG, messages);

// Saved-store fields added after the format began, with the value an older save
// restores to. physicalSession.test.ts pins the saved field set, so a new field
// fails there until it is listed here.
const ADDED_PHYSICAL_FIELDS: Partial<
  Record<string, Record<string, (saved: Record<string, unknown>) => unknown>>
> = {
  // Unknown for an older save: treat a hold as the player's, as before.
  // Saves from before 23 October have no frozen time of day: it ran.
  // Saves from before 18 October have no hold stack; an unrecorded pause
  // reads as the player's (holderOf), which is what it was.
  game: {
    stopHeldForklifts: () => false,
    timeOfDayHeld: () => false,
    clockHolds: () => [],
  },
  // Saves from before 18-19 October: the shift card's live failure costs (the
  // next tick recomputes them) and the count of programmes started (none was).
  operations: {
    costRates: () => ({ maintenance: 0, demurrage: 0, late: 0 }),
    programmeCount: () => 0,
  },
  // The session counter began with the log; the kept log is the best count.
  safety: {
    sessionIncidentCount: (saved) =>
      Array.isArray(saved.safetyIncidents) ? saved.safetyIncidents.length : 0,
  },
  // Services waiting for the season's Maintenance are saved from 13 November
  // (unitService); before that a reload dropped them, so an older save has none.
  maintenance: {
    servicesAwaitingCrew: () => [],
  },
  // Pending receiving-bay delay from a refused intake lot (saved from 25 November).
  tick: {
    receivingDelay: () => 0,
  },
};

// Saved-store fields since deleted from their stores. An older save still
// carries them; they are dropped, not the record.
const REMOVED_PHYSICAL_FIELDS: Partial<Record<string, readonly string[]>> = {
  // 69c35ecd (19 October) deleted the random-breakdown rate limit.
  maintenance: ['lastBreakdownTime'],
  // The daily bag target, retired for the programme's committed tonnes (D11),
  // left the production store on 12 November.
  production: ['productionTarget'],
};

function validateTree(value: unknown, budget: { left: number }, depth = 0): void {
  if (--budget.left < 0 || depth > 50) throw new Error('Invalid save size');
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new Error('Invalid saved date');
  } else if (value instanceof Map) {
    value.forEach((v, k) => {
      if (typeof k !== 'string') throw new Error('Invalid map key');
      validateTree(v, budget, depth + 1);
    });
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([k, v]) => {
      if (['__proto__', 'constructor', 'prototype'].includes(k))
        throw new Error('Invalid saved key');
      validateTree(v, budget, depth + 1);
    });
  } else if (
    typeof value === 'number'
      ? !Number.isFinite(value)
      : !['string', 'boolean', 'undefined'].includes(typeof value) && value !== null
  ) {
    throw new Error('Invalid saved value');
  }
}

export function decodePhysicalSession(raw: string): PhysicalSession {
  // encodePhysicalSession has gated every write since the record existed, so a
  // record over the gate was not written by this app. It takes the ordinary
  // restore-failure path: record retained, clock paused, Reset offered.
  if (raw.length * 2 > MAX_SAVE_BYTES) throw new PhysicalSaveTooLargeError();
  const value = JSON.parse(raw, (_key, v: unknown) => {
    if (v && typeof v === 'object' && TAG in v) {
      const tagged = v as Record<string, unknown>;
      if (Object.keys(tagged).length !== 2) throw new Error('Invalid saved type');
      if (tagged[TAG] === 'date' && typeof tagged.value === 'string') return new Date(tagged.value);
      if (tagged[TAG] === 'lots') return expandContributions(tagged.value);
      if (
        tagged[TAG] === 'map' &&
        Array.isArray(tagged.value) &&
        tagged.value.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string')
      )
        return new Map(tagged.value);
      throw new Error('Invalid saved type');
    }
    return v;
  }) as PhysicalSession;
  compactSavedHistories(value);
  validateTree(value, { left: 200_000 });
  const version = (value as { version?: unknown } | null)?.version;
  if (!value || (version !== 1 && version !== 2)) throw new Error('Unsupported physical save');
  // A version 1 record is read as this build's, its lists in the plain form.
  (value as { version: number }).version = 2;
  // Records from before the delegated copies were dropped still carry them. Their
  // owners' own domains are authoritative, so discard the copies, not the record.
  if (value.production && typeof value.production === 'object')
    for (const key of PRODUCTION_DELEGATED_KEYS) Reflect.deleteProperty(value.production, key);
  const defaults = capturePhysicalSession();
  for (const domain of [
    'production',
    'material',
    'operations',
    'game',
    'maintenance',
    'trucks',
    'quality',
    'safety',
    'achievements',
    'tick',
    'clock',
  ] as const) {
    const saved = value[domain],
      expected = defaults[domain];
    if (!saved || typeof saved !== 'object' || Array.isArray(saved))
      throw new Error('Missing physical domain');
    for (const key of REMOVED_PHYSICAL_FIELDS[domain] ?? []) Reflect.deleteProperty(saved, key);
    for (const [key, entry] of Object.entries(saved)) {
      if (
        !Object.prototype.hasOwnProperty.call(expected, key) ||
        typeof (expected as Record<string, unknown>)[key] === 'function'
      )
        throw new Error(`Unknown physical field ${domain}.${key}`);
      const before = (expected as Record<string, unknown>)[key];
      if (
        entry === null
          ? before !== null &&
            !(
              NULLABLE_PHYSICAL_FIELDS[domain as keyof typeof NULLABLE_PHYSICAL_FIELDS] as
                | readonly string[]
                | undefined
            )?.includes(key)
          : before instanceof Map
            ? !(entry instanceof Map)
            : Array.isArray(before)
              ? !Array.isArray(entry)
              : before !== null && typeof before !== typeof entry
      )
        throw new Error(`Invalid physical field ${domain}.${key}`);
    }
    // A field added to a saved store after a save was written is filled from
    // its fallback; any other missing field still marks the save incomplete.
    const added = ADDED_PHYSICAL_FIELDS[domain as keyof typeof ADDED_PHYSICAL_FIELDS];
    for (const [key, fallback] of Object.entries(added ?? {}))
      if (!(key in saved))
        (saved as Record<string, unknown>)[key] = fallback(saved as Record<string, unknown>);
    for (const key of Object.keys(expected))
      if (!(key in saved)) throw new Error(`Incomplete physical domain ${domain}.${key}`);
  }
  const { shiftMetrics, reports, elapsedMinutes } = value.operations;
  if (shiftMetrics?.book !== undefined && !readBook(shiftMetrics.book, elapsedMinutes))
    throw new Error('Invalid capacity agreement');
  // A booking open at handover can already be settled in the live book.
  for (const report of reports) {
    const book = report?.metrics?.book;
    if (
      book !== undefined &&
      (!Number.isFinite(report.endedAtMinute) ||
        report.endedAtMinute < 0 ||
        report.endedAtMinute > elapsedMinutes ||
        !readBook(book, report.endedAtMinute))
    )
      throw new Error('Invalid capacity agreement');
  }
  const m = value.material;
  const nonnegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (
    [m.initialInventoryKg, m.receivedKg, m.wasteKg, m.byproductKg, m.shippedKg].some(
      (n) => !nonnegative(n)
    ) ||
    m.network.segments.some((s) => !s || !nonnegative(s.currentLoad))
  )
    throw new Error('Invalid material ledger');
  if (!m.sessionId || m.machineBuffers.size === 0 || !Array.isArray(m.network.segments))
    throw new Error('Missing material session');
  const inventory = [...m.machineBuffers.values()].reduce(
    (sum, b) =>
      sum +
      [...b.inputBuffer, ...b.outputBuffer].reduce((s, x) => {
        if (!Number.isFinite(x.amount) || x.amount < 0) throw new Error('Invalid inventory');
        return s + x.amount;
      }, 0),
    0
  );
  const transit = m.network.segments.reduce((sum, s) => sum + s.currentLoad, 0);
  const error =
    m.initialInventoryKg +
    m.receivedKg -
    inventory -
    transit -
    m.wasteKg -
    m.byproductKg -
    m.shippedKg;
  if (!Number.isFinite(error) || Math.abs(error) > 0.01)
    throw new Error('Unbalanced physical save');
  if (
    !Array.isArray(value.production.machines) ||
    !Array.isArray(value.quality.qcLab.contaminationAlerts) ||
    !Array.isArray(value.maintenance.workOrders) ||
    !Array.isArray(value.participants)
  )
    throw new Error('Invalid physical lists');
  const machines = value.production.machines;
  const machineIds = new Set<string>();
  for (const machine of machines) {
    if (
      !machine ||
      typeof machine.id !== 'string' ||
      !machine.id ||
      machineIds.has(machine.id) ||
      typeof machine.name !== 'string' ||
      !Object.values(MachineType).includes(machine.type) ||
      !['running', 'idle', 'warning', 'critical'].includes(machine.status) ||
      ![machine.position, machine.size].every(
        (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
      ) ||
      !Number.isFinite(machine.rotation) ||
      !machine.metrics ||
      !['rpm', 'temperature', 'vibration', 'load', 'wear', 'efficiency'].every((k) =>
        Number.isFinite(machine.metrics[k as keyof typeof machine.metrics])
      ) ||
      typeof machine.lastMaintenance !== 'string' ||
      typeof machine.nextMaintenance !== 'string'
    )
      throw new Error('Invalid saved machine');
    machineIds.add(machine.id);
    // Process machines are drawn at their installed size whatever `size`
    // says. A save from before they were installed at real size carries the
    // authored size, which collision, selection and the layout-plan export
    // would otherwise keep, so `size` is restored as the installed size.
    const installed = INSTALLED_PROCESS_SIZE[machine.type];
    if (installed) machine.size = [installed[0], installed[1], installed[2]];
  }
  const orderIds = new Set<string>();
  for (const order of value.operations.orders) {
    if (
      !order ||
      typeof order.id !== 'string' ||
      orderIds.has(order.id) ||
      typeof order.customer !== 'string' ||
      !order.recipe ||
      !['flour', 'semolina'].includes(order.recipe.finishedMaterial) ||
      !['wheat_grain', 'corn_grain'].includes(order.recipe.sourceMaterial) ||
      !['planned', 'active', 'late', 'fulfilled', 'cancelled'].includes(order.status) ||
      [order.requiredKg, order.shippedKg, order.qualityFailureKg, order.dueAtMinute].some(
        (n) => !nonnegative(n)
      ) ||
      ![order.batchIds, order.manifestIds].every(
        (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')
      )
    )
      throw new Error('Invalid saved order');
    orderIds.add(order.id);
  }
  if (
    Object.values(value.maintenance.partsInventory).some(
      (n) => !nonnegative(n) || !Number.isInteger(n)
    ) ||
    value.maintenance.workOrders.some(
      (w) =>
        !w ||
        !machineIds.has(w.machineId) ||
        ![
          'diagnosed',
          'awaiting_parts',
          'repairing',
          'verification',
          'ready_to_restart',
          'restart_requested',
          'returned_to_service',
        ].includes(w.phase) ||
        !Array.isArray(w.audit) ||
        ![w.requiredParts, w.consumedParts].every(
          (parts) =>
            Array.isArray(parts) &&
            parts.every(
              (p) =>
                typeof p === 'string' &&
                Object.prototype.hasOwnProperty.call(value.maintenance.partsInventory, p)
            )
        )
    )
  )
    throw new Error('Invalid saved maintenance');
  for (const alert of value.quality.qcLab.contaminationAlerts.filter((a) => !a.resolved)) {
    if (
      alert.batchIds.some(
        (id) =>
          !m.productionBatches.some(
            (b) => b.id === id && b.disposition !== 'released' && b.disposition !== 'shipped'
          )
      )
    )
      throw new Error('Unbound quality hold');
    if (
      alert.sourceLotIds.some(
        (id) => !m.sourceLots.has(id) || m.sourceLots.get(id)?.disposition === 'released'
      )
    )
      throw new Error('Unbound source hold');
  }
  // Older records carry no notices; a record that does must hold notices.
  if (
    value.alerts !== undefined &&
    !(
      Array.isArray(value.alerts) &&
      value.alerts.every(
        (alert) =>
          !!alert &&
          typeof alert === 'object' &&
          typeof alert.id === 'string' &&
          alert.timestamp instanceof Date
      )
    )
  )
    throw new Error('Invalid saved alerts');
  // Read proposal by proposal: one this build cannot read is dropped, never the record.
  (value as { proposals?: unknown }).proposals = readSavedProposals(
    (value as { proposals?: unknown }).proposals
  );
  const participantIds = value.participants.map((p) => p.id);
  if (new Set(participantIds).size !== participantIds.length)
    throw new Error('Duplicate continuation');
  if (value.participants.some((p) => typeof p.id !== 'string' || p.value === undefined))
    throw new Error('Invalid continuation');
  if (REQUIRED_REPLAY_PARTICIPANTS.some((id) => !participantIds.includes(id)))
    throw new Error('Incomplete scene continuation');
  value.logistics = validateSavedLogisticsLayout(value.logistics, value.production.machines);
  return value;
}

let pending: PhysicalSession | null = null;
export const isPhysicalSessionRestoring = () => pending !== null;

/**
 * Wall time a restore may stay unfinished once the game is up (opened or
 * ready) before it is treated as failed. Its 'restore' hold is released only
 * by finishing, and a pace choice no longer lifts a hold (D21), so a stall
 * with no error would hold the clock for good; the failed path's notice
 * carries "Continue without the save". Three times the scene-waiting notice's
 * ~20 s, so that notice is read first.
 */
export const RESTORE_STALL_LIMIT_MS = 60_000;

function restoreStores(saved: PhysicalSession) {
  resetThrottledBagState();
  useMaterialFlowStore.setState(saved.material);
  useOperationsCampaignStore.setState({
    ...saved.operations,
    creditedBatchKg: compactBatchCreditKeys(saved.operations.creditedBatchKg),
  });
  // A session restores paused, before any tick: settle part reservations now
  // (a save from before them can hold two diagnosed orders on one part).
  useBreakdownStore.setState({
    ...saved.maintenance,
    workOrders: promoteCoveredOrders(
      saved.maintenance.workOrders,
      saved.maintenance.partsInventory
    ),
  });
  useTruckScheduleStore.setState(saved.trucks);
  useQCLabStore.setState(saved.quality);
  // Zones are adopted as the persist merge adopts them: an untouched old
  // default set takes today's defaults; an edited set is the player's.
  useSafetyStore.setState({
    ...saved.safety,
    speedZones: adoptSavedSpeedZones(saved.safety.speedZones),
  });
  useAchievementsStore.setState(saved.achievements);
  usePartnerProposalStore.getState().restoreSaved(saved.proposals);
  // Before React mounts, so AlertSystem treats them as already announced.
  if (Array.isArray(saved.alerts)) useUIStore.setState({ alerts: saved.alerts });
  useProductionStore.setState({ ...saved.production, scadaLive: false });
  useLogisticsLayoutStore.getState().restoreSaved(saved.logistics);
  // Frame-driven owners also observe gameSpeed; hold them through warm-up,
  // then resume the saved pace together with the central clock. A save taken
  // under a tour or other session hold resumes the pace the player had chosen,
  // and a save from before the single time model maps its 180 default to 30.
  const savedHolds = Array.isArray(saved.game.clockHolds) ? saved.game.clockHolds : [];
  useGameSimulationStore.setState({
    ...saved.game,
    gameSpeed: migrateLegacyGameSpeed(
      persistedGameSpeed({ gameSpeed: saved.game.gameSpeed, clockHolds: savedHolds })
    ),
    clockHolds: [],
    isTabVisible: !document.hidden,
  });
  useGameSimulationStore.getState().holdClock('restore');
  // The Chronicle saves at once and this record up to 5 s later: hand back what
  // it had already let go of before the reload.
  resolveOrphanIncidents();
  releaseUnheldChronicleFire();
}

function finishRestore() {
  const startup = getStartupSnapshot();
  if (!pending || !(startup.opened || startup.ready) || missingReplayParticipants().length) return;
  const owners = captureReplayParticipants();
  if (pending.participants.some((p) => !owners.some((o) => o.id === p.id)))
    throw new Error('Scene continuation changed');
  const saved = pending;
  const savedParticipantValues = new Map(saved.participants.map((p) => [p.id, p.value]));
  restoreReplayParticipants(
    owners.flatMap((o) =>
      savedParticipantValues.has(o.id) ? [{ ...o, value: savedParticipantValues.get(o.id) }] : []
    )
  );
  // The mount hook resets tick carry, so restore it only after the real assembly
  // registers. The existing clock restore rebases elapsed render time.
  restoreUnifiedTickState(saved.tick);
  centralTick.restoreClock(saved.clock);
  useProductionStore.getState().setProductionSpeed(saved.production.productionSpeed);
  useGameSimulationStore.getState().releaseClock('restore');
  pending = null;
}

export function installPhysicalSession(
  providedStorage?: Pick<Storage, 'getItem' | 'setItem'>
): () => void {
  let disabled = false,
    writing = false,
    queued = false,
    saveFailed = false,
    lastWritten: string | null = null;
  // Keyed, so a notice the bell keeps (and a reload restores) reads in the
  // language active now; the stored text is the fallback.
  const notify = (
    id: string,
    type: 'info' | 'warning',
    title: SessionMessageKey,
    message: SessionMessageKey
  ) =>
    useUIStore.getState().addAlert({
      id,
      type,
      title: translate(messages, title),
      message: translate(messages, message),
      timestamp: new Date(),
      acknowledged: false,
      copy: { catalog: SESSION_ALERT_CATALOG, title, message },
    });
  // Working if only a record this tab could not load pauses the shift: halt()
  // guards restore integrity, notify() reports a save problem while play goes on.
  const halt = (message: string, error?: unknown) => {
    if (error !== undefined) console.error('[physicalSession] restore failed:', error);
    disabled = true;
    useGameSimulationStore.getState().holdClock('restoreFailed');
    // The reason is already worded, so this rare notice keeps its stored text.
    useUIStore.getState().addAlert({
      id: 'physical-save-unavailable',
      type: 'warning',
      title: translate(messages, 'saveNeedsAttention'),
      message: translate(messages, 'resetHint', { reason: message }),
      timestamp: new Date(),
      acknowledged: false,
    });
  };
  const localControl = () =>
    !peekSCADAService() || peekSCADAService()?.getState().mode === 'simulation';
  let storage: Pick<Storage, 'getItem' | 'setItem'>;
  try {
    storage = providedStorage ?? window.localStorage;
  } catch {
    halt(translate(messages, 'storageUnavailable'));
    return () => {
      pending = null;
    };
  }
  try {
    const raw = storage.getItem(PHYSICAL_SESSION_KEY);
    if (raw) {
      if (!localControl()) throw new Error('Physical resume requires local simulation control');
      const saved = decodePhysicalSession(raw);
      restoreStores(saved);
      pending = saved;
      lastWritten = raw;
    }
  } catch (error) {
    halt(translate(messages, 'restoreFailed'), error);
  }
  // Losing write ownership must not disable the pending restore watchdog.
  let releaseReadOnly: (() => void) | undefined;
  const stillOwner = () => {
    if (releaseReadOnly || shiftWritesBlocked()) return false;
    const current = storage.getItem(PHYSICAL_SESSION_KEY);
    if (current === lastWritten) return true;
    releaseReadOnly = suspendShiftWrites();
    if (current !== null)
      notify('physical-save-other-tab', 'info', 'otherTabTitle', 'otherTabMessage');
    return false;
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== PHYSICAL_SESSION_KEY) return;
    if (event.storageArea && event.storageArea !== storage) return;
    try {
      // A queued event can describe a record already replaced by this tab.
      stillOwner();
    } catch {
      // save() retries and reports storage failures on its normal schedule.
    }
  };
  window.addEventListener('storage', onStorage);
  const save = () => {
    const startup = getStartupSnapshot();
    if (
      disabled ||
      writing ||
      pending ||
      !(startup.opened || startup.ready) ||
      missingReplayParticipants().length ||
      isWorkplaceReplayActive() ||
      !localControl()
    )
      return;
    writing = true;
    try {
      if (!stillOwner()) return;
      cleanupThrottledBags();
      const raw = encodePhysicalSession(capturePhysicalSession());
      storage.setItem(PHYSICAL_SESSION_KEY, raw);
      lastWritten = raw;
      saveFailed = false;
    } catch (error) {
      // Working if a failed cycle keeps the last good record, retries on the next
      // interval and alerts once per failure run; only a quota error blames storage.
      // An oversized record fails every cycle until it shrinks, so it is named
      // as a stop, not a skip, and logged once per run rather than every 5 s.
      const name = (error as { name?: unknown } | null)?.name;
      const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
      const tooLarge = error instanceof PhysicalSaveTooLargeError;
      if (!saveFailed) {
        console.error('[physicalSession] autosave failed:', error);
        // A refused record is a problem: the shift runs on unsaved, so the
        // bell says so as a warning (the HUD shows it). A skipped cycle is an
        // aside the next one usually mends.
        notify(
          'physical-autosave-skipped',
          tooLarge ? 'warning' : 'info',
          tooLarge ? 'autosaveStoppedTitle' : 'autosaveSkippedTitle',
          tooLarge ? 'autosaveTooLarge' : quota ? 'autosaveSkippedQuota' : 'autosaveSkippedMessage'
        );
      }
      saveFailed = true;
    } finally {
      writing = false;
    }
  };
  const queue = () => {
    if (queued || disabled) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      save();
    });
  };
  // A restore still pending RESTORE_STALL_LIMIT_MS after the game is up has
  // stalled: it takes the failed path, and stops pending so a scene owner that
  // registers later cannot rewind the shift the player has since continued.
  let stallTimer: number | undefined;
  const watchStall = () => {
    if (!pending) {
      if (stallTimer !== undefined) {
        window.clearTimeout(stallTimer);
        stallTimer = undefined;
      }
      return;
    }
    const now = getStartupSnapshot();
    if (stallTimer !== undefined || disabled || !(now.opened || now.ready)) return;
    stallTimer = window.setTimeout(() => {
      stallTimer = undefined;
      if (!pending || disabled) return;
      pending = null;
      halt(translate(messages, 'continuationFailed'), new Error('Restore did not finish'));
    }, RESTORE_STALL_LIMIT_MS);
  };
  const startup = subscribeStartup(() => {
    try {
      finishRestore();
    } catch (error) {
      pending = null;
      halt(translate(messages, 'continuationFailed'), error);
    }
    watchStall();
  });
  watchStall();
  // Coalesce a quality or repair action after all its synchronous store writes.
  // Ordinary stock/clock autosaves are paced, with a latest-state flush on exit.
  const qc = useQCLabStore.subscribe(queue);
  // A shift close is credited to the Mill Chronicle at once; write the plant in
  // the same microtask so a reload never restores a campaign from before it.
  const reports = useOperationsCampaignStore.subscribe((now, before) => {
    if (now.reports !== before.reports) queue();
  });
  // A retained or forgotten replay review writes the workplace at once.
  const replayRecord = onReplayRecordChanged(queue);
  const logistics = useLogisticsLayoutStore.subscribe((now, before) => {
    if (now.revision !== before.revision) queue();
  });
  const maintenance = useBreakdownStore.subscribe((now, before) => {
    if (
      now.idSequence !== before.idSequence ||
      now.partsInventory !== before.partsInventory ||
      now.maintenanceSchedule !== before.maintenanceSchedule ||
      now.servicesAwaitingCrew !== before.servicesAwaitingCrew ||
      // Repair progress now advances every tick on the shift clock, so it rides
      // the paced autosave; its start and finish are phase changes above.
      now.workOrders.some((w, i) => w.phase !== before.workOrders[i]?.phase)
    )
      queue();
  });
  // A scene owner that fails to mount (an error boundary renders nothing) holds a
  // restored clock at 0 and stops autosave with no sign. Never resume a half-
  // restored shift; say what happened instead. Working if a required owner still
  // missing ~20 s after the scene is ready raises one notice per outage.
  let missingChecks = 0,
    sceneWarned = false;
  const watchScene = () => {
    if (
      disabled ||
      !getStartupSnapshot().ready ||
      isWorkplaceReplayActive() ||
      !missingReplayParticipants().length
    ) {
      missingChecks = 0;
      sceneWarned = false;
      return;
    }
    if (++missingChecks < 4 || sceneWarned) return;
    sceneWarned = true;
    if (pending)
      notify('physical-scene-incomplete', 'warning', 'sceneWaitingTitle', 'sceneWaitingMessage');
    else
      notify('physical-scene-incomplete', 'info', 'autosavePausedTitle', 'autosavePausedMessage');
  };
  const timer = window.setInterval(() => {
    watchScene();
    save();
  }, 5000);
  window.addEventListener('pagehide', save);
  const visibility = () => {
    if (document.hidden) save();
  };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    disabled = true;
    window.clearInterval(timer);
    window.clearTimeout(stallTimer);
    startup();
    qc();
    reports();
    replayRecord();
    logistics();
    maintenance();
    window.removeEventListener('pagehide', save);
    window.removeEventListener('storage', onStorage);
    releaseReadOnly?.();
    document.removeEventListener('visibilitychange', visibility);
    pending = null;
  };
}
