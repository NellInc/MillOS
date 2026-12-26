/**
 * ROOM BETWEEN PEOPLE (A20).
 *
 * The player used to walk through a colleague's face, and a colleague on their
 * round walked through the player's. Now the player stops at arm's length and
 * slides round, and steps aside for somebody who is walking at them.
 *
 * Three rules, in this order each frame:
 * 1. `makeWay`: whoever stands too close, or is about to, is given room. The
 *    player drifts aside; the plant's people never change their day for them.
 * 2. `bend`: the step the player asked for loses whatever part of it would
 *    bring them closer than that. What is left slides past.
 * 3. Pressing on leads round them; where there is no way round, a second and a
 *    bit of it squeezes past, so that nobody in a doorway can shut a player in.
 *
 * Walls, stairs and water stay the walker's own business: every drift goes
 * through the mover it is handed. Positions only: nothing here says anything
 * about a person. Allocates nothing per frame.
 *
 * Working if a colleague at arm's length is seen whole and a player beside one
 * can always walk away (personalSpace.test.ts).
 */
import type { Object3D } from 'three';
import { artOn } from '../runtime/artSwitches';
import {
  selectInAppReducedMotion,
  useMotionPreferenceStore,
} from '../stores/motionPreferenceStore';

/** Metres from the player's eye to a standing person's middle. */
export const ROOM = 0.7;
/** To somebody sitting: at a table a chair's length is close enough. */
export const SEATED_ROOM = 0.55;
/** Added for a wheelchair, a frame or a cane, theirs or the player's. */
export const AID_ROOM = 0.15;
/** What squeezing past leaves of the room: shoulder to shoulder. */
export const SQUEEZE = 0.55;
/** Seconds of walking straight at somebody before the player is led round them. */
const ROUND_AFTER = 0.35;
/** Seconds of getting nowhere before the squeeze starts, and seconds it takes. */
const SQUEEZE_AFTER = 1.2;
const SQUEEZE_TAKES = 0.8;
/** The fastest a player is drifted aside, metres a second. */
const DRIFT = 2.2;
/** How far ahead of somebody walking the player starts to step aside, seconds. */
const NOTICE = 1.1;
/** Slower than this a person is standing, metres a second. */
const WALKING = 0.25;
const LOOK_FOR = 4;
const MOST = 12;
/** A person on the gallery is not beside somebody under it. */
const SAME_FLOOR = 1.2;

interface Near {
  x: number;
  z: number;
  /** How they are really moving, metres a second. */
  vx: number;
  vz: number;
  room: number;
}
interface Seen {
  x: number;
  z: number;
  vx: number;
  vz: number;
  frame: number;
}
export interface Step {
  x: number;
  z: number;
}

const PEOPLE = [
  'world-personnel',
  'front-yard-work',
  ...(artOn('C10') ? (['market-keepers'] as const) : []),
  ...(artOn('D19') ? (['feed-tanker-crew'] as const) : []),
  ...(artOn('C16') ? (['mill-welcome'] as const) : []),
  ...(artOn('C9') ? (['shift-change'] as const) : []),
  ...(artOn('endLife') ? (['village-people', 'station-people'] as const) : []),
];

export class PersonalSpace {
  private readonly near: Near[] = Array.from({ length: MOST }, () => ({
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    room: ROOM,
  }));
  private count = 0;
  private frame = 0;
  private readonly seen = new WeakMap<Object3D, Seen>();
  private readonly groups: (Object3D | null)[] = PEOPLE.map(() => null);
  private readonly lookAgain = PEOPLE.map(() => 0);
  /** Seconds the player has been pressing on against somebody. */
  private pressed = 0;
  /** Seconds of it without getting anywhere. */
  private stuck = 0;
  /** Seconds since anybody was last in the way: shuffling is not getting past. */
  private loose = 0;
  /** Which way round they are going: 1 or -1, 0 when not. */
  private round = 0;
  /** Where the pressing began, to tell getting somewhere from shuffling. */
  private fromX = 0;
  private fromZ = 0;
  /** 1 is arm's length; `SQUEEZE` is shoulder to shoulder. */
  private share = 1;
  private readonly drift: Step = { x: 0, z: 0 };
  /** Which side of a walker the player is passing on, held until they are past. */
  private side = 0;

  /** Who is near the player this frame, and how each of them is moving. */
  gather(
    scene: Object3D | undefined,
    x: number,
    z: number,
    feet: number,
    chair: boolean,
    dt: number
  ) {
    this.frame += 1;
    this.count = 0;
    if (!scene) return;
    for (let g = 0; g < PEOPLE.length; g += 1) {
      // A missed lookup walks the whole scene, so it is asked for rarely.
      if (!this.groups[g]?.parent) {
        this.groups[g] = null;
        if (g === 1 && !artOn('D7')) continue;
        if (this.lookAgain[g]-- > 0) continue;
        this.lookAgain[g] = 120;
        this.groups[g] = scene.getObjectByName(PEOPLE[g]) ?? null;
      }
      const group = this.groups[g];
      if (!group?.visible) continue;
      for (const person of group.children) {
        // In the yard's group people stand among trailers and pallets.
        if (g === 1 && person.name !== 'yard-person') continue;
        if (!person.visible || person.userData.aboard) continue;
        const p = person.position;
        if (Math.abs(p.x - x) > LOOK_FOR || Math.abs(p.z - z) > LOOK_FOR) continue;
        if (Math.abs(p.y - feet) > SAME_FLOOR || this.count >= MOST) continue;
        let seen = this.seen.get(person);
        if (!seen) this.seen.set(person, (seen = { x: p.x, z: p.z, vx: 0, vz: 0, frame: -1 }));
        // Measured, not asked: a paused plant's people are standing still.
        const follows = seen.frame === this.frame - 1 && dt > 1e-4;
        const blend = follows ? Math.min(1, dt * 12) : 1;
        seen.vx += ((follows ? (p.x - seen.x) / dt : 0) - seen.vx) * blend;
        seen.vz += ((follows ? (p.z - seen.z) / dt : 0) - seen.vz) * blend;
        seen.x = p.x;
        seen.z = p.z;
        seen.frame = this.frame;
        const slot = this.near[this.count++];
        slot.x = p.x;
        slot.z = p.z;
        slot.vx = seen.vx;
        slot.vz = seen.vz;
        slot.room =
          (person.userData.seated === true ? SEATED_ROOM : ROOM) +
          (person.userData.mobility ? AID_ROOM : 0) +
          (chair ? AID_ROOM : 0);
      }
    }
  }

  /** Take out of `step` whatever would bring the player inside somebody's room. */
  bend(x: number, z: number, step: Step, dt: number): void {
    const wanted = Math.hypot(step.x, step.z);
    if (wanted < 1e-6) {
      this.pressed = this.stuck = this.round = 0;
      this.relax(x, z, dt);
      return;
    }
    const askedX = step.x;
    const askedZ = step.z;
    const inTheWay = this.keepOut(x, z, step, wanted);
    if (inTheWay && Math.hypot(step.x, step.z) < wanted * 0.4) {
      if (this.pressed === 0 || Math.hypot(x - this.fromX, z - this.fromZ) > 0.35) {
        this.fromX = x;
        this.fromZ = z;
        this.stuck = 0;
      }
      this.pressed += dt;
      // Half of the wait on one side of them, half on the other.
      const before = this.stuck;
      this.stuck += dt;
      if (before < SQUEEZE_AFTER / 2 && this.stuck >= SQUEEZE_AFTER / 2) this.round = -this.round;
      if (this.pressed > ROUND_AFTER) {
        // Walked straight up to and still walking: they mean to go round.
        const nx = x - inTheWay.x;
        const nz = z - inTheWay.z;
        const d = Math.hypot(nx, nz) || 1;
        if (this.round === 0) this.round = askedZ * nx - askedX * nz < -1e-4 * wanted ? -1 : 1;
        step.x += (-nz / d) * -this.round * wanted * 0.7;
        step.z += (nx / d) * -this.round * wanted * 0.7;
        this.keepOut(x, z, step, wanted);
      }
      this.loose = 0;
    } else if ((this.loose += dt) > 0.3) this.pressed = this.stuck = this.round = 0;
    // No way round: shoulder to shoulder, then.
    if (this.stuck > SQUEEZE_AFTER)
      this.share = Math.max(SQUEEZE, this.share - ((1 - SQUEEZE) * dt) / SQUEEZE_TAKES);
    else this.relax(x, z, dt);
  }

  /** Two rounds, so that sliding off one person does not end in the next. */
  private keepOut(x: number, z: number, step: Step, wanted: number): Near | null {
    let inTheWay: Near | null = null;
    for (let round = 0; round < 2; round += 1)
      for (let i = 0; i < this.count; i += 1) {
        const person = this.near[i];
        const dx = x - person.x;
        const dz = z - person.z;
        const d = Math.hypot(dx, dz);
        if (d < 1e-4) continue;
        const nx = dx / d;
        const nz = dz / d;
        const inward = -(step.x * nx + step.z * nz);
        const allowed = Math.max(0, d - person.room * this.share);
        if (inward <= allowed) continue;
        inTheWay = person;
        step.x += nx * (inward - allowed);
        step.z += nz * (inward - allowed);
      }
    const left = Math.hypot(step.x, step.z);
    if (left > wanted) {
      step.x *= wanted / left;
      step.z *= wanted / left;
    }
    return inTheWay;
  }

  private relax(x: number, z: number, dt: number): void {
    if (this.share < 1 && this.clear(x, z))
      this.share = Math.min(1, this.share + ((1 - SQUEEZE) * dt) / SQUEEZE_TAKES);
  }

  /** Nobody within their whole room: the squeeze is over. */
  private clear(x: number, z: number): boolean {
    for (let i = 0; i < this.count; i += 1)
      if (Math.hypot(x - this.near[i].x, z - this.near[i].z) < this.near[i].room) return false;
    return true;
  }

  /**
   * Step out of the way. `move` is the walker's own mover, so that walls hold.
   * Returns whether the player moved.
   */
  makeWay(
    at: { readonly x: number; readonly z: number },
    dt: number,
    still: boolean,
    move: (dx: number, dz: number) => void
  ): boolean {
    if (!(dt > 0)) return false;
    let wantX = 0;
    let wantZ = 0;
    let passing = false;
    let nearest = Infinity;
    for (let i = 0; i < this.count; i += 1) {
      const person = this.near[i];
      const room = person.room * this.share;
      const dx = at.x - person.x;
      const dz = at.z - person.z;
      const d = Math.hypot(dx, dz);
      nearest = Math.min(nearest, d / room);
      const pace = Math.hypot(person.vx, person.vz);
      if (pace > WALKING) {
        const ux = person.vx / pace;
        const uz = person.vz / pace;
        const ahead = dx * ux + dz * uz;
        // Positive to the walker's left; the player keeps the side they are on.
        const across = dx * uz - dz * ux;
        if (ahead > -0.1 && ahead < room + pace * NOTICE && Math.abs(across) < room) {
          passing = true;
          if (this.side === 0) this.side = across < 0 ? -1 : 1;
          const speed = Math.min(
            DRIFT,
            (room + 0.04 - across * this.side) / Math.max(0.12, (ahead - room * 0.5) / pace)
          );
          wantX += uz * this.side * speed;
          wantZ += -ux * this.side * speed;
          continue;
        }
      }
      if (d >= room) continue;
      // Standing: straight back out of their room, slowing as it is reached.
      const speed = Math.min(DRIFT, (room - d) * 5 + 0.05);
      wantX += (d > 1e-4 ? dx / d : 1) * speed;
      wantZ += (d > 1e-4 ? dz / d : 0) * speed;
    }
    if (!passing) this.side = 0;
    if (still) {
      // Reduced motion: no drifting. One short step, and only when somebody is
      // about to walk through the view.
      this.drift.x = 0;
      this.drift.z = 0;
      const pace = Math.hypot(wantX, wantZ);
      if (nearest > 0.75 || pace < 1e-6) return false;
      return this.shift(at, (wantX / pace) * 0.4, (wantZ / pace) * 0.4, move);
    }
    const blend = Math.min(1, dt * 9);
    this.drift.x += (wantX - this.drift.x) * blend;
    this.drift.z += (wantZ - this.drift.z) * blend;
    const pace = Math.hypot(this.drift.x, this.drift.z);
    if (pace < 0.02) return false;
    const most = Math.min(1, DRIFT / pace) * dt;
    return this.shift(at, this.drift.x * most, this.drift.z * most, move);
  }

  private shift(
    at: { readonly x: number; readonly z: number },
    dx: number,
    dz: number,
    move: (dx: number, dz: number) => void
  ): boolean {
    const x = at.x;
    const z = at.z;
    move(dx, dz);
    // A wall on that side: pass on the other from the next frame.
    if (Math.hypot(at.x - x, at.z - z) < Math.hypot(dx, dz) * 0.3 && this.side !== 0) {
      this.side = -this.side;
      this.drift.x = 0;
      this.drift.z = 0;
    }
    return at.x !== x || at.z !== z;
  }
}

const query =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
/** Whether the player has asked for less motion, on this device or in Settings. */
export const wantsStillness = (): boolean =>
  !!query?.matches || selectInAppReducedMotion(useMotionPreferenceStore.getState());
