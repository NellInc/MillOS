import { sampleAmbientSequence } from './ambientWorld';
import { FARM_STEP, HEN_RAMP, henRampHeight, type Farm } from './farmDay';

/**
 * Five chicks with one of the hens (art entry G7). They run after her in short
 * dashes, scratch and peck about her feet, and go up the ramp behind her at
 * dusk. Pure, like the farm's day.
 */
export interface Chick {
  readonly seed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 upright, 1 beak on the ground. */
  peck: number;
  /** Gait angle; it moves only with the ground covered. */
  phase: number;
  speed: number;
  hidden: boolean;
  goal: { x: number; z: number };
  wait: number;
  plan: number;
}
export const CHICKS = 5;
/** The hen they belong to. */
export const BROODY = 1;
const DASH = 0.8;
const CYCLE = 0.055;

export const createChicks = (): Chick[] =>
  Array.from({ length: CHICKS }, (_, n) => ({
    seed: 1200 + n * 11,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    peck: 0,
    phase: n,
    speed: 0,
    hidden: false,
    goal: { x: 0, z: 0 },
    wait: 0,
    plan: 0,
  }));

/** Somewhere about her feet, behind her while she walks. */
function aim(c: Chick, hen: { x: number; z: number; yaw: number }, n: number, walking: boolean) {
  const turn = walking
    ? hen.yaw + Math.PI + (n - 2) * 0.35
    : hen.yaw + (n + 0.8 * sampleAmbientSequence(c.seed, c.plan * 2)) * ((Math.PI * 2) / CHICKS);
  const far = walking ? 0.2 + n * 0.05 : 0.2 + 0.26 * sampleAmbientSequence(c.seed, c.plan * 2 + 1);
  c.goal.x = hen.x + Math.sin(turn) * far;
  c.goal.z = hen.z + Math.cos(turn) * far;
}

export function settleChicks(farm: Farm, chicks: readonly Chick[]): void {
  const hen = farm.herds.hen[BROODY];
  chicks.forEach((c, n) => {
    aim(c, hen, n, false);
    c.x = c.goal.x;
    c.z = c.goal.z;
    c.y = 0;
    c.yaw = sampleAmbientSequence(c.seed, 5) * Math.PI * 2;
    c.peck = c.speed = 0;
    c.wait = 0.4 + n * 0.5;
    c.hidden = hen.hidden;
  });
}

function live(farm: Farm, chicks: readonly Chick[], dt: number) {
  const hen = farm.herds.hen[BROODY];
  const ramp = hen.why === 'in' || hen.why === 'out';
  chicks.forEach((c, n) => {
    if (c.hidden) {
      // Out behind her, one after another, once she is down the ramp.
      if (hen.hidden || (ramp && hen.x < HEN_RAMP.sill + 0.25 + n * 0.16)) return;
      c.hidden = false;
      c.x = HEN_RAMP.dark + 0.1;
      c.z = HEN_RAMP.z + (n % 2 ? 0.05 : -0.05);
      c.yaw = Math.PI / 2;
    }
    const inside = c.x < HEN_RAMP.foot + 0.05;
    const homeward = hen.hidden || (hen.why === 'in' && hen.going);
    c.wait -= dt;
    if (homeward || inside) {
      // In single file on the boards.
      c.goal.x = homeward ? HEN_RAMP.dark - 0.05 : HEN_RAMP.foot + 0.4;
      c.goal.z = HEN_RAMP.z + (n % 2 ? 0.05 : -0.05);
      if (homeward && !inside && Math.abs(c.z - HEN_RAMP.z) > 0.12) c.goal.x = HEN_RAMP.foot + 0.2;
      if (homeward && !hen.hidden && c.x < hen.x + 0.16 + n * 0.09) c.goal.x = c.x;
    } else if (hen.speed > 0.04 || c.wait <= 0 || Math.hypot(hen.x - c.x, hen.z - c.z) > 0.6) {
      if (c.wait <= 0) {
        c.plan += 1;
        c.wait = 0.8 + 2.6 * sampleAmbientSequence(c.seed, c.plan * 2 + 1);
      }
      aim(c, hen, n, hen.speed > 0.04);
    }
    let dx = c.goal.x - c.x,
      dz = c.goal.z - c.z;
    const far = Math.hypot(dx, dz);
    // They keep out from under her, and off each other.
    if (!inside && !homeward) {
      for (let k = -1; k < chicks.length; k += 1) {
        const o = k < 0 ? hen : chicks[k];
        if (o === c || o.hidden) continue;
        const ax = c.x - o.x,
          az = c.z - o.z,
          gap = Math.hypot(ax, az),
          room = o === hen ? 0.16 : 0.075;
        if (gap < room && gap > 1e-6) {
          dx += (ax / gap) * (room - gap) * 4;
          dz += (az / gap) * (room - gap) * 4;
        }
      }
    }
    const pull = Math.hypot(dx, dz);
    const want = pull < 0.035 ? 0 : Math.min(DASH, 0.12 + pull * 2.6);
    c.speed += (want - c.speed) * (1 - Math.exp(-dt * 14));
    if (want === 0 && c.speed < 0.02) c.speed = 0;
    if (pull > 0.035) {
      const turn = Math.atan2(dx, dz) - c.yaw;
      c.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 16));
      const go = Math.min(pull, c.speed * dt);
      c.x += (dx / pull) * go;
      c.z += (dz / pull) * go;
      c.phase += (go / CYCLE) * Math.PI * 2;
    }
    c.y = c.x < HEN_RAMP.foot + 0.24 ? henRampHeight(c.x) : 0;
    if (homeward && c.x < HEN_RAMP.sill - 0.3) c.hidden = true;
    const beat = Math.sin(farm.time * 7 + c.seed) + 0.6 * Math.sin(farm.time * 2.3 + c.seed * 2);
    const down = c.speed < 0.05 && far < 0.1 && beat > 0.35 ? 1 : 0;
    c.peck += (down - c.peck) * (1 - Math.exp(-dt * 18));
  });
}

export function stepChicks(farm: Farm, chicks: readonly Chick[], steps: number): void {
  for (let s = 0; s < steps; s += 1) live(farm, chicks, FARM_STEP);
}
