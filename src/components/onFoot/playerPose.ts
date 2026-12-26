import * as THREE from 'three';
import { WHEELCHAIR, wheelchairHandPoint } from '../../constants/accessibilityLayout';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { wantsStillness } from '../../utils/personalSpace';
import { siloLadderAt } from '../../utils/siloLadders';
import { stepLength, type WalkerNow } from '../../utils/walkRig';
import { floorUnder, playFootfall } from './footfall';
import { findHandTarget, newHandTarget, type HandTarget } from './handTargets';
import { GRIPS, GRIP_SIZE, mixGrip } from './playerGrips';
import {
  BONES,
  boneOf,
  CHEST,
  digitBone,
  DIGITS,
  HEAD,
  JOINTS,
  PELVIS,
  type PlayerKit,
} from './playerKit';

/**
 * Where the player's own body is on foot (art entry H2). The eye leads, as the
 * controllers move it; the body stands under and a little behind it, so that
 * looking down finds boots and not a collar. A foot that is down stays where it
 * was put in the world until it is lifted, so nothing slides; its knee and hip
 * follow. In a chair the body sits, and the hands work the push rims.
 *
 * Bones hang straight from the root. Nothing here allocates once it is made.
 */
const { smoothstep, lerp, clamp, euclideanModulo } = THREE.MathUtils;
const { sin, cos, PI, hypot, abs, sqrt, exp, max, min } = Math;

const THIGH = JOINTS.thigh[1] - JOINTS.shin[1];
const SHIN = JOINTS.shin[1] - JOINTS.foot[1];
const UPPER = hypot(JOINTS.fore[0] - JOINTS.upper[0], JOINTS.fore[1] - JOINTS.upper[1]);
const FORE = JOINTS.fore[1] - JOINTS.hand[1];
const ANKLE = JOINTS.foot[1];
const HIP = JOINTS.thigh[1];
const EYE_OVER_CHEST = JOINTS.eye[1] - JOINTS.chest[1];

/** From the ankle to the ball and to the heel, on the sole. */
const BALL = { y: -0.08, z: 0.115 } as const;
const HEEL = { y: -0.088, z: -0.05 } as const;
/** The share of a stride each foot is down: a walk, a run. */
const DOWN_WALKING = 0.62;
const DOWN_RUNNING = 0.4;
/** Slower than this the feet are put together instead of striding, m/s. */
const STRIDING = 0.3;
/** How far a foot may stand from its place before it is moved, metres and radians. */
const OUT_OF_PLACE = 0.1;
const TWISTED = 0.42;
/** Nobody stands square: where each foot rests, ahead of the hips and turned out, left and right. */
const STANCE = [
  { across: 0.098, ahead: 0.075, out: 0.1 },
  { across: 0.112, ahead: 0.012, out: 0.24 },
] as const;
/** A straight arm, and one whose elbow is still bent. */
const STRAIGHT = UPPER + FORE - 0.008;
const EASY = STRAIGHT * 0.965;
/** The furthest the shoulders lean after a hand, metres. */
const LEAN = 0.2;
/** One breath, seconds. */
const BREATH = 3.7;
/** How quickly each finger follows what the hand is doing: the little one closes first. */
const FOLLOWS = [10, 11.5, 13, 15] as const;

type Way = 'down' | 'stride' | 'shuffle' | 'air';
interface Foot {
  way: Way;
  /** The flat foot's ankle on the ground plan, the ground there, and its heading. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Heel up (+) or toe up (-), and how far the whole foot is off the ground. */
  pitch: number;
  lift: number;
  /** Where this step began, and how far through it is. */
  fromX: number;
  fromY: number;
  fromZ: number;
  fromYaw: number;
  fromPitch: number;
  fromLift: number;
  began: number;
  t: number;
}
const newFoot = (): Foot => ({
  way: 'down',
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  lift: 0,
  fromX: 0,
  fromY: 0,
  fromZ: 0,
  fromYaw: 0,
  fromPitch: 0,
  fromLift: 0,
  began: 0,
  t: 0,
});

const turnTo = (from: number, to: number) => {
  const d = euclideanModulo(to - from + PI, 2 * PI) - PI;
  return d;
};

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _joint = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _turnBack = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rim = { x: 0, y: 0, z: 0, onRim: false };
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const _goal = new THREE.Vector3();
const _goalTurn = new THREE.Quaternion();
const _along = new THREE.Vector3();
const _digit = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _grip = new Float32Array(GRIP_SIZE);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

export class PlayerPose {
  readonly mesh: THREE.SkinnedMesh;
  /** The boots for the shade under them: +Y along the toes, +Z down through the sole. */
  readonly soles: readonly [THREE.Object3D, THREE.Object3D];
  /** The chair's own turn: how far its wheels have rolled, and against each other. */
  wheels = { angle: 0, turn: 0 };
  /** Which way the body faces, radians. */
  yaw = 0;
  private readonly bones: THREE.Bone[];
  private readonly feet = [newFoot(), newFoot()] as const;
  private readonly ankles = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly target = newHandTarget();
  private readonly held = newHandTarget();
  /** Where a forklift's handle was a frame ago. */
  private readonly bar = new THREE.Vector3();
  private reach = 0;
  private press = 0;
  private used = 0;
  private turning = false;
  private back = 0.14;
  private push = 0;
  private stride = 0;
  private climb = 0;
  private lean = 0;
  /** How far the shoulders go forward for a hand that would not quite get there, metres. */
  private stretch = 0;
  /** A hand that has arrived takes some weight, then the shoulders ease back again. */
  private settled = 0;
  private breath = 0;
  private readonly grips = [new Float32Array(GRIP_SIZE), new Float32Array(GRIP_SIZE)] as const;
  /** The hand on a level top, for the shade under it (`shade/MoverShade.tsx`). */
  private readonly palm = { x: 0, y: 0, z: 0, sin: 0, cos: 1, on: 0 };
  /** Seated and still: the hands are off the rims and on the lap. */
  private rest = 0;
  private fresh = true;

  constructor(kit: PlayerKit) {
    this.bones = BONES.map(([x, y, z]) => {
      const bone = new THREE.Bone();
      bone.position.set(x, y, z);
      return bone;
    });
    const mesh = new THREE.SkinnedMesh(kit.body, kit.cloth);
    mesh.name = 'player-body';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.noStaticBatch = true;
    mesh.userData.dynamic = true;
    mesh.userData.palm = this.palm;
    mesh.raycast = () => {};
    // The sun's map has a plain figure of its own (`playerKit`), after the drawn one.
    mesh.onBeforeShadow = () =>
      kit.body.setDrawRange(kit.seen, (kit.body.index?.count ?? 0) - kit.seen);
    mesh.onAfterShadow = () => kit.body.setDrawRange(0, kit.seen);
    mesh.add(...this.bones);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh = mesh;
    this.soles = [0, 1].map((side) => {
      const sole = new THREE.Object3D();
      sole.name = side ? 'player-sole-right' : 'player-sole-left';
      sole.rotation.x = PI / 2;
      sole.position.y = -0.062;
      this.bones[boneOf('foot', side as 0 | 1)].add(sole);
      return sole;
    }) as [THREE.Object3D, THREE.Object3D];
  }

  /** Out of sight for now: the next pose starts afresh. */
  forget(): void {
    this.fresh = true;
  }

  dispose(): void {
    this.mesh.skeleton.dispose();
  }

  update(camera: THREE.Camera, now: WalkerNow, used: number): void {
    const { dt } = now;
    const look = _euler.setFromQuaternion(camera.quaternion, 'YXZ');
    const facing = look.y + PI;
    const down = -look.x;
    if (now.cut || this.fresh) {
      this.yaw = facing;
      this.reach = this.press = 0;
      this.turning = false;
      this.used = used;
    }
    // Looking down brings the head forward over the boots.
    const back = now.chair ? 0.06 : 0.13 + 0.15 * smoothstep(down, 0.45, 1.2);
    this.back = this.fresh ? back : lerp(this.back, back, 1 - exp(-9 * dt));
    this.face(facing, now);
    const s = sin(this.yaw);
    const c = cos(this.yaw);
    const floor = now.eye.y - now.eyeHeight;
    const { mesh } = this;
    mesh.position.set(now.eye.x - s * this.back, floor, now.eye.z - c * this.back);
    mesh.quaternion.setFromAxisAngle(AXIS_Y, this.yaw);
    mesh.userData.seated = now.chair;
    mesh.userData.segments = now.segments;
    if (now.chair) this.tilt(now, s, c);
    _turnBack.copy(mesh.quaternion).invert();

    if (now.chair) this.sit(now);
    else this.stand(now, s, c, floor);

    // The head goes with the eye, and the chest hangs under it.
    const head = this.bones[HEAD];
    this.inside(head.position.copy(camera.position));
    // Half the nod is the neck's own; a head turned all the way about the eye would crane.
    const nod = clamp(look.x, -1.2, 1.2) * -0.5;
    head.quaternion.setFromEuler(_euler.set(nod, turnTo(this.yaw, facing), 0));
    head.position.y -= 0.07 * smoothstep(down, 0.2, 1.2);
    const run = smoothstep(now.speed, 1.6, 4.5);
    const chest = this.bones[CHEST];
    const swing = this.stride * sin(PI * now.steps + PI / 2) * 0.09;
    this.breath = this.fresh || now.cut ? 0 : (this.breath + dt / BREATH) % 1;
    const drawn = wantsStillness() ? 0 : 0.5 - 0.5 * cos(2 * PI * this.breath);
    chest.position.set(
      0,
      camera.position.y - floor - EYE_OVER_CHEST + 0.005 * drawn,
      // Seated, the head leans out over the lap and the chair stays where it is.
      now.chair
        ? -0.03 - 0.13 * smoothstep(down, 0.45, 1.2)
        : 0.015 * run + this.stretch + 0.004 * drawn
    );
    chest.quaternion.setFromEuler(
      _euler.set(
        0.02 + 0.11 * run + this.stretch * 1.4,
        clamp(turnTo(this.yaw, facing), -0.6, 0.6) * 0.45 + swing,
        0
      )
    );

    this.hands(camera, now, used, s, c, floor);
    mesh.updateMatrixWorld(true);
    this.fresh = false;
  }

  /** Turn with the view: at once when walking, with a step round when standing. */
  private face(facing: number, now: WalkerNow): void {
    const off = turnTo(this.yaw, facing);
    let sharp = 0;
    if (now.chair) sharp = now.speed > 0.05 || abs(off) > 0.5 || this.turning ? 4.5 : 0;
    else sharp = now.speed > STRIDING ? 7 : abs(off) > 0.62 || this.turning ? 5.5 : 0;
    this.turning = sharp > 0 && now.speed <= STRIDING && abs(off) > 0.06;
    let turn = off * (1 - exp(-sharp * now.dt));
    // Never left more than this far behind the head.
    const left = off - turn;
    if (abs(left) > 1.1) turn += left - Math.sign(left) * 1.1;
    this.yaw += turn;
    if (now.chair) {
      const { wheels } = this;
      const forward = now.vx * sin(this.yaw) + now.vz * cos(this.yaw);
      const rolled = (forward * now.dt) / WHEELCHAIR.wheelRadius;
      wheels.angle = euclideanModulo(wheels.angle + rolled, 2 * PI);
      wheels.turn += (turn * WHEELCHAIR.wheelX) / WHEELCHAIR.wheelRadius;
      this.push += ((forward * now.dt + abs(turn) * 0.3) / 1.25) * 2 * PI;
    }
  }

  // ------------------------------------------------------------------ legs

  private stand(now: WalkerNow, s: number, c: number, floor: number): void {
    const { feet, mesh } = this;
    const { dt, speed, steps } = now;
    const aloft = !now.grounded;
    this.climb = lerp(this.climb, now.climbing && floor > 0.12 ? 1 : 0, 1 - exp(-10 * dt));
    const walking = now.grounded && !now.climbing && speed > STRIDING;
    this.stride = lerp(this.stride, walking ? min(1, speed / 1.4) : 0, 1 - exp(-8 * dt));
    const long = stepLength(speed) * 2;
    const share = lerp(DOWN_WALKING, DOWN_RUNNING, smoothstep(speed, 1.8, 3));
    /** How far the body moves along the way it faces: a foot rolls heel to toe only going forward. */
    const rolls =
      speed > 0.01 ? clamp((now.vx * s + now.vz * c) / speed, 0, 1) * min(1, speed / 1.3) : 0;
    const busy = feet[0].way === 'shuffle' || feet[1].way === 'shuffle';
    /** The foot that is furthest from its place, if both are down and one is out of place. */
    let moves = -1;
    let worst = 1;
    for (let i = 0; i < 2; i += 1) {
      const foot = feet[i];
      const side = i === 0 ? 1 : -1;
      const stance = STANCE[i];
      const homeX = mesh.position.x + c * side * stance.across + s * stance.ahead;
      const homeZ = mesh.position.z - s * side * stance.across + c * stance.ahead;
      const homeYaw = this.yaw + side * stance.out;
      if (this.fresh || now.cut) {
        foot.way = 'down';
        foot.x = homeX;
        foot.z = homeZ;
        foot.yaw = homeYaw;
        foot.y = this.ground(homeX, homeZ, now, floor);
        foot.pitch = foot.lift = 0;
        continue;
      }
      if (aloft || this.climb > 0.5) {
        this.hang(foot, i, now, floor, s, c, homeX, homeZ, homeYaw);
        continue;
      }
      if (foot.way === 'air') this.begin(foot, 'shuffle', 0);
      const phase = euclideanModulo(steps / 2 + i * 0.5, 1);
      if (walking && phase >= share) {
        if (foot.way !== 'stride') this.begin(foot, 'stride', phase);
        foot.t = clamp((phase - foot.began) / max(0.05, 1 - foot.began), 0, 1);
        // It comes down as far ahead of the body as it will be left behind.
        const ahead = (1 - phase + share * 0.46) * long;
        const wayX = now.vx / speed;
        const wayZ = now.vz / speed;
        this.swing(foot, homeX + wayX * ahead, homeZ + wayZ * ahead, homeYaw, now, floor);
        const up = 0.052 + 0.05 * smoothstep(speed, 1.6, 3.4);
        foot.lift = foot.fromLift * (1 - foot.t) + up * sin(PI * min(1, foot.t * 1.06));
        foot.pitch = lerp(foot.fromPitch, -0.27 * rolls, smoothstep(foot.t, 0.05, 0.85));
        continue;
      }
      if (foot.way === 'stride') {
        if (walking) this.land(foot, i as 0 | 1, speed, floor);
        else this.begin(foot, 'shuffle', 0);
      }
      if (foot.way === 'shuffle') {
        foot.t = min(1, foot.t + dt / (walking ? 0.16 : 0.32));
        this.swing(foot, homeX, homeZ, homeYaw, now, floor);
        foot.lift = foot.fromLift * (1 - foot.t) + 0.035 * sin(PI * foot.t);
        foot.pitch = foot.fromPitch * (1 - smoothstep(foot.t, 0, 0.7));
        if (foot.t >= 1) this.land(foot, i as 0 | 1, 0, floor);
        continue;
      }
      if (walking) {
        // Down: heel first, flat, then off the ball.
        const through = phase / share;
        const off = 0.72 * smoothstep(through, 0.56, 1) * rolls;
        const strike = -0.27 * (1 - smoothstep(through, 0, 0.16)) * rolls;
        const wanted = off + strike;
        foot.pitch = lerp(foot.pitch, wanted, 1 - exp(-30 * dt));
      } else foot.pitch *= exp(-14 * dt);
      foot.lift = 0;
      if (!walking && !busy) {
        const out = max(
          hypot(foot.x - homeX, foot.z - homeZ) / OUT_OF_PLACE,
          abs(turnTo(foot.yaw, homeYaw)) / TWISTED
        );
        if (out > worst) {
          worst = out;
          moves = i;
        }
      }
    }
    if (moves >= 0) this.begin(feet[moves], 'shuffle', 0);
    this.legs();
  }

  private ground(x: number, z: number, now: WalkerNow, floor: number): number {
    const here = sampleWalkingGroundHeight(x, z, now.segments);
    // On the gallery, or past the edge of a kerb: level with the body.
    return Number.isFinite(here) && abs(here - floor) < 0.3 ? here : floor;
  }

  private begin(foot: Foot, way: Way, at: number): void {
    foot.way = way;
    foot.fromX = foot.x;
    foot.fromY = foot.y;
    foot.fromZ = foot.z;
    foot.fromYaw = foot.yaw;
    foot.fromPitch = foot.pitch;
    foot.fromLift = foot.lift;
    foot.began = at;
    foot.t = 0;
  }

  private land(foot: Foot, side: 0 | 1, speed: number, floor: number): void {
    playFootfall(floorUnder(foot.x, foot.z, floor), side, speed);
    foot.way = 'down';
    foot.lift = 0;
  }

  private swing(
    foot: Foot,
    x: number,
    z: number,
    yaw: number,
    now: WalkerNow,
    floor: number
  ): void {
    const go = foot.t * foot.t * (3 - 2 * foot.t);
    foot.x = lerp(foot.fromX, x, go);
    foot.z = lerp(foot.fromZ, z, go);
    foot.y = lerp(foot.fromY, this.ground(x, z, now, floor), smoothstep(foot.t, 0, 0.75));
    foot.yaw = foot.fromYaw + turnTo(foot.fromYaw, yaw) * go;
  }

  /** In a jump the legs draw up; on a ladder each foot takes every other rung. */
  private hang(
    foot: Foot,
    i: number,
    now: WalkerNow,
    floor: number,
    s: number,
    c: number,
    homeX: number,
    homeZ: number,
    homeYaw: number
  ): void {
    foot.way = 'air';
    const ladder = now.climbing ? siloLadderAt(now.eye.x, now.eye.z) : null;
    const ahead = ladder ? 0.16 : i === 0 ? 0.13 : -0.1;
    const rung = 0.6 * Math.round((floor - i * 0.3) / 0.6) + i * 0.3 + 0.08;
    const y = ladder ? max(0, rung) : floor + (i === 0 ? 0.1 : 0.05);
    const near = 1 - exp(-16 * now.dt);
    foot.x = lerp(foot.x, homeX + s * ahead, now.dt > 0 ? max(near, 0.5) : 0);
    foot.z = lerp(foot.z, homeZ + c * ahead, now.dt > 0 ? max(near, 0.5) : 0);
    foot.y = lerp(foot.y + foot.lift, y, near);
    foot.lift = 0;
    foot.yaw = foot.yaw + turnTo(foot.yaw, homeYaw) * near;
    foot.pitch = lerp(foot.pitch, ladder ? 0 : 0.35, near);
  }

  /** Hips low enough for both legs to reach, then each leg between hip and ankle. */
  private legs(): void {
    const { bones, feet } = this;
    let drop = 0;
    for (let i = 0; i < 2; i += 1) {
      const ankle = this.ankle(feet[i], this.ankles[i]);
      const level = hypot(ankle.x - (i ? -1 : 1) * JOINTS.thigh[0], ankle.z);
      const long = THIGH + SHIN - 0.006;
      const high = ankle.y + sqrt(max(0.05, long * long - level * level));
      drop = min(drop, high - HIP);
    }
    drop = max(drop, -0.34);
    const pelvis = bones[PELVIS];
    pelvis.position.set(0, JOINTS.pelvis[1] + drop, 0);
    pelvis.quaternion.identity();
    for (let i = 0; i < 2; i += 1) {
      const side = i as 0 | 1;
      const across = i ? -1 : 1;
      const foot = feet[i];
      const heading = foot.yaw - this.yaw;
      _a.set(across * JOINTS.thigh[0], HIP + drop, 0);
      _pole.set(sin(heading * 0.5) + across * 0.06, 0, cos(heading * 0.5));
      this.limb(_a, this.ankles[i], THIGH, SHIN, _pole, side, 'thigh', 'shin');
      const ankle = bones[boneOf('foot', side)];
      ankle.position.copy(this.ankles[i]);
      ankle.quaternion.setFromEuler(_euler.set(foot.pitch, heading, 0));
      // The toes stay flat while the heel comes up.
      const toe = bones[boneOf('toe', side)];
      toe.position
        .set(JOINTS.toe[0] - JOINTS.foot[0], JOINTS.toe[1] - ANKLE, JOINTS.toe[2])
        .setX((JOINTS.toe[0] - JOINTS.foot[0]) * across)
        .applyQuaternion(ankle.quaternion)
        .add(ankle.position);
      const planted = foot.way === 'down' ? 1 : max(0, 1 - foot.t * 3);
      toe.quaternion.setFromEuler(
        _euler.set(foot.pitch - max(0, foot.pitch) * planted * 0.92, heading, 0)
      );
    }
  }

  /** The ankle, in the body's own frame, of a foot rolling on its heel or its ball. */
  private ankle(foot: Foot, out: THREE.Vector3): THREE.Vector3 {
    const pivot = foot.pitch > 0 ? BALL : HEEL;
    const sp = sin(foot.pitch);
    const cp = cos(foot.pitch);
    // The pivot stays; the ankle turns about it.
    const y = pivot.y - (pivot.y * cp - pivot.z * sp);
    const z = pivot.z - (pivot.y * sp + pivot.z * cp);
    out.set(foot.x + sin(foot.yaw) * z, foot.y + foot.lift + ANKLE + y, foot.z + cos(foot.yaw) * z);
    return this.inside(out);
  }

  /** From the world to the body's own frame. */
  private inside(at: THREE.Vector3): THREE.Vector3 {
    return at.sub(this.mesh.position).applyQuaternion(_turnBack);
  }

  // ------------------------------------------------------------------ the chair

  private sit(now: WalkerNow): void {
    const { bones } = this;
    this.stride = 0;
    const idle = now.speed < 0.04 && !this.turning ? 1 : 0;
    this.rest = this.fresh ? 1 : lerp(this.rest, idle, 1 - exp((idle ? -2.6 : -7) * now.dt));
    const drop = WHEELCHAIR.seatHeight + 0.105 - HIP;
    bones[PELVIS].position.set(0, JOINTS.pelvis[1] + drop, -0.07);
    bones[PELVIS].quaternion.identity();
    for (let i = 0; i < 2; i += 1) {
      const across = i ? -1 : 1;
      const side = i as 0 | 1;
      const foot = this.feet[i];
      foot.way = 'air';
      foot.x = now.eye.x;
      foot.z = now.eye.z;
      _a.set(across * JOINTS.thigh[0], HIP + drop, -0.06);
      // Knees apart, so that whoever sits here can see their boots between them.
      _b.set(
        across * 0.076,
        WHEELCHAIR.footplateY + 0.01 + ANKLE,
        WHEELCHAIR.footplateZ - (i ? 0.062 : 0.04)
      );
      _pole.set(across * (i ? 0.44 : 0.32), 0.55, 1);
      this.limb(_a, _b, THIGH, SHIN, _pole, side, 'thigh', 'shin');
      const ankle = bones[boneOf('foot', side)];
      ankle.position.copy(_b);
      ankle.quaternion.setFromEuler(_euler.set(0, across * (i ? 0.14 : 0.05), 0));
      const toe = bones[boneOf('toe', side)];
      toe.position
        .set(0, JOINTS.toe[1] - ANKLE, JOINTS.toe[2])
        .applyQuaternion(ankle.quaternion)
        .add(ankle.position);
      toe.quaternion.copy(ankle.quaternion);
    }
  }

  /** A chair lies along a ramp: its back wheels and its casters are on different ground. */
  private tilt(now: WalkerNow, s: number, c: number): void {
    const { x, y, z } = this.mesh.position;
    const { axleZ, casterAxleZ } = WHEELCHAIR;
    const rear = this.ground(x + s * axleZ, z + c * axleZ, now, y);
    const front = this.ground(x + s * casterAxleZ, z + c * casterAxleZ, now, y);
    const slope = clamp((rear - front) / (casterAxleZ - axleZ), -0.3, 0.3);
    this.lean = lerp(this.lean, slope, this.fresh ? 1 : 1 - exp(-10 * now.dt));
    this.mesh.quaternion.multiply(_q.setFromAxisAngle(AXIS_X, Math.atan(this.lean)));
  }

  // ------------------------------------------------------------------ arms

  private hands(
    camera: THREE.Camera,
    now: WalkerNow,
    used: number,
    s: number,
    c: number,
    floor: number
  ): void {
    const { dt } = now;
    const { target, held, bones } = this;
    const chest = bones[CHEST];
    const found =
      findHandTarget(camera, now, s, c, target) &&
      (this.reach < 0.04 || target.side === held.side) &&
      this.stands(target, dt) &&
      this.arrives(target);
    // The same hand keeps on until it is back.
    if (found) {
      const follow = this.reach < 0.04 ? 1 : 1 - exp(-11 * dt);
      held.at.lerp(target.at, follow);
      held.into.lerp(target.into, follow).normalize();
      held.along.copy(target.along);
      held.hold = target.hold;
      held.side = target.side;
      this.reach += (1 - this.reach) * (1 - exp(-6.5 * dt));
    } else this.reach *= exp(-6 * dt);
    if (this.reach < 0.002) this.reach = 0;
    // The shoulders come back with the hand: they never follow a place that was left behind.
    if (!found) this.stretch *= exp(-8 * dt);
    this.settled = this.reach > 0.93 ? this.settled + (1 - this.settled) * (1 - exp(-1.8 * dt)) : 0;
    if (used !== this.used) {
      this.used = used;
      this.press = 1;
    }
    this.press *= exp(-7 * dt);

    this.palm.on = 0;
    for (let i = 0; i < 2; i += 1) {
      const side = i as 0 | 1;
      const across = i ? -1 : 1;
      const shoulder = _a
        .set(across * JOINTS.upper[0], JOINTS.upper[1] - JOINTS.chest[1], JOINTS.upper[2])
        .applyQuaternion(chest.quaternion)
        .add(chest.position);
      const hand = bones[boneOf('hand', side)];
      const wrist = _b;
      _grip.set(side ? GRIPS.hangRight : GRIPS.hangLeft);
      if (now.chair) {
        this.onTheRims(side, across, wrist, hand.quaternion);
        if (this.rest > 0.002) this.atRest(side, across, wrist, hand.quaternion);
      } else this.atTheSide(side, across, now, shoulder, wrist, hand.quaternion);
      if (this.climb > 0.02) {
        mixGrip(_grip, GRIPS.bar, this.climb);
        this.onTheRungs(side, across, floor, wrist, hand.quaternion);
      }
      if (this.reach > 0 && side === held.side) this.goTo(held, across, wrist, hand.quaternion);
      _v.subVectors(wrist, shoulder);
      if (found && side === held.side) {
        // The shoulders go as far as leaves the elbow bent, and ease back once the hand is there.
        const easy = EASY - 0.012 + 0.016 * this.settled;
        const wanted = clamp(this.stretch + (_v.length() - easy) * 1.2, 0, LEAN);
        this.stretch = lerp(this.stretch, wanted, 1 - exp(-8 * dt));
      }
      // An arm is as long as it is.
      if (_v.lengthSq() > STRAIGHT * STRAIGHT)
        wrist.copy(shoulder).addScaledVector(_v.normalize(), STRAIGHT);
      _pole.set(across * 0.5, -0.6, -0.5);
      this.limb(shoulder, wrist, UPPER, FORE, _pole, side, 'upper', 'fore');
      hand.position.copy(wrist);
      this.fingers(side, across, now);
      if (this.reach > 0.94 && side === held.side && held.hold === 'ledge')
        this.shadeUnder(held, hand);
    }
  }

  /** Nobody takes hold of a truck under way, and whoever has hold of one lets go as it sets off. */
  private stands(target: HandTarget, dt: number): boolean {
    if (target.hold !== 'bar') return true;
    const gone = this.bar.distanceTo(target.at);
    this.bar.copy(target.at);
    return gone < 0.06 * dt + 1e-5;
  }

  /** Whether the palm would get there with the elbow still bent: no hand is held out at nothing. */
  private arrives(target: HandTarget): boolean {
    const across = target.side ? -1 : 1;
    this.place(target, across);
    const chest = this.bones[CHEST];
    _v.set(
      chest.position.x + across * JOINTS.upper[0],
      chest.position.y + JOINTS.upper[1] - JOINTS.chest[1],
      chest.position.z - this.stretch + JOINTS.upper[2]
    );
    // A little more once it is out, so that it does not come and go.
    return _v.distanceTo(_goal) < EASY + LEAN * (this.reach > 0.04 ? 0.98 : 0.88);
  }

  /** Hanging, and swinging against the legs. */
  private atTheSide(
    side: 0 | 1,
    across: number,
    now: WalkerNow,
    shoulder: THREE.Vector3,
    wrist: THREE.Vector3,
    turn: THREE.Quaternion
  ): void {
    const run = smoothstep(now.speed, 1.8, 3.4);
    // Back as the foot of its own side comes down in front.
    const beat = -cos(PI * now.steps + side * PI) * this.stride;
    // At rest one arm hangs straighter than the other, and a little behind it.
    const idle = side ? 0.02 : -0.03;
    const upper = idle + beat * lerp(0.27, 0.62, run) - 0.12 * run;
    const bend = lerp((side ? 0.2 : 0.12) + max(0, beat) * 0.15, 1.35, run);
    const fore = upper + bend;
    wrist.set(
      shoulder.x + across * lerp(side ? 0.062 : 0.05, 0.02, run),
      shoulder.y - cos(upper) * UPPER - cos(fore) * FORE,
      shoulder.z + sin(upper) * UPPER + sin(fore) * FORE
    );
    // The knuckles turn a little forward, as they do when nothing is held.
    turn.setFromEuler(_euler.set(-fore * 0.8, across * (side ? -0.5 : -0.36), across * -0.06));
    mixGrip(_grip, GRIPS.fist, run);
  }

  private onTheRungs(
    side: 0 | 1,
    across: number,
    floor: number,
    wrist: THREE.Vector3,
    turn: THREE.Quaternion
  ): void {
    const o = side ? 0 : 0.3;
    const rung = 0.6 * Math.round((floor + 1.38 - o) / 0.6) + o - floor;
    _v.set(across * 0.17, rung, 0.33);
    wrist.lerp(_v, this.climb);
    turn.slerp(_q.setFromEuler(_euler.set(-PI / 2, 0, (across * -PI) / 2)), this.climb);
  }

  /** The hand closes on the push rim, pushes, and comes back over the top. */
  private onTheRims(
    side: 0 | 1,
    across: number,
    wrist: THREE.Vector3,
    turn: THREE.Quaternion
  ): void {
    wheelchairHandPoint(side ? -1 : 1, this.push, _rim);
    // The palm lies along the top of the rim from the outside, fingers down.
    turn.setFromEuler(_euler.set(-0.62, 0, across * 0.5));
    wrist
      .set(0, 0.082, 0)
      .applyQuaternion(turn)
      .add(_v.set(_rim.x + across * 0.018, _rim.y, _rim.z));
    mixGrip(_grip, GRIPS.rim, _rim.onRim ? 1 : 0.5);
  }

  /** Sitting still: laid along the thigh, one further up it than the other. */
  private atRest(side: 0 | 1, across: number, wrist: THREE.Vector3, turn: THREE.Quaternion): void {
    const go = this.rest * this.rest * (3 - 2 * this.rest);
    const hip = this.bones[boneOf('thigh', side)].position;
    const knee = this.bones[boneOf('shin', side)].position;
    _y.subVectors(hip, knee).normalize();
    // Fingers a little inward over the thigh, the outer edge of the hand the lower one.
    _y.x += across * (side ? 0.42 : 0.24);
    _y.normalize();
    _x.copy(AXIS_Y).multiplyScalar(across);
    _x.x += side ? -0.3 : 0.16;
    _z.crossVectors(_x, _y).normalize();
    _x.crossVectors(_y, _z).normalize();
    turn.slerp(_q.setFromRotationMatrix(_basis.makeBasis(_x, _y, _z)), go);
    _v.lerpVectors(hip, knee, side ? 0.4 : 0.52);
    _v.y += 0.1;
    _v.x += across * (side ? 0.02 : 0.008);
    wrist.lerp(_v, go);
    wrist.y += 0.06 * sin(PI * go);
    mixGrip(_grip, side ? GRIPS.lapRight : GRIPS.lapLeft, go);
  }

  /** Where the wrist goes for a hold, and how the hand is turned: `_goal`, `_goalTurn`, in the body's frame. */
  private place(held: HandTarget, across: number): void {
    // `_y` against the fingers, `_x` out through the back of a left hand, `_z` along the thumb.
    const into = _digit.copy(held.into).applyQuaternion(_turnBack);
    _goal.copy(held.at);
    this.inside(_goal);
    if (held.hold === 'ledge' || held.hold === 'rail') {
      // Laid over the top, turned in as a hand comes from its shoulder.
      _y.copy(into).multiplyScalar(-1);
      _y.x += across * 0.26;
      _y.y = 0.12;
      _y.normalize();
      _x.copy(AXIS_Y).multiplyScalar(across);
    } else if (held.hold === 'bar') {
      // Taken with the thumb up and the palm to it.
      _along.copy(held.along).applyQuaternion(_turnBack);
      _y.copy(into).addScaledVector(_along, -into.dot(_along)).normalize().multiplyScalar(-1);
      _x.crossVectors(_y, _along);
    } else {
      // Flat against it, fingers up and a little out.
      _y.copy(AXIS_Y).multiplyScalar(-1).addScaledVector(into, -0.3).normalize();
      _x.copy(into).multiplyScalar(-across);
    }
    _z.crossVectors(_x, _y).normalize();
    _x.crossVectors(_y, _z).normalize();
    _goalTurn.setFromRotationMatrix(_basis.makeBasis(_x, _y, _z));
    // From the palm back to the wrist, and clear of the surface by a glove.
    if (held.hold === 'bar') _goal.addScaledVector(_y, 0.084).addScaledVector(_x, across * 0.034);
    else if (held.hold === 'rail')
      _goal.addScaledVector(_y, 0.088).addScaledVector(_x, across * 0.043);
    else if (held.hold === 'ledge')
      _goal.addScaledVector(_y, 0.066).addScaledVector(_x, across * 0.0265);
    else {
      _goal.addScaledVector(_y, 0.076).addScaledVector(into, -0.03);
      // Short of it until the player uses it.
      _goal.addScaledVector(into, -0.045 * (1 - min(1, this.press * 1.6)));
    }
  }

  private goTo(
    held: HandTarget,
    across: number,
    wrist: THREE.Vector3,
    turn: THREE.Quaternion
  ): void {
    const go = this.reach * this.reach * (3 - 2 * this.reach);
    this.place(held, across);
    turn.slerp(_goalTurn, go);
    wrist.lerp(_goal, go);
    // Up and over, not straight through whatever is between.
    wrist.y += 0.07 * sin(PI * go);
    // Open on the way, and closed only when it is there.
    const shut = smoothstep(this.reach, 0.72, 0.97);
    mixGrip(_grip, GRIPS.open, smoothstep(this.reach, 0, 0.5) * (1 - shut));
    mixGrip(_grip, GRIPS[held.hold], shut);
  }

  /** Tells the shade where the palm lies on a level top. */
  private shadeUnder(held: HandTarget, hand: THREE.Bone): void {
    const { palm, mesh } = this;
    _v.set(0, -0.085, 0).applyQuaternion(hand.quaternion).add(hand.position);
    mesh.localToWorld(_v);
    _y.set(0, -1, 0).applyQuaternion(hand.quaternion).applyQuaternion(mesh.quaternion);
    const level = hypot(_y.x, _y.z) || 1;
    palm.x = _v.x;
    palm.y = held.at.y;
    palm.z = _v.z;
    palm.sin = _y.x / level;
    palm.cos = _y.z / level;
    // Only once it has come down: on its way the hand is still in front of the barrier.
    palm.on = smoothstep(this.reach, 0.94, 0.995);
  }

  /** Each finger's own three joints, and the thumb's, following `_grip`. */
  private fingers(side: 0 | 1, across: number, now: WalkerNow): void {
    const { bones } = this;
    const hand = bones[boneOf('hand', side)];
    const grip = this.grips[side];
    const at = this.fresh || now.cut;
    for (let i = 0; i < GRIP_SIZE; i += 1) {
      const quick = i < 12 ? FOLLOWS[(i / 3) | 0] : 12;
      grip[i] += (_grip[i] - grip[i]) * (at ? 1 : 1 - exp(-quick * now.dt));
    }
    const [spread, opposed] = [grip[12], grip[13]];
    for (let digit = 0; digit < DIGITS.length; digit += 1) {
      const joint = digit % 3;
      const bone = bones[digitBone(digit, side)];
      const parent = joint ? bones[digitBone(digit - 1, side)] : hand;
      const [x, y, z] = DIGITS[digit];
      const [px, py, pz] = joint ? DIGITS[digit - 1] : JOINTS.hand;
      _digit.set(across * (x - px), y - py, z - pz);
      bone.position.copy(_digit.applyQuaternion(parent.quaternion)).add(parent.position);
      bone.quaternion.copy(parent.quaternion);
      if (digit < 3) {
        // The thumb comes round to face the palm, then bends toward it.
        if (joint === 0) bone.quaternion.multiply(_q.setFromAxisAngle(AXIS_Y, -across * opposed));
        _bend.set(0.42, 0, -0.9 * across);
        bone.quaternion.multiply(_q.setFromAxisAngle(_bend, grip[14 + joint]));
        continue;
      }
      const finger = (digit / 3 - 1) | 0;
      bone.quaternion.multiply(_q.setFromAxisAngle(AXIS_Z, -across * grip[finger * 3 + joint]));
      if (joint === 0)
        bone.quaternion.multiply(_q.setFromAxisAngle(AXIS_X, -spread * (1 - finger * 0.68)));
    }
  }

  /** Two bones from `a` to `b`, bending toward `pole`. */
  private limb(
    a: THREE.Vector3,
    b: THREE.Vector3,
    first: number,
    second: number,
    pole: THREE.Vector3,
    side: 0 | 1,
    upperName: 'thigh' | 'upper',
    lowerName: 'shin' | 'fore'
  ): void {
    const along = _y.subVectors(b, a);
    const long = clamp(along.length(), abs(first - second) + 0.02, first + second - 0.001);
    along.normalize();
    const near = (first * first - second * second + long * long) / (2 * long);
    const out = sqrt(max(0, first * first - near * near));
    _z.copy(pole).addScaledVector(along, -pole.dot(along)).normalize();
    const joint = _joint.copy(a).addScaledVector(along, near).addScaledVector(_z, out);
    const upper = this.bones[boneOf(upperName, side)];
    const lower = this.bones[boneOf(lowerName, side)];
    // A knee's front is toward its pole, an elbow's away from it.
    const front = upperName === 'thigh' ? 1 : -1;
    upper.position.copy(a);
    this.aim(upper.quaternion, a, joint, front);
    lower.position.copy(joint);
    this.aim(lower.quaternion, joint, b, front);
  }

  /** Points a bone that hangs down at rest from `from` to `to`; `_z` holds the bend's plane. */
  private aim(turn: THREE.Quaternion, from: THREE.Vector3, to: THREE.Vector3, front: number): void {
    const up = _y.subVectors(from, to).normalize();
    _v.copy(_z).multiplyScalar(front);
    _v.addScaledVector(up, -_v.dot(up)).normalize();
    _x.crossVectors(up, _v);
    turn.setFromRotationMatrix(_basis.makeBasis(_x, up, _v));
  }
}
