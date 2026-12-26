// Fiber 9.8 constructs Clock internally before a Canvas can supply any state.
// Keep this bridge scoped to that initializer until Fiber adopts Timer itself.
export const fiberEvents = /[/\\]@react-three[/\\]fiber[/\\]dist[/\\]events-[^/\\]+\.js$/;

// Fiber writes elapsedTime directly during advance() and held-frame playback.
// Timer supplies the intervals, while Fiber retains its writable timeline.
export function createFiberClock({ Timer }: Pick<typeof import('three'), 'Timer'>) {
  const timer = new Timer();
  return {
    autoStart: true,
    running: false,
    elapsedTime: 0,
    startTime: 0,
    oldTime: 0,
    start() {
      this.startTime = this.oldTime = performance.now();
      this.elapsedTime = 0;
      this.running = true;
      timer.reset();
    },
    stop() {
      this.getDelta();
      this.running = this.autoStart = false;
    },
    getElapsedTime() {
      this.getDelta();
      return this.elapsedTime;
    },
    getDelta() {
      if (!this.running) {
        if (this.autoStart) this.start();
        return 0;
      }
      this.oldTime = performance.now();
      const delta = timer.update(this.oldTime).getDelta();
      this.elapsedTime += delta;
      return delta;
    },
  };
}

// Use the same Three namespace as Fiber in both the ESM and Node builds.
export function useFiberTimer(source: string): string {
  return source.replace(
    /clock: new (THREE(?:__namespace)?)\.Clock\(\)/,
    (_, namespace) => `clock: (${createFiberClock.toString()})(${namespace})`
  );
}
