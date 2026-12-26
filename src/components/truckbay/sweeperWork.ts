/**
 * SWEEPING UP ROUND THE GRATE (art entry D6): what the yard broom does at any
 * second, and the wheat that has gone over the kerb.
 *
 * Two frames. The broom and the hands are in the sweeper's own: +z ahead, +x to
 * their left, y from the ground. The spilt wheat is in the docked lorry's, like
 * the grate. Everything follows from the clock it is given.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { grasp } from '../workers/postJobs';
import type { WorkerSteps } from '../workers/workerFootwork';
import { ANKLE_BACK, STAND_TOES, STAND_WIDTH } from '../../simulation/footsteps';
import { walkStyleOf } from '../../simulation/walkStyles';
import { GRATE } from './grainIntakeParts';
import { joinParts } from './hollowTrailerParts';

/** Beside the grate, two metres clear of the lorry's side, facing the kerb. */
export const SWEEPER = { x: 3.2, z: -3.7, yaw: -Math.PI / 2 - 0.16, id: 'yard-sweeper' } as const;

/** The broom: its stick, where the two hands hold it, and how far it leans when it is flat on the ground. */
export const BROOM = {
  length: 1.46,
  front: 0.9,
  rear: 1.3,
  lean: 0.62,
  headWidth: 0.46,
} as const;

/** Metres from the knuckles to the stick: out of the palm, and back towards the wrist. */
const HOLD = { under: 0.02, past: -0.066 } as const;

/** Seconds of one push and its return, and of a spell at work with the rest after it. */
const STROKE = 1.9;
const SPELL = 34;
const REST = 9;

type Spot = { x: number; y: number; z: number };
export interface BroomCue extends FlourTestCue {
  /** The bristles' foot, and the way the stick goes up from it (length 1). */
  readonly foot: Spot;
  readonly up: Spot;
  /** 0 leaning on the broom, 1 at work. */
  busy: number;
}
export const createBroomCue = (): BroomCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 1,
  carries: true,
  fromBody: true,
  bare: true,
  foot: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  busy: 0,
});

const smooth = (t: number): number => {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Whether a spell of sweeping is on at this second, for somebody whose place is clear. */
export const sweepingAt = (seconds: number): boolean =>
  ((seconds % (SPELL + REST)) + SPELL + REST) % (SPELL + REST) < SPELL;

/** How far back they go while a body goes up, metres; and the seconds it takes, one foot and then the other. */
export const BACK_OFF = 0.62;
export const BACK_OFF_SECONDS = 1.7;
/** After the last grain: a breath, the way back to the kerb, and three strokes along it. */
const BREATH = 0.5;
const LAST_STROKES = [BREATH + BACK_OFF_SECONDS, BREATH + BACK_OFF_SECONDS + 3 * STROKE] as const;
/** Whether they stand off: from when the body leaves its rest until a breath after the last grain. */
export const standsOff = (tilt: number, sinceLast: number): boolean =>
  tilt > 0.01 && sinceLast < BREATH;
/** Whether the strokes that follow a load are on, `sinceLast` seconds after its last grain. */
export const sweepsAfter = (sinceLast: number): boolean =>
  sinceLast >= LAST_STROKES[0] && sinceLast < LAST_STROKES[1];

export const createSweeperSteps = (): WorkerSteps => ({
  feet: [0, 1].map((i) => ({
    x: (i ? -1 : 1) * STAND_WIDTH,
    y: 0,
    z: -ANKLE_BACK,
    yaw: (i ? -1 : 1) * STAND_TOES,
    pitch: 0,
    lift: 0,
    swing: 0,
    seat: 0,
  })) as unknown as WorkerSteps['feet'],
  stride: 0,
  even: 0,
  walk: 0,
  carried: 0,
  lean: 0,
  look: 0,
  speed: 0,
  grip: 1,
  style: walkStyleOf(SWEEPER.id),
});

/**
 * The feet for somebody `back` of the way (0..1) through standing off: the left
 * goes in the first half and the right in the second, and each stays on its
 * print while the body passes over it. Returns the body's metres back.
 */
export function stepOff(steps: WorkerSteps, back: number): number {
  const body = smooth(back) * BACK_OFF;
  for (let i = 0; i < 2; i += 1) {
    const u = Math.max(0, Math.min(1, back * 2 - i));
    const foot = steps.feet[i];
    foot.z = body - smooth(u) * BACK_OFF - ANKLE_BACK;
    foot.lift = 0.055 * Math.sin(Math.PI * u) ** 2;
    foot.swing = u > 0 && u < 1 ? u : 0;
  }
  // Read by the body to know that something has moved.
  (steps as { stride: number }).stride = back * 2;
  return body;
}

/**
 * The broom at `seconds`, `busy` of the way from leaning on it to sweeping.
 * Pushed out along the ground, lifted a little, drawn back, and set down a
 * hand's width further along. `carried` lifts it off the ground for a step.
 */
export function sampleBroom(cue: BroomCue, seconds: number, busy: number, carried = 0): void {
  const beat = seconds / STROKE;
  const lap = Math.floor(beat);
  const t = beat - lap;
  const pushed = t < 0.5 ? smooth(t / 0.5) : 1 - smooth((t - 0.5) / 0.44);
  const lifted = t < 0.5 ? 0 : Math.sin(Math.PI * Math.min(1, (t - 0.5) / 0.44)) ** 2;
  const lane = (n: number) => Math.abs((((n % 8) + 8) % 8) - 4) / 4 - 0.5;
  const across = mix(lane(lap), lane(lap + 1), smooth((t - 0.55) / 0.4));
  const w = smooth(busy);
  const { foot, up, state } = cue;
  foot.x = mix(-0.06, -0.08 + across * 0.64, w);
  foot.y = 0.045 * lifted * w + 0.05 * carried;
  foot.z = mix(0.36, 0.86 + 0.36 * pushed, w);
  // The stick's top stays by the right hip while the head goes out and back.
  const lean = mix(0.07, BROOM.lean + 0.07 * pushed, w);
  const side = mix(0, -0.07 - across * 0.22, w);
  up.x = Math.sin(side);
  up.y = Math.cos(lean) * Math.cos(side);
  up.z = -Math.sin(lean) * Math.cos(side);
  const grip = (at: number): [number, number, number] => [
    foot.x + up.x * at,
    foot.y + up.y * at,
    foot.z + up.z * at,
  ];
  // Both palms over the stick, thumbs towards its top; at rest one above the other.
  const rear = grasp(grip(mix(1.27, BROOM.rear, w)), [-up.x, -up.y, -up.z], [0.8, 0.25, 0.3], 0.86);
  const front = grasp(
    grip(mix(1.13, BROOM.front, w)),
    [up.x, up.y, up.z],
    [-0.75, -0.25, 0.3],
    0.84
  );
  for (const [to, from] of [
    [state.right, rear],
    [state.left, front],
  ] as const) {
    [to.x, to.y, to.z, to.fx, to.fy, to.fz, to.px, to.py, to.pz, to.curl] = from;
    // The hand is placed by its knuckles: the stick lies in the fist, not in the bone.
    to.x += to.fx * HOLD.past - to.px * HOLD.under;
    to.y += to.fy * HOLD.past - to.py * HOLD.under;
    to.z += to.fz * HOLD.past - to.pz * HOLD.under;
  }
  state.lean = mix(0.05, 0.2 + 0.13 * pushed, w);
  state.twist = mix(0, -0.22 + across * 0.2, w);
  state.lookYaw = mix(0, Math.atan2(foot.x, foot.z) * 0.8, w);
  state.lookPitch = mix(0.08, 0.5, w);
  cue.seconds = seconds;
  cue.busy = busy;
}

let broom: THREE.BufferGeometry | undefined;
/** A yard broom, its stick along +y from the bristles' foot, the head flat when the stick leans at work. */
export function broomGeometry(): THREE.BufferGeometry {
  if (broom) return broom;
  const head = new PlotGeometry();
  const w = BROOM.headWidth;
  head.box([w, 0.04, 0.06], [0, 0.1, 0], '#8a6a43');
  // Bristles: tufts in two rows, splayed a little to the front and back.
  for (let i = 0; i < 12; i += 1)
    for (const row of [-1, 1])
      head.beam(
        [((i + 0.5) / 12 - 0.5) * (w - 0.02), 0.085, row * 0.014],
        [((i + 0.5) / 12 - 0.5) * (w + 0.02), 0, row * 0.036],
        0.032,
        (i + row) % 3 ? '#6d4a2c' : '#5b3c24'
      );
  // The iron stay the stick goes into.
  head.box([0.05, 0.03, 0.05], [0, 0.13, 0], '#4c5154');
  const shape = head.finish().rotateX(BROOM.lean + 0.03);
  const stick = new PlotGeometry();
  const long = BROOM.length - 0.1;
  stick.add(
    new THREE.CylinderGeometry(0.0135, 0.0145, long, 8).translate(0, 0.1 + long / 2, 0),
    '#b08d5c'
  );
  broom = joinParts([shape, stick.finish()], 'yard-broom');
  return broom;
}

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const basis = new THREE.Matrix4();
/** Puts the broom where the hands have it, in the sweeper's own frame. */
export function poseBroom(mesh: THREE.Object3D, { foot, up }: BroomCue): void {
  mesh.position.set(foot.x, foot.y + 0.012, foot.z);
  Y.set(up.x, up.y, up.z).normalize();
  X.set(1, 0, 0).addScaledVector(Y, -Y.x).normalize();
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z.crossVectors(X, Y)));
}

const scatter = (n: number): number => {
  let h = Math.imul(n ^ 0x3c6ef372, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x9e3779b1);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
};
/** Loose grains round the kerb, half as big again as life so they show at a man's height. */
export const SPILL = {
  count: 1300,
  shape: new THREE.OctahedronGeometry(1, 0).scale(0.0085, 0.0048, 0.0046),
} as const;

/**
 * Where grain number `i` lies: thick at the kerb's foot, thinner outward, some
 * on the kerb itself, and a line of it that the broom is bringing in.
 */
export function spiltAt(i: number, out: THREE.Vector3): THREE.Vector3 {
  const { z, halfLength: l, halfWidth: w, barTop, kerb } = GRATE;
  const r = (n: number) => scatter(i * 7 + n);
  const kind = i % 10;
  if (kind < 4) {
    // The broom's line, in front of the sweeper.
    const along = (r(1) - 0.5) * 1.5;
    out.set(
      w + kerb + 0.09 + 0.05 * Math.sin(along * 4) + 0.16 * (r(2) * r(3)),
      0.018 + 0.012 * r(4) * (1 - Math.abs(along) / 0.8),
      SWEEPER.z - 0.18 + along
    );
    return out;
  }
  const top = kind === 4;
  const off = top ? 0.015 + 0.07 * r(1) : kerb + 0.012 + 0.8 * (r(1) * r(2)) ** 1.35;
  // Three sides: the fourth is under the store.
  const long = 2 * w + 4 * l;
  const s = r(3) * long;
  if (s < 2 * w) out.set(s - w, 0, z + l + off);
  else {
    const side = s < 2 * w + 2 * l ? 1 : -1;
    out.set(side * (w + off), 0, z - l + ((s - 2 * w) % (2 * l)));
  }
  out.y = top ? barTop + 0.017 : 0.018;
  return out;
}
