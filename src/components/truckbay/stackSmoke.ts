/**
 * Smoke from a lorry's exhaust as it pulls away (art entry D4).
 *
 * Each puff is born at its mouth, keeps its place in the world as the lorry
 * drives out from under it, rises, spreads and thins. `stepStackSmoke` writes them
 * in the lorry's own metres, ready to draw: x, y, z and how dense, 1 to 0. A
 * lorry standing, coasting or slowing makes none. No chance in it and no clock of
 * its own: it is told how many plant seconds have gone by.
 */
import { LORRY_STACKS } from './lorryCabShape';
import type { TruckAnimState } from './useTruckPhysics';

export const STACK_SMOKE = {
  count: 46,
  /** Seconds a puff lasts, and between puffs with the pedal down. */
  life: 2.6,
  every: 0.06,
  /** Metres it is blown up out of the pipe, over the trailer behind, and its climb after that. */
  blown: 1.35,
  rise: 0.5,
} as const;

export interface StackSmoke {
  /** World x and z, height of birth, age, and which side it drifts to; age < 0 is unused. */
  readonly puffs: Float32Array;
  next: number;
  due: number;
  effort: number;
  speed: number;
  alive: boolean;
}

export const createStackSmoke = (): StackSmoke => ({
  puffs: new Float32Array(STACK_SMOKE.count * 5).fill(-1),
  next: 0,
  due: 0,
  effort: 0,
  speed: 0,
  alive: false,
});

type Lorry = Pick<TruckAnimState, 'x' | 'z' | 'rotation' | 'speed' | 'active'>;

/** Moves the smoke on. False when there is none and nothing had to be written. */
export function stepStackSmoke(
  smoke: StackSmoke,
  lorry: Lorry,
  seconds: number,
  out: Float32Array
): boolean {
  const { count, life, every, blown, rise } = STACK_SMOKE;
  const sin = Math.sin(lorry.rotation);
  const cos = Math.cos(lorry.rotation);
  if (seconds > 0) {
    const pull = (Math.abs(lorry.speed) - Math.abs(smoke.speed)) / seconds;
    smoke.speed = lorry.speed;
    // Hard pulls from low speed smoke most.
    const wanted =
      lorry.active && pull > 0.12 && pull < 6
        ? Math.min(1, pull / 0.9) * (1 - 0.55 * Math.min(1, Math.abs(lorry.speed) / 9))
        : 0;
    smoke.effort += (wanted - smoke.effort) * Math.min(1, seconds * 5);
    smoke.due -= seconds;
    if (smoke.effort > 0.12 && smoke.due <= 0) {
      smoke.due = every;
      for (const [x, y, z] of LORRY_STACKS) {
        const i = smoke.next * 5;
        smoke.next = (smoke.next + 1) % count;
        smoke.puffs[i] = lorry.x + x * cos + z * sin;
        smoke.puffs[i + 1] = lorry.z - x * sin + z * cos;
        smoke.puffs[i + 2] = y;
        // A weak pull gives a puff that is already part gone.
        smoke.puffs[i + 3] = life * 0.22 * (1 - smoke.effort);
        smoke.puffs[i + 4] = ((smoke.next * 0.618) % 1) - 0.5;
      }
    }
  }
  let any = false;
  for (let n = 0; n < count; n += 1) {
    const i = n * 5;
    let age = smoke.puffs[i + 3];
    if (age >= 0) {
      age += seconds;
      smoke.puffs[i + 3] = age > life ? -1 : age;
    }
    const at = n * 4;
    if (age < 0 || age > life) {
      out[at + 3] = 0;
      continue;
    }
    any = true;
    const t = age / life;
    const drift = smoke.puffs[i + 4];
    const dx = smoke.puffs[i] + (0.35 + drift * 0.5) * age - lorry.x;
    const dz = smoke.puffs[i + 1] + drift * 0.3 * age - lorry.z;
    out[at] = dx * cos - dz * sin;
    out[at + 1] = smoke.puffs[i + 2] + blown * (1 - Math.exp(-3.2 * age)) + rise * age;
    out[at + 2] = dx * sin + dz * cos;
    out[at + 3] = 1 - t;
  }
  const write = any || smoke.alive;
  smoke.alive = any;
  return write;
}
