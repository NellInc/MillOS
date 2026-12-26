import { shiftGate } from '../../stores/walkShift';
import { CONTROL_ROOM as room, LIFT_X, LIFT_Z, walkGallery } from '../../constants/galleryLayout';
import {
  INCIDENT_FLOOR_PATHS,
  INCIDENT_GALLERY_STANDS,
  type IncidentApproach,
} from '../../constants/incidentPlaces';
import { MEADOW_HOME_START, MILL_BOARDING_MARK } from '../../constants/meadowWay';
import {
  CANAL_BYPASS,
  FARMHOUSE_NORTH_WALK,
  MEADOW_CROSSING,
  MEADOW_WALK,
  type RealmPoint,
} from '../../constants/publicRealmLayout';
import { SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { BOOKING_WALK, HILL_WALK, RIVER_WALK } from '../../constants/stepFreePaths';
import { meadowPad, millPad, nearbyStop } from '../../simulation/route42';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { isWorkGoal, WORK_FLOOR_PATHS, type WorkGoal } from '../../chronicle/workSites';
import { MILL_FRONT_Z, type MillGoal } from '../../simulation/millRound';
import { FRONT_WALK, HALL_WALKS } from '../../constants/hallWalks';
import { PALLET_PATHS, type PalletGoal } from './palletGuide';
import { ACCESSIBLE_WC, FACILITY_DOOR_APPROACHES } from '../facilities/facilityLayout';

const { landmarks } = SITE_LAYOUT;
const [startX, , startZ] = SITE_LAYOUT.cameras.overview.position;
const crossing = MEADOW_CROSSING.x;
const millQueue: RealmPoint = [MILL_BOARDING_MARK[0], MILL_BOARDING_MARK[2]];
const shopZ = MEADOW_WALK[0].start[1];
const booth = BOOKING_WALK[0];
const gate = HILL_WALK[HILL_WALK.length - 1];
const [canalWest, canalEast] = CANAL_BYPASS.banks;
const ends = ({ X, Z }: { X: number; Z: number }): RealmPoint => [X, Z];
const roomDoor = (id: 'accessible-wc' | 'first-aid') => {
  const { outside, inside } = FACILITY_DOOR_APPROACHES.find((d) => d.room === id)!;
  return [
    [outside[0], -20],
    [outside[0], outside[2]],
    [inside[0], inside[2]],
  ] as const;
};
const [houseX, , houseZ] = landmarkLocalToWorld(landmarks.farm, [
  FARMHOUSE_NORTH_WALK.start[0],
  0,
  FARMHOUSE_NORTH_WALK.start[1],
]);

// Continuous itineraries in world metres. The tests drive these exact
// polylines in both directions with the production foot and wheel solvers.
export const WALK_ROUTES: Record<string, readonly RealmPoint[]> = {
  meadow: [
    [startX, startZ],
    [startX, shopZ],
    [crossing, shopZ],
    MEADOW_HOME_START,
    [crossing, 175],
    [9.65, 175],
    [9.65, meadowPad.z],
    [meadowPad.x, meadowPad.z],
  ],
  approach: [
    [crossing, shopZ],
    [crossing, 88],
    [30.8, 88],
  ],
  mill: [
    [millPad.x, millPad.z],
    // Split the gap between the wind cheek and postbox before turning up
    // the flags. The stone lip on the north bed runs out to x=29.51.
    [27.41, 137.23],
    [30.48, 137.23],
    [30.48, 135],
    [34.7, 135],
    [34.7, 96],
    [30.8, 88],
    [30.8, 82],
    [37, 76],
    shiftGate,
    ...HALL_WALKS.front,
  ],
  farm: [
    [houseX, 88],
    [houseX, houseZ],
    [85, 112.5],
  ],
  // Approach the two working displays from the open verge. A line from
  // the north walk goes through the cattle paddock and the closed fence.
  windmill: [
    [34.7, 134],
    [54.2, 134],
  ],
  henhouse: [
    [34.7, 125],
    [59.5, 125],
  ],
  station: [[30.8, 88], [booth.x, 88], [booth.x, booth.z], ...BOOKING_WALK.map(ends)],
  silos: [
    [37, 76],
    [53, 76],
    [53, 59],
    [57, 59],
  ],
  lift: HALL_WALKS.lift,
  // Along the front of the other three mills, and down the aisle to the lift.
  mills: [
    [-17, MILL_FRONT_Z],
    ...SITE_LAYOUT.machines.rollerMills
      .slice(1)
      .map(({ position }): RealmPoint => [position[0], MILL_FRONT_Z]),
  ],
  millAisle: HALL_WALKS.millAisle,
  packing: HALL_WALKS.packing,
  wc: [
    ...HALL_WALKS.accessibleWc,
    ...roomDoor('accessible-wc').slice(1),
    [ACCESSIBLE_WC.turning.x, ACCESSIBLE_WC.turning.z],
  ],
  firstAid: [[37, -20], ...roomDoor('first-aid')],
  village: [
    FRONT_WALK.west,
    [-37, FRONT_WALK.west[1]],
    [-37, -20],
    [-67, -20],
    [-67, -50],
    [-134.5, -50],
    [-134.5, -88],
    // Up one step-free ramp of the canal bridge, over the deck and down the other.
    [canalEast, -88],
    [canalEast, CANAL_BYPASS.z],
    [canalWest, CANAL_BYPASS.z],
    [canalWest, -88],
    [-155.3, -88],
    [-155.3, -59],
    [-177, -59],
  ],
  castle: [
    [37, 42],
    [37, -76],
    [-6, -76],
    [-6, -94],
    ...RIVER_WALK.map(ends),
    [-6, HILL_WALK[0].z],
    [HILL_WALK[0].x, HILL_WALK[0].z],
    ...HILL_WALK.map(ends),
    [gate.X + 10 * gate.u, gate.Z + 10 * gate.v],
  ],
};
export const GALLERY_ROUTE: readonly RealmPoint[] = [
  [LIFT_X, LIFT_Z + 2.94],
  [18, LIFT_Z + 2.94],
  [18, 23.55],
  [-14, 23.55],
];

const deskPath: readonly RealmPoint[] = [
  [room.door, 23.55],
  [room.door, room.z + 0.85],
  [room.x, room.z + 0.85],
  [room.x, room.z + 1.5],
];
const end = (path: readonly RealmPoint[]) => path[path.length - 1];
export const destinations = {
  meadowStop: end(WALK_ROUTES.meadow),
  millStop: WALK_ROUTES.mill[0],
  hall: end(WALK_ROUTES.mill),
  zonePacking: end(WALK_ROUTES.packing),
  lift: end(WALK_ROUTES.lift),
  gallery: end(GALLERY_ROUTE),
  zoneSilos: end(WALK_ROUTES.silos),
  firstAid: end(WALK_ROUTES.firstAid),
  wc: end(WALK_ROUTES.wc),
  windmill: end(WALK_ROUTES.windmill),
  henhouse: end(WALK_ROUTES.henhouse),
  farmhouse: end(WALK_ROUTES.farm),
  railway: end(WALK_ROUTES.station),
  village: end(WALK_ROUTES.village),
  castle: end(WALK_ROUTES.castle),
  home: MEADOW_HOME_START,
  gate: shiftGate,
};
export type Destination = keyof typeof destinations;
/**
 * Somewhere to walk to: a marked place, a mill's own screen, the beacon of a
 * live incident, a finished work, or the followed pallet.
 */
export type WalkGoal = Destination | MillGoal | 'incident' | WorkGoal | PalletGoal;
const marked = (goal: WalkGoal): goal is Destination => goal in destinations;
export type Direction = {
  path: RealmPoint[];
  next: WalkGoal;
  change: 'bus' | 'lift' | null;
  turn: number;
  metres: number;
};

const dist = (a: RealmPoint, b: RealmPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function projection(p: RealmPoint, a: RealmPoint, b: RealmPoint): RealmPoint {
  const x = b[0] - a[0],
    z = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z)));
  return [a[0] + t * x, a[1] + t * z];
}

// A junction is an authored corner on another run, including a T in the
// middle of a long straight. Never connect a projected crossing on another
// floor, or splice a shortcut across the interior of a bend.
function network(paths: readonly (readonly RealmPoint[])[], bus: boolean) {
  const nodes = [...new Map(paths.flat().map((p) => [p.join(), p])).values()];
  const index = (p: RealmPoint) => nodes.findIndex((n) => dist(n, p) < 1e-5);
  const neighbours = nodes.map(() => new Map<number, number>());
  const edges: [number, number][] = [];
  function link(a: number, b: number, cost: number) {
    neighbours[a].set(b, cost);
    neighbours[b].set(a, cost);
  }
  for (const path of paths)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      if (dist(a, b) < 1e-5) continue;
      const onLine = nodes
        .filter((p) => dist(p, projection(p, a, b)) < 1e-5)
        .sort((p, q) => dist(p, a) - dist(q, a));
      for (let j = 1; j < onLine.length; j++) {
        const u = index(onLine[j - 1]),
          v = index(onLine[j]);
        if (neighbours[u].has(v)) continue;
        link(u, v, dist(nodes[u], nodes[v]));
        edges.push([u, v]);
      }
    }
  // The 42 can connect stops, but a walker can never join it halfway.
  const meadow = index(destinations.meadowStop),
    mill = index(destinations.millStop);
  if (bus) link(meadow, mill, dist(destinations.meadowStop, destinations.millStop));
  const cache = new Map<number, { cost: number[]; via: number[] }>();
  function towards(goal: RealmPoint) {
    const target = index(goal);
    const saved = cache.get(target);
    if (saved) return saved;
    const cost = nodes.map(() => Infinity),
      via = nodes.map(() => -1),
      closed = new Set<number>();
    cost[target] = 0;
    for (;;) {
      let u = -1;
      for (let j = 0; j < nodes.length; j++)
        if (!closed.has(j) && cost[j] < (u < 0 ? Infinity : cost[u])) u = j;
      if (u < 0) break;
      closed.add(u);
      for (const [v, d] of neighbours[u])
        if (cost[u] + d < cost[v]) {
          cost[v] = cost[u] + d;
          via[v] = u;
        }
    }
    cache.set(target, { cost, via });
    return { cost, via };
  }
  return { nodes, edges, towards, meadow, mill };
}

let ground: ReturnType<typeof network> | undefined, deck: ReturnType<typeof network> | undefined;
// The same runs with the paths to the incident beacons. Kept apart, so a walk
// to any other place never joins one.
let incidentGround: ReturnType<typeof network> | undefined,
  incidentDeck: ReturnType<typeof network> | undefined;
// And with the paths to the Chronicle's finished works and beside the forklifts' lanes.
let workGround: ReturnType<typeof network> | undefined;
// And with the paths to a followed pallet, by where on them it is met: a
// forklift is met wherever it has got to. A few are kept, so standing still
// beside one builds nothing.
const palletGrounds = new Map<string, ReturnType<typeof network>>();
function palletGround(stand: RealmPoint) {
  const key = stand.join();
  let graph = palletGrounds.get(key);
  if (!graph) {
    graph = network(
      [
        ...Object.values(WALK_ROUTES),
        ...INCIDENT_FLOOR_PATHS,
        ...WORK_FLOOR_PATHS,
        ...PALLET_PATHS,
        [stand],
      ],
      true
    );
    if (palletGrounds.size >= 8) palletGrounds.clear();
    palletGrounds.set(key, graph);
  }
  return graph;
}

// A direction is permission to try a real movement. Refuse an off-route join
// that would slide along a wall, cut the corner of a fence, or mount a step.
export function canJoin(
  p: RealmPoint,
  target: RealmPoint,
  upstairs: boolean,
  chair: boolean,
  segments: number
) {
  const d = dist(p, target);
  if (d < 1e-5) return true;
  if (d > 12) return false;
  const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
  const at = {
    x: p[0],
    z: p[1],
    y: upstairs ? 0 : sampleWalkingGroundHeight(p[0], p[1], segments) + eye,
  };
  const n = Math.ceil(d / 0.09),
    dx = (target[0] - p[0]) / n,
    dz = (target[1] - p[1]) / n;
  for (let i = 1; i <= n; i++) {
    if (upstairs) walkGallery(at, dx, dz);
    else
      moveWalkingPosition(
        at,
        dx,
        dz,
        segments,
        true,
        eye,
        walkingCollides,
        chair ? 1.48 : 1.8,
        chair
      );
    if (Math.abs(at.x - p[0] - dx * i) > 1e-5 || Math.abs(at.z - p[1] - dz * i) > 1e-5)
      return false;
  }
  return true;
}

export function walkDirection(
  from: RealmPoint,
  yaw: number,
  goal: WalkGoal,
  upstairs: boolean,
  chair: boolean,
  segments: number,
  desk = false,
  /** Where a goal that is not a marked place is met on foot. */
  approach: IncidentApproach | null = null,
  /** Let the walk set out from the path to a finished work, or beside a forklift's lane. */
  fromWork = false
): Direction | null {
  if (![...from, yaw].every(Number.isFinite)) return null;
  if (!marked(goal) && !approach) return null;
  const stand = !marked(goal) && approach ? end(approach.path) : null;
  const graph =
    !upstairs && goal === 'pallet'
      ? palletGround(stand!)
      : !upstairs && (fromWork || isWorkGoal(goal))
        ? (workGround ??= network(
            [
              ...Object.values(WALK_ROUTES),
              ...INCIDENT_FLOOR_PATHS,
              ...WORK_FLOOR_PATHS,
              ...PALLET_PATHS,
            ],
            true
          ))
        : stand
          ? upstairs
            ? (incidentDeck ??= network(
                [GALLERY_ROUTE, deskPath, ...INCIDENT_GALLERY_STANDS],
                false
              ))
            : (incidentGround ??= network(
                [...Object.values(WALK_ROUTES), ...INCIDENT_FLOOR_PATHS],
                true
              ))
          : upstairs
            ? (deck ??= network([GALLERY_ROUTE, deskPath], false))
            : (ground ??= network(Object.values(WALK_ROUTES), true));
  const transfer = upstairs !== (stand ? !!approach?.upstairs : goal === 'gallery');
  let next: WalkGoal = transfer ? 'lift' : goal;
  let change: Direction['change'] = transfer ? 'lift' : null;
  const target =
    transfer && upstairs
      ? GALLERY_ROUTE[0]
      : desk && next === 'gallery'
        ? end(deskPath)
        : marked(next)
          ? destinations[next]
          : stand!;
  const { nodes, edges, mill, meadow } = graph;
  const { cost, via } = graph.towards(target);
  const candidates = [];
  for (const [i, j] of edges) {
    const p = projection(from, nodes[i], nodes[j]),
      d = dist(from, p);
    if (d > 12 || !Number.isFinite(cost[i])) continue;
    const a = dist(p, nodes[i]) + cost[i],
      b = dist(p, nodes[j]) + cost[j];
    candidates.push({ p, d, join: a < b ? i : j, remaining: Math.min(a, b) });
  }
  // At a junction either run is equally close: prefer the one ahead.
  candidates.sort((a, b) => a.d - b.d || a.remaining - b.remaining);
  const entry = candidates.find(({ p }) => canJoin(from, p, upstairs, chair, segments));
  if (!entry) return null;
  const path: RealmPoint[] = [from];
  if (entry.d > 1e-5) path.push(entry.p);
  for (let u = entry.join; u !== -1; u = via[u]) {
    if (dist(end(path), nodes[u]) > 1e-5) path.push(nodes[u]);
    if (u === mill && via[u] === meadow) {
      next = 'millStop';
      change = 'bus';
      break;
    }
    if (u === meadow && via[u] === mill) {
      next = 'meadowStop';
      change = 'bus';
      break;
    }
  }
  let metres = 0;
  for (let i = 1; i < path.length; i++) metres += dist(path[i - 1], path[i]);
  // Aim ahead on the straight rather than commanding tiny sideways steps.
  // The turn is retained on the drawn route and every cut is collision-checked.
  let aim = path[1] ?? from;
  for (let i = 2; i < path.length && dist(from, aim) < 0.88; i++) {
    const q = path[i],
      f = Math.min(1, 2.4 / dist(aim, q));
    const ahead: RealmPoint = [aim[0] + (q[0] - aim[0]) * f, aim[1] + (q[1] - aim[1]) * f];
    if (!canJoin(from, ahead, upstairs, chair, segments)) break;
    aim = ahead;
  }
  // The ramp lands at the very edge of the call area. One running stride
  // can skip it on every approach. Keep the lift on the map, but steer to
  // the painted 42 once there is a clear line past the postbox and glass.
  if (
    next === 'millStop' &&
    metres < 4 &&
    nearbyStop(...from) !== 'mill' &&
    canJoin(from, millQueue, upstairs, chair, segments)
  )
    aim = millQueue;
  const turn = Math.atan2(aim[0] - from[0], from[1] - aim[1]) + yaw;
  return { path, next, change, metres, turn: Math.atan2(Math.sin(turn), Math.cos(turn)) };
}
