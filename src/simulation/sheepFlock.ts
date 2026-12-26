import {
  DOG_NIGHT,
  DOG_POST,
  FOLD,
  FOLD_APPROACH,
  FOLD_BEDS,
  FOLD_INSIDE,
  FOLD_WING,
  GRAZING,
  HURDLE_LINES,
  SHEEP_FIELD,
} from '../constants/sheepField';
import { sampleAmbientSequence } from './ambientWorld';

/**
 * A flock that flocks, and the dog that works it (art entry G4).
 *
 * By day twelve sheep graze: a few steps with the head down, a mouthful, a few
 * steps more, drifting together over fresh grass. Twice a day, and at dusk to
 * bring them in, the collie gets up from the gate, runs out wide round them,
 * drops, and walks up. Sheep go from a dog and keep to each other; the dog keeps
 * behind the middle of them, against where they are wanted, and turns back for
 * any that strays. That is all there is to it, and it is how it is done.
 *
 * Pure: world metres and seconds, chance from `sampleAmbientSequence`, time only
 * from the seconds it is given. `settleFlock` puts everybody where an hour would
 * have them, for a first look or a leap of the clock.
 */
export const FLOCK_SIZE = FOLD_BEDS.length;

/** Metres of ground in one round of a sheep's feet, walking and trotting, at scale 1. */
export const SHEEP_GAIT = { cycle: 0.54, run: 0.64, lift: 0.045, sink: 0.036 } as const;

/** The hours at which the dog goes to work, and how long a leap into them is played out. */
export const DOG_HOURS = { out: 6, turns: [9.5, 14.5], in: 17.12 } as const;
const SECONDS_PER_HOUR = 120;
const WORK_HOURS = 0.5;

export interface FlockSheep {
  readonly index: number;
  readonly scale: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  /** How much of the walk shows, how much of it is a trot, and the head: 0 up, 1 in the grass. */
  stride: number;
  run: number;
  graze: number;
  nibble: number;
  look: number;
  /** 0 on its feet, 1 lying. */
  down: number;
  readonly side: 1 | -1;
  /** The mind. */
  fear: number;
  wait: number;
  steps: number;
  goX: number;
  goZ: number;
  going: 0 | 1 | 2;
  plan: number;
  heed: number;
  penned: boolean;
}

export type DogJob = 'rest' | 'outrun' | 'drive' | 'home' | 'come' | 'stay';
export interface FlockDog {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  /** Shares of each way of holding itself, 0 to 1: they ease from one to the next. */
  lie: number;
  sit: number;
  creep: number;
  chin: number;
  /** Turn and lift of the head, and how hard the tail goes. */
  look: number;
  nod: number;
  wag: number;
  job: DogJob;
  since: number;
  /** Seconds left flat on the grass in the middle of its work, and until it drops again. */
  drop: number;
  next: number;
  /** Which way round it is going out. */
  round: 1 | -1;
}

/** Somebody on foot, world metres. */
export interface FlockCaller {
  x: number;
  z: number;
  speed: number;
}

export interface Flock {
  sheep: FlockSheep[];
  dog: FlockDog;
  mode: 'graze' | 'drive' | 'fold';
  /** Where a drive is going: the fold, or fresh grass. */
  toFold: boolean;
  goalX: number;
  goalZ: number;
  time: number;
  owed: number;
  hour: number;
  /** Set for one update when a sheep or the dog gives tongue. */
  voice: '' | 'sheep' | 'dog';
}

const PI2 = Math.PI * 2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (v: number, from: number, to: number) => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const near = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const luck = (i: number, n: number) => sampleAmbientSequence(900 + i, n);

export function createFlock(): Flock {
  return {
    sheep: Array.from({ length: FLOCK_SIZE }, (_, index) => ({
      index,
      // Ewes much of a size, and two of last spring's lambs.
      scale: index === 4 || index === 9 ? 0.8 : 0.95 + 0.13 * luck(index, 1),
      x: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      phase: luck(index, 2) * PI2,
      stride: 0,
      run: 0,
      graze: 0,
      nibble: 0,
      look: 0,
      down: 0,
      side: luck(index, 3) > 0.5 ? 1 : -1,
      fear: 0,
      wait: 0,
      steps: 0,
      goX: 0,
      goZ: 0,
      going: 0,
      plan: 0,
      heed: 0,
      penned: false,
    })),
    dog: {
      ...DOG_POST,
      speed: 0,
      phase: 0,
      lie: 1,
      sit: 0,
      creep: 0,
      chin: 0,
      look: 0,
      nod: 0,
      wag: 0,
      job: 'rest',
      since: 0,
      drop: 0,
      next: 0,
      round: 1,
    },
    mode: 'graze',
    toFold: false,
    goalX: 0,
    goalZ: 0,
    time: 0,
    owed: 0,
    hour: Number.NaN,
    voice: '',
  };
}

const hourOfDay = (hour: number) => (Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12);
/** Out of doors and at grass. */
const isOut = (h: number) => h >= DOG_HOURS.out && h < DOG_HOURS.in;

/** The patch of grass for an hour: a new one every twenty minutes, on the hour's sixths, as the dog turns them. */
const patchAt = (h: number) => Math.max(0, Math.floor((h - DOG_HOURS.out) * 3 + 0.5));
/** Each sheep's own place on it: a loose round of them, never the same round twice. */
function placeOn(patch: number, i: number, out: { x: number; z: number }) {
  const [x, z] = GRAZING[patch % GRAZING.length];
  const turn = i * 2.39996 + patch * 1.1 + 0.5 * luck(i, 40 + patch);
  const far = 1.24 * Math.sqrt(i + 0.7);
  out.x = clamp(x + Math.sin(turn) * far * 1.25, SHEEP_FIELD.minX + 0.6, SHEEP_FIELD.maxX - 0.6);
  out.z = clamp(z + Math.cos(turn) * far, SHEEP_FIELD.minZ + 0.6, SHEEP_FIELD.maxZ - 0.6);
}
/** Four of them lie down to chew over the middle of the day; all of them at night. */
export const sheepLies = (i: number, h: number) =>
  isOut(h)
    ? i % 3 === 1 && h > 11.3 + i * 0.05 && h < 13.5 + i * 0.07
    : h > 20 + ((i * 5) % 12) * 0.05 || h < 5 + ((i * 7) % 12) * 0.05;

/** A body is two circles: how far each stands from the middle, and its radius. */
const HALF = 0.27;
const GIRTH = 0.29;
/** The same in full fleece: what one keeps from another, so that two coats never run together. */
const FLEECE = 0.345;
const DOG_GIRTH = 0.26;
const _place = { x: 0, z: 0 };
const _push = { x: 0, z: 0 };

const inFold = (x: number, z: number) => x < FOLD.maxX - 0.15 && z < FOLD.maxZ;

/** How a circle at (x, z) is put back by the fence and the hurdles. */
function walls(x: number, z: number, r: number) {
  _push.x = clamp(x, SHEEP_FIELD.minX - 0.4 + r, SHEEP_FIELD.maxX + 0.4 - r) - x;
  _push.z = clamp(z, SHEEP_FIELD.minZ - 0.4 + r, SHEEP_FIELD.maxZ + 0.4 - r) - z;
  for (const [[ax, az], [bx, bz]] of HURDLE_LINES) {
    const [ux, uz] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1);
    const [dx, dz] = [x - ax - ux * t, z - az - uz * t];
    const d = Math.hypot(dx, dz);
    if (d >= r || d < 1e-6) continue;
    _push.x += (dx / d) * (r - d);
    _push.z += (dz / d) * (r - d);
  }
}

/** The next point on the way to the flock's goal: round the wing, to the mouth, and in. */
function wayTo(flock: Flock, s: { index: number; x: number; z: number; penned: boolean }) {
  if (!flock.toFold) {
    const turn = s.index * 2.39996;
    const far = 0.75 * Math.sqrt(s.index);
    _place.x = flock.goalX + Math.sin(turn) * far;
    _place.z = flock.goalZ + Math.cos(turn) * far;
    return;
  }
  if (s.penned) {
    [_place.x, _place.z] = FOLD_BEDS[s.index];
    return;
  }
  const { mouth } = FOLD;
  // South of the fold a sheep has first to come out round the wing.
  if (s.x < 80 && s.z > 136) {
    _place.x = 80.9;
    _place.z = 135.2;
    return;
  }
  const lined = s.x < 80.6 && s.z > mouth.minZ - 0.1 && s.z < mouth.maxZ + 0.1;
  [_place.x, _place.z] = lined ? FOLD_INSIDE : FOLD_APPROACH;
}

const WING_END = FOLD_WING.to;
/** In the wedge between the open gate and the fold's own side. */
const behindWing = (x: number, z: number) =>
  x < WING_END[0] + 0.55 &&
  z > FOLD_WING.from[1] &&
  z < 139 &&
  (z - FOLD_WING.from[1]) * (WING_END[0] - FOLD_WING.from[0]) >
    (x - FOLD_WING.from[0]) * (WING_END[1] - FOLD_WING.from[1]);

interface Bunch {
  x: number;
  z: number;
  radius: number;
  count: number;
  stray: FlockSheep | null;
}
const _bunch: Bunch = { x: 0, z: 0, radius: 0, count: 0, stray: null };
/** The middle of all that are not yet in, how wide they stand, and who stands widest. */
function bunchOf(flock: Flock): Bunch {
  const b = _bunch;
  b.x = b.z = b.radius = b.count = 0;
  b.stray = null;
  for (const s of flock.sheep) {
    if (s.penned) continue;
    b.x += s.x;
    b.z += s.z;
    b.count += 1;
  }
  if (!b.count) return b;
  b.x /= b.count;
  b.z /= b.count;
  for (const s of flock.sheep) {
    if (s.penned) continue;
    const d = Math.hypot(s.x - b.x, s.z - b.z);
    if (d <= b.radius) continue;
    b.radius = d;
    b.stray = s;
  }
  return b;
}

/** Turn towards a wish and go where it faces, on its feet. */
function stepOut(
  s: FlockSheep,
  wishX: number,
  wishZ: number,
  dt: number,
  faceYaw: number | null = null
) {
  const want = Math.hypot(wishX, wishZ);
  const before = s.yaw;
  let speed = 0;
  if (want > 0.04 || faceYaw !== null) {
    const heading = want > 0.04 ? Math.atan2(wishX, wishZ) : faceYaw!;
    const error = wrap(heading - s.yaw);
    const swing = (want > 0.04 ? 1.9 + 1.7 * Math.min(1, want) : 1.1) * dt;
    s.yaw = wrap(s.yaw + clamp(error * near(6, dt), -swing, swing));
    speed = want > 0.04 ? want * Math.max(0, Math.cos(error)) ** 1.5 : 0;
  }
  s.speed += clamp(speed - s.speed, -2.6 * dt, 1.9 * dt);
  const gone = s.speed * dt;
  s.x += Math.sin(s.yaw) * gone;
  s.z += Math.cos(s.yaw) * gone;
  return gone + Math.abs(wrap(s.yaw - before)) * 0.3;
}

function liveSheep(
  flock: Flock,
  s: FlockSheep,
  bunch: Bunch,
  h: number,
  callers: readonly FlockCaller[],
  dt: number
) {
  const { dog, mode } = flock;
  const working = dog.job === 'outrun' || dog.job === 'drive';
  // How near the dog is, and whether it means it.
  const dogX = s.x - dog.x,
    dogZ = s.z - dog.z;
  const dogGap = Math.hypot(dogX, dogZ) || 1;
  const reach = working ? 9.5 : dog.speed > 0.6 ? 3 : 1.3;
  const press = clamp((reach - dogGap) / (reach * 0.78), 0, 1);
  s.fear += (press - s.fear) * near(press > s.fear ? 3.5 : 0.35, dt);

  let caller: FlockCaller | null = null,
    gap = Infinity;
  for (const c of callers) {
    const d = Math.hypot(s.x - c.x, s.z - c.z);
    if (d < gap) {
      gap = d;
      caller = c;
    }
  }

  let wishX = 0,
    wishZ = 0,
    face: number | null = null,
    eats = false;
  const shyAt = s.penned ? 1.3 : 2.9;
  const shy = caller ? clamp((shyAt - gap) / shyAt, 0, 1) : 0;
  const lies = sheepLies(s.index, h) && (mode === 'fold' ? s.penned : mode === 'graze');

  if (mode === 'drive' && !s.penned) {
    s.going = 0;
    wayTo(flock, s);
    const dx = _place.x - s.x,
      dz = _place.z - s.z,
      d = Math.hypot(dx, dz) || 1;
    // Those in front hold back a little and those behind press on, so they go as one.
    const ahead = clamp(((bunch.x - s.x) * -dx + (bunch.z - s.z) * -dz) / d / 3, -1, 1);
    const lift = smooth(s.fear, 0.12, 0.62);
    const pace = lift * (1.02 + 0.35 * s.fear) * (1 - 0.28 * ahead);
    const arrive = flock.toFold ? 1 : clamp(d / 1.5, 0, 1);
    wishX = (dx / d) * pace * arrive;
    wishZ = (dz / d) * pace * arrive;
    // A flock with a dog about closes up.
    const cx = bunch.x - s.x,
      cz = bunch.z - s.z,
      c = Math.hypot(cx, cz) || 1;
    const close = 0.75 * Math.max(s.fear, working ? 0.25 : 0) * clamp((c - 1.1) / 2.4, 0, 1);
    wishX += (cx / c) * close + (dogX / dogGap) * 0.9 * s.fear * smooth(4.2 - dogGap, 0, 2.6);
    wishZ += (cz / c) * close + (dogZ / dogGap) * 0.9 * s.fear * smooth(4.2 - dogGap, 0, 2.6);
    eats = s.fear < 0.08 && !working;
  } else if (mode === 'drive' || mode === 'fold') {
    // In the fold: to its own bed, and round to lie as it likes.
    const [bx, bz, yaw] = FOLD_BEDS[s.index];
    const dx = bx - s.x,
      dz = bz - s.z,
      d = Math.hypot(dx, dz);
    if (s.down === 0) {
      if (d > 0.22) {
        // Those behind are pressing in: the first ones make room.
        const pace = Math.min(mode === 'drive' ? 1.15 : 0.7, d * 1.3 + 0.12);
        wishX = (dx / d) * pace;
        wishZ = (dz / d) * pace;
      } else if (Math.abs(wrap(yaw - s.yaw)) > 0.12) face = yaw;
    }
  } else {
    // At grass: a few steps, a mouthful, a few steps more.
    s.wait -= dt;
    const leaving = s.x < FOLD.maxX + 0.5 && s.z < FOLD.maxZ;
    if (leaving) {
      // Out through the gap in the morning, as it comes free.
      s.going = s.wait <= 0 ? 2 : 0;
      s.steps = 0;
      const lined = Math.abs(s.z - FOLD_INSIDE[1]) < 0.75;
      [s.goX, s.goZ] = lined ? FOLD_APPROACH : FOLD_INSIDE;
    } else if (s.going === 0 && s.wait <= 0 && s.down === 0 && !lies) {
      s.plan += 1;
      placeOn(patchAt(h), s.index, _place);
      const dx = _place.x - s.x,
        dz = _place.z - s.z,
        d = Math.hypot(dx, dz);
      const far = d > 3.2;
      const way =
        Math.atan2(dx, dz) + (luck(s.index, s.plan * 3) - 0.5) * (far ? 0.5 : d > 1 ? 1.5 : 5);
      const long = far
        ? Math.min(d - 0.8, 2.2 + 2.5 * luck(s.index, s.plan * 3 + 1))
        : 0.35 + 0.75 * luck(s.index, s.plan * 3 + 1);
      s.goX = clamp(s.x + Math.sin(way) * long, SHEEP_FIELD.minX + 0.3, SHEEP_FIELD.maxX - 0.3);
      s.goZ = clamp(s.z + Math.cos(way) * long, SHEEP_FIELD.minZ + 0.3, SHEEP_FIELD.maxZ - 0.3);
      if (inFold(s.goX, s.goZ)) s.goX = FOLD.maxX + 1;
      s.going = far ? 2 : 1;
      s.steps = 0;
      s.wait = far
        ? 0.6 + 2 * luck(s.index, s.plan * 3 + 2)
        : 2.5 + 8 * luck(s.index, s.plan * 3 + 2) ** 1.5;
    }
    if (s.going) {
      const dx = s.goX - s.x,
        dz = s.goZ - s.z,
        d = Math.hypot(dx, dz);
      s.steps += dt;
      if (d < 0.12 || s.steps > 12) s.going = 0;
      else {
        const pace = Math.min(s.going === 2 ? 0.72 : 0.34, d * 1.6 + 0.08);
        wishX = (dx / d) * pace;
        wishZ = (dz / d) * pace;
      }
    }
    eats = s.going !== 2;
    // A dog going by at a run: heads up, and a step or two off its line.
    if (s.fear > 0.2) {
      wishX += (dogX / dogGap) * s.fear * 0.9;
      wishZ += (dogZ / dogGap) * s.fear * 0.9;
      eats = false;
    }
  }

  // Whoever walks at them is walked away from, towards the others.
  if (shy > 0 && s.down === 0 && caller) {
    const away = shy * (1.1 + 0.8 * Math.min(1, caller.speed));
    wishX += ((s.x - caller.x) / (gap || 1)) * away + (bunch.x - s.x) * 0.1 * shy;
    wishZ += ((s.z - caller.z) / (gap || 1)) * away + (bunch.z - s.z) * 0.1 * shy;
    s.going = 0;
    eats = false;
  }
  if (caller && gap < 7) {
    if (s.heed <= 0 && (caller.speed > 0.4 || gap < 3) && luck(s.index, s.plan + 300) > 0.25)
      s.heed = 2.2 + 3 * luck(s.index, s.plan + 301);
  }
  s.heed = Math.max(0, s.heed - dt);

  // Neighbours: room to graze in, a hand's breadth on the move, and never through one another.
  const room = mode === 'graze' ? 0.55 : 0.24;
  let overX = 0,
    overZ = 0;
  if (s.down === 0)
    for (const o of flock.sheep) {
      if (o === s) continue;
      if (Math.abs(o.x - s.x) + Math.abs(o.z - s.z) > 3) continue;
      for (let e = -1; e <= 1; e += 2)
        for (let f = -1; f <= 1; f += 2) {
          const dx = s.x + Math.sin(s.yaw) * HALF * e - o.x - Math.sin(o.yaw) * HALF * f,
            dz = s.z + Math.cos(s.yaw) * HALF * e - o.z - Math.cos(o.yaw) * HALF * f;
          const d = Math.hypot(dx, dz) || 1e-3,
            free = d - FLEECE * (s.scale + o.scale);
          if (free >= room) continue;
          const push = 0.24 * (1 - Math.max(0, free) / room) ** 2;
          // A grazer lets another be near; only its own way out is bent.
          if (wishX || wishZ) {
            wishX += (dx / d) * push;
            wishZ += (dz / d) * push;
          }
          if (free < 0) {
            const give = -free * (o.down > 0 ? 1 : 0.5);
            overX += (dx / d) * give;
            overZ += (dz / d) * give;
          }
        }
    }

  // Down and up again: once begun it is finished.
  const settled = s.speed < 0.02 && !wishX && !wishZ && face === null;
  const lowering = s.down > 0 && s.down < 1 ? s.wait > -900 && lies : lies && settled && shy === 0;
  s.down = clamp(s.down + (lowering ? dt / 3.4 : -dt / 2.6), 0, 1);
  if (s.down > 0) wishX = wishZ = 0;

  // Heads up before they go: nobody walks off with a mouth full of grass.
  const headUp = s.going === 2 || mode === 'drive' ? 1 - smooth(s.graze, 0.45, 0.9) : 1;
  let feet =
    s.down > 0 ? 0 : stepOut(s, wishX * headUp, wishZ * headUp, dt, s.down > 0 ? null : face);
  if (s.down > 0) s.speed = 0;
  if (overX || overZ) {
    const over = Math.hypot(overX, overZ),
      slide = Math.min(over, (0.7 + 7 * over) * dt);
    s.x += (overX / over) * slide;
    s.z += (overZ / over) * slide;
    feet += slide * 0.7;
  }
  for (let e = -1; e <= 1; e += 2) {
    walls(s.x + Math.sin(s.yaw) * HALF * e, s.z + Math.cos(s.yaw) * HALF * e, GIRTH * s.scale);
    s.x += _push.x * 0.6;
    s.z += _push.z * 0.6;
  }
  if (mode === 'drive' && flock.toFold && !s.penned && s.x < FOLD.maxX - 0.35 && s.z < FOLD.maxZ)
    s.penned = true;

  const trot = smooth(s.speed, 1, 1.7);
  s.run += (trot - s.run) * near(6, dt);
  s.phase =
    (s.phase +
      (feet / ((SHEEP_GAIT.cycle + (SHEEP_GAIT.run - SHEEP_GAIT.cycle) * s.run) * s.scale)) * PI2) %
    (PI2 * 64);
  const paced = clamp(feet / dt / 0.2, 0, 1);
  s.stride += (paced - s.stride) * near(9, dt);
  if (s.stride < 0.003) s.stride = 0;

  // The head.
  const bout = Math.sin(flock.time * (0.21 + 0.05 * luck(s.index, 5)) + s.index * 2.1);
  const deep =
    eats && s.heed === 0 && s.down === 0 && bout > -0.82 ? (s.going === 1 ? 0.86 : 1) : 0;
  s.graze += (deep - s.graze) * near(deep > s.graze ? 2.2 : 3.4, dt);
  if (s.graze < 0.002) s.graze = 0;
  s.nibble =
    0.5 + 0.5 * Math.sin(flock.time * 5.3 + Math.sin(flock.time * 2.1 + s.index) + s.index * 1.7);
  let look = 0;
  if (s.fear > 0.15 && working && s.speed < 0.5) look = wrap(Math.atan2(-dogX, -dogZ) - s.yaw);
  else if (s.heed > 0 && caller) look = wrap(Math.atan2(caller.x - s.x, caller.z - s.z) - s.yaw);
  else if (s.graze < 0.3 && s.stride < 0.3)
    look = 1.4 * (luck(s.index, 700 + Math.floor(flock.time / 3.4 + s.index * 0.37)) - 0.5);
  if (Math.abs(look) > 2.4) look = 0;
  s.look += (clamp(look, -1, 1) * (1 - 0.6 * s.stride) - s.look) * near(4.5, dt);
}

const TROT = 2.5;
const GALLOP = 5.4;
/** The dog's ground in one round of its feet at a speed: short in a creep, long at a gallop. */
export const dogCycle = (speed: number) =>
  0.5 + 0.42 * smooth(speed, 0.4, 2) + 1.15 * smooth(speed, 2.8, 4.6);

function sendDog(dog: FlockDog, job: DogJob) {
  dog.job = job;
  dog.since = 0;
  dog.drop = 0;
  dog.next = 2.5;
}

/** Start the dog on its work: behind the flock, against where it is wanted. */
function startDrive(flock: Flock, toFold: boolean, x: number, z: number) {
  flock.mode = 'drive';
  flock.toFold = toFold;
  flock.goalX = x;
  flock.goalZ = z;
  const b = bunchOf(flock);
  const { dog } = flock;
  const at = Math.atan2(dog.x - b.x, dog.z - b.z);
  const behind = Math.atan2(b.x - x, b.z - z);
  // From its post it goes out by the open side: the fold leaves no room on the other.
  dog.round = dog.z < b.z || wrap(behind - at) < 0 ? -1 : 1;
  sendDog(dog, 'outrun');
}

const _aim = { x: 0, z: 0, pace: 0, face: Number.NaN };
function goTo(x: number, z: number, pace: number, face = Number.NaN) {
  _aim.x = x;
  _aim.z = z;
  _aim.pace = pace;
  _aim.face = face;
}

function liveDog(flock: Flock, h: number, callers: readonly FlockCaller[], dt: number) {
  const { dog } = flock;
  dog.since += dt;
  const night = !isOut(h) && flock.mode === 'fold';
  const post = night ? DOG_NIGHT : DOG_POST;
  let sits = 0,
    lies = 0,
    creeps = 0,
    chin = 0,
    wag = 0,
    lookX = Number.NaN,
    lookZ = 0,
    lookY = 0.55;
  _aim.pace = 0;
  _aim.face = Number.NaN;
  const b = bunchOf(flock);

  if ((dog.job === 'outrun' || dog.job === 'drive') && !b.count) {
    flock.mode = 'fold';
    sendDog(dog, 'home');
  }
  if (dog.job === 'outrun') {
    const wide = Math.max(b.radius + 4.2, 6.2);
    const at = Math.atan2(dog.x - b.x, dog.z - b.z);
    const [gx, gz] = flock.toFold ? FOLD_APPROACH : [flock.goalX, flock.goalZ];
    const behind = Math.atan2(b.x - gx, b.z - gz);
    const left = wrap(behind - at) * dog.round;
    const to = left < 0 && left > -1 ? 0 : left < 0 ? left + PI2 : left;
    if (to < 0.32 || dog.since > 16) {
      sendDog(dog, 'drive');
      // At the back of them it drops flat, and they know it is there.
      dog.drop = 1.3;
      dog.next = 7;
    } else {
      const a = at + dog.round * Math.min(to, 0.75);
      goTo(
        clamp(b.x + Math.sin(a) * wide * 1.15, SHEEP_FIELD.minX, SHEEP_FIELD.maxX),
        clamp(b.z + Math.cos(a) * wide, SHEEP_FIELD.minZ, SHEEP_FIELD.maxZ),
        to < 0.9 ? 3.4 : GALLOP
      );
    }
    lookX = b.x;
    lookZ = b.z;
  } else if (dog.job === 'drive') {
    // The last of them go in at the mouth, so the dog keeps to the open side of them.
    const [gx, gz] = !flock.toFold
      ? [flock.goalX, flock.goalZ]
      : b.x < 81.5
        ? FOLD_INSIDE
        : FOLD_APPROACH;
    let ox = b.x - gx,
      oz = b.z - gz;
    const o = Math.hypot(ox, oz) || 1;
    ox /= o;
    oz /= o;
    if (!flock.toFold && (o < 1.4 || dog.since > 34)) {
      flock.mode = 'graze';
      sendDog(dog, 'home');
    }
    const stray = b.stray && b.radius > 3.4 + b.count * 0.12 ? b.stray : null;
    if (stray) {
      const sx = stray.x - b.x,
        sz = stray.z - b.z,
        d = Math.hypot(sx, sz) || 1;
      goTo(stray.x + (sx / d) * 2.3 + ox, stray.z + (sz / d) * 2.3 + oz, 3.2);
    } else {
      // To and fro behind them, so that neither wing hangs back.
      const weave = Math.sin(dog.since * 0.85) * (b.radius * 0.55 + 0.5);
      const back = b.radius + 2.1;
      goTo(b.x + ox * back - oz * weave, b.z + oz * back + ox * weave, 1.35);
    }
    _aim.x = clamp(_aim.x, SHEEP_FIELD.minX, SHEEP_FIELD.maxX);
    _aim.z = clamp(_aim.z, SHEEP_FIELD.minZ, SHEEP_FIELD.maxZ);
    // It never follows them in: the gap is where it stands.
    if (_aim.z < FOLD.maxZ + 0.4 && _aim.x < FOLD.maxX + 0.7) {
      _aim.x = FOLD.maxX + 0.7;
      _aim.z = clamp(_aim.z, FOLD.mouth.minZ + 0.4, FOLD.mouth.maxZ - 0.4);
    }
    const left = Math.hypot(_aim.x - dog.x, _aim.z - dog.z);
    if (left > 5) _aim.pace = 4.2;
    else if (left > 2.4) _aim.pace = Math.max(_aim.pace, TROT);
    creeps = 1 - smooth(dog.speed, 1.5, 2.4);
    dog.next -= dt;
    if (dog.drop > 0) {
      dog.drop -= dt;
      _aim.pace = 0;
      lies = 1;
    } else if (dog.next <= 0 && left < 1.6) {
      dog.drop = 0.9 + 0.7 * luck(77, Math.floor(flock.time));
      dog.next = 6 + 3 * luck(78, Math.floor(flock.time));
    }
    lookX = b.x;
    lookZ = b.z;
  } else if (dog.job === 'home') {
    const d = Math.hypot(post.x - dog.x, post.z - dog.z);
    if (d < 0.18 || dog.since > 25) {
      if (Math.abs(wrap(post.yaw - dog.yaw)) < 0.12) sendDog(dog, 'rest');
      else _aim.face = post.yaw;
    } else goTo(post.x, post.z, Math.min(TROT, 0.3 + d * 1.4));
  } else if (dog.job === 'come' || dog.job === 'stay') {
    const who = callers[0];
    if (!who || dog.since > (dog.job === 'come' ? 14 : 26)) sendDog(dog, 'home');
    else {
      const dx = dog.x - who.x,
        dz = dog.z - who.z,
        d = Math.hypot(dx, dz) || 1;
      // It stops a stride short of you, or at the rail if you are over the fence.
      const x = clamp(who.x + (dx / d) * 1.35, SHEEP_FIELD.minX - 0.1, SHEEP_FIELD.maxX + 0.1),
        z = clamp(who.z + (dz / d) * 1.35, SHEEP_FIELD.minZ - 0.15, SHEEP_FIELD.maxZ + 0.1);
      const left = Math.hypot(x - dog.x, z - dog.z);
      if (dog.job === 'come' && left < 0.3) {
        sendDog(dog, 'stay');
        flock.voice = 'dog';
      } else if (dog.job === 'stay' && left > 2.2) {
        // You walk on, and it comes along, for as long as it had left.
        const { since } = dog;
        sendDog(dog, 'come');
        dog.since = Math.min(since, 8);
      }
      if (dog.job === 'come') goTo(x, z, clamp(left * 1.5 + 0.5, 0.8, GALLOP));
      else {
        _aim.face = Math.atan2(who.x - dog.x, who.z - dog.z);
        sits = 1;
        wag = 1;
      }
      lookX = who.x;
      lookZ = who.z;
      lookY = 1.6;
    }
  } else {
    // At its post: down, watching them, and asleep when they are.
    lies = 1;
    const slot = Math.floor(flock.time / 6.5);
    if (night && (h > 20.6 || h < 5)) chin = luck(61, slot) > 0.12 ? 1 : 0;
    else if (luck(62, slot) > 0.8) chin = 1;
    const who = callers[0];
    if (who && Math.hypot(who.x - dog.x, who.z - dog.z) < 8) {
      lookX = who.x;
      lookZ = who.z;
      lookY = 1.5;
      chin = 0;
      wag = 0.6 * smooth(6 - Math.hypot(who.x - dog.x, who.z - dog.z), 0, 3);
    } else if (!night) {
      lookX = b.x + 3 * (luck(63, slot) - 0.5);
      lookZ = b.z;
    }
    const away = Math.hypot(post.x - dog.x, post.z - dog.z);
    if (away > 0.5 && dog.since > 0.5) sendDog(dog, 'home');
  }

  // It is up on its feet before it goes, and stopped before it lies.
  const moving = _aim.pace > 0;
  const quick = dog.job === 'rest' ? 2.2 : 5.5;
  dog.lie = clamp(dog.lie + (lies && dog.speed < 0.7 ? 1 : -1) * quick * 0.55 * dt, 0, 1);
  dog.sit = clamp(dog.sit + (sits && dog.speed < 0.15 ? 1 : -1) * 2.4 * dt, 0, 1);
  dog.creep += (creeps - dog.creep) * near(4, dt);
  dog.chin += (chin * (dog.lie > 0.98 ? 1 : 0) - dog.chin) * near(2, dt);
  dog.wag += (wag - dog.wag) * near(3, dt);
  let want = 0,
    heading = dog.yaw;
  if (moving) {
    // The open gate is walked round, never through.
    const [roundX, roundZ] = [WING_END[0] + 0.75, WING_END[1] + 0.35];
    if (
      behindWing(dog.x, dog.z) !== behindWing(_aim.x, _aim.z) &&
      Math.hypot(dog.x - roundX, dog.z - roundZ) > 0.5
    ) {
      _aim.x = roundX;
      _aim.z = roundZ;
    }
    const dx = _aim.x - dog.x,
      dz = _aim.z - dog.z,
      d = Math.hypot(dx, dz);
    if (d > 0.1) {
      let wx = dx / d,
        wz = dz / d;
      // Round a sheep, not over it.
      if (dog.job !== 'drive')
        for (const s of flock.sheep) {
          if (inFold(s.x, s.z)) continue;
          const ex = dog.x - s.x,
            ez = dog.z - s.z,
            e = Math.hypot(ex, ez) || 1;
          if (e > 2.2) continue;
          const by = (1 - e / 2.2) * 1.5;
          const side = Math.sign(ex * wz - ez * wx) || 1;
          wx += (ex / e) * by * 0.5 + wz * side * by * 0.7;
          wz += (ez / e) * by * 0.5 - wx * side * by * 0.7;
        }
      heading = Math.atan2(wx, wz);
      want = Math.min(_aim.pace, 0.35 + d * 2.4);
    }
  } else if (Number.isFinite(_aim.face)) heading = _aim.face;
  const up = (1 - dog.lie) * (1 - dog.sit) > 0.75 || dog.speed > 0.1;
  const before = dog.yaw;
  if (up || Number.isFinite(_aim.face)) {
    const error = wrap(heading - dog.yaw);
    const swing = (moving ? 4.6 : 2.6) * dt;
    dog.yaw = wrap(dog.yaw + clamp(error * near(9, dt), -swing, swing));
    want *= Math.max(0.12, Math.cos(error));
  }
  dog.speed += clamp((up ? want : 0) - dog.speed, -9 * dt, 6 * dt);
  if (dog.speed < 0.01 && !moving) dog.speed = 0;
  const gone = dog.speed * dt;
  dog.x += Math.sin(dog.yaw) * gone;
  dog.z += Math.cos(dog.yaw) * gone;
  walls(dog.x, dog.z, DOG_GIRTH);
  dog.x += _push.x;
  dog.z += _push.z;
  dog.phase =
    (dog.phase + ((gone + Math.abs(wrap(dog.yaw - before)) * 0.22) / dogCycle(dog.speed)) * PI2) %
    (PI2 * 64);

  let look = 0,
    nod = 0;
  if (Number.isFinite(lookX)) {
    const dx = lookX - dog.x,
      dz = lookZ - dog.z;
    look = wrap(Math.atan2(dx, dz) - dog.yaw);
    if (Math.abs(look) > 2.2) look = 0;
    nod = Math.atan2(lookY - 0.55, Math.hypot(dx, dz) + 0.3);
  }
  dog.look += (clamp(look, -1.15, 1.15) * (1 - dog.chin) - dog.look) * near(5, dt);
  dog.nod += (clamp(nod, -0.3, 0.7) * (1 - dog.chin) - dog.nod) * near(5, dt);
}

export const FLOCK_STEP = 1 / 30;

function live(flock: Flock, h: number, callers: readonly FlockCaller[], dt: number) {
  flock.time += dt;
  const b = bunchOf(flock);
  for (const s of flock.sheep) liveSheep(flock, s, b, h, callers, dt);
  liveDog(flock, h, callers, dt);
}

/** What the hour asks for, when it has come round to it. */
function calls(flock: Flock, from: number, to: number) {
  const passed = (at: number) => from < at && to >= at && to - from < 1;
  if (passed(DOG_HOURS.out) || (flock.mode === 'fold' && isOut(to))) {
    flock.mode = 'graze';
    for (const s of flock.sheep) {
      s.penned = false;
      // Out one after another, the nearest to the gap first.
      s.wait = 1 + Math.hypot(s.x - FOLD.maxX, s.z - FOLD_INSIDE[1]) * 2.2;
    }
    sendDog(flock.dog, 'home');
  }
  for (const at of DOG_HOURS.turns)
    if (passed(at) && flock.mode === 'graze') {
      const [gx, gz] = GRAZING[patchAt(at + 0.01) % GRAZING.length];
      startDrive(flock, false, gx, gz);
    }
  if (!isOut(to) && flock.mode !== 'fold' && !(flock.mode === 'drive' && flock.toFold))
    startDrive(flock, true, FOLD_APPROACH[0], FOLD_APPROACH[1]);
}

const NOBODY: readonly FlockCaller[] = [];
/** Everybody where this hour would have them, at once; work that is under way is played up to it. */
export function settleFlock(flock: Flock, hour: number): void {
  const h = hourOfDay(hour);
  flock.owed = 0;
  flock.voice = '';
  flock.time = 100 + h * 7;
  const start = [DOG_HOURS.out, ...DOG_HOURS.turns, DOG_HOURS.in].find(
    (at) => h >= at && h < at + WORK_HOURS
  );
  const from = start === undefined ? h : start - 0.02;
  const out = isOut(from);
  flock.mode = out ? 'graze' : 'fold';
  flock.toFold = !out;
  for (const s of flock.sheep) {
    const bed = FOLD_BEDS[s.index];
    if (out) placeOn(patchAt(from), s.index, _place);
    s.x = out ? _place.x : bed[0];
    s.z = out ? _place.z : bed[1];
    s.yaw = out
      ? 1.9 + 2.6 * (luck(s.index, Math.floor(h) + 20) - 0.5) + (s.index % 4 === 0 ? 2.6 : 0)
      : bed[2];
    s.penned = !out;
    s.down = sheepLies(s.index, from) ? 1 : 0;
    s.graze = out && !s.down && s.index % 5 !== 2 ? 1 : 0;
    s.speed = s.stride = s.run = s.fear = s.heed = s.look = 0;
    s.going = 0;
    s.wait = 6 * luck(s.index, 11);
    s.plan = Math.floor(h) * 7;
  }
  Object.assign(flock.dog, out ? DOG_POST : DOG_NIGHT);
  sendDog(flock.dog, 'rest');
  Object.assign(flock.dog, {
    speed: 0,
    lie: 1,
    sit: 0,
    creep: 0,
    chin: 0,
    look: 0,
    nod: 0,
    wag: 0,
  });
  flock.hour = from;
  const seconds = start === undefined ? 5 : (h - from) * SECONDS_PER_HOUR;
  const dt = FLOCK_STEP * 1.5;
  for (let t = 0; t < seconds; t += dt) {
    const now = start === undefined ? h : from + (t + dt) / SECONDS_PER_HOUR;
    calls(flock, flock.hour, now);
    flock.hour = now;
    live(flock, now, NOBODY, dt);
  }
  flock.hour = h;
  flock.voice = '';
}

/** Seconds the game admitted; whole steps only, so any frame rate lives the same day. */
export function stepFlock(
  flock: Flock,
  seconds: number,
  hour: number,
  callers: readonly FlockCaller[] = NOBODY
): void {
  flock.voice = '';
  if (!(seconds > 0)) return;
  const h = hourOfDay(hour);
  // Midnight is an hour like any other: the day begins again below it.
  calls(flock, h < flock.hour ? flock.hour - 24 : flock.hour, h);
  flock.hour = h;
  flock.owed += Math.min(seconds, 0.25);
  while (flock.owed + 1e-9 >= FLOCK_STEP) {
    flock.owed -= FLOCK_STEP;
    live(flock, h, callers, FLOCK_STEP);
  }
}

/** "Come here": it leaves its post and comes; from its work it comes when the work is done. */
export function callDog(flock: Flock): boolean {
  const { job } = flock.dog;
  if (job === 'outrun' || job === 'drive') return false;
  if (job === 'stay') {
    flock.dog.since = 0;
    flock.dog.wag = 1;
    flock.voice = 'dog';
  } else sendDog(flock.dog, 'come');
  return true;
}
