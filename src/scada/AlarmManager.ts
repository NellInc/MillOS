/**
 * SCADA Alarm Manager for MillOS
 *
 * Implements ISA-18.2-informed alarm behavior for the MillOS simulator:
 * - State machine: NORMAL -> UNACK -> ACKED -> RTN_UNACK -> NORMAL
 * - Priority levels: CRITICAL, HIGH, MEDIUM, LOW
 * - Deadband support to prevent alarm chattering
 * - Alarm shelving and suppression
 * - Alarm history for post-incident analysis
 */

import { Annunciations } from './alarmReview';
import { logger } from '../utils/logger';
import { formatGrouped, getLocale, translate, useLocaleStore } from '../i18n';
import { alarmManagerMessages } from './AlarmManager.messages';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { safeJSONStorage } from '../stores/storage';
import {
  TagDefinition,
  TagValue,
  Alarm,
  AlarmState,
  AlarmPriority,
  AlarmType,
  AlarmSuppression,
  AlarmDisposition,
  Quality,
} from './types';

/**
 * Priority by consequence (plan item 7.4): a trip limit (HIHI/LOLO) on a tag
 * that endangers people is CRITICAL and its warning band HIGH; on a tag that
 * stops the plant, HIGH and MEDIUM; on anything else, MEDIUM and LOW. A lost
 * signal ranks with the warning band. A tag with no authored consequence keeps
 * the threshold mapping it always had.
 */
export function alarmPriorityFor(tag: TagDefinition, type: AlarmType): AlarmPriority {
  const trip = type === 'HIHI' || type === 'LOLO';
  switch (tag.consequence) {
    case 'people':
      return trip ? 'CRITICAL' : 'HIGH';
    case 'plant':
      return trip ? 'HIGH' : 'MEDIUM';
    case 'process':
      return trip ? 'MEDIUM' : 'LOW';
    default:
      return trip ? 'CRITICAL' : 'HIGH';
  }
}

/** Shelved, suppressed and out-of-service alarms stay listed but do not annunciate. */
const isInService = (alarm: Alarm): boolean => (alarm.disposition ?? 'IN_SERVICE') === 'IN_SERVICE';

/** A configured limit as written: String() in English, decimal comma in pt-BR. */
const formatThreshold = (threshold: number): string =>
  getLocale() === 'en' || !Number.isFinite(threshold)
    ? String(threshold)
    : formatGrouped(threshold, { useGrouping: false, maximumFractionDigits: 10 });

/** An alarm's condition in the current language. */
const conditionText = (tag: TagDefinition, type: AlarmType, threshold: number): string =>
  type === 'BAD_QUALITY'
    ? translate(alarmManagerMessages, 'sourceQualityBad')
    : translate(alarmManagerMessages, 'thresholdCondition', {
        type,
        threshold: formatThreshold(threshold),
        unit: tag.engUnit,
      });

/** No alarm is raised for this long after start-up, while the readings settle. */
export const ALARM_STARTUP_WARMUP_MS = 5000;

/**
 * Shelves, suppressions and out-of-service dispositions are operator decisions
 * about a tag, so they are kept across a reload (and a SCADA restart) until the
 * tag is returned to service or a timed shelf runs out. The millos- prefix puts
 * them in Reset Simulation's sweep, and suspendPersistence stops the write like
 * every other saved store. Working if a tag taken out of service before a
 * reload is out of service after it, with no alarm awaiting acknowledgement.
 */
export const SCADA_DISPOSITION_STORAGE_KEY = 'millos-scada-dispositions';
const SCADA_DISPOSITION_STORAGE_VERSION = 1;
const STORED_DISPOSITIONS: ReadonlySet<string> = new Set([
  'SHELVED',
  'SUPPRESSED',
  'OUT_OF_SERVICE',
]);

export class AlarmManager {
  private activeAlarms: Map<string, Alarm> = new Map();
  private annunciations = new Annunciations();
  private alarmHistory: Alarm[] = [];
  private suppressions: Map<string, AlarmSuppression> = new Map();
  private tagThresholds: Map<string, TagDefinition> = new Map();
  private listeners: Set<(alarms: Alarm[]) => void> = new Set();

  /** Called with the archived copy whenever an alarm leaves the active set. */
  onArchive?: (alarm: Alarm) => void;

  // Machines stopped by design. Their status-dependent low limits are
  // suppressed (ISA-18.2 state-based suppression): an idle mill at 0 RPM is
  // not a LOLO speed fault. This is plant state, so reset() leaves it alone.
  private stoppedEquipment = new Set<string>();

  // acknowledgeAll() notifies once for the whole batch.
  private batchingNotify = false;

  // Suppression cleanup throttling (avoid per-tag work when evaluating large batches)
  private lastSuppressionCleanup = 0;
  private static SUPPRESSION_CLEANUP_INTERVAL_MS = 1000;

  // Track last alarm state per tag to handle deadband
  private lastAlarmStates: Map<
    string,
    {
      inAlarm: boolean;
      type?: AlarmType;
      value: number;
    }
  > = new Map();

  // Log throttling - prevent spam for repeated alarms
  private lastLogTime: Map<string, number> = new Map();
  private static LOG_THROTTLE_MS = 30000; // 30 seconds between repeated log entries

  // Startup warmup - suppress alarms during initialization
  private startupTime: number;
  private static WARMUP_PERIOD_MS = ALARM_STARTUP_WARMUP_MS;

  constructor(tags: TagDefinition[]) {
    this.startupTime = Date.now();
    tags.forEach((t) => {
      this.tagThresholds.set(t.id, t);
      this.lastAlarmStates.set(t.id, { inAlarm: false, value: t.engLow });
    });
    this.restoreDispositions();
  }

  /**
   * Re-apply the dispositions saved before a reload. A timed shelf that ran out
   * meanwhile is dropped; one a pause was holding when the page closed keeps
   * the time it had left, and a game loaded paused holds it again.
   */
  private restoreDispositions(): void {
    let stored: unknown;
    try {
      stored = safeJSONStorage.getItem(SCADA_DISPOSITION_STORAGE_KEY);
    } catch {
      return;
    }
    if (!stored || typeof (stored as { then?: unknown }).then === 'function') return;
    const state = (stored as { state?: { suppressions?: unknown; heldAt?: unknown } }).state;
    if (!state || !Array.isArray(state.suppressions)) return;
    const now = Date.now();
    const heldAt =
      typeof state.heldAt === 'number' && Number.isFinite(state.heldAt) ? state.heldAt : null;
    for (const entry of state.suppressions as unknown[]) {
      if (!entry || typeof entry !== 'object') continue;
      const saved = entry as Partial<Record<keyof AlarmSuppression, unknown>>;
      const { tagId, disposition } = saved;
      if (typeof tagId !== 'string' || !this.tagThresholds.has(tagId)) continue;
      if (typeof disposition !== 'string' || !STORED_DISPOSITIONS.has(disposition)) continue;
      let expiresAt: number | undefined;
      if (saved.expiresAt !== undefined) {
        if (typeof saved.expiresAt !== 'number' || !Number.isFinite(saved.expiresAt)) continue;
        expiresAt = heldAt !== null ? now + (saved.expiresAt - heldAt) : saved.expiresAt;
        if (expiresAt <= now) continue;
      }
      this.suppressions.set(tagId, {
        tagId,
        disposition: disposition as AlarmSuppression['disposition'],
        suppressedAt:
          typeof saved.suppressedAt === 'number' && Number.isFinite(saved.suppressedAt)
            ? saved.suppressedAt
            : now,
        suppressedBy: typeof saved.suppressedBy === 'string' ? saved.suppressedBy : '',
        reason: typeof saved.reason === 'string' ? saved.reason : '',
        expiresAt,
      });
    }
    this.syncPauseWatch();
    this.persistDispositions();
  }

  /** Save the standing dispositions, and the pause instant holding their clocks. */
  private persistDispositions(): void {
    try {
      void safeJSONStorage.setItem(SCADA_DISPOSITION_STORAGE_KEY, {
        state: {
          suppressions: Array.from(this.suppressions.values()),
          heldAt: this.pausedAt ?? undefined,
        },
        version: SCADA_DISPOSITION_STORAGE_VERSION,
      });
    } catch {
      // Unsaved: the disposition still holds for this session.
    }
  }

  /**
   * Check if we're still in the startup warmup period
   */
  private isInWarmup(now: number): boolean {
    return now - this.startupTime < AlarmManager.WARMUP_PERIOD_MS;
  }

  /** Record whether a machine is operating, for designed low-limit suppression. */
  setEquipmentRunning(machineId: string, running: boolean): void {
    if (running) this.stoppedEquipment.delete(machineId);
    else this.stoppedEquipment.add(machineId);
  }

  // =========================================================================
  // Core Alarm Evaluation
  // =========================================================================

  /**
   * Evaluate a tag value against alarm thresholds.
   * Call this for every SCADA value update.
   */
  evaluate(tagValue: TagValue, plannedLow = false): void {
    const now = Date.now();
    const tag = this.tagThresholds.get(tagValue.tagId);
    if (!tag) return;

    // Clean expired suppressions periodically
    this.maybeCleanExpiredSuppressions(now);

    const numValue =
      typeof tagValue.value === 'boolean'
        ? tagValue.value
          ? 1
          : 0
        : typeof tagValue.value === 'number'
          ? tagValue.value
          : Number.NaN;

    // Skip alarm evaluation during startup warmup
    if (this.isInWarmup(now)) {
      // Still update the last known value for proper state tracking
      const lastState = this.lastAlarmStates.get(tag.id);
      if (lastState && Number.isFinite(numValue)) {
        lastState.value = numValue;
      }
      return;
    }

    const lastState = this.lastAlarmStates.get(tag.id);
    const deadband = tag.deadband ?? 0;

    // Check if alarm is suppressed
    if (this.isAlarmSuppressed(tag.id) || tagValue.quality === 'STALE') {
      return;
    }

    // Keep signal loss separate from the process band: on recovery a jump
    // from HIHI to LO still needs to retire HIHI, even across a failed sensor.
    const signal = this.activeAlarms.get(`${tag.id}-BAD_QUALITY`);
    const signalFailed = signal && signal.state !== 'RTN_UNACK';
    if (tagValue.quality === 'BAD') {
      const safeValue = Number.isFinite(numValue) ? numValue : (lastState?.value ?? 0);
      if (!signalFailed) {
        this.raiseAlarm(
          tag,
          'BAD_QUALITY',
          safeValue,
          0,
          alarmPriorityFor(tag, 'BAD_QUALITY'),
          tagValue.quality
        );
      }
      return;
    }

    // Ignore non-finite numeric readings rather than treating NaN as a normal return.
    if (!Number.isFinite(numValue)) {
      return;
    }
    if (signalFailed) {
      if (tagValue.quality !== 'GOOD') return;
      this.clearAlarm(tag.id, 'BAD_QUALITY');
    }

    // A stopped machine's speed and flow legitimately read zero.
    const designedStop =
      plannedLow ||
      (tag.simulation?.statusDependent === true && this.stoppedEquipment.has(tag.machineId));

    // Determine alarm condition (check from most severe to least)
    let alarmType: AlarmType | null = null;
    let threshold = 0;
    let priority: AlarmPriority = 'MEDIUM';

    if (tag.alarmHiHi !== undefined && numValue >= tag.alarmHiHi) {
      alarmType = 'HIHI';
      threshold = tag.alarmHiHi;
      priority = 'CRITICAL';
    } else if (tag.alarmHi !== undefined && numValue >= tag.alarmHi) {
      // Apply deadband for returning from higher alarm
      if (lastState?.type === 'HIHI' && tag.alarmHiHi !== undefined) {
        if (numValue >= tag.alarmHiHi - deadband) {
          alarmType = 'HIHI';
          threshold = tag.alarmHiHi;
          priority = 'CRITICAL';
        } else {
          alarmType = 'HI';
          threshold = tag.alarmHi;
          priority = 'HIGH';
        }
      } else {
        alarmType = 'HI';
        threshold = tag.alarmHi;
        priority = 'HIGH';
      }
    } else if (!designedStop && tag.alarmLoLo !== undefined && numValue <= tag.alarmLoLo) {
      alarmType = 'LOLO';
      threshold = tag.alarmLoLo;
      priority = 'CRITICAL';
    } else if (!designedStop && tag.alarmLo !== undefined && numValue <= tag.alarmLo) {
      // Apply deadband for returning from lower alarm
      if (lastState?.type === 'LOLO' && tag.alarmLoLo !== undefined) {
        if (numValue <= tag.alarmLoLo + deadband) {
          alarmType = 'LOLO';
          threshold = tag.alarmLoLo;
          priority = 'CRITICAL';
        } else {
          alarmType = 'LO';
          threshold = tag.alarmLo;
          priority = 'HIGH';
        }
      } else {
        alarmType = 'LO';
        threshold = tag.alarmLo;
        priority = 'HIGH';
      }
    }

    // The threshold mapping above stands for a tag with no authored consequence.
    if (alarmType) priority = alarmPriorityFor(tag, alarmType);

    // An UNCERTAIN reading (a stopped process value, or one the degraded
    // control network is holding) cannot raise or change an alarm: nothing is
    // known to have crossed a limit. It may still let a standing alarm return.
    if (
      alarmType &&
      tagValue.quality === 'UNCERTAIN' &&
      (!lastState?.inAlarm || lastState.type !== alarmType)
    ) {
      if (lastState) lastState.value = numValue;
      return;
    }

    // Check if alarm state has changed
    if (alarmType) {
      // Value is in alarm condition
      if (!lastState?.inAlarm || lastState.type !== alarmType) {
        // Retire every standing alarm the new condition contradicts: the
        // higher alarm on de-escalation (no CRITICAL beside the HI/LO that
        // replaces it), and
        // the opposite side when the value jumps across the normal band.
        // Escalation keeps HI under HIHI (and LO under LOLO): it still holds.
        if (lastState?.inAlarm && lastState.type) {
          const isHigh = (type: AlarmType) => type === 'HI' || type === 'HIHI';
          const isLow = (type: AlarmType) => type === 'LO' || type === 'LOLO';
          const retire: AlarmType[] = [];
          if (
            (lastState.type === 'HIHI' && alarmType === 'HI') ||
            (lastState.type === 'LOLO' && alarmType === 'LO')
          ) {
            retire.push(lastState.type);
          } else if (isLow(lastState.type) && isHigh(alarmType)) {
            retire.push('LO', 'LOLO');
          } else if (isHigh(lastState.type) && isLow(alarmType)) {
            retire.push('HI', 'HIHI');
          }
          retire.forEach((type) => this.clearAlarm(tag.id, type));
        }
        // New alarm or alarm type changed
        this.raiseAlarm(tag, alarmType, numValue, threshold, priority, tagValue.quality);
      }
      this.lastAlarmStates.set(tag.id, { inAlarm: true, type: alarmType, value: numValue });
    } else {
      // Value returned to normal - apply deadband
      if (lastState?.inAlarm) {
        // A low alarm raised before a designed stop clears with the stop.
        const shouldClear =
          (designedStop && (lastState.type === 'LO' || lastState.type === 'LOLO')) ||
          this.checkDeadbandForClear(tag, numValue, lastState);
        if (shouldClear) {
          this.clearAlarm(tag.id);
          this.lastAlarmStates.set(tag.id, { inAlarm: false, value: numValue });
        }
      } else {
        this.lastAlarmStates.set(tag.id, { inAlarm: false, value: numValue });
      }
    }
  }

  private checkDeadbandForClear(
    tag: TagDefinition,
    value: number,
    lastState: { type?: AlarmType }
  ): boolean {
    const deadband = tag.deadband ?? 0;

    switch (lastState.type) {
      case 'HIHI':
        return tag.alarmHiHi !== undefined && value < tag.alarmHiHi - deadband;
      case 'HI':
        return tag.alarmHi !== undefined && value < tag.alarmHi - deadband;
      case 'LOLO':
        return tag.alarmLoLo !== undefined && value > tag.alarmLoLo + deadband;
      case 'LO':
        return tag.alarmLo !== undefined && value > tag.alarmLo + deadband;
      default:
        return true;
    }
  }

  // =========================================================================
  // Alarm State Management
  // =========================================================================

  /**
   * Throttled logging to prevent console spam
   */
  private throttledLog(key: string, message: string): void {
    const now = Date.now();
    const lastLog = this.lastLogTime.get(key) ?? 0;

    if (now - lastLog >= AlarmManager.LOG_THROTTLE_MS) {
      logger.scada.debug(message);
      this.lastLogTime.set(key, now);
    }
  }

  private raiseAlarm(
    tag: TagDefinition,
    type: AlarmType,
    value: number,
    threshold: number,
    priority: AlarmPriority,
    quality: Quality
  ): void {
    const alarmId = `${tag.id}-${type}`;
    const existing = this.activeAlarms.get(alarmId);
    const now = Date.now();

    if (!existing) {
      const alarm: Alarm = {
        id: alarmId,
        tagId: tag.id,
        tagName: tag.name,
        type,
        state: 'UNACK',
        priority,
        value,
        threshold,
        timestamp: now,
        lastOccurrenceAt: now,
        occurrenceCount: 1,
        unit: tag.engUnit,
        quality,
        condition: conditionText(tag, type, threshold),
        disposition: 'IN_SERVICE',
        machineId: tag.machineId,
      };

      this.activeAlarms.set(alarmId, alarm);
      this.annunciations.record(alarm, now);
      this.throttledLog(
        `raise-${alarmId}`,
        `[AlarmManager] ALARM RAISED: ${tag.name} - ${type} (${value} ${tag.engUnit})`
      );
      this.notifyListeners();
    } else {
      // Update value in existing alarm
      existing.value = value;
      existing.quality = quality;
      // Only a returned alarm re-enters. HI standing under a HIHI excursion
      // never left its condition, so falling back to it is not a new
      // occurrence (store.ts raises one UI alert per occurrence).
      if (existing.state === 'RTN_UNACK') {
        existing.lastOccurrenceAt = now;
        existing.occurrenceCount = (existing.occurrenceCount ?? 1) + 1;
        existing.state = 'UNACK';
        existing.clearedAt = undefined;
        this.annunciations.record(existing, now);
      }
      this.notifyListeners();
    }
  }

  private clearAlarm(tagId: string, onlyType?: AlarmType): void {
    const toClear: string[] = [];

    this.activeAlarms.forEach((alarm, id) => {
      if (alarm.tagId === tagId && (!onlyType || alarm.type === onlyType)) {
        toClear.push(id);
      }
    });

    toClear.forEach((id) => {
      const alarm = this.activeAlarms.get(id);
      if (alarm) {
        const now = Date.now();

        if (alarm.state === 'UNACK') {
          // Alarm was never acknowledged - move to RTN_UNACK
          alarm.state = 'RTN_UNACK';
          alarm.clearedAt = now;
          this.throttledLog(
            `rtn-${id}`,
            `[AlarmManager] ALARM RTN_UNACK: ${alarm.tagName} - ${alarm.type}`
          );
        } else if (alarm.state === 'ACKED') {
          // Alarm was acknowledged - clear completely
          this.archiveAlarm(alarm, now);
          this.activeAlarms.delete(id);
          this.throttledLog(
            `clear-${id}`,
            `[AlarmManager] ALARM CLEARED: ${alarm.tagName} - ${alarm.type}`
          );
        }
      }
    });

    if (toClear.length > 0) {
      this.notifyListeners();
    }
  }

  /**
   * Acknowledge an alarm. A control source must acknowledge RTN_UNACK alarms.
   */
  acknowledge(alarmId: string, controlSource: string, note?: string): boolean {
    const alarm = this.activeAlarms.get(alarmId);
    // Only alarms awaiting a response can be acknowledged. Re-stamping an
    // ACKED alarm would overwrite who acknowledged it, when, and why.
    if (!alarm || (alarm.state !== 'UNACK' && alarm.state !== 'RTN_UNACK')) {
      return false;
    }

    const now = Date.now();
    alarm.acknowledgedBy = controlSource;
    alarm.acknowledgedAt = now;
    alarm.acknowledgementNote = note?.trim() || undefined;

    if (alarm.state === 'UNACK') {
      // Active alarm - mark as acknowledged
      alarm.state = 'ACKED';
      logger.scada.info(`[AlarmManager] ALARM ACKED: ${alarm.tagName} by ${controlSource}`);
    } else if (alarm.state === 'RTN_UNACK') {
      // Returned to normal - archive and clear. It cleared when the reading
      // returned, not when it was acknowledged.
      this.archiveAlarm(alarm, alarm.clearedAt ?? now);
      this.activeAlarms.delete(alarmId);
      logger.scada.info(`[AlarmManager] ALARM CLEARED (RTN): ${alarm.tagName} by ${controlSource}`);
    }

    if (!this.batchingNotify) this.notifyListeners();
    return true;
  }

  /**
   * Acknowledge every in-service alarm awaiting a response. Shelved,
   * suppressed and out-of-service alarms are left for their own disposition.
   */
  acknowledgeAll(controlSource: string, note?: string): number {
    let count = 0;
    const alarmIds: string[] = [];
    this.activeAlarms.forEach((alarm, id) => {
      if (isInService(alarm)) alarmIds.push(id);
    });

    this.batchingNotify = true;
    try {
      alarmIds.forEach((id) => {
        if (this.acknowledge(id, controlSource, note)) {
          count++;
        }
      });
    } finally {
      this.batchingNotify = false;
    }

    if (count > 0) this.notifyListeners();
    return count;
  }

  private archiveAlarm(alarm: Alarm, clearedAt: number): void {
    const archived: Alarm = { ...alarm, state: 'NORMAL', clearedAt };
    this.alarmHistory.push(archived);
    try {
      this.onArchive?.(archived);
    } catch (e) {
      logger.scada.error('onArchive failed', e);
    }

    // Keep only last 1000 historical alarms
    if (this.alarmHistory.length > 1000) {
      this.alarmHistory = this.alarmHistory.slice(-1000);
    }
  }

  // =========================================================================
  // Alarm Suppression (Shelving)
  // =========================================================================

  /**
   * Suppress alarms for a tag (shelving)
   */
  setDisposition(
    tagId: string,
    disposition: Exclude<AlarmDisposition, 'IN_SERVICE'>,
    controlSource: string,
    reason: string,
    durationMs?: number
  ): void {
    const now = Date.now();
    const validDurationMs =
      typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
        ? durationMs
        : undefined;
    // A shelf set while paused starts its clock when play resumes.
    if (
      validDurationMs &&
      this.pausedAt === null &&
      useGameSimulationStore.getState().gameSpeed <= 0
    )
      this.pausedAt = now;
    const clockNow = this.suppressionNow(now);
    this.suppressions.set(tagId, {
      tagId,
      disposition,
      suppressedAt: now,
      suppressedBy: controlSource,
      reason,
      expiresAt: validDurationMs ? clockNow + validDurationMs : undefined,
    });
    this.syncPauseWatch();
    this.persistDispositions();
    this.activeAlarms.forEach((alarm) => {
      if (alarm.tagId === tagId) alarm.disposition = disposition;
    });
    this.notifyListeners();
    logger.scada.info(`[AlarmManager] ${disposition} for ${tagId}: ${reason}`);
  }

  suppress(tagId: string, controlSource: string, reason: string, durationMs?: number): void {
    this.setDisposition(tagId, 'SUPPRESSED', controlSource, reason, durationMs);
  }

  shelve(tagId: string, controlSource: string, reason: string, durationMs?: number): void {
    this.setDisposition(tagId, 'SHELVED', controlSource, reason, durationMs);
  }

  takeOutOfService(tagId: string, controlSource: string, reason: string): void {
    this.setDisposition(tagId, 'OUT_OF_SERVICE', controlSource, reason);
  }

  /**
   * Remove suppression for a tag
   */
  unsuppress(tagId: string): void {
    this.suppressions.delete(tagId);
    this.syncPauseWatch();
    this.persistDispositions();
    this.activeAlarms.forEach((alarm) => {
      if (alarm.tagId === tagId) alarm.disposition = 'IN_SERVICE';
    });
    // lastAlarmStates is left as recorded: the next sample then clears an
    // alarm whose condition ended while it was shelved, or keeps a persisting
    // one annunciated.
    this.notifyListeners();
    logger.scada.info(`[AlarmManager] Suppression removed for ${tagId}`);
  }

  /**
   * Check if alarms are suppressed for a tag
   */
  isAlarmSuppressed(tagId: string): boolean {
    const suppression = this.suppressions.get(tagId);
    if (!suppression) return false;

    // Check expiration
    if (suppression.expiresAt && this.suppressionNow(Date.now()) >= suppression.expiresAt) {
      this.unsuppress(tagId);
      return false;
    }

    return true;
  }

  /**
   * Wall time the game paused at while a timed shelf stands, else null. A
   * paused plant holds its readings, so a shelf's clock holds with it: expiry
   * is judged at the pause instant, and on resume every timed shelf moves on by
   * the time spent paused, so the panel's "until" time moves with it. Working
   * if a shelf comes back from a pause with the time it had left.
   */
  private pausedAt: number | null = null;
  private unsubscribePause: (() => void) | null = null;

  /** The wall time a shelf's expiry is judged at: held at the pause instant. */
  private suppressionNow(now: number): number {
    return this.pausedAt ?? now;
  }

  /** Follow the game's pause only while a timed shelf stands. */
  private syncPauseWatch(): void {
    let timed = false;
    this.suppressions.forEach((suppression) => {
      if (suppression.expiresAt !== undefined) timed = true;
    });
    if (!timed) {
      this.unsubscribePause?.();
      this.unsubscribePause = null;
      this.pausedAt = null;
      return;
    }
    if (this.unsubscribePause) return;
    if (this.pausedAt === null && useGameSimulationStore.getState().gameSpeed <= 0)
      this.pausedAt = Date.now();
    this.unsubscribePause = useGameSimulationStore.subscribe((state) => {
      const paused = state.gameSpeed <= 0;
      if (paused && this.pausedAt === null) {
        this.pausedAt = Date.now();
        this.persistDispositions();
      } else if (!paused && this.pausedAt !== null) this.resumeSuppressionClock();
    });
  }

  private resumeSuppressionClock(): void {
    const held = Date.now() - (this.pausedAt ?? Date.now());
    this.pausedAt = null;
    if (!(held > 0)) return;
    this.suppressions.forEach((suppression, tagId) => {
      if (suppression.expiresAt !== undefined)
        this.suppressions.set(tagId, { ...suppression, expiresAt: suppression.expiresAt + held });
    });
    this.persistDispositions();
    this.notifyListeners();
  }

  // =========================================================================
  // Query Methods
  // =========================================================================

  /**
   * Get all active alarms, sorted by priority, attention state, and time.
   */
  getActiveAlarms(): Alarm[] {
    return Array.from(this.activeAlarms.values()).sort((a, b) => {
      const priorityOrder: Record<AlarmPriority, number> = {
        CRITICAL: 0,
        HIGH: 1,
        MEDIUM: 2,
        LOW: 3,
      };

      // Sort by priority first
      if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      }

      // Within one priority, alarms still awaiting an controlSource response stay
      // above acknowledged conditions. This keeps a newer ACKED entry from
      // visually burying an older UNACK or RTN_UNACK alarm.
      const attentionOrder: Record<AlarmState, number> = {
        UNACK: 0,
        RTN_UNACK: 0,
        ACKED: 1,
        NORMAL: 2,
      };
      if (attentionOrder[a.state] !== attentionOrder[b.state]) {
        return attentionOrder[a.state] - attentionOrder[b.state];
      }

      // Then by timestamp (newest first)
      return b.timestamp - a.timestamp;
    });
  }

  /**
   * Get active alarms filtered by state
   */
  getAlarmsByState(state: AlarmState): Alarm[] {
    return this.getActiveAlarms().filter((a) => a.state === state);
  }

  /**
   * Get active alarms for a specific machine
   */
  getAlarmsForMachine(machineId: string): Alarm[] {
    return this.getActiveAlarms().filter((a) => a.machineId === machineId);
  }

  /**
   * Get count of unacknowledged alarms
   */
  getUnacknowledgedCount(): number {
    let count = 0;
    this.activeAlarms.forEach((alarm) => {
      if (isInService(alarm) && (alarm.state === 'UNACK' || alarm.state === 'RTN_UNACK')) {
        count++;
      }
    });
    return count;
  }

  /**
   * Get count of in-service alarms by priority
   */
  getCountByPriority(): Record<AlarmPriority, number> {
    const counts: Record<AlarmPriority, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

    this.activeAlarms.forEach((alarm) => {
      if (isInService(alarm)) counts[alarm.priority]++;
    });

    return counts;
  }

  getAlarmReview() {
    return this.annunciations.review(this.activeAlarms, Date.now());
  }

  /**
   * Get alarm history
   */
  getAlarmHistory(limit = 100): Alarm[] {
    if (!Number.isFinite(limit) || limit <= 0) return [];
    return this.alarmHistory.slice(-Math.floor(limit)).reverse();
  }

  /**
   * Clean expired alarm suppressions
   */
  private maybeCleanExpiredSuppressions(now: number): void {
    if (now - this.lastSuppressionCleanup < AlarmManager.SUPPRESSION_CLEANUP_INTERVAL_MS) return;
    this.lastSuppressionCleanup = now;
    this.cleanExpiredSuppressions(this.suppressionNow(now));
  }

  private cleanExpiredSuppressions(now: number): void {
    const expired: string[] = [];
    this.suppressions.forEach((sup, tagId) => {
      if (sup.expiresAt && now >= sup.expiresAt) {
        expired.push(tagId);
      }
    });
    expired.forEach((tagId) => this.unsuppress(tagId));
  }

  /**
   * Get suppressed tags
   */
  getSuppressedTags(): AlarmSuppression[] {
    // Clean up expired suppressions first
    this.cleanExpiredSuppressions(this.suppressionNow(Date.now()));
    return Array.from(this.suppressions.values());
  }

  // =========================================================================
  // Subscriptions
  // =========================================================================

  /**
   * Subscribe to alarm changes
   */
  subscribe(callback: (alarms: Alarm[]) => void): () => void {
    this.listeners.add(callback);
    // While anyone is listening, a language switch re-words the standing list.
    this.unsubscribeLocale ??= useLocaleStore.subscribe((state, previous) => {
      if (state.locale !== previous.locale) this.relabelActiveAlarms();
    });

    // Immediately notify with current alarms (guarded so a throwing callback
    // never leaks into listeners without returning its unsubscribe).
    try {
      callback(this.getActiveAlarms());
    } catch (e) {
      logger.scada.error('Listener callback error, removing listener:', e);
      this.listeners.delete(callback);
      if (this.listeners.size === 0) {
        this.unsubscribeLocale?.();
        this.unsubscribeLocale = null;
      }
    }

    return () => {
      this.listeners.delete(callback);
      if (this.listeners.size === 0) {
        this.unsubscribeLocale?.();
        this.unsubscribeLocale = null;
      }
    };
  }

  private unsubscribeLocale: (() => void) | null = null;

  /**
   * A standing alarm's tag name and condition were worded when it was raised.
   * Re-word them in the current language so the alarm list follows a switch;
   * the archive keeps what was recorded. Working if no standing alarm stays in
   * the language it was raised in.
   */
  private relabelActiveAlarms(): void {
    let changed = false;
    this.activeAlarms.forEach((alarm, id) => {
      const tag = this.tagThresholds.get(alarm.tagId);
      if (!tag) return;
      const tagName = tag.name;
      const condition = conditionText(tag, alarm.type, alarm.threshold);
      if (tagName === alarm.tagName && condition === alarm.condition) return;
      this.activeAlarms.set(id, { ...alarm, tagName, condition });
      changed = true;
    });
    if (changed) this.notifyListeners();
  }

  private notifyListeners(): void {
    const alarms = this.getActiveAlarms();
    // Create copy of listeners to prevent modification during iteration
    const listenersCopy = [...this.listeners];
    listenersCopy.forEach((cb) => {
      try {
        cb(alarms);
      } catch (e) {
        // Listener callback error - remove faulty listener to prevent memory leak
        logger.scada.error('Listener callback error, removing listener:', e);
        this.listeners.delete(cb);
        if (this.listeners.size === 0) {
          this.unsubscribeLocale?.();
          this.unsubscribeLocale = null;
        }
      }
    });
  }

  // =========================================================================
  // Utility
  // =========================================================================

  /**
   * Check if any in-service critical alarms are active
   */
  hasCriticalAlarms(): boolean {
    let hasCritical = false;
    this.activeAlarms.forEach((alarm) => {
      if (alarm.priority === 'CRITICAL' && isInService(alarm)) {
        hasCritical = true;
      }
    });
    return hasCritical;
  }

  /**
   * Get alarm summary for dashboard
   */
  getSummary(): {
    total: number;
    unacknowledged: number;
    critical: number;
    high: number;
    suppressed: number;
  } {
    // A shelf that ran out is not counted as standing.
    this.cleanExpiredSuppressions(this.suppressionNow(Date.now()));
    const counts = this.getCountByPriority();
    return {
      total: this.activeAlarms.size,
      unacknowledged: this.getUnacknowledgedCount(),
      critical: counts.CRITICAL,
      high: counts.HIGH,
      suppressed: this.suppressions.size,
    };
  }

  /**
   * Reset alarm manager state (for testing)
   */
  reset(): void {
    this.activeAlarms.clear();
    this.alarmHistory = [];
    this.annunciations = new Annunciations();
    // Dispositions are operator decisions about a tag, like stoppedEquipment
    // is plant state: a SCADA restart keeps them, as a reload does.
    this.syncPauseWatch();
    this.lastLogTime.clear();
    this.startupTime = Date.now();
    this.lastAlarmStates.forEach((state) => {
      state.inAlarm = false;
      state.type = undefined;
    });
    this.notifyListeners();
  }
}
