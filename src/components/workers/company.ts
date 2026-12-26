/**
 * PEOPLE WHO NOTICE (art entries C3 and B6people). One of these goes with each
 * resident and adds, over whatever the roster has them doing:
 *
 *  - a look up and a nod when you walk up to them, then back to the job;
 *  - a raised hand between a forklift driver and the walker they gave way to;
 *  - waiting: a habit now and then, the weight on one leg and then the other;
 *  - the coach coming: a lean out over the kerb to see, an arm up, the bag up;
 *  - a safety stop: feet where they are, a look at the machine that stopped, at each
 *    other, a breath to be seen. Nobody goes anywhere (D-010).
 *
 * It never moves a person: only the head, the back, the hips over planted boots and
 * hands that are free (`bearing.ts`, `waitingHabits.ts`). Its seconds are the render
 * clock's and the game's (D-122). Nothing allocates after start-up.
 *
 * Working if `company.test.ts` finds the head on the visitor inside two seconds and
 * back, no answer to a camera that is cut in, never three heads turning together, and
 * a head that moves within any five seconds of a stop.
 */
import { around, createBearing, turnToward, type WorkerBearing } from './bearing';
import { createFlourTestState, type FlourTestCue } from './flourTest';
import { bump, put, wave, type Grip } from '../market/marketHands';
import {
  fit,
  gazeAt,
  habitAt,
  layHabit,
  legAt,
  lot,
  waysOf,
  type HabitNow,
  type Stance,
  type Ways,
} from './waitingHabits';

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** You: where you look from, whether you walked there or were cut there, and who is busy with you. */
export interface Visitor {
  x: number;
  y: number;
  z: number;
  known: boolean;
  /** This frame the camera was put somewhere else. */
  cut: boolean;
  clock: number;
  last: number;
  /** Until when the two who may greet at one time are at it. */
  until: [number, number];
}
export const createVisitor = (): Visitor => ({
  x: 0,
  y: 0,
  z: 0,
  known: false,
  cut: true,
  clock: 0,
  last: -9,
  until: [0, 0],
});
export function stepVisitor(visitor: Visitor, eye: Place, dt: number) {
  const step = Math.hypot(eye.x - visitor.x, eye.y - visitor.y, eye.z - visitor.z);
  visitor.cut = !visitor.known || !(step < Math.max(0.9, 9 * dt));
  visitor.known = Number.isFinite(step);
  visitor.x = eye.x;
  visitor.y = eye.y;
  visitor.z = eye.z;
  visitor.clock += dt;
}
/** Heads do not all turn at once: two at most, and not on the same beat. */
function mayGreet(visitor: Visitor, seconds: number) {
  const { until, clock } = visitor;
  if (clock - visitor.last < 0.6) return false;
  const free = until[0] <= clock ? 0 : 1;
  if (until[free] > clock) return false;
  visitor.last = clock;
  until[free] = clock + seconds;
  return true;
}

/** Near enough to be greeted, and far enough gone to be greeted again, metres. */
export const NEAR = 3;
const GONE = 4.4;
const GREET = 3;
const GLANCE = 1.9;
const HAND_UP = 2.3;

export interface CompanyNow {
  /** Render seconds since the last frame; 0 while time stands still. */
  dt: number;
  cut: boolean;
  /** Drawn and animated at all. */
  shown: boolean;
  /** This person's own clock, seconds at the ordinary pace. */
  clock: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: Stance;
  walking: boolean;
  /** On two boots of their own that stand still. */
  planted: boolean;
  /** Nothing in the hands and nothing to do. */
  waiting: boolean;
  /** Hands on the wheel of a forklift. */
  driving: boolean;
  /** How far the job has them, 0 to 1, and what it does with the back. */
  work: number;
  workLean: number;
  workTwist: number;
  /** Somebody else has their attention: a card is open, a neighbour goes by. */
  engaged: boolean;
  stopped: boolean;
  /** What stopped, if it is near enough to be looked at. */
  stoppedAt: Place | null;
  colleague: Place | null;
  /** The coach on its way to the stop where they wait. */
  coach: Place | null;
}
export const createCompanyNow = (): CompanyNow => ({
  dt: 0,
  cut: true,
  shown: false,
  clock: 0,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  stance: 'standing',
  walking: false,
  planted: false,
  waiting: false,
  driving: false,
  work: 0,
  workLean: 0,
  workTwist: 0,
  engaged: false,
  stopped: false,
  stoppedAt: null,
  colleague: null,
  coach: null,
});

export interface Company {
  readonly ways: Ways;
  readonly bearing: WorkerBearing;
  readonly hands: FlourTestCue;
  readonly now: CompanyNow;
  readonly tall: number;
  readonly broad: number;
  /** Eyes from the ground, standing. */
  readonly eye: number;
  /** How soon this person looks up, seconds. */
  readonly quick: number;
  /** Greets with a hand as well, when one is free. */
  readonly waves: boolean;
  readonly habit: HabitNow;
  /** Waiting has gone on for so long that it shows, 0 to 1; and the feet have stood. */
  still: number;
  stood: number;
  near: boolean;
  /** Seconds until they look, then seconds into it; negative for neither. */
  wait: number;
  met: number;
  long: number;
  again: number;
  side: number;
  /** The forklift's signal: whom, seconds into it (negative first), and which side of it. */
  readonly to: { x: number; y: number; z: number };
  sign: number;
  calmed: number;
  /** A stop: how far they are in it, for how long, and which look of theirs this is. */
  hush: number;
  since: number;
  turnAt: number;
  turnEnd: number;
  turn: number;
  /** Seconds of standing still that the game's clock did not count. */
  extra: number;
  coming: number;
  arm: number;
}

export function createCompany(id: string, tall: number, broad: number): Company {
  const state = createFlourTestState();
  return {
    ways: waysOf(id),
    bearing: createBearing(),
    hands: { state, seconds: 0, weight: 1, fromBody: true, left: 0, right: 0, eyes: 0 },
    now: createCompanyNow(),
    tall,
    broad,
    eye: 1.59 * tall,
    quick: 0.12 + 0.36 * lot(id, 'quick'),
    waves: lot(id, 'waves') > 0.45,
    habit: { habit: null, second: 0, weight: 0 },
    still: 0,
    stood: 0,
    near: true,
    wait: -1,
    met: -1,
    long: 0,
    again: 0,
    side: 0,
    to: { x: 0, y: 0, z: 0 },
    sign: 9,
    calmed: 0.25 + 0.95 * lot(id, 'calmed'),
    hush: 0,
    since: 0,
    turnAt: 0,
    turnEnd: 0,
    turn: 0,
    extra: 0,
    coming: 0,
    arm: 0,
  };
}

/** A hand goes up to somebody: now, or in answer half a second later. */
export function raiseHand(company: Company, to: Place, after = 0) {
  if (company.sign < HAND_UP + 4) return false;
  company.to.x = to.x;
  company.to.y = to.y;
  company.to.z = to.z;
  company.sign = -after;
  company.side = 0;
  return true;
}

const smooth = (s: number) => {
  const t = Math.max(0, Math.min(1, s));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Up from `from`, held, and gone by `to`. */
const held = (t: number, from: number, to: number, up: number, off: number) =>
  smooth((t - from) / up) * smooth((to - t) / off);
/** Toward 1 or 0 at an even pace. */
const slide = (from: number, on: boolean, up: number, off: number, dt: number) =>
  Math.max(0, Math.min(1, from + (on ? dt / up : -dt / off)));

const HELLO: Grip = [-0.33, 1.42, 0.27, 0.02, 0.98, 0.14, 0.12, 0, 0.99, 0.14];
/** From a seat, in a cab or a wheelchair: the hand at the shoulder. */
const HELLO_SAT: Grip = [-0.33, 1.1, 0.24, 0.02, 0.98, 0.14, 0.12, 0, 0.99, 0.14];
/** An arm out to a coach that comes from the left. */
const HAIL: Grip = [0.5, 1.52, 0.3, 0.42, 0.84, 0.3, 0.2, -0.3, 0.9, 0.1];
/** A thumb under the strap, to settle the bag. */
const STRAP: Grip = [-0.13, 1.3, 0.13, 0.55, 0.42, -0.35, 0.1, -0.2, -0.95, 0.7];

const at = { yaw: 0, twist: 0 };
const from = { yaw: 0, twist: 0, pitch: 0 };
const goal = { yaw: 0, twist: 0, pitch: 0 };

/** One thing over another: as far as `w`, and all of it where there was nothing. */
function lay(b: WorkerBearing, w: number, yaw: number, pitch: number, twist: number, lean: number) {
  if (w <= 0) return;
  const look = b.look + (1 - b.look) * w;
  b.yaw = (b.yaw * b.look * (1 - w) + yaw * w) / look;
  b.pitch = (b.pitch * b.look * (1 - w) + pitch * w) / look;
  b.look = look;
  b.twist += (twist - b.twist) * w;
  b.lean += (lean - b.lean) * w;
}
/** Head and back for looking at a place, by what this person's work and seat allow. */
function toward(company: Company, place: Place, out: typeof goal) {
  const { now, eye } = company;
  const dx = place.x - now.x;
  const dz = place.z - now.z;
  const angle = around(Math.atan2(dx, dz) - now.yaw);
  if (!company.side) company.side = Math.sign(angle) || 1;
  turnToward(angle, company.side, at);
  // Hands that are busy, and a seat, leave the back less to turn by.
  const most = now.walking || now.driving ? 0 : now.stance === 'standing' ? 0.62 : 0.3;
  const back = Math.sign(at.twist) * Math.min(Math.abs(at.twist), most * (1 - 0.4 * now.work));
  const seen = Math.max(-1.62, Math.min(1.62, around(angle)));
  const aim = company.side && Math.abs(seen) > 1.57 ? company.side * Math.abs(seen) : seen;
  const neck = now.walking ? 0.85 : 1.2;
  out.twist = back;
  out.yaw = Math.max(-neck, Math.min(neck, aim - back - now.workTwist * now.work));
  const height = now.stance === 'sitting' || now.stance === 'wheels' ? eye - 0.4 : eye;
  const down = Math.atan2(now.y + height - place.y, Math.max(0.6, Math.hypot(dx, dz)));
  // Up under the roof (B7) the head goes back as far as it will.
  const highest = place.y > now.y + 12 ? -0.85 : -0.5;
  out.pitch = Math.max(highest, Math.min(0.5, down)) - 0.55 * now.workLean * now.work;
}

/** Next to each other already: somebody who only comes into view there was not walked up to. */
const beside = ({ now }: Company, visitor: Visitor) =>
  Math.hypot(visitor.x - now.x, visitor.z - now.z) < NEAR + 0.4;
function greet(company: Company, visitor: Visitor) {
  const { now, bearing: b } = company;
  const { dt } = now;
  const seated = now.stance === 'sitting' || now.stance === 'wheels';
  const height = now.y + company.eye - (seated ? 0.4 : 0);
  const away = Math.hypot(visitor.x - now.x, visitor.z - now.z);
  const level = Math.abs(height - visitor.y) < 1.3;
  if (visitor.cut || now.cut) {
    // Whoever stands beside a camera that is put there was not walked up to.
    company.near = beside(company, visitor);
    company.wait = company.met = -1;
    company.again = 9;
    return;
  }
  if (away > GONE) company.near = false;
  const free = level && away > 0.35 && !now.engaged && !now.driving && !now.stopped;
  if (away < NEAR && level && company.met < 0 && company.wait < 0) {
    company.again -= dt;
    if (!company.near || company.again <= 0) {
      company.wait = company.near ? 0 : company.quick;
      company.long = company.near ? GLANCE : GREET;
      company.near = true;
    }
  }
  if (company.wait >= 0) {
    company.wait -= dt;
    if (!free || away > GONE) company.wait = -1;
    else if (company.wait <= 0 && mayGreet(visitor, company.long)) {
      company.wait = -1;
      company.met = 0;
      company.side = 0;
      company.again = 13 + 8 * lot(String(company.ways.seed), 'again');
    } else company.wait = Math.max(0, company.wait);
  }
  if (company.met < 0) return;
  company.met += dt;
  const t = company.met;
  if (t >= company.long || now.engaged || now.stopped) {
    company.met = -1;
    return;
  }
  const w = held(t, 0, company.long, 0.42, 0.75);
  toward(company, visitor, goal);
  // Leaning into the work, they come up out of it a little.
  lay(b, w, goal.yaw, goal.pitch, goal.twist, -0.45 * now.workLean * now.work);
  if (company.long === GREET) {
    b.nod += 0.24 * bump(t, 0.6, 1.16, 0.27) - 0.05 * bump(t, 0.34, 0.66, 0.15);
    b.smile = Math.max(b.smile, 0.62 * held(t, 0.35, 2.7, 0.4, 0.7));
    if (company.waves && now.waiting && now.stance !== 'cane')
      wavesTo(company, held(t, 0.35, 2.35, 0.55, 0.6), t, seated);
  } else b.smile = Math.max(b.smile, 0.3 * w);
}
function wavesTo(company: Company, w: number, t: number, seated: boolean) {
  if (w <= 0) return;
  const { state } = company.hands;
  const share = company.hands.right ?? 0;
  const all = share + (1 - share) * w;
  put(scratch.right, seated ? HELLO_SAT : HELLO, seated ? HELLO_SAT : HELLO, 0);
  fit(scratch.right, company.tall, company.broad);
  scratch.right.x += 0.02 * bump(t, 0.7, 1.7, 0.3) * wave(t, 0.52);
  mixHand(state.right, scratch.right, w / all);
  company.hands.right = all;
}
const scratch = createFlourTestState();
const HAND = ['x', 'y', 'z', 'fx', 'fy', 'fz', 'px', 'py', 'pz', 'curl'] as const;
function mixHand(hand: typeof scratch.right, to: typeof scratch.right, s: number) {
  for (const key of HAND) hand[key] += (to[key] - hand[key]) * s;
}
function layGrip(company: Company, which: 'left' | 'right', grip: Grip, w: number) {
  if (w <= 0) return;
  const { hands } = company;
  const share = hands[which] ?? 0;
  put(scratch[which], grip, grip, 0);
  fit(scratch[which], company.tall, company.broad);
  const all = share + (1 - share) * w;
  mixHand(hands.state[which], scratch[which], w / all);
  hands[which] = all;
}

/** A driver who gave way, and the walker who is let by. */
function signal(company: Company) {
  if (company.sign >= HAND_UP + 9) return;
  const { now, bearing: b } = company;
  company.sign += now.dt;
  const t = company.sign;
  if (t <= 0 || t >= HAND_UP + 0.5 || now.stopped) return;
  toward(company, company.to, goal);
  lay(b, held(t, 0, HAND_UP + 0.5, 0.35, 0.6), goal.yaw, goal.pitch, goal.twist, 0);
  b.nod += 0.16 * bump(t, 0.75, 1.3, 0.26);
  b.smile = Math.max(b.smile, 0.5 * held(t, 0.3, HAND_UP, 0.4, 0.6));
  if (now.stance === 'cane' || (now.stance === 'wheels' && now.walking)) return;
  const seated = now.driving || now.stance !== 'standing';
  wavesTo(company, held(t, 0.15, HAND_UP, 0.5, 0.6), t, seated);
}

/** They hear the coach, lean out to see, put an arm up, and settle the bag. */
function lookOut(company: Company) {
  const { now, bearing: b } = company;
  const { coach, dt } = now;
  const away = coach ? Math.hypot(coach.x - now.x, coach.z - now.z) : Infinity;
  company.coming = slide(company.coming, !!coach && now.waiting && away < 95, 0.9, 0.9, dt);
  if (company.coming <= 0) return;
  const { quick } = company;
  company.arm = slide(company.arm, away < 52 - 30 * quick && away > 15 + 20 * quick, 0.7, 0.8, dt);
  const w = smooth(company.coming);
  if (!coach) return;
  company.side = 0;
  toward(company, coach, goal);
  const out = away > 9 ? 1 : away / 9;
  lay(b, w, goal.yaw, 0.02, goal.twist * 0.9, 0.13 * out);
  b.side += 0.11 * w * out * Math.sign(goal.yaw || 1);
  b.hip += 0.03 * w * out * Math.sign(goal.yaw || 1);
  b.smile = Math.max(b.smile, 0.3 * w * company.arm);
  if (company.waves) layGrip(company, 'left', HAIL, w * smooth(company.arm));
  // The other takes the bag up as it pulls in.
  else layGrip(company, 'right', STRAP, w * smooth((34 - away) / 14));
}

/** Where the look goes at the k-th turn of a stop: the machine, a colleague, about. */
function lookAt(company: Company, k: number, out: typeof goal) {
  const { now, ways } = company;
  out.yaw = out.twist = 0;
  out.pitch = 0.06;
  if (k < 0) return;
  company.side = 0;
  const { stoppedAt, colleague } = now;
  const own = ways.seed % 2 ? 1 : -1;
  if (stoppedAt) toward(company, stoppedAt, out);
  if (k % 2 === 0 && stoppedAt) return;
  const machine = out.yaw + out.twist;
  if (k % 4 === 1 && colleague) {
    toward(company, colleague, out);
    if (Math.abs(out.yaw + out.twist - machine) > 0.6) return;
  }
  // Up at the lamps, then along the floor to the way the others stand.
  const aside = machine + (machine > 0.25 ? -1.05 : machine < -0.25 ? 1.05 : 0.95 * own);
  turnToward(stoppedAt ? aside : (k % 2 ? 0.7 : -0.6) * own, 0, at);
  out.yaw = at.yaw;
  out.twist = now.stance === 'standing' ? at.twist + 0.1 * Math.sign(at.yaw) : 0;
  out.pitch = k % 4 === 3 ? -0.24 : 0.1;
}
function halt(company: Company) {
  const { now, bearing: b, ways } = company;
  const { dt } = now;
  if (now.stopped && company.hush === 0 && company.since === 0) {
    company.turn = -1;
    company.turnAt = 0;
    company.turnEnd = company.calmed;
  }
  company.hush = slide(company.hush, now.stopped, 0.9, 1.1, dt);
  if (company.hush <= 0) {
    company.since = 0;
    return;
  }
  company.since += dt;
  const t = company.since;
  if (now.stopped && t >= company.turnEnd) {
    company.turn += 1;
    company.turnAt = company.turnEnd;
    // Never five seconds without a move: the first look at the machine is the longest.
    const throwOf = lot(String(ways.seed), 'turns');
    company.turnEnd +=
      company.turn === 0 ? 3.6 : 2.5 + 1.7 * ((throwOf * 7 + company.turn * 0.618) % 1);
  }
  lookAt(company, company.turn - 1, goal);
  from.yaw = goal.yaw;
  from.twist = goal.twist;
  from.pitch = goal.pitch;
  lookAt(company, company.turn, goal);
  const s = smooth((t - company.turnAt) / (company.turn === 0 ? 0.6 : 0.95));
  // The head goes first, and the back after it.
  const behind = smooth((t - company.turnAt - 0.12) / 1.15);
  const w = smooth(company.hush) * (company.turn < 0 ? 0 : company.turn === 0 ? s : 1);
  lay(
    b,
    w,
    from.yaw + (goal.yaw - from.yaw) * s,
    from.pitch + (goal.pitch - from.pitch) * s,
    from.twist + (goal.twist - from.twist) * behind,
    0
  );
  b.breath = smooth(company.hush) * wave(t + ways.legs, 3.7 + (ways.round - 19) * 0.06);
}

/** One frame of it. `greeting`, `waiting` and `stopping` are the art switches. */
export function stepCompany(
  company: Company,
  visitor: Visitor,
  { manners, stops }: { manners: boolean; stops: boolean }
) {
  const { now, bearing: b, hands, habit, ways } = company;
  b.look = b.yaw = b.pitch = b.nod = b.smile = 0;
  b.twist = b.lean = b.side = b.hip = b.heel = b.breath = 0;
  hands.left = hands.right = 0;
  if (!now.shown || now.cut) {
    company.still = company.stood = Number(now.waiting && !now.walking);
    company.hush = company.since = company.coming = company.arm = 0;
    company.sign = 99;
    company.met = company.wait = -1;
    company.near = beside(company, visitor);
    company.again = 9;
    if (!now.shown) return;
  }
  const { dt } = now;
  if (now.stopped) company.extra += dt;
  const clock = now.clock + company.extra;

  // Waiting, and standing. In a stop everybody waits, the hands once they have let go.
  const stopping = now.stopped && stops;
  const waits = now.waiting && !now.walking && !now.driving;
  const ownTime = waits && (stopping ? company.since > 5 && manners : manners);
  company.still = slide(company.still, ownTime, 0.9, now.walking ? 0.35 : 0.7, dt);
  company.stood = slide(company.stood, now.planted && !now.walking, 1.1, 0.25, dt);
  if (company.stood > 0 && (manners || stopping)) {
    const leg = legAt(ways, clock) * smooth(company.stood);
    b.hip = leg * (now.work > 0 ? 0.045 - 0.028 * now.work : 0.045);
  }
  if (company.still > 0) {
    // Between habits the eyes go somewhere all the same, and the shoulders a little.
    const gaze = gazeAt(ways, clock);
    const calm = smooth(company.still);
    const turns = now.stance === 'standing' ? 0.16 : 0.08;
    lay(b, calm, gaze * (1 - turns), 0.05 - 0.05 * Math.abs(gaze), gaze * turns, 0);
    habitAt(ways, now.stance, clock, habit);
    if (habit.habit && habit.weight > 0) {
      const w = smooth(habit.weight) * smooth(company.still);
      const { state } = hands;
      layHabit(habit.habit, habit.second, company.tall, company.broad, state);
      if (habit.habit.right) hands.right = w;
      if (habit.habit.left) hands.left = w;
      lay(b, w, state.lookYaw, state.lookPitch, state.twist, state.lean);
      if (habit.habit.heel && now.planted) {
        b.heel = habit.habit.heel(habit.second) * w;
        // On both feet to go up on them.
        b.hip *= 1 - Math.min(1, w);
      }
    }
  }
  if (manners) {
    lookOut(company);
    greet(company, visitor);
    signal(company);
  }
  if (stops) halt(company);
}
