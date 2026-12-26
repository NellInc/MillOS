/**
 * THE WAY IN, SHOWN BY SOMEBODY (art entry C16): where the mill's welcomer
 * waits, the line they walk ahead of a newcomer from the gate to the first mill,
 * and where they stand afterwards. Plan data in world metres: no three, no React.
 *
 * It keeps to the ways people already have, level all along, so a newcomer on
 * wheels can follow every metre of it (`welcomeWay.test.ts`).
 */
export type Spot = readonly [x: number, z: number];
/** Towards a place: a body's yaw, 0 along +z. */
export const yawTo = (from: Spot, to: Spot) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/** On the brick path just outside the front gate, in sight of the coach stop and the road. */
export const WAIT: Spot = [32.15, 90.35];
/** Where a first walk begins: down the path from them, near enough to see a face. */
export const ARRIVAL: Spot = [33.2, 94.85];
/** Inside the front door, by the edge of the leaf they keep open: in sight from the path. */
export const DOOR_STAND: Spot = [37.87, 48.68];
/** The free edge of that leaf when it stands open, and how high a hand takes it. */
export const LEAF_EDGE = { x: 37.99, y: 1.2, z: 49.34 } as const;
/** Through the door, for telling who is in and who is not. */
export const DOORWAY = { x: 37, z: 50.3 } as const;
/** Beside the walk's end at the first mill, clear of its front. */
export const MILL_STAND: Spot = [-20.9, 35.1];
/** What they show there: the first mill's rolls, at the height of its glass. */
export const FIRST_MILL = { x: -24, y: 1.25, z: 31.4 } as const;
/** Their own place once somebody knows the way: on the bricks before the door. */
export const HOME: Spot = [34.9, 53.2];
export const HOME_YAW = Math.atan2(0.45, 1);

/** The body keeps right of the middle, so that somebody quicker can walk past. */
const OUTSIDE: readonly Spot[] = [
  WAIT,
  [31.35, 88.2],
  [31.2, 82.2],
  [37.3, 76.1],
  [37.35, 53.6],
  // The doorway leaves a body a hand's breadth either side: straight through its middle.
  [37, 52.7],
  [37, 48.5],
  DOOR_STAND,
];
/** Along the dock wall, beside the forklift's lane (z 42) and never in it. */
const BY_THE_WALL = 43.35;
const INSIDE: readonly Spot[] = [
  DOOR_STAND,
  [37.3, 45.4],
  [35.4, BY_THE_WALL],
  [-19, BY_THE_WALL],
  [-21.4, 41.4],
  MILL_STAND,
];
const BACK: readonly Spot[] = [
  ...INSIDE.slice(1).reverse(),
  [37, 48.4],
  [37, 52.4],
  [36.2, 53.6],
  HOME,
];

/** Metres between two points of a line: people change pace over three or four of them. */
export const STRIDE_OF_LINE = 0.4;
/** How far from a corner the line leaves its leg, metres. */
const BEND = 1.6;

export interface Line {
  readonly points: readonly Spot[];
  /** Metres from the start to each point. */
  readonly at: Float64Array;
  readonly length: number;
}

/** Corners rounded, then points about `STRIDE_OF_LINE` apart. */
export function lineThrough(corners: readonly Spot[]): Line {
  const fine: Spot[] = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [x, z] = corners[i];
    const away = ([tx, tz]: Spot) => Math.hypot(tx - x, tz - z) || 1;
    const bend = Math.min(BEND, away(corners[i - 1]) * 0.46, away(corners[i + 1]) * 0.46);
    const near = ([tx, tz]: Spot): Spot => {
      const reach = bend / away([tx, tz]);
      return [x + (tx - x) * reach, z + (tz - z) * reach];
    };
    const [a, b] = [near(corners[i - 1]), near(corners[i + 1])];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const s = 1 - t;
      fine.push([
        s * s * a[0] + 2 * s * t * x + t * t * b[0],
        s * s * a[1] + 2 * s * t * z + t * t * b[1],
      ]);
    }
  }
  fine.push(corners[corners.length - 1]);
  let whole = 0;
  for (let i = 1; i < fine.length; i++)
    whole += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
  const count = Math.max(1, Math.round(whole / STRIDE_OF_LINE));
  const step = whole / count;
  const points: Spot[] = [fine[0]];
  let passed = 0;
  for (let i = 1; i < fine.length; i++) {
    const [ax, az] = fine[i - 1];
    const [bx, bz] = fine[i];
    const long = Math.hypot(bx - ax, bz - az);
    while (points.length < count && points.length * step <= passed + long) {
      const t = (points.length * step - passed) / long;
      points.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
    passed += long;
  }
  points.push(fine[fine.length - 1]);
  const at = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++)
    at[i] =
      at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return { points, at, length: at[at.length - 1] };
}

const CORNERS = { outside: OUTSIDE, inside: INSIDE, back: BACK };
const drawn: Partial<Record<keyof typeof CORNERS, Line>> = {};
/** Worked out when somebody first walks one: this file loads whether or not they are there. */
const line = (name: keyof typeof CORNERS) => (drawn[name] ??= lineThrough(CORNERS[name]));
export const LINES = {
  get outside() {
    return line('outside');
  },
  get inside() {
    return line('inside');
  },
  get back() {
    return line('back');
  },
};

export interface OnLine {
  /** Metres along, and metres to the side. */
  metres: number;
  aside: number;
}
/** Where on a line somebody is who stands at (x, z). Reuses `out`. */
export function placeOnLine({ points, at }: Line, x: number, z: number, out: OnLine): OnLine {
  out.aside = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const ex = points[i][0] - ax;
    const ez = points[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    const away = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (away >= out.aside) continue;
    out.aside = away;
    out.metres = at[i - 1] + (at[i] - at[i - 1]) * t;
  }
  return out;
}

/** A forklift's middle and the way it faces. */
export interface Lift {
  x: number;
  z: number;
  dirX?: number;
  dirZ?: number;
}
/** How near a forklift's middle a body may be while it turns with a pallet out in front. */
const SWEEP = 3;
/** It turns on the spot at both ends of its lane: the collection point and the dock. */
const TURNS_AT = [-16, 0] as const;
/**
 * Would the next steps from (x, z) end in this forklift, or where it may swing?
 * Never for steps that lead away from it, so nobody stops beside one.
 * `settled`: it has stood a while, at work with its forks.
 */
export function liftInTheWay(x: number, z: number, yaw: number, lift: Lift, settled: boolean) {
  const { dirX = 0, dirZ = 1 } = lift;
  const now = Math.hypot(x - lift.x, z - lift.z);
  if (now > 7) return false;
  const swings =
    !settled &&
    (Math.abs(dirZ) > 0.25 ||
      Math.abs(lift.x - TURNS_AT[0]) < 2 ||
      Math.abs(lift.x - TURNS_AT[1]) < 2);
  for (let reach = 0.7; reach < 2.4; reach += 0.8) {
    const dx = x + Math.sin(yaw) * reach - lift.x;
    const dz = z + Math.cos(yaw) * reach - lift.z;
    const away = Math.hypot(dx, dz);
    if (away >= now) continue;
    if (swings && away < SWEEP) return true;
    const ahead = dx * dirX + dz * dirZ;
    if (Math.abs(dx * dirZ - dz * dirX) < 1 && ahead > -1.8 && ahead < 2.8) return true;
  }
  return false;
}

/** Where they are now, for what opens or makes room for people. Written by the body each frame. */
export const welcomerNow = { here: false, x: 0, z: 0 };
