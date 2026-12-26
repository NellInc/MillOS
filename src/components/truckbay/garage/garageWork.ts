/**
 * What is going on in the garage at any second (art entry D12): the crane with an
 * engine on its hook, the hand who works it from the pendant, and the fitter at
 * the lorry's open hub. Functions of one clock, so a pause and a replay agree.
 */
import * as THREE from 'three';
import { GARAGE } from '../../../constants/garageLayout';
import { STAND_TOES, STAND_WIDTH, ANKLE_BACK } from '../../../simulation/footsteps';
import { walkStyleOf } from '../../../simulation/walkStyles';
import { createFlourTestState, type FlourTestCue, type TestHand } from '../../workers/flourTest';
import { grasp } from '../../workers/postJobs';
import type { WorkerSteps } from '../../workers/workerFootwork';

const G = GARAGE;
const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Starts and stops with no jolt. */
const ease = (t: number, from: number, to: number) => {
  const s = clamp((t - from) / (to - from));
  return s * s * s * (s * (s * 6 - 15) + 10);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Heights of the crane: the girder's underside, and hook to sump with the slings between. */
export const CRANE = { girder: 4.88, sling: 1.62, carry: 1.95 } as const;

/**
 * One round: the engine goes over to the stand, is worked on, and comes back.
 * [lifts from, clear of the floor, sets off, arrives, lowers from, is down].
 */
const OVER = [3, 14, 12, 31, 29, 41] as const;
const BACK = [51, 62, 60, 79, 77, 89] as const;
export const CRANE_ROUND = 94;

export interface CraneNow {
  /** Where the hoist is across the building, and the bridge along it. */
  x: number;
  z: number;
  /** The hook's height. */
  hook: number;
  /** The load's swing, radians, positive to +x. */
  swing: number;
  /** Whether the hand is on the button. */
  runs: boolean;
}
export const createCrane = (): CraneNow => ({ x: 0, z: 0, hook: 0, swing: 0, runs: false });

const along = (t: number) => ease(t, OVER[2], OVER[3]) - ease(t, BACK[2], BACK[3]);
export function sampleCrane(seconds: number, out: CraneNow): CraneNow {
  const t = ((seconds % CRANE_ROUND) + CRANE_ROUND) % CRANE_ROUND;
  const over = along(t);
  out.x = mix(G.cradle.x, G.stand.x, over);
  out.z = mix(G.cradle.z, G.stand.z, over);
  const up =
    ease(t, OVER[0], OVER[1]) -
    ease(t, OVER[4], OVER[5]) +
    ease(t, BACK[0], BACK[1]) -
    ease(t, BACK[4], BACK[5]);
  const rest = mix(G.cradle.top, G.stand.top, over);
  out.hook = CRANE.sling + mix(rest, CRANE.carry, up);
  // It lags as the hoist sets off, runs ahead as it stops, and goes on swinging a little.
  const h = 0.4;
  const pull = ((along(t + h) - 2 * over + along(t - h)) / (h * h)) * (G.stand.x - G.cradle.x);
  const ring = (from: number) =>
    t > from ? Math.exp(-(t - from) / 4.5) * Math.sin((t - from) * 1.95) : 0;
  out.swing =
    (-0.5 * pull +
      0.022 * (ring(OVER[2] + 2) + ring(OVER[3] - 2) - ring(BACK[2] + 2) - ring(BACK[3] - 2))) *
    up;
  out.runs = t < OVER[5] ? t > OVER[0] : t > BACK[0] && t < BACK[5];
  return out;
}

// ---- The two who work here ----

export interface GarageCue extends FlourTestCue {
  /** The tool: where its socket is and which way its handle goes, in the fitter's own frame. */
  readonly tool: { x: number; y: number; z: number; up: THREE.Vector3 };
}
export const createGarageCue = (): GarageCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 1,
  carries: true,
  fromBody: true,
  bare: true,
  tool: { x: 0, y: 0, z: 0, up: new THREE.Vector3(0, 1, 0) },
});

/** Both feet on the ground, one a little ahead: somebody who leans into what they do. */
export function createStance(id: string, stride: number, bend: number): WorkerSteps {
  return {
    feet: [0, 1].map((i) => ({
      x: (i ? -1 : 1) * (STAND_WIDTH + 0.03),
      y: 0,
      z: -ANKLE_BACK + (i ? -0.5 : 0.5) * stride,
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
    style: walkStyleOf(id),
    bend,
  };
}

type Grip = ReturnType<typeof grasp>;
/** The knuckles are placed, and the bar lies in the fist behind them. */
function put(to: TestHand, from: Grip) {
  [to.x, to.y, to.z, to.fx, to.fy, to.fz, to.px, to.py, to.pz, to.curl] = from;
  to.x += to.fx * -0.066 - to.px * 0.02;
  to.y += to.fy * -0.066 - to.py * 0.02;
  to.z += to.fz * -0.066 - to.pz * 0.02;
}

/** One pull and its way back; pulls on a nut; then on to the next but two, as a wheel is done. */
export const PULL = 2.3;
export const PULLS = 4;
const MOVE = 2.2;
export const NUT = PULL * PULLS + MOVE;
/** The hub before the fitter, in their own frame: how far ahead of them, and how high. */
export interface HubAhead {
  readonly ahead: number;
  readonly height: number;
  readonly studs: number;
  readonly count: number;
}
const nutAt = (n: number, hub: HubAhead) => {
  const a = (((n * 3) % hub.count) / hub.count) * Math.PI * 2 + 0.2;
  // The studs go round the axle, which runs away from the fitter; their right is the lorry's nose.
  return [-Math.cos(a) * hub.studs, hub.height + Math.sin(a) * hub.studs] as const;
};
export function sampleFitter(cue: GarageCue, seconds: number, hub: HubAhead): void {
  const n = Math.floor(seconds / NUT);
  const t = seconds - n * NUT;
  const pulling = Math.min(t, PULL * PULLS - 1e-6);
  const beat = pulling % PULL;
  const down = t < PULL * PULLS ? ease(beat, 0.15, 1.15) - ease(beat, 1.35, 2.05) : 0;
  const move = ease(t, PULL * PULLS + 0.5, NUT - 0.35);
  const off = Math.sin(Math.PI * clamp((t - PULL * PULLS - 0.1) / (MOVE - 0.2))) ** 2;
  const from = nutAt(n, hub);
  const to = nutAt(n + 1, hub);
  const { state, tool } = cue;
  tool.x = mix(from[0], to[0], move);
  tool.y = mix(from[1], to[1], move);
  tool.z = hub.ahead - 0.07 - 0.1 * off;
  // The handle comes down through level on the fitter's right.
  const angle = mix(0.62, -0.22, down);
  tool.up.set(-Math.cos(angle), Math.sin(angle), -0.12).normalize();
  const { up } = tool;
  const spot = (reach: number): [number, number, number] => [
    tool.x + up.x * reach,
    tool.y + up.y * reach,
    tool.z - 0.03 + up.z * reach,
  ];
  const dir: [number, number, number] = [up.x, up.y, up.z];
  put(state.right, grasp(spot(0.5), dir, [0, -0.25, 1], 0.9));
  put(state.left, grasp(spot(0.33), dir, [0.1, -0.2, 1], 0.88));
  // Bent to the pull, half up again between one nut and the next.
  state.lean = 0.3 + 0.16 * down - 0.14 * off;
  state.twist = -0.12 - 0.24 * down;
  state.lookYaw = Math.atan2(tool.x, tool.z);
  state.lookPitch = 0.55;
  cue.seconds = seconds;
}

const reach = new THREE.Vector3();
const palm = new THREE.Vector3();
/** The pendant in the crane hand's right fist, in their own frame. */
export const PENDANT = { x: -0.17, y: 1.16, z: 0.34 } as const;
export function sampleCraneHand(
  cue: GarageCue,
  crane: CraneNow,
  /** How far the button is down and the free hand up, eased by the caller. */
  busy: number,
  seconds: number
): void {
  const { state } = cue;
  const { craneHand } = G;
  const dx = crane.x - craneHand.x;
  const dz = crane.z - craneHand.z;
  const turn = Math.atan2(dx, dz) - craneHand.yaw;
  const sin = Math.sin(craneHand.yaw);
  const cos = Math.cos(craneHand.yaw);
  put(state.right, grasp([PENDANT.x, PENDANT.y, PENDANT.z], [0, -1, 0.1], [0.75, 0, 0.6], 0.72));
  // The other hand goes out towards the load, palm to it, and falls again when it is down.
  const w = busy * busy * (3 - 2 * busy);
  const ahead = [dx * cos - dz * sin, dx * sin + dz * cos];
  const far = Math.hypot(ahead[0], ahead[1]) || 1;
  const drift = 0.02 * Math.sin(seconds * 1.7);
  const { left } = state;
  left.x = mix(0.26, 0.2 + (ahead[0] / far) * 0.3, w);
  left.y = mix(0.82, 1.24 + drift, w);
  left.z = mix(0.05, 0.16 + (ahead[1] / far) * 0.32, w);
  reach.set(mix(-0.02, 0.1, w), mix(-0.98, 0.9, w), mix(0.18, 0.35, w)).normalize();
  palm.set(mix(-1, ahead[0] / far, w), 0, mix(0.05, ahead[1] / far, w));
  palm.addScaledVector(reach, -palm.dot(reach)).normalize();
  left.fx = reach.x;
  left.fy = reach.y;
  left.fz = reach.z;
  left.px = palm.x;
  left.py = palm.y;
  left.pz = palm.z;
  left.curl = mix(0.28, 0.12, w);
  const look = Math.max(-0.95, Math.min(0.95, turn));
  // They lean to the load as it goes, and turn with it from the hips.
  state.lean = 0.02 + 0.07 * w;
  state.twist = look * 0.62;
  state.lookYaw = look;
  state.lookPitch = mix(0.3, 0.06, clamp((crane.hook - 2.1) / 0.7));
  cue.seconds = seconds;
}
