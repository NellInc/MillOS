/**
 * WHAT FLIES OVER ON A RARE DAY (art E18): the balloon's way at dawn and the skeins of
 * geese. Plain numbers from the hour, so pause, rewind and a jump show the same sky.
 */

/** Standard seconds in an hour of the plant's day. */
const SECONDS = 120;
const TAU = Math.PI * 2;
const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Down the wind that brings the valley its weather (`FRONT.from` in weatherCalendar.ts). */
export const DOWNWIND = [0.97, 0.243] as const;

export const BALLOON = {
  from: 5.3,
  until: 8.4,
  /** Metres a second, and where it stands off the mill as it passes: beyond the hall, in full view of the valley. */
  speed: 2.6,
  passes: [0, -100],
  /** Metres before the mill at which it is first there. */
  start: -480,
  /** The burner is lit this long in every round. */
  round: 11.5,
  burns: 2.6,
} as const;

export interface BalloonPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 to 1: how much flame there is. */
  flame: number;
}
export const createBalloonPose = (): BalloonPose => ({ x: 0, y: 0, z: 0, yaw: 0, flame: 0 });

/** Where the balloon is at an hour; false while there is none. `y` is the basket's floor. */
export function balloonAt(hour: number, out: BalloonPose): boolean {
  if (!(hour >= BALLOON.from && hour < BALLOON.until)) return false;
  const t = (hour - BALLOON.from) * SECONDS;
  const along = BALLOON.start + BALLOON.speed * t;
  out.x = BALLOON.passes[0] + DOWNWIND[0] * along;
  out.z = BALLOON.passes[1] + DOWNWIND[1] * along;
  // Low over the village, up over the mill's roofs, and away.
  out.y = 25 + 13 * smooth(-420, -20, along) + 34 * smooth(60, 460, along);
  // It climbs a little after each burn and sinks a little before the next.
  out.y += 1.1 * Math.sin((t / BALLOON.round) * TAU - 1.9);
  out.yaw = 0.35 + t * 0.011;
  const into = t % BALLOON.round;
  const lit = smooth(0, 0.18, into) * (1 - smooth(BALLOON.burns - 0.3, BALLOON.burns, into));
  // A flame is never quite steady, but it does not flash.
  out.flame = lit * (0.92 + 0.08 * Math.sin(into * 9.1));
  return true;
}

/** Toward the sun at noon: `sampleCelestial` has it at (0.27, 0.74), site x and z. */
export const SOUTH = [0.343, 0.939] as const;
export interface Skein {
  /** The hour its leader passes abreast of the mill. */
  readonly hour: number;
  /** Metres east of the mill's middle on the way over, and how high. */
  readonly east: number;
  readonly height: number;
  /** Birds down each arm behind the leader. */
  readonly arms: readonly [number, number];
}
/** One in the morning, and then the evening's, each bigger than a player expects. */
export const SKEINS: readonly Skein[] = [
  { hour: 7.35, east: -96, height: 52, arms: [6, 9] },
  { hour: 16.6, east: -186, height: 40, arms: [9, 12] },
  { hour: 17.15, east: 22, height: 58, arms: [8, 6] },
  { hour: 17.6, east: -84, height: 50, arms: [13, 10] },
];
export const GEESE = {
  speed: 15.5,
  /** Metres either side of the mill over which they are drawn. */
  reach: 520,
  /** Behind and out from the bird in front, metres. */
  behind: 2.1,
  out: 1.6,
  beats: 3.4,
} as const;
export const birdsIn = ({ arms }: Skein): number => 1 + arms[0] + arms[1];
export const MOST_GEESE = Math.max(...SKEINS.map(birdsIn));

/** Seconds since a skein's leader was abreast of the mill, or null while it is out of the picture. */
export function skeinSecond({ hour: at }: Skein, hour: number): number | null {
  const t = (hour - at) * SECONDS;
  return Math.abs(t) * GEESE.speed < GEESE.reach ? t : null;
}

export interface GoosePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  /** Radians the wing is raised, and how far its tip bends after it, -1 to 1. */
  wing: number;
  tip: number;
}
export const createGoosePose = (): GoosePose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  roll: 0,
  wing: 0,
  tip: 0,
});
const chance = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** One bird of a skein: 0 leads, then down the left arm, then down the right one. */
export function gooseAt(skein: Skein, bird: number, t: number, out: GoosePose): GoosePose {
  const [sx, sz] = SOUTH;
  const left = skein.arms[0];
  const place = bird === 0 ? 0 : bird <= left ? bird : bird - left;
  const side = bird === 0 ? 0 : bird <= left ? 1 : -1;
  // Nobody keeps station exactly: each slides about its place, slower than a wingbeat.
  const own = chance(bird, skein.hour);
  const sway = (rate: number, salt: number) => Math.sin(t * rate + chance(bird, salt) * TAU);
  // The arms are never a ruler's line, nor both at one angle.
  const bow = 0.5 * Math.sin(place * 0.55 + skein.east);
  const back = place * GEESE.behind * (side > 0 ? 1 : 0.86) + 0.45 * sway(0.31, 3) + bow;
  const across = side * place * GEESE.out + 0.4 * sway(0.23, 5) + side * 0.6 * bow;
  // The whole skein swings a little as it goes.
  const swing = 9 * Math.sin(t * 0.055 + skein.hour);
  const turning = (9 * 0.055 * Math.cos(t * 0.055 + skein.hour)) / GEESE.speed;
  const along = GEESE.speed * t - back;
  // `across` is to the left of the way they go.
  out.x = skein.east + sx * along + (across + swing) * sz;
  out.z = sz * along - (across + swing) * sx;
  out.y = skein.height + 0.35 * sway(0.4, 7) - 0.05 * place + 1.4 * Math.sin(t * 0.09 + 1);
  out.yaw = Math.atan2(sx, sz) + turning;
  out.roll = -turning * 1.6 + 0.05 * sway(0.7, 9);
  const beat = t * GEESE.beats * (0.96 + 0.08 * own) * TAU + place * 0.75 + own * 2;
  // Down hard, up easily.
  out.wing = 0.1 + 0.46 * Math.sin(beat + 0.32 * Math.sin(beat));
  out.tip = -0.62 * Math.cos(beat);
  return out;
}
