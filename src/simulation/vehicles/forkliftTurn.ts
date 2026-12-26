/**
 * How a forklift is DRAWN leaving a pick or a drop (art entry D3).
 *
 * The plant's own forklift backs straight out, stands, and turns on its own
 * middle at 1.2 rad/s: right for the timetable, wrong for the eye, because a
 * forklift steers with its back wheels. Its front wheels hold the floor and
 * the back swings round them. So this plans a path the front axle can really
 * follow, one curve that backs out and comes about, inside the seconds the
 * plant already spends on the reverse, the stand and the first of the drive
 * off. Nothing here feeds the route, the registry, the telemetry or the
 * truck: those keep the plant's own motion (`forkliftWork.ts`), and the drawn
 * body comes back onto it over the first metres of the drive away.
 *
 * Frame: metres and radians about the marker. `along` is forward on the line
 * the forklift came in on, `side` is to its +x hand, `yaw` turns from +z
 * toward +x, as a vehicle's heading does.
 *
 * Working if `forkliftTurn.test.ts` finds a loaded half turn lasting five
 * seconds or more with the front axle never sliding sideways, and the plant's
 * own motion the same with the switch on or off.
 */
import { artOn } from '../../runtime/artSwitches';
import { FORKLIFT_INSERT_METRES, FORKLIFT_REVERSE_METRES } from './forkliftWork';

/** Front axle ahead of the vehicle's origin, and the distance between its axles (forklift.glb). */
export const FORKLIFT_FRONT_AXLE = 0.5485;
export const FORKLIFT_WHEELBASE = 1.518;
/**
 * How far over the back wheels are drawn, radians (60 degrees). A real truck reaches
 * about 80, but in this shell a wheel that far over stood out of its arch as if it
 * had come off.
 */
export const FORKLIFT_FULL_LOCK = 1.05;
/**
 * With art entry endCars, 45 degrees: at 60 the tyre's corner still stood a hand's
 * breadth out past the counterweight, whatever way the wheel was drawn in.
 */
export const forkliftFullLock = (): number => (artOn('endCars') ? 0.78 : FORKLIFT_FULL_LOCK);

/** The operation lengths these seconds were set against; a longer one stretches them. */
const NOMINAL_SECONDS = { pickup: 7, dropoff: 6 } as const;
/** Seconds a half turn takes: loaded, and with empty forks. */
const HALF_TURN_SECONDS = { pickup: 5.05, dropoff: 4.2 } as const;
/** It is still finishing the turn as the plant's forklift begins to pull away. */
const OVERLAP_SECONDS = { pickup: 1, dropoff: 0.75 } as const;
/** Seconds the turn takes to come up to speed, and to die away. */
const TURN_RAMP_SECONDS = 1.15;
const REVERSE_RAMP_SECONDS = 0.65;
/** The plant's standing turn: 1.2 rad/s to within 0.05 rad (stepForkliftMotion). */
const PLANT_TURN_RATE = 1.2;
const PLANT_TURN_TOLERANCE = 0.05;
/** Into the operation, seconds: when it starts backing out, and when it has stopped. */
const REVERSE_WINDOW = { pickup: [3.85, 6.85], dropoff: [3.35, 6.15] } as const;
/** Into a pickup, seconds: the forks take the weight, rise clear, and tip back. */
export const FORKLIFT_LIFT_WINDOW = [2.8, 3.75] as const;
/** The mast leans back as the weight comes up, so the nose has a reason to go down. */
const TILT_WINDOW = [2.95, 3.9] as const;
/** The weight comes onto the forks, or off them, over this window. */
const WEIGHT_WINDOW = { pickup: [2.8, 3.02], dropoff: [2.72, 2.96] } as const;
const INSERT_SECONDS = { pickup: 2.55, dropoff: 1.95 } as const;
/** Lifted this much past its carrying height, then let down to it on the way back. */
const LIFT_OVER_METRES = 0.06;
const TILT_BACK = -0.055;
const STEP = 1 / 60;

export interface ForkliftTurnRequest {
  action: 'pickup' | 'dropoff';
  /** The plant's own operation time, seconds. */
  duration: number;
  /** From the heading it came in on to the one it leaves on, signed the way it will turn. */
  turn: number;
}

export interface ForkliftTurnPlan extends ForkliftTurnRequest {
  /** This operation's seconds to one of the nominal length's. */
  pace: number;
  reverseStart: number;
  reverseEnd: number;
  turnStart: number;
  turnEnd: number;
  /** Per sample: axle along, axle side, yaw, axle speed (negative: backwards), yaw rate. */
  samples: Float32Array;
  count: number;
}

export interface ForkliftTurnPose {
  /** The vehicle origin, metres about the marker. */
  along: number;
  side: number;
  yaw: number;
  /** The front axle's own speed, and the turn's rate. */
  speed: number;
  yawRate: number;
  /** Drawn steering, in the controller's sign: positive turns it toward +x going forward. */
  steer: number;
}

export const createForkliftTurnPose = (): ForkliftTurnPose => ({
  along: 0,
  side: 0,
  yaw: 0,
  speed: 0,
  yawRate: 0,
  steer: 0,
});

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const ease = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / Math.max(1e-6, to - from), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Up over `ramp` seconds, level, and down over `ramp`. */
const swell = (t: number, from: number, to: number, ramp: number) => {
  const r = Math.min(ramp, (to - from) / 2);
  return t <= from || t >= to ? 0 : ease(from, from + r, t) * (1 - ease(to - r, to, t));
};

/** Plans one departure, or null where there is no time for it in the operation. */
export function planForkliftTurn(request: ForkliftTurnRequest): ForkliftTurnPlan | null {
  const { action, duration, turn } = request;
  if (!Number.isFinite(turn) || !Number.isFinite(duration)) return null;
  const pace = Math.max(0.1, duration) / NOMINAL_SECONDS[action];
  const reverseStart = REVERSE_WINDOW[action][0] * pace;
  const latest = REVERSE_WINDOW[action][1] * pace;
  const size = Math.abs(turn);
  const plantTurns = Math.max(0, size - PLANT_TURN_TOLERANCE) / PLANT_TURN_RATE;
  // The reverse may outlast the operation: the plant is standing to turn by then.
  const reverseEnd = Math.min(latest, duration + plantTurns);
  if (reverseEnd - reverseStart < 1.4) return null;
  const turnEnd = duration + plantTurns + OVERLAP_SECONDS[action];
  // Smaller turns take less time, but never go quicker than the ramps read.
  const seconds = Math.max(2.8, HALF_TURN_SECONDS[action] * Math.pow(size / Math.PI, 0.8));
  const turnStart = Math.max(reverseStart + 0.45, turnEnd - seconds);
  if (size > 1e-3 && turnEnd - turnStart < 1.6) return null;

  const count = Math.ceil(turnEnd / STEP) + 2;
  let turned = 0;
  for (let i = 0; i < count; i += 1)
    turned += swell(i * STEP, turnStart, turnEnd, TURN_RAMP_SECONDS);
  const rate = turned > 0 ? turn / (turned * STEP) : 0;
  // Forward travel is linear in the reverse's speed, so one pass finds it.
  let yaw = 0;
  let reach = 0;
  for (let i = 0; i < count; i += 1) {
    yaw += swell(i * STEP, turnStart, turnEnd, TURN_RAMP_SECONDS) * rate * STEP;
    reach += swell(i * STEP, reverseStart, reverseEnd, REVERSE_RAMP_SECONDS) * Math.cos(yaw) * STEP;
  }
  // The origin ends as far back as the plant's does, whichever way it now faces.
  const back = FORKLIFT_FRONT_AXLE + FORKLIFT_REVERSE_METRES - FORKLIFT_FRONT_AXLE * Math.cos(turn);
  const speed = reach > 0.2 ? back / reach : 0;

  const samples = new Float32Array(count * 5);
  let along = FORKLIFT_FRONT_AXLE;
  let side = 0;
  yaw = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i * STEP;
    const v = -speed * swell(t, reverseStart, reverseEnd, REVERSE_RAMP_SECONDS);
    const w = rate * swell(t, turnStart, turnEnd, TURN_RAMP_SECONDS);
    samples.set([along, side, yaw, v, w], i * 5);
    yaw += w * STEP;
    along += v * Math.cos(yaw) * STEP;
    side += v * Math.sin(yaw) * STEP;
  }
  return {
    action,
    duration,
    turn,
    pace,
    reverseStart,
    reverseEnd,
    turnStart,
    turnEnd,
    samples,
    count,
  };
}

/** The drawn body `clock` seconds after the operation began. Allocates nothing. */
export function sampleForkliftTurn(
  plan: ForkliftTurnPlan,
  clock: number,
  out: ForkliftTurnPose
): ForkliftTurnPose {
  const { samples, count } = plan;
  const at = clamp(clock / STEP, 0, count - 1);
  const i = Math.min(count - 2, Math.floor(at));
  const f = at - i;
  const read = (slot: number) => samples[i * 5 + slot] * (1 - f) + samples[(i + 1) * 5 + slot] * f;
  out.yaw = read(2);
  const insert =
    FORKLIFT_INSERT_METRES * (1 - ease(0, INSERT_SECONDS[plan.action], clock / plan.pace));
  out.along = read(0) - FORKLIFT_FRONT_AXLE * Math.cos(out.yaw) - insert;
  out.side = read(1) - FORKLIFT_FRONT_AXLE * Math.sin(out.yaw);
  out.speed = read(3);
  out.yawRate = read(4);
  // The angle the back wheels must stand at for the axle to roll as it does,
  // turned a third of a second ahead of the body: the driver winds it on first.
  const ahead = Math.min(count - 1, Math.round(at + 20));
  const v = samples[ahead * 5 + 3];
  const w = samples[ahead * 5 + 4];
  const bend = Math.atan2(FORKLIFT_WHEELBASE * Math.abs(w), Math.abs(v) + 0.02);
  // Backing, the wheels go the other way over for the same swing of the tail;
  // stopped, they stay where the reverse left them until the turn dies away.
  const dying = 1 - ease(plan.turnEnd - 1.1, plan.turnEnd - 0.2, clock);
  out.steer = -Math.sign(plan.turn) * Math.min(forkliftFullLock(), bend) * dying;
  return out;
}

/** What the forks are doing `seconds` into a floor or deck operation, as drawn. */
export interface ForkliftHandlingPose {
  forkHeight: number;
  mastTilt: number;
  /** The share of the load's weight the forks carry, 0 to 1. */
  weight: number;
  /** How far the tines are into the pallet, 0 to 1. */
  inserted: number;
}

export function sampleForkliftHandling(
  action: 'pickup' | 'dropoff',
  seconds: number,
  duration: number,
  surface: number,
  carryHeight: number,
  out: ForkliftHandlingPose
): ForkliftHandlingPose {
  const clock = (seconds * NOMINAL_SECONDS[action]) / Math.max(0.1, duration);
  const [on, full] = WEIGHT_WINDOW[action];
  const weighing = ease(on, full, clock);
  const entered = ease(0, INSERT_SECONDS[action], clock);
  if (action === 'pickup') {
    const lift = ease(FORKLIFT_LIFT_WINDOW[0], FORKLIFT_LIFT_WINDOW[1], clock);
    const down = ease(4.9, 6.4, clock);
    out.weight = weighing;
    out.inserted = entered * (1 - lift);
    out.forkHeight =
      surface + (carryHeight + LIFT_OVER_METRES - surface) * lift - LIFT_OVER_METRES * down;
    out.mastTilt = TILT_BACK * ease(TILT_WINDOW[0], TILT_WINDOW[1], clock);
  } else {
    out.weight = 1 - weighing;
    out.inserted = entered * (1 - ease(4.4, 5.2, clock));
    out.forkHeight =
      clock < 2 ? carryHeight : carryHeight + (surface - carryHeight) * ease(2, 2.95, clock);
    out.mastTilt = TILT_BACK * (1 - ease(0.9, 2, clock));
  }
  return out;
}

/**
 * One departure under way: its plan, its clock, and how far the plant's
 * forklift has driven since it began to leave.
 */
export interface ForkliftTurnState {
  plan: ForkliftTurnPlan;
  clock: number;
  /** The marker, and the heading it came in on. */
  x: number;
  z: number;
  heading: number;
  /** The plant's own standing place after the operation, metres along from the marker. */
  rest: number;
  /** The plant's wheel travel when it began to leave; NaN while it still works. */
  departed: number;
}

export interface ForkliftDrawnPose {
  x: number;
  z: number;
  heading: number;
}

/** The drawn body during the operation itself. */
export function drawForkliftWork(
  state: ForkliftTurnState,
  pose: ForkliftTurnPose,
  out: ForkliftDrawnPose
): ForkliftDrawnPose {
  sampleForkliftTurn(state.plan, state.clock, pose);
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  out.x = state.x + sin * pose.along + cos * pose.side;
  out.z = state.z + cos * pose.along - sin * pose.side;
  out.heading = state.heading + pose.yaw;
  return out;
}

/** Metres over which it comes back onto its lane: a gentle S, longer for a wider gap. */
const rejoinMetres = (gap: number) => clamp(gap * 3.4, 2.2, 6.5);

/**
 * The drawn body as the plant's forklift turns and drives off. Returns false
 * once the two are one again.
 */
export function drawForkliftDeparture(
  state: ForkliftTurnState,
  plant: { x: number; z: number; heading: number; wheelTravel: number },
  pose: ForkliftTurnPose,
  out: ForkliftDrawnPose
): boolean {
  drawForkliftWork(state, pose, out);
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  const restX = state.x + sin * state.rest;
  const restZ = state.z + cos * state.rest;
  const driven = Math.max(0, plant.wheelTravel - state.departed);
  const gapX = out.x - restX;
  const gapZ = out.z - restZ;
  const metres = rejoinMetres(Math.hypot(gapX, gapZ));
  const t = clamp(driven / metres, 0, 1);
  const left = 1 - t * t * (3 - 2 * t);
  out.x = plant.x + gapX * left;
  out.z = plant.z + gapZ * left;
  if (driven > 0) {
    // Once it drives, the plant's heading is the road's: follow its bends, and
    // point along the S it is really making.
    const away = state.heading + state.plan.turn;
    const bend = Math.atan2(Math.sin(plant.heading - away), Math.cos(plant.heading - away));
    const slope = (-6 * t * (1 - t)) / metres;
    const lateral = (gapX * Math.cos(plant.heading) - gapZ * Math.sin(plant.heading)) * slope;
    out.heading += bend * clamp(driven / 0.8, 0, 1) + Math.atan(lateral);
  }
  return t < 1 || state.clock < state.plan.turnEnd;
}

/**
 * Any other standing turn: a pallet that was not ready, or an empty truck
 * turning back before a dock. The plant's forklift spins on its own middle
 * there; the drawn one keeps its front axle where it stood and swings its back
 * round, then makes up the ground over the first metres it drives.
 */
export interface ForkliftPivotState {
  /** Metres the drawn origin stands off the plant's own. */
  offsetX: number;
  offsetZ: number;
  /** Radians the drawn heading still has to swing: it eases into a turn and out of it. */
  behind: number;
  /** Turning now, with room for the back to swing. */
  swinging: boolean;
  /** The plant's wheel travel when it last stood. */
  stoodAt: number;
  x: number;
  z: number;
  heading: number;
}
export const createForkliftPivot = (): ForkliftPivotState => ({
  offsetX: 0,
  offsetZ: 0,
  behind: 0,
  swinging: false,
  stoodAt: Number.NaN,
  x: Number.NaN,
  z: Number.NaN,
  heading: Number.NaN,
});
/** Metres the tail reaches behind the front axle. */
const TAIL_METRES = FORKLIFT_FRONT_AXLE + 1.26;
/** How quickly the drawn swing closes on the plant's turn, per second. */
const PIVOT_FOLLOW = 3.6;

export function drawForkliftPivot(
  state: ForkliftPivotState,
  plant: { x: number; z: number; heading: number; wheelTravel: number },
  blocked: (x: number, z: number) => boolean,
  deltaSeconds: number,
  out: ForkliftDrawnPose
): ForkliftDrawnPose {
  const from = state.heading;
  const turned = Math.atan2(Math.sin(plant.heading - from), Math.cos(plant.heading - from));
  const still = Math.hypot(plant.x - state.x, plant.z - state.z) < 0.002;
  state.x = plant.x;
  state.z = plant.z;
  state.heading = plant.heading;
  out.x = plant.x;
  out.z = plant.z;
  out.heading = plant.heading;
  if (still && Math.abs(turned) > 1e-4 && Math.abs(turned) < 0.5) {
    if (!state.swinging) {
      const axleX = plant.x + Math.sin(from) * FORKLIFT_FRONT_AXLE;
      const axleZ = plant.z + Math.cos(from) * FORKLIFT_FRONT_AXLE;
      state.swinging = true;
      state.offsetX = state.offsetZ = state.behind = 0;
      for (let swing = 0; swing <= Math.PI && state.swinging; swing += 0.3) {
        const at = from + Math.sign(turned) * swing;
        for (const side of [-0.45, 0.45])
          if (
            blocked(
              axleX - Math.sin(at) * TAIL_METRES + Math.cos(at) * side,
              axleZ - Math.cos(at) * TAIL_METRES - Math.sin(at) * side
            )
          )
            state.swinging = false;
      }
      state.stoodAt = state.swinging ? plant.wheelTravel : Number.NaN;
    }
    if (state.swinging) state.behind += turned;
  } else if (!still) state.swinging = false;
  if (!Number.isFinite(state.stoodAt)) return out;
  // The front axle stays put through whatever the body swings this frame.
  const drawn = plant.heading - state.behind;
  state.behind *= Math.exp(-PIVOT_FOLLOW * Math.max(0, deltaSeconds));
  out.heading -= state.behind;
  state.offsetX += (Math.sin(drawn) - Math.sin(out.heading)) * FORKLIFT_FRONT_AXLE;
  state.offsetZ += (Math.cos(drawn) - Math.cos(out.heading)) * FORKLIFT_FRONT_AXLE;
  const metres = rejoinMetres(Math.hypot(state.offsetX, state.offsetZ));
  const t = clamp((plant.wheelTravel - state.stoodAt) / metres, 0, 1);
  const left = 1 - t * t * (3 - 2 * t);
  out.x += state.offsetX * left;
  out.z += state.offsetZ * left;
  const across = state.offsetX * Math.cos(plant.heading) - state.offsetZ * Math.sin(plant.heading);
  out.heading += Math.atan((across * -6 * t * (1 - t)) / metres);
  if (t >= 1) state.stoodAt = Number.NaN;
  return out;
}

/** Corners of the body and its load that sweep widest, metres from the origin: x, z. */
const SWEPT = [
  [0.45, -1.22],
  [-0.45, -1.22],
  [0.47, 0],
  [-0.47, 0],
  [0.5, 1.7],
  [-0.5, 1.7],
] as const;

/**
 * The plan to leave a marker by. A half turn may go either way round, so it
 * goes the way with more room; anywhere else there is only one short way.
 */
export function chooseForkliftTurn(
  request: ForkliftTurnRequest,
  place: { x: number; z: number; heading: number },
  blocked: (x: number, z: number) => boolean
): ForkliftTurnPlan | null {
  const first = planForkliftTurn(request);
  if (!first || Math.abs(request.turn) < 2.6) return first;
  const second = planForkliftTurn({
    ...request,
    turn: request.turn - Math.sign(request.turn) * Math.PI * 2,
  });
  if (!second) return first;
  const sin = Math.sin(place.heading);
  const cos = Math.cos(place.heading);
  const pose = createForkliftTurnPose();
  const touches = (plan: ForkliftTurnPlan) => {
    let count = 0;
    for (let clock = plan.turnStart; clock <= plan.turnEnd; clock += 0.2) {
      sampleForkliftTurn(plan, clock, pose);
      const yawSin = Math.sin(pose.yaw);
      const yawCos = Math.cos(pose.yaw);
      for (const [bodyX, bodyZ] of SWEPT) {
        const along = pose.along + bodyZ * yawCos - bodyX * yawSin;
        const side = pose.side + bodyZ * yawSin + bodyX * yawCos;
        if (blocked(place.x + sin * along + cos * side, place.z + cos * along - sin * side))
          count += 1;
      }
    }
    return count;
  };
  const firstTouches = touches(first);
  return firstTouches > 0 && touches(second) < firstTouches ? second : first;
}
