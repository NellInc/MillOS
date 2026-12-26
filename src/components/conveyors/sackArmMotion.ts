import * as THREE from 'three';
import { floorOn } from '../../constants/floorFinish';
import { MILL_PALLET_LAYOUT, millCourseY } from '../../utils/millSack';

/** Hands that close curved tines under the pair, in place of a plate that only touched it. */
// ART finFloor: the suction plate goes when finFloor is on for good
export const TINED_HANDS = floorOn(10);

/**
 * HOW A PALLETISING ARM MOVES. A floor-mounted four-axis arm: a turret that
 * turns, two links that reach, and a wrist that keeps its suction plate level.
 * It takes two sacks side by side from a table and lays them as one course.
 *
 * The whole pose follows from how much of the pallet is built (0 to 1), so the
 * arm works at the plant's own rate, stops when the plant stops and is the same
 * after a pause or a replay. Nothing here reads a clock. `SackArmPlace` is any
 * table and pallet, so another cell can use the same arm.
 */
export const PALLET_COURSES = 6;

/** Sacks lying on the pallet: the arm sets down a course of two at a time. */
export const sacksLaid = (progress: number): number =>
  2 * Math.min(PALLET_COURSES, Math.floor(progress * PALLET_COURSES + 1e-6));

/** Metres. The turret turns about the post; the shoulder stands forward of it. */
export const ARM = {
  shoulderY: 1.72,
  shoulderForward: 0.16,
  lower: 1.6,
  upper: 2.05,
  /** Wrist pin above the middle of the sacks it holds. */
  hand: 0.62,
} as const;

export interface SackArmPlace {
  /** Foot of the arm, on the floor. */
  readonly base: readonly [number, number, number];
  /** Middle of a pair on the table, and the way its sacks point (about y). */
  readonly pick: readonly [number, number, number];
  readonly pickHeading: number;
  /** Height of the pair's middle while it is carried across. */
  readonly carryY: number;
}

/** Shares of one course's time. */
const RISE_END = 0.18;
const REACH_START = 0.08;
const REACH_END = 0.36;
const LOWER_START = 0.28;
/** The plate has the pair from here until the end of the course. */
export const GRIP = 0.45;
const LIFT_START = 0.46;
const LIFT_END = 0.64;
const CARRY_START = 0.54;
const CARRY_END = 0.82;
const SET_START = 0.7;
const SET_END = 0.97;
/** The next pair slides out of the lift once the last has gone. */
const NEXT_START = 0.6;
const NEXT_END = 0.95;
/** The tines close under the pair as the hand comes down on it, and open once it lies. */
const CLOSE = [GRIP - 0.045, GRIP - 0.001] as const;
const OPEN = [0.955, 0.995] as const;
/** With the pallet built, the arm goes on to wait above the table: as far as this. */
export const ARM_HOME = REACH_START + (REACH_END - REACH_START) * 0.999;

const ease = (from: number, to: number, t: number): number => {
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const turnBetween = (from: number, to: number): number => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

export interface SackArmPose {
  /** Middle of the pair (held, or the place the plate hangs over), world metres. */
  readonly pair: THREE.Vector3;
  /** Rotation of the pair about y; its sacks point along local z. */
  pairYaw: number;
  /** Which course the pair is for, 0 to 5. */
  course: number;
  held: boolean;
  /** How far the hand's tines stand open: 0 closed under a pair, 1 clear of it. */
  open: number;
  /** 0 with the table empty, 1 with the next pair in place. */
  next: number;
  /** Which course the pair on the table is for. */
  nextCourse: number;
  turret: number;
  /** Pitch of each link from straight up, forward positive. */
  lower: number;
  upper: number;
}
export const createSackArmPose = (): SackArmPose => ({
  pair: new THREE.Vector3(),
  pairYaw: 0,
  course: 0,
  held: false,
  open: 1,
  next: 1,
  nextCourse: 0,
  turret: 0,
  lower: 0,
  upper: 0,
});

/** The pallet being loaded: its origin and heading, at the forklift's scale. */
export interface PalletPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
}

/** Odd courses lie a quarter turn from even ones. */
const courseTurn = (course: number) => (course % 2 ? Math.PI / 2 : 0);

/** Turn and reach of a point from the arm's foot. */
const reachOf = (x: number, z: number) => Math.hypot(x, z);

/**
 * The arm's pose with `progress` of the pallet built. `home` (0 to 1) carries
 * it on to its waiting place once the last course is down.
 */
export function sackArmPose(
  place: SackArmPlace,
  pallet: PalletPose,
  progress: number,
  home: number,
  out: SackArmPose
): SackArmPose {
  const built = Math.min(PALLET_COURSES, Math.max(0, progress) * PALLET_COURSES + 1e-6);
  const done = built >= PALLET_COURSES;
  const course = done ? PALLET_COURSES : Math.floor(built);
  const t = done ? Math.min(1, Math.max(0, home)) * ARM_HOME : built - course;
  const [baseX, , baseZ] = place.base;
  const [pickX, pickY, pickZ] = place.pick;

  const pickTurn = Math.atan2(pickX - baseX, pickZ - baseZ);
  const pickReach = reachOf(pickX - baseX, pickZ - baseZ);
  const palletTurn = Math.atan2(pallet.x - baseX, pallet.z - baseZ);
  const palletReach = reachOf(pallet.x - baseX, pallet.z - baseZ);
  const swing = turnBetween(pickTurn, palletTurn);

  const held = !done && t >= GRIP;
  // 0 over the table, 1 over the pallet.
  let across: number;
  let y: number;
  if (held) {
    across = ease(CARRY_START, CARRY_END, t);
    const setY = pallet.y + millCourseY(course);
    y =
      pickY +
      (place.carryY - pickY) * ease(LIFT_START, LIFT_END, t) +
      (setY - place.carryY) * ease(SET_START, SET_END, t);
  } else if (course === 0) {
    // Nothing laid yet: it has been waiting over the table.
    across = 0;
    y = place.carryY + (pickY - place.carryY) * ease(LOWER_START, GRIP - 0.02, t);
  } else {
    across = 1 - ease(REACH_START, REACH_END, t);
    const lastY = pallet.y + millCourseY(course - 1);
    y = lastY + (place.carryY - lastY) * ease(0, RISE_END, t);
    if (!done) y += (pickY - place.carryY) * ease(LOWER_START, GRIP - 0.02, t);
  }

  const turret = pickTurn + swing * across;
  const reach = pickReach + (palletReach - pickReach) * across;
  out.pair.set(baseX + Math.sin(turret) * reach, y, baseZ + Math.cos(turret) * reach);
  const laid = held ? course : Math.max(0, course - 1);
  const palletYaw = pallet.heading + courseTurn(laid);
  out.pairYaw = place.pickHeading + turnBetween(place.pickHeading, palletYaw) * across;
  out.held = held;
  if (TINED_HANDS) out.open = done ? 1 : held ? ease(...OPEN, t) : 1 - ease(...CLOSE, t);
  out.course = held ? course : Math.min(course, PALLET_COURSES - 1);
  out.nextCourse = held ? (course + 1) % PALLET_COURSES : course % PALLET_COURSES;
  out.next = held ? ease(NEXT_START, NEXT_END, t) : 1;
  out.turret = turret;

  // Two links and a level wrist, elbow up.
  const forward = reach - ARM.shoulderForward;
  const up = y + ARM.hand - ARM.shoulderY;
  const span = Math.min(Math.hypot(forward, up), ARM.lower + ARM.upper - 1e-3);
  const aim = Math.atan2(forward, up);
  const atShoulder = Math.acos(
    (ARM.lower ** 2 + span ** 2 - ARM.upper ** 2) / (2 * ARM.lower * span)
  );
  out.lower = aim - atShoulder;
  const elbowForward = Math.sin(out.lower) * ARM.lower;
  const elbowUp = Math.cos(out.lower) * ARM.lower;
  out.upper = Math.atan2(forward - elbowForward, up - elbowUp);
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
const spot = new THREE.Vector3();
const spin = new THREE.Quaternion();

/**
 * Sack `side` (0 or 1) of a course, about the middle of its pair, exactly as it
 * will lie on the pallet: the one set down is the one that was picked up.
 */
export function pairSack(
  course: number,
  side: 0 | 1,
  scale: THREE.Vector3,
  out: THREE.Matrix4
): THREE.Matrix4 {
  const { position, rotationY } = MILL_PALLET_LAYOUT[course * 2 + side];
  const turned = course % 2 === 1;
  // Back out of the course's quarter turn.
  spot.set(turned ? -position[2] : position[0], 0, turned ? position[0] : position[2]);
  return out.compose(spot, spin.setFromAxisAngle(UP, rotationY - courseTurn(course)), scale);
}
