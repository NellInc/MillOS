/**
 * THE FARM'S ROUND FOR BRAN (art entry B24): the tractor stands with its trailer
 * under the chute while the mill makes a load, takes it across to the farm, tips
 * it in the cattle's trough, and comes back when there is more to fetch.
 *
 * WHAT IS COUNTED. The farm's share of the plant's own `byproductKg`: read, never
 * written. At every moment
 *
 *     made = tipped at the farm + on the trailer + in the hopper
 *
 * so the trailer fills as fast as the mills work, and a stopped line stops it.
 *
 * It gives way to everything. Fixed steps, no chance, no clock, no store. Time is
 * seconds of the mill's standard pace.
 */
import {
  BRAN_TRAILER,
  branRoads,
  FARM_TRACTOR,
  FILL_STAND,
  TIP_STAND,
  TRACTOR_STAND,
} from '../constants/branLayout';
import { clearTo } from './feedTankerRound';
import { createRoadPose, sampleRoad, type RoadPath } from './vehicles/roadPath';
import type { TrafficBody, Walker } from './vehicles/valleyTraffic';

/** Kilos in a full trailer: some two and a half cubic metres of bran, heaped. */
export const BRAN_LOAD_KG = 600;
/** What the chute lets down in a second while the hopper has any. */
const POUR = 14;
/** It sets out for the mill once this much waits. */
const SEND_FOR_KG = 200;

export type BranStage = 'stand' | 'toMill' | 'fill' | 'toTrough' | 'tip' | 'toStand';

export interface BranRound {
  stage: BranStage;
  /** Seconds in this stage. */
  t: number;
  s: number;
  v: number;
  /** Metres rolled. */
  rolled: number;
  braking: boolean;
  /** Seconds it has stood for somebody. */
  waited: number;
  board: number;
  taken: number;
  made: number;
  pouring: boolean;
  trips: number;
  /** The trailer's axle on the ground: drawn along by the pin, wherever the tractor goes. */
  axleX: number;
  axleZ: number;
  spare: number;
}

export interface BranWorld {
  /** The farm's share of the plant's count. */
  readonly made: number;
  readonly bodies: readonly TrafficBody[];
  readonly walkers: readonly Walker[];
}

/** Tipping, in seconds: up, held while it slides, and down. */
export const TIP = { up: 6, held: 5.5, down: 4.5, off: 1.5 } as const;
export const TIP_SECONDS = 1 + TIP.up + TIP.held + TIP.down + TIP.off;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};
/** How far the body is over: 0 flat, 1 against its stop. */
export function tipped({ stage, t }: BranRound): number {
  if (stage !== 'tip') return 0;
  const from = t - 1;
  return ease(from / TIP.up) * (1 - ease((from - TIP.up - TIP.held) / TIP.down));
}
/** How much of the load has slid out. */
export function tippedOut({ stage, t }: BranRound): number {
  return stage === 'tip' ? ease((t - 1 - TIP.up * 0.52) / (TIP.up * 0.48 + TIP.held * 0.55)) : 0;
}
export const inHopper = ({ made, taken }: BranRound): number => Math.max(0, made - taken);

/** The leg it is driving, or null while it stands. */
export function branLeg(stage: BranStage): RoadPath | null {
  return stage === 'toMill' || stage === 'toTrough' || stage === 'toStand'
    ? branRoads()[stage]
    : null;
}

const pin = { x: 0, z: 0 };
const place = createRoadPose();
/** The tractor's axle and heading, driving or standing. */
export function tractorPlace(round: BranRound, out: { x: number; z: number; yaw: number }) {
  const road = branLeg(round.stage);
  if (road) sampleRoad(road, round.s, place);
  const at = road
    ? place
    : round.stage === 'fill'
      ? FILL_STAND
      : round.stage === 'tip'
        ? TIP_STAND
        : TRACTOR_STAND;
  out.x = at.x;
  out.z = at.z;
  out.yaw = road ? place.yaw : 0;
  return out;
}

const now = { x: 0, z: 0, yaw: 0 };
/** Draws the trailer's axle after the pin. */
function draw(round: BranRound) {
  tractorPlace(round, now);
  pin.x = now.x - Math.sin(now.yaw) * BRAN_TRAILER.hitch;
  pin.z = now.z - Math.cos(now.yaw) * BRAN_TRAILER.hitch;
  const dx = round.axleX - pin.x;
  const dz = round.axleZ - pin.z;
  const far = Math.hypot(dx, dz);
  round.axleX = pin.x + (dx / far) * BRAN_TRAILER.draw;
  round.axleZ = pin.z + (dz / far) * BRAN_TRAILER.draw;
}
/** Sets the trailer as it would have come along behind: driven there over the last metres. */
export function settleTrailer(round: BranRound) {
  const { s } = round;
  const from = branLeg(round.stage) ? Math.max(0, s - 24) : s;
  round.s = from;
  tractorPlace(round, now);
  round.axleX = now.x - Math.sin(now.yaw) * (BRAN_TRAILER.hitch + BRAN_TRAILER.draw);
  round.axleZ = now.z - Math.cos(now.yaw) * (BRAN_TRAILER.hitch + BRAN_TRAILER.draw);
  for (let at = from; at < s; at += 0.1) {
    round.s = at;
    draw(round);
  }
  round.s = s;
  draw(round);
}

/** As it stands at a moment nobody has watched it come to: under the chute, part loaded. */
export function branRoundAt(made: number): BranRound {
  const all = Number.isFinite(made) ? Math.max(0, made) : 0;
  const trips = Math.floor(all / BRAN_LOAD_KG);
  const round: BranRound = {
    stage: 'fill',
    t: 0,
    s: 0,
    v: 0,
    rolled: 0,
    braking: false,
    waited: 0,
    board: all - trips * BRAN_LOAD_KG,
    taken: all,
    made: all,
    pouring: false,
    trips,
    axleX: 0,
    axleZ: 0,
    spare: 0,
  };
  settleTrailer(round);
  return round;
}

const STEP = 1 / 30;
const BRAKE = 1.5;
const HARDEST = 4;
/** Somebody who stands in its way for good, and for whom it is no way round: it goes on. */
const PATIENCE = 25;

const point = createRoadPose();
const foot = { x: 0, z: 0, yaw: 0, halfLength: 0.3, halfWidth: 0.35 };
function openSpeed({ s, v }: BranRound, road: RoadPath, world: BranWorld): number {
  const lead = FARM_TRACTOR.front;
  const reach = (v * v) / (2 * BRAKE) + v * 0.9 + 5;
  let fastest = Infinity;
  for (const body of world.bodies) {
    const clear = clearTo(road, s, lead, FARM_TRACTOR.half + 0.35, reach, body);
    if (clear === Infinity) continue;
    sampleRoad(road, s + lead, point);
    const away = Math.max(0, body.speed * Math.cos(body.yaw - point.yaw));
    fastest = Math.min(fastest, Math.sqrt(away * away + 2 * BRAKE * Math.max(0, clear - 2)));
  }
  for (const { x, z, vx, vz } of world.walkers)
    for (let later = 0; later < 2; later += 1.4) {
      foot.x = x + vx * later;
      foot.z = z + vz * later;
      const clear = clearTo(road, s, lead, FARM_TRACTOR.half + 0.5, reach, foot);
      if (clear < Infinity)
        fastest = Math.min(fastest, Math.sqrt(2 * BRAKE * Math.max(0, clear - 1.6)));
    }
  return fastest;
}

/** Whether anything is coming along the road it is about to pull out into. */
function roadBusy(road: RoadPath, s: number, world: BranWorld): boolean {
  sampleRoad(road, s + 7, point);
  for (const { x, z, speed } of world.bodies)
    if (Math.abs(speed) > 0.5 && Math.hypot(x - point.x, z - point.z) < 19) return true;
  return false;
}
/** Metres along each leg where it looks before it pulls out on to the railway road. */
const LOOKS: Partial<Record<BranStage, (x: number, z: number) => boolean>> = {
  toMill: (x, z) => z > 130 && x < 46.2,
  toTrough: (x, z) => x > 70 && z > 86.2,
};
const lookAt = new Map<BranStage, number>();
function lookLine(stage: BranStage, road: RoadPath): number {
  const known = lookAt.get(stage);
  if (known !== undefined) return known;
  const rule = LOOKS[stage];
  let line = Infinity;
  for (let s = 0; rule && s < road.length && line === Infinity; s += 0.2) {
    sampleRoad(road, s, point);
    if (rule(point.x, point.z)) line = s;
  }
  lookAt.set(stage, line);
  return line;
}

function enter(round: BranRound, stage: BranStage) {
  round.stage = stage;
  round.t = round.s = round.v = round.waited = 0;
}

function drive(round: BranRound, road: RoadPath, world: BranWorld): boolean {
  const left = road.length - round.s;
  sampleRoad(road, round.s, point);
  let wanted = Math.min(point.limit, Math.sqrt(2 * 0.9 * Math.max(0, left)));
  wanted = left > 0.02 ? Math.max(wanted, Math.min(0.1, left / STEP)) : 0;
  const line = lookLine(round.stage, road) - round.s;
  if (line > 0 && line < 7 && roadBusy(road, round.s, world) && round.waited < PATIENCE)
    wanted = Math.min(wanted, Math.sqrt(2 * BRAKE * Math.max(0, line - 0.3)));
  if (round.waited < PATIENCE) wanted = Math.min(wanted, openSpeed(round, road, world));
  if (round.t < 1.4) wanted = 0;
  if (wanted < 0.05 && round.t > 1.4) round.waited += STEP;
  else if (round.v > 1.5) round.waited = 0;
  const change = Math.max(-HARDEST, Math.min(0.7, (wanted - round.v) / STEP));
  round.braking = change < -0.4 || (round.v < 0.05 && wanted < 0.05);
  round.v = Math.max(0, round.v + change * STEP);
  const moved = Math.min(round.v * STEP, Math.max(0, left));
  round.s += moved;
  round.rolled += moved;
  if (moved > 0) draw(round);
  return road.length - round.s < 0.025;
}

function step(round: BranRound, world: BranWorld) {
  round.t += STEP;
  round.pouring = false;
  const road = branLeg(round.stage);
  if (road) {
    if (!drive(round, road, world)) return;
    enter(round, round.stage === 'toMill' ? 'fill' : round.stage === 'toTrough' ? 'tip' : 'stand');
    draw(round);
  } else if (round.stage === 'stand') {
    round.braking = false;
    if (round.t > 14 && inHopper(round) >= SEND_FOR_KG) enter(round, 'toMill');
  } else if (round.stage === 'fill') {
    round.braking = false;
    const run =
      round.t < 2 ? 0 : Math.min(POUR * STEP, inHopper(round), BRAN_LOAD_KG - round.board);
    if (run > 0) {
      round.board += run;
      round.taken += run;
      round.pouring = true;
    }
    // What is left over is less than a flake, not a load to wait for.
    if (BRAN_LOAD_KG - round.board < 1e-6) enter(round, 'toTrough');
  } else if (round.t >= TIP_SECONDS) {
    round.board = 0;
    round.trips += 1;
    enter(round, 'toStand');
  }
}

/** Moves it on by `seconds`, in fixed steps. The ledger going back is another day: it is placed afresh. */
export function stepBranRound(round: BranRound, seconds: number, world: BranWorld): void {
  if (world.made < round.made - 0.5) Object.assign(round, branRoundAt(world.made));
  round.made = Math.max(round.made, world.made);
  round.spare += Math.max(0, seconds);
  while (round.spare >= STEP) {
    round.spare -= STEP;
    step(round, world);
  }
}

export interface BranPose {
  /** The tractor's rear axle on the ground. */
  x: number;
  z: number;
  yaw: number;
  /** The trailer's axle on the ground. */
  trailerX: number;
  trailerZ: number;
  trailerYaw: number;
  speed: number;
  steer: number;
  rolled: number;
  braking: boolean;
  visible: boolean;
}
export const createBranPose = (): BranPose => ({
  x: 0,
  z: 0,
  yaw: 0,
  trailerX: 0,
  trailerZ: 0,
  trailerYaw: 0,
  speed: 0,
  steer: 0,
  rolled: 0,
  braking: false,
  visible: true,
});
const ahead = createRoadPose();
/** Where both are at this frame, between two steps. */
export function branPose(round: BranRound, out: BranPose): BranPose {
  tractorPlace(round, out);
  const road = branLeg(round.stage);
  const on = road ? Math.min(road.length - round.s, round.v * round.spare) : 0;
  const bend = road ? sampleRoad(road, round.s + on, ahead).bend : 0;
  if (road) {
    out.x = ahead.x;
    out.z = ahead.z;
    out.yaw = ahead.yaw;
  }
  // The trailer follows the same pull from where the last step left it.
  const px = out.x - Math.sin(out.yaw) * BRAN_TRAILER.hitch;
  const pz = out.z - Math.cos(out.yaw) * BRAN_TRAILER.hitch;
  out.trailerYaw = Math.atan2(px - round.axleX, pz - round.axleZ);
  out.trailerX = px - Math.sin(out.trailerYaw) * BRAN_TRAILER.draw;
  out.trailerZ = pz - Math.cos(out.trailerYaw) * BRAN_TRAILER.draw;
  out.speed = round.v;
  out.steer = Math.atan(FARM_TRACTOR.wheelbase * bend);
  out.rolled = round.rolled + on;
  out.braking = round.braking;
  return out;
}
