import { readBook } from '../simulation/millTerms';
import { deferPlantPublication } from '../systems/plantStep';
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
  MAX_REPORTS,
  useOperationsCampaignStore,
  windowStartSequence,
  type CampaignLogEntry,
  type ShiftCampaignReport,
} from '../stores/operationsCampaignStore';
import {
  clockToSave,
  persistedGameSpeed,
  useGameSimulationStore,
} from '../stores/gameSimulationStore';
import { migrateLegacyGameSpeed } from '../simulation/pace';
import { promoteCoveredOrders, useBreakdownStore } from '../stores/breakdownStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { useQCLabStore } from '../stores/qcLabStore';
import { adoptSavedSpeedZones, useSafetyStore } from '../stores/safetyStore';
import { useAchievementsStore } from '../stores/achievementsStore';
import { useUIStore } from '../stores/uiStore';
import {
  giveUpRecord,
  hasNewRecords,
  isQuotaError,
  recoveryBlocked,
  PHYSICAL_SESSION_KEY,
  PREVIOUS_SAVE_KEY,
  setAsideKeyFor,
  setPreviousAside,
  shiftWritesBlocked,
  suspendShiftWrites,
  writeWaitingRecords,
} from '../stores/storage';
import { useSavedShiftStore, type RefusedShift } from '../stores/savedShiftStore';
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
import {
  isWholeStorage,
  keepPreviousSave,
  previousGame,
  readGameCopy,
  storedGame,
  unreadRecords,
  writeGameCopy,
} from './gameCopy';

const INSTALLED_PROCESS_SIZE: Partial<Record<MachineType, Vec3Tuple>> = {
  [MachineType.ROLLER_MILL]: SITE_LAYOUT.machineDimensions.rollerMill,
  [MachineType.PLANSIFTER]: SITE_LAYOUT.machineDimensions.sifter,
  [MachineType.PACKER]: SITE_LAYOUT.machineDimensions.packer,
};

export { PHYSICAL_SESSION_KEY };
export const MAX_SAVE_BYTES = 3_000_000;
/** Values a record may hold once it is read back, its compact lists written out. */
export const MAX_SAVE_VALUES = 200_000;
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
 * Closed shift reports this record keeps. The live campaign holds twelve, and
 * its own record saves them all, so a restore takes the older ones from there
 * (withOlderReports) and a reload loses no shift review. All twelve here too
 * broke both size budgets (physicalSession.budget and worstCase tests).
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
    game: data({
      ...useGameSimulationStore.getState(),
      ...clockToSave(useGameSimulationStore.getState()),
    }),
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

/**
 * The values validateTree will count when `value` is read back: the compact lot
 * lists are whole here, as they are there.
 */
function countValues(value: unknown): number {
  if (!value || typeof value !== 'object' || value instanceof Date) return 1;
  const list = Array.isArray(value);
  let count = 1;
  for (const v of value instanceof Map ? value.values() : Object.values(value))
    // JSON leaves these out of an object, and writes null for them in a list.
    if (list || (v !== undefined && typeof v !== 'function')) count += countValues(v);
  return count;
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
  // Both of the reader's limits, so nothing is written that it would refuse.
  if (encoded.length * 2 > MAX_SAVE_BYTES || countValues(value) > MAX_SAVE_VALUES)
    throw new PhysicalSaveTooLargeError();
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

/**
 * Saved lists and maps of records the game reads without asking, by domain and
 * path, with the words each entry must carry. An entry that is missing, or no
 * record at all, fails on every page that opens the save (the HUD, the tick),
 * so it is refused here, where the ways on are offered.
 * physicalSession.nullable.test.ts derives the lists from the captured type.
 */
export const SAVED_RECORD_LISTS: Readonly<Record<string, Readonly<Record<string, string[]>>>> = {
  production: { machines: ['id'], aiDecisions: ['id'], heatMapData: [] },
  material: {
    productionBatches: ['id'],
    manifests: ['id'],
    sourceLots: ['id'],
    machineBuffers: ['machineId'],
    'network.segments': ['id'],
    wasteSourceContributions: ['lotId'],
    byproductSourceContributions: ['lotId'],
    shippedSourceContributions: ['lotId'],
  },
  operations: {
    logbook: ['id'],
    reports: ['id'],
    challengeHistory: ['id'],
    orders: ['id'],
    incidents: ['id', 'kind', 'phase'],
    constraints: ['id'],
    utilityAssets: ['id'],
  },
  game: { clockHolds: ['holder'], safetyEvents: ['id'] },
  maintenance: {
    activeBreakdowns: ['id', 'machineId'],
    breakdownHistory: ['id', 'machineId'],
    workOrders: ['id', 'machineId'],
    predictiveAlerts: ['id', 'machineId'],
    maintenanceSchedule: ['id', 'machineId'],
  },
  quality: {
    'qcLab.testHistory': ['id'],
    'qcLab.contaminationAlerts': ['id'],
    'qcLab.dispositionHistory': ['id'],
  },
  safety: { safetyIncidents: ['id'], speedZones: ['id'], incidentHeatMap: [] },
  achievements: { achievements: ['id'] },
};

function checkSavedLists(value: PhysicalSession): void {
  for (const [domain, lists] of Object.entries(SAVED_RECORD_LISTS))
    for (const [path, words] of Object.entries(lists)) {
      let list: unknown = value[domain as keyof PhysicalSession];
      for (const step of path.split('.')) list = (list as Record<string, unknown> | null)?.[step];
      const entries = list instanceof Map ? [...list.values()] : list;
      if (
        !Array.isArray(entries) ||
        !entries.every(
          (entry: unknown) =>
            entry !== null &&
            typeof entry === 'object' &&
            words.every((word) => typeof (entry as Record<string, unknown>)[word] === 'string')
        )
      )
        throw new Error(`Invalid saved list ${domain}.${path}`);
    }
}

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
    lastRecalledGrainCost: () => 0,
  },
  // Saves from before 26 December 2026 counted a recall's grain as stock still
  // held. Both totals start at nothing, so no earlier recall is charged now.
  material: {
    recalledGrainCost: () => 0,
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
  if (--budget.left < 0 || depth > 50) throw new PhysicalSaveTooLargeError();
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
  // restore-failure path: record kept, clock paused, the player's choice asked.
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
  validateTree(value, { left: MAX_SAVE_VALUES });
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
  checkSavedLists(value);
  const { shiftMetrics, reports, elapsedMinutes } = value.operations;
  if (shiftMetrics?.book !== undefined) {
    const book = readBook(shiftMetrics.book, elapsedMinutes);
    if (!book) throw new Error('Invalid capacity agreement');
    // Without any unsigned offer's measurement this build cannot read.
    shiftMetrics.book = book;
  }
  for (const report of reports) {
    // A booking open at handover can already be settled in the live book.
    const book = report.metrics?.book;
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
    [
      m.initialInventoryKg,
      m.receivedKg,
      m.wasteKg,
      m.recalledGrainCost,
      m.byproductKg,
      m.shippedKg,
    ].some((n) => !nonnegative(n)) ||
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

/**
 * Notices on how the page that wrote the record was saving. They are untrue of
 * the page that reads it, above all of a copy loaded in another browser.
 */
const isSaveNotice = ({ id }: { id: string }): boolean =>
  id.startsWith('physical-') && id !== 'physical-save-set-aside';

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
/** Paced saves that fail in a row, a minute of them, before the bell warns. */
const FAILED_SAVES_BEFORE_WARNING = 12;

type KeptReports = {
  reports: readonly ShiftCampaignReport[];
  lastMaterialSessionId: string | null;
};
/**
 * The saved reports with the ones before them, from the campaign's own record
 * (its store read it as the page opened). Only a record of the same plant that
 * holds the oldest saved report too adds any. Report numbers and shift ends
 * start over in every game, so they alone could match another game's record,
 * beside which a set-aside save comes back.
 * Working if a reload keeps every shift review the mill had, and no other's.
 */
export function withOlderReports(saved: KeptReports, held: KeptReports): ShiftCampaignReport[] {
  const oldest = saved.reports[0];
  const at =
    oldest && saved.lastMaterialSessionId === held.lastMaterialSessionId
      ? held.reports.findIndex(
          (report) => report.id === oldest.id && report.endedAtMinute === oldest.endedAtMinute
        )
      : -1;
  return [...held.reports.slice(0, Math.max(0, at)), ...saved.reports].slice(-MAX_REPORTS);
}

/** Notes a store as it stands; the call back puts all of it in place again. */
function remember<S>(store: {
  getState: () => S;
  setState: (state: S, replace: true) => void;
}): () => void {
  const before = store.getState();
  return () => store.setState(before, true);
}

/**
 * Put a saved mill into the stores, all of it or none. A record that fails part
 * way leaves the mill the page opened with, so saving can only start again from
 * one whole mill, never from half of each.
 * Working if every store is as it was after a restore that threw.
 */
function restoreStores(saved: PhysicalSession) {
  const layout = captureSavedLogisticsLayout();
  const putBack = [
    remember(useMaterialFlowStore),
    remember(useOperationsCampaignStore),
    remember(useBreakdownStore),
    remember(useTruckScheduleStore),
    remember(useQCLabStore),
    remember(useSafetyStore),
    remember(useAchievementsStore),
    remember(usePartnerProposalStore),
    remember(useUIStore),
    remember(useProductionStore),
    remember(useGameSimulationStore),
    // Its store also owns the fleet's places, so it is restored, not replaced.
    () => useLogisticsLayoutStore.getState().restoreSaved(layout),
  ];
  try {
    writeStores(saved);
  } catch (error) {
    for (const undo of putBack)
      try {
        undo();
      } catch (again) {
        // One that cannot be put back must not leave the rest with half a game.
        console.error('[physicalSession] a store was not put back:', again);
      }
    throw error;
  }
}

/**
 * The line's execution as the campaign's own reader takes it: the scene reads the
 * truck's load without asking, so one a save spoiled would break every load of it.
 */
function readExecution(execution: unknown): PhysicalSession['operations']['execution'] {
  const { merge } = useOperationsCampaignStore.persist.getOptions();
  const fresh = useOperationsCampaignStore.getInitialState();
  return (merge ? merge({ execution }, fresh) : fresh).execution;
}

function writeStores(saved: PhysicalSession) {
  resetThrottledBagState();
  useMaterialFlowStore.setState(saved.material);
  useOperationsCampaignStore.setState({
    ...saved.operations,
    execution: readExecution(saved.operations.execution),
    reports: withOlderReports(saved.operations, useOperationsCampaignStore.getState()),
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
  if (Array.isArray(saved.alerts))
    useUIStore.setState({ alerts: saved.alerts.filter((alert) => !isSaveNotice(alert)) });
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
  // The builds published up to December 2026 saved the Chronicle at once and this
  // record up to 5 s later: hand back what it had let go of before the reload.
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

type SaveStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;
/** Stands in for a storage this page may not use; nothing is saved while it does. */
const NO_STORAGE: SaveStorage = { getItem: () => null, setItem: () => undefined };

export function installPhysicalSession(providedStorage?: SaveStorage): () => void {
  let disabled = false,
    writing = false,
    queued = false,
    saveFailed = false,
    stopSaid = false,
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
  const localControl = () =>
    !peekSCADAService() || peekSCADAService()?.getState().mode === 'simulation';
  // Access refused, storage missing and a failing read are one case: there is no
  // storage. Nothing was saved, so nothing was lost: the mill runs, unsaved, and
  // the bell says so once. A record that was read and refused is the other case.
  let storage: SaveStorage = NO_STORAGE;
  let raw: string | null = null;
  try {
    if (recoveryBlocked) throw new Error('Saved game recovery pending');
    const found = (providedStorage ?? window.localStorage) as SaveStorage;
    raw = found.getItem(PHYSICAL_SESSION_KEY);
    storage = found;
  } catch (error) {
    console.warn('[physicalSession] no storage:', error);
    disabled = true;
    useSavedShiftStore.setState({ failing: true });
    notify('physical-storage-blocked', 'warning', 'storageBlockedTitle', 'storageBlockedMessage');
  }
  // The record as read, refused or not: stillOwner() compares with it.
  lastWritten = raw;
  // Losing write ownership must not disable the pending restore watchdog.
  let releaseReadOnly: (() => void) | undefined;
  const stillOwner = () => {
    if (releaseReadOnly || shiftWritesBlocked()) return false;
    const current = storage.getItem(PHYSICAL_SESSION_KEY);
    if (current === lastWritten) return true;
    releaseReadOnly = suspendShiftWrites();
    if (current !== null)
      notify('physical-save-other-tab', 'info', 'otherTabTitle', 'otherTabMessage');
    // The mill on this page may be the last copy there is.
    else notify('physical-save-gone', 'warning', 'saveGoneTitle', 'saveGoneMessage');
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
  // The records beside the plant that opened blank.
  const unread = unreadRecords(storage);
  // Working if only a record this tab could not restore pauses the shift:
  // refuse() guards restore integrity, notify() reports a save problem while
  // play goes on.
  const refuse = (
    reason: 'restoreFailed' | 'continuationFailed' | 'recordUnread',
    error: unknown,
    whole: boolean
  ) => {
    // The other two call the orders, the money and the Chronicle safe.
    const message = unread.length ? 'recordUnread' : reason;
    console.error('[physicalSession] restore failed:', error);
    disabled = true;
    useSavedShiftStore.setState({ unrestored: true });
    useGameSimulationStore.getState().holdClock('restoreFailed');
    notify('physical-save-unavailable', 'warning', 'saveNeedsAttention', message);
    useSavedShiftStore.setState({
      refused: {
        setAside: whole ? setRefusedAside : null,
        previous: previousSave(),
        recordUnread: message === 'recordUnread',
      },
    });
  };
  // With part of the scene still missing nothing can be saved, so saving the
  // mill on screen would promise what it cannot do.
  const sceneWhole = () => !missingReplayParticipants().length;
  // Both choices move the refused save, so both ask first whether it is still
  // the one this tab refused: another tab may have replaced it.
  const stillRefused = (): boolean => {
    if (disabled && stillOwner()) return true;
    useSavedShiftStore.setState({ refused: null, unrestored: false });
    return false;
  };
  /**
   * The player's own press (D-111): the refused save goes under its own key with
   * the rest of the game it belongs to, where Settings offers it back once a build
   * can read it, and saving starts again from the mill on screen. The Chronicle,
   * the orders and the money also stay as they are and play on. The refused save
   * stays in its place until the next save writes over it, as this tab's own
   * last-written record, so stillOwner() does not take it for another tab's.
   * Working if the press writes a new plant record and a reload restores it.
   */
  const setRefusedAside = () => {
    try {
      if (!stillRefused()) return;
      const game = storedGame(storage);
      storage.setItem(setAsideKeyFor(storage, game), game);
      setPreviousAside(storage);
      // Left in place, a record this page could not read would stop the next one too.
      unread.forEach(giveUpRecord);
    } catch (error) {
      console.error('[physicalSession] could not set the save aside:', error);
      asideFailed();
      return;
    }
    disabled = false;
    useSavedShiftStore.setState({ refused: null, unrestored: false });
    useUIStore.getState().dismissAlert('physical-save-unavailable');
    useUIStore.getState().dismissAlert('physical-save-aside-failed');
    notify('physical-save-set-aside', 'info', 'setAsideTitle', 'setAsideMessage');
    useGameSimulationStore.getState().releaseNoticeHold('restoreFailed');
    save();
    // A mill put back beside a refused record may still be waiting for its scene.
    watchStall();
  };
  /** The refused save finds no room of its own: a file is the way left to keep it (D-170). */
  const asideFailed = () => {
    const { refused } = useSavedShiftStore.getState();
    if (refused) useSavedShiftStore.setState({ refused: { ...refused, noRoom: true } });
    notify('physical-save-aside-failed', 'warning', 'asideFailedTitle', 'asideFailedMessage');
  };
  /** The last good save, offered beside the refused one when this build reads it. */
  const previousSave = (): RefusedShift['previous'] => {
    const previous = isWholeStorage(storage) ? previousGame(storage, decodePhysicalSession) : null;
    return (
      previous && {
        clock: previous.clock,
        load: () => {
          try {
            if (!stillRefused()) return;
            if (previous.take()) {
              window.location.reload();
              return;
            }
          } catch (error) {
            console.error('[physicalSession] could not load the last good save:', error);
          }
          asideFailed();
        },
      }
    );
  };
  if (raw)
    try {
      if (!localControl()) throw new Error('Physical resume requires local simulation control');
      const saved = decodePhysicalSession(raw);
      restoreStores(saved);
      pending = saved;
    } catch (error) {
      refuse('restoreFailed', error, true);
    }
  // The plant is back, but a record beside it opened blank: ask before that blank
  // is written over it, and at the next shift's close over the last good save.
  if (unread.length && !disabled)
    refuse('recordUnread', new Error(`Not read: ${unread.join(', ')}`), true);
  /**
   * Keep the game as it stands around `written`, the plant's record just saved,
   * as the previous good save. It is read back first, as a reload would read it:
   * one that cannot be read is no way back, so the one before it keeps its place.
   */
  const keepAsPrevious = (written: string) => {
    if (!isWholeStorage(storage)) return;
    try {
      const copy = writeGameCopy(written);
      readGameCopy(copy, decodePhysicalSession);
      keepPreviousSave(storage, copy);
      useUIStore.getState().dismissAlert('physical-save-unread');
    } catch (error) {
      console.error('[physicalSession] the save cannot be read back:', error);
      notify('physical-save-unread', 'warning', 'saveNeedsAttention', 'saveUnread');
    }
  };
  // A shift closed since the last save: the next one that is written is kept as
  // the previous good save too.
  let shiftClosed = false;
  /** Save the mill on screen. True when a reload now would lose nothing. */
  const save = (): boolean => {
    const startup = getStartupSnapshot();
    // Nothing is played before the page opens or while a save is being restored.
    if (pending || !(startup.opened || startup.ready)) return true;
    // A replay is not the mill; the save from before it stands.
    if (disabled || writing || isWorkplaceReplayActive()) return false;
    const saved = write();
    if (useSavedShiftStore.getState().failing === saved)
      useSavedShiftStore.setState({ failing: !saved });
    return saved;
  };
  const write = (): boolean => {
    if (missingReplayParticipants().length || !localControl() || shiftWritesBlocked()) return false;
    writing = true;
    try {
      cleanupThrottledBags();
      const plant = encodePhysicalSession(capturePhysicalSession());
      // Asked last: another tab can take the game while this one is written out.
      if (!stillOwner()) return false;
      // Two tabs with the same paused mill hold the same text, and each would take
      // the game in the browser for its own. The one with something new to save
      // makes the text differ, by a space at its end, and the other gives way.
      const unchanged = lastWritten?.trimEnd() === plant ? lastWritten : null;
      const written = unchanged ? unchanged + (hasNewRecords() ? ' ' : '') : plant;
      if (written.length * 2 > MAX_SAVE_BYTES) throw new PhysicalSaveTooLargeError();
      try {
        writeWaitingRecords(storage, lastWritten, written);
      } catch (error) {
        // The kept previous save never costs the live one its room; when its
        // room does not help, it keeps its place.
        const previous = isQuotaError(error) ? storage.getItem(PREVIOUS_SAVE_KEY) : null;
        if (previous === null || !storage.removeItem) throw error;
        storage.removeItem(PREVIOUS_SAVE_KEY);
        try {
          writeWaitingRecords(storage, lastWritten, written);
        } catch (again) {
          storage.setItem(PREVIOUS_SAVE_KEY, previous);
          throw again;
        }
      }
      lastWritten = written;
      saveFailed = false;
      if (stopSaid) useUIStore.getState().dismissAlert('physical-autosave-skipped');
      stopSaid = false;
      if (shiftClosed) {
        shiftClosed = false;
        keepAsPrevious(written);
      }
      return true;
    } catch (error) {
      // Working if a failed cycle keeps the last good record, retries on the next
      // interval and alerts once per failure run; only a quota error blames storage.
      // An oversized record fails every cycle until it shrinks, so it is named
      // as a stop, not a skip, and logged once per run rather than every 5 s.
      const quota = isQuotaError(error);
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
        stopSaid = tooLarge;
      }
      saveFailed = true;
      return false;
    } finally {
      writing = false;
    }
  };
  useSavedShiftStore.setState({ saveNow: save, ownsSave: stillOwner });
  const queue = () => {
    if (queued || disabled || deferPlantPublication(queue)) return;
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
      refuse('continuationFailed', new Error('Restore did not finish'), sceneWhole());
    }, RESTORE_STALL_LIMIT_MS);
  };
  const resume = () => {
    try {
      finishRestore();
    } catch (error) {
      pending = null;
      refuse('continuationFailed', error, sceneWhole());
    }
    watchStall();
  };
  const startup = subscribeStartup(resume);
  watchStall();
  // Coalesce a quality or repair action after all its synchronous store writes.
  // Ordinary stock/clock autosaves are paced, with a latest-state flush on exit.
  const qc = useQCLabStore.subscribe(queue);
  // A closed shift is saved in the same microtask, the Chronicle's credit with it.
  const markClosed = () => {
    shiftClosed = true;
  };
  const reports = useOperationsCampaignStore.subscribe((now, before) => {
    if (now.reports === before.reports) return;
    // Rewording the reviews replaces the list too; only a new report is a close.
    if (now.reports.at(-1)?.id !== before.reports.at(-1)?.id && !deferPlantPublication(markClosed))
      markClosed();
    queue();
  });
  // A replay review kept or forgotten is saved at once.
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
      if (sceneWarned) useUIStore.getState().dismissAlert('physical-scene-incomplete');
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
  // One skipped save is an aside, because the next usually mends it. When none
  // does, the player is losing the game and only an aside in the bell said so.
  // With part of the scene gone no save is even tried, which loses the game as well.
  // Working if a minute without a save rings one warning, whatever the cause but
  // another tab's game or a replay, and a good save ends it.
  let failedSaves = 0;
  const cannotSave = () => {
    const { opened, ready } = getStartupSnapshot();
    return (
      (opened || ready) &&
      !(disabled || pending || isWorkplaceReplayActive() || shiftWritesBlocked()) &&
      !sceneWhole()
    );
  };
  const watchFailing = () => {
    failedSaves = saveFailed || cannotSave() ? failedSaves + 1 : 0;
    if (stopSaid || failedSaves < FAILED_SAVES_BEFORE_WARNING) return;
    stopSaid = true;
    notify('physical-autosave-skipped', 'warning', 'autosaveStoppedTitle', 'autosaveStillFailing');
  };
  // A hidden tab's plant stands still, but its readings still waver, and a save of
  // those took the game from the tab the player had just opened it in. What was
  // played went in as this one was hidden; only a save that failed then is retried.
  // Working if a tab left in the background writes nothing more.
  let hiddenUnsaved = false;
  const savePaced = () => {
    if (!document.hidden) save();
    else if (hiddenUnsaved) hiddenUnsaved = !save();
  };
  const timer = window.setInterval(() => {
    // A scene part that came late starts no loading of its own to say so.
    if (pending) resume();
    watchScene();
    savePaced();
    watchFailing();
  }, 5000);
  window.addEventListener('pagehide', savePaced);
  // The Back button can bring this page back as it was left. When another has
  // played on since, that one's game is the one to open. When the browser holds
  // none, this page's mill stays: stillOwner() has said it can still be copied.
  const returned = (event: PageTransitionEvent) => {
    if (event.persisted && !stillOwner() && storage.getItem(PHYSICAL_SESSION_KEY) !== null)
      window.location.reload();
  };
  window.addEventListener('pageshow', returned);
  const visibility = () => {
    hiddenUnsaved = document.hidden && !save();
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
    window.removeEventListener('pagehide', savePaced);
    window.removeEventListener('pageshow', returned);
    window.removeEventListener('storage', onStorage);
    releaseReadOnly?.();
    useSavedShiftStore.setState({
      refused: null,
      unrestored: false,
      failing: false,
      saveNow: null,
      ownsSave: null,
    });
    document.removeEventListener('visibilitychange', visibility);
    pending = null;
  };
}
