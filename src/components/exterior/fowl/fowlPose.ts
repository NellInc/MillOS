/**
 * What a water bird does with its body (art entry G5): paddles, stands on its head
 * for weed, dips, grazes, preens, walks and sleeps. A posture is a set of numbers;
 * a doing blends them by its own clock, so the same moment is always the same bird.
 */
import * as THREE from 'three';
import { createNeckPose, setNeck, type FowlKind, type FowlRig, type NeckPose } from './fowlShape';

export type FowlAct =
  | 'swim'
  | 'rest'
  | 'preen'
  | 'upend'
  | 'dip'
  | 'eat'
  | 'graze'
  | 'watch'
  | 'sleep';

/** What a bird is at, at one moment (`fowlAt` in fowlCourse.ts fills it). */
export interface FowlDoing {
  act: FowlAct;
  /** Seconds since it began this, and until it ends. */
  into: number;
  left: number;
  /** Metres a second, and metres gone since its round began. */
  speed: number;
  way: number;
  /** 0 afloat, 1 standing on its feet. */
  ashore: number;
  /** The bird's own number, for its own beat. */
  who: number;
  /** 1 when somebody has just clicked on it, gone in a second. */
  pet?: number;
}

const { smoothstep, clamp, lerp, degToRad } = THREE.MathUtils;
const TAU = Math.PI * 2;

type Posture = { readonly pitch: readonly number[]; readonly side: readonly number[] };
const deg = (pitch: readonly number[], side: readonly number[]): Posture => ({
  pitch: pitch.map(degToRad),
  side: side.map(degToRad),
});

type Shape = 'swan' | 'duck' | 'goose';
const shapeOf = (kind: FowlKind): Shape => (kind === 'swan' || kind === 'goose' ? kind : 'duck');

/**
 * Turns of each length of the neck from the breast up, and last of the head.
 * `rest` stands for the drawn bird and is filled from its plan.
 */
const POSTURES: Record<Shape, Record<'under' | 'preen' | 'sleep' | 'low' | 'tall', Posture>> = {
  swan: {
    // Down through the water beside the breast.
    under: deg([58, 78, 104, 132, 152, 160, 118], [0, 0, 0, 0, 0, 0, 0]),
    preen: deg([8, 6, 14, 44, 84, 112, 76], [8, 30, 62, 98, 126, 142, 150]),
    // Laid back along the spine, the bill under the wing.
    sleep: deg([4, 30, 76, 104, 103, 97, 24], [24, 84, 142, 170, 178, 184, 200]),
    low: deg([48, 40, 40, 62, 92, 112, 44], [0, 0, 0, 0, 0, 0, 0]),
    tall: deg([24, 4, -6, -4, 2, 6, 4], [0, 0, 0, 0, 0, 0, 0]),
  },
  duck: {
    under: deg([80, 116, 146, 96], [0, 0, 0, 0]),
    preen: deg([20, 52, 88, 62], [40, 92, 128, 146]),
    sleep: deg([-6, 34, 74, 16], [40, 120, 168, 188]),
    low: deg([72, 92, 104, 36], [0, 0, 0, 0]),
    tall: deg([18, 6, 4, 2], [0, 0, 0, 0]),
  },
  goose: {
    under: deg([70, 100, 128, 146, 100], [0, 0, 0, 0, 0]),
    preen: deg([14, 18, 62, 100, 70], [12, 52, 104, 138, 150]),
    sleep: deg([10, 74, 112, 101, 22], [30, 118, 168, 182, 198]),
    low: deg([66, 104, 124, 128, 58], [0, 0, 0, 0, 0]),
    tall: deg([28, 2, -3, 0, 0], [0, 0, 0, 0, 0]),
  },
};

/** 0 to 1 to 0 over a stretch that lasts `into + left`, with `edge` seconds at each end. */
const swell = (into: number, left: number, edge: number) =>
  smoothstep(Math.min(into, left), 0, edge);

/** A steady number from 0 to 1 for a bird and a place in its day. */
export function fowlChance(who: number, n: number): number {
  const s = Math.sin(who * 127.1 + n * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const scratch = new Map<number, NeckPose>();
const necksFor = (necks: number) => {
  let pose = scratch.get(necks);
  if (!pose) scratch.set(necks, (pose = createNeckPose(necks)));
  return pose;
};

/** A stretch of standing on its head: 0 upright, 1 tail to the sky. */
export function upended(into: number, left: number, who: number): number {
  const cycle = 6.4 + fowlChance(who, 5) * 1.6;
  const span = into + left;
  // Whole goes only, and the last one is over before it swims on.
  const goes = Math.max(1, Math.floor((span - 1) / cycle));
  const n = Math.floor((into - 0.6) / cycle);
  if (into < 0.6 || n >= goes) return 0;
  const t = into - 0.6 - n * cycle;
  return smoothstep(t, 0, 0.75) * (1 - smoothstep(t, cycle - 2.6, cycle - 1.9));
}

/** Sets a bird's bones; `time` is the birds' clock in seconds, for what never stops. */
export function poseFowl(rig: FowlRig, doing: FowlDoing, time: number): void {
  const { kind, plan, body, tail, wings, legs, feet } = rig;
  const { act, into, left, speed, way, ashore, who } = doing;
  const shape = shapeOf(kind);
  const postures = POSTURES[shape];
  const beat = time + fowlChance(who, 1) * 40;
  const small = shape === 'duck';
  const neck = necksFor(plan.necks);
  for (let i = 0; i < plan.necks; i++) {
    neck.pitch[i] = plan.lean[i];
    neck.side[i] = 0;
  }
  neck.pitch[plan.necks] = neck.side[plan.necks] = 0;
  let reach = 1;
  const towards = (posture: Posture, share: number, turn = 1) => {
    for (let i = 0; i <= plan.necks; i++) {
      neck.pitch[i] = lerp(neck.pitch[i], posture.pitch[i], share);
      neck.side[i] = lerp(neck.side[i], posture.side[i] * turn, share);
    }
  };
  // Afloat it rocks a little on its own strokes; asleep it only breathes.
  const awake = act === 'sleep' ? 1 - smoothstep(into, 0, 6) * smoothstep(left, 0, 4) : 1;
  const afloat = 1 - ashore;
  const going = clamp(speed / (small ? 0.3 : 0.34), 0, 1.3);
  const stroke = beat * (small ? 7.2 : 4.1);
  let pitch = afloat * (0.012 * Math.sin(stroke) * going + 0.012 * Math.sin(beat * 0.9) * awake);
  let roll = afloat * 0.02 * Math.sin(beat * 1.13) * (0.3 + 0.7 * awake);
  let yaw = afloat * 0.02 * Math.sin(stroke * 0.5) * going;
  let rise = afloat * 0.005 * Math.sin(beat * 1.31);
  let wag = 0,
    lift = 0;

  // It looks about: a turn of the head now and then, held, never swinging.
  if (awake > 0) {
    const turn = Math.floor(beat / 3.7),
      f = smoothstep(beat / 3.7 - turn, 0, 0.16);
    const look = (n: number) => {
      const c = fowlChance(who, n % 997);
      return c < 0.45 ? 0 : (c - 0.72) * 3.1;
    };
    const gaze = lerp(look(turn - 1), look(turn), f) * awake;
    for (let i = 0; i <= plan.necks; i++) neck.side[i] += (gaze * (i + 1)) / (plan.necks + 1);
  }

  const tide = swell(into, left, 1.1);
  switch (act) {
    case 'sleep': {
      const down = smoothstep(into, 0, 7) * smoothstep(left, 0, 5);
      const turn = fowlChance(who, 11) < 0.5 ? -1 : 1;
      // One eye open: now and then a head comes up, looks, and goes back.
      const spell = 44 + 30 * fowlChance(who, 12);
      const t = (beat % spell) - 2;
      const peep = fowlChance(who, 13 + (Math.floor(beat / spell) % 50)) < 0.22;
      const up = peep ? smoothstep(t, 0, 1.6) * (1 - smoothstep(t, 5, 7.5)) : 0;
      towards(postures.sleep, down * (1 - 0.85 * up), turn);
      rise += -0.012 * down + 0.0035 * Math.sin(beat * 1.15) * down;
      lift = 0.03 * down;
      break;
    }
    case 'upend': {
      const e = upended(into, left, who);
      towards(postures.under, e);
      reach = 1 + (small ? 0.55 : 0.05) * e;
      // Tail to the sky, the head down in the weed, and feet at work to stay there.
      pitch = lerp(pitch, (small ? 1.3 : 1.22) + 0.05 * Math.sin(beat * 2.7), e);
      rise -= (small ? 0.035 : 0.12) * e;
      roll = lerp(roll, 0.07 * Math.sin(beat * 1.9), e);
      // Upright again, it shakes the water off its tail.
      wag = 0.32 * Math.sin(beat * 26) * tide * (1 - smoothstep(e, 0, 0.3)) * bump(into, who);
      break;
    }
    case 'dip': {
      const t = into % 5.2;
      const e = tide * smoothstep(t, 0.4, 1.1) * (1 - smoothstep(t, 2.9, 3.5));
      towards(postures.under, e);
      reach = 1 + (small ? 0.3 : 0) * e;
      pitch += 0.1 * e;
      break;
    }
    case 'eat': {
      // Quick pecks at what floats, a gulp between them.
      const t = (into * (0.92 + 0.25 * fowlChance(who, 3))) % 1.5;
      const e = swell(into, left, 0.5) * smoothstep(t, 0, 0.22) * (1 - smoothstep(t, 0.6, 0.95));
      towards(postures.low, e);
      reach = 1 + (small ? 0.35 : 0.02) * e;
      pitch += 0.06 * e;
      break;
    }
    case 'preen': {
      const spot = Math.floor(into / 4.6),
        t = into - spot * 4.6;
      const turn = (spot + who) % 2 ? 1 : -1;
      const e = tide * smoothstep(t, 0, 0.9) * (1 - smoothstep(t, 3.6, 4.4));
      towards(postures.preen, e, turn);
      const nibble = e * Math.sin(beat * 17) * 0.035;
      neck.pitch[plan.necks] += nibble * 2;
      neck.pitch[plan.necks - 1] += nibble;
      lift = 0.13 * e;
      roll += -0.05 * turn * e;
      wag = 0.2 * Math.sin(beat * 22) * tide * smoothstep(t, 4.1, 4.3);
      break;
    }
    case 'graze': {
      // Down in the grass with short tugs, and up now and then to look round.
      const spell = 7.5 + 3 * fowlChance(who, 7);
      const t = (into + spell * 0.2 * fowlChance(who, 8)) % spell;
      const e = tide * smoothstep(t, 0.2, 1.2) * (1 - smoothstep(t, spell - 1.9, spell - 1));
      towards(postures.low, e);
      const tug = e * Math.max(0, Math.sin(beat * 6.6)) ** 3;
      neck.pitch[plan.necks] -= 0.25 * tug;
      neck.pitch[1] -= 0.07 * tug;
      pitch += 0.17 * e;
      break;
    }
    case 'watch':
      towards(postures.tall, 0.85 * tide);
      break;
    case 'swim':
    case 'rest':
      // A walking bird's head goes before it, step by step.
      if (ashore > 0) {
        const nod = 0.07 * Math.sin((way / plan.stride) * TAU) * clamp(speed * 5, 0, 1) * ashore;
        neck.pitch[0] += nod;
        neck.pitch[plan.necks] -= nod;
      } else if (act === 'swim' && !small)
        for (let i = 0; i < plan.necks; i++) neck.pitch[i] += 0.012 * Math.sin(stroke) * going;
  }

  // Greeted, it sits up, flicks its wings and wags.
  const pet = doing.pet ?? 0;
  if (pet > 0) {
    towards(postures.tall, 0.7 * pet);
    lift += 0.34 * pet * Math.abs(Math.sin(pet * 9.5));
    wag += 0.4 * pet * Math.sin(pet * 60);
    pitch -= 0.13 * pet * afloat;
  }

  // The waddle: over the foot that stands, and turned toward the one that steps.
  const steps = (way / (2 * plan.stride)) * TAU;
  const walking = ashore * clamp(speed * 6, 0, 1);
  roll += walking * 0.085 * Math.sin(steps);
  yaw += walking * 0.07 * Math.cos(steps);
  rise += walking * plan.stand * 0.03 * Math.cos(steps * 2);

  body.position.set(0, rise, 0);
  body.rotation.set(pitch, yaw, roll, 'YXZ');
  setNeck(rig, neck, reach);
  tail.rotation.set(0, wag + 0.05 * Math.sin(steps) * walking, 0);
  wings[0].rotation.set(0, 0, -lift);
  wings[1].rotation.set(0, 0, lift);

  const long = plan.hip.y + plan.stand;
  for (let i = 0; i < 2; i++) {
    const leg = legs[i],
      foot = feet[i];
    // Afloat: folded back, pushing in turn. The web closes on its way forward.
    const push = Math.sin(stroke * 0.5 + i * Math.PI);
    const paddle = 0.75 + (0.18 + 0.4 * going) * push + (act === 'upend' ? 0.35 * push : 0);
    // Ashore: the sole stays on its place for half of the way, and comes on in the other half.
    const f = (((way / (2 * plan.stride) + i * 0.5) % 1) + 1) % 1;
    const swing = f < 0.5 ? 1 - 4 * f : -Math.cos((f - 0.5) * TAU) * 1;
    const ahead = 0.5 * plan.stride * swing * walking;
    const up = f < 0.5 ? 0 : Math.sin((f - 0.5) * TAU) * walking;
    const stride = -Math.asin(clamp(ahead / long, -0.9, 0.9));
    leg.position.y = plan.hip.y + ashore * (up * plan.stand * 0.2 - rise);
    leg.rotation.set(lerp(paddle, stride - pitch, ashore), -yaw * ashore, -roll * ashore, 'XYZ');
    foot.rotation.set(lerp(0.5 + 0.5 * push, -stride + 0.55 * up, ashore), 0, 0);
    // A turned shank ends higher than a straight one: let it down to the ground.
    leg.position.y -= ashore * long * (1 - Math.cos(stride));
  }
}

/** After each time upside down, not all through. */
function bump(into: number, who: number): number {
  const cycle = 6.4 + fowlChance(who, 5) * 1.6;
  const t = (into - 0.6 + cycle) % cycle;
  return smoothstep(t, cycle - 1.85, cycle - 1.7) * (1 - smoothstep(t, cycle - 1, cycle - 0.7));
}
