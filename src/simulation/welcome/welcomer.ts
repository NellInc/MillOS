/**
 * SOMEBODY WHO SHOWS YOU IN (art entry C16): what the welcomer does, second by
 * second, and nothing about how it is drawn.
 *
 * They wait on the path outside the gate. When a newcomer comes on foot they
 * wave, point the way and walk ahead, stopping when the newcomer stops and
 * hurrying a little when they are followed closely. They hold the front door,
 * show the first mill, and go back to their own place by the door. A newcomer
 * who goes their own way is waited for a while and then let go: nothing is
 * asked of anybody, and nothing about them is kept but that they have met.
 *
 * Real seconds, not the plant's: they walk with the player. No clock is read
 * and no chance is drawn here, so the same steps give the same walk.
 */
import { turnBetween, type WalkState } from '../footsteps';
import { WALK_STYLES, type WalkStyle } from '../walkStyles';
import { LineWalker } from './lineWalker';
import {
  DOORWAY,
  FIRST_MILL,
  HOME,
  HOME_YAW,
  LINES,
  MILL_STAND,
  WAIT,
  placeOnLine,
  yawTo,
  type OnLine,
  type Spot,
} from './welcomeWay';

/** Long, upright and unhurried: somebody tall who knows the way. */
export const WELCOMER_WALK: WalkStyle = { ...WALK_STYLES.stroll, step: 0.75, lead: 1 };

export type Stage =
  | 'waiting' // at the gate, for somebody new
  | 'leading' // on the way, or standing on it until they come
  | 'door' // holding it
  | 'mill' // showing it
  | 'leaving' // on the way back
  | 'home'; // at their own place: a nod, and a hand up
export type Gesture = 'none' | 'wave' | 'way' | 'door' | 'mill' | 'hello';
/** What stands in their next steps. */
type Held = boolean | 'forklift';
/** Seconds each lasts; the door is held for as long as it takes. */
export const GESTURE_SECONDS: Readonly<Record<Gesture, number>> = {
  none: Infinity,
  wave: 2.9,
  way: 2.5,
  door: Infinity,
  mill: 4.6,
  hello: 2.1,
};

export interface Visitor {
  /** On foot or on wheels in the world, not looking on from above or driving. */
  active: boolean;
  x: number;
  z: number;
}

/** Metres a second: with somebody well behind, following, and close behind. */
const EASY = 1.3;
const BRISK = 1.75;
const QUICK = 2.15;
/** Metres of the way between them and the newcomer. */
const CLOSE = 3;
const FOLLOWED = 5;
const TOO_FAR = 8.5;
/** The newcomer's own pace, metres a second, under which they have stopped. */
const STANDS = 0.25;
/** Metres off the way at which somebody has gone to look at something else. */
const ASTRAY = 8;
const PATIENCE = 50;
/** Metres at which a wave is worth it, and a hello. */
const IN_SIGHT = 34;
const HELLO = 7.5;
/** Seconds away before they are greeted again. */
const AGAIN = 75;
/** Metres of the way after which somebody has been shown in, even if they leave it there. */
const SHOWN = 22;

export class Welcomer {
  stage: Stage;
  gesture: Gesture = 'none';
  /** Seconds into the gesture, and into standing here. */
  gestureAt = 0;
  stood = 0;
  /** Which way the gesture goes, a world yaw, and the side of them it started on. */
  private gestureYaw = 0;
  private gestureSide = 1;
  met: boolean;
  /** Set each step: the newcomer's distance, and whether they are looked at. */
  distance = Infinity;
  watching = false;
  readonly walker: LineWalker;
  private readonly on: OnLine = { metres: 0, aside: Infinity };
  private seenX = 0;
  private seenZ = 0;
  private known = false;
  /** The newcomer's pace, smoothed, and how fast they come along the way. */
  private pace = 0;
  private along = 0;
  private wasOn = 0;
  private stillFor = 0;
  private waited = 0;
  private since = 0;
  private apart = AGAIN;
  private heldUp = 0;
  /** They stopped for something in their way, not for the newcomer. */
  private yielded = false;
  /** Times they have pointed the way from where they stand now. */
  private beckoned = 0;
  private waves = 0;
  private still = false;
  leg: 'outside' | 'inside' = 'outside';

  constructor(met: boolean, ground: (x: number, z: number) => number) {
    this.met = met;
    this.walker = new LineWalker(WELCOMER_WALK, ground);
    this.stage = 'waiting';
    if (met) this.goHome();
    else this.goWait();
  }

  get state(): WalkState {
    return this.walker.state;
  }

  private goWait() {
    this.stage = 'waiting';
    this.waves = 0;
    this.leg = 'outside';
    this.walker.place(WAIT, yawTo(WAIT, [34.3, 100.4]));
    this.rest();
  }
  /** Their own place, put there while nobody sees. */
  goHome() {
    this.stage = 'home';
    this.walker.place(HOME, HOME_YAW);
    this.rest();
  }
  private rest() {
    this.gesture = 'none';
    this.gestureAt = this.stood = this.waited = this.heldUp = 0;
  }
  private show(gesture: Gesture, yaw = 0) {
    this.gesture = gesture;
    this.gestureAt = 0;
    this.gestureYaw = yaw;
    this.gestureSide = turnBetween(this.state.yaw, yaw) < 0 ? -1 : 1;
  }
  /** Radians from where they face to where they point, kept to one hand while they turn away. */
  get gestureTurn(): number {
    const turn = turnBetween(this.state.yaw, this.gestureYaw);
    const other = turn * this.gestureSide < 0 && Math.abs(turn) > 1.2;
    return other ? turn + this.gestureSide * Math.PI * 2 : turn;
  }
  private get here(): Spot {
    return [this.state.x, this.state.z];
  }
  private face(yaw: number, unless = 0.55) {
    if (!this.walker.walking && Math.abs(turnBetween(this.state.yaw, yaw)) > unless)
      this.walker.turn(yaw);
  }

  /** What the newcomer has been doing, from where they were a moment ago. */
  private watch(visitor: Visitor, dt: number) {
    if (!visitor.active) {
      this.known = false;
      this.distance = Infinity;
      this.pace = this.along = 0;
      return;
    }
    const line = LINES[this.leg];
    placeOnLine(line, visitor.x, visitor.z, this.on);
    const moved = Math.hypot(visitor.x - this.seenX, visitor.z - this.seenZ);
    // A first look, or somebody put down somewhere else.
    if (!this.known || moved > 3) {
      this.known = true;
      this.pace = this.along = 0;
    } else if (dt > 1e-4) {
      const blend = Math.min(1, dt * 6);
      this.pace += (moved / dt - this.pace) * blend;
      this.along += ((this.on.metres - this.wasOn) / dt - this.along) * blend;
    }
    this.seenX = visitor.x;
    this.seenZ = visitor.z;
    this.wasOn = this.on.metres;
    this.stillFor = this.pace < STANDS ? this.stillFor + dt : 0;
    this.distance = Math.hypot(visitor.x - this.state.x, visitor.z - this.state.z);
  }

  /**
   * One step. `held`: a colleague is in their way, or a 'forklift', which they never try to pass.
   * `unseen`: nobody could see them now, nor see them gone. `still`: less motion.
   */
  step(dt: number, visitor: Visitor, held: Held = false, unseen = false, still = false): WalkState {
    this.watch(visitor, dt);
    this.still = still;
    this.gestureAt += dt;
    if (this.gestureAt > GESTURE_SECONDS[this.gesture]) this.show('none');
    this.stood = this.walker.walking ? 0 : this.stood + dt;
    this.since += dt;
    const { active } = visitor;
    const there: Spot = [visitor.x, visitor.z];
    this.watching = active && this.distance < 14;

    if (this.stage === 'waiting') this.wait(active, there, unseen);
    else if (this.stage === 'leading') this.lead(dt, active, there, held, unseen);
    else if (this.stage === 'door') this.door(dt, active, there, unseen);
    else if (this.stage === 'mill') this.mill(active, there);
    else if (this.stage === 'leaving') this.leave(held, unseen);
    else this.home(dt, active, there);

    if (still && this.walker.walking) this.walker.finish();
    return this.walker.step(dt);
  }

  private wait(active: boolean, there: Spot, unseen: boolean) {
    if (!active) return;
    // Somebody who found the first mill alone needs no showing.
    if (Math.hypot(there[0] - FIRST_MILL.x, there[1] - FIRST_MILL.z) < 5) this.met = true;
    if (this.met && unseen) return this.goHome();
    if (this.distance > IN_SIGHT || there[1] < DOORWAY.z + 3) return;
    this.face(yawTo(this.here, there));
    if (this.walker.walking) return;
    if (this.gesture === 'none' && this.stood > (this.waves % 2 ? 2.4 : this.waves ? 7 : 0.4)) {
      // A wave, then the way in; and both again for somebody who only looks.
      if (this.waves % 2) this.show('way', yawTo(this.here, [31.2, 82]));
      else this.show('wave', yawTo(this.here, there));
      this.waves++;
      this.stood = 0;
      return;
    }
    const waved = this.waves > 0 && (this.gesture !== 'wave' || this.gestureAt > 1.9);
    if (waved && (this.distance < 4 || (this.distance < 11 && this.pace > 0.6))) {
      this.stage = 'leading';
      this.show('way', yawTo(this.here, [31.2, 82]));
      this.waited = 0;
      // They point first, and go as the hand comes down.
      this.since = -1.5;
    }
  }

  private lead(dt: number, active: boolean, there: Spot, held: Held, unseen: boolean) {
    const { walker } = this;
    const line = LINES[this.leg];
    const gap = walker.metres - this.on.metres;
    const strayed = !active || this.on.aside > ASTRAY;
    this.heldUp = held ? this.heldUp + dt : 0;
    const wait = held === 'forklift' || (held && this.heldUp < 7);
    if (walker.travelling) {
      const lags = gap > TOO_FAR || (this.stillFor > 0.8 && gap > 2.2) || strayed;
      if (wait || (lags && this.since > 1)) {
        this.since = 0;
        this.yielded = wait;
        walker.stop(wait ? this.state.yaw : yawTo(this.here, there));
      } else if (this.since > 1.1) {
        this.since = 0;
        walker.hurry(gap < CLOSE ? QUICK : gap < FOLLOWED ? BRISK : EASY);
      }
      this.waited = 0;
      return;
    }
    if (walker.walking) return;
    if (walker.atEnd) {
      this.rest();
      this.stage = this.leg === 'outside' ? 'door' : 'mill';
      if (this.stage === 'door') this.show('door');
      return;
    }
    // Standing on the way, turned to whoever is coming.
    if (active) this.face(yawTo(this.here, there), 0.7);
    this.waited += dt;
    // Given up on only out of sight: whoever still looks can still be shown the way.
    if (unseen && (this.waited > PATIENCE || (this.waited > 9 && this.distance > 32)))
      return this.part(unseen);
    if (wait || strayed || this.since < 0.2) return;
    // The first step is theirs when it was they who stopped, and with somebody who
    // stays close behind and has been shown the way twice.
    const first = this.yielded || (this.beckoned > 1 && this.distance < 4.6);
    const comes = this.still ? gap < 4 : gap < TOO_FAR - 1.5 && (this.along > 0.35 || first);
    if (gap < 2.4 || comes) {
      if (this.gesture === 'way' && this.gestureAt < 1.5) return;
      this.setOut(first ? BRISK : gap < CLOSE ? QUICK : BRISK, first);
    } else if (this.gesture === 'none' && this.stood > 3 && this.distance < 16) {
      // This way, when you are ready.
      const next = Math.min(line.points.length - 1, this.pointAt(walker.metres) + 9);
      this.show('way', yawTo(this.here, line.points[next]));
      this.stood = -6;
      this.beckoned++;
    }
  }
  /** `first`: before the newcomer has moved, who gets a moment to follow. */
  private setOut(pace: number, first: boolean) {
    this.since = first ? -2.5 : 0;
    this.yielded = false;
    this.beckoned = this.waited = 0;
    this.walker.go(LINES[this.leg], pace, this.endYaw(), this.hop());
    if (this.gesture !== 'none') this.gestureAt = Math.max(this.gestureAt, 1.5);
  }
  /** With less motion they are next seen a few metres on, standing. */
  private hop() {
    return this.still ? this.on.metres + 7 : Infinity;
  }
  private pointAt(metres: number) {
    const { at } = LINES[this.leg];
    let i = 0;
    while (i < at.length - 1 && at[i] < metres) i++;
    return i;
  }
  /** How they stand at the end: to the door's middle, or between newcomer and mill. */
  private endYaw() {
    return this.leg === 'outside' ? -0.1 : -Math.PI / 2 + 0.35;
  }

  private door(dt: number, active: boolean, there: Spot, unseen: boolean) {
    this.waited += dt;
    const inside = there[1] < DOORWAY.z + 1 && Math.abs(there[0]) < 40;
    // Somebody who stands and waits outside is shown the rest of the way all the same.
    const waits = this.distance < 4.6 && this.stillFor > 5;
    if (active && (inside || waits) && this.stood > 2.2) {
      this.leg = 'inside';
      this.stage = 'leading';
      this.show('none');
      placeOnLine(LINES.inside, there[0], there[1], this.on);
      this.wasOn = this.on.metres;
      this.setOut(BRISK, true);
      return;
    }
    if (!active || this.distance > 22 ? this.waited > 25 : this.waited > PATIENCE)
      this.part(unseen);
  }

  private mill(active: boolean, there: Spot) {
    if (this.walker.walking) return;
    if (this.waves >= 0) {
      this.waves = -1;
      this.show('mill', yawTo(MILL_STAND, [FIRST_MILL.x, FIRST_MILL.z]));
      this.stood = 0;
      return;
    }
    const near = active && this.distance < 5.5;
    // Shown again when they get there, if they were slow to.
    if (near && this.waves === -1 && this.gesture === 'none') {
      this.waves = -2;
      this.show('mill', yawTo(MILL_STAND, [FIRST_MILL.x, FIRST_MILL.z]));
      this.stood = 0;
      return;
    }
    if (this.waves === -2 && this.gesture === 'none') {
      this.waves = -3;
      this.show('hello', active ? yawTo(this.here, there) : this.state.yaw);
      return;
    }
    if ((this.waves === -3 && this.gesture === 'none') || this.stood > 30) this.depart();
  }

  private depart() {
    this.met = true;
    this.stage = 'leaving';
    this.apart = 0;
    this.rest();
    this.walker.go(LINES.back, EASY, HOME_YAW);
  }

  /** The newcomer has gone their own way: leave them to it. */
  private part(unseen: boolean) {
    const far = this.leg === 'inside' || this.walker.metres > SHOWN;
    if (!unseen) return;
    if (far) this.met = true;
    this.apart = 0;
    if (far) this.goHome();
    else this.goWait();
  }

  private leave(held: Held, unseen: boolean) {
    const { walker } = this;
    if (unseen || walker.atEnd) {
      if (walker.atEnd) {
        this.stage = 'home';
        this.rest();
      } else this.goHome();
      return;
    }
    if (walker.travelling) {
      if (held && this.since > 1) {
        this.since = 0;
        walker.stop(this.state.yaw);
      }
    } else if (!walker.walking && !held && this.since > 1.2) {
      this.since = 0;
      walker.go(LINES.back, EASY, HOME_YAW);
    }
  }

  private home(dt: number, active: boolean, there: Spot) {
    if (!active || this.distance > HELLO + 4) {
      this.apart += dt;
      if (!this.walker.walking && this.stood > 5) this.face(HOME_YAW, 0.3);
      return;
    }
    if (this.distance > HELLO || this.walker.walking) return;
    const yaw = yawTo(this.here, there);
    if (this.apart >= AGAIN) this.show('hello', yaw);
    this.apart = 0;
    // Known by now: they turn to somebody who stays, and otherwise only look up.
    if (this.distance < 3.4) this.face(yaw, 1.1);
  }
}
