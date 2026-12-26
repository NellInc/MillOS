import * as THREE from 'three';
import { ease } from '../../../simulation/millCatTrail';
import { angleBetween, type CatPlace } from '../../../simulation/millCatRound';
import { P, type CatPose } from './catRig';

/**
 * What a cat does without meaning to: it breathes, blinks, turns an ear, flicks
 * the end of its tail, looks about and looks at you. All of it is laid over the
 * pose the round gives, and read from the seconds the cat has lived.
 */
export interface CatLife {
  /** Seconds lived at the standard pace. */
  seconds: number;
  /** Seconds since it was last stroked. */
  petted: number;
  /** Where its head is turned by its own interest: round, and up or down. */
  lookTurn: number;
  lookBend: number;
  /** 0 a slit, 1 wide open. */
  pupil: number;
}
export const lifeOf = (): CatLife => ({
  seconds: 0,
  petted: Infinity,
  lookTurn: 0,
  lookBend: 0,
  pupil: 0.1,
});

/** A number from 0 to 1 that is always the same for the same moment. */
const chance = (slot: number, salt: number) => {
  let h = Math.imul(slot + 1013 * salt, 0x27d4eb2d) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
/** A small event in every slot of time: how far into it we are, or -1 between them. */
const event = (seconds: number, every: number, long: number, salt: number) => {
  const slot = Math.floor(seconds / every);
  const into = seconds - slot * every - chance(slot, salt) * (every - long);
  return into >= 0 && into < long ? into / long : -1;
};
const swell = (t: number) => (t < 0 ? 0 : Math.sin(Math.PI * t));

const { clamp } = THREE.MathUtils;
/** The length of a stroke's answer, in seconds. */
const PURR = 2.2;

export interface CatMoment {
  /** The hour, for the light in its eyes. */
  hour: number;
  delta: number;
  /** 1 at the standard pace, 0 when nothing should stir. */
  speed: number;
  place: CatPlace;
  eye: THREE.Vector3;
  still: boolean;
}

export function livePose(life: CatLife, pose: CatPose, now: CatMoment): void {
  // A clock set back, or a long gap, is one ordinary frame to a cat: easing by a
  // negative time throws the head far past where it is looking.
  const delta = now.delta > 0 ? Math.min(now.delta, 0.1) : 0;
  life.seconds += delta * now.speed;
  life.petted += delta;
  const s = life.seconds;
  const asleep = clamp((pose[P.lid] - 0.8) / 0.2, 0, 1);
  const awake = 1 - asleep;

  // Slits at noon, wide in the dark.
  const h = ((now.hour % 24) + 24) % 24;
  const light = ease((h - 5.2) / 1.8) * ease((20.6 - h) / 1.8);
  const petted = life.petted < PURR && !now.still ? swell(life.petted / PURR) : 0;
  life.pupil = clamp(1 - light * 0.88 + petted * 0.35, 0, 1);
  if (now.still) return;

  pose[P.breath] = Math.sin((s * Math.PI * 2) / (2.7 + asleep * 0.9)) * (0.013 + asleep * 0.006);

  const blink = event(s, 4.4, 0.26, 1);
  if (blink >= 0) pose[P.lid] = Math.max(pose[P.lid], ease(swell(blink) * 1.25) * awake);

  const ear = event(s, 3.1, 0.42, 2);
  const which = Math.floor(s / 3.1);
  const flick = Math.sin(Math.max(0, ear) * Math.PI * 3) * swell(ear) * (0.5 - asleep * 0.25);
  if (chance(which, 3) < 0.5) pose[P.earTurnL] += flick;
  else pose[P.earTurnR] += flick;
  // An ear swings slowly round to a sound now and then.
  const listen = swell(event(s, 7.3, 1.9, 4)) * 0.55 * awake;
  if (chance(Math.floor(s / 7.3), 5) < 0.5) pose[P.earTurnL] += listen;
  else pose[P.earTurnR] += listen;

  const tail = event(s, 5.2, 1.5, 6);
  if (tail >= 0) {
    const swing = Math.sin(tail * Math.PI * 2.5) * swell(tail) * (0.42 - asleep * 0.2);
    pose[P.tailTurn5] += swing * 0.35;
    pose[P.tailTurn6] += swing * 0.75;
    pose[P.tailTurn7] += swing;
    pose[P.tailUp7] += swell(tail) * 0.35;
    pose[P.tailUp6] += swell(tail) * 0.15;
  }

  // It looks about; and at whoever comes close, if they are not behind it.
  const slot = Math.floor(s / 3.7);
  let turn = (chance(slot, 7) - 0.5) * 1.15;
  let bend = (chance(slot, 8) - 0.62) * 0.22;
  const dx = now.eye.x - now.place.x;
  const dz = now.eye.z - now.place.z;
  const dy = now.eye.y - now.place.y - 0.36;
  const flat = Math.hypot(dx, dz);
  const round = angleBetween(now.place.heading, Math.atan2(dx, dz));
  if (flat < 5.5 && dy < 3 && Math.abs(round) < 2 && chance(slot, 9) < 0.78) {
    turn = clamp(round, -1.25, 1.25);
    bend = -clamp(Math.atan2(dy, flat), -0.5, 0.75) * 0.75;
  }
  // Busy with its paw or its feet, it looks where it is going.
  const busy = clamp(
    Math.max(
      Math.abs(pose[P.fry]) * 12,
      Math.abs(pose[P.headTurn]) * 2.5,
      pose[P.frlift] * 3,
      pose[P.fllift] * 3
    ),
    0,
    1
  );
  const free = awake * (1 - busy);
  const follow = 1 - Math.exp(-delta * now.speed * 4.5);
  life.lookTurn += (turn * free - life.lookTurn) * follow;
  life.lookBend += (bend * free - life.lookBend) * follow;
  pose[P.neckTurn] += life.lookTurn * 0.25;
  pose[P.napeTurn] += life.lookTurn * 0.3;
  pose[P.headTurn] += life.lookTurn * 0.45;
  pose[P.napeBend] += life.lookBend * 0.35;
  pose[P.headBend] += life.lookBend * 0.65;

  if (petted > 0) {
    // Stroked: the slow blink, the head pushed up into the hand, the tail tip up.
    pose[P.lid] = asleep > 0.5 ? 1 - petted * 0.45 : Math.max(pose[P.lid], petted * 0.92);
    const push = petted * awake * (1 - busy);
    pose[P.neckBend] -= push * 0.16;
    pose[P.headBend] -= push * 0.2;
    pose[P.headTilt] += Math.sin(life.petted * 5.2) * push * 0.2;
    pose[P.earBack] += petted * 0.25;
    pose[P.tailUp7] += petted * 0.5;
  }
}
