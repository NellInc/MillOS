import * as THREE from 'three';
import { MILL_BANK } from '../../constants/millBank';
import { millOn } from '../../constants/millFinish';
import { MachineType } from '../../types';
import {
  buildSpoutRuns,
  getSpoutRiserX,
  spoutMachineKey,
  type PipeRouteFamily,
  type SpoutMachine,
  type SpoutPoint,
  type SpoutRun,
} from '../../simulation/spoutRuns';
import { SPOUT_PIPE_RADIUS, type SpoutRoute } from './spoutRoutes';

/**
 * THE GREAT FAN (B9): how the spouting is drawn, and only how it is drawn.
 *
 * The plant's own runs (`simulation/spoutRuns.ts`) are untouched: how far stock
 * travels is a plant figure, and the ledger, the saves and the layout planner go
 * on reading it there. Here each of its eleven links is drawn between the very
 * same two mouths by another way, and slim steel is laid beside it:
 *
 *   - Mills to sifters. Two slim pipes leave every machine's trunk, climb steeply
 *     over the gallery's rail and close up on one long beam that the sifters'
 *     gantries carry, each lot into the receiver over its own sifter. R.M. 103
 *     feeds sifter C and R.M. 104 feeds sifter A: the control room and the length
 *     of the gallery stand in their way, so they climb with their neighbours and
 *     run along the top of the beam to where they belong.
 *   - Sifters to packers. Each sock runs straight on into its pipe. The three are
 *     blown up to one hung bridge, over the hall floor to three receivers, and
 *     fall steeply from there, two pipes to a packer.
 *   - Silos to mills. Four slim lines in a tidy rank along the gallery, each
 *     sloping down into the back of its bank's level duct.
 *
 * Everything is in world metres. `spoutFanCraft.ts` builds the steel that carries it.
 */
// ART finMills: `CROWDED` goes when finMills is on for good
const SPREAD = {
  /** One pipe from each outer machine, and a lot as wide as the sifter it feeds. */
  feet: [0],
  pitch: 0.62,
  rank: [-0.7, 0, 0.5],
} as const;
const CROWDED = { feet: [-0.2, 0.25], pitch: 0.28, rank: [-1, 0, 0.92] } as const;
/** Whether the pipes stand apart and are carried halfway up (`spoutFanCraft.ts`). */
export const FAN_SPREADS = millOn(3);
const LOT = FAN_SPREADS ? SPREAD : CROWDED;

export const SPOUT_FAN = {
  radius: { intake: 0.115, main: 0.1, slim: 0.085, finished: 0.1 },
  /** Where a lift leaves the vertical behind its mill, clear above the long glass. */
  knee: 5,
  /** The beam over the gallery's front, its middle and half sizes [y, z]. */
  beam: { y: 14.88, z: 22.88, half: [0.13, 0.08], minX: -17.4, maxX: 17.2 },
  /** The top of the climb: over the beam and level into the receivers. */
  crest: { y: 15.3, z: 23.02 },
  /** The two lines that run on along the beam, over the others' heads. */
  through: [
    { y: 15.6, z: 22.86 },
    { y: 15.86, z: 22.7 },
  ],
  /** The plenum's mouth, where the slim pipes end. */
  mouthZ: 22.3,
  pitch: LOT.pitch,
  /** Middle of each sifter's rank of mouths, from its own centre. */
  rank: LOT.rank,
  /** Each receiver's middle height, over sifter and packer alike. */
  receiverY: 15.3,
  /** The outer machines' two pipes, and how far a middle machine's second one stands off. */
  feet: LOT.feet,
  second: [0.45, -0.45, -0.45, -0.45],
  /** Which receiver the slim pipes of each machine climb to: west, middle's second, east. */
  goes: [
    [0, 0, 0],
    [0, 0, 1],
    [1, 1, 1],
    [2, 2, 2],
  ],
  /** Which receiver each plant line climbs beside: its own, or the one it passes. */
  climbs: [0, 1, 1, 2],
  /** The flour lines' level and the bridge's two ends. */
  bridge: { y: 14.15, from: 10.9, to: -8.6, pitch: 0.42 },
  /** Receivers over the packers: how far in toward the middle, and where their cones end. */
  packing: { inward: 0.4, z: -10, coneFoot: 12.3, breech: 6.5 },
  /** Under each sock: straight down to here, then off toward the hall, still falling. */
  sockElbow: 6.1,
  north: { y: 5, z: 14.2 },
  intake: { y: 6.86, z: 26.2, pitch: 0.33 },
} as const;

export interface FanPipe {
  readonly family: PipeRouteFamily;
  /** The plant's link it belongs to. */
  readonly from: string;
  readonly to: string;
  readonly radius: number;
  readonly points: readonly SpoutPoint[];
  readonly curve: THREE.CurvePath<THREE.Vector3>;
}

export interface SpoutFan {
  /** One for each of the plant's runs, in their order, with their own two ends. */
  readonly routes: readonly SpoutRoute[];
  /** The bore each of those is drawn at. */
  readonly radii: readonly number[];
  /** Steel only: no glass, no reading and no sound of its own. */
  readonly slim: readonly FanPipe[];
}

/** Straights joined by short tangent bends, as `spoutRuns.ts` lays its own. */
export function fanCurve(points: readonly SpoutPoint[], bend: number) {
  const at = points.map((p) => new THREE.Vector3(...p));
  const path = new THREE.CurvePath<THREE.Vector3>();
  let cursor = at[0];
  for (let i = 1; i < at.length - 1; i++) {
    const [before, corner, after] = [at[i - 1], at[i], at[i + 1]];
    const back = before.clone().sub(corner);
    const on = after.clone().sub(corner);
    const reach = Math.min(bend, back.length() * 0.45, on.length() * 0.45);
    const entry = corner.clone().add(back.setLength(reach));
    const exit = corner.clone().add(on.setLength(reach));
    // The stem over a mouth has to stay exactly upright: the glass is cut from it.
    if (before.x === corner.x && before.z === corner.z) entry.setX(corner.x).setZ(corner.z);
    if (after.x === corner.x && after.z === corner.z) exit.setX(corner.x).setZ(corner.z);
    path.add(new THREE.LineCurve3(cursor, entry));
    path.add(new THREE.QuadraticBezierCurve3(entry, corner.clone(), exit));
    cursor = exit;
  }
  path.add(new THREE.LineCurve3(cursor, at[at.length - 1]));
  path.arcLengthDivisions = 400;
  return path;
}

const ends = (run: SpoutRun) => [run.points[0], run.points[run.points.length - 1]] as const;

/** The plant's own line, silo to mill. */
function intakeWay(run: SpoutRun, lane: number): SpoutPoint[] {
  const [start, end] = ends(run);
  const { y, z, pitch } = SPOUT_FAN.intake;
  const at = z + lane * pitch;
  // Out by the silos the lines nest one inside the next; the one that comes from
  // the other side passes under them and steps up into the rank.
  const under = start[2] < at;
  const out = start[0] + (under ? 0 : (2 - lane) * pitch);
  const low = under ? y - 0.4 : y;
  return [
    start,
    [start[0], low, start[2]],
    ...(out === start[0] ? [] : [[out, y, start[2] - 1.2] as SpoutPoint]),
    [out, low, at],
    ...(under ? [[start[0] - 1.6, y, at] as SpoutPoint] : []),
    [end[0], y, at],
    [end[0], MILL_BANK.header.y, end[2]],
    end,
  ];
}

function finishedWay(run: SpoutRun): SpoutPoint[] {
  const [start, end] = ends(run);
  const { bridge, packing, sockElbow, north } = SPOUT_FAN;
  const lane = (start[0] / 14) * bridge.pitch;
  const over = end[0] * packing.inward;
  return [
    start,
    [start[0], sockElbow, start[2]],
    [getSpoutRiserX(start[0]), north.y, north.z],
    [lane, bridge.y, bridge.from],
    [lane, bridge.y, bridge.to],
    [over, bridge.y, packing.z],
    [over, packing.coneFoot, packing.z],
    [end[0], packing.breech, end[2]],
    end,
  ];
}

/** Every pipe that climbs to one receiver, west to east, with its place in the rank. */
interface Climber {
  readonly mill: SpoutMachine;
  readonly foot: number;
  /** The plant's run, or null for the slim steel beside it. */
  readonly run: SpoutRun | null;
}

function climbWays(runs: readonly SpoutRun[], machines: readonly SpoutMachine[]) {
  const mills = machines.filter((m) => m.type === MachineType.ROLLER_MILL);
  const sifters = machines.filter((m) => m.type === MachineType.PLANSIFTER);
  const fan = SPOUT_FAN;
  const ranks: Climber[][] = sifters.map(() => []);
  const mains = new Map<SpoutRun, SpoutPoint[]>();
  const slim: { points: SpoutPoint[]; mill: string; sifter: string }[] = [];
  mills.forEach((mill, i) => {
    const run = runs.find((r) => r.family === 'pneumatic' && r.fromMachineId === mill.id) ?? null;
    const goes = fan.goes[i % fan.goes.length];
    const put = (rank: number, foot: number, own: SpoutRun | null) =>
      ranks[rank % ranks.length]?.push({ mill, foot: mill.position[0] + foot, run: own });
    for (const foot of fan.feet) {
      put(goes[0], -MILL_BANK.pitch + foot, null);
      put(goes[2], MILL_BANK.pitch + foot, null);
    }
    put(goes[1], fan.second[i % fan.second.length], null);
    if (run) put(fan.climbs[i % fan.climbs.length], 0, run);
  });
  // The lines that run on do so one over the other, in the order they are met.
  let through = 0;
  ranks.forEach((rank, s) => {
    const sifter = sifters[s];
    // In order, no pipe ever crosses its neighbour on the way up.
    rank.sort((a, b) => a.foot - b.foot);
    // One that runs on past climbs over its neighbours' heads and wants more room.
    const room = rank.map(({ run }) => (run && run.toMachineId !== sifter.id ? 1.5 : 1));
    const wide = room.reduce((sum, r) => sum + r, 0);
    rank.forEach(({ mill, foot, run }, i) => {
      const before = room.slice(0, i).reduce((sum, r) => sum + r, room[i] / 2);
      const x =
        sifter.position[0] + fan.rank[s % fan.rank.length] + (before - wide / 2) * fan.pitch;
      const start: SpoutPoint = run
        ? run.points[0]
        : [foot, SLIM_FOOT_Y, runs.find((r) => r.family === 'pneumatic')!.points[0][2]];
      const knee: SpoutPoint = [start[0], fan.knee, start[2]];
      if (!run) {
        slim.push({
          points: [start, knee, [x, fan.crest.y, fan.crest.z], [x, fan.crest.y, fan.mouthZ]],
          mill: mill.id,
          sifter: sifter.id,
        });
        return;
      }
      const end = run.points[run.points.length - 1];
      if (run.toMachineId === sifter.id) {
        mains.set(run, [
          start,
          knee,
          [x, fan.crest.y, fan.crest.z],
          [x, fan.crest.y, fan.mouthZ],
          [end[0], fan.receiverY, end[2]],
          end,
        ]);
        return;
      }
      const level = fan.through[through++ % fan.through.length];
      const stop = end[0] + (end[0] > x ? -0.3 : 0.45);
      mains.set(run, [
        start,
        knee,
        [x, level.y, level.z],
        [stop, level.y, level.z],
        [end[0], fan.receiverY, end[2]],
        end,
      ]);
    });
  });
  return { mains, slim };
}

/** On the crown of the trunk along a bank's back. */
const SLIM_FOOT_Y = 2.12;

function drawn(run: SpoutRun, points: readonly SpoutPoint[], bend: number): SpoutRoute {
  const curve = fanCurve(points, bend);
  return {
    family: run.family,
    fromMachineId: run.fromMachineId,
    toMachineId: run.toMachineId,
    curve,
    bounds: new THREE.Box3()
      .setFromPoints(points.map((p) => new THREE.Vector3(...p)))
      .expandByScalar(SPOUT_PIPE_RADIUS),
    length: curve.getLength(),
  };
}

let cachedKey: string | null = null;
let cached: SpoutFan | null = null;

/** The whole fan for a layout, kept until the layout itself changes. */
export function buildSpoutFan(machines: readonly SpoutMachine[]): SpoutFan {
  const key = spoutMachineKey(machines);
  if (cached && key === cachedKey) return cached;
  const runs = buildSpoutRuns(machines);
  const { radius, packing } = SPOUT_FAN;
  const climbs = climbWays(runs, machines);
  const slim: FanPipe[] = climbs.slim.map(({ points, mill, sifter }) => ({
    family: 'pneumatic',
    from: mill,
    to: sifter,
    radius: radius.slim,
    points,
    curve: fanCurve(points, 0.5),
  }));
  let lane = 0;
  const routes = runs.map((run) => {
    if (run.family === 'intake') return drawn(run, intakeWay(run, lane++), 0.4);
    if (run.family === 'pneumatic') return drawn(run, climbs.mains.get(run) ?? run.points, 0.45);
    const points = finishedWay(run);
    // The receiver's other outlet: a second pipe to the same packer, behind the first.
    const over = points[6];
    const [x, , z] = points[8];
    const twin: SpoutPoint[] = [
      [over[0], packing.coneFoot + 0.02, over[2] + 0.36],
      [over[0], packing.coneFoot - 0.42, over[2] + 0.36],
      [x, packing.breech + 0.12, z + 0.34],
      [x, packing.breech - 0.42, z + 0.03],
    ];
    slim.push({
      family: 'finished',
      from: run.fromMachineId,
      to: run.toMachineId,
      radius: radius.finished,
      points: twin,
      curve: fanCurve(twin, 0.4),
    });
    return drawn(run, points, 0.45);
  });
  cachedKey = key;
  cached = {
    routes,
    radii: routes.map(({ family }) =>
      family === 'intake' ? radius.intake : family === 'pneumatic' ? radius.main : radius.finished
    ),
    slim,
  };
  return cached;
}
