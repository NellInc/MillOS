/**
 * A DAY ON FOOT (C2): the authored stops, walked as a person walks them.
 *
 * `sampleRoute` slides a body along straight lines and swaps its heading at each
 * corner. This walks the same stops, at the same hours, on `footsteps.ts` plans:
 * set off, round the corners, stop, turn in steps, sit down. Every stop is
 * reached and left on the timetable's own second; the turns, and the seconds a
 * short walk needs for its start and stop, are borrowed from the dwell.
 *
 * Everything is a function of the hour, so pause, rewind and a jump agree. Plans
 * are made when a trip is first shown and kept; a dwell's stance is the last
 * moment of the trip into it, so boots stay where they were put down.
 *
 * Working if `routeWalking.test.ts` finds every stop's hour kept, no foot
 * sliding, and the same pose whichever way the clock came to it.
 */
import type {
  CommunityActivity,
  CommunityPerson,
  CommunityPose,
  CommunityStop,
} from './communityLife';
import { FORKLIFT_CREW_SITES } from '../constants/forkliftCrewLayout';
import {
  createWalkState,
  SEAT_STAND,
  turnBetween,
  WalkPlan,
  type Standing,
  type WalkState,
} from './footsteps';
import type { WayPose } from './footsteps';
import { walkingLegMetres, walkTogether } from './millCommute';
import { STANDARD_GAME_SPEED } from './pace';
import { walkStyleOf, type WalkStyle } from './walkStyles';
import { hallFootHeight } from './hallFloor';
import { WORK_POSTS_ON } from '../constants/workPosts';
import { atPubStep, PUB_STEP } from './doorways';

const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;
const SECONDS_PER_METRE = 1 / 1.25;
/** Seconds to sit down, to stand up, and stood before walking off. */
const SIT_DOWN = 1.1;
const STAND_UP = 1.3;
const STOOD = 0.3;
/** Mill hands leave their work this long before the timetable has them off, s... */
const RELEASE_MILL = 4;
/** ...and everybody has at least this between the work and the first step. */
const RELEASE = 1.2;
/** Kneeling and the bakery bench place the feet themselves; they are handed over in this, s. */
const HANDOVER = 0.5;
/** Turning back on oneself is a stop, not a corner. */
const ABOUT = (145 * Math.PI) / 180;

/** The steps under a pose, and how strongly they hold the feet. */
export interface PoseSteps extends WalkState {
  style: WalkStyle;
  /** 1 the prints have the feet, 0 the work has them. */
  grip: number;
}

interface Trip {
  /** Seconds into the route at which the timetable leaves, and arrives. */
  readonly leave: number;
  readonly arrive: number;
  readonly nodes: readonly number[];
  readonly from: Standing;
  readonly to: Standing;
  /** Whether it sets off from a dwell, rather than from a turn on the way. */
  readonly rested: boolean;
  /** How far into the way each leg ends, s. */
  readonly ends: readonly number[];
  plan?: WalkPlan;
}
interface Dwell {
  readonly node: number;
  readonly start: number;
  readonly end: number;
  readonly next?: Trip;
  readonly before?: Trip;
}
interface Day {
  readonly dwells: readonly Dwell[];
  readonly style: WalkStyle;
}

/** Where the last sample was, for `communityStillHour`: game hours. */
export interface TripPlace {
  into: number;
  afterDwell: boolean;
  departureInto: number;
  departureWindow: number;
}

const days = new WeakMap<readonly CommunityStop[], Day>();
const heading = (a: CommunityStop, b: CommunityStop) =>
  Math.atan2(b.position[0] - a.position[0], b.position[2] - a.position[2]);
const sitsDown = (person: CommunityPerson, node: CommunityStop) =>
  !!node.seated && person.mobility !== 'wheelchair';
/** Their work plants the feet: kneeling at the beds, leaning on the bake table. */
const ownFeet = (person: CommunityPerson, node: CommunityStop) =>
  node.activity === 'working' &&
  (person.id === 'village-gardener' || person.id === 'village-baker');
const crewStand = (person: CommunityPerson, index: number) =>
  index === 0 && FORKLIFT_CREW_SITES.some(({ operatorId }) => operatorId === person.id);

function layOut(person: CommunityPerson, stops: readonly CommunityStop[], loop: boolean): Day {
  const n = stops.length;
  const last = loop ? n : n - 1;
  const start: number[] = [0];
  const travel: number[] = [];
  for (let i = 0; i < last; i += 1) {
    const a = stops[i];
    const b = stops[(i + 1) % n];
    travel[i] = walkingLegMetres(a.position, b.position) * SECONDS_PER_METRE;
    start[i + 1] = start[i] + a.hours / HOURS_PER_SECOND + travel[i];
  }
  const turnsBack = (i: number) => {
    if (!loop && (i === 0 || i === n - 1)) return false;
    const before = stops[(i + n - 1) % n];
    const after = stops[(i + 1) % n];
    return Math.abs(turnBetween(heading(before, stops[i]), heading(stops[i], after))) > ABOUT;
  };
  const bounds: number[] = [];
  for (let i = 0; i < n; i += 1)
    if (stops[i].hours > 0 || turnsBack(i) || (!loop && (i === 0 || i === n - 1))) bounds.push(i);

  const outOfDoor = (i: number) =>
    (!loop && (i === 0 || i === n - 1)) || stops[i].task === 'At home';
  const standing = (i: number): Standing => {
    if (outOfDoor(i))
      return {
        yaw: null,
        spare: stops[i].hours > 0 && Number.isFinite(stops[i].hours),
        through: person.shuttle,
      };
    if (stops[i].hours <= 0) {
      const after = heading(stops[i], stops[(i + 1) % n]);
      return { yaw: after, spare: false };
    }
    return {
      yaw: stops[i].rotation,
      seat: sitsDown(person, stops[i]),
      spare: !crewStand(person, i),
    };
  };
  const trips: (Trip | undefined)[] = bounds.map((from, k) => {
    const to = loop ? bounds[(k + 1) % bounds.length] : bounds[k + 1];
    if (to === undefined) return undefined;
    const nodes = [from];
    let on = 0;
    const ends: number[] = [];
    for (let i = from; ; ) {
      on += travel[i];
      ends.push(on);
      i = (i + 1) % n;
      nodes.push(i);
      if (i === to) break;
    }
    const leave = start[from] + stops[from].hours / HOURS_PER_SECOND;
    return {
      leave,
      arrive: leave + on,
      nodes,
      ends,
      from: standing(from),
      to: standing(to),
      rested: stops[from].hours > 0,
    };
  });
  const dwells = bounds.map(
    (node, k): Dwell => ({
      node,
      start: start[node],
      end: start[node] + stops[node].hours / HOURS_PER_SECOND,
      next: trips[k],
      before: k > 0 ? trips[k - 1] : loop ? trips[trips.length - 1] : undefined,
    })
  );
  return { dwells, style: walkStyleOf(person.id) };
}

/** Two friends side by side on the canal path (millCommute.ts). */
function besideFriend(person: CommunityPerson) {
  const pose = {
    position: [0, 0, 0],
    rotation: 0,
    task: 'Heading home',
  } as unknown as CommunityPose;
  return (way: WayPose) => {
    pose.position[0] = way.x;
    pose.position[2] = way.z;
    pose.rotation = way.yaw;
    walkTogether(person, pose);
    way.x = pose.position[0];
    way.z = pose.position[2];
    way.yaw = pose.rotation;
  };
}

function planOf(
  person: CommunityPerson,
  stops: readonly CommunityStop[],
  trip: Trip,
  style: WalkStyle
): WalkPlan {
  if (trip.plan) return trip.plan;
  const { nodes, ends } = trip;
  const points = nodes.map((index, i) => {
    const node = stops[index];
    let [x, y, z] = node.position;
    if ((i === 0 || i === nodes.length - 1) && node.hours > 0 && sitsDown(person, node)) {
      // On their feet in front of it, on the floor the way there is on.
      x += Math.sin(node.rotation) * SEAT_STAND;
      z += Math.cos(node.rotation) * SEAT_STAND;
      y = stops[nodes[i === 0 ? 1 : i - 1]].position[1];
    }
    return { x, y, z, at: i === 0 ? 0 : ends[i - 1] };
  });
  const together =
    person.district === 'commute' &&
    !person.shuttle &&
    nodes.some((index) => stops[index].task === 'Heading home');
  trip.plan = new WalkPlan({
    points,
    from: trip.from,
    to: trip.to,
    style,
    drift: together ? besideFriend(person) : undefined,
    // C1: a work stand on a machine pad is stepped up to, boot by boot.
    ground:
      WORK_POSTS_ON && person.district === 'mill' && nodes.some((i) => stops[i].position[1] > 0)
        ? hallFootHeight
        : undefined,
    // ART finPub: over the inn's step boot by boot, and no lunge at its sill.
    ...(PUB_STEP && nodes.some((i) => atPubStep(stops[i].position)) ? PUB_STEP : undefined),
  });
  return trip.plan;
}

function stepsOn(pose: CommunityPose, style: WalkStyle): PoseSteps {
  const steps = pose.steps ?? { ...createWalkState(), style, grip: 1 };
  steps.style = style;
  steps.grip = 1;
  return (pose.steps = steps);
}

const ease = (value: number) => {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
};

/** Put a pose on a plan at a second of it. A wheelchair has no steps to show. */
export function placeOnPlan(pose: CommunityPose, plan: WalkPlan, second: number, wheels = false) {
  const steps = plan.sample(second, stepsOn(pose, plan.options.style));
  pose.position[0] = steps.x;
  pose.position[1] = steps.y;
  pose.position[2] = steps.z;
  pose.rotation = steps.yaw;
  pose.ownTurn = true;
  if (wheels) pose.steps = undefined;
}

/** Seconds before the timetable's leaving that the work is let go. */
function releaseOf(person: CommunityPerson, stops: readonly CommunityStop[], dwell: Dwell) {
  const node = stops[dwell.node];
  const long = dwell.end - dwell.start;
  if (node.activity !== 'working' || node.seated || !dwell.next || long <= 0) return 0;
  const least = (dwell.next.plan?.early ?? 0) + RELEASE;
  const mill = person.district === 'mill' || person.district === 'commute';
  return Math.min(mill ? Math.max(RELEASE_MILL, least) : least, long * 0.45);
}

function walking(
  pose: CommunityPose,
  stops: readonly CommunityStop[],
  trip: Trip,
  second: number,
  plan: WalkPlan
) {
  const on = second - plan.early;
  let leg = 0;
  while (leg < trip.ends.length - 1 && on >= trip.ends[leg]) leg += 1;
  const next = stops[trip.nodes[leg + 1]];
  pose.activity = 'walking';
  pose.task = next.approachTask ?? next.task;
  pose.seated = false;
}

/** Say how long ago the walker left a real stop, `second` into the trip out of dwell `from`.
 * A turn back on the way is not a stop: the trip before it is the same walk. */
function sinceTheStop(
  place: TripPlace,
  person: CommunityPerson,
  stops: readonly CommunityStop[],
  { dwells, style }: Day,
  from: number,
  second: number
) {
  let trip = dwells[from].next!;
  let into = second;
  const { before } = dwells[from];
  if (!trip.rested && before) {
    from = (from + dwells.length - 1) % dwells.length;
    trip = before;
    into += planOf(person, stops, trip, style).seconds;
  }
  const { early } = planOf(person, stops, trip, style);
  place.into = into * HOURS_PER_SECOND;
  place.afterDwell = trip.rested;
  place.departureWindow =
    Math.max(0, releaseOf(person, stops, dwells[from]) - early) * HOURS_PER_SECOND;
}

/** The person at `elapsed` game hours into their stops. */
export function walkRoute(
  person: CommunityPerson,
  stops: readonly CommunityStop[],
  elapsed: number,
  loop: boolean,
  pose: CommunityPose,
  previousSeat: CommunityPose['seat'],
  place: TripPlace
) {
  let day = days.get(stops);
  if (!day) days.set(stops, (day = layOut(person, stops, loop)));
  const { dwells, style } = day;
  const wheels = person.mobility === 'wheelchair';
  const t = elapsed / HOURS_PER_SECOND;
  let k = 0;
  while (k < dwells.length - 1 && t >= dwells[k + 1].start) k += 1;
  const dwell = dwells[k];
  const node = stops[dwell.node];
  const { before, next } = dwell;
  const arriving = before && planOf(person, stops, before, style);
  const leaving = next && planOf(person, stops, next, style);
  const arrived = dwell.start + (arriving ? arriving.late : 0);
  const sets = leaving ? dwell.end - leaving.early : Infinity;
  const release = releaseOf(person, stops, dwell);
  place.departureInto = place.departureWindow = 0;
  place.afterDwell = false;

  if (leaving && t >= sets) {
    placeOnPlan(pose, leaving, t - sets, wheels);
    walking(pose, stops, next, t - sets, leaving);
    sinceTheStop(place, person, stops, day, k, t - sets);
    return;
  }
  if (arriving && before && t < arrived) {
    const second = arriving.seconds - (arrived - t);
    placeOnPlan(pose, arriving, second, wheels);
    walking(pose, stops, before, second, arriving);
    sinceTheStop(place, person, stops, day, (k + dwells.length - 1) % dwells.length, second);
    return;
  }

  // Standing, or sitting, at the stop.
  const plan = arriving ?? leaving;
  if (plan) placeOnPlan(pose, plan, arriving ? Infinity : 0, wheels);
  else {
    pose.position[0] = node.position[0];
    pose.position[1] = node.position[1];
    pose.position[2] = node.position[2];
    pose.steps = undefined;
    pose.ownTurn = true;
  }
  if (node.hours > 0 && !sitsDown(person, node))
    for (let axis = 0; axis < 3; axis += 1) pose.position[axis] = node.position[axis];
  if (node.hours > 0)
    pose.rotation = plan && node.task === 'At home' ? pose.rotation : node.rotation;
  pose.activity = node.activity;
  pose.task = node.task;
  pose.seated = false;
  const left = sets - t;
  if (sitsDown(person, node)) {
    const amount = ease((t - arrived) / SIT_DOWN) * ease((left - STOOD) / STAND_UP);
    if (left > STOOD) {
      pose.seated = true;
      pose.steps = undefined;
      for (let axis = 0; axis < 3; axis += 1)
        pose.position[axis] += (node.position[axis] - pose.position[axis]) * amount;
      const cue = previousSeat ?? { amount, support: 1, position: node.position, rotation: 0 };
      cue.amount = amount;
      cue.support = 1;
      cue.position = node.position;
      cue.rotation = node.rotation;
      pose.seat = cue;
    }
    return;
  }
  if (release > 0 && dwell.end - t < release) {
    pose.activity = 'idle' satisfies CommunityActivity;
    pose.departingDuty = true;
    place.departureInto = (t - (dwell.end - release)) * HOURS_PER_SECOND;
  }
  if (ownFeet(person, node) && pose.steps) {
    const grip = Math.max(1 - ease((t - arrived) / HANDOVER), 1 - ease(left / HANDOVER));
    if (grip <= 0) pose.steps = undefined;
    else {
      pose.steps.grip = grip;
      pose.activity = 'idle';
    }
  }
}

/** The trips of a day, planned, for tests and audits. */
export function plannedTrips(
  person: CommunityPerson,
  stops: readonly CommunityStop[],
  loop: boolean
): { plan: WalkPlan; dwell: number; borrowed: number }[] {
  const { dwells, style } = layOut(person, stops, loop);
  return dwells.flatMap(({ next, before, start, end, node }) => {
    if (!next) return [];
    const plan = planOf(person, stops, next, style);
    const into = before ? planOf(person, stops, before, style).late : 0;
    const sits = stops[node].hours > 0 && sitsDown(person, stops[node]);
    return [
      {
        plan,
        dwell: end - start,
        borrowed: into + plan.early + (sits ? SIT_DOWN + STAND_UP + STOOD : 0),
      },
    ];
  });
}
