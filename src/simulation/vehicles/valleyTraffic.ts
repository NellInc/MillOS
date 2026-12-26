/**
 * THE VALLEY'S OWN TRAFFIC (art entry D7): who sets out, who waits and who goes
 * first. A few cars call at the station and at the pumps, a tractor goes out
 * and comes home, and somebody rides round on a bicycle.
 *
 * They are scenery, so THEY GIVE WAY TO EVERYTHING: to the mill's lorry and the
 * coach by setting out and turning only when there is time to be gone again, to
 * people on foot and to the player by stopping. Nothing is ever told to wait for
 * them, and nothing here reaches the plant.
 *
 * Between themselves they share four places one at a time (`Zone`): a line to
 * stop at before each, given to whoever has waited longest. A place to stand
 * (a bay, the pump) is booked before setting out, so nobody can meet a full
 * car park, and no two can wait for each other.
 *
 * Fixed steps, chance from a seed and a trip's number, no clock and no store:
 * the same hour always starts from the same picture. Time is seconds of the
 * mill's standard pace.
 */
import { artOn } from '../../runtime/artSwitches';
import {
  STATION_BAYS,
  valleyRoutes,
  type Gate,
  type GateRule,
  type Leg,
  type Route,
  type Zone,
} from '../../constants/valleyTrafficLayout';
import { PUMP_VISIT_SECONDS } from '../pumpVisit';
import { createRoadPose, sampleRoad } from './roadPath';

export type VehicleKind = 'sedan' | 'hatchback' | 'suv' | 'pickup' | 'tractor' | 'bicycle';

/** Metres from the rear axle to the front and to the tail, half the width, and the wheelbase. */
export interface VehicleSize {
  readonly front: number;
  readonly back: number;
  readonly half: number;
  readonly wheelbase: number;
  /** Fastest on the open road, m/s. */
  readonly top: number;
}
export const VEHICLE_SIZE: Readonly<Record<VehicleKind, VehicleSize>> = {
  sedan: { front: 2.89, back: 0.64, half: 0.88, wheelbase: 2.165, top: 11 },
  hatchback: { front: 2.34, back: 0.59, half: 0.88, wheelbase: 1.752, top: 10.5 },
  suv: { front: 2.98, back: 0.75, half: 0.94, wheelbase: 2.232, top: 11 },
  pickup: { front: 3.4, back: 0.73, half: 0.99, wheelbase: 2.678, top: 10.5 },
  tractor: { front: 2.75, back: 1.75, half: 0.95, wheelbase: 2.05, top: 8.4 },
  bicycle: { front: 1.56, back: 0.36, half: 0.34, wheelbase: 1.21, top: 5.2 },
};

export interface FleetMember {
  readonly id: string;
  readonly kind: VehicleKind;
}
export const VALLEY_FLEET: readonly FleetMember[] = [
  { id: 'car-0', kind: 'hatchback' },
  { id: 'car-1', kind: 'suv' },
  { id: 'car-2', kind: 'sedan' },
  { id: 'car-3', kind: 'pickup' },
  { id: 'car-4', kind: 'hatchback' },
  // ART B24: the farm has one tractor, and that fetches bran (`branTractorRound.ts`). One more
  // visitor comes in its place, so that the road stays as busy.
  artOn('B24') ? { id: 'car-5', kind: 'sedan' } : { id: 'tractor', kind: 'tractor' },
  { id: 'bicycle', kind: 'bicycle' },
];

type BayRoute = 'station-0' | 'station-1' | 'station-2';
type RouteName = BayRoute | 'pumps' | 'tractorOut' | 'tractorHome' | 'bicycle';
const BAYS = (['station-0', 'station-1', 'station-2'] as const).slice(0, STATION_BAYS.length);

export interface ValleyVehicle {
  readonly id: string;
  readonly kind: VehicleKind;
  readonly size: VehicleSize;
  readonly index: number;
  /** Null while away, out of the valley. */
  route: RouteName | null;
  leg: number;
  s: number;
  v: number;
  /** Stop lines of this leg already passed, and zones already given back. */
  gate: number;
  left: number;
  /** Seconds since it came to rest, or -1 while it drives. */
  resting: number;
  restFor: number;
  /** Seconds until it sets out again. */
  away: number;
  trips: number;
  /** Seconds spent waiting for a line, for whose turn it is. */
  waited: number;
  braking: boolean;
  /** Metres rolled, forward positive. */
  rolled: number;
}

export interface TrafficBody {
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
  /** Metres a second along its yaw. */
  speed: number;
}
export interface Walker {
  x: number;
  z: number;
  /** Metres a second. */
  vx: number;
  vz: number;
}

/**
 * What the big vehicles leave room for, in seconds from now. Infinity where
 * nothing is coming.
 */
export interface RoadOutlook {
  /** Until something next comes down from the tunnel; 0 while it is on its way to the farm road. */
  down: number;
  /** Until something going up reaches the junction, and until it reaches the tunnel. */
  upJunction: number;
  upTunnel: number;
}
export const CLEAR_ROAD: RoadOutlook = {
  down: Infinity,
  upJunction: Infinity,
  upTunnel: Infinity,
};

export interface TrafficWorld {
  readonly outlook: RoadOutlook;
  /** The lorry, the coach and anything else that never gives way. */
  readonly bodies: readonly TrafficBody[];
  readonly walkers: readonly Walker[];
}

export interface ValleyTraffic {
  readonly vehicles: readonly ValleyVehicle[];
  readonly held: Record<Zone, { own: number; readonly with: Set<number> }>;
  readonly seed: number;
  /** Seconds not yet stepped. */
  spare: number;
}

const STEP = 1 / 30;
const BRAKE = 2.4;
const HARDEST = 5.5;
/** Metres left between bumpers in a queue, and before somebody on foot. */
const QUEUE_GAP = 1.9;
const WALKER_GAP = 1.6;

/** 0 to 1 from two numbers, the same every time. */
export function chance(a: number, b: number): number {
  let t = (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function routeOf(name: RouteName): Route {
  const routes = valleyRoutes();
  switch (name) {
    case 'station-0':
      return routes.station[0];
    case 'station-1':
      return routes.station[1];
    case 'station-2':
      return routes.station[2];
    default:
      return routes[name];
  }
}
export const legOf = (vehicle: ValleyVehicle): Leg | null =>
  vehicle.route ? routeOf(vehicle.route).legs[vehicle.leg] : null;

const roll = (traffic: ValleyTraffic, vehicle: ValleyVehicle, salt: number) =>
  chance(traffic.seed * 131 + vehicle.index * 17 + salt, vehicle.trips);

function awaySeconds(traffic: ValleyTraffic, vehicle: ValleyVehicle): number {
  const u = roll(traffic, vehicle, 1);
  if (vehicle.kind === 'bicycle') return 20 + 45 * u;
  if (vehicle.kind === 'tractor') return 35 + 50 * u;
  return 3 + 15 * u;
}
function restSeconds(traffic: ValleyTraffic, vehicle: ValleyVehicle, rest: Leg['rest']): number {
  const u = roll(traffic, vehicle, 2);
  if (rest === 'pump') return PUMP_VISIT_SECONDS;
  if (rest === 'farm') return 45 + 50 * u;
  return rest === 'bay' ? 20 + 36 * u : 1.1;
}

/** Everybody out of the valley or at rest, about to begin. */
export function createValleyTraffic(seed: number): ValleyTraffic {
  const traffic: ValleyTraffic = {
    seed,
    spare: 0,
    held: {
      mouth: { own: -1, with: new Set() },
      lot: { own: -1, with: new Set() },
      forecourt: { own: -1, with: new Set() },
      gate: { own: -1, with: new Set() },
    },
    vehicles: VALLEY_FLEET.map(({ id, kind }, index) => ({
      id,
      kind,
      size: VEHICLE_SIZE[kind],
      index,
      route: null,
      leg: 0,
      s: 0,
      v: 0,
      gate: 0,
      left: 0,
      resting: -1,
      restFor: 0,
      away: 0,
      trips: 0,
      waited: 0,
      braking: false,
      rolled: 0,
    })),
  };
  for (const vehicle of traffic.vehicles) {
    vehicle.away = 50 * roll(traffic, vehicle, 3);
    if (vehicle.kind === 'tractor') parkTractor(traffic, vehicle);
  }
  return traffic;
}

/** The tractor lives here: it starts in its own yard, not in the tunnel. */
function parkTractor(traffic: ValleyTraffic, vehicle: ValleyVehicle) {
  const { legs } = routeOf('tractorHome');
  vehicle.route = 'tractorHome';
  vehicle.leg = legs.length - 1;
  vehicle.s = legs[vehicle.leg].road.length;
  vehicle.v = 0;
  vehicle.gate = vehicle.left = 0;
  vehicle.resting = 0;
  vehicle.restFor = 8 + 60 * roll(traffic, vehicle, 4);
}

const freeFor = (traffic: ValleyTraffic, zone: Zone, index: number, shared: boolean) => {
  const held = traffic.held[zone];
  if (held.own >= 0 && held.own !== index) return false;
  return shared || held.with.size === 0 || (held.with.size === 1 && held.with.has(index));
};
const take = (traffic: ValleyTraffic, zone: Zone, index: number, shared: boolean) => {
  if (shared) traffic.held[zone].with.add(index);
  else traffic.held[zone].own = index;
};
const give = (traffic: ValleyTraffic, zone: Zone, index: number) => {
  const held = traffic.held[zone];
  if (held.own === index) held.own = -1;
  held.with.delete(index);
};

/** Seconds each kind needs from the junction to be out of sight up the road. */
const upSeconds = ({ top }: VehicleSize) => 116 / top + 5.5;
/** Seconds from the tunnel until it has turned off the way down. */
const downSeconds = ({ top }: VehicleSize) => 106 / top + 3.5;

/** The slowest thing already going up the valley road would be caught by anything faster. */
const slowAhead = (traffic: ValleyTraffic, vehicle: ValleyVehicle) =>
  traffic.vehicles.some((other) => {
    if (other === vehicle || other.size.top >= vehicle.size.top - 1 || !other.route) return false;
    const pose = vehiclePlace(other);
    return pose.z > 150 && pose.x < 20 && other.s > 60;
  });

function ruleHolds(
  traffic: ValleyTraffic,
  vehicle: ValleyVehicle,
  rule: GateRule | 'down' | 'downAcross',
  outlook: RoadOutlook
): boolean {
  const { size } = vehicle;
  switch (rule) {
    case 'up':
      return (
        outlook.down > 0 &&
        outlook.upJunction > 6 &&
        outlook.upTunnel > upSeconds(size) + 1.5 &&
        !slowAhead(traffic, vehicle)
      );
    case 'over':
      return outlook.down > 4 && outlook.upJunction > 11;
    case 'down':
      return outlook.down > downSeconds(size) - 6;
    case 'downAcross':
      return outlook.down > downSeconds(size) - 6 && outlook.upJunction > downSeconds(size) + 3.5;
  }
}

/** Whether anybody has been standing at a line for this zone longer than `vehicle`. */
const firstInLine = (traffic: ValleyTraffic, vehicle: ValleyVehicle, zone: Zone) =>
  traffic.vehicles.every((other) => {
    if (other === vehicle || other.waited <= vehicle.waited) return true;
    const gate = legOf(other)?.gates[other.gate];
    return gate?.zone !== zone;
  });

function begin(vehicle: ValleyVehicle, route: RouteName) {
  vehicle.route = route;
  vehicle.leg = vehicle.gate = vehicle.left = 0;
  vehicle.s = 0;
  vehicle.resting = -1;
  vehicle.waited = 0;
}

const booked = (traffic: ValleyTraffic, name: RouteName) =>
  traffic.vehicles.some((other) => other.route === name);

/** Picks the next trip, if its place is free and the road is. */
function setOut(traffic: ValleyTraffic, vehicle: ValleyVehicle, outlook: RoadOutlook): boolean {
  let choices: RouteName[];
  if (vehicle.kind === 'tractor') choices = ['tractorHome'];
  else if (vehicle.kind === 'bicycle') choices = ['bicycle'];
  else {
    const bays = roll(traffic, vehicle, 5) < 0.5 ? BAYS : [...BAYS].reverse();
    choices = roll(traffic, vehicle, 6) < 0.42 ? ['pumps', ...bays] : [...bays, 'pumps'];
  }
  const name = choices.find((choice) => !booked(traffic, choice));
  if (!name) return false;
  const { start, startRule } = routeOf(name);
  if (!start.every((zone) => freeFor(traffic, zone, vehicle.index, false))) return false;
  if (startRule && !ruleHolds(traffic, vehicle, startRule, outlook)) return false;
  // Whoever is already in the valley and waiting to go home goes first.
  if (!start.every((zone) => firstInLine(traffic, vehicle, zone))) return false;
  start.forEach((zone) => take(traffic, zone, vehicle.index, false));
  begin(vehicle, name);
  vehicle.v = Math.min(vehicle.size.top, 10);
  return true;
}

const here = createRoadPose();
/** The rear axle and heading of travel. Shared scratch: read it before the next call. */
function vehiclePlace(vehicle: ValleyVehicle, ahead = 0) {
  const leg = legOf(vehicle);
  if (!leg) {
    here.x = here.z = 1e6;
    return here;
  }
  return sampleRoad(leg.road, vehicle.s + ahead, here);
}

/** Metres clear along `leg` from the leading bumper to a box, or Infinity. */
const point = createRoadPose();
function clearTo(
  leg: Leg,
  s: number,
  lead: number,
  half: number,
  reach: number,
  body: { x: number; z: number; yaw: number; halfLength: number; halfWidth: number }
): number {
  // Too far off to matter, whichever way the road bends.
  sampleRoad(leg.road, s, point);
  const size = Math.max(body.halfLength, body.halfWidth) + half;
  if (Math.hypot(body.x - point.x, body.z - point.z) > reach + lead + size) return Infinity;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const inside = ({ x, z, yaw }: typeof point) => {
    const dx = x - body.x;
    const dz = z - body.z;
    // Met side on, it is this vehicle's own width that must pass its ends.
    const past = Math.max(0.15, half * Math.abs(Math.sin(yaw - body.yaw)));
    return (
      Math.abs(dx * sin + dz * cos) < body.halfLength + past &&
      Math.abs(dx * cos - dz * sin) < body.halfWidth + half
    );
  };
  for (let d = lead * 0.6; d <= lead + reach; d += 0.6) {
    sampleRoad(leg.road, s + d, point);
    if (inside(point)) return Math.max(0, d - 0.3 - lead);
  }
  return Infinity;
}

const other: TrafficBody = { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, speed: 0 };
/** One of these vehicles as a box in the way. */
function bodyOf(vehicle: ValleyVehicle, out: TrafficBody): TrafficBody {
  const leg = legOf(vehicle)!;
  const { front, back, half } = vehicle.size;
  const { x, z, yaw } = vehiclePlace(vehicle);
  const facing = leg.reverse ? yaw + Math.PI : yaw;
  const middle = (front - back) / 2;
  out.x = x + Math.sin(facing) * middle;
  out.z = z + Math.cos(facing) * middle;
  out.yaw = facing;
  out.halfLength = (front + back) / 2;
  out.halfWidth = half;
  out.speed = leg.reverse ? -vehicle.v : vehicle.v;
  return out;
}
const lane = { x: 0, z: 0, yaw: 0, halfLength: 0.3, halfWidth: 0.35 };

/** The fastest it may go now without meeting anything in its way. */
function openSpeed(
  traffic: ValleyTraffic,
  vehicle: ValleyVehicle,
  leg: Leg,
  world: TrafficWorld
): number {
  const { size, s, v } = vehicle;
  const lead = leg.reverse ? size.back : size.front;
  const reach = (v * v) / (2 * BRAKE) + v * 0.8 + 6;
  let fastest = Infinity;
  const meet = (body: TrafficBody, margin: number) => {
    const clear = clearTo(leg, s, lead, size.half + margin, reach, body);
    if (clear === Infinity) return;
    sampleRoad(leg.road, s + lead, point);
    const away = Math.max(0, body.speed * Math.cos(body.yaw - point.yaw));
    const room = Math.max(0, clear - QUEUE_GAP);
    fastest = Math.min(fastest, Math.sqrt(away * away + 2 * BRAKE * room));
  };
  for (const near of traffic.vehicles)
    if (near !== vehicle && near.route) meet(bodyOf(near, other), 0.3);
  for (const body of world.bodies) meet(body, 0.45);
  for (const walker of world.walkers) {
    // Where they are, and where a second's walk will have taken them.
    for (const later of [0, 1.2]) {
      lane.x = walker.x + walker.vx * later;
      lane.z = walker.z + walker.vz * later;
      const clear = clearTo(leg, s, lead, size.half + 0.5, reach, lane);
      if (clear < Infinity)
        fastest = Math.min(fastest, Math.sqrt(2 * BRAKE * Math.max(0, clear - WALKER_GAP)));
    }
  }
  return fastest;
}

function stepVehicle(traffic: ValleyTraffic, vehicle: ValleyVehicle, world: TrafficWorld) {
  if (!vehicle.route) {
    vehicle.away -= STEP;
    if (vehicle.away <= 0) setOut(traffic, vehicle, world.outlook);
    return;
  }
  const leg = legOf(vehicle)!;
  if (vehicle.resting >= 0) {
    vehicle.resting += STEP;
    vehicle.braking = false;
    if (vehicle.resting >= vehicle.restFor) nextLeg(vehicle);
    return;
  }
  const { road } = leg;
  const { size } = vehicle;
  const lead = leg.reverse ? size.back : size.front;
  // The next line, taken as soon as it is near enough to matter.
  let stop = road.length - vehicle.s;
  const stopping = (vehicle.v * vehicle.v) / (2 * BRAKE);
  for (;;) {
    const gate: Gate | undefined = leg.gates[vehicle.gate];
    if (!gate) break;
    const to = gate.line - (leg.reverse ? 0 : lead) - vehicle.s;
    if (to > stopping + vehicle.v * 0.6 + 4) break;
    if (
      freeFor(traffic, gate.zone, vehicle.index, !!gate.shared) &&
      (traffic.held[gate.zone].own === vehicle.index || firstInLine(traffic, vehicle, gate.zone)) &&
      (!gate.rule || ruleHolds(traffic, vehicle, gate.rule, world.outlook))
    ) {
      take(traffic, gate.zone, vehicle.index, !!gate.shared);
      vehicle.gate += 1;
      vehicle.waited = 0;
      continue;
    }
    vehicle.waited += STEP;
    stop = Math.min(stop, Math.max(0, to));
    break;
  }
  sampleRoad(road, vehicle.s, point);
  let wanted = Math.min(
    size.top,
    leg.reverse ? 1.3 : point.limit,
    Math.sqrt(2 * 1.5 * Math.max(0, stop))
  );
  // Never quite stopping short of the mark: the last hand's breadth is a creep.
  if (stop > 0.02) wanted = Math.max(wanted, Math.min(0.12, stop / STEP));
  else wanted = 0;
  wanted = Math.min(wanted, openSpeed(traffic, vehicle, leg, world));
  const quickest = size.top < 6 ? 0.9 : 1.7;
  const change = Math.max(-HARDEST, Math.min(quickest, (wanted - vehicle.v) / STEP));
  vehicle.braking = change < -0.45 || (vehicle.v < 0.05 && wanted < 0.05);
  vehicle.v = Math.max(0, vehicle.v + change * STEP);
  const moved = Math.min(vehicle.v * STEP, Math.max(0, road.length - vehicle.s));
  vehicle.s += moved;
  vehicle.rolled += leg.reverse ? -moved : moved;
  while (
    vehicle.left < leg.leaves.length &&
    vehicle.s - (leg.reverse ? size.front : size.back) > leg.leaves[vehicle.left].at
  ) {
    give(traffic, leg.leaves[vehicle.left].zone, vehicle.index);
    vehicle.left += 1;
  }
  if (road.length - vehicle.s < 0.025) {
    vehicle.v = 0;
    // Zones whose line is nearer the end than the tail will ever be.
    while (vehicle.left < leg.leaves.length) {
      give(traffic, leg.leaves[vehicle.left].zone, vehicle.index);
      vehicle.left += 1;
    }
    vehicle.resting = 0;
    vehicle.restFor = restSeconds(traffic, vehicle, leg.rest);
    const last = vehicle.leg === routeOf(vehicle.route).legs.length - 1;
    if (last && !leg.rest) leaveValley(traffic, vehicle);
  }
}

function leaveValley(traffic: ValleyTraffic, vehicle: ValleyVehicle) {
  for (const zone of Object.keys(traffic.held) as Zone[]) give(traffic, zone, vehicle.index);
  vehicle.route = null;
  vehicle.resting = -1;
  vehicle.v = 0;
  vehicle.waited = 0;
  vehicle.trips += 1;
  vehicle.away = awaySeconds(traffic, vehicle);
}

function nextLeg(vehicle: ValleyVehicle) {
  const { legs } = routeOf(vehicle.route!);
  vehicle.resting = -1;
  if (vehicle.leg < legs.length - 1) {
    vehicle.leg += 1;
    vehicle.s = 0;
    vehicle.gate = vehicle.left = 0;
  } else {
    // Only the tractor ends a trip inside the valley.
    begin(vehicle, 'tractorOut');
    vehicle.trips += 1;
  }
}

/** Moves everybody on by `seconds`, in fixed steps. */
export function stepValleyTraffic(
  traffic: ValleyTraffic,
  seconds: number,
  world: TrafficWorld
): void {
  traffic.spare += Math.max(0, seconds);
  while (traffic.spare >= STEP) {
    traffic.spare -= STEP;
    for (const vehicle of traffic.vehicles) stepVehicle(traffic, vehicle, world);
  }
}

/** Whether it is anywhere the lorry or the coach may be: the valley road and the junction. */
const onTheBigRoad = (vehicle: ValleyVehicle) => {
  if (!vehicle.route) return false;
  const { x, z } = vehiclePlace(vehicle);
  return x > 9 && x < 31 && z > 130;
};
/** Sends home whoever a jump of the clock would have left in the big vehicles' way. */
export function clearTheBigRoad(traffic: ValleyTraffic): void {
  for (const vehicle of traffic.vehicles)
    if (onTheBigRoad(vehicle)) {
      const wasTractor = vehicle.kind === 'tractor';
      leaveValley(traffic, vehicle);
      if (wasTractor) parkTractor(traffic, vehicle);
    }
}

const NOBODY: TrafficWorld = { outlook: CLEAR_ROAD, bodies: [], walkers: [] };
/**
 * Seconds of driving behind the first picture, so nobody opens on an empty
 * valley: at noon a car, the tractor and the bicycle are at the bus stop.
 */
const LEAD = 194;
/** The valley as it is at an hour nobody has watched it come to: always the same. */
export function valleyTrafficAt(hour: number): ValleyTraffic {
  const traffic = createValleyTraffic(Math.round(hour * 4));
  stepValleyTraffic(traffic, LEAD, NOBODY);
  clearTheBigRoad(traffic);
  return traffic;
}

export interface VehiclePose {
  /** The rear axle on the ground, and which way the bonnet points. */
  x: number;
  z: number;
  yaw: number;
  /** Metres a second, minus when reversing. */
  speed: number;
  /** Front wheels, radians, positive to the left. */
  steer: number;
  rolled: number;
  braking: boolean;
  reversing: boolean;
  /** 1 left, -1 right, 0 none. */
  signal: -1 | 0 | 1;
  visible: boolean;
  /** Seconds at the pump, or -1. */
  atPump: number;
  /** Parked with the engine off. */
  parked: boolean;
}
export const createVehiclePose = (): VehiclePose => ({
  x: 0,
  z: 0,
  yaw: 0,
  speed: 0,
  steer: 0,
  rolled: 0,
  braking: false,
  reversing: false,
  signal: 0,
  visible: false,
  atPump: -1,
  parked: false,
});

/** The junctions a driver signals at, as circles. Bends in the road are not among them. */
const SIGNALLED = [
  [20, 149, 12],
  [120, 54, 9],
  [-73, 139, 7],
  [40, 134, 5],
] as const;

/** Where a vehicle is now, as it is drawn. */
export function vehiclePose(
  traffic: ValleyTraffic,
  vehicle: ValleyVehicle,
  out: VehiclePose
): VehiclePose {
  const leg = legOf(vehicle);
  out.visible = !!leg;
  if (!leg) return out;
  const { road } = leg;
  const s = Math.min(
    road.length,
    vehicle.s + (vehicle.resting < 0 ? vehicle.v * traffic.spare : 0)
  );
  const { x, z, yaw, bend } = sampleRoad(road, s, here);
  out.x = x;
  out.z = z;
  out.yaw = leg.reverse ? yaw + Math.PI : yaw;
  out.speed = leg.reverse ? -vehicle.v : vehicle.v;
  // In reverse the path turns the other way for the same lock.
  out.steer = Math.atan(vehicle.size.wheelbase * bend) * (leg.reverse ? -1 : 1);
  out.rolled = vehicle.rolled + (leg.reverse ? -1 : 1) * (s - vehicle.s);
  out.braking = vehicle.braking;
  out.reversing = !!leg.reverse && vehicle.resting < 0;
  out.atPump = leg.rest === 'pump' ? vehicle.resting : -1;
  out.parked = vehicle.resting >= 0 && !!leg.rest;
  out.signal = 0;
  if (!leg.reverse && !out.parked && vehicle.kind !== 'bicycle')
    for (let d = 0; d < 26 && s + d < road.length; d += 1) {
      const next = sampleRoad(road, s + d, here);
      if (Math.abs(next.bend) < 0.1) continue;
      if (SIGNALLED.some(([cx, cz, r]) => Math.hypot(next.x - cx, next.z - cz) < r))
        out.signal = next.bend > 0 ? 1 : -1;
      break;
    }
  return out;
}
