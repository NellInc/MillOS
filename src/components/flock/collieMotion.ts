import { dogCycle, type FlockDog } from '../../simulation/sheepFlock';
import { colliePose, P, POSE_SIZE, type ColliePose, type CollieParam } from './collieRig';

/** How the collie holds itself: standing, in its creep, sitting, lying, and with its chin on its paws. */
const STANDS = colliePose({ neckBend: 0.12, headBend: -0.08 });
const CREEPS = colliePose({
  y: 0.375,
  pitch: 0.05,
  bend3: 0.05,
  neckBend: 0.62,
  napeBend: 0.12,
  headBend: -0.66,
  hllean: 0.75,
  hrlean: 0.75,
  tail1: -1.25,
  tail2: -1.2,
  tail3: -0.8,
  tail4: -0.3,
  ears: 0.25,
});
const SITS = colliePose({
  y: 0.135,
  z: -0.2,
  pitch: -0.92,
  bend1: 0.16,
  bend2: 0.1,
  bend3: 0.06,
  neckBend: 0.28,
  napeBend: 0.12,
  headBend: 0.22,
  flz: 0.12,
  frz: 0.12,
  hlx: 0.115,
  hrx: -0.115,
  hlz: 0,
  hrz: 0,
  hllean: 1.38,
  hrlean: 1.38,
  kneeOut: 0.55,
  tail1: -0.3,
  tail2: 0,
  tail3: 0.05,
  tail4: 0.1,
});
const LIES = colliePose({
  y: 0.152,
  pitch: -0.17,
  neckBend: 0.02,
  napeBend: 0.05,
  headBend: 0.14,
  flz: 0.45,
  frz: 0.465,
  flx: 0.07,
  frx: -0.066,
  fllean: 1.44,
  frlean: 1.44,
  hlx: 0.14,
  hrx: -0.14,
  hlz: -0.15,
  hrz: -0.165,
  hllean: 1.5,
  hrlean: 1.5,
  kneeOut: 0.6,
  elbowOut: 0.15,
  tail1: -0.55,
  tail2: -0.1,
  tail3: 0,
  tail4: 0.05,
  curl: 0.25,
});
const RESTS = Float32Array.from(LIES);
Object.assign(RESTS, {
  [P.neckBend]: 1.3,
  [P.napeBend]: 0.5,
  [P.headBend]: -1.62,
  [P.ears]: 0.3,
});

/** Each foot's place in the round, as the gait goes from a walk to a trot to a gallop. */
const ROUND = [
  [0, 0, 0],
  [0.5, 0.5, 0.13],
  [0.75, 0.5, 0.5],
  [0.25, 0, -0.38],
] as const;
const STANCE = [0.62, 0.46, 0.27] as const;
const LIFT = [0.045, 0.075, 0.11] as const;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number, a: number, b: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const three = (of: readonly [number, number, number], trot: number, gallop: number) =>
  (of[0] + (of[1] - of[0]) * trot) * (1 - gallop) + of[2] * gallop;

/** Feet on the ground go back exactly as fast as the dog goes forward. */
function run(dog: FlockDog, amount: number, pose: ColliePose) {
  const trot = smooth(dog.speed, 0.9, 1.8),
    gallop = smooth(dog.speed, 2.9, 4.4);
  const cycle = dogCycle(dog.speed);
  const stance = three(STANCE, trot, gallop),
    lift = three(LIFT, trot, gallop);
  const turn = dog.phase / (Math.PI * 2);
  for (let i = 0; i < 4; i += 1) {
    let p = turn + three(ROUND[i], trot, gallop);
    p -= Math.floor(p);
    const at = P.flx + i * 5;
    const hind = i > 1;
    let forward: number,
      up = 0,
      toe = 0,
      back = 0;
    if (p < stance) {
      forward = cycle * (stance / 2 - p);
      // The heel comes up as the leg passes behind.
      back = -0.35 * smooth(p / stance, 0.55, 1);
    } else {
      const u = (p - stance) / (1 - stance);
      forward = cycle * stance * (u * u * (3 - 2 * u) - 0.5);
      up = lift * Math.sin(u * Math.PI) ** 1.4 * (hind ? 0.85 : 1);
      toe = (hind ? 0.9 : 1.1) * Math.sin(u * Math.PI) * (1 - u) * 1.6;
      back = (hind ? 0.5 : 1.05) * Math.sin(u * Math.PI) - 0.35 * (1 - u) ** 3;
    }
    pose[at + 2] += forward * amount;
    pose[at + 1] += up * amount;
    pose[at + 3] += back * amount;
    pose[at + 4] += toe * amount;
    // Fast feet fall under the middle.
    pose[at] *= 1 - 0.35 * (0.4 * trot + 0.6 * gallop) * amount;
  }
  const swing = turn * Math.PI * 2;
  const fast = (1 - gallop) * trot * amount;
  pose[P.y] -= (0.022 * trot + 0.03 * gallop + 0.012) * amount;
  pose[P.y] +=
    0.012 * Math.cos(swing * 2 + 0.6) * fast + 0.02 * Math.sin(swing + 2.2) * gallop * amount;
  const reach = Math.sin(swing - 0.4) * gallop * amount;
  pose[P.pitch] += 0.1 * reach;
  pose[P.bend1] += 0.13 * Math.cos(swing + 0.5) * gallop * amount;
  pose[P.bend2] += 0.1 * Math.cos(swing + 0.5) * gallop * amount;
  pose[P.neckBend] += (0.2 * trot + 0.26 * gallop) * amount - 0.12 * reach;
  pose[P.headBend] -= (0.16 * trot + 0.24 * gallop) * amount;
  pose[P.roll] += 0.02 * Math.sin(swing) * (1 - gallop) * amount;
  const tail: [CollieParam, number][] = [
    ['tail1', 0.75],
    ['tail2', 1.05],
    ['tail3', 1],
    ['tail4', 0.55],
  ];
  for (const [name, by] of tail)
    pose[P[name]] +=
      by * gallop * amount + 0.3 * by * trot * amount + 0.05 * Math.sin(swing * 2) * trot * amount;
  pose[P.ears] += (0.15 * trot + 0.4 * gallop) * amount;
}

/** The dog's whole attitude now, from what it is doing. `time` is the seconds it has lived. */
export function dogPose(dog: FlockDog, time: number, out: ColliePose): ColliePose {
  const lie = smooth(dog.lie, 0, 1),
    sit = smooth(dog.sit, 0, 1) * (1 - lie),
    creep = dog.creep * (1 - lie) * (1 - sit);
  for (let i = 0; i < POSE_SIZE; i += 1) {
    const down = LIES[i] + (RESTS[i] - LIES[i]) * dog.chin;
    const up = STANDS[i] + (CREEPS[i] - STANDS[i]) * creep;
    out[i] = up * (1 - lie - sit) + SITS[i] * sit + down * lie;
  }
  // On its way down the elbows and hocks fold before the feet slide out.
  const between = 4 * lie * (1 - lie);
  if (between > 0.01) for (const at of [P.fly, P.fry]) out[at] += 0.018 * between;
  const amount = smooth(dog.speed, 0.02, 0.3) * (1 - lie) * (1 - sit);
  if (amount > 0) run(dog, amount, out);

  const free = 1 - 0.8 * dog.chin;
  out[P.neckTurn] += dog.look * 0.55 * free;
  out[P.headTurn] += dog.look * 0.4 * free;
  out[P.neckBend] -= dog.nod * 0.25 * (1 - creep);
  out[P.headBend] -= dog.nod * 0.5 * (1 - creep);
  // A glance, a cocked head for whoever is called for, and the breath.
  const glance = Math.sin(time * 0.37) + Math.sin(time * 0.83 + 1);
  out[P.headTurn] += 0.05 * glance * (1 - amount);
  out[P.headTilt] += 0.22 * sit * smooth(Math.sin(time * 0.9), 0.35, 0.8);
  out[P.breath] = (0.012 + 0.012 * sit) * (1 + Math.sin(time * (sit > 0.5 ? 9 : 2.2)));
  out[P.wag] = dog.wag * 0.62 * Math.sin(time * 14);
  if (dog.wag > 0.02 && lie < 0.5) {
    out[P.tail1] += 0.25 * dog.wag;
    out[P.tail2] += 0.2 * dog.wag;
  }
  // One ear or both go up at something near.
  out[P.ears] -= 0.12 * smooth(Math.sin(time * 0.61 + 2), 0.5, 0.9);
  return out;
}
