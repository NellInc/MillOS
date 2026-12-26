import type { TestHand } from '../../workers/flourTest';
import { ENGINE } from './engineLayout';

/**
 * What the engine's two people do (D10), from the train's clock alone: seconds
 * before and after the middle of her stand. The driver keeps a hand on the
 * regulator and an arm on the sill, and looks along the platform until she goes.
 * The stoker fires in rounds: into the coal, round, into the firehole, back.
 * Between rounds he stands on his shovel and looks out.
 *
 * Hands are in each person's own frame: +z ahead of them, +x to their left, y
 * from their soles. No three.js here.
 */
export interface CrewBody {
  left: TestHand;
  right: TestHand;
  lean: number;
  twist: number;
  lookYaw: number;
  lookPitch: number;
}

const ease = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * s * (s * (s * 6 - 15) + 10);
};
const put = (h: TestHand, at: Vec, fingers: Vec, palm: Vec, curl: number) => {
  [h.x, h.y, h.z] = at;
  [h.fx, h.fy, h.fz] = fingers;
  [h.px, h.py, h.pz] = palm;
  h.curl = curl;
};
type Vec = readonly [number, number, number];

/** Where the driver's boots would be, had he a floor there: his seat is what counts. */
export const DRIVER_ROOT = [ENGINE.perch.x, ENGINE.perch.top - 0.46, ENGINE.perch.z] as const;
/** The end of the regulator's handle, in the engine's metres. */
export const REGULATOR_GRIP = [0.6, 2.47, -1.29] as const;

export type TrainPhase = 'hidden' | 'arriving' | 'standing' | 'departing';

/** `at` is seconds from the middle of the stand; `starts` is when she moves off. */
export function sampleDriver(at: number, starts: number, out: CrewBody): CrewBody {
  const [x, y, z] = DRIVER_ROOT;
  // He opens her up as she starts and shuts her off as she comes in.
  const open = ease(at, starts - 0.8, starts + 1.6);
  const [gx, gy, gz] = REGULATOR_GRIP;
  put(
    out.right,
    [gx - x + 0.01, gy - y + 0.035 - 0.05 * open, gz - z - 0.02],
    [-0.35, 0.05, 0.94],
    [0.1, -1, 0.05],
    0.72
  );
  const { half, sill } = ENGINE.cab;
  put(out.left, [half - 0.02 - x, sill + 0.06 - y, 0.3], [0.12, -0.05, 0.99], [0, -1, 0], 0.16);
  // Along the platform while she stands, ahead when she runs, back once as she goes.
  const standing = ease(at, -starts - 3, -starts + 1) * (1 - ease(at, starts - 2.4, starts - 1.2));
  const backwards = ease(at, starts + 2.5, starts + 3.6) * (1 - ease(at, starts + 5, starts + 6.2));
  const idle = Math.sin(at * 0.43) * 0.5 + Math.sin(at * 0.19 + 1) * 0.5;
  out.lookYaw = 0.22 + standing * (0.52 + 0.26 * idle) + backwards * 0.7;
  out.twist = 0.06 + 0.16 * standing + 0.22 * backwards;
  out.lookPitch = 0.05 + 0.1 * standing;
  out.lean = 0.05 + 0.04 * standing;
  return out;
}

export interface ShovelPose {
  /** Middle of the grip, and how it lies: turned about x (down is positive), then y. */
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  /** Coal on the blade, 0 to 1. */
  coal: number;
}
export interface StokerPose {
  /** Which way he stands, radians in the engine's frame. */
  heading: number;
  shovel: ShovelPose;
  /** 0 with the firehole just ajar, 1 with it open for the shovel. */
  fire: number;
}
export const createShovelPose = (): ShovelPose => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0, coal: 0 });
export const createStokerPose = (): StokerPose => ({
  heading: 0,
  shovel: createShovelPose(),
  fire: 0,
});
/** Grip to the tip of the blade, and from the grip to the lower hand. */
export const SHOVEL = { length: 1.25, lowerHand: 0.26, blade: 0.3 } as const;

/** One round of firing, seconds, and when rounds begin, from the middle of the stand. */
export const ROUND = 6;
const ROUNDS_STANDING = [-13, -7] as const;
const ROUNDS_RUNNING = 3;

/** Seconds into the round he is firing, or -1 while he rests. */
export function firingRound(at: number, starts: number): number {
  for (const from of ROUNDS_STANDING) if (at >= from && at < from + ROUND) return at - from;
  const since = at - (starts + 4);
  return since >= 0 && since < ROUND * ROUNDS_RUNNING ? since % ROUND : -1;
}

/** Rows: seconds, heading, shovel x y z, pitch, yaw, lean. He passes smoothly from row to row. */
type Row = readonly [number, number, number, number, number, number, number, number];
const REST: Row = [0, 1.62, -0.05, 1.2, 0.2, 1.25, 0, 0.03];
/** Between rounds he faces the doorway and the platform, so the coal and the fire lie either side. */
const COAL = 2.76;
const HOLE = 0.24;
const FIRING: readonly Row[] = [
  REST,
  [1.1, COAL, -0.2, 1.08, 0.0, 0.92, 0.3, 0.45],
  [1.45, COAL, -0.18, 1.02, 0.16, 0.84, 0.3, 0.7],
  [1.85, COAL, -0.2, 1.05, 0.02, 0.45, 0.3, 0.42],
  [3.1, HOLE, -0.2, 1.02, -0.02, 0.3, 0.3, 0.22],
  [3.5, HOLE, -0.17, 0.99, 0.14, 0.31, 0.28, 0.46],
  [3.8, HOLE, -0.2, 1.03, 0.0, 0.24, 0.3, 0.26],
  [4.9, HOLE + 0.45, -0.18, 1.1, 0.14, 0.85, 0.12, 0.08],
  [ROUND, REST[1], REST[2], REST[3], REST[4], REST[5], REST[6], REST[7]],
];

export function sampleStoker(at: number, starts: number, out: StokerPose, body: CrewBody) {
  const t = firingRound(at, starts);
  let i = 0;
  while (i < FIRING.length - 2 && t >= FIRING[i + 1][0]) i++;
  const [a, b] = t < 0 ? [REST, REST] : [FIRING[i], FIRING[i + 1]];
  const k = t < 0 ? 0 : ease(t, a[0], b[0]);
  const mix = (n: number) => a[n] + (b[n] - a[n]) * k;
  const { shovel } = out;
  // Resting, his weight goes from foot to foot.
  const sway = t < 0 ? Math.sin(at * 0.31) : 0;
  out.heading = mix(1) + sway * 0.05;
  shovel.x = mix(2);
  shovel.y = mix(3);
  shovel.z = mix(4);
  shovel.pitch = mix(5);
  shovel.yaw = mix(6);
  shovel.coal = t < 0 ? 0 : ease(t, 1.3, 1.55) * (1 - ease(t, 3.35, 3.6));
  out.fire = t < 0 ? 0 : ease(t, 2.4, 3.0) * (1 - ease(t, 3.75, 4.5));
  const down = Math.sin(shovel.pitch);
  const along = Math.cos(shovel.pitch);
  const lower = SHOVEL.lowerHand;
  // The right hand closes over the grip; the left carries the shaft from below.
  put(
    body.right,
    [shovel.x, shovel.y + 0.02 * along + 0.03 * down, shovel.z - 0.02],
    [0.5, -0.25, 0.8],
    [0.2, -along - 0.2, -0.7 * down],
    0.82
  );
  const resting = t < 0 ? 1 : 1 - ease(t, 0, 0.8) + ease(t, 5.0, ROUND);
  const m = (p: number, q: number) => p + (q - p) * resting;
  put(
    body.left,
    [
      m(shovel.x + Math.sin(shovel.yaw) * lower + 0.02, shovel.x + 0.03),
      m(shovel.y - down * lower - 0.03 * along, shovel.y + 0.075),
      m(shovel.z + along * lower, shovel.z - 0.01),
    ],
    [m(-0.75, -0.8), m(0.1, -0.1), m(0.6, 0.6)],
    [m(-0.15, -0.1), m(along, -1), m(0.6 * down, -0.15)],
    m(0.8, 0.55)
  );
  body.lean = mix(7);
  // His left shoulder comes round as he takes the shaft.
  body.twist = 0.05 * sway - 0.32 * (1 - resting);
  body.lookYaw = resting * (0.1 + 0.5 * Math.sin(at * 0.27 + 2));
  body.lookPitch = 0.34 * (1 - resting) + 0.04;
  return out;
}
