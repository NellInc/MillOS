/**
 * One protocol link's poll: read its tags while the link is up; while it is
 * down, mark its tags BAD and reconnect with backoff. Each link is polled on
 * its own, so one protocol's failure never stops the other being read.
 */

import type { TagRegistry, TagValue } from './TagRegistry';

export interface PolledAdapter {
  isConnected(): boolean;
  connect(): Promise<void>;
  readValues(tagIds: string[]): Promise<TagValue[]>;
}

export type Broadcast = (tagId: string, value: unknown, quality: string) => void;

export class LinkPoller {
  private failedConnects = 0;
  private nextConnectAt = 0;
  private lastReadOk = false;
  private timer?: NodeJS.Timeout;
  private cycleId?: symbol;

  constructor(
    readonly protocol: 'opcua' | 'modbus',
    private readonly adapter: PolledAdapter,
    private readonly registry: TagRegistry,
    private readonly broadcast: Broadcast,
    /** First reconnect delay; doubles per failed attempt. */
    private readonly baseDelayMs: number,
    /** Longest wait between reconnect attempts. */
    private readonly maxDelayMs: number,
    private readonly now: () => number = Date.now
  ) {}

  /** Connected, and the last read succeeded. */
  isUp(): boolean {
    return this.adapter.isConnected() && this.lastReadOk;
  }

  start(): void {
    if (this.cycleId) return;
    const id = Symbol();
    this.cycleId = id;
    const cycle = () => {
      const started = this.now();
      void this.poll()
        .catch((error) => {
          this.lastReadOk = false;
          console.error(`[Poll] ${this.protocol} error:`, error);
        })
        .then(() => {
          if (this.cycleId !== id) return;
          const elapsed = this.now() - started;
          this.timer = setTimeout(cycle, Math.max(0, this.baseDelayMs - elapsed));
        });
    };
    cycle();
  }

  stop(): void {
    this.cycleId = undefined;
    clearTimeout(this.timer);
  }

  async poll(): Promise<void> {
    const id = this.cycleId;
    if (!this.adapter.isConnected()) {
      this.lastReadOk = false;
      this.markBad();
      if (this.now() < this.nextConnectAt) return;
      try {
        await this.adapter.connect();
        if (id !== this.cycleId) return;
        this.failedConnects = 0;
        this.nextConnectAt = 0;
        console.log(`[${this.protocol}] Reconnected`);
      } catch (err) {
        this.failedConnects += 1;
        const delay = Math.min(
          this.baseDelayMs * 2 ** Math.min(this.failedConnects - 1, 30),
          this.maxDelayMs
        );
        this.nextConnectAt = this.now() + delay;
        console.error(`[${this.protocol}] Reconnect failed, next try in ${delay} ms:`, err);
        return;
      }
      if (!this.adapter.isConnected()) return;
    }

    const tags = this.registry.getTagsByProtocol(this.protocol);
    try {
      const values = await this.adapter.readValues(tags.map((t) => t.id));
      if (id !== this.cycleId) return;
      // A Modbus timeout is a BAD sample, not a rejected read.
      this.lastReadOk = values.some((value) => value.quality === 'GOOD');
      values.forEach((v) => {
        this.registry.updateValue(v.tagId, v.value, v.quality);
        this.broadcast(v.tagId, v.value, v.quality);
      });
    } catch (err) {
      if (id !== this.cycleId) return;
      this.lastReadOk = false;
      console.error(`[Poll] ${this.protocol} read failed:`, err);
      this.markBad();
    }
  }

  /** Every tag of this link reads BAD; only changes are broadcast. */
  private markBad(): void {
    for (const v of this.registry.markProtocolBad(this.protocol))
      this.broadcast(v.tagId, v.value, v.quality);
  }
}
