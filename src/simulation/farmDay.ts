import { artOn } from '../runtime/artSwitches';
import { creatureForageWeight, creaturePerchLook } from './creatureMotion';
import {
  getAnimalActivityMultiplier,
  sampleAmbientSequence,
  type WanderBounds,
} from './ambientWorld';

/**
 * A real day on the farm.
 *
 * Every animal wants something that depends on the hour and the weather: grass
 * by day, the henhouse at dusk, a lie-down at night, the field shelter in rain.
 * It walks there on its own feet at one speed whatever the hour, minds its
 * neighbours, and looks up, steps aside or runs when somebody comes near.
 *
 * Pure: metres and seconds in the farm's own frame, chance from
 * `sampleAmbientSequence`, time only from the seconds it is given, so a held
 * game holds every animal in the middle of its step. `settleFarm` puts each
 * animal straight where the hour would have it, for a first look, a jump in
 * time or a player who asks for no motion.
 */

export type FarmKind = 'hen' | 'cow' | 'pig' | 'sheep' | 'horse';
export type FarmWeather = Parameters<typeof getAnimalActivityMultiplier>[0];

/** Metres of ground in one full round of the feet, for an animal of scale 1. */
export const FARM_GAIT = {
  hen: { cycle: 0.09, run: 0.2 },
  cow: { cycle: 0.55, run: 0.77 },
  pig: { cycle: 0.18, run: 0.3 },
  sheep: { cycle: 0.3, run: 0.52 },
  horse: { cycle: 0.95, run: 1.3 },
} as const;

interface Habits {
  /** Metres a second, walking and hurrying. The same at noon, at night and in a storm. */
  walk: number;
  run: number;
  /** Seconds to reach a walk, and turning in radians a second. */
  start: number;
  turn: number;
  /** A body is two circles: how far each stands from the middle, and its radius. */
  half: number;
  girth: number;
  /** How near somebody comes before it looks up, and before it moves off, and how far it goes. */
  notice: number;
  shy: number;
  bolt: number;
  /** Seconds in one place by day, and how far it strolls. */
  dwell: readonly [number, number];
  stroll: readonly [number, number];
  /** How quickly the head turns, and goes down or up. */
  glance: number;
  dip: number;
  bounds: WanderBounds;
}

/** Two metres either side of the pop-hole ramp are the hens' own. */
export const HEN_YARD: WanderBounds = { minX: 14.4, maxX: 18.5, minZ: -8.5, maxZ: -1.5 };
export const COW_PADDOCK: WanderBounds = { minX: -3.8, maxX: 13.8, minZ: 10.6, maxZ: 19.4 };
export const PIG_PEN: WanderBounds = { minX: -14, maxX: -10, minZ: -7, maxZ: -3 };
export const SHEEP_GRASS: WanderBounds = { minX: 11.3, maxX: 15.7, minZ: 1.5, maxZ: 7.4 };

/** ART G7: along the hitching rail, with a clear yard before him and a metre to the bales. */
export const HORSE_STAND: Spot = [8.6, -1.05, 0.06];

const HABITS: Record<FarmKind, Habits> = {
  hen: {
    walk: 0.24,
    run: 0.95,
    start: 0.12,
    turn: 6,
    half: 0,
    girth: 0.2,
    notice: 4.5,
    shy: 2.3,
    bolt: 1.9,
    dwell: [3, 9],
    stroll: [0.5, 2.4],
    glance: 16,
    dip: 16,
    bounds: HEN_YARD,
  },
  cow: {
    walk: 0.5,
    run: 0.85,
    start: 0.7,
    turn: 0.8,
    half: 0.5,
    girth: 0.42,
    notice: 9,
    shy: 2.2,
    bolt: 2.6,
    dwell: [16, 42],
    stroll: [1.6, 5],
    glance: 3,
    dip: 2.2,
    bounds: COW_PADDOCK,
  },
  pig: {
    walk: 0.34,
    run: 0.95,
    start: 0.3,
    turn: 1.8,
    half: 0.24,
    girth: 0.28,
    notice: 5,
    shy: 1.9,
    bolt: 1.9,
    dwell: [8, 22],
    stroll: [0.8, 2.6],
    glance: 5,
    dip: 4,
    bounds: PIG_PEN,
  },
  sheep: {
    walk: 0.42,
    run: 1.35,
    start: 0.3,
    turn: 2,
    half: 0.22,
    girth: 0.3,
    notice: 7,
    shy: 3,
    bolt: 3,
    dwell: [12, 34],
    stroll: [0.8, 2.8],
    glance: 5,
    dip: 3,
    bounds: SHEEP_GRASS,
  },
  horse: {
    walk: 0,
    run: 0,
    start: 1,
    turn: 0,
    half: 0.6,
    girth: 0.4,
    notice: 9,
    shy: 0,
    bolt: 0,
    dwell: [20, 40],
    stroll: [0, 0],
    glance: 2.6,
    dip: 1.6,
    // He stays at his stand. ART G7: the old one goes when G7 is on for good.
    bounds: artOn('G7')
      ? { minX: HORSE_STAND[0], maxX: HORSE_STAND[0], minZ: HORSE_STAND[1], maxZ: HORSE_STAND[1] }
      : { minX: 8, maxX: 8, minZ: -1, maxZ: -1 },
  },
};
export const farmHabits = (kind: FarmKind): Readonly<Habits> => HABITS[kind];

type Spot = readonly [x: number, z: number, yaw: number];
interface Places {
  /** Where each stands by day before its first stroll, lies at night, and shelters. */
  day: readonly Spot[];
  night: readonly Spot[];
  rain?: readonly Spot[];
}

/** The open-fronted shelter on the barn side of the paddock, facing +z. */
export const FIELD_SHELTER = {
  x: 7.4,
  z: 10.85,
  width: 6.9,
  depth: 3.1,
  bays: 3,
} as const;
/** Its back and side walls, for a player on foot: farm metres. */
export const FIELD_SHELTER_WALLS = (() => {
  const { x, z, width, depth } = FIELD_SHELTER;
  const [left, right, back, front] = [x - width / 2, x + width / 2, z - depth / 2, z + depth / 2];
  return [
    { id: 'back', minX: left, maxX: right, minZ: back, maxZ: back + 0.26 },
    { id: 'left', minX: left, maxX: left + 0.26, minZ: back, maxZ: front },
    { id: 'right', minX: right - 0.26, maxX: right, minZ: back, maxZ: front },
  ];
})();
const bay = FIELD_SHELTER.width / FIELD_SHELTER.bays;
const SHELTER_LEFT = FIELD_SHELTER.x - FIELD_SHELTER.width / 2;
const SHELTER_FRONT = FIELD_SHELTER.z + FIELD_SHELTER.depth / 2;

const PLACES: Record<FarmKind, Places> = {
  hen: {
    day: [
      [15.8, -3, 0.5],
      [17, -4.2, -0.3],
      [16, -7, 1.2],
      [18, -5.8, 2.1],
      [15.6, -5.4, -1.5],
    ],
    night: [],
  },
  cow: {
    day: [
      [0, 15, 0.3],
      [4.6, 17.7, -0.8],
      [7.5, 15.5, 1.3],
    ],
    night: [
      [1.5, 14.1, 0.8],
      [4.7, 16.3, -0.7],
      [-0.3, 17.3, 1.9],
    ],
    // One to a bay, no two standing alike: one looks out along the front, one
    // hangs back, and the last stands across its bay.
    rain: [
      [SHELTER_LEFT + 1.3, FIELD_SHELTER.z + 0.2, 0.62],
      [SHELTER_LEFT + 3.3, FIELD_SHELTER.z - 0.2, -0.3],
      [SHELTER_LEFT + 5.45, FIELD_SHELTER.z + 0.02, -1.1],
    ],
  },
  pig: {
    day: [
      [-12, -5, 0.8],
      [-11, -6, -0.5],
      [-13, -4, 1.5],
    ],
    night: [
      [-13.2, -6.35, 0.4],
      [-12.3, -6.6, -0.3],
      [-13.2, -5.35, 1.2],
    ],
  },
  sheep: {
    day: [
      [12.1, 2.5, 0.6],
      [13.5, 3.1, -0.9],
      [15.4, 4.7, 2.2],
      [12.6, 6.9, 1.9],
    ],
    night: [
      [12.2, 2.4, 0.4],
      [13.35, 3.2, -1.2],
      [12, 3.8, 1.6],
      [14.9, 4.1, 2.5],
    ],
  },
  // ART G7: `HORSE_STAND`; this one, nose on the bales, goes when G7 is on for good.
  horse: { day: [[8, -1, -Math.PI / 2]], night: [[8, -1, -Math.PI / 2]] },
};
/** Upright things in the way: centre and half sizes. */
interface Block {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}
const upright = (x: number, z: number, halfX: number, halfZ: number): Block => ({
  x,
  z,
  halfX,
  halfZ,
});
/** The blue trough stood where the shelter is now: it goes to the road side of the grass. */
export const PADDOCK_TROUGH = { x: 3.1, z: 20.05 } as const;
const DRINK: Spot = [-2.62, 17.2, -Math.PI / 2];
const BLOCKS: Record<FarmKind, readonly Block[]> = {
  hen: [upright(12.95, -2.55, 1.55, 0.78)], // split-rail corner by the henhouse
  cow: [
    upright(SHELTER_LEFT, FIELD_SHELTER.z, 0.08, FIELD_SHELTER.depth / 2),
    upright(SHELTER_LEFT + FIELD_SHELTER.width, FIELD_SHELTER.z, 0.08, FIELD_SHELTER.depth / 2),
    upright(SHELTER_LEFT + bay, SHELTER_FRONT, 0.09, 0.09),
    upright(SHELTER_LEFT + bay * 2, SHELTER_FRONT, 0.09, 0.09),
    upright(11.35, 14.35, 1.35, 1.15), // roofed hay rack
    // Behind the rack, beside the shelter: too tight a corner for a cow to turn in.
    upright(12.6, 11.2, 1.7, 2.1),
    upright(PADDOCK_TROUGH.x, PADDOCK_TROUGH.z, 0.75, 0.4),
    upright(-4.36, 17.2, 0.65, 1.45), // watering trough
    upright(14.4, 14.5, 0.3, 0.3), // salt lick
    upright(14.18, 20.22, 0.72, 0.56), // straw pad
    upright(0.8, 9.75, 1.2, 0.5), // hay crib
  ],
  pig: [],
  sheep: [
    upright(13.15, 5.25, 1, 0.65), // creep feeder
    upright(14.35, 0.85, 0.95, 0.95), // barrow
    upright(16.25, 2.55, 0.45, 0.45), // lantern
  ],
  horse: [],
};

/** The henhouse ramp in farm metres, measured on the model: foot, sill and the dark inside. */
export const HEN_RAMP = { z: -5, foot: 13.5, sill: 12.4, dark: 11.75, footY: 0.1, sillY: 0.5 };
const RAMP_SLOPE = Math.atan2(HEN_RAMP.sillY - HEN_RAMP.footY, HEN_RAMP.foot - HEN_RAMP.sill);
const smooth = (value: number, from: number, to: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
export function henRampHeight(x: number): number {
  const { foot, sill, footY, sillY } = HEN_RAMP;
  if (x >= foot) return footY * (1 - smooth(x, foot, foot + 0.24));
  return footY + (sillY - footY) * Math.min(1, (foot - x) / (foot - sill));
}
/** Turn about the bird's own cross axis: nose up on the way in, down on the way out. */
export const henRampPitch = (x: number, yaw: number) =>
  RAMP_SLOPE *
  smooth(x, HEN_RAMP.sill - 0.2, HEN_RAMP.sill + 0.12) *
  (1 - smooth(x, HEN_RAMP.foot - 0.05, HEN_RAMP.foot + 0.2)) *
  Math.sin(yaw);

export interface FarmWish {
  place: 'field' | 'shelter' | 'in';
  lie: boolean;
}
const between = (hour: number, from: number, to: number) =>
  from <= to ? hour >= from && hour < to : hour >= from || hour < to;

/** The farm is told days and hours together, so that a leap of the clock shows. */
const hourOfDay = (hour: number) => (Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12);

/** What the hour and the sky ask of one animal. Neighbours go one after another. */
export function farmWish(
  kind: FarmKind,
  index: number,
  hour: number,
  weather: FarmWeather,
  out: FarmWish
): FarmWish {
  const h = hourOfDay(hour);
  const wet = weather === 'rain' || weather === 'storm';
  out.place = 'field';
  out.lie = false;
  if (kind === 'hen') {
    if (wet || between(h, 18.25 + index * 0.14, 6.2 + index * 0.08)) out.place = 'in';
  } else if (kind === 'cow') {
    if (wet) out.place = 'shelter';
    const stretch = 0.9 + index * 1.2;
    out.lie =
      (between(h, 20.35 + index * 0.4, 5.3 + index * 0.22) &&
        !between(h, stretch, stretch + 0.3)) ||
      (!wet && index !== 1 && between(h, 12.7 + index * 0.2, 14.3 + index * 0.2)) ||
      // A wet day is long: one of them always lies down in the straw to chew.
      (wet && index === 2);
  } else if (kind === 'sheep') {
    out.lie =
      between(h, 20.6 + index * 0.17, 5.1 + index * 0.13) ||
      (!wet && index === 2 && between(h, 13.2, 14.6));
  } else if (kind === 'pig') {
    out.lie = between(h, 20 + index * 0.3, 6 + index * 0.15) || (index === 0 && between(h, 13, 15));
  }
  return out;
}

/** Somebody or something that moves: a player on foot, a combine. */
export interface FarmVisitor {
  x: number;
  z: number;
  /** Metres a second over the ground. */
  speed: number;
  /** Half its width: a combine is as near as its header. */
  size: number;
}

export interface FarmAnimal {
  readonly kind: FarmKind;
  readonly index: number;
  readonly seed: number;
  scale: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hidden: boolean;
  /** The pose, in the words of `CreatureRigHandle.setPose`. */
  graze: number;
  nibble: number;
  look: number;
  lift: number;
  phase: number;
  stride: number;
  run: number;
  lieFront: number;
  lieRear: number;
  side: number;
  /** The mind: what it is walking to and why. */
  speed: number;
  goal: { x: number; z: number; yaw: number; turn: boolean; near: number };
  via: { x: number; z: number; on: boolean };
  going: boolean;
  why: 'stroll' | 'aside' | 'shelter' | 'bed' | 'drink' | 'in' | 'out';
  wait: number;
  plan: number;
  swerve: number;
  stuck: number;
  /** Seconds since it set out, and seconds left of working loose from a corner. */
  gone: number;
  loose: number;
  /** Its bay of the shelter while it rains, or -1. */
  bay: number;
  down: number;
  rising: boolean;
  heed: number;
  calm: number;
  petted: number;
}

const animal = (kind: FarmKind, index: number, seed: number): FarmAnimal => ({
  kind,
  index,
  seed,
  scale: 1,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  hidden: false,
  graze: 0,
  nibble: 0,
  look: 0,
  lift: 0,
  phase: 0,
  stride: 0,
  run: 0,
  lieFront: 0,
  lieRear: 0,
  // From the lane most of the herd shows its folded legs, not its back.
  side: index % 3 ? -1 : 1,
  speed: 0,
  goal: { x: 0, z: 0, yaw: 0, turn: false, near: 0.1 },
  via: { x: 0, z: 0, on: false },
  going: false,
  why: 'stroll',
  wait: 0,
  plan: 0,
  swerve: index % 2 ? -1 : 1,
  stuck: 0,
  gone: 0,
  loose: 0,
  bay: -1,
  down: 0,
  rising: false,
  heed: 0,
  calm: 0,
  petted: 0,
});

export interface Farm {
  herds: Record<FarmKind, FarmAnimal[]>;
  /** Seconds this farm has lived, and the part of a step still owed. */
  time: number;
  owed: number;
  /** Set for one update when somebody startles the hens. */
  clucked: boolean;
}
export const FARM_KINDS: readonly FarmKind[] = ['hen', 'pig', 'cow', 'sheep', 'horse'];

export function createFarm(scales: Partial<Record<FarmKind, readonly number[]>> = {}): Farm {
  const herd = (kind: FarmKind, count: number, seed: number) =>
    Array.from({ length: count }, (_, i) => {
      const a = animal(kind, i, seed + i);
      a.scale = scales[kind]?.[i] ?? 1;
      return a;
    });
  return {
    herds: {
      hen: herd('hen', 5, 100),
      pig: herd('pig', 3, 200),
      cow: herd('cow', 3, 300),
      // ART G4: the flock has a field of its own (`sheepFlock.ts`); the four go when G4 is on for good.
      sheep: herd('sheep', artOn('G4') ? 0 : 4, 400),
      horse: herd('horse', 1, 500),
    },
    time: 0,
    owed: 0,
    clucked: false,
  };
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const wish: FarmWish = { place: 'field', lie: false };

/** Shoulders and rump apart: a cow kneels first and gets up rump first; a pig sits up first. */
function lay(a: FarmAnimal) {
  const u = a.down;
  const early = smooth(u, 0, 0.6),
    late = smooth(u, 0.4, 1);
  // Up again, u runs back from 1: what moves in the top of the range moves first.
  const kneels = !a.rising || a.kind !== 'pig';
  a.lieFront = kneels ? early : late;
  a.lieRear = kneels ? late : early;
}

/** Each animal where this hour and this weather would have it, at once. */
export function settleFarm(farm: Farm, hour: number, weather: FarmWeather): void {
  farm.owed = 0;
  farm.clucked = false;
  for (const kind of FARM_KINDS)
    for (const a of farm.herds[kind]) {
      farmWish(kind, a.index, hour, weather, wish);
      const places = PLACES[kind];
      const spots =
        (wish.place === 'shelter' && places.rain) || (wish.lie && places.night) || places.day;
      const [x, z, yaw] =
        kind === 'horse' && artOn('G7') ? HORSE_STAND : (spots[a.index] ?? places.day[a.index]);
      a.x = x;
      a.z = z;
      a.yaw = yaw;
      a.y =
        a.pitch =
        a.speed =
        a.stride =
        a.run =
        a.look =
        a.lift =
        a.stuck =
        a.gone =
        a.loose =
        a.heed =
          0;
      a.calm = a.petted = a.nibble = 0;
      a.phase = sampleAmbientSequence(a.seed, 7) * Math.PI * 2;
      a.going = a.rising = a.via.on = false;
      a.why = !wish.lie ? 'stroll' : wish.place === 'shelter' ? 'shelter' : 'bed';
      a.plan = 0;
      a.wait = 1 + sampleAmbientSequence(a.seed, 9) * HABITS[kind].dwell[0];
      a.bay = wish.place === 'shelter' ? a.index : -1;
      a.hidden = wish.place === 'in';
      if (a.hidden) {
        a.x = HEN_RAMP.dark;
        a.z = HEN_RAMP.z;
        a.y = HEN_RAMP.sillY;
        a.yaw = -Math.PI / 2;
      }
      a.down = wish.lie ? 1 : 0;
      lay(a);
      const eats = !a.hidden && !wish.lie && wish.place === 'field';
      a.graze = eats ? creatureForageWeight(farm.time, a.seed) : 0;
      if (a.graze === 0) a.look = 0.5 * (sampleAmbientSequence(a.seed, 11) - 0.5);
    }
}

function clearOfBlocks(kind: FarmKind, x: number, z: number) {
  let left = Infinity;
  for (const b of BLOCKS[kind]) {
    const dx = Math.max(0, Math.abs(x - b.x) - b.halfX),
      dz = Math.max(0, Math.abs(z - b.z) - b.halfZ);
    left = Math.min(left, Math.hypot(dx, dz));
  }
  return left;
}
/** Whether a body could turn right round here: no animal walks into a place it cannot leave. */
function canTurn(a: FarmAnimal, herd: readonly FarmAnimal[], x: number, z: number) {
  const long = (HABITS[a.kind].half + HABITS[a.kind].girth) * a.scale;
  if (clearOfBlocks(a.kind, x, z) < long) return false;
  for (const o of herd) {
    if (o === a || o.hidden) continue;
    if (Math.hypot(o.x - x, o.z - z) < long * 1.7) return false;
    if (o.going && Math.hypot(o.goal.x - x, o.goal.z - z) < long * 1.7) return false;
  }
  return true;
}

/** How much room is left round a body here, in metres; less than none is an overlap. */
function room(a: FarmAnimal, herd: readonly FarmAnimal[], x: number, z: number, yaw: number) {
  const { half, girth, bounds } = HABITS[a.kind];
  let left = a.why === 'in' || a.why === 'out' ? 1 : Infinity;
  if (left === Infinity)
    left = Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z) + 1e-6;
  const reach = half * a.scale,
    wide = girth * a.scale;
  // Held up for a while by its neighbours, it leans past them.
  const press = a.gone > 10 && a.going ? 0.8 : 1;
  const sin = Math.sin(yaw) * reach,
    cos = Math.cos(yaw) * reach;
  const ends = half ? 2 : 1;
  for (let e = 0; e < ends; e += 1) {
    const px = x + (e ? -sin : sin),
      pz = z + (e ? -cos : cos);
    // After a while of not getting through, the rump may brush past a post.
    const brush = e && a.gone >= 14 ? 0.16 : 0;
    left = Math.min(left, clearOfBlocks(a.kind, px, pz) - wide + brush);
    for (const other of herd) {
      if (other.index === a.index || other.hidden) continue;
      const far = half * other.scale,
        os = Math.sin(other.yaw) * far,
        oc = Math.cos(other.yaw) * far;
      for (let f = 0; f < ends; f += 1)
        left = Math.min(
          left,
          Math.hypot(px - other.x - (f ? -os : os), pz - other.z - (f ? -oc : oc)) -
            (wide + girth * other.scale) * press
        );
    }
  }
  return left;
}
export const farmRoom = (a: FarmAnimal, herd: readonly FarmAnimal[]) =>
  room(a, herd, a.x, a.z, a.yaw);

/** How far two may press together in a tight place, metres: hide against hide, never through. */
const SHOULDER = 0.12;
const SWERVES = [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5, 2.2, -2.2] as const;

/** One step on the way to the goal, on its own feet: it turns its body, then walks where it faces. */
function walk(a: FarmAnimal, herd: readonly FarmAnimal[], dt: number) {
  const own = HABITS[a.kind];
  a.gone += dt;
  // No way through: it makes do with where it got to, and thinks again.
  if (a.gone > 45 && a.why !== 'in' && a.why !== 'out') a.going = a.via.on = false;
  const to = a.via.on ? a.via : a.goal;
  const dx = to.x - a.x,
    dz = to.z - a.z,
    distance = Math.hypot(dx, dz);
  const narrow = a.why === 'in' || a.why === 'out';
  const near = a.via.on ? (narrow ? 0.12 : 0.5) : a.goal.near;
  const hurry = a.why === 'aside' ? 1 : a.why === 'in' ? 0.35 : 0;
  let heading = a.yaw,
    want = 0;
  const here = room(a, herd, a.x, a.z, a.yaw);
  if (distance > near) {
    const straight = Math.atan2(dx, dz);
    heading = straight;
    want = own.walk + (own.run - own.walk) * hurry;
    if (!narrow) {
      const ahead = Math.min(distance, own.half + 0.35 + a.speed * 0.4);
      for (const swerve of SWERVES) {
        const way = straight + swerve * a.swerve;
        const there = room(a, herd, a.x + Math.sin(way) * ahead, a.z + Math.cos(way) * ahead, way);
        if (there >= 0.02 || there > here + ahead * 0.5) {
          heading = way;
          if (swerve < 0) a.swerve = -a.swerve;
          break;
        }
      }
    }
    // Slows into its place rather than stopping dead in it.
    if (!a.via.on) want = Math.min(want, 0.06 + distance * (hurry ? 3 : 1.4));
  } else if (a.via.on) {
    a.via.on = false;
    return;
  } else if (a.goal.turn && Math.abs(wrap(a.goal.yaw - a.yaw)) > 0.06) {
    heading = a.goal.yaw;
  } else {
    a.speed = Math.max(0, a.speed - (own.walk / own.start) * dt);
    if (a.speed === 0) a.going = false;
    return;
  }
  if (a.loose > 0) {
    a.loose -= dt;
  }
  const error = wrap(heading - a.yaw);
  // Hurry or not, half a ton comes round slowly.
  const swing = own.turn * (1 + hurry * (a.kind === 'cow' ? 0.25 : 1)) * dt;
  // The turn eases out as it lines up, so the head does not click into place.
  const turned = wrap(a.yaw + Math.max(-swing, Math.min(swing, error * Math.min(1, dt * 5))));
  want *= Math.max(0, Math.cos(error)) ** 2;
  const change = (own.run / own.start) * dt;
  a.speed += Math.max(-change, Math.min(change, want - a.speed));
  const travel = Math.min(a.speed * dt, distance);
  const x = a.x + Math.sin(turned) * travel,
    z = a.z + Math.cos(turned) * travel;
  const before = a.yaw;
  const clear = (there: number) => there >= 0 || there >= here - 1e-9;
  let gone = 0;
  if (clear(room(a, herd, x, z, turned))) {
    a.x = x;
    a.z = z;
    a.yaw = turned;
    gone = travel;
    a.stuck = travel > 1e-5 || Math.abs(error) > 0.02 ? 0 : a.stuck + dt;
  } else {
    a.speed = 0;
    a.stuck += dt;
    // Hemmed in, it backs out, or shoulders round where there is no room behind.
    const round = room(a, herd, a.x, a.z, turned);
    if (clear(round)) a.yaw = turned;
    else if (a.loose > 0) {
      const back = own.walk * 0.5 * dt,
        bx = a.x - Math.sin(a.yaw) * back,
        bz = a.z - Math.cos(a.yaw) * back;
      if (own.half && clear(room(a, herd, bx, bz, a.yaw))) {
        a.x = bx;
        a.z = bz;
        gone = -back;
      } else if (round > -SHOULDER) a.yaw = turned;
    }
    if (a.stuck > 0.6) {
      a.swerve = -a.swerve;
      a.loose = 2.5;
      if (a.why === 'aside') a.going = false;
      a.stuck = 0;
    }
  }
  // Feet follow the ground covered, and shuffle round when it only turns.
  const gait = FARM_GAIT[a.kind];
  const round = Math.abs(wrap(a.yaw - before)) * (own.half + own.girth) * 0.6;
  const cycle = (gait.cycle + (gait.run - gait.cycle) * a.run) * a.scale;
  a.phase = (a.phase + ((gone + round) / cycle) * Math.PI * 2) % (Math.PI * 200);
}

function send(
  a: FarmAnimal,
  why: FarmAnimal['why'],
  x: number,
  z: number,
  yaw?: number,
  viaX?: number,
  viaZ?: number
) {
  a.going = true;
  a.why = why;
  a.goal.x = x;
  a.goal.z = z;
  a.goal.turn = yaw !== undefined;
  a.goal.yaw = yaw ?? 0;
  a.goal.near = a.kind === 'hen' ? 0.08 : 0.16;
  a.via.on = viaX !== undefined;
  a.via.x = viaX ?? 0;
  a.via.z = viaZ ?? 0;
  a.stuck = 0;
  a.gone = 0;
}

const ENDS = [1, -1] as const;
const MIDDLE = [0] as const;

/** Two that press together give way to each other, a hand's breadth a second, on their feet. */
function giveWay(a: FarmAnimal, herd: readonly FarmAnimal[], dt: number) {
  const { half, girth } = HABITS[a.kind];
  const ends = half ? ENDS : MIDDLE;
  let deepest = 0.015,
    ax = 0,
    az = 0;
  for (const e of ends) {
    const px = a.x + Math.sin(a.yaw) * half * a.scale * e,
      pz = a.z + Math.cos(a.yaw) * half * a.scale * e;
    for (const o of herd) {
      if (o === a || o.hidden) continue;
      for (const f of ends) {
        const dx = px - o.x - Math.sin(o.yaw) * half * o.scale * f,
          dz = pz - o.z - Math.cos(o.yaw) * half * o.scale * f;
        const apart = Math.hypot(dx, dz),
          deep = girth * (a.scale + o.scale) - apart;
        if (deep > deepest) {
          deepest = deep;
          ax = dx / (apart || 1);
          az = dz / (apart || 1);
        }
      }
    }
  }
  if (!ax && !az) return;
  const slide = Math.min(deepest, 0.12 * dt),
    x = a.x + ax * slide,
    z = a.z + az * slide;
  if (room(a, herd, x, z, a.yaw) < room(a, herd, a.x, a.z, a.yaw)) return;
  a.x = x;
  a.z = z;
  a.phase += (slide / (FARM_GAIT[a.kind].cycle * a.scale)) * Math.PI * 2;
}

/**
 * The clearest way out: of nine, the one that ends farthest from the visitor.
 * Cattle and sheep would sooner walk on the way they face than wheel about, so
 * one that stands side-on goes off side-on.
 */
function stepAside(a: FarmAnimal, herd: readonly FarmAnimal[], from: FarmVisitor) {
  const { bolt } = HABITS[a.kind];
  const away = Math.atan2(a.x - from.x, a.z - from.z);
  const wheels = a.kind === 'cow' || a.kind === 'sheep' ? 1.2 : 0;
  let best = -Infinity,
    bx = a.x,
    bz = a.z;
  for (let n = 0; n < 9; n += 1) {
    const way = away + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.42 * a.swerve;
    const far = bolt * (0.85 + 0.3 * sampleAmbientSequence(a.seed, a.plan * 5 + n));
    const x = a.x + Math.sin(way) * far,
      z = a.z + Math.cos(way) * far;
    const left = room(a, herd, x, z, way);
    const score =
      Math.hypot(x - from.x, z - from.z) +
      Math.min(0, left) * 6 -
      n * 0.03 -
      wheels * Math.abs(wrap(way - a.yaw)) -
      (canTurn(a, herd, x, z) ? 0 : 2);
    if (score > best) {
      best = score;
      bx = x;
      bz = z;
    }
  }
  const { bounds } = HABITS[a.kind];
  a.plan += 1;
  send(
    a,
    'aside',
    Math.max(bounds.minX, Math.min(bounds.maxX, bx)),
    Math.max(bounds.minZ, Math.min(bounds.maxZ, bz))
  );
}

/** A new patch of grass: near by, free, and not under somebody's feet. */
function stroll(a: FarmAnimal, herd: readonly FarmAnimal[], from: FarmVisitor | null) {
  const { stroll: far, bounds, shy } = HABITS[a.kind];
  for (let tries = 0; tries < 6; tries += 1) {
    const n = a.plan * 3;
    a.plan += 1;
    const turn = (sampleAmbientSequence(a.seed, n) - 0.5) * (2.4 + tries * 0.8);
    const way = a.yaw + turn;
    const reach = far[0] + sampleAmbientSequence(a.seed, n + 1) * (far[1] - far[0]);
    const x = a.x + Math.sin(way) * reach,
      z = a.z + Math.cos(way) * reach;
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) continue;
    if (from && Math.hypot(x - from.x, z - from.z) < shy + 0.5) continue;
    if (!canTurn(a, herd, x, z) || room(a, herd, x, z, way) < 0.1) continue;
    send(a, 'stroll', x, z);
    return;
  }
}

/** Bedtime at the henhouse: in line by the foot of the ramp, and up it one at a time. */
function queue(a: FarmAnimal, herd: readonly FarmAnimal[]) {
  const { foot, dark, z } = HEN_RAMP;
  const far = (o: FarmAnimal) => Math.hypot(o.x - foot, o.z - z) + o.index * 0.01;
  let ahead = 0,
    busy = false;
  for (const o of herd) {
    if (o === a || o.hidden) continue;
    if (o.why === 'in') busy ||= o.x > foot - 0.35;
    // Only those who want in as well are in front of it, not one still scratching about.
    else if (o.why === 'bed' && far(o) < far(a)) ahead += 1;
  }
  const x = foot + 1.15 + ahead * 0.5,
    across = z + (ahead ? (a.index % 2 ? 0.32 : -0.32) : 0);
  const there = Math.hypot(a.x - x, a.z - across) < 0.3;
  if (there && ahead === 0 && !busy) send(a, 'in', dark, z, undefined, foot + 0.25, z);
  else if (!there && (!a.going || a.why !== 'bed' || Math.abs(a.goal.x - x) > 0.1)) {
    send(a, 'bed', x, across);
    a.goal.near = 0.14;
  }
}

/** Rain: the bays go from left to right as the herd stands, so no two cross on the way in. */
function shareBays(herd: readonly FarmAnimal[]) {
  if (herd.every((a) => a.bay >= 0)) return;
  for (const a of herd)
    a.bay = herd.filter((o) => o.x < a.x || (o.x === a.x && o.index < a.index)).length;
}
/** Two that cannot get past each other under the roof take each other's place. */
function swapBays(a: FarmAnimal, herd: readonly FarmAnimal[]) {
  const late = (one: FarmAnimal) => one.going && one.why === 'shelter' && one.gone > 9;
  if (!late(a)) return;
  for (const o of herd)
    if (late(o) && o.x < a.x && o.bay > a.bay) {
      [a.bay, o.bay] = [o.bay, a.bay];
      a.going = o.going = a.via.on = o.via.on = false;
      return;
    }
}

/** How far a sleeping head drops, in the measure of `lift`. */
const DOZE = { hen: 0, cow: 0.75, pig: 0, sheep: 0.6, horse: 0 } as const;

const settled = (a: FarmAnimal) => a.down === 0 && a.graze < 0.35;

/** One thirtieth of a second in the life of one animal. */
function live(
  farm: Farm,
  a: FarmAnimal,
  herd: readonly FarmAnimal[],
  hour: number,
  weather: FarmWeather,
  visitors: readonly FarmVisitor[],
  dt: number
) {
  const own = HABITS[a.kind];
  const { time } = farm;
  farmWish(a.kind, a.index, hour, weather, wish);
  const { place, lie } = wish;
  if (place !== 'shelter') a.bay = -1;
  else swapBays(a, herd);

  let visitor: FarmVisitor | null = null,
    gap = Infinity;
  for (const v of visitors) {
    const d = Math.hypot(v.x - a.x, v.z - a.z) - v.size;
    if (d < gap) {
      gap = d;
      visitor = v;
    }
  }
  // It minds who is new, near or moving, and goes back to its grass once they stand still.
  const minds = visitor !== null && gap < own.notice && !a.hidden;
  if (minds && (a.heed <= 0 ? a.calm <= 0 : visitor!.speed > 0.2 || gap < own.shy * 0.8))
    // A hen forgets you in a moment; a cow stands and looks.
    a.heed = (a.kind === 'hen' ? 1.4 : 5) + 2 * sampleAmbientSequence(a.seed, 13);
  a.heed = Math.max(0, a.heed - dt);
  if (!minds) {
    a.heed = Math.min(a.heed, 0.8);
    a.calm = 0;
  } else if (a.heed > 0) a.calm = 1;
  else if (visitor!.speed > 0.4) a.calm = 0;
  a.petted = Math.max(0, a.petted - dt);

  // Wanted in again, or held up by one that wants in: there is no passing on the ramp, so it
  // turns back, and comes out another time.
  if (a.why === 'out' && a.going && (place === 'in' || a.gone > 20))
    send(a, 'in', HEN_RAMP.dark, HEN_RAMP.z);
  const onRamp = a.why === 'in' || a.why === 'out';
  // A lying cow lets you pass; one on her feet moves off when you walk at her.
  const crowded =
    visitor !== null &&
    own.shy > 0 &&
    !a.hidden &&
    a.petted === 0 &&
    gap < (a.down > 0 ? own.shy * 0.6 : own.shy) &&
    (a.kind === 'hen' || a.kind === 'sheep' || visitor.speed > 0.25 || gap < own.shy * 0.45);
  const busy = a.going && (a.why === 'aside' || onRamp);

  if (crowded && !busy) {
    if (a.kind === 'hen') farm.clucked = true;
    if (a.down === 0) stepAside(a, herd, visitor!);
  } else if (!a.going || a.why === 'stroll' || (a.kind === 'hen' && a.why === 'bed')) {
    if (place === 'in' && !a.hidden) {
      queue(a, herd);
    } else if (place !== 'in' && a.hidden) {
      a.wait -= dt;
      const free = !herd.some((o) => o !== a && o.x < HEN_RAMP.foot + 0.9 && !o.hidden);
      if (free && a.wait <= 0 && !crowdedAt(visitors, HEN_RAMP.foot, HEN_RAMP.z)) {
        a.hidden = false;
        send(
          a,
          'out',
          HEN_RAMP.foot + 1.15,
          HEN_RAMP.z,
          undefined,
          HEN_RAMP.foot + 0.3,
          HEN_RAMP.z
        );
        a.yaw = Math.PI / 2;
        a.wait = 0;
      }
    } else if (place === 'shelter' && PLACES[a.kind].rain) {
      shareBays(herd);
      const [x, z, yaw] = PLACES[a.kind].rain![a.bay];
      if (Math.hypot(a.x - x, a.z - z) > 0.4) {
        const inside = a.z < SHELTER_FRONT && a.x > SHELTER_LEFT && Math.abs(a.x - x) < 0.6;
        if (inside) send(a, 'shelter', x, z, yaw);
        else send(a, 'shelter', x, z, yaw, Math.min(x, 9), SHELTER_FRONT + 1.35);
      } else if (!a.going && Math.abs(wrap(a.yaw - yaw)) > 0.3 && a.down === 0)
        send(a, 'shelter', a.x, a.z, yaw);
    } else if (lie && a.down === 0 && a.why !== 'bed') {
      const [x, z, yaw] = PLACES[a.kind].night[a.index] ?? PLACES[a.kind].day[a.index];
      // By day it lies down where it stands; at night near the others.
      const free = herd.every((o) => o === a || Math.hypot(o.x - x, o.z - z) > own.girth * 3);
      const nap = hour > 9 && hour < 18;
      // Nobody lies down at the trough or in another's way.
      const roomy = room(a, herd, a.x, a.z, a.yaw) > 0 && (!nap || canTurn(a, herd, a.x, a.z));
      if (roomy && (!free || nap)) a.why = 'bed';
      else if (free) send(a, 'bed', x, z, yaw);
      else stroll(a, herd, null);
    } else if (!lie && !a.going && a.down === 0 && !a.hidden) {
      if (a.why === 'bed' || a.why === 'shelter') a.why = 'stroll';
      if (a.why === 'drink' && a.gone > 0) {
        a.gone = 0;
        a.wait = 9;
      }
      a.wait -= dt;
      // Nobody stays standing against a neighbour.
      const pushed = own.walk > 0 && room(a, herd, a.x, a.z, a.yaw) < -0.02;
      if (own.walk > 0 && (a.wait <= 0 || pushed)) {
        const quiet = Math.max(0.05, getAnimalActivityMultiplier(weather, hour));
        const [least, most] = own.dwell;
        // Less to do at night and in the wet: longer in one place, never slower on its feet.
        a.wait = (least + sampleAmbientSequence(a.seed, a.plan * 3 + 2) * (most - least)) / quiet;
        if (a.heed > 0 && !pushed) {
          // Not while somebody is watching it.
        } else if (a.kind === 'cow' && sampleAmbientSequence(a.seed, a.plan + 700) < 0.16) {
          a.plan += 1;
          const taken = herd.some(
            (o) => o !== a && (o.why === 'drink' || Math.hypot(o.x - DRINK[0], o.z - DRINK[1]) < 2)
          );
          if (!taken) send(a, 'drink', ...DRINK);
        } else stroll(a, herd, minds ? visitor : null);
      }
    }
  }
  if (a.going && a.why === 'aside' && place === 'in' && !crowded) a.going = false;
  // Out of reach, cattle and sheep come round to see who it was.
  if (!a.going && a.why === 'aside' && (a.kind === 'cow' || a.kind === 'sheep')) {
    a.why = 'stroll';
    if (minds && !crowded && canTurn(a, herd, a.x, a.z))
      send(a, 'stroll', a.x, a.z, Math.atan2(visitor!.x - a.x, visitor!.z - a.z) + 0.75 * a.swerve);
  }

  // Down and up. Once begun it is finished, so knees never change their mind half way.
  const rests =
    lie && !a.going && (a.why === 'bed' || a.why === 'shelter') && !(crowded && a.down === 0);
  const lowering = a.down > 0 && a.down < 1 ? !a.rising : rests && !crowded;
  if (lowering && a.down < 1) {
    a.rising = false;
    a.down = Math.min(1, a.down + dt / 3.4);
  } else if (!lowering && a.down > 0) {
    a.rising = true;
    a.down = Math.max(0, a.down - dt / 2.8);
  }
  lay(a);

  const moves = a.going && settled(a);
  if (moves) walk(a, herd, dt);
  else a.speed = 0;
  if (own.walk > 0 && a.down === 0 && !a.hidden && !onRamp) giveWay(a, herd, dt);
  if (a.kind === 'hen') {
    const ramp = a.why === 'in' || a.why === 'out' ? 1 : 0;
    a.y = ramp * henRampHeight(a.x);
    a.pitch = ramp * henRampPitch(a.x, a.yaw);
    if (a.why === 'in' && !a.hidden && a.x < HEN_RAMP.sill - 0.35) {
      a.hidden = true;
      a.going = false;
      a.speed = 0;
      a.wait = 2 + a.index * 3.5;
    }
    if (a.why === 'out' && !a.going) a.why = 'stroll';
  }
  const paced = own.walk > 0 ? Math.min(1, a.speed / (own.walk * 0.7)) : 0;
  const shuffles = moves && a.going && a.speed < 0.02 ? 0.55 : 0;
  a.stride += (Math.max(paced, shuffles) - a.stride) * (1 - Math.exp(-dt * 9));
  if (a.stride < 0.002) a.stride = 0;
  const haste = own.run > own.walk ? (a.speed - own.walk * 1.1) / (own.run - own.walk * 1.1) : 0;
  a.run += (Math.max(0, Math.min(1, haste)) - a.run) * (1 - Math.exp(-dt * 8));

  // Head. Grass when nothing else calls; the visitor when somebody does.
  const alert = a.heed > 0 && minds;
  const feeds = !a.going && a.down === 0 && !alert && place === 'field' && !a.hidden;
  let deep = 0;
  if (feeds) {
    const bout = creatureForageWeight(time, a.seed);
    if (a.kind === 'hen')
      deep = bout * smooth(Math.sin(time * 5.2 + a.seed) + 0.5 * Math.sin(time * 1.9), -0.1, 0.8);
    else if (a.kind === 'pig') deep = bout * (0.82 + 0.18 * Math.sin(time * 1.6 + a.seed));
    else deep = a.why === 'drink' ? 0.62 : bout;
  }
  a.graze += (deep - a.graze) * (1 - Math.exp(-dt * own.dip));
  if (a.graze < 0.002) a.graze = 0;
  a.nibble =
    a.kind === 'hen' ? 0 : 0.5 + 0.5 * Math.sin(time * 5.1 + Math.sin(time * 2.2) + a.seed);
  let look = 0,
    lift = 0;
  if (alert) {
    const side = wrap(Math.atan2(visitor!.x - a.x, visitor!.z - a.z) - a.yaw);
    look = Math.abs(side) > 2.5 ? 0 : Math.max(-1.15, Math.min(1.15, side));
    lift = a.kind === 'hen' ? 0.25 : 0.1;
  } else if (a.graze < 0.3) {
    look = creaturePerchLook(time * (a.kind === 'hen' ? 3 : 1), a.seed + 7) * 1.6;
    // A neighbour on the move is worth a glance.
    if (look !== 0)
      for (const o of herd)
        if (o !== a && o.speed > 0.05 && !o.hidden) {
          const side = wrap(Math.atan2(o.x - a.x, o.z - a.z) - a.yaw);
          if (Math.abs(side) < 1.2) look = side * Math.min(1, Math.abs(look) * 2);
        }
  }
  // In the small hours a lying animal lets its head sink, and lifts it again between times.
  if (!alert && a.down === 1 && a.kind !== 'pig' && between(hour, 22.8, 4.6)) {
    const doze = creatureForageWeight(time * 0.6, a.seed + 31);
    look *= 1 - doze;
    lift = -DOZE[a.kind] * doze;
  }
  if (a.petted > 0) look = Math.sin(a.petted * 13) * 0.3;
  const turning = 1 - Math.exp(-dt * own.glance);
  a.look += (look * (1 - a.stride * 0.5) - a.look) * turning;
  a.lift += (lift - a.lift) * turning;
}

const crowdedAt = (visitors: readonly FarmVisitor[], x: number, z: number) =>
  visitors.some((v) => Math.hypot(v.x - x, v.z - z) - v.size < 3);

export const FARM_STEP = 1 / 30;

/** Seconds the game admitted; whole steps only, so any frame rate lives the same day. */
export function stepFarm(
  farm: Farm,
  seconds: number,
  hour: number,
  weather: FarmWeather,
  visitors: readonly FarmVisitor[]
): void {
  farm.clucked = false;
  if (!(seconds > 0)) return;
  farm.owed += Math.min(seconds, 0.25);
  const h = hourOfDay(hour);
  while (farm.owed + 1e-9 >= FARM_STEP) {
    farm.owed -= FARM_STEP;
    farm.time += FARM_STEP;
    for (const kind of FARM_KINDS) {
      const herd = farm.herds[kind];
      for (const a of herd) live(farm, a, herd, h, weather, visitors, FARM_STEP);
    }
  }
}

/** A hand on the neck: it stays, and shakes its head. */
export function petFarmAnimal(farm: Farm, kind: FarmKind, index: number): void {
  const a = farm.herds[kind][index];
  if (a) a.petted = 1.2;
}

/** The same body and lying down for the young that follow the herd (`farmYoung.ts`, ART G7). */
export { animal as bornOnFarm, room as farmRoomAt, lay as layOnFarm, wrap as wrapAngle };
