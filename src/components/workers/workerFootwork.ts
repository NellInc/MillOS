/**
 * FEET ON THEIR PRINTS (C2): the authored rig carried by planned footsteps.
 *
 * `footsteps.ts` says where each boot is and how far the walk has got. This puts
 * the boots there, rolls them from heel to toe, moves the hips over the standing
 * leg and bends the knees to fit. The mixer still draws the arms, chest and head,
 * from the walk clip at the same stride.
 *
 * It holds no state and reads no clock: one input, one pose. The caller captures
 * the joints before and restores them after, as for every other overlay.
 *
 * Working if a planted sole's world position does not change while the root
 * passes over it, and no leg stretches (`workerFootwork.test.ts`).
 */
import * as THREE from 'three';
import {
  ANKLE_BACK,
  SEAT_STAND,
  STAND_TOES,
  STAND_WIDTH,
  WALK_SPEED,
  type FootState,
  type WalkState,
} from '../../simulation/footsteps';
import type { WalkStyle } from '../../simulation/walkStyles';
import type { WorkerBearing } from './bearing';

/** Steps in the walker's own frame, metres: left is +x, ahead is +z. */
export interface WorkerSteps {
  feet: [FootState, FootState];
  /** Footfalls so far, and which foot printed the even ones (0 left). */
  stride: number;
  even: 0 | 1;
  walk: number;
  carried: number;
  lean: number;
  look: number;
  speed: number;
  grip: number;
  style: WalkStyle;
  /** C12: how far the hips are down on bent knees while standing, m. */
  bend?: number;
}

type MutableSteps = { -readonly [K in keyof WorkerSteps]: WorkerSteps[K] };
const foot = (): FootState => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  lift: 0,
  swing: 0,
  seat: 0,
});

/** World steps as the walker standing at `root` has them. Reuses `out`. */
export function stepsFromRoot(
  steps: WalkState & { style: WalkStyle; grip: number },
  root: { x: number; y: number; z: number; yaw: number },
  out: MutableSteps | undefined
): MutableSteps {
  const own: MutableSteps = out ?? {
    feet: [foot(), foot()],
    stride: 0,
    even: 0,
    walk: 0,
    carried: 0,
    lean: 0,
    look: 0,
    speed: 0,
    grip: 1,
    style: steps.style,
  };
  own.stride = steps.stride;
  own.even = steps.even;
  own.walk = steps.walk;
  own.carried = steps.carried;
  own.lean = steps.lean;
  own.look = steps.look;
  own.speed = steps.speed;
  own.grip = steps.grip;
  own.style = steps.style;
  const cos = Math.cos(root.yaw);
  const sin = Math.sin(root.yaw);
  for (let i = 0; i < 2; i += 1) {
    const from = steps.feet[i];
    const to = own.feet[i];
    const dx = from.x - root.x;
    const dz = from.z - root.z;
    to.x = dx * cos - dz * sin;
    to.z = dx * sin + dz * cos;
    to.y = from.y - root.y;
    to.yaw = from.yaw - root.yaw;
    to.pitch = from.pitch;
    to.lift = from.lift;
    to.swing = from.swing;
    to.seat = from.seat;
  }
  return own;
}

/**
 * Finish the step and stand: 0 as the walk has them, 1 both boots down. For a
 * stop that comes in the middle of a stride (a safety stop, a held hour). The
 * boot in the air comes down beside the walker; the one on the ground stays.
 */
export function settleSteps(steps: MutableSteps, amount: number) {
  const u = Math.max(0, Math.min(1, amount));
  if (u <= 0) return;
  const go = u * u * (3 - 2 * u);
  for (let i = 0; i < 2; i += 1) {
    const own = steps.feet[i];
    const outward = i ? -1 : 1;
    if (own.swing > 0) {
      own.x += (outward * STAND_WIDTH - own.x) * go;
      own.z += (-ANKLE_BACK - own.z) * go;
      own.yaw += (outward * STAND_TOES - own.yaw) * go;
      own.lift = own.lift * (1 - go) + 0.012 * Math.sin(Math.PI * go);
      if (u === 1) own.swing = 0;
    }
    own.pitch *= 1 - go;
  }
  steps.walk *= 1 - go;
  steps.lean *= 1 - go;
  steps.look *= 1 - go;
  steps.carried *= 1 - go;
}

/**
 * Has a stride been broken off half way? Judged by the stride itself, since people
 * walk by different clocks: an operator's own hour stands still while they walk back
 * to the cab, and a shuttle passenger's bus can wait while their own hour runs.
 */
export const strideBroken = (
  steps: Pick<WalkState, 'stepping' | 'stride'> | undefined,
  lastStride: number | undefined,
  stopped: boolean,
  timeRuns: boolean
): boolean => !!steps?.stepping && (stopped || (timeRuns && steps.stride === lastStride));

/** What `carrySteps` reads of a pose (`communityLife.ts`). */
interface CarriedPose {
  readonly position: readonly [number, number, number];
  readonly aboard?: boolean;
  readonly steps?: WalkState & { style: WalkStyle; grip: number };
}

/**
 * Hand a pose's steps to the body at `yaw`. A pose that something else has moved
 * (a meeting, a cab, the bus) is no longer over its prints and gets none.
 * `rest` is `settleSteps`' amount.
 */
export function carrySteps(
  motion: { steps?: WorkerSteps },
  pose: CarriedPose,
  yaw: number,
  rest: number
) {
  const { steps, position } = pose;
  if (!steps || pose.aboard || Math.hypot(steps.x - position[0], steps.z - position[2]) > 0.001) {
    motion.steps = undefined;
    return;
  }
  const [x, y, z] = position;
  _root.x = x;
  _root.y = y;
  _root.z = z;
  _root.yaw = yaw;
  const own = stepsFromRoot(steps, _root, motion.steps);
  settleSteps(own, rest);
  motion.steps = own;
}
const _root = { x: 0, y: 0, z: 0, yaw: 0 };

/** Where in the walk clip a stride is, 0 to 1. The left boot is under the body at .223. */
export function clipPhase(steps: Pick<WorkerSteps, 'stride' | 'even'>): number {
  const cycle = 0.223 + (steps.stride - steps.even) / 2;
  return cycle - Math.floor(cycle);
}

/** The arms come from the mixed clip, including its fade into the first and last step. */
export function walkShare(steps: WorkerSteps) {
  return steps.walk * steps.style.arms * steps.grip;
}

/**
 * The clips under planned steps. The walk clip has no clock of its own: it stands
 * at the stride, as strong as the walk is, and lends its arms by this person's
 * swing. The rest are eased into `base` as ever.
 */
export function mixSteps(
  actions: Partial<Record<string, THREE.AnimationAction>>,
  shares: Record<string, number>,
  steps: WorkerSteps,
  base: string,
  delta: number
) {
  const walk = actions['worker-walk'];
  if (!walk) return;
  const strength = walkShare(steps);
  let total = 0;
  for (const name in shares)
    if (name !== 'worker-walk') {
      const goal = name === base ? 1 : 0;
      shares[name] = Number.isFinite(delta)
        ? THREE.MathUtils.damp(shares[name], goal, 9, delta)
        : goal;
      total += shares[name];
    }
  if (total <= 0) shares[base] = total = 1;
  for (const name in shares) {
    if (name === 'worker-walk') continue;
    shares[name] /= total;
    actions[name]?.setEffectiveWeight(shares[name] * (1 - strength));
  }
  shares['worker-walk'] = 0;
  walk.setEffectiveWeight(strength);
  walk.timeScale = 0;
  walk.time = clipPhase(steps) * walk.getClip().duration;
}

/** What the rig's own controller lends (`createSeatedWorkerPose`). */
export interface FootworkRig {
  readonly bone: (name: string) => THREE.Object3D | undefined;
  readonly model: THREE.Object3D;
  /** World to model, kept current by the controller. */
  readonly inverse: THREE.Matrix4;
  /** Actor metres for one model unit, up and across. */
  readonly scale: number;
  readonly widthScale: number;
  /** The rig standing: its hips, and each ankle flat on the floor. */
  readonly neutralBody: THREE.Vector3;
  readonly flatFeet: readonly { position: THREE.Vector3; rotation: THREE.Quaternion }[];
  /** Each ankle as it is when this person sits. */
  readonly seatedFeet: readonly THREE.Vector3[];
  readonly seatedRotation: readonly THREE.Quaternion[];
  /** Skin of each sole: eight numbers a point, by foot and by calf. */
  readonly soles: readonly Float32Array[];
  readonly legLengths: readonly number[][];
  readonly modelPosition: (bone: THREE.Object3D, out: THREE.Vector3) => THREE.Vector3;
  readonly setPosition: (bone: THREE.Object3D, point: THREE.Vector3) => void;
  readonly turnJoint: (bone: THREE.Object3D, yaw: number, roll: number) => void;
  readonly turnBone: (bone: THREE.Object3D, axis: THREE.Vector3, angle: number) => void;
  readonly solveChain: (
    upper: THREE.Object3D,
    lower: THREE.Object3D,
    end: THREE.Object3D,
    endpoint: THREE.Vector3,
    lengths: number[],
    pole: THREE.Vector3,
    independentFoot: boolean,
    fixedLengths: boolean
  ) => boolean;
}

/** Pelvis against the stride, radians at a full walk; the shoulders answer it. */
const PELVIS_TURN = 0.075;
const SHOULDER_TURN = 0.05;
/** A walker rides this much lower than they stand, m; a little of it to turn. */
const RIDE = 0.022;
/** How far the hips go over the leg that holds them while turning on the spot. */
const TURN_SWAY = 0.45;

/** Rig accents on top of the individual walk, in metres and radians. */
interface WalkProfile {
  yaw: number;
  sway: number;
  shoulderTurn: number;
}

export function createFootwork(rig: FootworkRig) {
  const { scale, widthScale } = rig;
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const hip = new THREE.Vector3();
  const goal = [new THREE.Vector3(), new THREE.Vector3()];
  const came = [new THREE.Vector3(), new THREE.Vector3()];
  /** Hip to ankle in the clip, squared. */
  const cameLong = [0, 0];
  const cameTurn = [new THREE.Quaternion(), new THREE.Quaternion()];
  const cameScale = [new THREE.Vector3(), new THREE.Vector3()];
  const turned = [new THREE.Quaternion(), new THREE.Quaternion()];
  const roll = new THREE.Quaternion();
  const yaw = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const calfMatrix = new THREE.Matrix4();
  const parent = new THREE.Matrix4();

  interface Leg {
    thigh: THREE.Object3D;
    calf: THREE.Object3D;
    ankle: THREE.Object3D;
    /** From the ankle, m: behind it to the heel, ahead to the ball, down to the floor. */
    heel: number;
    ball: number;
    height: number;
    /** The boot's own turn when it stands flat. */
    turn: number;
  }
  /** Heel, ball and turn of a boot, measured on its skin once. */
  function measure(side: 0 | 1): Leg | null {
    const letter = side ? 'R' : 'L';
    const thigh = rig.bone(`UpperLeg${letter}`);
    const calf = rig.bone(`LowerLeg${letter}`);
    const ankle = rig.bone(`Foot${letter}`);
    if (!thigh || !calf || !ankle || !(rig.legLengths[side][0] > 0)) return null;
    const { rotation, position } = rig.flatFeet[side];
    const points = rig.soles[side];
    matrix.copy(rig.inverse).multiply(ankle.matrixWorld).decompose(p, roll, q);
    const size = q.clone();
    let low = Infinity;
    const heel = new THREE.Vector3(0, 0, Infinity);
    const toe = new THREE.Vector3(0, 0, -Infinity);
    for (let pass = 0; pass < 2; pass += 1)
      for (let i = 0; i < points.length; i += 8) {
        if (points[i + 3] < 0.999) continue;
        p.set(points[i], points[i + 1], points[i + 2])
          .multiply(size)
          .applyQuaternion(rotation);
        if (pass === 0) low = Math.min(low, p.y);
        else if (p.y < low + 0.025) {
          if (p.z < heel.z) heel.copy(p);
          if (p.z > toe.z) toe.copy(p);
        }
      }
    const found = Number.isFinite(heel.z) && Number.isFinite(toe.z);
    const back = found ? heel.z * widthScale : -0.06;
    const front = found ? toe.z * widthScale : 0.2;
    return {
      thigh,
      calf,
      ankle,
      heel: back + 0.012,
      // The foot bends over the ball, a little under a third back from the toe.
      ball: back + (front - back) * 0.72,
      height: position.y * scale,
      turn: found ? Math.atan2(toe.x - heel.x, toe.z - heel.z) : 0,
    };
  }
  let legs: [Leg, Leg] | null | undefined;
  /** C3: how far up on the toe each boot is over its print, radians. */
  const tip = [0, 0];

  /** The lowest point of a boot as it stands now, in model units. */
  function lowest(side: number, ankle: THREE.Object3D, calf: THREE.Object3D) {
    const points = rig.soles[side];
    const f = matrix.copy(rig.inverse).multiply(ankle.matrixWorld).elements;
    const c = calfMatrix.copy(rig.inverse).multiply(calf.matrixWorld).elements;
    let bottom = Infinity;
    for (let j = 0; j < points.length; j += 8) {
      const y =
        f[1] * points[j] +
        f[5] * points[j + 1] +
        f[9] * points[j + 2] +
        f[13] * points[j + 3] +
        c[1] * points[j + 4] +
        c[5] * points[j + 5] +
        c[9] * points[j + 6] +
        c[13] * points[j + 7];
      if (y < bottom) bottom = y;
    }
    return bottom;
  }

  /** Where the ankle goes for a boot at this print, in model units. */
  function ankleAt(
    steps: WorkerSteps,
    side: 0 | 1,
    boot: Leg,
    out: THREE.Vector3,
    turn: THREE.Quaternion
  ) {
    const state = steps.feet[side];
    const pitch = state.pitch - tip[side];
    // Up on the toe the boot turns about its ball; back on the heel, about that.
    const pivot = pitch < 0 ? boot.ball : boot.heel;
    const c = Math.cos(pitch);
    const s = Math.sin(pitch);
    const ahead = pivot * (1 - c) - boot.height * s;
    const up = boot.height * c - pivot * s;
    const sin = Math.sin(state.yaw);
    const cos = Math.cos(state.yaw);
    let x = state.x + ahead * sin;
    let z = state.z + ahead * cos;
    let height = state.y + up;
    yaw.setFromAxisAngle(Y, state.yaw - boot.turn);
    turn.copy(rig.flatFeet[side].rotation).premultiply(yaw);
    if (state.seat > 0) {
      // The place this person's boot has when they sit, seen from where they stand.
      const outward = side ? -1 : 1;
      const facing = state.yaw - outward * STAND_TOES;
      const seat = rig.seatedFeet[side];
      const dx = seat.x * widthScale - outward * STAND_WIDTH;
      const dz = seat.z * widthScale - SEAT_STAND + ANKLE_BACK;
      x += state.seat * (dx * Math.cos(facing) + dz * Math.sin(facing));
      z += state.seat * (dz * Math.cos(facing) - dx * Math.sin(facing));
      height += state.seat * (seat.y * scale - boot.height);
      yaw.setFromAxisAngle(Y, facing);
      roll.copy(rig.seatedRotation[side]).premultiply(yaw);
      turn.slerp(roll, state.seat);
    }
    q.set(cos, 0, -sin);
    roll.setFromAxisAngle(q, -pitch);
    turn.premultiply(roll);
    out.set(x / widthScale, (height + state.lift) / scale, z / widthScale);
  }

  /**
   * Lay the steps over the mixed pose. False when the rig is not one that can
   * walk (a bone is missing); the caller then keeps the clip's own feet.
   */
  return function footwork(
    steps: WorkerSteps,
    bearing?: WorkerBearing,
    profile?: WalkProfile
  ): boolean {
    const body = rig.bone('Body');
    const abdomen = rig.bone('Abdomen');
    const chest = rig.bone('Chest');
    if (!body || !abdomen || !chest) return false;
    if (legs === undefined) {
      const left = measure(0);
      const right = measure(1);
      legs = left && right ? [left, right] : null;
    }
    if (!legs) return false;
    const { style, walk } = steps;
    const grip = THREE.MathUtils.clamp(steps.grip, 0, 1);
    const carried = steps.carried * grip;
    for (let i = 0; i < 2; i += 1) {
      matrix
        .copy(rig.inverse)
        .multiply(legs[i].ankle.matrixWorld)
        .decompose(came[i], cameTurn[i], cameScale[i]);
      cameLong[i] = rig.modelPosition(legs[i].thigh, p).distanceToSquared(came[i]);
    }

    // The hips: over the leg that holds them, highest as they pass it.
    const beat = Math.PI * (steps.stride - steps.even);
    const over = Math.cos(beat);
    const reach = -Math.sin(beat);
    const turning = (1 - walk) * carried;
    if (carried > 0) {
      const pelvis = -(profile?.yaw ?? PELVIS_TURN) * reach * walk * grip;
      const tilt = style.tilt * over * walk * grip;
      const shoulders = style.roll * over * walk * grip;
      rig.turnBone(body, X, (style.lean * walk + steps.lean) * grip);
      rig.turnJoint(body, pelvis, tilt);
      rig.turnJoint(abdomen, -pelvis * 0.6, -tilt * 0.6);
      rig.turnJoint(
        chest,
        -pelvis * 0.4 - (SHOULDER_TURN - (profile?.shoulderTurn ?? 0)) * reach * walk * grip,
        -tilt * 0.4 - shoulders
      );
      rig.modelPosition(legs[0].thigh, p).lerp(rig.modelPosition(legs[1].thigh, q), 0.5);
      // Centre the two profiles on the same walk, retaining each person's width.
      const swayWidth = style.sway + (profile ? profile.sway - 0.022 : 0);
      const sway = over * (swayWidth * walk + STAND_WIDTH * TURN_SWAY * turning);
      // The hips sink with the length of the stride, so nobody crouches into a first short step.
      const stretch = Math.min(1, steps.speed / WALK_SPEED) ** 2;
      let bounce: number;
      if (profile) {
        // Give the knees time to bend before the heel lands. At half a step
        // the loss of height is roughly horizontal reach squared / twice leg
        // length. The low point trails full extension by a fraction of a beat.
        const length = (rig.legLengths[0][0] + rig.legLengths[0][1]) * scale;
        const lower = (style.step * 0.5 - ANKLE_BACK) ** 2 / (2 * length);
        const settle = Math.sin(beat - 0.065);
        bounce = style.bounce * 0.5 - lower * settle * settle;
      } else bounce = style.bounce * 0.5 * Math.cos(2 * beat);
      const ride = (bounce - RIDE) * stretch - 0.006 * turning;
      rig.modelPosition(body, hip);
      const height = rig.neutralBody.y + ride / scale;
      const dx = (sway / widthScale - p.x) * carried;
      // Going slowly, the weight is over the boots, wherever the first or last step put them.
      const boots = (steps.feet[0].z + steps.feet[1].z) / 2 + ANKLE_BACK;
      const shift = THREE.MathUtils.clamp(boots * (1 - stretch) * 0.8, -0.1, 0.1);
      // Carry the pelvis a little nearer the landing heel as the stride opens.
      const forward = profile ? 0.045 * stretch : 0;
      const dz =
        (rig.neutralBody.z + steps.lean * 0.25 + (shift + forward) / widthScale - hip.z) * carried;
      hip.x += dx;
      hip.y += (height - hip.y) * carried;
      hip.z += dz;
      rig.setPosition(body, hip);
    }

    // C3: the weight on one leg lets the other heel come up a little.
    const stands = (1 - steps.carried) * grip;
    const hipOver = bearing ? bearing.hip * stands : 0;
    const heels = bearing ? bearing.heel * stands : 0;
    tip[0] = heels + Math.max(0, -hipOver) * 2.6;
    tip[1] = heels + Math.max(0, hipOver) * 2.6;

    // Standing, the clip's hips: over these prints as they were over its own feet,
    // on legs as straight.
    for (let i = 0; i < 2; i += 1) ankleAt(steps, i as 0 | 1, legs[i], goal[i], turned[i]);
    const stood = (1 - steps.carried) * grip;
    if (stood > 0) {
      const dx = (goal[0].x + goal[1].x - came[0].x - came[1].x) * 0.5;
      const dz = (goal[0].z + goal[1].z - came[0].z - came[1].z) * 0.5;
      rig.modelPosition(body, hip);
      hip.x += dx * stood;
      hip.z += dz * stood;
      rig.setPosition(body, hip);
      let rise = 0;
      for (let i = 0; i < 2; i += 1) {
        rig.modelPosition(legs[i].thigh, p);
        const flat = (goal[i].x - p.x) ** 2 + (goal[i].z - p.z) ** 2;
        rise += goal[i].y + Math.sqrt(Math.max(0, cameLong[i] - flat)) - p.y;
      }
      hip.y += rise * 0.5 * stood;
      // C12: down to something low, the hips back over the heels as the knees go forward.
      if (steps.bend) {
        hip.y -= (steps.bend * stood) / scale;
        hip.z -= (steps.bend * 0.3 * stood) / widthScale;
      }
      rig.setPosition(body, hip);
    }

    // C3: the hips go out over the leg that holds them and rise on that side; the back
    // comes the other way, so the head stays over the boots.
    if (hipOver) {
      rig.modelPosition(body, hip);
      hip.x += hipOver / widthScale;
      rig.setPosition(body, hip);
      const roll = hipOver * 1.5;
      rig.turnJoint(body, hipOver * 0.9, roll);
      rig.turnJoint(abdomen, -hipOver * 0.5, -roll * 1.25);
      rig.turnJoint(chest, -hipOver * 0.4, -roll * 0.55 + hipOver * 0.25);
    }

    // The boots, on their prints or on the way to the next.
    const margin = profile ? (0.028 * walk * grip) / scale : 0;
    let drop = 0;
    for (let i = 0; i < 2; i += 1) {
      if (grip < 1) {
        const step = THREE.MathUtils.smoothstep(grip, i ? 0.3 : 0, i ? 1 : 0.7);
        goal[i].lerpVectors(came[i], goal[i], step);
        goal[i].y += (0.022 * Math.sin(Math.PI * step)) / scale;
        turned[i].slerp(cameTurn[i], 1 - step);
      }
      const lengths = rig.legLengths[i];
      const long = lengths[0] + lengths[1] - 0.004;
      rig.modelPosition(legs[i].thigh, p);
      const flat = long * long - (goal[i].x - p.x) ** 2 - (goal[i].z - p.z) ** 2;
      const highest = goal[i].y + Math.sqrt(Math.max(0, flat));
      // Round off the last few centimetres of knee extension. This smooth
      // maximum can only lower the hip, never stretch a leg past its limit.
      const extra = p.y - highest - drop;
      drop += Math.abs(extra) < margin ? (extra + margin) ** 2 / (4 * margin) : Math.max(0, extra);
    }
    if (drop > 0) {
      rig.modelPosition(body, hip);
      hip.y -= drop;
      rig.setPosition(body, hip);
    }
    for (let i = 0; i < 2; i += 1) {
      const { thigh, calf, ankle } = legs[i];
      const state = steps.feet[i];
      const outward = i ? -1 : 1;
      for (let pass = 0; pass < 3; pass += 1) {
        // Knees go the way the boot does, and a little apart.
        const knee = state.yaw * 0.6 + outward * 0.05;
        pole.set(Math.sin(knee), 0, Math.cos(knee));
        if (!rig.solveChain(thigh, calf, ankle, goal[i], rig.legLengths[i], pole, true, true)) {
          // Never a stretched leg: come as near as the bones allow.
          rig.modelPosition(thigh, p);
          q.copy(goal[i]).sub(p);
          const long = rig.legLengths[i][0] + rig.legLengths[i][1] - 0.001;
          goal[i].copy(p).addScaledVector(q.normalize(), long);
          rig.solveChain(thigh, calf, ankle, goal[i], rig.legLengths[i], pole, true, true);
        }
        matrix.compose(goal[i], turned[i], cameScale[i]);
        parent
          .copy(ankle.parent!.matrixWorld)
          .invert()
          .multiply(rig.model.matrixWorld)
          .multiply(matrix)
          .decompose(ankle.position, ankle.quaternion, ankle.scale);
        ankle.updateWorldMatrix(false, true);
        // The skin decides what touches: a rolling boot rests on its lowest point.
        const under = lowest(i, ankle, calf) - state.y / scale - 0.0005;
        const down = state.swing === 0 && grip === 1;
        if (down ? Math.abs(under) < 0.0008 : under > 0) break;
        goal[i].y -= under;
      }
    }
    return true;
  };
}
