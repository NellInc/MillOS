import { plumeSource, type PlumeSource, type PlumeStyle, type Puff } from '../trouble/plume';

/**
 * The little cloud a sack breathes out as it is filled (B4). Like every plume it is a
 * pure function of its clock: `since` seconds after the breath, puff `i` is in one
 * place, so a held picture holds it and two pictures of one moment are the same.
 */
export const FILLING_PUFF: PlumeStyle = {
  puffs: 11,
  life: 0.95,
  speed: [0, 0, 0],
  drag: 0,
  pull: 0,
  size: [0.05, 0.17],
  stretch: 0.92,
  wander: 0,
  mouth: 0.09,
  alpha: 0.5,
  fade: 0.8,
  from: '#f6f0e3',
  to: '#efe8d9',
};

export interface BreathSource extends PlumeSource {
  /** Seconds since the breath began, and which breath it is. */
  since: number;
  round: number;
  /** Where the hood draws it in. */
  toX: number;
  toY: number;
  toZ: number;
}

export const sackBreath = (seed: number, style: PlumeStyle = FILLING_PUFF): BreathSource => ({
  ...plumeSource(style, seed),
  since: 1e4,
  round: 0,
  toX: 0,
  toY: 0,
  toZ: 0,
});

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Out of the mouth all round, then back in under the hood. Allocates nothing. */
export function sampleBreath(plume: PlumeSource, i: number, out: Puff): Puff {
  const source = plume as BreathSource;
  const { style } = source;
  const n = i + 0.37 + (source.round % 997) * 31 + source.seed;
  const born = 0.3 * chance(n, 1) ** 1.6;
  const life = style.life * (0.62 + 0.38 * chance(n, 2));
  const age = (source.since - born) / life;
  out.alive = age > 0 && age < 1 && source.strength > 0;
  if (!out.alive) return out;
  // Evenly round the mouth, never quite.
  const angle = ((i + 0.7 * chance(n, 3)) / style.puffs) * Math.PI * 2;
  const burst = 1 - (1 - Math.min(1, age / 0.5)) ** 2;
  const reach = style.mouth + (0.1 + 0.13 * chance(n, 4)) * burst;
  const drawn = smooth((age - 0.36) / 0.64);
  const x = source.x + Math.sin(angle) * reach;
  const z = source.z + Math.cos(angle) * reach;
  const y = source.y + (0.02 + 0.1 * chance(n, 5)) * burst;
  out.x = x + (source.toX + Math.sin(angle) * 0.1 - x) * drawn;
  out.y = y + (source.toY - y) * drawn;
  out.z = z + (source.toZ + Math.cos(angle) * 0.1 - z) * drawn;
  const bloom = Math.sin(Math.PI * Math.min(1, age * 0.62 + 0.08));
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * bloom) * (0.75 + 0.5 * chance(n, 6));
  out.alpha = style.alpha * Math.min(1, age / 0.12) * (1 - age) ** style.fade * source.strength;
  out.age = age;
  out.turn = (chance(n, 7) - 0.5) * 2 + age * (chance(n, 8) - 0.5);
  out.shape = Math.floor(chance(n, 9) * 4) % 4;
  return out;
}
