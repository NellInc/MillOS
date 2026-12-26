/**
 * How far each machine's casing stands off its rest this frame, m.
 *
 * Two ways through one small record. `joltX/Y/Z` is what the trouble asks for
 * (B5, `MachineTrouble`); the machines' own frame loop adds it to the working
 * motion and writes back `x/y/z`, the whole of it, so whatever is fixed to a
 * casing (a lamp, a cover, a screen) can ride with it. With B5 off every jolt
 * is exactly 0 and nothing reads the rest.
 */
export interface MachineSway {
  joltX: number;
  joltY: number;
  joltZ: number;
  x: number;
  y: number;
  z: number;
}

const sways = new Map<string, MachineSway>();

/** The machine's own record, made once and kept. */
export function machineSway(id: string): MachineSway {
  let sway = sways.get(id);
  if (!sway) {
    sway = { joltX: 0, joltY: 0, joltZ: 0, x: 0, y: 0, z: 0 };
    sways.set(id, sway);
  }
  return sway;
}

/** The trouble is over, or switched off: every casing back on its own motion. */
export function clearMachineJolts(): void {
  for (const sway of sways.values()) sway.joltX = sway.joltY = sway.joltZ = 0;
}
