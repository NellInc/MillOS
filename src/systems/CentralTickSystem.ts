/**
 * CentralTickSystem - Single Source of Truth for All Game Ticks
 *
 * ARCHITECTURE PRINCIPLES:
 * 1. ONE tick loop, not scattered setIntervals
 * 2. Deterministic updates - no Math.random() in hot paths
 * 3. Batched store updates - minimize React re-renders
 * 4. Priority-based execution - critical systems first
 * 5. CPU-efficient - we're CPU bound, not GPU bound
 * 6. LAZY EXECUTION - spread work across frames to avoid spikes
 *
 * USAGE:
 * - Register callbacks with centralTick.register(id, callback, priority)
 * - Unregister with centralTick.unregister(id)
 * - System runs automatically via useFrame in CentralTickProvider
 *
 * LAZY MODE:
 * - Critical callbacks (priority < 10) run immediately
 * - Normal callbacks are queued and processed 1-2 per frame
 * - This spreads CPU load across multiple frames instead of spiking
 *
 * DETERMINISTIC VARIANCE:
 * Instead of Math.random(), use deterministicVariance(seed, time) which
 * produces consistent pseudo-random values based on seed + time.
 */

// Deterministic pseudo-random based on seed - no Math.random()!
// Uses simple hash function for consistent results
export function deterministicVariance(seed: number, time: number, amplitude: number = 1): number {
  if (!Number.isFinite(seed) || !Number.isFinite(time) || !Number.isFinite(amplitude)) return 0;
  const x = Math.sin(seed * 12.9898 + time * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 * amplitude - amplitude; // Returns -amplitude to +amplitude
}

// Deterministic 0-1 value based on seed
export function deterministicValue(seed: number, time: number): number {
  if (!Number.isFinite(seed) || !Number.isFinite(time)) return 0;
  const x = Math.sin(seed * 12.9898 + time * 78.233) * 43758.5453;
  return x - Math.floor(x); // Returns 0 to 1
}

// Generate stable seed from string ID
export function idToSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    const char = id.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash);
}

export interface TickContext {
  deltaSeconds: number; // Real time since last tick
  gameTime: number; // Current game time (0-24)
  gameSpeed: number; // Game speed multiplier
  elapsedTime: number; // Total elapsed real time
  tickCount: number; // Total ticks since start
}

export type TickCallback = (ctx: TickContext) => void;

/**
 * Told how a critical callback is doing: how many running ticks in a row it has
 * failed, with the error, or 0 once it has run clean again.
 */
export type CriticalTickReport = (id: string, failuresInARow: number, error?: unknown) => void;

interface RegisteredCallback {
  id: string;
  callback: TickCallback;
  priority: number; // Lower = runs first
  enabled: boolean;
}

// Tick priorities - lower numbers run first
export const TICK_PRIORITY = {
  CRITICAL: 0, // Time advancement, core game state
  HIGH: 10, // Machine status, production metrics
  NORMAL: 50, // Worker updates, AI decisions
  LOW: 100, // Ambient effects, non-critical updates
  BACKGROUND: 200, // Analytics, history recording
} as const;

const DEFAULT_TICK_INTERVAL = 0.5;
const DEFAULT_LAZY_ITEMS_PER_FRAME = 1;

class CentralTickSystemImpl {
  private callbacks: Map<string, RegisteredCallback> = new Map();
  private sortedCallbacks: RegisteredCallback[] = [];
  private needsSort = false;

  // Timing
  private lastTickTime = 0;
  private tickInterval = DEFAULT_TICK_INTERVAL;
  private tickCount = 0;
  private elapsedTime = 0;
  private rebaseClock = false;

  // State
  private isPaused = false;

  // Batching
  private pendingUpdates: Array<() => void> = [];

  // LAZY EXECUTION - spread non-critical work across frames
  private lazyQueue: Array<{ callback: RegisteredCallback; ctx: TickContext }> = [];
  private lazyItemsPerFrame = DEFAULT_LAZY_ITEMS_PER_FRAME;
  private lazyEnabled = true; // Can disable for testing

  // Failures in a row, per critical callback. A paused tick returns at once, so
  // it neither adds to a count nor clears it.
  private criticalFailures: Map<string, number> = new Map();
  private criticalReport: CriticalTickReport | null = null;

  /**
   * Register a tick callback
   * @param id Unique identifier for this callback
   * @param callback Function to call each tick
   * @param priority Lower = runs first (use TICK_PRIORITY constants)
   */
  register(id: string, callback: TickCallback, priority: number = TICK_PRIORITY.NORMAL): void {
    if (this.callbacks.has(id)) {
      console.warn(`[CentralTick] Callback '${id}' already registered, replacing`);
      this.lazyQueue = this.lazyQueue.filter((item) => item.callback.id !== id);
    }

    this.callbacks.set(id, {
      id,
      callback,
      priority: Number.isFinite(priority) ? priority : TICK_PRIORITY.NORMAL,
      enabled: true,
    });
    this.needsSort = true;
  }

  /**
   * Unregister a tick callback
   */
  unregister(id: string): void {
    this.callbacks.delete(id);
    this.criticalRanClean(id);
    // Purge any already-queued lazy items so an unregistered callback cannot
    // fire one more time from the lazy queue on the next frame.
    this.lazyQueue = this.lazyQueue.filter((q) => q.callback.id !== id);
    this.needsSort = true;
  }

  /**
   * Enable/disable a callback without removing it
   */
  setEnabled(id: string, enabled: boolean): void {
    const cb = this.callbacks.get(id);
    if (cb) {
      cb.enabled = enabled;
      if (!enabled) {
        this.lazyQueue = this.lazyQueue.filter((item) => item.callback.id !== id);
      }
    }
  }

  /**
   * Set tick interval in seconds
   */
  setInterval(seconds: number): void {
    this.tickInterval = Number.isFinite(seconds) ? Math.max(0.1, seconds) : DEFAULT_TICK_INTERVAL;
  }

  /**
   * Pause/resume ticking
   */
  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) this.lazyQueue = [];
  }

  /**
   * Queue a store update to be batched
   * Call this instead of direct store.set() in tick callbacks
   */
  queueUpdate(updateFn: () => void): void {
    this.pendingUpdates.push(updateFn);
  }

  /** The live fault watch guards plant steps that can reach autosave. */
  get guardingPlant(): boolean {
    return this.criticalReport !== null;
  }

  /** The one listener for critical failures; returns its removal. */
  watchCritical(report: CriticalTickReport): () => void {
    this.criticalReport = report;
    return () => {
      if (this.criticalReport === report) this.criticalReport = null;
    };
  }

  private criticalFailed(id: string, error: unknown): void {
    const failures = (this.criticalFailures.get(id) ?? 0) + 1;
    this.criticalFailures.set(id, failures);
    this.criticalReport?.(id, failures, error);
  }

  private criticalRanClean(id: string): void {
    if (this.criticalFailures.delete(id)) this.criticalReport?.(id, 0);
  }

  /**
   * Enable/disable lazy execution
   */
  setLazyEnabled(enabled: boolean): void {
    this.lazyEnabled = enabled;
    if (!enabled) this.lazyQueue = [];
  }

  /**
   * Set how many lazy callbacks to process per frame
   */
  setLazyItemsPerFrame(count: number): void {
    this.lazyItemsPerFrame = Number.isFinite(count)
      ? Math.max(1, Math.floor(count))
      : DEFAULT_LAZY_ITEMS_PER_FRAME;
  }

  /**
   * Main tick function - called from useFrame
   * @param currentTime Current elapsed time from Three.js clock
   * @param gameTime Current game time from store
   * @param gameSpeed Current game speed from store
   * @returns true if a tick was executed
   */
  tick(currentTime: number, gameTime: number, gameSpeed: number): boolean {
    if (
      this.isPaused ||
      !Number.isFinite(currentTime) ||
      !Number.isFinite(gameTime) ||
      !Number.isFinite(gameSpeed)
    ) {
      return false;
    }

    // Check if enough time has passed
    if (this.rebaseClock) {
      this.lastTickTime = currentTime;
      this.rebaseClock = false;
      return false;
    }
    const deltaTime = currentTime - this.lastTickTime;
    if (deltaTime < this.tickInterval) {
      return false;
    }

    // Advance by exactly one interval to keep phase: resetting to currentTime
    // dropped each tick's frame overshoot and ran the whole simulation clock
    // ~1-3% slow. A long gap (hidden tab, hitch) resyncs rather than bursting
    // catch-up ticks.
    this.lastTickTime =
      deltaTime < this.tickInterval * 2 ? this.lastTickTime + this.tickInterval : currentTime;
    this.tickCount++;
    this.elapsedTime = currentTime;

    // Sort callbacks if needed
    if (this.needsSort) {
      this.sortedCallbacks = Array.from(this.callbacks.values()).sort(
        (a, b) => a.priority - b.priority
      );
      this.needsSort = false;
    }

    // Build context
    const ctx: TickContext = {
      deltaSeconds: this.tickInterval, // Use interval, not actual delta (for consistency)
      gameTime,
      gameSpeed,
      elapsedTime: this.elapsedTime,
      tickCount: this.tickCount,
    };

    // Execute callbacks based on priority
    // CRITICAL (< 10): Run immediately - these are essential for game state
    // Others: Queue for lazy execution if enabled
    for (const registered of this.sortedCallbacks) {
      if (!registered.enabled) continue;

      if (registered.priority < TICK_PRIORITY.HIGH || !this.lazyEnabled) {
        // Run critical callbacks immediately
        const critical = registered.priority < TICK_PRIORITY.HIGH;
        try {
          registered.callback(ctx);
          if (critical && gameSpeed > 0) this.criticalRanClean(registered.id);
        } catch (error) {
          console.error(`[CentralTick] Error in callback '${registered.id}':`, error);
          if (critical && this.guardingPlant && registered.id === 'unified-game-tick') {
            // Consume this wall-clock slot, but keep the committed tick count
            // and do not run dependent callbacks for a rejected plant step.
            this.tickCount--;
            this.pendingUpdates.length = 0;
            this.criticalFailed(registered.id, error);
            return false;
          }
          if (critical) this.criticalFailed(registered.id, error);
        }
      } else {
        // Keep only the freshest pending context for each callback. If rendering
        // cannot drain as fast as ticks arrive, historical work is stale rather
        // than valuable and must not grow without bound.
        const pending = this.lazyQueue.find((item) => item.callback.id === registered.id);
        if (pending) {
          pending.callback = registered;
          pending.ctx = ctx;
        } else {
          this.lazyQueue.push({ callback: registered, ctx });
        }
      }
    }

    // Flush batched updates from immediate callbacks
    this.flushPendingUpdates();

    return true;
  }

  /**
   * Process lazy queue - call this every frame from useFrame
   * Processes a few queued callbacks per frame to spread CPU load
   */
  processLazyQueue(): void {
    if (this.isPaused || this.lazyQueue.length === 0) return;

    // Process up to lazyItemsPerFrame callbacks
    const toProcess = Math.min(this.lazyItemsPerFrame, this.lazyQueue.length);

    for (let i = 0; i < toProcess; i++) {
      const item = this.lazyQueue.shift();
      if (!item) break;
      const current = this.callbacks.get(item.callback.id);
      if (current !== item.callback || !current.enabled) continue;

      try {
        item.callback.callback(item.ctx);
      } catch (error) {
        console.error(`[CentralTick] Error in lazy callback '${item.callback.id}':`, error);
      }
    }

    // Flush any batched updates from lazy callbacks
    this.flushPendingUpdates();
  }

  /**
   * Get lazy queue length for debugging
   */
  getLazyQueueLength(): number {
    return this.lazyQueue.length;
  }

  /**
   * Flush pending batched updates
   */
  private flushPendingUpdates(): void {
    if (this.pendingUpdates.length === 0) return;

    const updates = this.pendingUpdates;
    this.pendingUpdates = [];
    for (const update of updates) {
      try {
        update();
      } catch (error) {
        console.error('[CentralTick] Error in batched update:', error);
      }
    }
  }

  /**
   * Get current tick stats for debugging
   */
  getStats() {
    return {
      callbackCount: this.callbacks.size,
      tickCount: this.tickCount,
      tickInterval: this.tickInterval,
      elapsedTime: this.elapsedTime,
      isPaused: this.isPaused,
      lazyQueueLength: this.lazyQueue.length,
      lazyEnabled: this.lazyEnabled,
      lazyItemsPerFrame: this.lazyItemsPerFrame,
      callbacks: Array.from(this.callbacks.keys()),
    };
  }

  captureClock() {
    return { tickCount: this.tickCount, tickInterval: this.tickInterval };
  }

  /** Rewind phase without unregistering the live assembly or replaying queued writes. */
  restoreClock(state: ReturnType<CentralTickSystemImpl['captureClock']>): void {
    this.tickCount = Number.isFinite(state.tickCount)
      ? Math.max(0, Math.floor(state.tickCount))
      : 0;
    this.tickInterval = Number.isFinite(state.tickInterval)
      ? Math.max(0.1, state.tickInterval)
      : DEFAULT_TICK_INTERVAL;
    this.pendingUpdates = [];
    this.lazyQueue = [];
    this.rebaseClock = true;
  }

  /**
   * Reset the system (for testing)
   */
  reset(): void {
    this.callbacks.clear();
    for (const id of [...this.criticalFailures.keys()]) this.criticalRanClean(id);
    this.sortedCallbacks = [];
    this.needsSort = false;
    this.lastTickTime = 0;
    this.tickCount = 0;
    this.elapsedTime = 0;
    this.rebaseClock = false;
    this.pendingUpdates = [];
    this.lazyQueue = [];
    this.tickInterval = DEFAULT_TICK_INTERVAL;
    this.isPaused = false;
    this.lazyItemsPerFrame = DEFAULT_LAZY_ITEMS_PER_FRAME;
    this.lazyEnabled = true;
  }
}

// Singleton instance
export const centralTick = new CentralTickSystemImpl();

// Export type for the instance
export type CentralTickSystem = typeof centralTick;
