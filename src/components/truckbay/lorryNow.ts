/**
 * What each dock's lorry is seen to be doing (art entries D4 and A23), and the
 * one step that turns the plant's pose into the drawn one.
 *
 * The visual term `lorryVisitDrawn` set to 0 draws each lorry where the controller
 * has it, for comparing.
 *
 * `setVisualTerm('lorryVisitAt', 24)` stands both lorries at that second of the
 * drawn visit, for a picture; 1 lets them drive.
 *
 * Only what is drawn: the phase, the service step and everything the plant reads
 * stay the controller's.
 */
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { positionRegistry } from '../../utils/positionRegistry';
import type { TruckControllerState } from './truckController';
import {
  lorryPlan,
  beatStart,
  planBeat,
  planPose,
  visitSecond,
  type LorryBeat,
  type LorryPlan,
  type LorryPose,
} from './lorryVisitPlan';
import type { TruckAnimState, TruckPhase } from './useTruckPhysics';

type Dock = 'shipping' | 'receiving';

export const LORRY_VISIT_DRAWN = visualTerm('lorryVisitDrawn');
const HELD_AT = visualTerm('lorryVisitAt');

export interface LorryNow {
  /** Whether the drawn visit is what is on the screen, and whether it is standing for a picture. */
  drawn: boolean;
  held: boolean;
  /** The plant has let it go, and the last of it is still to be seen going into the tunnel's dark. */
  rolling: boolean;
  seconds: number;
  /** What it is at, and for how many seconds; null while the controller's pose is drawn. */
  beat: LorryBeat | null;
  since: number;
}
const blank = (): LorryNow => ({
  drawn: false,
  held: false,
  rolling: false,
  seconds: 0,
  beat: null,
  since: 0,
});
/** Written once a frame by the truck bay, read by the arms, the cab and the sounds. */
export const LORRY_NOW: Readonly<Record<Dock, LorryNow>> = {
  shipping: blank(),
  receiving: blank(),
};

/** The visit drawn at a dock, or null where the controller's own path is drawn. */
export function drawnPlan(dock: Dock): LorryPlan | null {
  if (LORRY_VISIT_DRAWN.value < 1) return null;
  const stops = artOn('D4');
  if (dock === 'shipping') return stops ? lorryPlan(dock, true) : null;
  // The stop at the receiving arm rides on A23's shorter path: that is where its time comes from.
  return artOn('A23') ? lorryPlan(dock, stops) : null;
}

const clock = { seconds: 0, rate: 0 };
const pose: LorryPose = {
  x: 0,
  z: 0,
  yaw: 0,
  trailerYaw: 0,
  steer: 0,
  travel: 0,
  speed: 0,
  acceleration: 0,
};
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** The place and heading in `pose`, on the ground of the dock's own yard. */
function put(dock: Dock, state: TruckAnimState) {
  const turned = dock === 'receiving';
  state.x = turned ? -pose.x : pose.x;
  state.z = turned ? -pose.z : pose.z;
  state.rotation = turn(pose.yaw + (turned ? Math.PI : 0));
  state.trailerAngle = state.articulation = turn(pose.trailerYaw - pose.yaw);
}

/**
 * Puts the drawn lorry's place, wheels and lamps into `state`, which already has
 * the controller's. Returns how far its wheels have rolled, or null where the
 * controller's lorry is the one drawn. `elapsed` is the plant's seconds since the
 * last picture; only a lorry the plant has already let go is moved by them.
 */
export function seeLorry(
  dock: Dock,
  truck: TruckControllerState,
  state: TruckAnimState,
  holding: boolean,
  frozen: boolean,
  elapsed = 0
): number | null {
  const now = LORRY_NOW[dock];
  const plan = drawnPlan(dock);
  now.drawn = plan !== null;
  now.held = plan !== null && HELD_AT.value !== 1;
  now.rolling = false;
  if (!plan || (!truck.active && !now.held)) {
    now.beat = null;
    now.drawn = false;
    now.seconds += elapsed;
    if (!plan || now.seconds < plan.gone - 1 || now.seconds > plan.lost) {
      now.seconds = 0;
      return null;
    }
    now.rolling = true;
    planPose(plan, now.seconds, pose);
    put(dock, state);
    return pose.travel;
  }
  visitSecond(truck, clock);
  if (now.held) {
    clock.seconds = HELD_AT.value;
    clock.rate = 1;
  }
  const { seconds } = clock;
  const rate = frozen ? 0 : clock.rate;
  planPose(plan, seconds, pose);
  const beat = planBeat(plan, seconds);
  now.seconds = seconds;
  now.beat = beat;
  now.since = seconds - beatStart(plan, seconds);
  put(dock, state);
  state.speed = pose.speed * rate;
  state.steeringAngle = pose.steer;
  if (beat === 'docked') return pose.travel;
  const blink = Math.floor(seconds * 2.6) % 2 === 0;
  const waiting = beat === 'at-arm' || beat === 'on-scale' || beat === 'changing';
  state.brakeLights = holding || waiting || pose.acceleration * Math.sign(pose.speed || 1) < -0.3;
  state.reverseLights =
    !holding && (beat === 'backing' || (beat === 'changing' && now.since > 0.6));
  // He signals from the scale until he is round, and shows both sides while he backs.
  const left =
    beat === 'backing' ||
    ((beat === 'turning' || beat === 'on-scale') && pose.z < 114) ||
    (beat === 'leaving' && pose.z < 92);
  const right = beat === 'backing';
  state.leftSignal = !holding && left && blink;
  state.rightSignal = !holding && right && blink;
  state.cabRoll = Math.max(-0.05, Math.min(0.05, pose.steer * pose.speed * 0.03));
  state.cabPitch = Math.max(-0.05, Math.min(0.05, -pose.acceleration * rate * 0.022));
  state.throttle =
    holding || frozen
      ? 0
      : Math.min(1, Math.abs(state.speed) / 18 + Math.max(0, pose.acceleration) * 0.08);
  return pose.travel;
}

/** Metres a second at which the lorry seen at a dock is moving; 0 where the controller's own is drawn. */
export function drawnLorrySpeed(dock: Dock, truck: TruckControllerState): number {
  const plan = drawnPlan(dock);
  if (!plan || !truck.active) return 0;
  visitSecond(truck, clock);
  return Math.abs(planPose(plan, clock.seconds, pose).speed * clock.rate);
}

/** The step whose sound goes with what is seen: the brakes, the reverse, the engine. */
export function heardPhase(dock: Dock, phase: TruckPhase): TruckPhase {
  switch (LORRY_NOW[dock].beat) {
    case 'road':
      return 'entering';
    case 'braking':
      return 'slowing';
    case 'at-arm':
    case 'on-scale':
    case 'changing':
      return 'stopping_to_back';
    case 'onto-scale':
    case 'turning':
      return 'turning_in';
    case 'backing':
      return 'backing';
    default:
      return phase;
  }
}

const ahead: LorryPose = { ...pose };
const HALF_WIDTH = 1.3;
const meets = (px: number, pz: number, r: number, yaw: number, front: number, back: number) => {
  const along = px * Math.sin(yaw) + pz * Math.cos(yaw);
  const across = px * Math.cos(yaw) - pz * Math.sin(yaw);
  const a = along - Math.max(-back, Math.min(front, along));
  const b = across - Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, across));
  return Math.hypot(a, b) < r;
};
/** Seconds of its visit a lorry looks ahead for a forklift, and how near one may stand. */
const LOOK_AHEAD = 2.5;
const FORKLIFT = 1.9;
/**
 * Whether a forklift the player drives, or has left, stands where the drawn lorry
 * is about to be. It holds the plant's lorry, as one before the plant's own path
 * does (`manualForkliftInTruckPath`).
 */
export function manualForkliftBeforeDrawnLorry(dock: Dock, truck: TruckControllerState): boolean {
  const plan = drawnPlan(dock);
  if (!plan || !truck.active) return false;
  let from = -1;
  for (const other of positionRegistry.getAllEntities()) {
    if (!other.manual || other.kind === 'truck') continue;
    if (from < 0) from = visitSecond(truck, clock).seconds;
    if (from >= plan.docked && from < plan.pulls) return false;
    const sign = dock === 'shipping' ? 1 : -1;
    for (let t = 0.25; t <= LOOK_AHEAD; t += 0.25) {
      planPose(plan, from + t, ahead);
      const x = sign * other.x - ahead.x;
      const z = sign * other.z - ahead.z;
      if (
        meets(x, z, FORKLIFT, ahead.yaw, 5.05, 0.6) ||
        meets(x, z, FORKLIFT, ahead.trailerYaw, 0.26, 11.76)
      )
        return true;
    }
  }
  return false;
}
