/**
 * How the camera goes from one view to another (art entry H1).
 *
 * It flies where there is a clear way: over the yard, above the trees, along
 * the hall, taking longer over longer trips. Between the yard and the hall it
 * flies to one of the great glazed bays beside the dock, and the glass melts
 * away in front of it for a moment: the picture changes over from just outside
 * the pane to just inside it, so the camera is never in the wall and the eye
 * keeps its bearings. Right across the site it sets off, the picture dissolves,
 * and it glides the last few metres into the new view. Heading and pitch are
 * turned directly, so the horizon stays level however far the camera turns.
 *
 * Working if no frame between any two views is inside a wall, a roof, a machine
 * or a silo, and none looks further down than the steeper of its two ends.
 */
import {
  BAY_MIDDLE,
  CANOPY,
  distanceTo,
  HALL_SOLIDS,
  isIndoors,
  PANES,
  SILOS,
  wayIsClear,
  YARD_BY_HALL,
  YARD_SOLIDS,
  type CameraSolid,
  type Point,
} from './cameraSolids';

export interface CameraPose {
  readonly eye: Point;
  readonly target: Point;
  readonly fov: number;
}

/** A frame of a flight. Reused from frame to frame: copy what must be kept. */
export interface FlightFrame {
  eye: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const createFlightFrame = (): FlightFrame => ({
  eye: [0, 0, 0],
  target: [0, 0, 0],
  fov: 65,
});

export interface FlightPlan {
  readonly kind: 'fly' | 'through' | 'dissolve';
  readonly seconds: number;
  /** When the picture changes over: at the pane, or in a dissolve. */
  readonly cutAt: number;
  /** How long the old picture takes to melt, and how long it is held first. */
  readonly melt: number;
  readonly hold: number;
  sample(seconds: number, out: FlightFrame): FlightFrame;
}

/** The longest way flown in one go. Beyond it the ground would only blur past. */
export const LONGEST_FLIGHT = 185;
/** Nearest the camera comes to a building on its way, and to a machine indoors. */
const YARD_CLEARANCE = 3;
const HALL_CLEARANCE = 1.6;
/** Over this distance from either end of its way the camera may be among the trees. */
const NEAR_END = 22;
const STEPS = 48;
/** Where the picture changes over at a pane: this far outside the wall's line, and inside it. */
const PANE_OUTSIDE = 2.4;
const PANE_INSIDE = 1.5;
/** The furthest the camera looks to one side as it goes through, in radians. */
const PANE_ASIDE = 0.62;
/** What a metre too near the brick beside a bay counts for, in metres of a longer way. */
const BRICK = 9;
/** The same for each radian it looks away from the glass. */
const AWAY = 60;
/** The same for a metre too near the silos. */
const CROWD = 5;
/** How square to the wall a way goes through: as it comes, half as slanting, nearly straight. */
const SQUARER = [1, 0.5, 0.15];
/** How far a way swings out from the hall over the yard, as a share of its length there. */
const OUTWARDS = [0, 0.5, 1];
/** A way keeps this far from the silos if it can, or they would fill the picture. */
const SILO_ROOM = 14;

const SET_OFF = 0.38;
const ARRIVE = 1.25;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const clamp01 = (t: number) => clamp(t, 0, 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** From `a` to `b` as `t` goes 0 to 1, leaving at slope `m` and arriving at slope `n`. */
const curve = (a: number, b: number, m: number, n: number, t: number) => {
  const left = 1 - t;
  return a * (1 + 2 * t) * left * left + b * (3 - 2 * t) * t * t + (m * left - n * t) * t * left;
};

interface Aim {
  yaw: number;
  pitch: number;
  distance: number;
}

const aimOf = ({ eye, target }: CameraPose): Aim => {
  const x = target[0] - eye[0];
  const y = target[1] - eye[1];
  const z = target[2] - eye[2];
  const flat = Math.hypot(x, z);
  return {
    yaw: Math.atan2(x, z),
    pitch: Math.atan2(y, flat),
    distance: Math.max(Math.hypot(flat, y), 1e-3),
  };
};

/** The short way round from one heading to another. */
const turn = (from: number, to: number) => {
  const d = (((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI);
  return d - Math.PI;
};

const apart = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

function lookFrom(out: FlightFrame, yaw: number, pitch: number, distance: number): void {
  const flat = Math.cos(pitch) * distance;
  out.target[0] = out.eye[0] + Math.sin(yaw) * flat;
  out.target[1] = out.eye[1] + Math.sin(pitch) * distance;
  out.target[2] = out.eye[2] + Math.cos(yaw) * flat;
}

/** A place on the way, 0 to 1 along it. */
type Way = (t: number) => [number, number, number];

/** Straight from `a` to `b` in plan, but for `bow` metres sideways, with `lift` metres of arch. */
const arch =
  (a: Point, b: Point, lift: number, bow: readonly [number, number] = [0, 0]): Way =>
  (t) => {
    const middle = 4 * t * (1 - t);
    return [
      mix(a[0], b[0], t) + bow[0] * middle,
      mix(a[1], b[1], t) + lift * middle,
      mix(a[2], b[2], t) + bow[1] * middle,
    ];
  };

function isClear(
  way: Way,
  solids: readonly CameraSolid[],
  clearance: number,
  allowed: (point: Point, t: number) => boolean
): boolean {
  let last = way(0);
  for (let i = 1; i <= STEPS; i += 1) {
    const next = way(i / STEPS);
    if (!allowed(next, i / STEPS) || !wayIsClear(last, next, solids, clearance)) return false;
    last = next;
  }
  return true;
}

/** How far the camera can slide from `eye` along a heading, up to `most` metres. */
function room(eye: Point, x: number, z: number, most: number): number {
  const indoors = isIndoors(...eye);
  const solids = indoors ? HALL_SOLIDS : YARD_SOLIDS;
  for (let d = most; d > 0.4; d *= 0.6) {
    const end: Point = [eye[0] + x * d, eye[1], eye[2] + z * d];
    if (indoors && !isIndoors(end[0] + x, eye[1], end[2] + z)) continue;
    if (wayIsClear(eye, end, solids, 1)) return d;
  }
  return 0;
}

const YARD_LIFTS = [0, 4, 8, 13, 19, 26];
const HALL_LIFTS = [0, 2, 4];
/** Over the yard the way swings out from the buildings by this share of its length. */
const BOW = 0.09;

/** A way between two places that are both in the yard or both in the hall. */
function openWay(from: Point, to: Point): Way | undefined {
  const length = apart(from, to);
  const indoors = isIndoors(...from);
  if (length > (indoors ? 75 : LONGEST_FLIGHT)) return undefined;
  if (indoors) {
    return HALL_LIFTS.map((lift) => arch(from, to, lift)).find((way) =>
      isClear(way, HALL_SOLIDS, HALL_CLEARANCE, (p) => isIndoors(...p))
    );
  }
  const flat = Math.hypot(to[0] - from[0], to[2] - from[2]);
  // Square to the way, on the side away from the middle of the hall.
  const x = (to[2] - from[2]) / Math.max(flat, 1e-3);
  const z = (from[0] - to[0]) / Math.max(flat, 1e-3);
  const out = Math.sign(x * (from[0] + to[0]) + z * (from[2] + to[2])) * flat * BOW;
  const allowed = (p: Point, t: number) => p[1] >= CANOPY || Math.min(t, 1 - t) * flat <= NEAR_END;
  for (const bow of [out, 0])
    for (const lift of YARD_LIFTS) {
      const way = arch(from, to, lift, [x * bow, z * bow]);
      if (isClear(way, YARD_SOLIDS, YARD_CLEARANCE, allowed)) return way;
    }
  return undefined;
}

interface PaneWay {
  readonly length: number;
  /** The whole way either side of the wall, and how fast each runs at the pane for one metre a second. */
  readonly before: Way;
  readonly after: Way;
  readonly rates: readonly [number, number];
  readonly lengths: readonly [number, number];
  /** The wall and the middle of the bay it goes through. */
  readonly wall: number;
  readonly bay: number;
  /** The wall's own line, pointing into the hall. */
  readonly inward: number;
  isClear(): boolean;
}

/** The ways to try between the yard and the hall through a pane of the end walls. */
function paneWays(from: Point, to: Point): PaneWay[] {
  const entering = isIndoors(...to);
  const ways: PaneWay[] = [];
  for (const pane of PANES)
    for (const style of SQUARER.flatMap((s) => OUTWARDS.map((o) => [s, o]))) {
      const [squarer, outwards] = style;
      const side = Math.sign(pane[2]);
      // Out of the hall is towards `side`; the way crosses the wall at 45 degrees at the flattest.
      const across = entering ? -side : side;
      const ahead = Math.max(Math.abs(to[2] - from[2]), 1);
      const slant = clamp((to[0] - from[0]) / ahead, -1, 1) * squarer;
      const fall = clamp((to[1] - from[1]) / (2 * ahead), -0.25, 0.25);
      const size = Math.hypot(slant, fall, 1);
      const dir: Point = [slant / size, fall / size, across / size];
      const at = (out: number): Point => {
        const step = (out * side) / dir[2];
        return [pane[0] + dir[0] * step, pane[1] + dir[1] * step, pane[2] + out * side];
      };
      const [outside, inside] = [at(PANE_OUTSIDE), at(-PANE_INSIDE)];
      const [first, second] = entering ? [outside, inside] : [inside, outside];
      const lengths = [apart(from, first), apart(second, to)] as const;
      const length = lengths[0] + lengths[1];
      if (length > LONGEST_FLIGHT) continue;
      // Off along the straight line, and through the pane square enough to see in.
      const off = first.map((v, k) => v - from[k]);
      const on = to.map((v, k) => v - second[k]);
      // Over the yard it may swing out from the hall, round the silos.
      if (entering) off[2] += side * outwards * lengths[0];
      else on[2] -= side * outwards * lengths[1];
      const before: Way = (t) => {
        const p = first.map((v, k) => curve(from[k], v, off[k], dir[k] * lengths[0], t));
        return p as [number, number, number];
      };
      const after: Way = (t) => {
        const p = second.map((v, k) => curve(v, to[k], dir[k] * lengths[1], on[k], t));
        return p as [number, number, number];
      };
      const [yard, hall] = entering ? [before, after] : [after, before];
      const yardSide = (p: Point) => (p[2] - pane[2]) * side >= PANE_OUTSIDE - 0.05 && p[1] > 5;
      const hallSide = (p: Point) =>
        isIndoors(...p) && (p[2] - pane[2]) * side <= 0.05 - PANE_INSIDE;
      ways.push({
        length,
        before,
        after,
        wall: pane[2],
        bay: Math.sign(pane[0]) * BAY_MIDDLE,
        rates: [1 / Math.max(lengths[0], 1), 1 / Math.max(lengths[1], 1)],
        lengths,
        inward: side > 0 ? Math.PI : 0,
        isClear: () =>
          isClear(yard, YARD_BY_HALL, 0.4, yardSide) &&
          isClear(hall, HALL_SOLIDS, HALL_CLEARANCE, hallSide),
      });
    }
  return ways;
}

/** The flight along one such way. */
function planThrough(
  from: CameraPose,
  to: CameraPose,
  pane: PaneWay,
  a: Aim,
  b: Aim,
  yaw: number,
  wanted: number
): FlightPlan {
  const seconds = Math.min(3.8, wanted);
  // The longer side gets more of the time, but not its full share: it is flown faster.
  const [l0, l1] = pane.lengths.map((l) => Math.sqrt(Math.max(l, 6)));
  const cutAt = (seconds * l0) / (l0 + l1);
  const rest = seconds - cutAt;
  // One speed on both sides of the glass, and never so high that a side would overshoot.
  const speed = 1.35 * Math.min(pane.lengths[0] / cutAt, pane.lengths[1] / rest);
  const share = cutAt / seconds;
  // Through the glass it looks into the hall, or out of it, not along the wall.
  const straight = a.yaw + yaw * share;
  const facing = [pane.inward, pane.inward + Math.PI]
    .map((h) => straight + turn(straight, h))
    .sort((p, q) => Math.abs(p - straight) - Math.abs(q - straight))[0];
  const middle = clamp(straight, facing - PANE_ASIDE, facing + PANE_ASIDE);
  const end = a.yaw + yaw;
  const swing = (middle - a.yaw) * (end - middle) > 0 ? yaw / seconds : 0;
  return {
    kind: 'through',
    seconds,
    cutAt,
    melt: 0.24,
    hold: 0,
    sample(at, out) {
      const t = clamp(at, 0, seconds);
      const whole = smooth(t / seconds);
      let heading: number;
      if (t < cutAt) {
        const u = t / cutAt;
        out.eye = pane.before(curve(0, 1, 0, speed * pane.rates[0] * cutAt, u));
        heading = curve(a.yaw, middle, 0, swing * cutAt, u);
      } else {
        const u = (t - cutAt) / rest;
        out.eye = pane.after(curve(0, 1, speed * pane.rates[1] * rest, 0, u));
        heading = curve(middle, end, swing * rest, 0, u);
      }
      lookFrom(out, heading, mix(a.pitch, b.pitch, whole), mix(a.distance, b.distance, whole));
      out.fov = mix(from.fov, to.fov, whole);
      return out;
    },
  };
}

const seen = createFlightFrame();

/**
 * What the last stretch to a pane costs in metres: for coming too near the brick
 * beside the bay, and for not looking at the glass it goes through. Up close the
 * piers would fill the picture, and so would the silos on the way there.
 */
function poorSight(pane: PaneWay, plan: FlightPlan): number {
  let brick = 0;
  let away = 0;
  let crowd = 0;
  for (let i = 0; i <= STEPS; i += 1) {
    const { eye, target } = plan.sample((plan.seconds * i) / STEPS, seen);
    const out = (eye[2] - pane.wall) * Math.sign(pane.wall);
    if (out < 0) continue;
    crowd = Math.max(crowd, SILO_ROOM - distanceTo(SILOS, eye));
    if (out > 26) continue;
    brick = Math.max(brick, Math.abs(eye[0] - pane.bay) - 1.5 - out * 0.7);
    const look = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
    // A little way inside the glass, in the middle of the bay.
    const there = Math.atan2(pane.bay - eye[0], pane.wall - Math.sign(pane.wall) * 12 - eye[2]);
    away = Math.max(away, Math.abs(turn(there, look)) - 0.35);
  }
  return BRICK * brick + AWAY * away + CROWD * crowd;
}

export function planFlight(from: CameraPose, to: CameraPose): FlightPlan {
  const a = aimOf(from);
  const b = aimOf(to);
  const yaw = turn(a.yaw, b.yaw);
  // A turn takes its time too: half round is worth some seventy metres.
  const work = (length: number) => length + (Math.abs(yaw) / Math.PI) * 70;
  const together = isIndoors(...from.eye) === isIndoors(...to.eye);
  const way = together ? openWay(from.eye, to.eye) : undefined;

  if (way) {
    const seconds = Math.min(3, 0.75 + work(apart(from.eye, to.eye)) * 0.0125);
    return {
      kind: 'fly',
      seconds,
      cutAt: Infinity,
      melt: 0,
      hold: 0,
      sample(at, out) {
        const t = smooth(clamp01(at / seconds));
        out.eye = way(t);
        lookFrom(out, a.yaw + yaw * t, mix(a.pitch, b.pitch, t), mix(a.distance, b.distance, t));
        out.fov = mix(from.fov, to.fov, t);
        return out;
      },
    };
  }

  if (!together) {
    let best: FlightPlan | undefined;
    let least = Infinity;
    // Shortest first, and what stands in the way last: that is the slow part.
    for (const pane of paneWays(from.eye, to.eye).sort((p, q) => p.length - q.length)) {
      if (pane.length >= least) break;
      const plan = planThrough(from, to, pane, a, b, yaw, 1 + work(pane.length) * 0.0135);
      const cost = pane.length + poorSight(pane, plan);
      if (cost >= least || !pane.isClear()) continue;
      best = plan;
      least = cost;
    }
    if (best) return best;
  }

  // Both ends move forward on the level, so what is in the picture only grows a
  // little: the eye reads one movement across the change. It arrives a little from
  // the right, which keeps the lamps on the left of both yard views out of the way.
  const setOff = room(from.eye, Math.sin(a.yaw), Math.cos(a.yaw), 3.2);
  const aside = b.yaw + Math.PI + 0.75;
  const back = room(to.eye, Math.sin(aside), Math.cos(aside), 1.8);
  return {
    kind: 'dissolve',
    seconds: SET_OFF + ARRIVE,
    cutAt: SET_OFF,
    melt: 0.24,
    hold: 0.06,
    sample(at, out) {
      const leaving = at < SET_OFF;
      const pose = leaving ? from : to;
      const aim = leaving ? a : b;
      const t = leaving ? clamp01(at / SET_OFF) : clamp01((at - SET_OFF) / ARRIVE);
      const slide = leaving ? setOff * t * t : back * (1 - t) ** 3;
      const along = leaving ? a.yaw : aside;
      out.eye[0] = pose.eye[0] + Math.sin(along) * slide;
      out.eye[1] = pose.eye[1];
      out.eye[2] = pose.eye[2] + Math.cos(along) * slide;
      lookFrom(out, aim.yaw, aim.pitch, aim.distance);
      out.fov = pose.fov;
      return out;
    },
  };
}
