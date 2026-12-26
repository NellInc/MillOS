import { sampleAmbientSequence } from './ambientWorld';
import { creatureForageWeight, creaturePerchLook } from './creatureMotion';
import {
  bornOnFarm,
  FARM_GAIT,
  FARM_STEP,
  farmHabits,
  farmRoomAt,
  layOnFarm,
  wrapAngle,
  type Farm,
  type FarmAnimal,
  type FarmKind,
  type FarmVisitor,
} from './farmDay';

/**
 * The young of the farm (art entry G7): a calf, two lambs and three piglets.
 * Each keeps to its mother's side: it follows when she walks and runs when it
 * has been left behind, crops a little, lies down against her and shelters
 * where she does. Now and then a well-fed one races round to her other side.
 *
 * They find their own way round her and out from under her feet. The herd does
 * not know of them, so its day is the same with and without.
 *
 * Pure, like the farm's day: seconds in, places out, chance from the seed.
 */
export interface Young {
  readonly body: FarmAnimal;
  readonly mother: number;
  /** Which place at her side it has, and the seconds until it thinks again. */
  place: number;
  think: number;
  playing: boolean;
  /** Round her front (1) or her tail (-1) on the way to the other side, 0 straight. */
  round: number;
  /** Seconds it has not got on, seconds on the way, and seconds it makes do with where it is. */
  held: number;
  under: number;
  content: number;
  /** Radians a second, and how far it veers off the straight line past something. */
  turn: number;
  veer: number;
}

/** Which mother each has, and its size beside a grown one of scale 1. */
export const YOUNG: readonly { kind: FarmKind; mother: number; scale: number }[] = [
  { kind: 'cow', mother: 1, scale: 0.62 },
  { kind: 'sheep', mother: 1, scale: 0.52 },
  { kind: 'sheep', mother: 1, scale: 0.48 },
  { kind: 'pig', mother: 1, scale: 0.4 },
  { kind: 'pig', mother: 1, scale: 0.37 },
  { kind: 'pig', mother: 1, scale: 0.38 },
];
/** An index of its own among the herd, so that nobody takes it for itself. */
const FIRST = 20;

/** The places about a mother: which way from her middle (0 ahead, + her left), how her young stands to her. */
const SIDES = [
  { way: 1.45, turn: 0.12 },
  { way: -1.45, turn: -0.12 },
  { way: 2.05, turn: 0.3 },
  { way: -2.05, turn: -0.3 },
  { way: 0.75, turn: -0.5 },
  { way: -0.75, turn: 0.5 },
  { way: 2.75, turn: 0.1 },
  { way: -2.75, turn: -0.1 },
] as const;

const at = { x: 0, z: 0, yaw: 0 };
function placeBeside(y: Young, mother: FarmAnimal, n: number) {
  const { half, girth } = farmHabits(y.body.kind);
  const { way, turn } = SIDES[n];
  const wide = girth * (mother.scale + y.body.scale) + 0.07;
  const long = half * mother.scale + wide * 0.85;
  const s = Math.sin(way) * wide * (Math.abs(Math.cos(way)) > 0.9 ? 1.4 : 1),
    c = Math.cos(way) * long;
  at.x = mother.x + Math.cos(mother.yaw) * s + Math.sin(mother.yaw) * c;
  at.z = mother.z - Math.sin(mother.yaw) * s + Math.cos(mother.yaw) * c;
  at.yaw = wrapAngle(mother.yaw + turn);
  return at;
}

/** Metres between a place and the line through a grown or a young one, from nose to tail. */
function fromSpine(o: FarmAnimal, x: number, z: number, half: number) {
  const sin = Math.sin(o.yaw),
    cos = Math.cos(o.yaw);
  const along = Math.max(-half, Math.min(half, (x - o.x) * sin + (z - o.z) * cos));
  return Math.hypot(x - o.x - sin * along, z - o.z - cos * along);
}
/** How much room it has at a place: fences, posts and the bodies of its family. */
function room(body: FarmAnimal, herd: readonly FarmAnimal[], x: number, z: number, yaw: number) {
  const { half, girth } = farmHabits(body.kind);
  let left = farmRoomAt(body, NOBODY, x, z, yaw);
  const reach = half * body.scale;
  for (const o of herd) {
    if (o === body || o.hidden) continue;
    for (let e = -1; e < 2; e += 1) {
      const px = x + Math.sin(yaw) * reach * e,
        pz = z + Math.cos(yaw) * reach * e;
      left = Math.min(
        left,
        fromSpine(o, px, pz, half * o.scale) - girth * (o.scale + body.scale) * 0.94
      );
    }
  }
  return left;
}
const NOBODY: readonly FarmAnimal[] = [];

/** The best place at her side: free, near, and with her between it and a stranger. */
function choose(
  y: Young,
  mother: FarmAnimal,
  others: readonly FarmAnimal[],
  from: FarmVisitor | null
) {
  let best = -Infinity,
    found = y.place;
  for (let n = 0; n < SIDES.length; n += 1) {
    const p = placeBeside(y, mother, n);
    const left = room(y.body, others, p.x, p.z, p.yaw);
    const score =
      Math.min(left, 0.04) * 30 -
      Math.hypot(p.x - y.body.x, p.z - y.body.z) * 0.5 -
      n * 0.05 +
      (n === y.place ? 0.3 : 0) +
      (from ? Math.min(3, Math.hypot(p.x - from.x, p.z - from.z)) : 0);
    if (score > best) {
      best = score;
      found = n;
    }
  }
  return found;
}

export function createYoung(farm: Farm): Young[] {
  const young: Young[] = [];
  YOUNG.forEach(({ kind, mother, scale }, n) => {
    // ART G4: the lambs' mothers have a field of their own when G4 is on.
    if (!farm.herds[kind][mother]) return;
    const body = bornOnFarm(kind, FIRST + n, 900 + n * 7);
    body.scale = scale;
    young.push({
      body,
      mother,
      place: n % 2,
      think: 0,
      playing: false,
      round: 0,
      held: 0,
      under: 0,
      content: 0,
      turn: 0,
      veer: 0,
    });
  });
  return young;
}

const family = (farm: Farm, young: readonly Young[], kind: FarmKind, out: FarmAnimal[]) => {
  out.length = 0;
  for (const a of farm.herds[kind]) out.push(a);
  for (const y of young) if (y.body.kind === kind) out.push(y.body);
  return out;
};
const others: FarmAnimal[] = [];

/** Each beside its mother, wherever the hour has put her. */
export function settleYoung(farm: Farm, young: readonly Young[]): void {
  for (const y of young) y.body.hidden = true;
  for (const y of young) {
    const { body } = y;
    const mother = farm.herds[body.kind][y.mother];
    body.x = mother.x;
    body.z = mother.z;
    y.place = -1;
    y.place = choose(y, mother, family(farm, young, body.kind, others), null);
    const p = placeBeside(y, mother, y.place);
    body.hidden = false;
    body.x = p.x;
    body.z = p.z;
    body.yaw = p.yaw;
    body.y = body.speed = body.stride = body.run = body.look = body.lift = body.graze = 0;
    body.going = body.rising = y.playing = false;
    y.round = y.held = y.under = y.content = y.turn = y.veer = 0;
    body.phase = sampleAmbientSequence(body.seed, 7) * Math.PI * 2;
    body.side = mother.side;
    body.down = mother.down;
    layOnFarm(body);
    y.think = 6 + 10 * sampleAmbientSequence(body.seed, 3);
  }
}

const TURNS = [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5, 2.1, -2.1] as const;
const FEEL = 0.05;
/** One step of the way to its place, round its mother and out from under whoever comes too near. */
function getOn(
  y: Young,
  mother: FarmAnimal,
  herd: readonly FarmAnimal[],
  goal: { x: number; z: number; yaw: number },
  away: number,
  hurry: boolean,
  dt: number
) {
  const { body } = y;
  const own = farmHabits(body.kind);
  const here = room(body, herd, body.x, body.z, body.yaw);
  const swing = Math.max(2.2, own.turn * 2);
  const face = (way: number) => {
    const want = Math.max(-swing, Math.min(swing, wrapAngle(way - body.yaw) * 5));
    y.turn += (want - y.turn) * (1 - Math.exp(-dt * 9));
    body.yaw = wrapAngle(body.yaw + y.turn * dt);
  };
  // In a tight corner of the shelter it leans on her rather than fidget.
  if (here < (y.content > 0 ? -0.16 : -0.01)) {
    y.under += mother.going ? 0 : dt * 2;
    // Out of the way: whichever way gives room, forwards or back.
    const { x, z } = body;
    const dx = room(body, herd, x + FEEL, z, body.yaw) - room(body, herd, x - FEEL, z, body.yaw),
      dz = room(body, herd, x, z + FEEL, body.yaw) - room(body, herd, x, z - FEEL, body.yaw);
    const steep = Math.hypot(dx, dz);
    const pace = Math.min(own.run * 0.6, 0.12 + -here * 5);
    // Between two of them there may be no better way; then it goes on to its place.
    if (steep > 0.02) {
      body.x += (dx / steep) * pace * dt;
      body.z += (dz / steep) * pace * dt;
      const way = Math.atan2(dx, dz);
      face(Math.abs(wrapAngle(way - body.yaw)) > 1.9 ? way + Math.PI : way);
      body.speed = pace * 0.5;
      settleFor(y);
      return;
    }
  }
  if (!body.going || body.graze > 0.35) {
    body.speed = 0;
    face(body.yaw);
    return;
  }
  let tx = goal.x,
    tz = goal.z;
  // Her body between it and its place: round her nose or round her tail.
  const wide = own.girth * (mother.scale + body.scale);
  const reach = own.half * mother.scale;
  let crosses = false;
  for (let n = 1; n < 6; n += 1) {
    const t = n / 6;
    const px = body.x + (tx - body.x) * t,
      pz = body.z + (tz - body.z) * t;
    if (fromSpine(mother, px, pz, reach) < wide * 0.8) crosses = true;
  }
  if (crosses) {
    const out = reach + wide + 0.16;
    const sin = Math.sin(mother.yaw) * out,
      cos = Math.cos(mother.yaw) * out;
    if (!y.round) {
      const length = (n: number) =>
        Math.hypot(mother.x + sin * n - body.x, mother.z + cos * n - body.z) +
        Math.hypot(mother.x + sin * n - tx, mother.z + cos * n - tz) +
        (room(body, herd, mother.x + sin * n, mother.z + cos * n, body.yaw) < 0 ? 3 : 0);
      y.round = length(1) < length(-1) ? 1 : -1;
    }
    tx = mother.x + sin * y.round;
    tz = mother.z + cos * y.round;
  } else y.round = 0;

  const near = 0.12;
  let heading = goal.yaw,
    want = 0;
  if (away > near) {
    const straight = Math.atan2(tx - body.x, tz - body.z);
    heading = straight;
    want = hurry ? own.run : own.walk * 1.15;
    if (!crosses) want = Math.min(want, 0.08 + away * (hurry ? 3 : 1.6));
    const ahead = Math.min(crosses ? 1 : away, 0.25 + body.speed * 0.4);
    const roomAt = (way: number) =>
      room(body, herd, body.x + Math.sin(way) * ahead, body.z + Math.cos(way) * ahead, way);
    for (const turn of TURNS) {
      const there = roomAt(straight + turn * body.swerve);
      if (there >= 0.01 || there > here + ahead * 0.4) {
        // Back to a straighter line only once that has room to spare.
        if (Math.abs(turn) >= Math.abs(y.veer) || there > 0.06 || roomAt(straight + y.veer) < 0)
          y.veer = turn * body.swerve;
        if (turn < 0) body.swerve = -body.swerve;
        break;
      }
    }
    heading = straight + y.veer;
  } else if (Math.abs(wrapAngle(goal.yaw - body.yaw)) < 0.08) {
    body.speed = 0;
    body.going = false;
    return;
  }
  const error = wrapAngle(heading - body.yaw);
  face(heading);
  want *= Math.max(0, Math.cos(error)) ** 2;
  const change = (own.run / own.start) * dt;
  body.speed += Math.max(-change, Math.min(change, want - body.speed));
  const step = Math.min(body.speed * dt, away);
  const x = body.x + Math.sin(body.yaw) * step,
    z = body.z + Math.cos(body.yaw) * step;
  const there = room(body, herd, x, z, body.yaw);
  if (there >= 0 || there >= here - 1e-9) {
    body.x = x;
    body.z = z;
  } else body.speed = 0;
  y.held = away > near && body.speed < 0.05 ? y.held + dt : Math.max(0, y.held - dt);
  y.under += mother.going ? 0 : dt;
  if (y.held > 1.6) {
    // Not getting on: the other way round.
    y.held = 0;
    y.under += 5;
    y.round = -y.round;
    body.swerve = -body.swerve;
  }
  settleFor(y);
}
/** No way through for a while: it makes do with where it got to. */
function settleFor(y: Young) {
  if (y.under < 12) return;
  y.body.going = false;
  y.body.speed = y.under = 0;
  y.content = 14 + 10 * sampleAmbientSequence(y.body.seed, y.body.plan);
}

function live(
  farm: Farm,
  y: Young,
  herd: readonly FarmAnimal[],
  visitors: readonly FarmVisitor[],
  dt: number
) {
  const { body } = y;
  const mother = farm.herds[body.kind][y.mother];
  const own = farmHabits(body.kind);
  let near: FarmVisitor | null = null,
    gap = Infinity;
  for (const v of visitors) {
    const d = Math.hypot(v.x - body.x, v.z - body.z) - v.size;
    if (d < gap) [near, gap] = [v, d];
  }
  const shy = near !== null && gap < own.shy * 1.1;
  const rested = mother.down === 1 && mother.speed === 0;

  y.think -= dt;
  if (y.think <= 0) {
    const n = body.plan++;
    y.think = 9 + 22 * sampleAmbientSequence(body.seed, n * 2);
    // A race round to her other side, when nothing else is going on.
    if (!mother.going && body.down === 0 && sampleAmbientSequence(body.seed, n * 2 + 1) < 0.45) {
      const other = [1, 0, 3, 2, 5, 4, 7, 6][y.place];
      const p = placeBeside(y, mother, other);
      if (room(body, herd, p.x, p.z, p.yaw) > 0) {
        y.place = other;
        y.playing = true;
      }
    } else if (body.down === 0) y.place = choose(y, mother, herd, shy ? near : null);
  }
  if (shy && !body.going && body.down === 0) y.place = choose(y, mother, herd, near);

  let p = placeBeside(y, mother, y.place);
  let away = Math.hypot(p.x - body.x, p.z - body.z);
  // Her other side is free where this one is a fence or a neighbour.
  if (away > 0.35 && room(body, herd, p.x, p.z, p.yaw) < -0.02) {
    y.place = choose(y, mother, herd, null);
    p = placeBeside(y, mother, y.place);
    away = Math.hypot(p.x - body.x, p.z - body.z);
  }
  // It lets her take a step or two before it follows, and is content once it is about her.
  y.content = mother.going ? 0 : y.content - dt;
  if (mother.going) y.under = 0;
  const slack = y.content > 0 ? 1.9 : mother.going ? 0.75 : 0.55;
  if (body.down === 0 && !body.going && (y.playing || away > slack * (0.5 + body.scale))) {
    body.going = true;
    y.round = y.held = y.under = y.veer = 0;
  }
  const hurry = y.playing || away > 2.2 || (shy && away > 0.4);

  // Down beside her once she is settled, up as soon as she stirs.
  const lowering = body.down > 0 && body.down < 1 ? !body.rising : rested && !body.going;
  if (lowering && body.down < 1) {
    if (body.down === 0) body.side = mother.side;
    body.rising = false;
    body.down = Math.min(1, body.down + dt / 2.6);
  } else if (!lowering && body.down > 0) {
    body.rising = true;
    body.down = Math.max(0, body.down - dt / 1.8);
  }
  layOnFarm(body);

  const x = body.x,
    z = body.z,
    yaw = body.yaw;
  if (body.down > 0) body.speed = 0;
  else getOn(y, mother, herd, p, away, hurry, dt);
  if (!body.going) y.playing = false;
  // Feet follow the ground covered, whichever way it went, and shuffle round in a turn.
  const gait = FARM_GAIT[body.kind];
  const gone = Math.hypot(body.x - x, body.z - z);
  const turned = Math.abs(wrapAngle(body.yaw - yaw)) * (own.half + own.girth) * 0.6 * body.scale;
  const cycle = (gait.cycle + (gait.run - gait.cycle) * body.run) * body.scale;
  body.phase = (body.phase + ((gone + turned) / cycle) * Math.PI * 2) % (Math.PI * 200);
  const paced = Math.min(1, gone / dt / (own.walk * 0.7));
  const shuffles = turned / dt > 0.04 ? 0.55 : 0;
  body.stride += (Math.max(paced, shuffles) - body.stride) * (1 - Math.exp(-dt * 9));
  if (body.stride < 0.002) body.stride = 0;
  const haste = (body.speed - own.walk * 1.1) / (own.run - own.walk * 1.1);
  body.run += (Math.max(0, Math.min(1, haste)) - body.run) * (1 - Math.exp(-dt * 8));
  // The young bound: all four feet leave the ground at the top of a stride.
  body.y = 0.13 * body.scale * body.run * Math.max(0, Math.sin(body.phase)) ** 2;

  const idle = !body.going && body.down === 0;
  const crops = idle && !shy ? creatureForageWeight(farm.time * 1.4, body.seed) ** 3 : 0;
  body.graze += (crops * 0.96 - body.graze) * (1 - Math.exp(-dt * own.dip));
  if (body.graze < 0.002) body.graze = 0;
  body.nibble = 0.5 + 0.5 * Math.sin(farm.time * 5.6 + body.seed);
  let look = 0,
    lift = 0;
  const eyes = shy && near ? near : null;
  if (eyes) {
    const side = wrapAngle(Math.atan2(eyes.x - body.x, eyes.z - body.z) - body.yaw);
    look = Math.abs(side) > 2.4 ? 0 : Math.max(-1.1, Math.min(1.1, side));
    lift = 0.15;
  } else if (body.graze < 0.3) {
    // It looks about it, and up at her in between.
    look = creaturePerchLook(farm.time * 1.8, body.seed) * 2;
    if (look === 0 && idle && sampleAmbientSequence(body.seed, Math.floor(farm.time / 7)) < 0.5) {
      const side = wrapAngle(Math.atan2(mother.x - body.x, mother.z - body.z) - body.yaw);
      look = Math.max(-0.8, Math.min(0.8, side));
      lift = 0.14;
    }
  }
  const turning = 1 - Math.exp(-dt * own.glance * 1.3);
  body.look += (look * (1 - body.stride * 0.6) - body.look) * turning;
  body.lift += (lift - body.lift) * turning;
}

/** After `stepFarm`: as many of its steps as the farm has just lived. */
export function stepYoung(
  farm: Farm,
  young: readonly Young[],
  steps: number,
  visitors: readonly FarmVisitor[]
): void {
  for (let s = 0; s < steps; s += 1)
    for (const y of young)
      live(farm, y, family(farm, young, y.body.kind, others), visitors, FARM_STEP);
}
