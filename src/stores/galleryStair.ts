/**
 * Climbing the spiral stair at the gallery's west end (art report B20).
 *
 * There is no key for it: walk in at the foot and the stair takes over the
 * height, walk off the top and the deck has you. Everybody on it is `upstairs`
 * as far as the lift and the controllers are concerned, so the three of them
 * need to know nothing new; `walkGallery` asks here first (`gallerySteps`).
 *
 * The lift stays the step-free way (D-058) and must be waiting on whichever
 * floor the visitor ends up on, or its prompt would never return: with nobody
 * in it and its doors shut, the car comes to them.
 *
 * It runs on the walk's own clock. Like all walking it does not stop with P.
 */
import { Vector3, type Camera } from 'three';
import { GALLERY_DECK_TOP, gallerySteps } from '../constants/galleryLayout';
import { STAIR, STAIR_LANDING } from '../constants/oldMillLayout';
import { FIRST_PERSON_EYE_HEIGHT } from '../utils/cameraNavigation';
import { galleryLift } from './galleryLift';
import { SEATED_EYE } from './wheelchairMode';

/** Where the deck's own rules begin again (`clearGallery`). */
const DECK_EDGE = -20.84;
const GATE = {
  near: STAIR.z - 0.34,
  far: STAIR_LANDING.minZ + 0.32,
} as const;
/** The part of a tread a body can use, measured from the middle of the column. */
const INNER = 0.42;
const OUTER = 0.74;
/** On stairs the feet cover less floor than on the flat. */
const PACE = 0.55;
/** Treads before the first at which the hall floor takes over again. */
const OFF = -1.6;
/** Treads past the last at which the landing does. */
const ON_LANDING = STAIR.treads + 0.5;
const CAR_SPEED = 1.8;
const UP = new Vector3(0, 1, 0);

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** Height of the feet `tread` treads up from the front of the first one. */
export const stairFeet = (tread: number) => clamp(tread + 0.5, 0, STAIR.risers) * STAIR.rise;

type Walker = { x: number; z: number };
interface Place {
  x: number;
  z: number;
  tread: number;
}

class GalleryStair {
  installed = false;
  reduced = false;
  /** On the treads or on the iron landing. */
  climbing = false;
  /** Somebody was just put on a floor: for the desktop controller, which keeps its own height. */
  setDown = false;
  /** Treads up from the front edge of the first, without wrapping. */
  tread = 0;
  private radius = OUTER;
  private turn = 0;
  private wasX = NaN;
  private chair = false;
  /** The visitor's own position. Route-finding tries steps too, and must not climb. */
  private body: Walker | null = null;
  private kept: Place | null = null;

  install() {
    this.installed = true;
    gallerySteps.take = (p, dx, dz) => this.take(p, dx, dz);
    gallerySteps.stands = (x, z) => this.stands(x, z);
  }
  /** The stair is going away, and nobody may be left standing on air. */
  remove() {
    this.installed = false;
    gallerySteps.take = gallerySteps.stands = null;
    if (this.climbing) {
      this.climbing = false;
      galleryLift.reset();
    }
    this.kept = this.body = null;
    this.wasX = NaN;
  }

  /** The spot somebody left the walk from, so that V puts them back on the same tread. */
  private stands(x: number, z: number) {
    const { kept } = this;
    return !!kept && Math.hypot(x - kept.x, z - kept.z) < 0.05;
  }

  private note(p: Walker) {
    const kept = (this.kept ??= { x: 0, z: 0, tread: 0 });
    kept.x = p.x;
    kept.z = p.z;
    kept.tread = this.tread;
  }

  private climb(x: number, z: number, whole: number) {
    const dx = x - STAIR.x,
      dz = z - STAIR.z;
    // Clockwise from north as seen from above, which is the way up.
    const round = Math.atan2(dx, -dz);
    this.tread = whole + round / STAIR.step;
    this.radius = Math.hypot(dx, dz);
    this.climbing = true;
  }

  private get level() {
    return clamp(this.tread, 0, STAIR.treads);
  }

  /** One short step of somebody upstairs. True when the stair has dealt with it. */
  private take(p: Walker, dx: number, dz: number): boolean {
    if (!this.installed || p !== this.body || !galleryLift.upstairs) return false;
    if (!this.climbing) {
      if (
        this.chair ||
        dx >= 0 ||
        p.x + dx >= DECK_EDGE ||
        p.x < DECK_EDGE - 0.02 ||
        p.z > GATE.near + 0.12 ||
        p.z < GATE.far - 0.12
      )
        return false;
      this.climbing = true;
      this.tread = STAIR.risers;
    }
    if (this.tread >= ON_LANDING) this.onLanding(p, dx, dz);
    else this.onTreads(p, dx, dz);
    // V can come before the next `update`, and a frame's step may be longer than `stands` allows.
    if (this.climbing) this.note(p);
    return true;
  }

  private onLanding(p: Walker, dx: number, dz: number) {
    p.x += dx;
    // Straighten up between the posts instead of catching on them.
    const z = clamp(p.z + dz, GATE.far, GATE.near);
    const slack = Math.abs(dx) + Math.abs(dz);
    p.z = Math.abs(p.z - z) > slack ? p.z + Math.sign(z - p.z) * slack : z;
    if (p.x >= DECK_EDGE) {
      this.climbing = false;
      this.kept = null;
    } else if (p.x <= STAIR.x + 0.06) this.climb(p.x, p.z, STAIR.treads);
  }

  private onTreads(p: Walker, dx: number, dz: number) {
    const angle = STAIR.start + this.tread * STAIR.step;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const along = (dz * c - dx * s) * PACE,
      out = (dx * c + dz * s) * PACE;
    const step = along / this.radius / STAIR.step;
    const before = this.level;
    this.tread += step;
    // The view goes round with the treads: three whole turns, so that somebody
    // who set off facing the stair arrives facing the deck.
    this.turn -= (this.level - before) * STAIR.step;
    // The foot of the stair opens out on to the floor; the treads do not.
    const foot = clamp(this.tread / OFF, 0, 1);
    const inner = INNER + 0.26 * foot,
      outer = OUTER + 0.4 * foot;
    const reach = (Math.abs(along) + Math.abs(out)) * 0.9;
    const wanted = this.radius + out;
    this.radius =
      wanted > outer
        ? Math.max(outer, Math.min(wanted, this.radius) - reach)
        : wanted < inner
          ? Math.min(inner, Math.max(wanted, this.radius) + reach)
          : wanted;
    const a = STAIR.start + this.tread * STAIR.step;
    p.x = STAIR.x + this.radius * Math.cos(a);
    p.z = STAIR.z + this.radius * Math.sin(a);
    if (step < 0 && this.tread < OFF) {
      this.climbing = false;
      this.kept = null;
      this.wasX = p.x;
      galleryLift.upstairs = false;
    }
  }

  /** Somebody walking east into the open quarter at the foot is on their way up. */
  private entering(x: number, z: number) {
    const dx = x - STAIR.x,
      dz = z - STAIR.z;
    return x > this.wasX + 1e-4 && dx > -0.42 && dx < 0.3 && dz > -1.2 && dz < -0.33;
  }

  /**
   * Once a frame, after or before the controller. `walking` is a person on foot
   * or wheels in first person; `carried` is anything else that has hold of them.
   */
  update(camera: Camera, delta: number, walking: boolean, carried: boolean, chair: boolean) {
    this.chair = chair;
    const p = (this.body = camera.position);
    if (!this.installed || !walking) {
      // `kept` waits for the next walk.
      this.climbing = this.setDown = false;
      this.body = null;
      this.wasX = NaN;
      return;
    }
    if (this.climbing && !galleryLift.upstairs) this.climbing = false;
    if (!this.climbing && this.kept) {
      const { x, z, tread } = this.kept;
      if (galleryLift.upstairs && this.stands(p.x, p.z)) {
        this.climbing = true;
        this.tread = tread;
        this.radius = Math.hypot(x - STAIR.x, z - STAIR.z);
      }
      this.kept = null;
    }
    const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
    if (this.climbing && chair) this.toNearestFloor(camera, eye);
    if (this.climbing) {
      p.y = eye + stairFeet(this.tread);
      if (this.turn && !this.reduced) camera.rotateOnWorldAxis(UP, this.turn);
      this.note(p);
    } else if (
      !galleryLift.upstairs &&
      !galleryLift.moving &&
      !carried &&
      !chair &&
      Math.abs(p.y - eye) < 0.12 &&
      this.entering(p.x, p.z)
    ) {
      this.climb(p.x, p.z, 0);
      galleryLift.upstairs = true;
    }
    this.turn = 0;
    this.wasX = p.x;
    this.callCar(delta);
  }

  /** Sitting down on the stair: a chair cannot be left there. */
  private toNearestFloor(camera: Camera, eye: number) {
    const up = this.tread > STAIR.treads / 2;
    this.climbing = false;
    this.setDown = true;
    this.kept = null;
    galleryLift.upstairs = up;
    if (up)
      camera.position.set(DECK_EDGE + 0.5, eye + GALLERY_DECK_TOP, (GATE.near + GATE.far) / 2);
    else camera.position.set(STAIR.x - 1.2, eye, STAIR.z - 1.1);
  }

  private callCar(delta: number) {
    if (galleryLift.moving) return;
    const up = galleryLift.upstairs && !(this.climbing && this.tread < STAIR.treads / 2);
    const want = up ? GALLERY_DECK_TOP : 0;
    const away = want - galleryLift.height;
    if (!away) return;
    const most = CAR_SPEED * clamp(delta, 0, 0.1);
    galleryLift.height =
      Math.abs(away) <= most ? want : galleryLift.height + Math.sign(away) * most;
  }
}

export const galleryStair = new GalleryStair();
