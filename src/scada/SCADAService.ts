/**
 * SCADA Service for MillOS
 *
 * Main orchestration layer that coordinates:
 * - Protocol adapters (simulation, REST, MQTT, etc.)
 * - Alarm management
 * - History storage
 * - Tag subscriptions
 *
 * This is the primary API for UI components to interact with SCADA data.
 */

import { logger } from '../utils/logger';
import {
  IProtocolAdapter,
  TagDefinition,
  TagValue,
  TagHistoryPoint,
  Alarm,
  AlarmSuppression,
  SCADAConfig,
  SCADAMode,
  FaultInjection,
  ConnectionStatus,
  AdapterStatistics,
  ConnectionConfig,
} from './types';
import { MILL_TAGS, getTagsByMachine, getTagsByGroup } from './tagDatabase';
import { SimulationAdapter } from './adapters/SimulationAdapter';
import { RESTAdapter } from './adapters/RESTAdapter';
import { MQTTAdapter } from './adapters/MQTTAdapter';
import { WebSocketAdapter } from './adapters/WebSocketAdapter';
import { AlarmManager } from './AlarmManager';
import { HistoryStore } from './HistoryStore';
import { recordSetpointDecision, type SetpointWriteActor } from './setpointDecisionLog';
import {
  applyRollSpeedWrite,
  isRollSpeedSetpoint,
  syncRollSpeedSetpoints,
} from './lineRateSetpoint';

/** Callback for real-time value updates */
type ValueUpdateCallback = (values: TagValue[]) => void;

/** Callback for alarm updates */
type AlarmUpdateCallback = (alarms: Alarm[]) => void;

/** Machine state pushed from the production store into the simulation. */
type MachineStateInput = {
  id: string;
  status: 'running' | 'idle' | 'warning' | 'critical';
  metrics: { load: number; rpm: number };
};

/** Service state */
interface ServiceState {
  mode: SCADAMode;
  connected: boolean;
  lastUpdate: number;
  tagCount: number;
  activeAlarmCount: number;
}

export class SCADAService {
  private adapter: IProtocolAdapter | null = null;
  private alarmManager: AlarmManager;
  private historyStore: HistoryStore;
  private config: SCADAConfig;
  private tagRegistry: Map<string, TagDefinition>;

  // In-memory cache of current values
  private currentValues: Map<string, TagValue> = new Map();

  // Tracks alarmIds already archived to history while in a cleared/archived
  // state, so a persistent RTN_UNACK alarm is not re-written on every notify.
  // Ids are pruned when the alarm leaves the active set or re-arms, allowing a
  // recurring alarm (same deterministic id) to be archived again on its next clear.
  private archivedAlarmIds: Set<string> = new Set();

  // Subscribers
  private valueListeners: Set<ValueUpdateCallback> = new Set();
  private alarmListeners: Set<AlarmUpdateCallback> = new Set();

  // Sample rate throttling for history
  // Per-tag sample clocks. A single batch-level clock dropped every batch that
  // missed the boundary, so tags that only ever arrived in those batches were
  // never historised at all.
  private lastHistorySample = new Map<string, number>();
  private historySampleInterval: number;

  // Unsubscribe function from adapter
  private adapterUnsubscribe: (() => void) | null = null;
  private alarmUnsubscribe: (() => void) | null = null;

  // Intended lifecycle, independent of the adapter's momentary link state: a
  // live adapter that failed to connect or is reconnecting is still "running".
  private running = false;
  private lifecycleGeneration = 0;
  private rollDemandRevision = 0;
  private closing: Promise<void> | null = null;
  private readonly operationalValues: Record<string, number> = {};

  // Replayed into a freshly built SimulationAdapter, which would otherwise
  // report every machine as running until the store next changes.
  private lastMachineStates: MachineStateInput[] | null = null;
  /** The open control-network incident the simulation degrades for, if any. */
  private networkDegradationKey: string | null = null;

  constructor(config?: Partial<SCADAConfig>) {
    this.config = {
      mode: config?.mode ?? 'simulation',
      connection: config?.connection ?? lastConnectionConfig ?? { type: 'simulation' },
      historyRetention: config?.historyRetention ?? 24 * 60 * 60 * 1000,
      historySampleRate: config?.historySampleRate ?? 1000,
      alarmsEnabled: config?.alarmsEnabled ?? true,
    };
    lastConnectionConfig = this.config.connection;

    const sampleRate = this.config.historySampleRate;
    this.historySampleInterval =
      typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate >= 0
        ? sampleRate
        : 1000;
    this.tagRegistry = new Map(MILL_TAGS.map((t) => [t.id, t]));
    this.alarmManager = new AlarmManager(MILL_TAGS);
    this.historyStore = new HistoryStore({
      retentionMs: this.config.historyRetention,
      // Each tag's alarm deadband is already sized to its signal resolution.
      changeDeadbandFor: (id) => {
        const deadband = this.tagRegistry.get(id)?.deadband;
        return deadband !== undefined && deadband > 0 ? Math.min(0.5, deadband) : undefined;
      },
    });
    // Every alarm that leaves the active set reaches the persistent history,
    // including ACKED-then-cleared ones that never pass through RTN_UNACK.
    this.alarmManager.onArchive = (alarm) => this.historyStore.writeAlarm(alarm);
  }

  // =========================================================================
  // Lifecycle
  // =========================================================================

  /**
   * Start the SCADA service
   */
  async start(): Promise<void> {
    // Set first: a start that fails still counts as intended-running, so the
    // next connection Apply retries instead of only storing the config.
    this.running = true;
    const generation = ++this.lifecycleGeneration;

    const current = () => this.running && generation === this.lifecycleGeneration;
    // A failed connect may still own timers. Detach that specific adapter
    // synchronously. No continuation may disconnect a replacement.
    const previous = this.detachAdapter();
    if (previous) await previous.disconnect().catch(() => undefined);
    if (this.closing) await this.closing.catch(() => undefined);
    if (!current()) return;
    await this.historyStore.init();
    if (!current()) return;
    this.createAdapter();
    const adapter = this.adapter;
    if (!adapter) return;
    await adapter.connect();
    if (!current()) return;

    const unsubscribe = adapter.subscribe(Array.from(this.tagRegistry.keys()), (values) => {
      if (current()) this.handleTagUpdates(values);
    });
    // Some adapters replay synchronously. A listener can reconfigure us.
    if (!current()) {
      unsubscribe();
      return;
    }
    this.adapterUnsubscribe = unsubscribe;
    if (this.currentValues.size === 0) {
      const initialValues =
        adapter instanceof RESTAdapter ? adapter.connectedSnapshot() : await adapter.readAllTags();
      if (!current()) return;
      if (initialValues.length > 0) this.handleTagUpdates(initialValues);
    }
    if (!current()) return;
    if (this.config.alarmsEnabled) {
      const release = this.alarmManager.subscribe(this.handleAlarmUpdates.bind(this));
      if (!current()) {
        release();
        return;
      }
      this.alarmUnsubscribe = release;
    }
    if (this.lastMachineStates && adapter instanceof SimulationAdapter)
      syncRollSpeedSetpoints(this);
  }

  private detachAdapter(): IProtocolAdapter | null {
    const adapter = this.adapter;
    this.adapter = null;
    this.adapterUnsubscribe?.();
    this.adapterUnsubscribe = null;
    this.alarmUnsubscribe?.();
    this.alarmUnsubscribe = null;
    const hadValues = this.currentValues.size > 0;
    this.currentValues.clear();
    this.archivedAlarmIds.clear();
    this.lastHistorySample.clear();
    if (adapter || hadValues) {
      this.alarmManager.reset();
      // Empty is a reset boundary for downstream snapshot caches.
      this.handleTagUpdates([]);
      this.handleAlarmUpdates([]);
    }
    return adapter;
  }

  async stop(): Promise<void> {
    this.running = false;
    this.lifecycleGeneration++;
    const adapter = this.detachAdapter();
    const closing = this.closing ?? this.historyStore.close();
    this.closing = closing;
    try {
      await Promise.all([closing, adapter?.disconnect()]);
    } finally {
      if (this.closing === closing) this.closing = null;
    }
  }

  /** The operating mode: plant writes (lineRateSetpoint) go only to the simulation. */
  getMode(): SCADAMode {
    return this.config.mode;
  }

  /** Read-only provenance, not the operator's selected mode or write authority.
   * Hybrid may have fallen back to the simulated plant. */
  getReadingSource(): 'simulation' | 'live' | 'disconnected' {
    if (!this.running || !this.adapter?.isConnected()) return 'disconnected';
    return this.adapter instanceof SimulationAdapter ? 'simulation' : 'live';
  }

  async setMode(mode: SCADAMode): Promise<void> {
    if (mode === this.config.mode) return;

    this.config.mode = mode;
    await this.restart();
  }

  private async restart(): Promise<void> {
    const stopping = this.stop();
    const generation = this.lifecycleGeneration;
    // A concurrent Apply must replace this intent, even during a slow flush.
    this.running = true;
    try {
      await stopping;
    } catch (error) {
      logger.warn('[SCADAService] stop() reported unflushed history during reconfigure', error);
    }
    if (generation === this.lifecycleGeneration) await this.start();
  }

  private createAdapter(): void {
    const connectionType = this.config.connection?.type ?? 'simulation';
    switch (this.config.mode) {
      case 'simulation':
        this.adapter = new SimulationAdapter(MILL_TAGS);
        break;

      case 'live':
        this.adapter = this.createAdapterForConnection(this.config.connection);
        if (this.adapter instanceof SimulationAdapter) {
          this.adapter = null;
          throw new Error('Live SCADA requires a configured equipment endpoint');
        }
        break;

      case 'hybrid':
        // Hybrid mode: use live adapter if configured, fall back to simulation
        if (connectionType !== 'simulation') {
          this.adapter = this.createAdapterForConnection(this.config.connection);
        } else {
          this.adapter = new SimulationAdapter(MILL_TAGS);
        }
        break;

      case 'disconnected':
        this.adapter = null;
        break;
    }

    if (this.lastMachineStates) {
      this.updateMachineStates(this.lastMachineStates);
    }
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.setNetworkDegradation(this.networkDegradationKey);
      this.adapter.updateOperationalValues(this.operationalValues);
    }
  }

  /**
   * Create an adapter based on connection configuration
   */
  private createAdapterForConnection(config: ConnectionConfig): IProtocolAdapter {
    switch (config.type) {
      case 'rest':
        if (!config.baseUrl) {
          return new SimulationAdapter(MILL_TAGS);
        }
        return new RESTAdapter(MILL_TAGS, config);

      case 'mqtt':
        if (!config.brokerUrl) {
          return new SimulationAdapter(MILL_TAGS);
        }
        return new MQTTAdapter(MILL_TAGS, config);

      case 'websocket':
        if (!config.proxyUrl && !config.baseUrl) {
          return new SimulationAdapter(MILL_TAGS);
        }
        return new WebSocketAdapter(MILL_TAGS, config);

      case 'opcua':
      case 'modbus': {
        // OPC-UA and Modbus require the backend proxy
        // Use REST adapter to connect to the proxy
        if (!config.proxyUrl && !config.baseUrl) {
          return new SimulationAdapter(MILL_TAGS);
        }
        const proxyConfig: ConnectionConfig = {
          ...config,
          baseUrl: config.proxyUrl ?? config.baseUrl,
          apiKeyAuth: 'x-api-key',
        };
        return new RESTAdapter(MILL_TAGS, proxyConfig);
      }

      case 'simulation':
      default:
        return new SimulationAdapter(MILL_TAGS);
    }
  }

  /**
   * Get current connection configuration
   */
  getConnectionConfig(): ConnectionConfig {
    return this.config.connection;
  }

  /**
   * Update connection configuration (requires restart)
   */
  async setConnectionConfig(config: ConnectionConfig): Promise<void> {
    const wasRunning = this.running;

    this.config.connection = config;
    lastConnectionConfig = config;

    // Update mode based on connection type
    if (config.type === 'simulation') {
      this.config.mode = 'simulation';
    } else if (this.config.mode === 'simulation') {
      this.config.mode = 'live';
    }

    if (wasRunning) await this.restart();
  }

  // =========================================================================
  // Real-time Updates
  // =========================================================================

  private handleTagUpdates(values: TagValue[]): void {
    const now = Date.now();

    values.forEach((value) => {
      // Update cache
      this.currentValues.set(value.tagId, value);

      // Evaluate alarms
      if (this.config.alarmsEnabled) {
        this.alarmManager.evaluate(
          value,
          this.adapter instanceof SimulationAdapter && this.adapter.isFeedPacedSpeed(value.tagId)
        );
      }
    });

    // Sample to history at the configured rate, per tag.
    const due: TagValue[] = [];
    for (const value of values) {
      const last = this.lastHistorySample.get(value.tagId) ?? 0;
      if (now - last >= this.historySampleInterval) {
        due.push(value);
        this.lastHistorySample.set(value.tagId, now);
      }
    }
    if (due.length > 0) this.historyStore.writeTagValues(due);

    // Notify value listeners
    [...this.valueListeners].forEach((cb) => {
      try {
        cb(values);
      } catch {
        // Listener error - silently ignored in production
      }
    });
  }

  private handleAlarmUpdates(alarms: Alarm[]): void {
    // Archive closed alarms to history exactly once per cleared/archived
    // transition. handleAlarmUpdates fires on every raise/clear/ack of any tag,
    // so a persistent RTN_UNACK alarm (clearedAt set, awaiting controlSource ack)
    // would otherwise be re-written on every notify, accumulating duplicate
    // IndexedDB rows. Track which ids have been archived; prune ids that re-arm
    // so a recurring alarm (same deterministic id) is archived again next clear.
    const activeIds = new Set<string>();
    alarms.forEach((alarm) => {
      activeIds.add(alarm.id);
      const isCleared = alarm.state === 'NORMAL' || alarm.clearedAt !== undefined;
      if (isCleared) {
        if (!this.archivedAlarmIds.has(alarm.id)) {
          this.historyStore.writeAlarm(alarm);
          this.archivedAlarmIds.add(alarm.id);
        }
      } else {
        // Alarm is active again (re-armed without leaving the list) - allow a
        // future clear of the same id to be archived.
        this.archivedAlarmIds.delete(alarm.id);
      }
    });

    // Forget ids no longer present in the active set (e.g. acknowledged and
    // deleted), so a later recurrence of the same tag+type is archived again.
    this.archivedAlarmIds.forEach((id) => {
      if (!activeIds.has(id)) {
        this.archivedAlarmIds.delete(id);
      }
    });

    // Notify alarm listeners
    [...this.alarmListeners].forEach((cb) => {
      try {
        cb(alarms);
      } catch {
        // Listener error - silently ignored in production
      }
    });
  }

  // =========================================================================
  // Tag API
  // =========================================================================

  /**
   * Get current value for a tag
   */
  getValue(tagId: string): TagValue | undefined {
    return this.currentValues.get(tagId);
  }

  /**
   * Get current values for multiple tags
   */
  getValues(tagIds: string[]): TagValue[] {
    return tagIds
      .map((id) => this.currentValues.get(id))
      .filter((v): v is TagValue => v !== undefined);
  }

  /**
   * Get all current values
   */
  getAllValues(): TagValue[] {
    return Array.from(this.currentValues.values());
  }

  /**
   * Get tag definition
   */
  getTagDefinition(tagId: string): TagDefinition | undefined {
    return this.tagRegistry.get(tagId);
  }

  /**
   * Get tags for a machine
   */
  getTagsForMachine(machineId: string): TagDefinition[] {
    return getTagsByMachine(machineId);
  }

  /**
   * Get tags by functional group
   */
  getTagsForGroup(group: TagDefinition['group']): TagDefinition[] {
    return getTagsByGroup(group);
  }

  /**
   * Get all tag definitions
   */
  getAllTags(): TagDefinition[] {
    return Array.from(this.tagRegistry.values());
  }

  /** Slider changes and operator commands supersede one another, including
   * an ABA change while a receipt is outstanding. A new session cancels both. */
  claimRollDemand(): () => boolean {
    const revision = ++this.rollDemandRevision;
    const session = this.lifecycleGeneration;
    return () => revision === this.rollDemandRevision && session === this.lifecycleGeneration;
  }

  /**
   * Write a setpoint value. `actor` names who decided it (the operator's UI or
   * an agent command) and logs it as a campaign decision; the plant's own
   * writes pass none.
   */
  async writeSetpoint(tagId: string, value: number, actor?: SetpointWriteActor): Promise<boolean> {
    const tag = this.tagRegistry.get(tagId);
    if (!tag) {
      return false;
    }

    if (tag.accessMode === 'READ') {
      return false;
    }

    // A value the transmitter range cannot hold would be clamped on the next
    // sample, so the immediate readback would report a setpoint never held.
    if (!Number.isFinite(value) || value < tag.engLow || value > tag.engHigh) {
      return false;
    }

    // The UI may still hold a simulation callback across a mode switch.
    // Recheck at dispatch and keep the receipt tied to this exact session.
    const adapter = this.adapter;
    const generation = this.lifecycleGeneration;
    if (
      !this.running ||
      this.config.mode !== 'simulation' ||
      !(adapter instanceof SimulationAdapter)
    ) {
      return false;
    }

    // The four demand registers share one operator intent. The plant's
    // untagged mirror writes belong to their fan-out, not four new requests.
    const demand = actor && isRollSpeedSetpoint(tagId) ? this.claimRollDemand() : undefined;
    const current = () =>
      generation === this.lifecycleGeneration && this.adapter === adapter && (!demand || demand());

    let confirmed = false;
    try {
      const written = await adapter.writeTag(tagId, value);
      if (!current()) return false;
      if (written) {
        // SimulationAdapter already published the value synchronously. Echoing
        // an awaited snapshot here can put an older value back in the cache.
        const read = await adapter.readTag(tagId);
        const held = this.currentValues.get(tagId);
        confirmed =
          read.tagId === tagId &&
          read.quality === 'GOOD' &&
          read.value === value &&
          held?.quality === 'GOOD' &&
          held.value === value;
      }
    } catch {
      // Rejected writes and unreadable receipts are both refusals.
    }
    if (!current()) return false;
    if (!confirmed) {
      // The adapter can have saved a provisional value before readback failed.
      // Only its current owner may reconcile it, never a stale continuation.
      if (demand) syncRollSpeedSetpoints(this);
      return false;
    }
    if (actor) {
      if (demand) {
        const committed = this.claimRollDemand();
        applyRollSpeedWrite(tagId, value);
        // A changed rate normally triggered the binding. An unchanged winner
        // still owes the sibling registers a repair after an overlapping write.
        if (committed()) syncRollSpeedSetpoints(this);
      }
      recordSetpointDecision(tag, value, actor);
    }
    return true;
  }

  // =========================================================================
  // History API
  // =========================================================================

  /**
   * Get historical data for a tag
   */
  async getHistory(
    tagId: string,
    startTime: number,
    endTime: number = Date.now()
  ): Promise<TagHistoryPoint[]> {
    return this.historyStore.getHistory(tagId, startTime, endTime);
  }

  /**
   * Get historical data for multiple tags
   */
  async getMultipleHistory(
    tagIds: string[],
    startTime: number,
    endTime: number = Date.now()
  ): Promise<Record<string, TagHistoryPoint[]>> {
    return this.historyStore.getMultipleTagHistory(tagIds, startTime, endTime);
  }

  /**
   * Export history to CSV
   */
  async exportToCSV(
    tagIds: string[],
    startTime: number,
    endTime: number = Date.now()
  ): Promise<string> {
    return this.historyStore.exportToCSV(tagIds, startTime, endTime);
  }

  /**
   * Export history to JSON
   */
  async exportToJSON(
    tagIds: string[],
    startTime: number,
    endTime: number = Date.now(),
    includeAlarms = false
  ): Promise<object> {
    return this.historyStore.exportToJSON(tagIds, startTime, endTime, includeAlarms);
  }

  /**
   * Download export file
   */
  downloadExport(data: string | object, filename: string): void {
    this.historyStore.downloadExport(data, filename);
  }

  // =========================================================================
  // Alarm API
  // =========================================================================

  /**
   * Get all active alarms
   */
  getActiveAlarms(): Alarm[] {
    return this.alarmManager.getActiveAlarms();
  }

  /**
   * Get alarms for a specific machine
   */
  getAlarmsForMachine(machineId: string): Alarm[] {
    return this.alarmManager.getAlarmsForMachine(machineId);
  }

  /**
   * Acknowledge an alarm
   */
  acknowledgeAlarm(alarmId: string, controlSource: string, note?: string): boolean {
    return this.alarmManager.acknowledge(alarmId, controlSource, note);
  }

  /**
   * Acknowledge all alarms
   */
  acknowledgeAllAlarms(controlSource: string, note?: string): number {
    return this.alarmManager.acknowledgeAll(controlSource, note);
  }

  getAlarmReview() {
    return this.alarmManager.getAlarmReview();
  }

  /**
   * Get alarm summary
   */
  getAlarmSummary(): {
    total: number;
    unacknowledged: number;
    critical: number;
    high: number;
    suppressed: number;
  } {
    return this.alarmManager.getSummary();
  }

  /**
   * Suppress alarms for a tag
   */
  suppressAlarms(tagId: string, controlSource: string, reason: string, durationMs?: number): void {
    this.alarmManager.suppress(tagId, controlSource, reason, durationMs);
  }

  shelveAlarms(tagId: string, controlSource: string, reason: string, durationMs?: number): void {
    this.alarmManager.shelve(tagId, controlSource, reason, durationMs);
  }

  takeAlarmsOutOfService(tagId: string, controlSource: string, reason: string): void {
    this.alarmManager.takeOutOfService(tagId, controlSource, reason);
  }

  /**
   * Remove alarm suppression
   */
  unsuppressAlarms(tagId: string): void {
    this.alarmManager.unsuppress(tagId);
  }

  /**
   * Get suppressed alarm entries
   */
  getSuppressedAlarms(): AlarmSuppression[] {
    return this.alarmManager.getSuppressedTags();
  }

  /**
   * Get alarm history
   */
  async getAlarmHistory(
    startTime: number,
    endTime: number = Date.now(),
    limit = 100
  ): Promise<Alarm[]> {
    const history = await this.historyStore.getAlarmHistory(startTime, endTime, limit);
    return history.map((record) => {
      const tag = this.tagRegistry.get(record.tagId);

      return {
        id: record.alarmId ?? `${record.tagId}-${record.type}`,
        tagId: record.tagId,
        tagName: tag?.name ?? record.tagId,
        type: record.type,
        state: record.state ?? 'NORMAL',
        priority: record.priority,
        value: record.value,
        threshold: record.threshold,
        timestamp: record.raisedAt,
        acknowledgedAt: record.acknowledgedAt,
        acknowledgedBy: record.acknowledgedBy,
        clearedAt: record.clearedAt,
        machineId: tag?.machineId,
        unit: tag?.engUnit,
      };
    });
  }

  // =========================================================================
  // Subscriptions
  // =========================================================================

  /**
   * Subscribe to real-time value updates
   */
  subscribeToValues(callback: ValueUpdateCallback): () => void {
    this.valueListeners.add(callback);

    // Immediately send current values. Guarded like the notify path, or a
    // throwing callback would leak into the Set with no unsubscribe returned.
    const currentValues = this.getAllValues();
    if (currentValues.length > 0) {
      try {
        callback(currentValues);
      } catch {
        // Listener error - silently ignored, matching handleTagUpdates
      }
    }

    return () => {
      this.valueListeners.delete(callback);
    };
  }

  /**
   * Subscribe to alarm updates
   */
  subscribeToAlarms(callback: AlarmUpdateCallback): () => void {
    this.alarmListeners.add(callback);

    // Immediately send current alarms (guarded, see subscribeToValues)
    try {
      callback(this.getActiveAlarms());
    } catch {
      // Listener error - silently ignored, matching handleAlarmUpdates
    }

    return () => {
      this.alarmListeners.delete(callback);
    };
  }

  // =========================================================================
  // Simulation Controls
  // =========================================================================

  /**
   * Update machine states in simulation adapter
   */
  updateMachineStates(machines: MachineStateInput[]): void {
    this.lastMachineStates = machines;
    // A simulated stop must never silence a live low-speed alarm.
    const simulated = this.adapter instanceof SimulationAdapter;
    machines.forEach((m) =>
      this.alarmManager.setEquipmentRunning(
        m.id,
        !simulated || m.status === 'running' || m.status === 'warning'
      )
    );
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.updateMachineStates(machines);
    }
  }

  /** Publish plant-level material and maintenance values in simulation mode. */
  updateOperationalValues(values: Readonly<Record<string, number>>): void {
    Object.assign(this.operationalValues, values);
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.updateOperationalValues(values);
    }
  }

  /**
   * The campaign's control-network incident, by id, or null when none is open.
   * Only the simulation degrades; a live adapter reports its own quality.
   */
  setNetworkDegradation(key: string | null): void {
    this.networkDegradationKey = key;
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.setNetworkDegradation(key);
    }
  }

  /** Tags the simulated network incident is holding UNCERTAIN now. */
  getNetworkUncertainTagIds(): string[] {
    return this.adapter instanceof SimulationAdapter
      ? this.adapter.getNetworkUncertainTagIds()
      : [];
  }

  /** The simulation's own figures beneath the tags the network incident holds. */
  getNetworkHeldProcessValues(): TagValue[] {
    return this.adapter instanceof SimulationAdapter
      ? this.adapter.getNetworkHeldProcessValues()
      : [];
  }

  /**
   * Inject a fault for testing
   */
  injectFault(fault: FaultInjection): void {
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.injectFault(fault);
    }
  }

  /**
   * Clear a fault
   */
  clearFault(tagId: string): void {
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.clearFault(tagId);
    }
  }

  /**
   * Clear all faults
   */
  clearAllFaults(): void {
    if (this.adapter instanceof SimulationAdapter) {
      this.adapter.clearAllFaults();
    }
  }

  /**
   * Get active faults
   */
  getActiveFaults(): Array<{
    tagId: string;
    faultType: FaultInjection['faultType'];
    startTime: number;
    duration: number;
    severity: number;
  }> {
    if (this.adapter instanceof SimulationAdapter) {
      return this.adapter.getActiveFaults();
    }
    return [];
  }

  // =========================================================================
  // Status & Diagnostics
  // =========================================================================

  /**
   * Get service state
   */
  private latestTimestamp(): number {
    // A loop rather than Math.max(...spread): the spread allocates per call and
    // overflows the call stack past ~100k tags.
    let latest = 0;
    for (const value of this.currentValues.values()) {
      if (Number.isFinite(value.timestamp) && value.timestamp > latest) latest = value.timestamp;
    }
    return latest;
  }

  /** Whether the service has been started and not since stopped. */
  isRunning(): boolean {
    return this.running;
  }

  getState(): ServiceState {
    return {
      mode: this.config.mode,
      connected: this.adapter?.isConnected() ?? false,
      lastUpdate: this.latestTimestamp(),
      tagCount: this.currentValues.size,
      activeAlarmCount: this.alarmManager.getActiveAlarms().length,
    };
  }

  /**
   * Get connection status
   */
  getConnectionStatus(): ConnectionStatus {
    return (
      this.adapter?.getConnectionStatus() ?? {
        connected: false,
        reconnectAttempts: 0,
      }
    );
  }

  /**
   * Get adapter statistics
   */
  getStatistics(): AdapterStatistics {
    return (
      this.adapter?.getStatistics() ?? {
        readsPerSecond: 0,
        writesPerSecond: 0,
        avgReadLatency: 0,
        errorCount: 0,
        uptime: 0,
      }
    );
  }

  /**
   * Get history store statistics
   */
  async getHistoryStats(): Promise<{
    tagHistoryCount: number;
    alarmHistoryCount: number;
    oldestTimestamp: number | null;
    newestTimestamp: number | null;
  }> {
    return this.historyStore.getStats();
  }

  /**
   * Check if service has critical alarms
   */
  hasCriticalAlarms(): boolean {
    return this.alarmManager.hasCriticalAlarms();
  }
}

// =========================================================================
// Singleton Instance
// =========================================================================

let scadaServiceInstance: SCADAService | null = null;
let initializationPromise: Promise<SCADAService> | null = null;
let lastConnectionConfig: ConnectionConfig | undefined;

/**
 * Get the global SCADA service instance
 */
export function getSCADAService(): SCADAService {
  if (!scadaServiceInstance) {
    scadaServiceInstance = new SCADAService();
  }
  return scadaServiceInstance;
}

/** Read the assembled singleton without creating a service as a query side effect. */
export function peekSCADAService(): SCADAService | null {
  return scadaServiceInstance;
}

/**
 * Initialize and start the SCADA service
 * Returns existing instance if already initialized (true singleton)
 */
export async function initializeSCADA(config?: Partial<SCADAConfig>): Promise<SCADAService> {
  // If initialization is in progress, wait for it
  if (initializationPromise) {
    return initializationPromise;
  }

  // A started service is kept even while its live link is reconnecting:
  // replacing it would orphan the store bridge holding the old instance.
  if (scadaServiceInstance?.isRunning()) {
    return scadaServiceInstance;
  }

  // Start new initialization
  initializationPromise = (async () => {
    try {
      const previousMode = scadaServiceInstance?.getState().mode;
      if (scadaServiceInstance) {
        await scadaServiceInstance.stop();
      }
      const mergedConfig: Partial<SCADAConfig> = {
        ...config,
        mode: config?.mode ?? previousMode,
        connection: config?.connection ?? lastConnectionConfig,
      };
      // Store in local variable to avoid race condition where shutdownSCADA
      // sets scadaServiceInstance = null while we're still initializing
      const service = new SCADAService(mergedConfig);
      scadaServiceInstance = service;
      await service.start();
      return service; // Return local variable, not module-level (may be nulled by shutdown)
    } finally {
      initializationPromise = null;
    }
  })();

  return initializationPromise;
}

/**
 * Shutdown the SCADA service
 */
export async function shutdownSCADA(): Promise<void> {
  const instance = scadaServiceInstance;
  if (!instance) return;
  await instance.stop();
  // A quick off/on toggle may have installed a new service while this stopped.
  if (scadaServiceInstance === instance) scadaServiceInstance = null;
}
