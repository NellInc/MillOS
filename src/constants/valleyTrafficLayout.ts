/**
 * WHERE THE VALLEY'S OWN TRAFFIC DRIVES (art entry D7), in world metres: a few
 * cars, a tractor and somebody on a bicycle, all keeping right (D-023).
 *
 * Every line here is the path of a REAR axle (`roadPath.ts`). Plan data and the
 * routes made from it: no React, no three.js, no clock.
 *
 *   valley road     x 17.5 up to the tunnel, x 22.5 down from it
 *   access road     z 138.25 in to the pumps, z 141.75 out
 *   railway road    1.375 m either side of its middle line, from the valley
 *                   road at z 156 past the farm to the station car park
 */
import { artOn } from '../runtime/artSwitches';
import { SOUTH_ROAD_LANES } from './siteLayout';
import {
  buildRoad,
  laneOf,
  whereRoad,
  type RoadPath,
  type RoadPoint,
} from '../simulation/vehicles/roadPath';

const UP = SOUTH_ROAD_LANES.northbound;
const DOWN = SOUTH_ROAD_LANES.southbound;
/** Inside the south tunnel, where a car starts and is lost to sight. */
const TUNNEL_Z = 262;
export const PUMPS_IN_Z = 138.25;
export const PUMPS_OUT_Z = 141.75;

/** The railway road's middle line, from the valley road to the car park. */
const RAILWAY: readonly RoadPoint[] = [
  [28, 156],
  [38, 156, 7],
  [38, 94, 6],
  [104, 94, 12],
  [120, 78, 15],
  [120, 58],
];
const HALF_LANE = 1.375;
const TO_STATION = laneOf(RAILWAY, HALF_LANE, 1);
const FROM_STATION = laneOf([...RAILWAY].reverse(), HALF_LANE, 1);
const inner = (points: readonly RoadPoint[]) => points.slice(1, -1);

/** Where whoever comes off the railway road waits: clear of a car's nose as it turns in. */
const MOUTH_EAST = 33.2;

/** The bays the visiting cars use, by their middle line: a third while the farm's tractor hauls bran. */
export const STATION_BAYS: readonly number[] = artOn('B24')
  ? [118.25, 121.75, 125.25]
  : [118.25, 121.75];
const BAY_AXLE_Z = 45.6;
/** Beside the pumps' north side, facing west: the rear axle at rest. */
export const PUMP_STAND = { x: -81.5, z: 137.12 } as const;

/**
 * The tractor's place inside the farm gate: on the grass north of the lane,
 * facing it. The lane runs on to the hives and the windmill, so it turns before
 * them: in, round to the south, and straight back over the lane.
 */
export const FARM_STAND = { x: 50.9, z: 130 } as const;
const FARM_LANE_Z = 134.35;

export type Zone =
  /** Where the three roads meet: one vehicle at a time. */
  | 'mouth'
  /** The car park's aisle and entrance: one at a time. */
  | 'lot'
  /** The forecourt's way in: one at a time. */
  | 'forecourt'
  /** The railway road across the farm gate: shared, or the tractor's alone. */
  | 'gate';

export type GateRule =
  /** Out on to the valley road and up into the tunnel. */
  | 'up'
  /** Across both lanes of the valley road and off it again. */
  | 'over';

/** A line to stop at unless the way ahead is yours. */
export interface Gate {
  /** Distance along the leg of the painted line, for the front bumper. */
  readonly line: number;
  readonly zone: Zone;
  /** Hold it with others going the same way, or alone. */
  readonly shared?: boolean;
  readonly rule?: GateRule;
}
export interface Leg {
  readonly road: RoadPath;
  readonly reverse?: boolean;
  readonly gates: readonly Gate[];
  /** Zones given up once the tail is this far along. */
  readonly leaves: readonly { readonly at: number; readonly zone: Zone }[];
  /** What the vehicle stands still for at the end of the leg. */
  readonly rest?: 'bay' | 'pump' | 'farm';
}
export interface Route {
  readonly legs: readonly Leg[];
  /** Zones that must be held before setting out. */
  readonly start: readonly Zone[];
  readonly startRule?: 'down' | 'downAcross';
}

/** Metres a second a careful driver allows on each stretch. */
function cruise(x: number, z: number): number {
  if (z > 164) return 11;
  if (z > 133 && x > 11 && x < 30) return 8;
  // The car park and the forecourt.
  if ((x > 108 && z < 62) || x < -66) return 2.6;
  if (x < 12) return 7.5;
  return 8.5;
}

const at = (road: RoadPath, inside: (x: number, z: number) => boolean, from = 0) =>
  whereRoad(road, inside, from);

const road = (points: readonly RoadPoint[]) => buildRoad(points, cruise);

// -- Lines and leavings shared by the routes ---------------------------------

const farmStretch = (r: RoadPath, from = 0) => {
  const enter = at(r, (x, z) => x > 33 && x < 43 && z > 124 && z < 145, from);
  const leave = at(r, (x, z) => !(x > 33 && x < 43 && z > 124 && z < 145), enter + 1);
  return { enter, leave };
};

/** Down from the tunnel, right at the farm road, and along it to the station. */
const DOWN_TO_STATION: readonly RoadPoint[] = [
  [DOWN, TUNNEL_Z],
  [DOWN, 156 + HALF_LANE, 5],
  ...inner(TO_STATION),
];
/** Back from the station and left up the valley road. */
const STATION_TO_TUNNEL: readonly RoadPoint[] = [
  ...inner(FROM_STATION),
  [UP, 156 - HALF_LANE, 6.5],
  [UP, TUNNEL_Z],
];

const arriveAtStation = (r: RoadPath) => {
  const farm = farmStretch(r);
  return {
    gates: [
      { line: farm.enter - 1, zone: 'gate', shared: true },
      { line: at(r, (x, z) => x > 110 && z < 64.5), zone: 'lot' },
    ] satisfies Gate[],
    leaves: [
      { at: at(r, (x) => x > 30.5), zone: 'mouth' as const },
      { at: farm.leave, zone: 'gate' as const },
      { at: r.length - 1.2, zone: 'lot' as const },
    ],
  };
};
const leaveStation = (r: RoadPath, rule: GateRule) => {
  const farm = farmStretch(r);
  return {
    gates: [
      { line: farm.enter - 1, zone: 'gate', shared: true },
      { line: at(r, (x, z) => x < MOUTH_EAST && z > 150), zone: 'mouth', rule },
    ] satisfies Gate[],
    leaves: [
      { at: at(r, (x, z) => x > 110 && z > 64), zone: 'lot' as const },
      { at: farm.leave, zone: 'gate' as const },
    ],
  };
};
const clearOfMouth = (r: RoadPath) =>
  at(
    r,
    (x, z) => z > 164 && x < 20,
    at(r, (x, z) => x < 28 && z > 137 && z < 160)
  );

function stationRoute(bay: number): Route {
  const x = STATION_BAYS[bay];
  const lane = 120 + HALF_LANE;
  const into = road([
    ...DOWN_TO_STATION,
    ...(Math.abs(lane - x) > 1
      ? ([
          [lane, 57.5, 7],
          [x, 50.4, 6],
        ] as const)
      : []),
    [x, BAY_AXLE_Z],
  ]);
  const back = road([
    [x, BAY_AXLE_Z],
    [x, 50.2, 3.3],
    [x + 4.75, 50.2],
  ]);
  const out = road([
    [x + 4.75, 50.2],
    [120 - HALF_LANE, 50.2, 3.4],
    ...inner(FROM_STATION),
    [UP, 156 - HALF_LANE, 6.5],
    [UP, TUNNEL_Z],
  ]);
  const leaving = leaveStation(out, 'up');
  return {
    start: ['mouth'],
    startRule: 'down',
    legs: [
      { road: into, ...arriveAtStation(into), rest: 'bay' },
      { road: back, reverse: true, gates: [{ line: 0.02, zone: 'lot' }], leaves: [] },
      {
        road: out,
        gates: leaving.gates,
        leaves: [...leaving.leaves, { at: clearOfMouth(out), zone: 'mouth' }],
      },
    ],
  };
}

function pumpRoute(): Route {
  const into = road([
    [DOWN, TUNNEL_Z],
    [DOWN, 171, 24],
    [20.2, 159, 24],
    [20.2, PUMPS_IN_Z, 5.5],
    // Past the canopy's post at (-79, 136) before it draws up, and out round it again.
    [-75.6, PUMPS_IN_Z, 9],
    [-80.5, PUMP_STAND.z, 5],
    [PUMP_STAND.x, PUMP_STAND.z],
  ]);
  const back = road([
    [PUMP_STAND.x, PUMP_STAND.z],
    [-80.5, PUMP_STAND.z, 5],
    [-73.6, 138.8, 4],
    [-71.4, 136],
  ]);
  const out = road([
    [-71.4, 136],
    [-75.92, PUMPS_OUT_Z, 3.2],
    [UP, PUMPS_OUT_Z, 5.5],
    [UP, TUNNEL_Z],
  ]);
  return {
    start: ['mouth'],
    startRule: 'downAcross',
    legs: [
      {
        road: into,
        gates: [{ line: at(into, (x) => x < -61.5), zone: 'forecourt' }],
        leaves: [
          { at: at(into, (x, z) => x < 10.5 && z < 145), zone: 'mouth' },
          { at: into.length - 1.2, zone: 'forecourt' },
        ],
        rest: 'pump',
      },
      { road: back, reverse: true, gates: [{ line: 0.02, zone: 'forecourt' }], leaves: [] },
      {
        road: out,
        gates: [{ line: at(out, (x) => x > 11.2), zone: 'mouth', rule: 'up' }],
        leaves: [
          { at: at(out, (x, z) => x > -62.5 && z > 140), zone: 'forecourt' },
          { at: clearOfMouth(out), zone: 'mouth' },
        ],
      },
    ],
  };
}

/** The tractor: out of the farm and away through the tunnel, and home again. */
function tractorRoute(): Route {
  const out = road([
    [FARM_STAND.x, FARM_STAND.z],
    [FARM_STAND.x, FARM_LANE_Z, 3.6],
    [38 - HALF_LANE, FARM_LANE_Z, 5],
    [38 - HALF_LANE, 156 - HALF_LANE, 6.6],
    [UP, 156 - HALF_LANE, 6.5],
    [UP, TUNNEL_Z],
  ]);
  return {
    start: [],
    legs: [
      {
        road: out,
        gates: [
          { line: at(out, (x) => x < 43.9), zone: 'gate' },
          { line: at(out, (x, z) => x < MOUTH_EAST && z > 150), zone: 'mouth', rule: 'up' },
        ],
        leaves: [
          { at: at(out, (x, z) => x < 43 && z > 145), zone: 'gate' },
          { at: clearOfMouth(out), zone: 'mouth' },
        ],
      },
    ],
  };
}
function tractorHomeRoute(): Route {
  const into = road([
    [DOWN, TUNNEL_Z],
    [DOWN, 156 + HALF_LANE, 5],
    [38 + HALF_LANE, 156 + HALF_LANE, 7.8],
    [38 + HALF_LANE, FARM_LANE_Z, 3.5],
    [FARM_STAND.x, FARM_LANE_Z, 3.6],
    [FARM_STAND.x, 139.4],
  ]);
  const back = road([
    [FARM_STAND.x, 139.4],
    [FARM_STAND.x, FARM_STAND.z],
  ]);
  const farm = farmStretch(into);
  return {
    start: ['mouth'],
    startRule: 'down',
    legs: [
      {
        road: into,
        gates: [{ line: farm.enter - 1, zone: 'gate', shared: true }],
        leaves: [
          { at: at(into, (x) => x > 30.5), zone: 'mouth' },
          { at: at(into, (x) => x > 44.5), zone: 'gate' },
        ],
      },
      { road: back, reverse: true, gates: [], leaves: [], rest: 'farm' },
    ],
  };
}

/** The bicycle: down the valley, round the pumps, round the station, and away. */
function bicycleRoute(): Route {
  const tour = road([
    [DOWN + 0.7, TUNNEL_Z],
    [DOWN + 0.7, 172, 24],
    [20.2, 160, 24],
    [20.2, PUMPS_IN_Z - 0.4, 4],
    [-71.5, PUMPS_IN_Z - 0.4, 2],
    [-71.5, PUMPS_OUT_Z + 0.3, 2],
    [UP, PUMPS_OUT_Z + 0.3, 4],
    [UP, 156 + HALF_LANE, 4.5],
    ...inner(TO_STATION),
    [120 + HALF_LANE, 50.2, 1.35],
    [120 - HALF_LANE, 50.2, 1.35],
    ...STATION_TO_TUNNEL,
  ]);
  const off = at(tour, (x, z) => x < 10.5 && z < 145);
  const turn = at(tour, (x) => x < -61.5, off);
  const turned = at(tour, (x, z) => x > -62.5 && z > 140, turn + 8);
  const again = at(tour, (x) => x > 11.2, turned);
  const over = at(tour, (x) => x > 30.5, again);
  const farmOut = farmStretch(tour, over);
  const lot = at(tour, (x, z) => x > 110 && z < 64.5, farmOut.leave);
  const lotDone = at(tour, (x, z) => x < 120 && z > 64, lot + 14);
  const farmBack = farmStretch(tour, lotDone);
  const mouth = at(tour, (x, z) => x < MOUTH_EAST && z > 150, farmBack.leave);
  return {
    start: ['mouth'],
    startRule: 'downAcross',
    legs: [
      {
        road: tour,
        gates: [
          { line: turn, zone: 'forecourt' },
          { line: again, zone: 'mouth', rule: 'over' },
          { line: farmOut.enter - 1, zone: 'gate', shared: true },
          { line: lot, zone: 'lot' },
          { line: farmBack.enter - 1, zone: 'gate', shared: true },
          { line: mouth, zone: 'mouth', rule: 'up' },
        ],
        leaves: [
          { at: off, zone: 'mouth' },
          { at: turned, zone: 'forecourt' },
          { at: over, zone: 'mouth' },
          { at: farmOut.leave, zone: 'gate' },
          { at: lotDone, zone: 'lot' },
          { at: farmBack.leave, zone: 'gate' },
          { at: at(tour, (x, z) => z > 164 && x < 20, mouth), zone: 'mouth' },
        ],
      },
    ],
  };
}

export interface ValleyRoutes {
  readonly station: readonly Route[];
  readonly pumps: Route;
  readonly tractorOut: Route;
  readonly tractorHome: Route;
  readonly bicycle: Route;
}
let made: ValleyRoutes | undefined;
/** Every route, worked out the first time somebody asks. */
export const valleyRoutes = (): ValleyRoutes =>
  (made ??= {
    station: STATION_BAYS.map((_, bay) => stationRoute(bay)),
    pumps: pumpRoute(),
    tractorOut: tractorRoute(),
    tractorHome: tractorHomeRoute(),
    bicycle: bicycleRoute(),
  });
