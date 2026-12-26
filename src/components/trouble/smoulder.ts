import * as THREE from 'three';
import type { ChronicleState } from '../../chronicle/engine';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { CrisisState } from '../../stores/gameSimulationStore';
import { deckAt, DUCT_HANGERS, DUST_PLANT } from '../infrastructure/roofDustPlant';
import { plumeSource, type PlumeSource, type PlumeStyle, type Puff } from './plume';

/**
 * THE SMOULDERING DUCT (B7): where it is, how far it has got, and its smoke.
 *
 * The Chronicle speaks of "smouldering dust in the extraction ducting". The hall
 * has one such duct, the one that gathers the sifters' air under the roof (B21),
 * and dust settles where a length is joined. So the seat is the bolted joint
 * midway between sifters A and B: high over the hall, in every wide picture of
 * it, and over no post where anybody has to stand.
 *
 * Read from the story and the plant's stop; nothing here writes to a store.
 */
const { header } = DUST_PLANT;
const eastToWest = SITE_LAYOUT.machines.sifters
  .map(({ position }) => position[0])
  .sort((a, b) => b - a);
/** The burning joint, on the header. */
export const SEAT = {
  x: (eastToWest[1] + eastToWest[2]) / 2 + 0.6,
  y: header.y,
  z: header.z,
  radius: 0.45,
} as const;
/** The underside of what hangs from the roof at world x: smoke stays below it. */
export const underRoof = (x: number): number => deckAt(-Math.abs(x)) - 0.72;

export type FireStage = 'none' | 'burning' | 'answered';

/** The story's fire counts only while the plant's own stop for it stands. */
export function fireStage(
  fire: Pick<ChronicleState['fire'], 'active' | 'suppressing'>,
  crisis: Pick<CrisisState, 'active' | 'type'>
): FireStage {
  if (!fire.active || !crisis.active || crisis.type !== 'fire') return 'none';
  return fire.suppressing ? 'answered' : 'burning';
}

/** The fire on its way between stages. Mutated in place: this runs every frame. */
export interface FireRun {
  stage: FireStage;
  /** Its own clock, s: it runs with the plant and holds with it. */
  time: number;
  /** How far the paint has gone, 0 to 1. */
  scorch: number;
  /** 0 to 1: the brown smoke, the pale damp that follows it, the haze under the roof. */
  smoke: number;
  damp: number;
  haze: number;
  smokeFrom: number;
  smokeTo: number;
  dampFrom: number;
  dampTo: number;
}

const LONG_AGO = -1e4;
/** The haze that is left while the duct is being cleaned, and the damp from it. */
const THIN = { haze: 0.3, damp: 0.8 } as const;

/** Straight to the settled look of a stage, as somebody walking in would find it. */
export function settleFire(run: FireRun, stage: FireStage): void {
  run.stage = stage;
  run.scorch = stage === 'none' ? 0 : 1;
  run.smoke = 1;
  run.damp = THIN.damp;
  run.haze = stage === 'burning' ? 1 : stage === 'answered' ? THIN.haze : 0;
  run.smokeFrom = run.dampFrom = LONG_AGO;
  run.smokeTo = stage === 'burning' ? Infinity : LONG_AGO;
  run.dampTo = stage === 'answered' ? Infinity : LONG_AGO;
}

export function createFireRun(stage: FireStage = 'none'): FireRun {
  const run = { time: 0 } as FireRun;
  settleFire(run, stage);
  return run;
}

const towards = (from: number, to: number, step: number) =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** One frame. `delta` is 0 while the plant is held. */
export function stepFire(run: FireRun, stage: FireStage, delta: number): void {
  if (stage !== run.stage) {
    if (stage === 'burning' && run.smokeTo <= run.time) {
      run.smokeFrom = run.time;
      run.smokeTo = Infinity;
      run.smoke = 0.25;
      if (run.haze === 0) run.haze = 0.001;
    }
    if (stage === 'answered') {
      run.dampFrom = run.time;
      run.dampTo = Infinity;
      run.damp = THIN.damp;
    }
    if (stage !== 'burning') run.smokeTo = Math.min(run.smokeTo, run.time);
    if (stage !== 'answered') run.dampTo = Math.min(run.dampTo, run.time);
    run.stage = stage;
  }
  if (!(delta > 0)) return;
  const dt = Math.min(delta, 0.25);
  run.time += dt;
  if (stage === 'burning') run.smoke = towards(run.smoke, 1, dt / 8);
  // Steel warms slowly: the paint goes in most of a minute. It is wiped clean sooner.
  run.scorch = towards(run.scorch, stage === 'none' ? 0 : 1, stage === 'none' ? dt / 9 : dt / 50);
  const haze = stage === 'burning' ? 1 : stage === 'answered' ? THIN.haze : 0;
  run.haze = towards(run.haze, haze, haze > run.haze ? dt / 10 : dt / 22);
}

/** Whether anything of it is still to be seen. */
export const fireShows = (run: FireRun): boolean =>
  run.stage !== 'none' ||
  run.scorch > 0 ||
  run.haze > 0 ||
  run.time < Math.max(run.smokeTo + SEAT_SMOKE.life, run.dampTo + DAMP.life);

// ---------------------------------------------------------------------------
// Smoke
// ---------------------------------------------------------------------------

/**
 * Flour dust smouldering without air: thick and dark at the gap, thinning to grey. Cooler
 * than the roof it hangs under, or by lamplight it looks like a stain on the lining.
 */
export const SEAT_SMOKE: PlumeStyle = {
  puffs: 200,
  life: 9,
  speed: [0, 1.25, 0],
  drag: 0,
  pull: 0,
  size: [0.1, 1.7],
  stretch: 1.05,
  wander: 0.5,
  mouth: 0.05,
  alpha: 0.86,
  fade: 0.8,
  from: '#4d4c4d',
  to: '#7f8185',
};
/** Water on hot dust: white, short-lived, and gone before it reaches the roof. */
export const DAMP: PlumeStyle = {
  ...SEAT_SMOKE,
  puffs: 80,
  life: 6,
  speed: [0, 1, 0],
  size: [0.12, 1.35],
  alpha: 0.95,
  fade: 1,
  from: '#e6e7e4',
  to: '#f1f2f0',
};
/** What gathers under the roof: flat veils that creep up the slope and along the ridge. */
export const ROOF_HAZE: PlumeStyle = {
  puffs: 150,
  life: 60,
  speed: [0, 0, 0],
  drag: 0,
  pull: 0,
  size: [1.5, 3.3],
  stretch: 0.6,
  wander: 0,
  mouth: 0,
  alpha: 0.46,
  fade: 0.6,
  from: '#66676b',
  to: '#808286',
};

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
/** A slow, uneven breath, 0 to 1. */
const breath = (t: number) => {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return chance(i, 31) * (1 - u) + chance(i + 1, 31) * u;
};

/** Which puff this is, and how old: a pure function of the plume's own clock. */
function turnOf(source: PlumeSource, i: number, out: Puff): number {
  const { style, time, seed } = source;
  const beat = time / style.life + i / style.puffs + seed;
  const turn = Math.floor(beat);
  out.age = beat - turn;
  const born = time - out.age * style.life;
  out.alive = born >= source.from && born <= source.to && source.strength > 0;
  return i + 0.37 + (((turn % 997) + 997) % 997) * 61;
}

/** How far down from the crown the sprung joint leaks on either side, radians: smoke finds the top. */
const LEAKS = 1.25;

/**
 * Smoke pushed out of a bolted joint: a thin sheet all along the seam over its upper
 * half, torn where the rings still touch, which draws together into one winding
 * stream that carries its bends up with it, comes in breaths, and flattens out before
 * it touches the roof.
 */
export function sampleLeak(source: PlumeSource, i: number, out: Puff): Puff {
  const { style, seed } = source;
  const n = turnOf(source, i, out);
  if (!out.alive) return out;
  const t = out.age * style.life;
  const born = source.time - t + seed * 40;
  // More of it by the crown, where the rings have sprung widest.
  const down = (chance(n, 1) - 0.5) * 2;
  const a = LEAKS * down * (0.45 + 0.55 * Math.abs(down));
  // Off the lip itself, and close along the duct: it never hangs beside the joint.
  const push = SEAT.radius + 0.03 + 0.12 * (1 - Math.exp(-t * 2.4));
  const lift = style.speed[1] * (0.86 + 0.28 * chance(n, 3));
  // It is hot, so it is on its way at once: no ball of it gathers where it comes out.
  const h = lift * (t - (0.45 * (1 - Math.exp(-t * 2))) / 2);
  const bend = 0.05 + 0.17 * h;
  // As it slows into the stream, what left by the three gaps comes together.
  const apart = 1 / (1 + 0.35 * h);
  const loose = style.wander * out.age;
  const puffed = 0.62 + 0.38 * breath(born * 0.95);
  // Which part of the seam blows, and which is quiet, wanders round it.
  const torn = 0.3 + 0.7 * breath(born * 1.3 + a * 2.6 + 90);
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * out.age ** 0.8) *
    (0.62 + 0.76 * chance(n, 4)) *
    (0.6 + 0.4 * puffed) *
    (0.55 + 0.45 * source.strength);
  let x =
    source.x +
    (chance(n, 5) - 0.5) * 2 * style.mouth +
    bend * (Math.sin(born * 1.7) + 0.5 * Math.sin(born * 3.9 + 1)) +
    (chance(n, 6) - 0.5) * 2 * loose +
    0.02 * h * h;
  let z =
    source.z +
    Math.sin(a) * push * apart +
    bend * (Math.cos(born * 1.3 + 2) + 0.4 * Math.sin(born * 4.3)) +
    (chance(n, 7) - 0.5) * 2 * loose;
  // None sinks below the duct: it is hot, and there is nothing under there to hold it.
  const y = Math.max(
    source.y + Math.cos(a) * push * apart + h,
    source.y - 0.6 * SEAT.radius + 0.6 * out.size
  );
  const roof = underRoof(x) - out.size * style.stretch * 1.3;
  const over = Math.max(0, y - roof + 0.5);
  // Under the roof it can only go sideways, and best up the slope.
  const way = chance(n, 8) * Math.PI * 2;
  x += Math.cos(way) * over * 0.95 + over * 0.3;
  z += Math.sin(way) * over;
  out.x = x;
  out.z = z;
  out.y = Math.min(y, roof - 0.12 * chance(n, 9));
  out.alpha =
    style.alpha *
    Math.min(1, out.age / 0.02) *
    (1 - out.age) ** style.fade *
    (0.25 + 0.75 * puffed) *
    (torn + (1 - torn) * Math.min(1, 0.7 * h)) *
    (1 / (1 + 0.35 * over)) *
    (0.35 + 0.65 * source.strength);
  out.turn = (chance(n, 10) - 0.5) * 2.4 + (chance(n, 11) - 0.5) * 0.7 * t;
  out.shape = Math.floor(chance(n, 12) * 4) % 4;
  // A thick breath is dark, a thin one lets the light through: so it has a front and a back.
  out.shade = (1.25 - 0.4 * puffed) * (0.84 + 0.32 * chance(n, 13));
  return out;
}

/** A veil that starts over the seat and creeps out below the purlins. */
export function sampleHaze(source: PlumeSource, i: number, out: Puff): Puff {
  const { style } = source;
  const n = turnOf(source, i, out);
  if (!out.alive) return out;
  const way = chance(n, 1) * Math.PI * 2;
  // As the root of its age, so the layer is as thick far out as it is near.
  const far = 13 * Math.sqrt(out.age) * (0.5 + 0.5 * chance(n, 2));
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * out.age ** 0.7) * (0.7 + 0.6 * chance(n, 3));
  // It slides up the slope as it spreads, and lies thickest towards the ridge.
  out.x = source.x + 0.6 + Math.cos(way) * far * 0.75 + 6 * out.age;
  out.z = source.z + Math.sin(way) * far;
  const drop = 0.1 + 1.3 * chance(n, 4) ** 1.4;
  // Its corners reach a little higher than its middle when it lies across the view.
  out.y = underRoof(out.x) - out.size * (style.stretch + 0.2) - drop;
  const rise = Math.min(1, out.age / 0.09);
  out.alpha =
    style.alpha * rise * rise * (3 - 2 * rise) * (1 - out.age) ** style.fade * source.strength;
  out.turn = (chance(n, 5) - 0.5) * 0.7;
  out.shape = Math.floor(chance(n, 6) * 4) % 4;
  out.shade = 0.88 + 0.24 * chance(n, 7);
  return out;
}

/** Everything in the air, in one list for one draw. */
export function createFireSources() {
  const at = (style: PlumeStyle, seed: number, x: number, sample = sampleLeak): PlumeSource => ({
    ...plumeSource(style, seed),
    x,
    y: SEAT.y,
    z: SEAT.z,
    sample,
  });
  return {
    seat: at(SEAT_SMOKE, 0.13, SEAT.x),
    damp: at(DAMP, 0.77, SEAT.x),
    haze: at(ROOF_HAZE, 0.29, SEAT.x, sampleHaze),
  };
}
export type FireSources = ReturnType<typeof createFireSources>;
export const FIRE_PUFFS = SEAT_SMOKE.puffs + DAMP.puffs + ROOF_HAZE.puffs;

/** Smoke needs this long to climb from the joint to the roof, s. */
const CLIMB = 4;

/** Point every plume at the run. */
export function feedFire({ seat, damp, haze }: FireSources, run: FireRun): void {
  seat.time = damp.time = haze.time = run.time;
  seat.strength = run.smoke;
  seat.from = run.smokeFrom;
  seat.to = run.smokeTo;
  damp.strength = run.damp;
  damp.from = run.dampFrom;
  damp.to = run.dampTo;
  haze.strength = run.haze;
  haze.from = run.smokeFrom + CLIMB;
  haze.to = Infinity;
}

// ---------------------------------------------------------------------------
// Paint
// ---------------------------------------------------------------------------

/** The paint of the duct and its joint, as `addSifterDuct` lays it on. */
const CLEAN = { duct: '#efe5c8', flange: '#33525b' } as const;
const BURNT = {
  aged: '#d6c59d',
  tan: '#8e7b61',
  brown: '#4c4035',
  char: '#262220',
  bare: '#4b4744',
  ring: '#3b3531',
  gap: '#0b0a0a',
} as const;

/** The burnt length: from its joint this far west and east, over a duct of this radius, m. */
export const SLEEVE = { west: 3.95, east: 2.1, radius: 0.36, proud: 0.022, flange: 0.435 } as const;
/** The two rings of the joint, sprung apart: how far each stands off, and how high. */
const JOINT = { off: 0.058, wide: 0.036, lip: 0.474, sprung: 0.05 } as const;
/** The strap that hangs the duct east of the joint. */
const STRAP = DUCT_HANGERS[2] - SEAT.x;
const ALONG = 144;
const AROUND = 48;
/** How high a blister stands, m. */
const LIFT = 0.016;

const hash3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const ease = (from: number, to: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return u * u * (3 - 2 * u);
};
function lumps(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [ease(0, 1, x - i), ease(0, 1, y - j), ease(0, 1, z - k)];
  const row = (b: number, c: number) => mix(hash3(i, b, c), hash3(i + 1, b, c), u);
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w);
}
/** Raised blisters: round lifts of the paint, 0 to 1, each a hand or two wide. */
function blister(x: number, a: number, r: number): number {
  const cell = 0.25;
  const [u, v] = [x / cell, (a * r) / cell];
  const wrap = Math.round((Math.PI * 2 * r) / cell);
  let top = 0;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const [cx, cy] = [Math.floor(u) + i, Math.floor(v) + j];
      const id = ((cy % wrap) + wrap) % wrap;
      const px = cx + 0.2 + 0.6 * hash3(cx, id, 1);
      const py = cy + 0.2 + 0.6 * hash3(cx, id, 2);
      const wide = 0.2 + 0.66 * hash3(cx, id, 3) ** 1.5;
      const d = Math.hypot(u - px, v - py) / wide;
      if (d < 1) top = Math.max(top, Math.sqrt(1 - d * d) * (0.45 + 0.55 * hash3(cx, id, 4)));
    }
  return top;
}

export interface Scorch {
  readonly geometry: THREE.BufferGeometry;
  /** Show the paint as far gone as this, 0 (clean, and flush with the duct) to 1. */
  set(amount: number): void;
}

/**
 * The duct's own skin over the burnt length, and its joint: clean, it is the
 * duct; as it goes the paint yellows, browns, lifts in blisters and chars,
 * outward from the joint.
 */
export function createScorch(): Scorch {
  const position: number[] = [];
  const normal: number[] = [];
  const clean: number[] = [];
  const burnt: number[] = [];
  const lift: number[] = [];
  const delay: number[] = [];
  const index: number[] = [];
  const paint = (hex: string) => new THREE.Color(hex);
  const c = {
    duct: paint(CLEAN.duct),
    flange: paint(CLEAN.flange),
    aged: paint(BURNT.aged),
    tan: paint(BURNT.tan),
    brown: paint(BURNT.brown),
    char: paint(BURNT.char),
    bare: paint(BURNT.bare),
    ring: paint(BURNT.ring),
    gap: paint(BURNT.gap),
  };
  const out = new THREE.Color();
  const { west, east, radius, proud, flange } = SLEEVE;
  /** 1 at the joint's crown, 0 where the paint is untouched. */
  const heatAt = (s: number, a: number) => {
    const round = [Math.cos(a), Math.sin(a)];
    const base = Math.exp(-((Math.abs(s) / (s < 0 ? 1.75 : 1.05)) ** 1.5));
    // Nothing finer than four corners of the skin, or it breaks into specks across the hall.
    const wide = lumps(s * 1.5 + 40, round[0] * 1.2 + 9, round[1] * 1.2 + 5) - 0.5;
    const small = lumps(s * 4, round[0] * 1.9 + 20, round[1] * 1.9 + 30) - 0.5;
    // Heat keeps to the crown. Far out the paint is only a little yellow, and evenly so.
    return base * 1.04 + ease(0, 0.35, base) * (0.42 * wide + 0.2 * small + 0.16 * round[0]);
  };
  const colourOf = (heat: number, s: number, a: number, raised: number, ground: THREE.Color) => {
    out.copy(ground).lerp(c.aged, ease(0.04, 0.24, heat));
    out.lerp(c.tan, ease(0.18, 0.46, heat)).lerp(c.brown, ease(0.36, 0.66, heat));
    out.lerp(c.char, ease(0.58, 0.88, heat));
    // Where it was hottest the paint is gone, and the sheet shows dull and grey.
    const gone = lumps(s * 3 + 3, Math.cos(a) * 1.6 + 2, Math.sin(a) * 1.6 + 8);
    out.lerp(c.bare, ease(0.45, 0.75, gone) * ease(0.78, 1.05, heat) * 0.7);
    return out.multiplyScalar(1 + 0.24 * (raised - 0.3) * ease(0.25, 0.5, heat));
  };
  const push = (x: number, y: number, z: number, n: THREE.Vector3) => {
    position.push(x, y, z);
    normal.push(n.x, n.y, n.z);
  };
  const side = new THREE.Vector3();
  const long = west + east;
  const height = (s: number, a: number) => {
    const heat = heatAt(s, a);
    // Nothing lifts under the strap and the joint, nor at the two ends.
    const free =
      ease(0, 0.4, s + west) *
      ease(0, 0.5, east - s) *
      ease(0.05, 0.16, Math.abs(s)) *
      ease(0.04, 0.14, Math.abs(s - STRAP));
    return LIFT * blister(s, a, radius) * ease(0.34, 0.6, heat) * free;
  };
  for (let i = 0; i <= ALONG; i++) {
    const s = -west + (i / ALONG) * long;
    // Its two ends go down into the duct, so no edge shows.
    const under = 0.034 * (1 - ease(0, 0.12, Math.min(s + west, east - s)));
    for (let k = 0; k <= AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      const h = height(s, a);
      const slopeX = (height(s + 0.02, a) - height(s - 0.02, a)) / 0.04;
      const slopeA = (height(s, a + 0.06) - height(s, a - 0.06)) / (0.12 * radius);
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      side.set(-slopeX * 0.8, ca + slopeA * sa * 0.8, sa - slopeA * ca * 0.8).normalize();
      const r = radius + proud - under;
      push(SEAT.x + s, SEAT.y + ca * r, SEAT.z + sa * r, side);
      lift.push(0, ca * h, sa * h);
      const heat = heatAt(s, a);
      clean.push(c.duct.r, c.duct.g, c.duct.b);
      colourOf(heat, s, a, h / LIFT, c.duct).toArray(burnt, burnt.length);
      delay.push(Math.min(0.75, Math.max(0, 0.72 - heat * 0.72)));
      if (i && k) {
        const here = i * (AROUND + 1) + k;
        const last = here - AROUND - 1;
        index.push(last - 1, last, here, last - 1, here, here - 1);
      }
    }
  }
  // The joint: two steel rings, the dark between them, and the bolts that still hold.
  const fit = (part: THREE.BufferGeometry, worn: THREE.Color, apart = 0) => {
    const start = position.length / 3;
    const [p, m] = [part.attributes.position, part.attributes.normal];
    for (let i = 0; i < p.count; i++) {
      side.fromBufferAttribute(m, i);
      push(SEAT.x + p.getX(i), SEAT.y + p.getY(i), SEAT.z + p.getZ(i), side);
      const a = Math.atan2(p.getZ(i), p.getY(i));
      // It has opened at the crown and still sits tight below.
      lift.push(apart * (0.5 + 0.5 * Math.cos(a)), 0, 0);
      clean.push(c.flange.r, c.flange.g, c.flange.b);
      const tone = 0.8 + 0.4 * lumps(a * 1.5 + 9, 3, 4);
      out.copy(worn).multiplyScalar(tone).toArray(burnt, burnt.length);
      delay.push(0.02);
    }
    const order = part.index!;
    for (let i = 0; i < order.count; i++) index.push(start + order.getX(i));
    part.dispose();
  };
  const { off, wide, lip, sprung } = JOINT;
  const drum = (r: number, length: number, x: number, sides: number) =>
    new THREE.CylinderGeometry(r, r, length, sides, 1).rotateZ(Math.PI / 2).translate(x, 0, 0);
  fit(drum(lip, wide, -off, 32), c.ring);
  fit(drum(lip, wide, off, 32), c.ring, sprung);
  // Longer than the gap, so its ends stay inside the two rings.
  fit(drum(flange + 0.01, 2 * off, 0, 32), c.gap);
  fit(drum(flange + 0.01, 0.06, off, 32), c.gap, sprung);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const at = (lip + flange) / 2;
    fit(drum(0.013, 2 * off + 0.1, 0, 6).translate(0, Math.cos(a) * at, Math.sin(a) * at), c.ring);
  }

  const geometry = new THREE.BufferGeometry();
  const rest = new Float32Array(position);
  const colour = new THREE.Float32BufferAttribute(clean, 3);
  const at = new THREE.Float32BufferAttribute(position, 3);
  geometry.setAttribute('position', at);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', colour);
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += 0.1;
  let shown = 0;
  return {
    geometry,
    set(amount) {
      if (Math.abs(amount - shown) < 0.012 && !(amount !== shown && (amount === 0 || amount === 1)))
        return;
      shown = amount;
      for (let i = 0; i < delay.length; i++) {
        const u = Math.min(1, Math.max(0, (amount - delay[i]) / 0.25));
        for (let k = 0; k < 3; k++) {
          const o = i * 3 + k;
          colour.array[o] = mix(clean[o], burnt[o], u);
          at.array[o] = rest[o] + lift[o] * u;
        }
      }
      colour.needsUpdate = at.needsUpdate = true;
    },
  };
}
