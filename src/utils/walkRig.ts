/**
 * THE WALKER'S WEIGHT (art entry H2), shared by the desktop and phone
 * controllers: a walk that starts and stops over about a quarter of a second,
 * comes to rest before a barrier instead of against it, and dips the eye a
 * little with each step.
 *
 * The controllers keep their own rules (pace, collisions, people, stairs).
 * This only shapes the step they ask for, and hands the player's body
 * (components/onFoot) what it needs to follow.
 *
 * `camera.position` is the player's body to a good dozen readers: the bus's
 * boarding test, the lift's landing, the stair, the saved place. So the dip is
 * on `y` alone, only ever down, at most `DEEPEST_DIP`, and `begin` takes it off
 * again before a frame's rules run.
 */
import { Vector3, type Camera } from 'three';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import { galleryLift } from '../stores/galleryLift';
import { route42 } from '../stores/route42Ride';
import { useStepRhythm } from '../stores/stepRhythm';
import { walkingCollides } from './firstPersonSpawn';
import { wantsStillness } from './personalSpace';
import { moveWalkingPosition } from './stepFreeNavigation';
import type { WalkingCompany } from './walkingCompany';

/** How sharply the pace follows what is asked: 97% there in 5.4 / this, seconds. */
const EASE = 21;
/** A run takes longer to stop. */
const EASE_AT_A_RUN = 14;
/** Nothing is walked up to faster than it would be reached in this long, seconds. */
const LOOK_AHEAD = 0.16;
/** The deepest the eye dips at a step, metres: walking, and hurrying. */
export const DEEPEST_DIP = 0.02;
const WALKING_DIP = 0.013;
/** A move longer than this in one frame is not a step (the bus, a spawn, a save). */
const JUMP_CUT = 0.7;

const { max, min, abs, sign, hypot, exp, cos, PI } = Math;

/** Metres from one footfall to the next at `speed` m/s: 0.71 at a walk, about 1.5 at a run. */
export const stepLength = (speed: number): number => 0.42 + 0.21 * min(speed, 6);

/** One eased quantity: critically damped, and exact for a frame of any length. */
class Eased {
  value = 0;
  rate = 0;
  /** Moves toward `target` for `dt`; returns how far the value itself carried. */
  toward(target: number, dt: number, sharp: number): number {
    const off = this.value - target;
    const push = this.rate + sharp * off;
    const fade = exp(-sharp * dt);
    const travelled =
      target * dt +
      (off / sharp) * (1 - fade) +
      (push / (sharp * sharp)) * (1 - fade * (1 + sharp * dt));
    this.value = target + (off + push * dt) * fade;
    this.rate = (this.rate - sharp * push * dt) * fade;
    if (target === 0 && abs(this.value) < 1e-3 && abs(this.rate) < 1e-2) this.stop();
    return travelled;
  }
  stop(at = 0): void {
    this.value = at;
    this.rate = 0;
  }
}

/** What the body and its footfalls are told once a frame. */
export interface WalkerNow {
  /** The eye without its dip. */
  eye: Vector3;
  /** From the eye to the soles. */
  eyeHeight: number;
  /** Ground speed the body really has, m/s, and its way. */
  vx: number;
  vz: number;
  speed: number;
  /** Steps taken: a foot lands at each whole number. */
  steps: number;
  /** On their feet or in their own chair, and neither in the air nor on a ladder. */
  grounded: boolean;
  climbing: boolean;
  /** Sitting in a forklift or on the bus: somebody else moves them, and draws them. */
  carried: boolean;
  chair: boolean;
  /** The frame's length, seconds. */
  dt: number;
  /** The body was put somewhere else: start afresh. */
  cut: boolean;
  segments: number;
}

export class WalkRig {
  readonly now: WalkerNow = {
    eye: new Vector3(),
    eyeHeight: 1.7,
    vx: 0,
    vz: 0,
    speed: 0,
    steps: 0,
    grounded: true,
    climbing: false,
    carried: false,
    chair: false,
    dt: 0,
    cut: true,
    segments: 64,
  };
  /** The player's body, once it is built: told right after the walk, in the same frame. */
  follow: ((camera: Camera, now: WalkerNow) => void) | null = null;
  /** Counts what the player has used, for the hand that does it. */
  used = 0;

  private readonly x = new Eased();
  private readonly z = new Eased();
  private readonly climb = new Eased();
  private readonly pace = new Eased();
  private dip = 0;
  private dippedTo = NaN;
  private eased = false;
  private climbed = false;
  private readonly from = new Vector3();
  private readonly askedX = { by: 0 };
  private readonly askedZ = { by: 0 };
  private askedY = 0;
  private strafe = 0;
  private forward = 0;
  private readonly probe = new Vector3();
  private readonly look = new Vector3();

  /** Before the frame's own rules: the eye where the body has it. */
  begin(camera: Camera): void {
    // A look inside opened in mid-step borrows the eye dipped, and gives it back dipped.
    // So the dip is kept until that very height is there again.
    if (camera.position.y === this.dippedTo) {
      camera.position.y += this.dip;
      this.dippedTo = NaN;
    }
    this.eased = this.climbed = false;
    this.now.cut = false;
    this.from.copy(camera.position);
  }

  /**
   * The step the player asked for this frame (`step`, metres), made into the
   * one they take. People and walls are felt a moment ahead, one direction at a
   * time, so a walk along a wall keeps its pace and a stop has no jolt in it.
   */
  ease(
    at: Vector3,
    step: Vector3,
    dt: number,
    segments: number,
    eye: number,
    chair: boolean,
    company: WalkingCompany
  ): void {
    if (dt <= 0) {
      step.set(0, 0, 0);
      return;
    }
    const { look, x, z } = this;
    this.eased = true;
    look.set((step.x / dt) * LOOK_AHEAD, 0, (step.z / dt) * LOOK_AHEAD);
    company.bend(at, look, dt);
    let wantX = look.x / LOOK_AHEAD;
    let wantZ = look.z / LOOK_AHEAD;
    // Ahead of where the body is going now, and of where it is asked to.
    const aheadX = this.ahead(wantX, x.value);
    const aheadZ = this.ahead(wantZ, z.value);
    let roomX = Infinity;
    let roomZ = Infinity;
    if (!this.clear(at, aheadX, aheadZ, segments, eye, chair)) {
      roomX = this.room(at, 'x', aheadX, segments, eye, chair) / LOOK_AHEAD;
      roomZ = this.room(at, 'z', aheadZ, segments, eye, chair) / LOOK_AHEAD;
      if (wantX * aheadX > 0) wantX = sign(wantX) * min(abs(wantX), roomX);
      if (wantZ * aheadZ > 0) wantZ = sign(wantZ) * min(abs(wantZ), roomZ);
    }
    const fast = min(1, max(0, (hypot(x.value, z.value) - 1.6) / 3));
    const sharp = EASE + (EASE_AT_A_RUN - EASE) * fast;
    if (abs(x.value) > roomX && x.value * aheadX > 0) x.stop(sign(x.value) * roomX);
    if (abs(z.value) > roomZ && z.value * aheadZ > 0) z.stop(sign(z.value) * roomZ);
    step.x = this.askedX.by = x.toward(wantX, dt, sharp);
    step.z = this.askedZ.by = z.toward(wantZ, dt, sharp);
    this.from.copy(at);
  }

  /** A ladder's rate, eased the same way. Returns metres for this frame. */
  easeClimb(rate: number, dt: number): number {
    this.climbed = true;
    return (this.askedY = this.climb.toward(rate, dt, EASE));
  }

  /**
   * On the gallery the lift's own store walks the body, at its own pace. It is
   * given a shorter frame while the pace builds, and the last way asked for
   * while the walk runs out.
   */
  walkUpstairs(camera: Camera, strafe: number, forward: number, hurry: boolean, dt: number): void {
    this.climbed = true;
    const asked = strafe !== 0 || forward !== 0;
    if (asked) {
      this.strafe = strafe;
      this.forward = forward;
    }
    if (dt <= 0) return;
    const share = this.climb.toward(asked ? 1 : 0, dt, EASE);
    if (share > 1e-6) galleryLift.walk(camera, this.strafe, this.forward, hurry, share);
  }

  /** After the frame's rules: how the body really moved, then the step's dip. */
  end(
    camera: Camera,
    delta: number,
    eyeHeight: number,
    chair: boolean,
    segments: number,
    grounded: boolean,
    climbing: boolean
  ): void {
    const { now, x, z, from, pace } = this;
    now.carried = route42.riding || !!useForkliftDriveStore.getState().drivenId;
    now.grounded = grounded || now.carried;
    now.climbing = climbing && !now.carried && !galleryLift.upstairs;
    const dt = min(max(delta, 0), 0.1);
    const { position } = camera;
    const movedX = position.x - from.x;
    const movedZ = position.z - from.z;
    if (this.eased && dt > 0) {
      // Stopped by something the look ahead did not see: the weight stops, too.
      if (abs(movedX) < abs(this.askedX.by) - 1e-4) x.stop(movedX / dt);
      if (abs(movedZ) < abs(this.askedZ.by) - 1e-4) z.stop(movedZ / dt);
    } else {
      x.stop();
      z.stop();
    }
    if (!this.climbed) this.climb.stop();
    else if (climbing && abs(position.y - from.y) < abs(this.askedY) - 1e-4) this.climb.stop();
    const moved = hypot(position.x - now.eye.x, position.z - now.eye.z);
    now.cut =
      moved > JUMP_CUT ||
      abs(position.y - now.eye.y) > JUMP_CUT ||
      now.chair !== chair ||
      now.eyeHeight !== eyeHeight;
    if (now.cut || dt <= 0) {
      now.vx = now.vz = now.speed = 0;
      pace.stop();
    } else {
      now.vx = (position.x - now.eye.x) / dt;
      now.vz = (position.z - now.eye.z) / dt;
      now.speed = moved / dt;
      // From a standstill the next foot lifts at once: the eye is not dipping yet.
      if (pace.value < 0.05 && now.speed > 0) now.steps = Math.floor(now.steps) + 0.24;
      now.steps += moved / stepLength(now.speed);
    }
    now.eye.copy(position);
    now.eyeHeight = eyeHeight;
    now.chair = chair;
    now.segments = segments;
    now.dt = dt;
    // The dip grows and fades with the pace, so a stop in mid-step has no jerk.
    if (dt > 0) pace.toward(now.speed, dt, 12);
    const { steps } = now;
    if (
      !now.carried &&
      !galleryLift.moving &&
      now.grounded &&
      !now.climbing &&
      !chair &&
      pace.value > 0.02 &&
      useStepRhythm.getState().on &&
      !wantsStillness()
    ) {
      const walk = min(1, max(0, pace.value) / 1.4);
      const deep =
        WALKING_DIP + (DEEPEST_DIP - WALKING_DIP) * min(1, max(0, pace.value - 1.4) / 1.3);
      // Lowest as the foot lands, highest as the body passes over it.
      this.dip = deep * walk * walk * (3 - 2 * walk) * (0.5 + 0.5 * cos(2 * PI * steps));
      position.y -= this.dip;
      this.dippedTo = position.y;
    }
    this.follow?.(camera, now);
  }

  /** The keys are taken away (a card opens, the page loses the keyboard): stand still. */
  halt(): void {
    this.x.stop();
    this.z.stop();
    this.climb.stop();
  }

  /** The walk is over, or the player sits down: leave the eye where the body has it. */
  release(camera: Camera): void {
    this.begin(camera);
    this.halt();
    this.pace.stop();
  }

  private ahead(want: number, has: number): number {
    const way = abs(has) > 0.05 ? sign(has) : sign(want);
    return way * (max(abs(has), want * way) * LOOK_AHEAD + 0.02);
  }

  private clear(
    at: Vector3,
    dx: number,
    dz: number,
    segments: number,
    eye: number,
    chair: boolean
  ): boolean {
    const to = this.go(this.probe.copy(at), dx, dz, segments, eye, chair);
    return abs(to.x - at.x - dx) < 1e-6 && abs(to.z - at.z - dz) < 1e-6;
  }

  /** How far the body could go along one axis, to a couple of millimetres. */
  private room(
    at: Vector3,
    axis: 'x' | 'z',
    by: number,
    segments: number,
    eye: number,
    chair: boolean
  ): number {
    const to = this.probe.copy(at);
    const step = (length: number) =>
      this.go(to, axis === 'x' ? length : 0, axis === 'z' ? length : 0, segments, eye, chair);
    step(by);
    if (abs(to[axis] - at[axis] - by) < 1e-6) return Infinity;
    for (let length = 0.06; length > 0.0015; length /= 2) step(sign(by) * length);
    return abs(to[axis] - at[axis]);
  }

  private go(
    from: Vector3,
    dx: number,
    dz: number,
    segments: number,
    eye: number,
    chair: boolean
  ): Vector3 {
    moveWalkingPosition(
      from,
      dx,
      dz,
      segments,
      true,
      eye,
      walkingCollides,
      chair ? 1.48 : 1.8,
      chair
    );
    return from;
  }
}
