/**
 * Modbus TCP Adapter for SCADA Proxy
 *
 * Connects to Modbus TCP devices to read/write register data.
 * Uses modbus-serial for Modbus communication.
 */

import ModbusRTU from 'modbus-serial';

interface TagValue {
  tagId: string;
  value: unknown;
  quality: string;
  timestamp: number;
}

interface ConnectionStatus {
  connected: boolean;
  host?: string;
  port?: number;
  lastError?: string;
  reconnectAttempts: number;
}

interface ModbusTagConfig {
  tagId: string;
  slaveId: number;
  registerType: 'holding' | 'input' | 'coil' | 'discrete';
  address: number;
  count: number;
  dataType: 'FLOAT32' | 'INT16' | 'INT32' | 'BOOL';
  byteSwap?: boolean;
  wordSwap?: boolean;
}

export class ModbusAdapter {
  private host: string;
  private port: number;
  private client: ModbusRTU;
  private connected = false;
  private reconnectAttempts = 0;
  private lastError?: string;

  // Map tagId to Modbus configuration
  private tagConfigMap = new Map<string, ModbusTagConfig>();

  // Per-slave transport circuit breaker (avoids N * 5000ms sequential timeouts)
  private slaveCircuitOpenUntil = new Map<number, number>();
  private readonly circuitCooldownMs = 5000;
  private readonly coalesceReads: boolean;
  private readonly maxRegisterBatchSpan = 125;
  private readonly maxBitBatchSpan = 2000;
  private readonly maxBatchGap = 16;

  // Reusable 4-byte conversion scratch buffer
  private readonly float32Buf = new ArrayBuffer(4);
  private readonly float32View = new DataView(this.float32Buf);

  private attempted = false;

  constructor(host: string, port: number = 502, options?: { coalesceReads?: boolean }) {
    this.host = host;
    this.port = port;
    this.coalesceReads = options?.coalesceReads ?? false;
    this.client = this.createClient();
  }

  private createClient(): ModbusRTU {
    return new ModbusRTU();
  }

  /**
   * Connect to Modbus TCP device
   */
  async connect(): Promise<void> {
    // `connected` stays true after the device closes the socket; the open
    // socket is the truth, so a dropped link can connect again.
    if (this.isConnected()) return;
    this.connected = false;

    if (this.attempted) {
      // Reconnect on a fresh client rather than reopen a closed one.
      try {
        this.client.close(() => undefined);
      } catch {
        // already closed
      }
      this.client = this.createClient();
    }
    this.attempted = true;

    try {
      await this.client.connectTCP(this.host, { port: this.port });
      this.client.setTimeout(5000);
      this.connected = true;
      this.reconnectAttempts = 0;
      this.lastError = undefined;
      this.slaveCircuitOpenUntil.clear();

      console.log(`[ModbusAdapter] Connected to ${this.host}:${this.port}`);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.reconnectAttempts++;
      throw err;
    }
  }

  /**
   * Disconnect from Modbus device
   */
  async disconnect(): Promise<void> {
    if (this.client) {
      this.client.close(() => {
        console.log('[ModbusAdapter] Disconnected');
      });
    }
    this.connected = false;
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected && this.client.isOpen;
  }

  /**
   * Get connection status
   */
  getStatus(): ConnectionStatus {
    return {
      connected: this.connected,
      host: this.host,
      port: this.port,
      lastError: this.lastError,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  /**
   * Register tag configuration
   */
  registerTag(config: ModbusTagConfig): void {
    this.tagConfigMap.set(config.tagId, config);
  }

  /**
   * Read values for multiple tags. Preserves per-tag wire reads by default to
   * satisfy strict per-register device/contract expectations, with per-slave
   * transport circuit breaking; set `{ coalesceReads: true }` or call
   * `readValuesCoalesced()` to merge contiguous/bounded-gap registers into bulk
   * Modbus reads (up to 125 regs / 2000 coils) with automatic 0x02 fallback.
   */
  async readValues(tagIds: string[]): Promise<TagValue[]> {
    if (this.coalesceReads) {
      return this.readValuesCoalesced(tagIds);
    }

    const results: TagValue[] = [];
    for (const tagId of tagIds) {
      const config = this.tagConfigMap.get(tagId) ?? this.parseTagId(tagId);
      if (!config) {
        results.push({
          tagId,
          value: 0,
          quality: 'BAD',
          timestamp: Date.now()
        });
        continue;
      }

      const now = Date.now();
      const openUntil = this.slaveCircuitOpenUntil.get(config.slaveId) ?? 0;
      if (openUntil > now) {
        results.push({
          tagId: config.tagId,
          value: 0,
          quality: 'BAD',
          timestamp: now
        });
        continue;
      }

      const value = await this.readTag(config);
      results.push(value);
      if (value.quality === 'GOOD') {
        this.slaveCircuitOpenUntil.delete(config.slaveId);
      } else if (!this.client.isOpen) {
        this.slaveCircuitOpenUntil.set(config.slaveId, Date.now() + this.circuitCooldownMs);
      }
    }

    return results;
  }

  /**
   * Bulk-coalesced read across contiguous/bounded-gap addresses per
   * (slaveId, registerType), falling back to individual reads on device-level
   * exceptions (e.g. Modbus 0x02 Illegal Data Address).
   */
  async readValuesCoalesced(tagIds: string[]): Promise<TagValue[]> {
    const results: TagValue[] = new Array(tagIds.length);
    interface ResolvedEntry {
      index: number;
      config: ModbusTagConfig;
      span: number;
    }
    const groups = new Map<string, ResolvedEntry[]>();

    for (let i = 0; i < tagIds.length; i++) {
      const tagId = tagIds[i];
      const config = this.tagConfigMap.get(tagId) ?? this.parseTagId(tagId);
      if (!config) {
        results[i] = {
          tagId,
          value: 0,
          quality: 'BAD',
          timestamp: Date.now()
        };
        continue;
      }
      const span =
        config.registerType === 'coil' || config.registerType === 'discrete'
          ? 1
          : Math.max(1, config.count);
      const key = `${config.slaveId}:${config.registerType}`;
      let group = groups.get(key);
      if (!group) {
        group = [];
        groups.set(key, group);
      }
      group.push({ index: i, config, span });
    }

    for (const entries of groups.values()) {
      const slaveId = entries[0].config.slaveId;
      const registerType = entries[0].config.registerType;
      const now = Date.now();
      const openUntil = this.slaveCircuitOpenUntil.get(slaveId) ?? 0;
      if (openUntil > now) {
        for (const entry of entries) {
          results[entry.index] = {
            tagId: entry.config.tagId,
            value: 0,
            quality: 'BAD',
            timestamp: now
          };
        }
        continue;
      }

      entries.sort((a, b) => a.config.address - b.config.address);
      const isBit = registerType === 'coil' || registerType === 'discrete';
      const maxSpan = isBit ? this.maxBitBatchSpan : this.maxRegisterBatchSpan;

      // Build coalesced contiguous/bounded-gap batches respecting Modbus PDU limits
      const batches: { start: number; end: number; items: ResolvedEntry[] }[] = [];
      for (const entry of entries) {
        const entryStart = entry.config.address;
        const entryEnd = entryStart + entry.span;
        const current = batches[batches.length - 1];
        if (
          current &&
          entryStart - current.end <= this.maxBatchGap &&
          Math.max(current.end, entryEnd) - current.start <= maxSpan
        ) {
          current.end = Math.max(current.end, entryEnd);
          current.items.push(entry);
        } else {
          batches.push({ start: entryStart, end: entryEnd, items: [entry] });
        }
      }

      let slaveTripped = false;
      for (const batch of batches) {
        if (slaveTripped) {
          const ts = Date.now();
          for (const item of batch.items) {
            results[item.index] = {
              tagId: item.config.tagId,
              value: 0,
              quality: 'BAD',
              timestamp: ts
            };
          }
          continue;
        }

        if (batch.items.length === 1) {
          const item = batch.items[0];
          const val = await this.readTag(item.config);
          results[item.index] = val;
          if (val.quality === 'BAD' && !this.client.isOpen) {
            this.slaveCircuitOpenUntil.set(slaveId, Date.now() + this.circuitCooldownMs);
            slaveTripped = true;
          }
          continue;
        }

        try {
          this.client.setID(slaveId);
          const count = batch.end - batch.start;
          const ts = Date.now();
          if (registerType === 'holding' || registerType === 'input') {
            const resp =
              registerType === 'holding'
                ? await this.client.readHoldingRegisters(batch.start, count)
                : await this.client.readInputRegisters(batch.start, count);
            const rawAll = Array.from(resp.data);
            this.slaveCircuitOpenUntil.delete(slaveId);
            for (const item of batch.items) {
              const offset = item.config.address - batch.start;
              const slice = rawAll.slice(offset, offset + item.span);
              results[item.index] = {
                tagId: item.config.tagId,
                value: this.convertValue(slice, item.config),
                quality: 'GOOD',
                timestamp: ts
              };
            }
          } else {
            const resp =
              registerType === 'coil'
                ? await this.client.readCoils(batch.start, count)
                : await this.client.readDiscreteInputs(batch.start, count);
            this.slaveCircuitOpenUntil.delete(slaveId);
            for (const item of batch.items) {
              const offset = item.config.address - batch.start;
              results[item.index] = {
                tagId: item.config.tagId,
                value: resp.data[offset],
                quality: 'GOOD',
                timestamp: ts
              };
            }
          }
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : String(err);
          if (this.isTransportError(err)) {
            console.error(
              `[ModbusAdapter] Transport failure for slave ${slaveId} (${registerType} ${batch.start}+${batch.end - batch.start}):`,
              err
            );
            this.slaveCircuitOpenUntil.set(slaveId, Date.now() + this.circuitCooldownMs);
            slaveTripped = true;
            const ts = Date.now();
            for (const item of batch.items) {
              results[item.index] = {
                tagId: item.config.tagId,
                value: 0,
                quality: 'BAD',
                timestamp: ts
              };
            }
          } else {
            // Device-level exception (e.g. Modbus 0x02 Illegal Data Address across a gap):
            // fall back cleanly to individual reads so valid tags still succeed.
            for (const item of batch.items) {
              results[item.index] = await this.readTag(item.config);
            }
          }
        }
      }
    }

    return results;
  }

  private isTransportError(err: unknown): boolean {
    if (!this.client.isOpen) return true;
    if (!err || typeof err !== 'object') return false;
    const e = err as { errno?: string; code?: string; modbusCode?: number; message?: string };
    // Modbus protocol exception codes (1..11) are device-level, not transport disconnects.
    if (typeof e.modbusCode === 'number') return false;
    const code = e.errno || e.code || '';
    if (
      code === 'ETIMEDOUT' ||
      code === 'ECONNRESET' ||
      code === 'ECONNREFUSED' ||
      code === 'EPIPE' ||
      code === 'EHOSTUNREACH'
    ) {
      return true;
    }
    const msg = e.message || '';
    return /Timed out|Port Not Open|Connection closed/i.test(msg);
  }

  /**
   * Read a single tag
   */
  private async readTag(config: ModbusTagConfig): Promise<TagValue> {
    try {
      this.client.setID(config.slaveId);

      let rawData: number[];

      switch (config.registerType) {
        case 'holding': {
          const holdingResult = await this.client.readHoldingRegisters(
            config.address,
            config.count
          );
          rawData = Array.from(holdingResult.data);
          break;
        }

        case 'input': {
          const inputResult = await this.client.readInputRegisters(
            config.address,
            config.count
          );
          rawData = Array.from(inputResult.data);
          break;
        }

        case 'coil': {
          const coilResult = await this.client.readCoils(config.address, 1);
          return {
            tagId: config.tagId,
            value: coilResult.data[0],
            quality: 'GOOD',
            timestamp: Date.now()
          };
        }

        case 'discrete': {
          const discreteResult = await this.client.readDiscreteInputs(
            config.address,
            1
          );
          return {
            tagId: config.tagId,
            value: discreteResult.data[0],
            quality: 'GOOD',
            timestamp: Date.now()
          };
        }

        default:
          throw new Error(`Unknown register type: ${config.registerType}`);
      }

      const value = this.convertValue(rawData, config);

      return {
        tagId: config.tagId,
        value,
        quality: 'GOOD',
        timestamp: Date.now()
      };
    } catch (err) {
      console.error(`[ModbusAdapter] Read error for ${config.tagId}:`, err);
      this.lastError = err instanceof Error ? err.message : String(err);

      return {
        tagId: config.tagId,
        value: 0,
        quality: 'BAD',
        timestamp: Date.now()
      };
    }
  }

  /**
   * Write value to a tag
   */
  async writeValue(tagId: string, value: unknown): Promise<boolean> {
    const config = this.tagConfigMap.get(tagId);
    if (!config) {
      console.warn(`[ModbusAdapter] Unknown tag: ${tagId}`);
      return false;
    }

    try {
      this.client.setID(config.slaveId);

      switch (config.registerType) {
        case 'holding': {
          const registers = this.valueToRegisters(value, config);
          if (registers.length === 1) {
            await this.client.writeRegister(config.address, registers[0]);
          } else {
            await this.client.writeRegisters(config.address, registers);
          }
          break;
        }

        case 'coil':
          await this.client.writeCoil(config.address, Boolean(value));
          break;

        default:
          console.warn(`[ModbusAdapter] Cannot write to ${config.registerType} registers`);
          return false;
      }

      return true;
    } catch (err) {
      console.error(`[ModbusAdapter] Write error for ${tagId}:`, err);
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  /**
   * Convert raw register data to typed value
   */
  private convertValue(rawData: number[], config: ModbusTagConfig): number {
    let data = [...rawData];

    // Apply word swap if needed
    if (config.wordSwap && data.length >= 2) {
      data = [data[1], data[0], ...data.slice(2)];
    }

    switch (config.dataType) {
      case 'INT16':
        return this.toInt16(data[0]);

      case 'INT32':
        if (data.length >= 2) {
          return this.toInt32(data[0], data[1]);
        }
        return data[0];

      case 'FLOAT32':
        if (data.length >= 2) {
          return this.toFloat32(data[0], data[1], config.byteSwap);
        }
        return data[0];

      case 'BOOL':
        return data[0] !== 0 ? 1 : 0;

      default:
        return data[0];
    }
  }

  /**
   * Convert value to Modbus registers
   */
  private valueToRegisters(value: unknown, config: ModbusTagConfig): number[] {
    const numValue = Number(value);

    switch (config.dataType) {
      case 'INT16':
        return [numValue & 0xFFFF];

      case 'INT32':
        return [(numValue >> 16) & 0xFFFF, numValue & 0xFFFF];

      case 'FLOAT32':
        return this.float32ToRegisters(numValue, config.byteSwap);

      case 'BOOL':
        return [numValue !== 0 ? 1 : 0];

      default:
        return [numValue & 0xFFFF];
    }
  }

  /**
   * Parse tag ID to infer configuration
   */
  private parseTagId(tagId: string): ModbusTagConfig | null {
    // Try to extract info from tag ID pattern
    // Example: SILO_ALPHA.LT001.PV -> holding register, slave 1
    const match = tagId.match(/^(\w+)\.(\w+)\.PV$/);
    if (!match) return null;

    return {
      tagId,
      slaveId: 1,
      registerType: 'holding',
      address: 0,
      count: 2,
      dataType: 'FLOAT32'
    };
  }

  /**
   * Convert 16-bit register to signed int
   */
  private toInt16(value: number): number {
    return value > 32767 ? value - 65536 : value;
  }

  /**
   * Convert two 16-bit registers to signed 32-bit int
   */
  private toInt32(high: number, low: number): number {
    const value = (high << 16) | low;
    return value > 2147483647 ? value - 4294967296 : value;
  }

  /**
   * Convert two 16-bit registers to 32-bit float
   */
  private toFloat32(high: number, low: number, byteSwap = false): number {
    if (byteSwap) {
      this.float32View.setUint16(0, low, false);
      this.float32View.setUint16(2, high, false);
    } else {
      this.float32View.setUint16(0, high, false);
      this.float32View.setUint16(2, low, false);
    }

    return this.float32View.getFloat32(0, false);
  }

  /**
   * Convert 32-bit float to two 16-bit registers
   */
  private float32ToRegisters(value: number, byteSwap = false): number[] {
    this.float32View.setFloat32(0, value, false);

    const high = this.float32View.getUint16(0, false);
    const low = this.float32View.getUint16(2, false);

    return byteSwap ? [low, high] : [high, low];
  }
}
