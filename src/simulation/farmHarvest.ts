// A miniature farm calendar, in plant hours. Each two-hour circuit closes at
// 01:15, 03:15, ... . The last quarter hour is the return and new growth.
// Field progress describes area only. Only a real receipt can carry mass.
export const HARVEST_LANES = [-11.925, -8.925, -5.925, -2.925, 3.075, 6.075, 9.075, 12.075];
export const HALF_CROP = 7.5;
export const FIELD_CENTRE_Z = -0.4;
export const KNIFE_Z = 1.65;
const RUN = 9.6;
const RADIUS = 1.5;
const LAST = HARVEST_LANES.length - 1;
const BEND = Math.PI * RADIUS;
const stride = 2 * RUN + BEND;
export const HARVEST_CIRCUIT = HARVEST_LANES.length * stride + 24;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// The named farm delivers one wheat load per finished cut through the
// existing truck schedule. The source travels with a deferred intake card.
export const MILLBROOK_PREFIX = 'Millbrook Farm · H';
export function harvestSource(
  clock: { day: number; hour: number } | undefined
): string | undefined {
  if (!clock) return;
  const { completedCycle } = sampleFarmHarvest(clock.day * 24 + clock.hour);
  if (!Number.isSafeInteger(completedCycle) || completedCycle < 0) return;
  return MILLBROOK_PREFIX + String(completedCycle + 1).padStart(5, '0');
}

export function createHarvestSample() {
  return {
    pass: 1,
    passes: HARVEST_LANES.length,
    cutting: false,
    returning: false,
    fraction: 0,
    completedCycle: 0,
    completedAt: 0,
    growth: 1,
    x: 0,
    z: 0,
    yaw: 0,
    distance: 0,
  };
}

/** Pass unwrapped hours for a unique completion id, or the hour of day for
 * pose alone. Reuse out on the render path. No integration or event backlog. */
export function sampleFarmHarvest(gameTime: number, out = createHarvestSample()) {
  out.completedCycle = Math.floor((gameTime - 1.25) / 2);
  out.completedAt = out.completedCycle * 2 + 1.25;
  // In seconds at pace 30: eight 21s runs, seven 6s turns, 30s returning.
  const t = (gameTime - out.completedAt) * 120 - 30;
  const returning = t < 0;
  out.returning = returning;
  const lane = returning ? LAST : Math.min(LAST, Math.floor(t / 27));
  const time = returning ? 21 + t + 30 : t - lane * 27;
  const sign = lane % 2 ? -1 : 1;
  const start = HARVEST_LANES[lane];
  const run = clamp(time / 21) * 2 * RUN;
  const front = run - RUN + KNIFE_Z;
  out.pass = lane + 1;
  out.cutting = Math.abs(front) < HALF_CROP;
  out.fraction = (lane + clamp((front + HALF_CROP) / (2 * HALF_CROP))) / out.passes;
  const growth = returning ? clamp((t + 27) / 26) : 0;
  out.growth = growth * growth * (3 - 2 * growth);

  // Two quarter circles with a tangent between them, including the extra
  // width of the scarecrow refuge and the full headland on the way home.
  const dx = HARVEST_LANES[(lane + 1) % out.passes] - start;
  const side = returning ? -1 : 1;
  const straight = Math.abs(dx) - 2 * RADIUS;
  const travel = clamp((time - 21) / (returning ? 30 : 6)) * (BEND + straight);
  const across = Math.min(straight, Math.max(0, travel - BEND / 2));
  const angle = (travel - across) / RADIUS;
  out.x = start + side * (across + RADIUS * (1 - Math.cos(angle)));
  out.z = FIELD_CENTRE_Z + sign * (run - RUN + RADIUS * Math.sin(angle));
  out.yaw = (sign < 0 ? Math.PI : 0) + sign * side * angle;
  out.distance = lane * stride + (lane >= 4 ? 3 : 0) + run + travel;
  return out;
}
