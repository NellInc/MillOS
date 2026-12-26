/**
 * MIST ON THE WATER (art E12): when it lies there, and where.
 *
 * Water keeps the day's warmth and still air above it cools through the night,
 * so from half past four it smokes. The first sun lifts it, thins it and has it
 * gone by half past seven. No mist forms in rain or in a gale, and a closed sky,
 * which keeps the ground warm, leaves only a little.
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { CANAL_LEVELS, CANAL_LOCK, CANAL_LOCK_ON, CANAL_X } from '../../constants/canalLockLayout';
import { artOn } from '../../runtime/artSwitches';
import type { AtmosphereState } from '../../simulation/atmosphere';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { getRiverCenterZ, MILLOS_RIVER_CONFIG } from '../terrain/splatMapGenerator';

const ramp = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface MistNow {
  /** 0 to 1: how much there is. */
  amount: number;
  /** 0 to 1: how far the sun has got with it. It rises, frays and thins. */
  lift: number;
}

/** Outside these hours nobody need ask. */
export const MIST_HOURS = { from: 4.25, to: 7.5 } as const;

export function sampleMist(
  hour: number,
  sky: Pick<AtmosphereState, 'wind' | 'precipitation' | 'cloudCoverage'>,
  out: MistNow
): MistNow {
  const still = 1 - ramp(0.4, 0.75, sky.wind);
  const dry = 1 - ramp(0, 0.15, sky.precipitation);
  const clear = 1 - 0.55 * ramp(0.45, 0.8, sky.cloudCoverage);
  out.amount =
    ramp(MIST_HOURS.from, 5.2, hour) * (1 - ramp(6.5, MIST_HOURS.to, hour)) * still * dry * clear;
  out.lift = ramp(6.1, 7.4, hour);
  return out;
}

/** x, y of the water, z, half width, height, thickness, seed. */
export const MIST_CARD_FIELDS = 7;

const chance = (n: number, salt: number): number => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Where the veils stand, in an order in which the first half is as evenly
 * spread as the whole: the low tier draws only that.
 */
export function layOutMist(): Float32Array {
  // finWater: knee-high drifts that leave the water's outline and lie a little way out
  // over the grass. The old even spread goes when finWater is on for good.
  const low = artOn('finWater');
  const cards: number[][] = [];
  const add = (x: number, y: number, z: number, half: number, height: number, thick: number) => {
    const n = cards.length + 1;
    const size = 0.8 + 0.4 * chance(n, 1);
    cards.push([x, y, z, half * size, height * (0.7 + 0.6 * chance(n, 2)), thick, chance(n, 3)]);
  };
  /** Drifts on round water: strewn, not sown, and one in six or so on the grass beyond it. */
  const strew = (
    [x, y, z]: readonly [number, number, number],
    [rx, rz]: readonly [number, number],
    count: number,
    half: number,
    thick: number
  ) => {
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt((i + 0.5) / count) * 1.13 + (chance(i, 11) - 0.5) * 0.16;
      const a = i * GOLDEN_ANGLE + (chance(i, 12) - 0.5) * 1.3;
      const lawn = r > 0.96;
      add(
        x + Math.cos(a) * r * rx,
        lawn ? SITE_LAYOUT.datum.terrain : y,
        z + Math.sin(a) * r * rz,
        half * (lawn ? 1.25 : 1),
        lawn ? 0.62 : 0.95,
        thick * (lawn ? 0.7 : 1)
      );
    }
  };
  const round = (
    [x, y, z]: readonly [number, number, number],
    [rx, rz]: readonly [number, number],
    count: number,
    half: number,
    height: number,
    thick: number
  ) => {
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt((i + 0.5) / count) * 0.9;
      const a = i * GOLDEN_ANGLE;
      add(x + Math.cos(a) * r * rx, y, z + Math.sin(a) * r * rz, half, height, thick);
    }
  };
  const { x, z, radiusX, radiusZ, waterLevel } = LAKE_BASIN;
  if (low) strew([x, waterLevel, z], [radiusX, radiusZ], 84, 4.6, 0.36);
  else round([x, waterLevel, z], [radiusX, radiusZ], 84, 5.4, 2.1, 0.17);
  for (const pond of SITE_LAYOUT.exteriorFeatures.ponds) {
    const [px, , pz] = pond.position;
    const count = Math.round(pond.radius * 1.7);
    if (low) strew([px, 0.15, pz], [pond.radius, pond.radius], count, 3, 0.34);
    else round([px, 0.15, pz], [pond.radius, pond.radius], count, 3.4, 1.7, 0.18);
  }
  const canal = 64;
  for (let i = 0; i < canal; i++) {
    const at = -112 + (214 * (i + 0.5)) / canal;
    const high = CANAL_LOCK_ON && at > CANAL_LOCK.southMouth;
    const locked = CANAL_LOCK_ON && !high && at > CANAL_LOCK.northNose;
    if (locked) continue;
    const across = (chance(i, 5) - 0.5) * 5;
    add(
      CANAL_X + across,
      high ? CANAL_LEVELS.high : CANAL_LEVELS.low,
      at,
      4.6,
      low ? 1 : 2.1,
      low ? 0.34 : 0.2
    );
  }
  const river = 150;
  const { length, waterLevel: riverLevel } = MILLOS_RIVER_CONFIG;
  for (let i = 0; i < river; i++) {
    const at = ((i + 0.5) / river - 0.5) * (length - 14);
    const across = (chance(i, 6) - 0.5) * 34;
    const middle = getRiverCenterZ(at, MILLOS_RIVER_CONFIG);
    add(at, riverLevel, middle + across, 9.5, low ? 1.9 : 3.6, low ? 0.26 : 0.17);
  }
  const order = cards.map((_, i) => i).sort((a, b) => chance(a, 9) - chance(b, 9));
  return Float32Array.from(order.flatMap((i) => cards[i]));
}
