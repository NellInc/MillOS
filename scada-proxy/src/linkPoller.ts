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

  async poll(): Promise<void> {
    if (!this.adapter.isConnected()) {
      this.lastReadOk = false;
      this.markBad();
      if (this.now() < this.nextConnectAt) return;
      try {
        await this.adapter.connect();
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
      this.lastReadOk = true;
      values.forEach((v) => {
        this.registry.updateValue(v.tagId, v.value, v.quality);
        this.broadcast(v.tagId, v.value, v.quality);
      });
    } catch (err) {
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
