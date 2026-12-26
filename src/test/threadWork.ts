/**
 * Milliseconds this thread has worked so far. A test that limits what something costs reads
 * this and not a clock: on a crowded machine a clock counts the waiting too. An old Node
 * without it falls back on the clock.
 */
export function threadWorkMs(): number {
  const own = process.threadCpuUsage?.();
  return own ? (own.user + own.system) / 1000 : performance.now();
}
