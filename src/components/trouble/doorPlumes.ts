import { plumeSource, type PlumeSource, type PlumeStyle, type Puff } from './plume';

/**
 * WHAT COMES OUT OF AN OPEN DOOR (B5): the smoke that rolls out under its lintel and
 * climbs, and the stock that runs over its lip.
 *
 * Both start in the door's own mouth. Like every plume a puff is a function of the
 * clock alone, so a held plant holds them. In a source `y` is the middle of the mouth
 * and `yaw` the way it faces.
 */
export interface DoorSource extends PlumeSource {
  /** Metres it leans to the side for each metre it climbs: clear of the lamps beside it. */
  leanX: number;
  leanZ: number;
}
export interface PourSource extends PlumeSource {
  /** Metres from the lip down to the heap. */
  drop: number;
}

const SMOULDER: PlumeStyle = {
  puffs: 64,
  life: 12,
  speed: [0, 1.15, 0],
  drag: 0,
  pull: 0,
  size: [0.19, 2.1],
  stretch: 1.04,
  wander: 0.9,
  mouth: 0.21,
  alpha: 0.95,
  fade: 1.45,
  // Bluer than it is to look like: every lamp in the hall is warm, and this is smoke, not dust.
  from: '#45474b',
  to: '#c3c9d1',
};
/** Hot oil and a scorched bearing: dark at the root, thinning to grey as it climbs. */
export const BEARING_SMOKE = SMOULDER;
/** A slipping belt or a burnt winding: paler. */
export const BELT_SMOKE: PlumeStyle = { ...SMOULDER, alpha: 0.88, from: '#75787d', to: '#ccd1d7' };
/** By a silo, out of doors in its own shade: the sun has to shine through it. */
export const YARD_SMOKE: PlumeStyle = { ...BELT_SMOKE, from: '#8b8c8d', to: '#dedfe0', light: 0.8 };

const POUR: PlumeStyle = {
  puffs: 46,
  life: 0.5,
  speed: [0, 0, 0],
  drag: 0,
  pull: 0,
  size: [0.02, 0.034],
  stretch: 3,
  wander: 0.07,
  mouth: 0.17,
  alpha: 0.95,
  fade: 0,
  from: '#cba664',
  to: '#d6b16c',
};
export const POURS = {
  meal: POUR,
  flour: { ...POUR, from: '#e6dfcf', to: '#efe8d8' },
  grain: { ...POUR, size: [0.012, 0.021], from: '#bf913f', to: '#cf9f4c', light: 0.7 },
} as const satisfies Record<string, PlumeStyle>;

export const doorSource = (style: PlumeStyle, seed: number): DoorSource => ({
  ...plumeSource(style, seed),
  leanX: 0,
  leanZ: 0,
  sample: sampleDoorSmoke,
});
export const pourSource = (style: PlumeStyle, seed: number): PourSource => ({
  ...plumeSource(style, seed),
  drop: 0.6,
  sample: samplePour,
});

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
/** A slow, uneven breath, 0 to 1. */
const breath = (t: number) => {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return chance(i, 31) * (1 - u) + chance(i + 1, 31) * u;
};
/** Which puff this is, and how old. */
function turnOf({ style, time, seed, from, to, strength }: PlumeSource, i: number, out: Puff) {
  const beat = time / style.life + i / style.puffs + seed;
  const turn = Math.floor(beat);
  out.age = beat - turn;
  const born = time - out.age * style.life;
  out.alive = born >= from && born <= to && strength > 0;
  out.shape = 0;
  return i + 0.37 + (((turn % 997) + 997) % 997) * 61;
}

/**
 * Smoke out of a door: it rolls out under the lintel, turns up along the casing, and
 * climbs in breaths, each a lump of its own, on a stream that carries its bends with it.
 */
export function sampleDoorSmoke(source: PlumeSource, i: number, out: Puff): Puff {
  const { style, seed, strength } = source;
  const { leanX, leanZ } = source as DoorSource;
  const n = turnOf(source, i, out);
  if (!out.alive) return out;
  const t = out.age * style.life;
  const born = source.time - t + seed * 40;
  const puffed = 0.55 * breath(born * 0.9) + 0.45 * breath(born * 2.3 + 40);
  const c = Math.cos(source.yaw);
  const s = Math.sin(source.yaw);
  const side = (chance(n, 1) - 0.5) * 2 * style.mouth;
  const ahead = 0.04 + 0.36 * (1 - Math.exp(-t * 1.7)) * (0.7 + 0.6 * chance(n, 2));
  // Slow out of the door, then away; and slower again high up, where it has cooled.
  const lift = style.speed[1] * (0.84 + 0.32 * chance(n, 3)) * (0.86 + 0.28 * puffed);
  const h = lift * (t - 0.62 * (1 - Math.exp(-t * 1.6))) * (1 - 0.2 * out.age);
  const bend = 0.03 + 0.1 * h;
  const loose = style.wander * out.age ** 1.2;
  out.x =
    source.x +
    side * c +
    ahead * s +
    leanX * h +
    bend * (Math.sin(born * 0.9) + 0.5 * Math.sin(born * 2.3 + 1)) +
    (chance(n, 5) - 0.5) * 2 * loose;
  out.z =
    source.z -
    side * s +
    ahead * c +
    leanZ * h +
    0.7 * bend * (Math.cos(born * 0.7 + 2) + 0.4 * Math.sin(born * 2.9)) +
    (chance(n, 6) - 0.5) * 2 * loose;
  out.y = source.y + 0.02 + 0.24 * chance(n, 4) + h;
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * out.age ** 0.8) *
    (0.62 + 0.7 * chance(n, 7)) *
    (0.7 + 0.5 * puffed) *
    (0.55 + 0.45 * strength);
  out.alpha =
    style.alpha *
    Math.min(1, out.age / 0.03) *
    (1 - out.age) ** style.fade *
    (0.22 + 0.78 * puffed) *
    (0.35 + 0.65 * strength);
  out.turn = (chance(n, 8) - 0.5) * 2.4 + (chance(n, 9) - 0.5) * 0.6 * t;
  out.shape = Math.floor(chance(n, 10) * 4) % 4;
  // A thick breath is dark and a thin one lets the light through, so it has a front and a back.
  out.shade = (1.24 - 0.4 * puffed) * (0.86 + 0.28 * chance(n, 11));
  return out;
}

/** Loose stock over the lip: every puff a handful that falls as things fall, and scatters. */
export function samplePour(source: PlumeSource, i: number, out: Puff): Puff {
  const { style, strength } = source;
  const { drop } = source as PourSource;
  const n = turnOf(source, i, out);
  if (!out.alive) return out;
  const { age } = out;
  const across = (chance(n, 1) - 0.5) * 2;
  const wide =
    across * style.mouth * (1 - 0.55 * age) + (chance(n, 2) - 0.5) * 2 * style.wander * age;
  const ahead = 0.03 + (0.1 + 0.1 * chance(n, 3)) * age ** 0.6 + 0.04 * (chance(n, 4) - 0.5);
  const c = Math.cos(source.yaw);
  const s = Math.sin(source.yaw);
  out.x = source.x + wide * c + ahead * s;
  out.z = source.z - wide * s + ahead * c;
  out.y = source.y - drop * age * (0.25 + 0.75 * age);
  // Out at the sides it is only a sprinkling.
  const thin = 1 - 0.55 * Math.abs(across);
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * age) * (0.6 + 0.7 * chance(n, 5)) * thin;
  out.alpha = style.alpha * Math.min(1, age / 0.06) * Math.min(1, (1 - age) / 0.06) * strength;
  out.turn = (chance(n, 6) - 0.5) * 1.6;
  out.shape = Math.floor(chance(n, 7) * 4) % 4;
  out.shade = 0.84 + 0.3 * chance(n, 8);
  return out;
}
