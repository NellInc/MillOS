import * as THREE from 'three';
import {
  BRIDGE,
  LANE,
  PALLET_ARM_FOOT,
  PALLET_LIFT,
  PALLET_RUN_TOP,
  PALLET_STATION,
  PALLET_STORE,
  RING,
  TURNTABLE,
} from '../../constants/palletLineLayout';
import { floorOn } from '../../constants/floorFinish';
import { MILL_PALLET_SACK_SCALE, MILL_SACK, millCourseY } from '../../utils/millSack';
import {
  createSackArmPose,
  GRIP,
  PALLET_COURSES,
  sackArmPose,
  type PalletPose,
  type SackArmPlace,
  type SackArmPose,
} from './sackArmMotion';

/**
 * HOW THE PALLET LINE MOVES (B1). Everything here is a function of one number,
 * `sent`: how many places of the ring have come round to the bridge since the
 * line started, whole sacks and the share of the next. The plant's packer turns
 * it at its own rate, so the ring, the sacks, the arm, the pallets and the
 * wrapper stop with the packer, hold in a drill, and are the same after a pause.
 *
 * Sack `k` leaves the ring as `sent` passes k. Fourteen places make a pallet:
 * twelve sacks and two empty spouts, which is the time the pallets need to
 * change over. Pure: no React, no clock.
 */

/** Plant seconds between sacks at line rate 1, so 2 s at the usual setting. */
export const SACK_SECONDS = 1.6;
export const PLACES = 14;
export const PALLET_SACKS = PALLET_COURSES * 2;

const SCALE = MILL_PALLET_SACK_SCALE;
export const CELL_SACK = {
  length: MILL_SACK.length * SCALE,
  width: MILL_SACK.width * SCALE,
  height: MILL_SACK.height * SCALE,
} as const;
const HALF_HEIGHT = CELL_SACK.height / 2 - 0.006;

const TAU = Math.PI * 2;
const QUARTER = Math.PI / 2;
export const RING_STEP = TAU / RING.spouts;
/** Turn (0 is world +z) of a spout as its sack leaves for the bridge. */
export const LEAVE_TURN = Math.atan2(BRIDGE.x - RING.x, -Math.sqrt(RING.radius ** 2 - 0.25));
/** Places round from where a spout takes an empty sack to where the sack leaves. */
export const RIDE = 6;
/** Filling, then the closing head, in places before a sack leaves. */
export const FILL_FROM = -5.55;
export const FILL_TO = -1.95;
export const CLOSE_AT = -1.25;
/** Turn of the ring's own frame: spout k is over the bridge when `sent` is k. */
export const ringTurn = (sent: number): number => LEAVE_TURN - (sent % RING.spouts) * RING_STEP;
export const takeTurn = LEAVE_TURN + RIDE * RING_STEP;
export const closeTurn = LEAVE_TURN - CLOSE_AT * RING_STEP;

/** How far a sack travels while the ring turns one place. */
export const PLACE_METRES = 2.8;
/** The run: bridge, turn, rollers. Its start is where a sack first lies flat. */
const RUN_Z = BRIDGE.fromZ - 0.12;
const R = BRIDGE.turnRadius;
const STRAIGHT = RUN_Z - (LANE.z + R);
const TURN_END = STRAIGHT + R * QUARTER;
/** Half the two lanes' spacing: the sacks' own places on the pallet. */
export const LANE_OFFSET = 0.1965;
export const PICK_X = LANE.stopX + 0.03 + CELL_SACK.length / 2;
export const RUN_LENGTH = TURN_END + (BRIDGE.x - R - PICK_X);
/** Places after leaving the ring that a sack comes to rest at the stop. */
export const RUN_PLACES = RUN_LENGTH / PLACE_METRES;

export const PALLET_ARM: SackArmPlace = {
  base: [PALLET_ARM_FOOT.x, 0, PALLET_ARM_FOOT.z],
  pick: [PICK_X, LANE.top + HALF_HEIGHT, LANE.z],
  pickHeading: -QUARTER,
  carryY: 2.14,
};

/** Shares of a pallet's cycle, in places, counted from its own first sack. */
const COURSE_PLACES = 2;
/** The arm starts for a course so that it has the pair just after the second lands. */
export const ARM_FROM = 1 + RUN_PLACES + 0.12 - GRIP * COURSE_PLACES;
export const BUILT = ARM_FROM + PALLET_SACKS;
/** The arm goes home once a pallet is built. It used to stand on the load as it left. */
// ART finFloor: the 0.3 goes, and `built >= PALLET_SACKS` stays, when finFloor is on for good
const HOMING = floorOn(10);
/** The pallet waits until the hand is off it. */
const OUT_FROM = BUILT + (HOMING ? 0.7 : 0.3);
const OUT_TO = BUILT + 2.1;
const IN_FROM = BUILT - PLACES + 1.3;
const IN_TO = BUILT - PLACES + 2.9;
export const WRAP_FROM = OUT_TO + 0.35;
export const WRAP_TO = WRAP_FROM + 9.2;
const LIFT_FROM = WRAP_TO + 0.45;
const LIFT_TO = LIFT_FROM + 1.5;
const GONE = LIFT_TO + 0.75;
/** Turns of the table to wrap a pallet. Whole, so it leaves as square as it came. */
export const WRAP_TURNS = 5;

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const share = (from: number, to: number, at: number) => clamp((at - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Runs up to speed, holds it and slows: how a chain drive moves a pallet. */
const drive = (t: number, ramp = 0.2) => {
  const v = 1 / (1 - ramp);
  if (t < ramp) return (v * t * t) / (2 * ramp);
  if (t > 1 - ramp) return 1 - (v * (1 - t) ** 2) / (2 * ramp);
  return v * (t - ramp / 2);
};
const chance = (a: number, b: number) => {
  const n = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
  return n - Math.floor(n);
};

export const placeOf = (k: number): number => ((k % PLACES) + PLACES) % PLACES;
export const palletOf = (k: number): number => Math.floor(k / PLACES);
/** False for the two spouts a pallet change leaves empty. */
export const isSack = (k: number): boolean => placeOf(k) < PALLET_SACKS;

export interface CellPallet {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Share of the wrapper's turns done: 0 bare to 1 wrapped to the top. */
  film: number;
  /** Out of sight in the lift or the store. */
  hidden: boolean;
}
export const createCellPallet = (): CellPallet => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  film: 0,
  hidden: true,
});

/** Pallet `index` after `sent` places. */
export function cellPallet(index: number, sent: number, out: CellPallet): CellPallet {
  const at = sent - index * PLACES;
  out.y = PALLET_RUN_TOP + 0.06;
  out.z = PALLET_STATION.z;
  out.x = PALLET_STATION.x;
  out.yaw = 0;
  out.film = 0;
  out.hidden = at < IN_FROM - 0.01 || at > GONE;
  if (at < IN_TO)
    out.z = PALLET_STORE.z + (PALLET_STATION.z - PALLET_STORE.z) * drive(share(IN_FROM, IN_TO, at));
  else if (at > OUT_FROM) {
    out.x += (TURNTABLE.x - PALLET_STATION.x) * drive(share(OUT_FROM, OUT_TO, at));
    out.film = drive(share(WRAP_FROM, WRAP_TO, at), 0.12);
    out.yaw = -out.film * WRAP_TURNS * TAU;
    out.x +=
      ((PALLET_LIFT.minX + PALLET_LIFT.maxX) / 2 - TURNTABLE.x) *
      drive(share(LIFT_FROM, LIFT_TO, at));
  }
  return out;
}

export interface CellState {
  sent: number;
  /** The pallet under the arm, and the one before it, being wrapped. */
  readonly pallets: readonly [CellPallet, CellPallet];
  /** The newest pallet's number. */
  first: number;
  readonly arm: SackArmPose;
  /** Courses the newest pallet has, 0 to 6 and the share of the next. */
  courses: number;
  ring: number;
  table: number;
  /** Film carriage's height, 0 at the pallet's deck to 1 over the load. */
  carriage: number;
  /** The lift's shutter, 0 down to 1 up. */
  shutter: number;
}
export const createCellState = (): CellState => ({
  sent: 0,
  pallets: [createCellPallet(), createCellPallet()],
  first: 0,
  arm: createSackArmPose(),
  courses: 0,
  ring: 0,
  table: 0,
  carriage: 0,
  shutter: 0,
});
/** Its sacks point the way they come off the table, so no course needs half a turn. */
const LAID_HEADING = Math.PI;
/** A pallet's origin is the middle of its 0.12 m of timber. */
const PALLET_Y = PALLET_RUN_TOP + 0.06;
const armPallet: { -readonly [K in keyof PalletPose]: PalletPose[K] } = {
  x: PALLET_STATION.x,
  y: PALLET_Y,
  z: PALLET_STATION.z,
  heading: LAID_HEADING,
};

/** Turns in which the film climbs from the pallet to the top; the rest lap it there. */
export const CLIMB_TURNS = 3.8;
/** Share of the way up its carriage is, with `film` of the wrapping done. */
export const filmHeight = (film: number): number => clamp((film * WRAP_TURNS) / CLIMB_TURNS);

export function cellState(sent: number, out: CellState): CellState {
  out.sent = sent;
  // A pallet comes into play as it leaves the store.
  out.first = Math.floor((sent - IN_FROM) / PLACES);
  for (let i = 0; i < 2; i += 1) cellPallet(out.first - i, sent, out.pallets[i]);
  const at = sent - out.first * PLACES;
  const built = at - ARM_FROM;
  out.courses = clamp(built / PALLET_SACKS) * PALLET_COURSES;
  // Until its first course is due, the arm is still over the last pallet's place.
  const since = built < 0 ? built + PLACES - PALLET_SACKS : built - PALLET_SACKS;
  if (built < 0 || (HOMING && since >= 0))
    sackArmPose(PALLET_ARM, armPallet, 1, clamp(since / 1.4), out.arm);
  else sackArmPose(PALLET_ARM, armPallet, Math.min(0.999999, built / PALLET_SACKS), 0, out.arm);
  out.ring = ringTurn(sent);
  const wrapped = out.pallets[1];
  const wrapAt = at + PLACES;
  const onTable = wrapAt > OUT_TO && wrapAt < LIFT_FROM;
  out.table = onTable ? wrapped.yaw : 0;
  // Up with the film, and back down while the next pallet is on its way.
  out.carriage = filmHeight(wrapped.film) * (1 - smooth(share(LIFT_FROM, LIFT_TO, wrapAt)));
  out.shutter =
    smooth(share(WRAP_TO - 0.1, LIFT_FROM - 0.05, wrapAt)) *
    (1 - smooth(share(LIFT_TO - 0.05, GONE - 0.15, wrapAt)));
  return out;
}

export interface CellSack {
  readonly position: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  /** Thickness, against a full sack. */
  full: number;
}
export const createCellSack = (): CellSack => ({
  position: new THREE.Vector3(),
  turn: new THREE.Quaternion(),
  full: 1,
});

const UP = new THREE.Vector3(0, 1, 0);
const ACROSS = new THREE.Vector3(1, 0, 0);
const yaw = new THREE.Quaternion();
const tilt = new THREE.Quaternion();
const lying = new THREE.Vector3();

/** Out of the course's quarter turn: a sack's place in its pair, sacks pointing along z. */
const pairPlace = (place: number, out: THREE.Vector3) =>
  out.set(
    (place % 2 ? 1 : -1) * LANE_OFFSET + (chance(place, 1) - 0.5) * 0.008,
    0,
    (chance(place, 2) - 0.5) * 0.016
  );
const pairYaw = (place: number) => (chance(place, 4) - 0.5) * 0.03;
const pairAt = new THREE.Vector3();

/** Which way a sack lying at `metres` of the run faces, and where. Returns its heading. */
function runPlace(metres: number, place: number, out: THREE.Vector3): number {
  let heading = -Math.PI;
  pairPlace(place, pairAt);
  // Guided across to its own lane once it is on the wide rollers.
  const lane = smooth(share(TURN_END - 0.3, TURN_END + 2.2, metres));
  const across = pairAt.x * lane;
  const along = pairAt.z * lane;
  let y: number = LANE.top;
  if (metres < STRAIGHT) {
    out.set(BRIDGE.x, 0, RUN_Z - metres);
    y = BRIDGE.top;
  } else if (metres < TURN_END) {
    const a = (metres - STRAIGHT) / R;
    out.set(BRIDGE.x - R * (1 - Math.cos(a)), 0, LANE.z + R - R * Math.sin(a));
    heading += a;
    y = BRIDGE.top;
  } else {
    out.set(BRIDGE.x - R - (metres - TURN_END), 0, LANE.z);
    heading += QUARTER;
    y =
      BRIDGE.top + (LANE.top - BRIDGE.top) * smooth(share(TURN_END + 0.1, TURN_END + 0.9, metres));
  }
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  out.x += across * cos + along * sin;
  out.z += -across * sin + along * cos;
  out.y = y + HALF_HEIGHT;
  return heading + pairYaw(place) * lane;
}

/** How full a sack is, `at` places after it left (so negative on the ring). */
export const sackFill = (at: number): number =>
  0.12 + 0.88 * Math.pow(share(FILL_FROM, FILL_TO, at), 0.7);

/** From hanging on its spout to lying on the bridge. */
const FALL_FROM = -0.22;
const FALL_TO = 0.3;

/**
 * Sack `k` with the cell at `state`. False when there is none to draw: an empty
 * spout, not yet taken, or gone down in the lift.
 */
export function cellSack(k: number, state: CellState, out: CellSack): boolean {
  if (!isSack(k)) return false;
  const at = state.sent - k;
  if (at < -RIDE - 0.7) return false;
  const place = placeOf(k);
  out.full = 1;

  if (at < FALL_TO) {
    // Hung on the ring, face outward. An empty one rises out of the magazine first.
    const riding = Math.min(FALL_FROM, Math.max(-RIDE, at));
    const turn = LEAVE_TURN - riding * RING_STEP;
    out.full = sackFill(at);
    const inset = (1 - out.full) * CELL_SACK.height * 0.3;
    const radius = RING.radius - inset;
    const rise = smooth(share(-RIDE - 0.65, -RIDE - 0.05, at));
    out.position.set(
      RING.x + Math.sin(turn) * radius,
      RING.mouthY - CELL_SACK.length / 2 - (1 - rise) * 0.76,
      RING.z + Math.cos(turn) * radius
    );
    const fall = share(FALL_FROM, FALL_TO, at);
    const over = smooth(fall);
    let facing = turn;
    if (fall > 0) {
      runPlace(Math.max(0, at) * PLACE_METRES, place, lying);
      facing += (-Math.PI - turn) * over;
      const y = out.position.y;
      out.position.lerp(lying, over);
      // It pivots on its foot, so its middle drops later than it swings out.
      out.position.y = y + (lying.y - y) * fall * fall;
    }
    // Length down and print outward, then foot first along the bridge.
    yaw.setFromAxisAngle(UP, facing);
    out.turn.copy(yaw).multiply(tilt.setFromAxisAngle(ACROSS, QUARTER * (1 - over)));
    return true;
  }

  if (at < RUN_PLACES) {
    const heading = runPlace(at * PLACE_METRES, place, out.position);
    out.turn.setFromAxisAngle(UP, heading);
    return true;
  }

  const back = state.first - palletOf(k);
  const course = place >> 1;
  const laid = back > 0 || state.courses >= course + 1;
  pairPlace(place, pairAt);
  if (!laid) {
    const { arm } = state;
    const held = back === 0 && arm.held && arm.course === course;
    if (!held) {
      out.turn.setFromAxisAngle(UP, runPlace(RUN_LENGTH, place, out.position));
      return true;
    }
    layInPair(arm.pair, arm.pairYaw, out, place);
    return true;
  }
  if (back < 0 || back > 1) return false;
  const pallet = state.pallets[back];
  if (pallet.hidden) return false;
  lying.set(pallet.x, pallet.y + millCourseY(course), pallet.z);
  layInPair(lying, pallet.yaw + LAID_HEADING + (course % 2 ? QUARTER : 0), out, place);
  return true;
}

/** A sack of a pair whose middle is `middle` and whose sacks point along `heading`. */
function layInPair(middle: THREE.Vector3, heading: number, out: CellSack, place: number) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  out.position.set(
    middle.x + pairAt.x * cos + pairAt.z * sin,
    middle.y,
    middle.z - pairAt.x * sin + pairAt.z * cos
  );
  out.turn.setFromAxisAngle(UP, heading + pairYaw(place));
}

/** Oldest and newest sack that can be in sight: two pallets and a ring. */
export const oldestSack = (state: CellState): number => (state.first - 1) * PLACES;
export const newestSack = (state: CellState): number => Math.floor(state.sent + RIDE + 1);
/** Most sacks in sight at once. */
export const CELL_SACKS = 48;
