/**
 * The straw skep in the farm's kitchen garden and the bug hotel in the school yard, with
 * their bees (art entry G9). A bee's place is worked out from the second alone.
 */
import { SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { chance, smoother, wrap } from '../birds/birdAir';
import { blend, smooth } from '../riverLife/dayPlan';
import type { InsectPose } from './insectMesh';

type Point = readonly [x: number, y: number, z: number];
export interface BeeHome {
  readonly id: 'skep' | 'hotel';
  /** In the world: each way in, and the way it looks, on the level. */
  readonly doors: readonly Point[];
  readonly out: readonly [x: number, z: number];
  readonly bees: number;
  /** Bees that walk by the door, and that hang in the air before it. */
  readonly walkers: number;
  readonly hangers: number;
  /** Length of a bee, and how far it flies before it is out of sight. */
  readonly size: number;
  readonly reach: number;
}

/** Farm metres, off the skep that stands in `FarmArea.tsx`: the arch in its lowest coils and its board. */
export const SKEP = {
  x: -8.95,
  z: 18.55,
  door: 0.535,
  front: 0.3,
  board: 0.5025,
} as const;
/** Its coils of straw (`farm/strawSkep.ts`): how far out, how high and how thick each is. */
export const SKEP_COILS: readonly (readonly [r: number, y: number, thick: number])[] = Array.from(
  { length: 11 },
  (_, i) => {
    const y = SKEP.board + 0.024 + i * 0.039;
    return [0.262 * (1 - ((y - SKEP.board) / 0.45) ** 2.8) ** 0.6, y, 0.024] as const;
  }
);
const strawAt = (y: number): number =>
  SKEP_COILS.reduce((most, [r, at, thick]) => {
    const inside = thick * thick - (y - at) ** 2;
    return inside > 0 ? Math.max(most, r + Math.sqrt(inside)) : most;
  }, 0.2);
/** School metres, off the bug hotel built in `VillageArea.tsx`: its foot, turn and front. */
export const HOTEL = { x: -6.85, z: -6.28, yaw: 0.56, front: 0.186 } as const;
/** The school, in the village. */
const SCHOOL = { x: 22, z: 40, turn: -Math.PI / 2 } as const;

function fromSchool(x: number, y: number, z: number): Point {
  const c = Math.cos(SCHOOL.turn),
    s = Math.sin(SCHOOL.turn);
  return landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [
    SCHOOL.x + x * c + z * s,
    y,
    SCHOOL.z - x * s + z * c,
  ]);
}
const hotelAt = (across: number, y: number, out: number = HOTEL.front): Point =>
  fromSchool(
    HOTEL.x + across * Math.cos(HOTEL.yaw) + out * Math.sin(HOTEL.yaw),
    y,
    HOTEL.z - across * Math.sin(HOTEL.yaw) + out * Math.cos(HOTEL.yaw)
  );
const level = (a: Point, b: Point): readonly [number, number] => {
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return [(b[0] - a[0]) / long, (b[2] - a[2]) / long];
};

const onFarm = (x: number, y: number, z: number): Point =>
  landmarkLocalToWorld(SITE_LAYOUT.landmarks.farm, [x, y, z]);
const skepDoor = onFarm(SKEP.x, SKEP.door, SKEP.z + SKEP.front);

export const BEE_HOMES: readonly BeeHome[] = [
  {
    id: 'skep',
    doors: [skepDoor],
    out: level(skepDoor, onFarm(SKEP.x, SKEP.door, SKEP.z + SKEP.front + 1)),
    bees: 54,
    walkers: 12,
    hangers: 16,
    size: 0.019,
    reach: 7,
  },
  {
    id: 'hotel',
    // The bored bricks, the reeds and the drilled logs.
    doors: [
      ...[-0.16, 0, 0.16].map((x) => hotelAt(x, 0.49)),
      ...[-0.18, -0.09, 0.09, 0.18].map((x, i) => hotelAt(x, i % 2 ? 0.74 : 0.65)),
      hotelAt(-0.15, 0.92),
      hotelAt(0.16, 0.92),
    ],
    out: level(hotelAt(0, 0.6), hotelAt(0, 0.6, HOTEL.front + 1)),
    bees: 18,
    walkers: 0,
    hangers: 5,
    size: 0.021,
    reach: 3.4,
  },
];

const spot = { x: 0, y: 0, z: 0 },
  next = { x: 0, y: 0, z: 0 };
type Spot = typeof spot;

/** A little way off the door, along `out`, to the side and up. */
function off(home: BeeHome, door: Point, along: number, side: number, up: number, to: Spot): void {
  const [ox, oz] = home.out;
  to.x = door[0] + ox * along + oz * side;
  to.y = door[1] + up;
  to.z = door[2] + oz * along - ox * side;
}

/** Out of the door and away, `u` from 0 to 1; the way in is the same kind of line, `u` from 1 to 0. */
function lane(home: BeeHome, door: Point, s: number, u: number, coming: boolean, to: Spot): void {
  const wide = (chance(s, 41) - 0.5) * home.reach * 0.9,
    high = home.reach * (0.2 + 0.22 * chance(s, 42));
  // Leaving, it lifts at once; coming, it drops to the door's height and slows before it.
  const along = coming ? home.reach * u ** 2.1 + 0.04 * u : home.reach * (0.15 * u + 0.85 * u * u);
  off(home, door, along, wide * u ** 1.5, high * u ** (coming ? 1.7 : 1.15), to);
}

/** Bee `i` of a home at `t` seconds. False while it is indoors or away. */
export function beeAt(home: BeeHome, i: number, t: number, out: InsectPose): boolean {
  const s = i * 53 + (home.id === 'skep' ? 1 : 900);
  out.size = home.size * (0.92 + 0.16 * chance(s, 30));
  out.light = 1;
  out.flex = out.roll = 0;
  const blur = 0.18 + 0.34 * Math.sin(t * 113 + s * 7);
  if (i < home.walkers) return walk(home, i, t, s, out);
  if (i < home.walkers + home.hangers) {
    // The young ones learn the place: they hang before the door, face it and swing about.
    const door = home.doors[i % home.doors.length];
    const v = t * (0.55 + 0.4 * chance(s, 31)) + s;
    const near = (0.22 + 0.55 * chance(s, 32)) * (home.id === 'skep' ? 1 : 0.55);
    off(
      home,
      door,
      near + 0.12 * Math.sin(v * 1.7 + s) + 0.03 * Math.sin(v * 7.3),
      (0.3 + 0.3 * near) * Math.sin(v) + 0.05 * Math.sin(v * 5.1 + s),
      0.04 +
        0.6 * near * chance(s, 33) +
        0.09 * Math.sin(v * 2.3 + s * 2) +
        0.02 * Math.sin(v * 8.7),
      spot
    );
    out.x = spot.x;
    out.y = spot.y;
    out.z = spot.z;
    out.yaw = Math.atan2(-home.out[0], -home.out[1]) + 0.5 * Math.sin(v * 1.3);
    out.pitch = 0.16;
    out.roll = 0.25 * Math.cos(v);
    out.sweep = 0;
    out.wing = blur;
    return true;
  }
  const leaves = 2.1,
    comes = 3.3,
    stays = 0.7;
  const every = leaves + comes + stays + 1.2 + 5 * chance(s, 34);
  const n = t / every + chance(s, 35);
  const k = Math.floor(n),
    into = (n - k) * every;
  const trip = s + k * 11;
  const door = home.doors[Math.floor(chance(trip, 36) * home.doors.length)];
  out.wing = blur;
  out.sweep = 0;
  if (into < leaves) {
    const u = into / leaves;
    lane(home, door, trip, u, false, spot);
    lane(home, door, trip, Math.min(1, u + 0.04), false, next);
    out.pitch = 0.3 * (1 - u);
  } else {
    const left = every - stays - into;
    if (left > comes || left < -stays) return false;
    if (left < 0) {
      // Down at the door, and in on foot.
      const u = -left / stays;
      off(home, door, 0.035 * (1 - u), 0, home.id === 'skep' ? -0.028 : 0, spot);
      Object.assign(out, { x: spot.x, y: spot.y, z: spot.z, sweep: 1.2, wing: 0.1, pitch: 0 });
      out.yaw = Math.atan2(-home.out[0], -home.out[1]);
      out.size *= 1 - smooth(u, 0.75, 1);
      return true;
    }
    const u = left / comes;
    lane(home, door, trip + 5, u, true, spot);
    lane(home, door, trip + 5, Math.max(0, u - 0.03), true, next);
    // It casts from side to side before it makes up its mind.
    const cast = 0.09 * smooth(u, 0.02, 0.14) * (1 - smooth(u, 0.3, 0.6)) * Math.sin(left * 7 + s);
    spot.x += home.out[1] * cast;
    spot.z -= home.out[0] * cast;
    spot.y += (home.id === 'skep' ? -0.028 : 0) * (1 - smooth(u, 0, 0.08)) + cast * 0.4;
    out.pitch = 0.25 * (1 - u);
  }
  // A bee that is gone from sight is gone a little before the end of its line.
  out.size *= 1 - smooth(into < leaves ? into / leaves : (every - stays - into) / comes, 0.82, 1);
  out.x = spot.x;
  out.y = spot.y + 0.006 * Math.sin(t * 23 + s);
  out.z = spot.z;
  out.yaw = Math.atan2(next.x - spot.x, next.z - spot.z);
  return true;
}

/** Up and down the board and round the notch, on six feet. */
function walk(home: BeeHome, i: number, t: number, s: number, out: InsectPose): boolean {
  const door = home.doors[0];
  const every = 2.4 + 1.8 * chance(s, 50);
  const n = t / every + chance(s, 51);
  const k = Math.floor(n),
    u = n - k;
  const climbs = i >= home.walkers - 7;
  const goal = (m: number, axis: number) => chance(s + m * 3, axis) - 0.5;
  const e = smoother(u / 0.55);
  const a = blend(goal(k - 1, 52), goal(k, 52), e),
    b = blend(goal(k - 1, 53), goal(k, 53), e);
  const da = goal(k, 52) - goal(k - 1, 52),
    db = goal(k, 53) - goal(k - 1, 53);
  const was = [goal(k - 1, 52) - goal(k - 2, 52), goal(k - 1, 53) - goal(k - 2, 53)];
  const turn = smoother(u / 0.14);
  out.sweep = 1.25;
  out.wing = 0.1;
  const [ox, oz] = home.out;
  if (!climbs) {
    // Two of them stand and fan the air in.
    const fans = i < 2;
    off(home, door, 0.018 + 0.03 * (b + 0.5), a * 0.36, SKEP.board - SKEP.door + 0.0025, spot);
    out.yaw =
      blend(0, 1, 1) * Math.atan2(ox * db * 0.03 + oz * da * 0.36, oz * db * 0.03 - ox * da * 0.36);
    if (fans) {
      off(home, door, 0.03, i ? 0.075 : -0.085, SKEP.board - SKEP.door + 0.003, spot);
      out.yaw = Math.atan2(-ox, -oz) + (i ? 0.25 : -0.3);
      out.pitch = -0.2;
      out.sweep = 0.35;
      out.wing = 0.25 + 0.4 * Math.sin(t * 101 + s);
    } else {
      const before = Math.atan2(
        ox * was[1] * 0.03 + oz * was[0] * 0.36,
        oz * was[1] * 0.03 - ox * was[0] * 0.36
      );
      out.yaw = before + wrap(out.yaw - before) * turn;
      out.pitch = 0;
    }
  } else {
    // On the straw over the door, head first whichever way it goes.
    const angle = a * 1.5 + 1.4 * (chance(s, 54) - 0.5),
      up = 0.13 + 0.16 * b;
    const c = Math.cos(angle),
      d = Math.sin(angle);
    const round = strawAt(SKEP.door + up) + 0.004;
    off(home, door, round * c - SKEP.front, round * d, up, spot);
    // Off straight up, towards the side its angle grows to; its back is to the air.
    const before = Math.atan2(was[0] * 1.5 * round, was[1] * 0.16);
    const way = before + wrap(Math.atan2(da * 1.5 * round, db * 0.16) - before) * turn;
    const side = Math.sin(way) || 1e-6;
    out.pitch = Math.asin(Math.cos(way));
    out.yaw = Math.atan2(side * (oz * c - ox * d), -side * (oz * d + ox * c));
    out.roll = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  }
  out.x = spot.x;
  out.y = spot.y;
  out.z = spot.z;
  return true;
}
