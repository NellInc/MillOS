import type { AtmosphereWeather } from './atmosphere';

export interface WanderBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface AnimalWanderPlan {
  readonly x: number;
  readonly z: number;
  readonly idleSeconds: number;
}

const UINT32_RANGE = 0x1_0000_0000;

/** Stable pseudo-random sample for authored ambient motion and replay capture. */
export function sampleAmbientSequence(seed: number, step: number): number {
  let value = (Math.imul(seed + 1, 0x45d9f3b) ^ Math.imul(step + 1, 0x119de1f3)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0;
  return ((value ^ (value >>> 16)) >>> 0) / UINT32_RANGE;
}

/** One deterministic target and rest interval for a farm animal. */
export function createAnimalWanderPlan(
  seed: number,
  step: number,
  bounds: WanderBounds
): AnimalWanderPlan {
  return {
    x: bounds.minX + sampleAmbientSequence(seed, step * 3) * (bounds.maxX - bounds.minX),
    z: bounds.minZ + sampleAmbientSequence(seed, step * 3 + 1) * (bounds.maxZ - bounds.minZ),
    idleSeconds: 2 + sampleAmbientSequence(seed, step * 3 + 2) * 4,
  };
}

/**
 * Animals remain present in poor weather and at night, while roaming less.
 * This keeps the farm alive without making livestock ignore the shared world.
 */
export function getAnimalActivityMultiplier(weather: AtmosphereWeather, hour: number): number {
  const normalizedHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const smooth = (value: number) => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  // Continuous morning/evening ramps remove the old6/8/19/21 speed steps.
  // Working if adjacent minutes have no jump, with the old noon/night limits.
  const daylightActivity =
    0.25 + 0.75 * smooth((normalizedHour - 6) / 2) * (1 - smooth((normalizedHour - 19) / 2));
  const weatherActivity = weather === 'storm' ? 0.2 : weather === 'rain' ? 0.55 : 1;
  return daylightActivity * weatherActivity;
}

/** Windmill speed in radians per second, driven by the canonical atmosphere wind scalar. */
export function getWindmillAngularSpeed(wind: number): number {
  // The ordinary 0.2 breeze drives the authored mill at 0.5 rad/s (about 5 RPM).
  // Working if calm still stops it, response is smooth, and storms stay <= 1.3 rad/s.
  const strength = Number.isFinite(wind) ? Math.max(0, Math.min(1, wind)) : 0;
  return (1.3 * strength) / (0.4 + 0.6 * strength);
}

/** Local water height within a culvert, from dry-weather trickle to storm discharge. */
export function getCulvertWaterHeight(
  radius: number,
  wetness: number,
  precipitation: number
): number {
  const safeRadius = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  const safeWetness = Number.isFinite(wetness) ? wetness : 0;
  const safePrecipitation = Number.isFinite(precipitation) ? precipitation : 0;
  const response = Math.max(0, Math.min(1, safeWetness * 0.55 + safePrecipitation * 0.45));
  return -safeRadius * (0.52 - response * 0.34);
}
