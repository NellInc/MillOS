import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { FORKLIFT_REVERSE_METRES } from '../../simulation/vehicles/forkliftWork';
import type { ForkliftRoutePlan } from '../../simulation/vehicles/forkliftController';
import { forkliftRouteHeading } from '../../simulation/vehicles/forkliftController';
import {
  sampleArcLengthPath,
  shortestVehicleAngle,
} from '../../simulation/vehicles/vehicleKinematics';
import { manualStaticBlocked } from '../../simulation/vehicles/forkliftManualWorld';
import {
  chooseForkliftTurn,
  createForkliftPivot,
  createForkliftTurnPose,
  drawForkliftDeparture,
  drawForkliftPivot,
  drawForkliftWork,
  FORKLIFT_FRONT_AXLE,
  forkliftFullLock,
  planForkliftTurn,
  sampleForkliftHandling,
  type ForkliftTurnPlan,
  type ForkliftTurnRequest,
  type ForkliftTurnState,
} from '../../simulation/vehicles/forkliftTurn';
import {
  createForkliftSway,
  forkliftForkRise,
  forkliftLiftRoom,
  forkliftSink,
  stepForkliftSway,
} from '../../simulation/vehicles/forkliftSway';

/**
 * One forklift's drawn handling (art entry D3): the turn it swings through
 * after a pick or a drop, the body rocking on its tyres, and its four wheels.
 * `ForkliftSystem` owns one per vehicle and calls it after it has written the
 * plant's own pose; the model lends it the parts it moves. It never writes
 * back to the motion state, the route, the registry or the telemetry.
 */
export interface ForkliftHandling {
  turn: ForkliftTurnState | null;
  /** Any other turn made standing. */
  pivot: ReturnType<typeof createForkliftPivot>;
  sway: ReturnType<typeof createForkliftSway>;
  /** Parts the model lends while it is drawn close. */
  body: THREE.Group | null;
  ground: THREE.Group | null;
  wheels: readonly THREE.Object3D[];
  cargo: THREE.Object3D | null;
  /** The driver's lock while the turn is drawn, or NaN outside one. */
  lock: number;
  weight: number;
  clearance: number;
  inserted: number;
  tipped: boolean;
  /** Its operator has been tipped with the cab, and must be set upright on leaving it. */
  rider: boolean;
}

export const createForkliftHandling = (): ForkliftHandling => ({
  turn: null,
  pivot: createForkliftPivot(),
  sway: createForkliftSway(),
  body: null,
  ground: null,
  wheels: [],
  cargo: null,
  lock: Number.NaN,
  weight: 0,
  clearance: 0,
  inserted: 0,
  tipped: false,
  rider: false,
});

const scratchTurn = createForkliftTurnPose();
const scratchDrawn = { x: 0, z: 0, heading: 0 };
const scratchHands = { forkHeight: 0, mastTilt: 0, weight: 0, inserted: 0 };

const plansByRoute = new WeakMap<ForkliftRoutePlan, Map<string, ForkliftTurnPlan | null>>();
/** The way it leaves this marker: worked out once for each route. */
function turnFor(
  route: ForkliftRoutePlan,
  action: 'pickup' | 'dropoff',
  duration: number,
  work: { markerDistance: number; heading: number; spur: boolean }
): ForkliftTurnPlan | null {
  let plans = plansByRoute.get(route);
  if (!plans) plansByRoute.set(route, (plans = new Map()));
  const key = `${action}:${work.markerDistance.toFixed(3)}:${duration}`;
  let plan = plans.get(key);
  if (plan === undefined) {
    const at = sampleArcLengthPath(route.path, work.markerDistance);
    const leaving = forkliftRouteHeading(
      route,
      work.markerDistance + (work.spur ? FORKLIFT_REVERSE_METRES : 0)
    );
    plan = chooseForkliftTurn(
      { action, duration, turn: shortestVehicleAngle(work.heading, leaving) },
      { x: at.x, z: at.z, heading: work.heading },
      tailBlocked
    );
    plans.set(key, plan);
  }
  return plan;
}

/**
 * The forks, mast and body `seconds` into a pick or a drop. A driver's own
 * keeps the plant's straight reverse (`swing` false): the seat, and the view
 * from it, are theirs. Returns the fork height and tilt to draw.
 */
export function handleForkliftWork(
  handling: ForkliftHandling,
  vehicle: THREE.Object3D,
  route: ForkliftRoutePlan,
  at: {
    action: 'pickup' | 'dropoff';
    seconds: number;
    duration: number;
    surface: number;
    carryHeight: number;
    swing: boolean;
    work: { markerDistance: number; heading: number; spur: boolean };
  }
): { readonly forkHeight: number; readonly mastTilt: number } {
  const hands = sampleForkliftHandling(
    at.action,
    at.seconds,
    at.duration,
    at.surface,
    at.carryHeight,
    scratchHands
  );
  handling.pivot.stoodAt = Number.NaN;
  handling.weight = hands.weight;
  handling.inserted = hands.inserted;
  const clear = hands.forkHeight - at.surface;
  handling.clearance = clear;
  if (at.action === 'pickup') {
    handling.clearance += forkliftLiftRoom(hands.weight);
    const { pitch } = handling.sway;
    hands.forkHeight += forkliftForkRise(
      pitch,
      hands.weight,
      clear,
      forkliftSink(pitch, hands.weight)
    );
  }
  const plan = at.swing ? turnFor(route, at.action, at.duration, at.work) : null;
  if (!plan) {
    handling.turn = null;
    handling.lock = Number.NaN;
    return hands;
  }
  if (handling.turn?.plan !== plan || Number.isFinite(handling.turn.departed)) {
    const marker = sampleArcLengthPath(route.path, at.work.markerDistance);
    handling.turn = {
      plan,
      clock: at.seconds,
      x: marker.x,
      z: marker.z,
      heading: at.work.heading,
      rest: at.work.spur ? -FORKLIFT_REVERSE_METRES : 0,
      departed: Number.NaN,
    };
  }
  handling.turn.clock = at.seconds;
  drawForkliftWork(handling.turn, scratchTurn, scratchDrawn);
  place(handling, vehicle);
  return hands;
}

const blockedAlways = () => true;
const tailBlocked = (x: number, z: number) => manualStaticBlocked(x, z, 0.03, 0, 64);
const place = (handling: ForkliftHandling, vehicle: THREE.Object3D): void => {
  vehicle.position.x = scratchDrawn.x;
  vehicle.position.z = scratchDrawn.z;
  vehicle.rotation.y = scratchDrawn.heading;
  handling.lock = scratchTurn.steer;
};

/**
 * A swing under way as a replay and the plant's save keep it: what it was planned
 * from, not the plan, and null for its leaving while it still works. The save
 * refuses a NaN, and the whole game with it.
 */
export type SavedForkliftTurn = Omit<ForkliftTurnState, 'plan' | 'departed'> & {
  departed: number | null;
  request: ForkliftTurnRequest;
};

export function saveForkliftTurn({ turn }: ForkliftHandling): SavedForkliftTurn | null {
  if (!turn) return null;
  const { plan, departed, ...at } = turn;
  return {
    ...at,
    departed: Number.isFinite(departed) ? departed : null,
    request: { action: plan.action, duration: plan.duration, turn: plan.turn },
  };
}

export function restoreForkliftTurn(
  handling: ForkliftHandling,
  saved: SavedForkliftTurn | null | undefined
): void {
  handling.turn = null;
  handling.pivot = createForkliftPivot();
  handling.lock = Number.NaN;
  if (!saved) return;
  const { request, departed, ...at } = saved;
  const plan = planForkliftTurn(request);
  if (plan) handling.turn = { ...at, departed: departed ?? Number.NaN, plan };
}

/** The plant's forklift has finished and stands to turn: the drawn one swings on. */
export function leaveForkliftWork(handling: ForkliftHandling, wheelTravel: number): boolean {
  if (!handling.turn) return false;
  handling.turn.departed = wheelTravel;
  return true;
}

/** Draws the rest of the swing and the drive back onto the lane, over the plant's own pose. */
export function handleForkliftDeparture(
  handling: ForkliftHandling,
  vehicle: THREE.Object3D,
  plant: { x: number; z: number; heading: number; wheelTravel: number },
  deltaSeconds: number
): void {
  const { turn } = handling;
  // Kept up to date through a planned swing too: the plant stands and turns under it.
  const pivot = drawForkliftPivot(
    handling.pivot,
    plant,
    turn ? blockedAlways : tailBlocked,
    deltaSeconds,
    scratchDrawn
  );
  if (!turn || !Number.isFinite(turn.departed)) {
    vehicle.position.x = pivot.x;
    vehicle.position.z = pivot.z;
    vehicle.rotation.y = pivot.heading;
    return;
  }
  turn.clock += deltaSeconds;
  const swinging = turn.clock < turn.plan.turnEnd;
  const going = drawForkliftDeparture(turn, plant, scratchTurn, scratchDrawn);
  place(handling, vehicle);
  if (!swinging) handling.lock = Number.NaN;
  if (!going) handling.turn = null;
}

/** What it carries as it drives, for the way it sits on its tyres. */
export function carryForkliftLoad(
  handling: ForkliftHandling,
  loaded: boolean,
  forkHeight: number
): void {
  // Set down where it waits, the pallet takes its own weight again.
  handling.weight = loaded ? Math.min(1, Math.max(0, forkHeight / 0.06)) : 0;
  handling.inserted = 0;
  handling.clearance = forkHeight;
}

/** Metres a back wheel moves in at a quarter turn of lock. */
const WHEEL_DRAWS_IN = 0.115;
/** With art entry endCars, metres at its own full lock: the tyre stays under the counterweight. */
const WHEEL_TUCKS_IN = 0.15;
/** The point the body rocks about: between the front tyres, at the axle. */
const ROCK_Y = 0.3164;
const bodyMatrix = new THREE.Matrix4();
const bodyRotation = new THREE.Quaternion();
const bodyEuler = new THREE.Euler();
const bodyOffset = new THREE.Vector3();
const seatPoint = new THREE.Vector3();
const UNIT = new THREE.Vector3(1, 1, 1);
const wheelLock = new THREE.Quaternion();
const wheelRoll = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);

function poseBody(handling: ForkliftHandling): void {
  const { pitch, roll, weight } = handling.sway;
  bodyRotation.setFromEuler(bodyEuler.set(pitch, 0, roll));
  bodyOffset.set(0, ROCK_Y, FORKLIFT_FRONT_AXLE).applyQuaternion(bodyRotation).negate();
  bodyOffset.y += ROCK_Y - forkliftSink(pitch, weight);
  bodyOffset.z += FORKLIFT_FRONT_AXLE;
}

/**
 * Once a frame, after the vehicle has its drawn pose: rocks the body, keeps
 * the wheels on the ground under it, rolls and steers them, and lets the top
 * sacks settle. `steer` is the driver's lock when no turn is being drawn.
 */
export function rockForklift(
  handling: ForkliftHandling,
  vehicle: THREE.Object3D,
  steer: number,
  driving: boolean,
  deltaSeconds: number
): void {
  const { sway } = handling;
  const held = Number.isFinite(handling.lock);
  // Turning on the spot, the wheels show the lock that turn needs.
  const standing = Math.abs(sway.speed) < 0.12 && Math.abs(sway.yawRate) > 0.08;
  stepForkliftSway(sway, {
    x: vehicle.position.x,
    z: vehicle.position.z,
    heading: vehicle.rotation.y,
    steer: held ? handling.lock : standing && !driving ? Number.NaN : steer,
    weight: handling.weight,
    clearance: handling.clearance,
    inserted: handling.inserted,
    deltaSeconds,
  });
  poseBody(handling);
  handling.tipped = true;
  if (handling.body) {
    handling.body.quaternion.copy(bodyRotation);
    handling.body.position.copy(bodyOffset);
  }
  if (handling.ground) {
    bodyMatrix.compose(bodyOffset, bodyRotation, UNIT).invert();
    bodyMatrix.decompose(
      handling.ground.position,
      handling.ground.quaternion,
      handling.ground.scale
    );
  }
  const tucks = artOn('endCars');
  for (let i = 0; i < handling.wheels.length; i += 1) {
    const wheel = handling.wheels[i];
    const radius = (wheel.userData.radius as number) || 0.3;
    wheelRoll.setFromAxisAngle(X_AXIS, sway.rolled[i] / radius);
    if (i > 1) {
      wheel.quaternion
        .copy(wheelLock.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -sway.steer))
        .multiply(wheelRoll);
      // Its kingpin stands inboard of the tyre: hard over, the wheel draws in under the tail.
      const hub = wheel.userData.hub as number | undefined;
      const drawn = tucks
        ? WHEEL_TUCKS_IN *
          Math.min(1, Math.abs(Math.sin(sway.steer)) / Math.sin(forkliftFullLock()))
        : WHEEL_DRAWS_IN * Math.sin(sway.steer) ** 2;
      if (hub) wheel.position.x = hub - Math.sign(hub) * drawn;
    } else wheel.quaternion.copy(wheelRoll);
  }
  settleLoad(handling.cargo, sway.settle);
}

/** Everything over the pallet's own boards sinks a little, the top course most. */
function settleLoad(cargo: THREE.Object3D | null, settle: number): void {
  const load = cargo?.children[0];
  if (!load) return;
  for (let i = 1; i < load.children.length; i += 1) {
    load.children[i].scale.y = 1 - 0.05 * settle;
    load.children[i].rotation.x = 0.022 * settle;
  }
}

/** Puts the body level again when the entry is switched off while it runs. */
export function levelForklift(handling: ForkliftHandling): void {
  if (!handling.tipped) return;
  handling.tipped = false;
  handling.turn = null;
  handling.pivot = createForkliftPivot();
  handling.sway = createForkliftSway();
  for (const part of [handling.body, handling.ground])
    if (part) {
      part.position.set(0, 0, 0);
      part.quaternion.identity();
    }
  settleLoad(handling.cargo, 0);
}

/**
 * A point on the body, in the vehicle's frame, as the rocking leaves it, and
 * the body's own tilt: the driver goes with the seat.
 */
export function rockWithForklift(
  handling: ForkliftHandling,
  vehicle: THREE.Object3D,
  passenger: THREE.Object3D,
  seat: readonly [number, number, number]
): void {
  poseBody(handling);
  seatPoint
    .set(...seat)
    .applyQuaternion(bodyRotation)
    .add(bodyOffset);
  const sin = Math.sin(vehicle.rotation.y);
  const cos = Math.cos(vehicle.rotation.y);
  passenger.position.set(
    vehicle.position.x + cos * seatPoint.x + sin * seatPoint.z,
    vehicle.position.y + seatPoint.y,
    vehicle.position.z - sin * seatPoint.x + cos * seatPoint.z
  );
  passenger.rotation.set(handling.sway.pitch, vehicle.rotation.y, handling.sway.roll, 'YXZ');
}
