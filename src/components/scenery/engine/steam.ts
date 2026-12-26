import {
  createAlignmentSample,
  createRailwayTrainPose,
  RAILWAY,
  RAILWAY_CONSIST,
  RAILWAY_LENGTH,
  RAILWAY_LEVELS,
  RAILWAY_TIMETABLE,
  sampleOffset,
  sampleRailwayTrain,
  trackOffset,
} from '../../../constants/railwayLayout';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';
import { WIND_UNIFORMS } from '../WindDriver';
import { plumeSource, type PlumeSource, type PlumeStyle, type Puff } from '../../trouble/plume';
import { ENGINE } from './engineLayout';

/**
 * STEAM AND SMOKE IN THE WIND (D10): the engine's exhaust, her safety valves,
 * her cylinder cocks, and every chimney in the village.
 *
 * Nothing is remembered between frames. A puff is born on a fixed beat of the
 * train's own clock, where the chimney stood at that beat, and everything about
 * it follows from its age: it shoots up, slows, and is carried off by the wind.
 * A paused game, a held frame and a picture taken twice all show the same steam,
 * and a passing train leaves its steam behind it in the air (D-122).
 */

/** Real seconds in a game hour at the standard pace: the clock steam lives by. */
export const SECONDS_PER_HOUR = 3600 / STANDARD_GAME_SPEED;
/** Metres a second of drift for each metre of sway the wind gives a tree. */
const WIND_SPEED = 8.5;

const hash = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number, from: number, to: number) => {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Metres gone after `t` seconds from a speed that dies away over `slows` seconds. */
const coast = (speed: number, slows: number, t: number) =>
  speed * slows * (1 - Math.exp(-t / slows));

interface Breath extends PlumeStyle {
  /** Seconds over which the first rush dies, and the lift that is left. */
  readonly slows: number;
  readonly lift: number;
  /** How far through its life a puff has whitened. */
  readonly whitens: number;
}
const breath = (style: Partial<Breath> & Pick<Breath, 'puffs' | 'life' | 'size' | 'alpha'>) => ({
  speed: [0, 1, 0] as const,
  drag: 0,
  pull: 0,
  stretch: 1,
  wander: 0.5,
  mouth: 0.04,
  fade: 1.3,
  from: '#f3f4f3',
  to: '#e4e7e8',
  light: 1.2,
  slows: 0.7,
  lift: 0.6,
  whitens: 0.05,
  ...style,
});

/**
 * Where a puff has got to: `rush` up at first, then lift and wind. The wind
 * wavers a little as each puff leaves, so a plume bends and never runs straight.
 */
function carry(style: Breath, rush: number, born: number, age: number, n: number, out: Puff) {
  const { value: dir } = WIND_UNIFORMS.uWindDir;
  const speed = WIND_UNIFORMS.uWindStrength.value * WIND_SPEED;
  const veer = 0.2 * Math.sin(born * 0.53) + 0.11 * Math.sin(born * 1.31 + 2);
  const c = Math.cos(veer);
  const s = Math.sin(veer);
  // It takes the wind about a second to have it.
  const drift =
    speed * (0.85 + 0.15 * Math.sin(born * 0.9)) * (age - (1 - Math.exp(-age / 0.9)) * 0.9);
  const k = age / style.life;
  const wide = style.wander * k;
  out.x += (dir.x * c - dir.y * s) * drift + (hash(n, 2) - 0.5) * 2 * wide;
  out.z += (dir.x * s + dir.y * c) * drift + (hash(n, 3) - 0.5) * 2 * wide;
  out.y += coast(rush, style.slows, age) + style.lift * age + (hash(n, 4) - 0.5) * wide;
  out.age = k;
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * Math.pow(k, 0.62)) *
    (0.82 + 0.36 * hash(n, 6));
  // It is clear at the lip, whitens at once, and thins as it spreads.
  out.alpha = style.alpha * smooth(k, 0, style.whitens) * Math.pow(1 - k, style.fade);
  out.turn = hash(n, 7) * 6.283 + (hash(n, 8) - 0.5) * 0.5 * age;
  out.shape = Math.floor(hash(n, 9) * 4) % 4;
}

/**
 * The beat puff `i` was born on, and how old it is now. A puff keeps its place in
 * the row for its whole life, so drawing every other one drops the same half throughout.
 */
function bornAt(style: PlumeStyle, time: number, seed: number, i: number) {
  const beat = style.life / style.puffs;
  const newest = Math.floor(time / beat + seed);
  const n = newest - ((((newest - i) % style.puffs) + style.puffs) % style.puffs);
  _birth.n = n;
  _birth.at = (n - seed) * beat;
  _birth.age = time - _birth.at;
}
const _birth = { n: 0, at: 0, age: 0 };

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

const EXHAUST: Breath = breath({
  puffs: 56,
  life: 5.5,
  whitens: 0.015,
  size: [0.24, 1.9],
  alpha: 0.5,
  wander: 0.7,
  to: '#dfe2e3',
});
const VALVES: Breath = breath({
  puffs: 14,
  life: 1.5,
  size: [0.07, 0.55],
  alpha: 0.42,
  wander: 0.16,
  mouth: 0.1,
  slows: 0.5,
  lift: 0.3,
});
const COCKS: Breath = breath({
  puffs: 56,
  life: 3.6,
  size: [0.07, 1.5],
  alpha: 0.3,
  wander: 0.8,
  slows: 0.35,
  lift: 0.16,
  fade: 1.6,
});

const _pose = createRailwayTrainPose();
const _next = createRailwayTrainPose();
const _place = createAlignmentSample();
const ENGINE_LENGTH = RAILWAY_CONSIST[0].length;
/** Seconds after the start with the cocks open. */
const COCKS_OPEN = 5;
const { periodHours, standHours } = RAILWAY_TIMETABLE;

/** Where a point of the engine stood at a second of the train's clock, and what she was doing. */
function engineAt(seconds: number, x: number, z: number) {
  sampleRailwayTrain(seconds / SECONDS_PER_HOUR, _pose);
  sampleRailwayTrain((seconds + 0.05) / SECONDS_PER_HOUR, _next);
  _was.speed = _pose.visible ? Math.abs(_next.headS - _pose.headS) / 0.05 : 0;
  if (_was.speed > 40) _was.speed = 0;
  const s = _pose.headS - _pose.direction * (ENGINE_LENGTH / 2 - z);
  sampleOffset(s, trackOffset(_pose.track), _place);
  const fx = _place.dirX * _pose.direction;
  const fz = _place.dirZ * _pose.direction;
  _was.x = _place.x + fz * x;
  _was.z = _place.z - fx * x;
  _was.fx = fx;
  _was.fz = fz;
  _was.leftX = fz;
  _was.leftZ = -fx;
  // Inside a tunnel the roof keeps it.
  _was.open = _pose.visible && s > RAILWAY.boreDepth && s < RAILWAY_LENGTH - RAILWAY.boreDepth;
}
const _was = { x: 0, z: 0, fx: 0, fz: 0, leftX: 0, leftZ: 0, speed: 0, open: false };

function begin(source: PlumeSource, i: number, x: number, y: number, z: number, out: Puff) {
  bornAt(source.style, source.time, source.seed, i);
  engineAt(_birth.at, x, z);
  out.alive = _was.open;
  out.x = _was.x;
  out.y = RAILWAY_LEVELS.railTop + y;
  out.z = _was.z;
  return out.alive;
}

function exhaust(source: PlumeSource, i: number, out: Puff): Puff {
  const { chimney, wheelRadius } = ENGINE;
  if (!begin(source, i, chimney.x, chimney.y, chimney.z, out)) return out;
  const { n, at, age } = _birth;
  const { phase, headS } = _pose;
  const { speed, fx, fz } = _was;
  // Four beats to a turn of the wheels. They part the plume at walking pace and
  // run together as she gathers speed.
  const beat = 0.5 + 0.5 * Math.cos((headS / wheelRadius) * 4);
  const beats = 1 - smooth(speed, 2.5, 6);
  const working = phase === 'departing' ? 1 : phase === 'arriving' ? 0.34 : 0;
  const pull = working * (1 - beats * 0.8 * (1 - beat));
  carry(source.style as Breath, 1.6 + 2.6 * pull + 0.1 * speed * working, at, age, n, out);
  // The puff keeps some of the train's way at first.
  const onward = coast(speed, 0.22, age);
  out.x += fx * onward;
  out.z += fz * onward;
  // Close together at a stand, so each is thinner; larger and whiter when she
  // works, and a beat bursts wide as it leaves the lip.
  out.alpha *= 0.5 + 0.36 * pull;
  out.size *= 0.72 + 0.4 * pull;
  out.size += 0.3 * pull * (1 - Math.exp(-age / 0.13));
  return out;
}

function valves(source: PlumeSource, i: number, out: Puff): Puff {
  const at = ENGINE.valves;
  if (!begin(source, i, at.x + (i % 2 ? 0.11 : -0.11), at.y, at.z, out)) return out;
  // They lift while she stands and has steam to spare, and shut as she starts.
  const lift = _pose.phase === 'standing' ? 0.55 + 0.45 * Math.sin(_birth.at * 0.7) ** 2 : 0;
  if (lift <= 0) {
    out.alive = false;
    return out;
  }
  carry(source.style as Breath, 2.4 * lift, _birth.at, _birth.age, _birth.n, out);
  out.alpha *= lift;
  return out;
}

function cocks(source: PlumeSource, i: number, out: Puff): Puff {
  const { drivingX, cylinder } = ENGINE;
  const side = i % 2 ? 1 : -1;
  if (!begin(source, i, side * drivingX, 0.4, cylinder.z1 - 0.12, out)) return out;
  const { n, at, age } = _birth;
  const hour = at / SECONDS_PER_HOUR;
  const since =
    (hour - Math.round(hour / periodHours) * periodHours - standHours / 2) * SECONDS_PER_HOUR;
  const open = smooth(since, 0, 0.3) * (1 - smooth(since, COCKS_OPEN - 1.5, COCKS_OPEN));
  if (_pose.phase !== 'departing' || open <= 0) {
    out.alive = false;
    return out;
  }
  // The platform's wall turns it upwards on that side.
  carry(source.style as Breath, side > 0 ? 1.1 : 0.4, at, age, n, out);
  // Thrown out in jets, a turn of the wheels between them, low to the side; then
  // it lies along the ballast and she draws away from it.
  const jet = 0.5 + hash(n, 11);
  const outward = coast((side > 0 ? 1.7 : 4.2) * jet, 0.5, age) * side;
  const ahead = coast(2.4 * (hash(n, 12) - 0.25), 0.5, age);
  out.alpha *= 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((_pose.headS / ENGINE.wheelRadius) * 2 + side));
  out.x += _was.leftX * outward + _was.fx * ahead;
  out.z += _was.leftZ * outward + _was.fz * ahead;
  out.alpha *= open;
  return out;
}

export const createEngineSteam = (): PlumeSource[] => [
  { ...plumeSource(EXHAUST, 0), sample: exhaust },
  { ...plumeSource(VALVES, 0.37), sample: valves },
  { ...plumeSource(COCKS, 0.71), sample: cocks },
];
export const ENGINE_STEAM_PUFFS = EXHAUST.puffs + VALVES.puffs + COCKS.puffs;

/** Set the engine's steam to a world hour. Nothing is in the air long after she has gone. */
export function stepEngineSteam(sources: readonly PlumeSource[], hour: number): void {
  const time = hour * SECONDS_PER_HOUR;
  sampleRailwayTrain(hour, _pose);
  sampleRailwayTrain(hour - EXHAUST.life / SECONDS_PER_HOUR, _next);
  const about = _pose.visible || _next.visible;
  for (const source of sources) {
    source.time = time;
    source.strength = about ? 1 : 0;
  }
}

// ---------------------------------------------------------------------------
// Chimneys
// ---------------------------------------------------------------------------

const HEARTH: Breath = breath({
  puffs: 26,
  life: 9,
  size: [0.17, 1.5],
  alpha: 0.62,
  wander: 0.5,
  fade: 1.15,
  slows: 1.1,
  lift: 0.55,
  from: '#a9adb1',
  to: '#c9ced2',
  light: 1,
});
/** The forge burns coal: darker at the pot and a little fuller. */
const FORGE: Breath = { ...HEARTH, size: [0.22, 1.7], alpha: 0.6, from: '#96999c', to: '#c6cace' };
export const CHIMNEY_PUFFS = HEARTH.puffs;

function chimney(source: PlumeSource, i: number, out: Puff): Puff {
  bornAt(source.style, source.time, source.seed, i);
  const { n, at, age } = _birth;
  out.alive = true;
  out.x = source.x + (hash(n, 5) - 0.5) * 0.08;
  out.y = source.y;
  out.z = source.z;
  // One wind over the whole village: every plume bends with the same gust.
  carry(source.style as Breath, 1.05, at, age, n + source.seed * 1000, out);
  // A fire breathes: now a little more, now a little less.
  const fire = 0.75 + 0.25 * Math.sin(at * 0.37 + source.seed * 9);
  out.alpha *= source.strength * fire;
  out.size *= 0.7 + 0.3 * source.strength;
  return out;
}

export const createChimneySource = (
  kind: 'home' | 'pub' | 'forge',
  offset: number
): PlumeSource => ({
  ...plumeSource(kind === 'forge' ? FORGE : HEARTH, (offset * 0.618) % 1),
  sample: chimney,
});

// ---------------------------------------------------------------------------
// The mill's own stack (B21)
// ---------------------------------------------------------------------------

/** Clean, warm, damp air from the sifters: it whitens a little above the lip and is soon gone. */
const VAPOUR: Breath = breath({
  puffs: CHIMNEY_PUFFS,
  life: 7,
  size: [0.42, 1.55],
  alpha: 0.34,
  wander: 0.55,
  fade: 1.5,
  slows: 1.3,
  lift: 0.5,
  whitens: 0.1,
  from: '#ffffff',
  to: '#f1f4f6',
  light: 1.35,
});

/** A plume that starts and stops with a fan, on the plume's own clock. */
export interface StackSource extends PlumeSource {
  stopped: number;
  started: number;
}
/** Seconds the fan takes to run up or down. */
const FAN_S = 3;
/** Long before any clock begins. */
const EVER = -1e12;

/** How hard the fan blew when a puff left, 0 to 1. */
function draughtAt({ stopped, started }: StackSource, at: number): number {
  const up = smooth(at, started, started + FAN_S);
  const down = 1 - smooth(at, stopped, stopped + FAN_S);
  if (stopped > started) return up * down;
  return at < started ? down : up;
}

function stackVapour(source: PlumeSource, i: number, out: Puff): Puff {
  bornAt(source.style, source.time, source.seed, i);
  const { n, at, age } = _birth;
  const draught = draughtAt(source as StackSource, at);
  out.alive = draught > 0;
  if (!out.alive) return out;
  out.x = source.x + (hash(n, 5) - 0.5) * 0.3;
  out.y = source.y;
  out.z = source.z + (hash(n, 9) - 0.5) * 0.3;
  carry(source.style as Breath, 1.9 * draught, at, age, n + 400, out);
  out.alpha *= draught * (0.8 + 0.2 * Math.sin(at * 0.61));
  return out;
}

/** Nothing comes out until `stepStack` has said what the fan does. */
export const createStackSource = (x: number, y: number, z: number): StackSource => ({
  ...plumeSource(VAPOUR, 0.43),
  x,
  y,
  z,
  sample: stackVapour,
  stopped: EVER,
  started: EVER,
});

/**
 * Tell the stack whether its fan runs. What is in the air when it stops drifts off
 * and nothing follows it. The first word, or a clock set back to before the last
 * change (a seek, a load), counts as if it had always been so.
 */
export function stepStack(source: StackSource, running: boolean): void {
  const { time } = source;
  const changed = running === source.stopped > source.started;
  if (source.strength === 0 || time < Math.max(source.stopped, source.started)) {
    source.strength = 1;
    source.started = EVER;
    source.stopped = running ? EVER - FAN_S : EVER + FAN_S;
  } else if (changed && running) source.started = time;
  else if (changed) source.stopped = time;
}
