/**
 * A ROUND TO A FAULT, ON FOOT (C2): `followInspection`'s walk in real steps.
 *
 * Out from the post in one plan, stand at the machine, home in another. Called
 * off half way, the walker finishes the stride, stops, turns round and comes
 * back. The trip is a handful of numbers on the pose, so it can be saved and
 * held; the plans are made from them and kept with the route.
 *
 * Working if `inspectionWalking.test.ts` finds no slide or jump through a round,
 * a recall or a return, and the walker home before their duty is let go.
 */
import type { CommunityPerson, CommunityPose } from './communityLife';
import { WalkPlan, type WayPoint } from './footsteps';
import { placeOnPlan } from './routeWalking';
import { walkStyleOf, type WalkStyle } from './walkStyles';

export interface InspectionTrip {
  id: string;
  /** Roughly how far along it is, m; all an older pose has. */
  metres: number;
  /** Seconds into this leg of it. */
  seconds?: number;
  home?: boolean;
  /** The second of the way out at which it was called off. */
  halted?: number;
}

interface VisitPath {
  readonly points: number[][];
  readonly length: number;
  readonly turn: number;
}
export interface InspectionWalk {
  /** The machine to be at now, if any. */
  readonly target: string | undefined;
  /** Seconds left before they must be back at their post. */
  readonly available: number;
  /** Seconds since the last call. */
  readonly elapsed: number;
  route(id: string): VisitPath | undefined;
  /** The height a body is carried at, and the floor a boot finds. */
  readonly floor?: (x: number, z: number) => number;
  readonly foot?: (x: number, z: number) => number;
}

const SECONDS_PER_METRE = 1 / 1.25;
/** Stopping, turning round and settling take at most this much more than the way so far, s. */
const TURN_ROUND = 10;
/** Closer to the machine than this, s, they go on to it rather than stop. */
const NEARLY_THERE = 3.2;

interface Walks {
  readonly out: WalkPlan;
  readonly home: WalkPlan;
  /** The last one called off: this second of the way out. */
  halted?: number;
  stop?: WalkPlan;
  back?: WalkPlan;
}
const walks = new WeakMap<object, Walks>();

function planned(
  points: readonly { x: number; z: number }[],
  from: number,
  to: number | null,
  style: WalkStyle,
  ground: InspectionWalk['foot'],
  walked?: number
): WalkPlan {
  let at = 0;
  const timed = points.map(({ x, z }, i): WayPoint => {
    if (i > 0) at += Math.hypot(x - points[i - 1].x, z - points[i - 1].z) * SECONDS_PER_METRE;
    return { x, y: 0, z, at };
  });
  return new WalkPlan({
    points: timed,
    from: { yaw: from },
    to: { yaw: to },
    style,
    ground,
    free: true,
    walked,
  });
}

/** Where a walk out can stop, having got this far: past any corner it is in, and
 * far enough on to lose its way in one stride. Null when it may as well arrive. */
function stopShort(out: WalkPlan, second: number) {
  const { legs } = out.way;
  const now = out.metresAt(second);
  const wanted = now + 0.9;
  for (let i = 0; i < legs.length; i += 1) {
    const leg = legs[i];
    const end = leg.from + leg.length;
    // Already bending into the next leg: stop on that one.
    if (now >= end - leg.cut && i < legs.length - 1) continue;
    const on = Math.max(leg.from + Math.min(leg.length, i ? 1.4 : 0.7), wanted);
    if (on > end && end - now < 0.6) continue;
    const metres = Math.min(end, on);
    if (metres > out.way.length - 0.5) return null;
    const points = legs.slice(0, i + 1).map(({ ax, az }) => ({ x: ax, z: az }));
    points.push({
      x: leg.ax + leg.dx * (metres - leg.from),
      z: leg.az + leg.dz * (metres - leg.from),
    });
    return points;
  }
  return null;
}

/** The second of a plan at which it has covered so many metres. */
function secondAt(plan: WalkPlan, metres: number) {
  let low = 0;
  let high = plan.seconds;
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (plan.metresAt(middle) < metres) low = middle;
    else high = middle;
  }
  return high;
}

/** Carry `pose` along its round. It has just been placed at its post. */
export function walkInspection(person: CommunityPerson, pose: CommunityPose, walk: InspectionWalk) {
  const { target, available, elapsed } = walk;
  const post = person.stops[0].rotation;
  const style = walkStyleOf(person.id);
  const walksOn = (path: VisitPath) => {
    let own = walks.get(path);
    if (!own) {
      const points = path.points.map(([x, z]) => ({ x, z }));
      own = {
        out: planned(points, post, path.turn, style, walk.foot),
        home: planned([...points].reverse(), path.turn, post, style, walk.foot),
      };
      walks.set(path, own);
    }
    return own;
  };
  if (!pose.inspectionTrip && target && elapsed > 0) {
    const path = walk.route(target);
    if (!path) return;
    const { out, home } = walksOn(path);
    if (available > out.seconds + home.seconds + TURN_ROUND)
      pose.inspectionTrip = { id: target, metres: 0, seconds: 0 };
  }
  const trip: InspectionTrip | undefined = pose.inspectionTrip;
  if (!trip) return;
  const path = walk.route(trip.id);
  if (!path) {
    pose.inspectionTrip = undefined;
    return;
  }
  const own = walksOn(path);
  const { out } = own;
  trip.seconds ??= secondAt(out, trip.metres);

  // Go on, or call it off.
  if (!trip.home && trip.halted === undefined) {
    const there = trip.seconds >= out.seconds;
    const needed = there ? own.home.seconds + 1 : trip.seconds + TURN_ROUND;
    if (trip.id !== target || available < needed) {
      if (there) {
        trip.home = true;
        trip.seconds = 0;
      } else if (out.seconds - trip.seconds > NEARLY_THERE && stopShort(out, trip.seconds))
        trip.halted = trip.seconds;
    }
  }
  if (trip.halted !== undefined && own.halted !== trip.halted) {
    const points = stopShort(out, trip.halted) ?? path.points.map(([x, z]) => ({ x, z }));
    own.halted = trip.halted;
    own.stop = planned(points, post, null, style, walk.foot, trip.halted);
    const last = points.length - 1;
    const facing = Math.atan2(
      points[last].x - points[last - 1].x,
      points[last].z - points[last - 1].z
    );
    own.back = planned([...points].reverse(), facing, post, style, walk.foot);
  }
  trip.seconds += Math.max(0, elapsed);
  let plan = trip.halted === undefined ? out : own.stop!;
  if (!trip.home && trip.halted !== undefined && trip.seconds >= plan.seconds) {
    trip.seconds -= plan.seconds;
    trip.home = true;
  }
  if (trip.home) {
    plan = trip.halted === undefined ? own.home : own.back!;
    if (trip.seconds >= plan.seconds) {
      pose.inspectionTrip = undefined;
      return;
    }
  } else if (trip.halted === undefined) trip.seconds = Math.min(trip.seconds, out.seconds);
  const metres = plan.metresAt(trip.seconds);
  trip.metres = trip.home ? plan.way.length - metres : metres;
  placeOnPlan(pose, plan, trip.seconds, person.mobility === 'wheelchair');
  pose.position[1] = walk.floor?.(pose.position[0], pose.position[2]) ?? 0;
  if (!trip.home && trip.seconds >= plan.seconds && trip.halted === undefined) {
    pose.rotation = path.turn;
    return;
  }
  pose.activity = 'walking';
  pose.task = 'Walking between duties';
}
