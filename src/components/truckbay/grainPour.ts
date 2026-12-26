/**
 * THE WHEAT ON ITS WAY DOWN (art entry D6): the sheet that runs off the body's
 * tail, the kernels that scatter from it, and the dust it raises.
 *
 * Every piece is placed from the plant's clock and its own number, so a held or
 * pinned moment draws the same wheat. In the docked lorry's metres, like the
 * grate. Nothing here allocates per frame.
 */
import * as THREE from 'three';
import {
  pourAt,
  POUR_SECONDS,
  restGrainTip,
  stepGrainIntake,
  TIPPER,
  type GrainIntakeNow,
} from './grainTipMotion';
import { GRATE } from './grainIntakeParts';
import { gateAngle, TIPPER_GATE } from './tipperBody';

const GRAVITY = 9.81;
/** Metres a second the wheat leaves the body's lip at, once it is running. */
const LIP_SPEED = 1.35;
/**
 * Where the lip stands and how fast the wheat leaves it, for a body up by `tilt`
 * whose gate leaves it `gap` metres to come out by.
 */
function lip(tilt: number, out: { y: number; z: number; vy: number; vz: number }, gap = 0.3) {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  // The middle of a stream that is 30 cm deep where it goes over.
  const y = TIPPER.floorY + 0.5 * Math.min(0.3, gap);
  const z = TIPPER.tailZ - 0.13 * Math.min(1, gap / 0.3);
  out.y = TIPPER.pivotY + y * c + z * s;
  out.z = TIPPER.pivotZ + z * c - y * s;
  out.vy = -LIP_SPEED * s;
  out.vz = -LIP_SPEED * c;
  return out;
}
/** Metres between the lip and the foot of the tailgate. */
const gateGap = (now: GrainIntakeNow): number =>
  TIPPER_GATE.height * Math.sin(Math.max(0, Math.min(1.4, gateAngle(now))));
const edge = { y: 0, z: 0, vy: 0, vz: 0 };
const hinge = { y: 0, z: 0, foot: 0, out: 0 };
/** Where the tailgate hangs: its hinge, how high its foot is, and metres out per metre down. */
function hangingGate(now: GrainIntakeNow, out: typeof hinge) {
  const c = Math.cos(now.tilt);
  const s = Math.sin(now.tilt);
  const a = gateAngle(now) - now.tilt;
  const { y, z, height } = TIPPER_GATE;
  out.y = TIPPER.pivotY + y * c + z * s;
  out.z = TIPPER.pivotZ + z * c - y * s;
  out.foot = out.y - height * Math.cos(a);
  out.out = Math.tan(a);
  return out;
}
/** Metres the wheat keeps clear of the gate's inside, and how far below its foot it has let go of it. */
const OFF_THE_GATE = 0.035;
const LETS_GO = 0.12;

/** Seconds for something leaving at `vy` to fall `drop` metres. */
const fallTime = (drop: number, vy: number): number =>
  (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0, drop))) / GRAVITY;

/** The place the middle of the sheet lands, lorry-local z, for a body right up. */
export function landingZ(tilt: number = TIPPER.tilt): number {
  lip(tilt, edge);
  return edge.z + edge.vz * fallTime(edge.y - GRATE.barTop, edge.vy);
}

/** How high the wheat stands over the bars for a pit this full, and how far it spreads. */
export const moundHeight = (pit: number): number => 0.7 * pit ** 0.8;
export const moundReach = (pit: number): number => 0.6 + 0.7 * Math.min(1, pit * 1.35);

const DOWN = 18;
const ROUND = 44;
/** The longest a kernel is in the air, seconds, and the longest one skips about after it. */
const IN_THE_AIR = 0.8;
const SKIPPING = 0.65;
/** Whether any wheat is falling: from the first over the lip until the last is down. */
export const wheatFalls = ({ ran }: GrainIntakeNow): boolean =>
  ran > 0.02 && (pourAt(ran) > 0 || pourAt(ran - IN_THE_AIR) > 0);
/** Seconds the front of the run takes to come to its full width: it leads with a round nose. */
const NOSE = 0.26;
/** Metres each way from the middle that a run this strong is wide. */
const spread = (pour: number): number => 0.03 + 1.09 * pour ** 0.6;
const smooth = (t: number): number => {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return u * u * (3 - 2 * u);
};

/** The falling body of wheat: a tube with a thick middle and thin sides, drawn in as it falls. */
export function createSheetGeometry(): THREE.BufferGeometry {
  const n = (DOWN + 1) * (ROUND + 1);
  const g = new THREE.BufferGeometry();
  // Four to a colour: the last says how worn to threads the wheat is there.
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['color', 4],
  ] as const)
    g.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)
    );
  const uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
  for (let j = 0; j <= DOWN; j += 1)
    for (let i = 0; i <= ROUND; i += 1)
      // Across once on the front, and once on the back.
      uv.setXY(
        j * (ROUND + 1) + i,
        i <= ROUND / 2 ? (2 * i) / ROUND : 2 - (2 * i) / ROUND,
        1 - j / DOWN
      );
  g.setAttribute('uv', uv);
  const index: number[] = [];
  for (let j = 0; j < DOWN; j += 1)
    for (let i = 0; i < ROUND; i += 1) {
      const a = j * (ROUND + 1) + i;
      const b = a + ROUND + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  g.setIndex(index);
  g.name = 'grain-sheet';
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, GRATE.z), 1.9);
  return g;
}

/**
 * Writes the fall for this moment. What is `t` seconds below the lip left it `t`
 * seconds ago, and is as much as was running then: so the first of it comes down
 * as a thin tongue and the last as threads, with nothing cut across.
 */
export function writeSheet(geometry: THREE.BufferGeometry, now: GrainIntakeNow): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  const gap = gateGap(now);
  lip(now.tilt, edge, gap);
  const bottom = GRATE.barTop * 0.5 + moundHeight(now.pit) * 0.8;
  const time = fallTime(edge.y - bottom, edge.vy);
  hangingGate(now, hinge);
  // The gate holds it in until it is under the gate's foot, so it cannot run off faster than that.
  const room = edge.z - (hinge.z - hinge.out * (hinge.y - hinge.foot)) - OFF_THE_GATE - gap * 0.3;
  const under = fallTime(edge.y - hinge.foot, edge.vy);
  if (edge.y > hinge.foot) edge.vz = -Math.min(-edge.vz, Math.max(0.12, room / under));
  for (let j = 0; j <= DOWN; j += 1) {
    const down = j / DOWN;
    const t = down * time;
    const left = now.seconds - t;
    const since = now.ran - t;
    const pour = pourAt(since);
    const nose = Math.sqrt(1 - (1 - Math.max(0, Math.min(1, since / NOSE))) ** 2);
    const speed = Math.hypot(edge.vz, edge.vy - GRAVITY * t);
    // It comes in surges, and each goes down with the wheat that is in it.
    const surge = 1 + 0.07 * Math.sin(left * 13) + 0.05 * Math.sin(left * 31 + 1);
    const half = spread(pour) * (1 - 0.34 * smooth(down)) * surge * nose;
    const thick = Math.min(
      (0.03 + 0.36 * Math.sqrt(pour)) * (LIP_SPEED / speed) ** 0.32 * surge * nose,
      // No more than the gate lets by, which spreads a little on the way.
      gap * 0.5 + 0.12 * down
    );
    const y = edge.y + edge.vy * t - 0.5 * GRAVITY * t * t;
    const z = edge.z + edge.vz * t;
    // Across the fall, in the plane it falls in.
    const oy = -edge.vz / speed;
    const oz = (edge.vy - GRAVITY * t) / speed;
    // The last of it is worn to threads; the first has its nose instead.
    const whole = smooth(pour / (since < 1 ? 0.06 : 0.34));
    for (let i = 0; i <= ROUND; i += 1) {
      const a = (i / ROUND) * Math.PI * 2;
      const across = -Math.cos(a);
      const out = Math.sin(a);
      // Ridges that run down it, and stay with the wheat that made them.
      const fold =
        1 + 0.3 * Math.sin(across * 8 + 1.3 + left * 1.7) * Math.sin(across * 15 - left * 2.3);
      const k = j * (ROUND + 1) + i;
      // Thick in the middle, and drawn out to nothing at the sides.
      const lift = Math.sign(out) * Math.abs(out) ** 1.7 * thick * fold;
      // One side reaches a little further than the other, never by the same.
      const ragged = 1 + 0.09 * Math.sin(left * 9 + across * 4) * across * across;
      const py = y + oy * lift;
      const inside = hinge.z - hinge.out * (hinge.y - py) + OFF_THE_GATE;
      const held = smooth(1 + (py - hinge.foot) / LETS_GO);
      const pz = z + oz * lift;
      position.setXYZ(k, across * half * ragged, py, pz + Math.max(0, inside - pz) * held);
      const nx = across * 0.85 + 0.3 * Math.cos(across * 15 - left * 2.3);
      const length = Math.hypot(nx, out);
      const f = length > 1e-4 ? out / length : 0;
      normal.setXYZ(k, length > 1e-4 ? nx / length : 1, oy * f, oz * f);
      const rim = across * across;
      const light = 1 - 0.13 * rim;
      color.setXYZW(k, light, light, light, whole * (1 - (0.3 + 0.25 * down) * rim * rim));
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  color.needsUpdate = true;
}

const RINGS = 16;
const STEPS = 48;
/** The heap's foot stands this far over the bars, metres, so it covers them to its edge. */
const OVER_THE_BARS = 0.03;
/** As much of the pit as this is wheat between the bars and no higher. */
const IN_THE_SLOTS = 0.14;

/** The heap over the grate, written again as it rises and as it sinks. */
export function createMoundGeometry(): THREE.BufferGeometry {
  const n = RINGS * STEPS + 1;
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'])
    g.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    );
  const uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
  const index: number[] = [];
  for (let i = 0; i < STEPS; i += 1) {
    const next = (i + 1) % STEPS;
    index.push(0, 1 + next, 1 + i);
    for (let r = 0; r + 1 < RINGS; r += 1) {
      const a = 1 + r * STEPS + i;
      const b = 1 + r * STEPS + next;
      index.push(a, b, a + STEPS, b, b + STEPS, a + STEPS);
    }
    for (let r = 1; r <= RINGS; r += 1) {
      const a = (i / STEPS) * Math.PI * 2;
      const d = (r / RINGS) * 1.3;
      uv.setXY(1 + (r - 1) * STEPS + i, Math.cos(a) * d, Math.sin(a) * d);
    }
  }
  g.setAttribute('uv', uv);
  g.setIndex(index);
  g.name = 'grain-intake-mound';
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 2);
  return g;
}

/** What stands in the pit when the last grain of a lorry has come down. */
const PEAK = (() => {
  const now: GrainIntakeNow = {
    ...restGrainTip(),
    pit: 0,
    belt: 0,
    travel: 0,
    dust: 0,
    seconds: 0,
  };
  for (let ran = 0; ran < POUR_SECONDS; ran += 0.05) {
    now.pour = pourAt(ran);
    stepGrainIntake(now, 0.05);
  }
  return now.pit;
})();
/** Metres across the heap, from the middle, a ring at `r` of `RINGS` stands; the last two make its edge. */
const ringAt = (r: number): number => (r === RINGS ? 1 : (r / (RINGS - 1)) * 0.965);
/** How steeply wheat lies when it is running down into a hole. */
const RUNS_AT = 0.52;

/**
 * The top of the wheat `u` of the way out (0 the middle, 1 the edge) at the
 * angle `a`, metres from the ground. While it is `fed` it is a heap. After that
 * the pit draws it down through the bars from the middle: a hole that widens,
 * its sides as steep as wheat runs, until only the rim is left and goes too.
 */
export function moundSurface(u: number, a: number, pit: number, fed: boolean): number {
  const full = fed ? pit : PEAK;
  const slots = smooth(full / IN_THE_SLOTS);
  const under = GRATE.floorY - 0.03;
  const foot = under + (GRATE.barTop + OVER_THE_BARS - under) * slots;
  // Uneven, or its edge between the bars would be ruled with a compass.
  const rough =
    0.5 * Math.sin(5 * a + 7 * u) + 0.3 * Math.sin(11 * a - 9 * u + 2) + 0.4 * Math.sin(2 * a + 1);
  let top = foot + moundHeight(full) * (1 - u) ** 1.12 + 0.028 * rough * u * (1 - u) * 2;
  if (!fed) {
    const gone = Math.max(0, 1 - pit / PEAK) ** 0.62;
    const deep = moundHeight(PEAK) + 0.2 - gone * (moundHeight(PEAK) + 1.16);
    // It never goes evenly: towards the end what is left lies in patches.
    const uneven = (0.05 + 0.4 * gone * gone) * (rough + 0.45 * Math.sin(3 * a + 4));
    top = Math.min(top, deep + (u * moundReach(PEAK) + uneven) * RUNS_AT);
  }
  // The edge lies on the bars, not down between them, where each bar would cut it to a tooth.
  return Math.max(under, u >= 1 ? Math.min(top, GRATE.barTop - 0.004) : top);
}
/** Whether what is in the pit is being added to, and not only drawn away. */
export const heapIsFed = ({ ran }: GrainIntakeNow): boolean => ran > 0 && ran < POUR_SECONDS * 0.93;

export function writeMound(geometry: THREE.BufferGeometry, now: GrainIntakeNow): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const { pit } = now;
  const fed = heapIsFed(now);
  // Once it is no longer fed it sinks where it lies: its edge does not run in to the middle.
  const reach = moundReach(fed ? pit : PEAK);
  position.setXYZ(0, 0, moundSurface(0, 0, pit, fed), 0);
  normal.setXYZ(0, 0, 1, 0);
  for (let r = 1; r <= RINGS; r += 1) {
    const u = ringAt(r);
    const v = Math.min(u, 0.93);
    for (let i = 0; i < STEPS; i += 1) {
      const a = (i / STEPS) * Math.PI * 2;
      const d = reach * u * (1 + (0.05 * Math.sin(3 * a + 1) + 0.035 * Math.sin(7 * a)) * u);
      const k = 1 + (r - 1) * STEPS + i;
      const c = Math.cos(a);
      const s = Math.sin(a);
      position.setXYZ(k, c * d * 1.18, moundSurface(u, a, pit, fed), s * d);
      const out =
        (moundSurface(v + 0.03, a, pit, fed) - moundSurface(v - 0.03, a, pit, fed)) /
        (0.06 * reach);
      const round =
        (moundSurface(v, a + 0.05, pit, fed) - moundSurface(v, a - 0.05, pit, fed)) / (0.1 * d);
      const nx = -out * c + round * s;
      const nz = -out * s - round * c;
      const length = Math.hypot(nx, 1, nz);
      normal.setXYZ(k, nx / length, 1 / length, nz / length);
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
}

const scatter = (n: number): number => {
  let h = Math.imul(n ^ 0x5bd1e995, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x9e3779b1);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
};

/** Loose kernels: drawn three times their size, so one is a pixel across the yard. */
export const KERNELS = {
  /** In the air, and lying on the bars from the lorries before. */
  falling: 220,
  count: 330,
  shape: new THREE.OctahedronGeometry(1, 1).scale(0.009, 0.017, 0.009),
} as const;

const at = new THREE.Vector3();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const tumble = new THREE.Euler();
const matrix = new THREE.Matrix4();

/** Kernels off the fall's edges, the ones that skip off the heap and the bars, and the ones left on the bars. */
export function poseKernels(mesh: THREE.InstancedMesh, seconds: number, now: GrainIntakeNow): void {
  lip(now.tilt, edge);
  const landing = GRATE.barTop + moundHeight(now.pit) * 0.7;
  const time = fallTime(edge.y - landing, edge.vy);
  const land = edge.z + edge.vz * time;
  const reach = moundReach(now.pit);
  for (let k = 0; k < KERNELS.falling; k += 1) {
    const skips = k % 5 < 2;
    const life = skips
      ? SKIPPING * (0.65 + 0.35 * scatter(k + 31))
      : time * (0.95 + 0.15 * scatter(k + 31));
    const beat = seconds / life + scatter(k);
    const age = (beat % 1) * life;
    const seed = k + 977 * (Math.floor(beat) % 61);
    // As many as there was wheat to shed them, when they left it.
    const pour = pourAt(now.ran - age - (skips ? time : 0));
    let shown = pour > scatter(k + 5000) * 0.95 ? 0.75 + 0.6 * scatter(k + 90) : 0;
    if (skips) {
      const a = scatter(seed + 7) * Math.PI * 2;
      const speed = 0.7 + 1.1 * scatter(seed + 13);
      at.set(
        (scatter(seed + 3) - 0.5) * 1.5 + Math.cos(a) * speed * age,
        landing + (1.1 + 1.0 * scatter(seed + 17)) * age - 0.5 * GRAVITY * age * age,
        land + Math.sin(a) * 0.25 * reach + Math.sin(a) * speed * age
      );
      if (at.y < GRATE.barTop) shown = 0;
    } else {
      const s = k % 2 ? 1 : -1;
      const wide = spread(pour);
      const x =
        k % 5 === 4 ? s * scatter(seed + 3) * wide : s * wide * (0.8 + 0.2 * scatter(seed + 3));
      at.set(
        x + s * (scatter(seed + 9) - 0.6) * 0.45 * age,
        edge.y + (edge.vy + 0.25 * scatter(seed + 19)) * age - 0.5 * GRAVITY * age * age,
        edge.z + edge.vz * (0.75 + 0.55 * scatter(seed + 23)) * age
      );
    }
    tumble.set(seed % 7, seconds * (3 + (k % 5)), seed % 3);
    turn.setFromEuler(tumble);
    mesh.setMatrixAt(k, matrix.compose(at, turn, size.setScalar(shown)));
  }
  for (let k = KERNELS.falling; k < KERNELS.count; k += 1) {
    leftOnBars(k, at);
    tumble.set(Math.PI / 2, 0, scatter(k + 77) * 3);
    turn.setFromEuler(tumble);
    mesh.setMatrixAt(k, matrix.compose(at, turn, size.setScalar(0.62 + 0.3 * scatter(k + 90))));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/** Where kernel `k` lies on top of a bar, thicker near where the wheat comes down. */
export function leftOnBars(k: number, out: THREE.Vector3): THREE.Vector3 {
  const { z, halfLength: l, barTop, bars } = GRATE;
  const a = scatter(k + 11) * Math.PI * 2;
  const far = 1.25 * Math.sqrt(scatter(k + 12));
  const pitch = (2 * l) / bars;
  const bar = Math.floor((landingZ() + Math.sin(a) * far * 0.9 - z + l) / pitch);
  return out.set(
    Math.cos(a) * far * 1.18,
    barTop + 0.0055,
    z - l + (Math.max(0, Math.min(bars - 1, bar)) + 0.5) * pitch + (scatter(k + 13) - 0.5) * 0.012
  );
}

/** Soft puffs of pale dust, each a card that faces the eye (`createDustMaterial`). */
export const DUST = { count: 26, shape: new THREE.PlaneGeometry(2.6, 2.6) } as const;
const DUST_SECONDS = 3.4;
const TOWARD = new THREE.Vector3(0, 0, 1);
const spin = new THREE.Quaternion();
const spun = new THREE.Quaternion();

/**
 * Dust that rolls out over the kerb and rises. `seconds` since the pour began
 * decide which puffs have started, and a puff that has started lives its life
 * out, so the last of it hangs after the wheat has stopped.
 */
export function poseDust(
  mesh: THREE.InstancedMesh,
  seconds: number,
  strength: number,
  facing: THREE.Quaternion
): void {
  for (let k = 0; k < DUST.count; k += 1) {
    const beat = seconds / DUST_SECONDS + (k + 0.6 * scatter(k + 400)) / DUST.count;
    const life = beat % 1;
    const seed = k + 131 * (Math.floor(beat) % 53);
    const side = k % 2 ? 1 : -1;
    const roll = 1 - (1 - life) ** 2;
    at.set(
      side * (0.35 + 0.75 * scatter(seed + 3) + 1.15 * roll * (0.6 + 0.6 * scatter(seed + 5))),
      0.25 + 0.5 * scatter(seed + 9) + 1.15 * life * (0.5 + 0.7 * scatter(seed + 11)),
      GRATE.z + (scatter(seed + 21) - 0.5) * 1.3 + 0.35 * roll * (scatter(seed + 27) - 0.3)
    );
    const swell = Math.sin(Math.PI * Math.min(1, life * 1.15)) * strength;
    spun.copy(facing).multiply(spin.setFromAxisAngle(TOWARD, scatter(seed + 33) * 6.28 + life));
    size.setScalar(swell > 0.01 ? (0.35 + 0.85 * roll) * (0.35 + 0.65 * swell) : 0);
    mesh.setMatrixAt(k, matrix.compose(at, spun, size));
  }
  mesh.instanceMatrix.needsUpdate = true;
}
