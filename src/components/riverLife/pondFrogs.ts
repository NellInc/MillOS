/**
 * What the frogs of one pond do (art entry G6). They sit on their leaves and on the
 * kerb; whoever walks up sends them in, one after another. Half a minute later two
 * eyes come up, swim back and climb out. At dusk they sing until somebody comes near.
 */
import { blend, chances, smooth, turnTo } from './dayPlan';
import { POND_LEAVES } from './riverPlaces';

export interface FrogPond {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly water: number;
  readonly rim: number;
}
export interface FrogSeat {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly faces: number;
  /** Metres at which somebody who walks up is too near for it. */
  readonly shy: number;
  readonly size: number;
}
/** A leaf lies a centimetre over the water, and a frog presses it down to there. */
const LEAF = 0.024;
const LEAP = 0.46,
  CLIMB = 0.5;

export function frogSeats(pond: FrogPond): FrogSeat[] {
  const next = chances(Math.round(pond.radius * 10));
  const seats: FrogSeat[] = POND_LEAVES.map(({ x, z }) => ({
    x: pond.x + x * pond.radius,
    z: pond.z + z * pond.radius,
    y: pond.water + LEAF,
    faces: next() * Math.PI * 2,
    shy: pond.radius * (1 - Math.hypot(x, z)) + 1.4,
    size: 0.86 + 0.28 * next(),
  }));
  // Four on the kerb, their backs to the bank.
  for (const turn of [0.42, 1.75, 3.35, 5.1]) {
    const r = pond.radius - 0.33;
    seats.push({
      x: pond.x + Math.cos(turn) * r,
      z: pond.z + Math.sin(turn) * r,
      y: pond.rim,
      faces: Math.atan2(-Math.cos(turn), -Math.sin(turn)) + (next() - 0.5) * 0.9,
      shy: 2.7,
      size: 0.95 + 0.3 * next(),
    });
  }
  return seats;
}

export interface Frog {
  readonly seat: FrogSeat;
  state: 'sit' | 'startled' | 'leap' | 'under' | 'back' | 'climb';
  /** Seconds in the state, and until the next one. */
  for: number;
  wait: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  leap: number;
  throat: number;
  /** Where it went in and seconds since, for the rings; past their time when there are none. */
  inX: number;
  inZ: number;
  since: number;
  /** It hopped when it was clicked. */
  hop: number;
  /** The call it was giving when last asked. */
  call: number;
}
export const frogOn = (seat: FrogSeat): Frog => ({
  seat,
  state: 'sit',
  for: 0,
  wait: 0,
  x: seat.x,
  y: seat.y,
  z: seat.z,
  heading: seat.faces,
  pitch: 0,
  leap: 0,
  throat: 0,
  inX: 0,
  inZ: 0,
  since: 99,
  hop: 9,
  call: -1,
});

/** Somebody by the pond: where, and whether they are walking. */
export interface Visitor {
  x: number;
  z: number;
  walks: boolean;
}

const enter = (frog: Frog, state: Frog['state'], wait = 0) => {
  frog.state = state;
  frog.for = 0;
  frog.wait = wait;
};

/** One step of one frog. `song` 0 to 1 is how far its throat is blown, `pond` keeps it inside the kerb. */
export function stepFrog(
  frog: Frog,
  pond: FrogPond,
  dt: number,
  visitor: Visitor,
  song: number,
  chance: number
): void {
  const { seat } = frog;
  frog.for += dt;
  frog.since += dt;
  frog.hop += dt;
  frog.throat = 0;
  switch (frog.state) {
    case 'sit': {
      frog.x = seat.x;
      frog.z = seat.z;
      frog.heading = seat.faces;
      frog.leap = frog.hop < 0.45 ? 0.55 * Math.sin((Math.PI * frog.hop) / 0.45) : 0;
      frog.y = seat.y + 0.13 * (frog.hop < 0.45 ? Math.sin((Math.PI * frog.hop) / 0.45) : 0);
      frog.pitch = 0;
      // The throat goes with every breath, and swells in song.
      frog.throat = Math.max(song, 0.1 + 0.08 * Math.sin(frog.for * 7 + seat.faces * 5));
      const away = Math.hypot(visitor.x - seat.x, visitor.z - seat.z);
      if (visitor.walks && away < seat.shy)
        enter(frog, 'startled', 0.04 + 0.5 * chance * Math.min(1, away / 2));
      break;
    }
    case 'startled':
      frog.throat = 0;
      if (frog.for < frog.wait) break;
      // Away from whoever comes, and always towards open water.
      {
        let dx = seat.x - visitor.x,
          dz = seat.z - visitor.z;
        const long = Math.hypot(dx, dz) || 1;
        dx = dx / long + ((pond.x - seat.x) / pond.radius) * 1.3 + 0.35 * (chance - 0.5);
        dz = dz / long + ((pond.z - seat.z) / pond.radius) * 1.3 + 0.35 * (0.5 - chance);
        const out = Math.hypot(dx, dz) || 1,
          far = 1 + 0.45 * chance;
        frog.inX = seat.x + (dx / out) * far;
        frog.inZ = seat.z + (dz / out) * far;
      }
      enter(frog, 'leap');
      break;
    case 'leap': {
      const u = Math.min(1, frog.for / LEAP);
      frog.heading = turnTo(
        seat.faces,
        Math.atan2(frog.inX - seat.x, frog.inZ - seat.z),
        smooth(u, 0, 0.18)
      );
      frog.x = blend(seat.x, frog.inX, u);
      frog.z = blend(seat.z, frog.inZ, u);
      const top = 0.36;
      frog.y = blend(seat.y, pond.water - 0.1, u) + top * 4 * u * (1 - u);
      frog.pitch = blend(0.75, -0.95, smooth(u, 0.1, 1));
      frog.leap = smooth(u, 0, 0.16);
      if (u >= 1) {
        frog.since = 0;
        enter(frog, 'under', 22 + 21 * chance);
      }
      break;
    }
    case 'under':
      frog.y = pond.water - 0.5;
      // It waits while somebody still walks about there.
      if (visitor.walks && Math.hypot(visitor.x - seat.x, visitor.z - seat.z) < seat.shy + 1.5)
        frog.wait = Math.max(frog.wait, frog.for + 6);
      if (frog.for >= frog.wait) enter(frog, 'back', 5.5);
      break;
    case 'back': {
      // Two eyes and a nose, then slow strokes home.
      const u = Math.min(1, frog.for / frog.wait);
      const go = smooth(u, 0.34, 1);
      const short = Math.hypot(seat.x - frog.inX, seat.z - frog.inZ) || 1;
      const reach = 1 - 0.2 / short;
      frog.x = blend(frog.inX, seat.x, go * reach);
      frog.z = blend(frog.inZ, seat.z, go * reach);
      frog.heading = Math.atan2(seat.x - frog.inX, seat.z - frog.inZ);
      frog.y = blend(pond.water - 0.2, pond.water - 0.076, smooth(u, 0, 0.12));
      frog.pitch = 0.1;
      const stroke = Math.max(0, Math.sin(frog.for * 5));
      frog.leap = go > 0 && go < 1 ? 0.25 + 0.6 * stroke : 0.2;
      if (u >= 1) enter(frog, 'climb');
      break;
    }
    case 'climb': {
      const u = Math.min(1, frog.for / CLIMB);
      const fromX = blend(
          frog.inX,
          seat.x,
          1 - 0.2 / (Math.hypot(seat.x - frog.inX, seat.z - frog.inZ) || 1)
        ),
        fromZ = blend(
          frog.inZ,
          seat.z,
          1 - 0.2 / (Math.hypot(seat.x - frog.inX, seat.z - frog.inZ) || 1)
        );
      frog.x = blend(fromX, seat.x, u);
      frog.z = blend(fromZ, seat.z, u);
      frog.y = blend(pond.water - 0.076, seat.y, smooth(u, 0, 0.8)) + 0.07 * Math.sin(Math.PI * u);
      frog.pitch = 0.5 * Math.sin(Math.PI * u);
      frog.leap = 0.7 * Math.sin(Math.PI * u);
      frog.heading = turnTo(
        Math.atan2(seat.x - frog.inX, seat.z - frog.inZ),
        seat.faces,
        smooth(u, 0.5, 1)
      );
      if (u >= 1) enter(frog, 'sit');
      break;
    }
  }
}

/** Dusk to midnight, in hours. */
export const songful = (hour: number): number =>
  smooth(hour, 17.4, 18.4) * (1 - smooth(hour, 23, 23.8));
/** How far this one's throat is blown now: it calls in runs of three or four, each on its own beat. */
export function songAt(who: number, seconds: number): number {
  const beat = seconds * 1.15 + who * 0.37,
    call = Math.floor(beat);
  const verse = Math.floor((seconds + who * 5.3) / 9.5);
  const sings = Math.sin((verse * 7 + who) * 12.9898) * 43758.5453;
  if (sings - Math.floor(sings) < 0.42) return 0;
  return Math.max(0, Math.sin(Math.PI * Math.min(1, (beat - call) / 0.62))) ** 0.7;
}
/** The number of the call that is going on, or -1. */
export function callAt(who: number, seconds: number): number {
  return songAt(who, seconds) > 0.3 ? Math.floor(seconds * 1.15 + who * 0.37) : -1;
}
