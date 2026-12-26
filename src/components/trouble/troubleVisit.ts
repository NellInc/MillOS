import { PACKING_VACUUM_ON } from '../../constants/packingVacuum';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { WORK_POSTS, WORK_POSTS_ON } from '../../constants/workPosts';
import type {
  CommunityOperationsSnapshot,
  CommunityPerson,
  InspectionVisit,
} from '../../simulation/communityLife';
import { faultWays } from '../../simulation/faultWays';
import { hallFloorHeight } from '../../simulation/hallFloor';
import { facing, MILL_LOOK } from './troubleAnchors';

/**
 * WHO COMES TO LOOK (B5).
 *
 * The mill engineer walks up to whatever is in trouble: a warning as well as a
 * failure, and right up to the machine rather than to its aisle. Until they are
 * on their way, the machine's own operator steps up to it; one who works right at
 * it (C1) lets go and stands clear of the spill until it is over. Only someone at
 * their own working post goes, and they are back at it before their break
 * (`followInspection` keeps that rule): nobody's own time is touched (D-058).
 *
 * Only where people stand changes. No store is written and the plant never
 * reads it.
 */
type Route = { readonly points: number[][]; readonly length: number; readonly turn: number };
type Point = readonly [number, number];

const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
/** The engineer's own lane, in front of the pads and behind the operators' backs. */
const FRONT_LANE = 34.9;
/** Between the banks' hose reels by the gallery posts (z 25.55) and the mill pads (from z 26.5). */
const HOSE_LANE = 26.3;
/** How far east of a mill's middle they come up to it: past its operator, short of the alert lamp. */
const MILL_SIDE = 1.2;
/** Up on the pad, before they turn in to the mill. */
const MILL_FRONT = 33.05;
/** The hands who work right at a mill's front (C1), as far east of its middle as they stand. */
const handAt = (x: number): number | undefined =>
  WORK_POSTS_ON
    ? [WORK_POSTS.millWest, WORK_POSTS.millEast]
        .map(({ stand }) => stand[0] - x)
        .find((off) => Math.abs(off) < 2)
    : undefined;

/**
 * Where the engineer stands to look into each machine, how they come to it, and
 * what they look at. The long way is the engineer's clear one (`faultWays`);
 * only the last steps, right up to the machine, are added here.
 */
function engineerRoute(
  home: Point,
  id: string,
  ways: ReturnType<typeof faultWays>
): { path: Point[]; at: Point } | null {
  const mill = rollerMills.find((unit) => unit.id === id);
  if (mill) {
    const [x, , z] = mill.position;
    // A metre clear of whoever works at it, and of their way out.
    const east = Math.max(MILL_LOOK.x, (handAt(x) ?? -1) + 1);
    const side = Math.max(MILL_SIDE, east);
    const stand: Point = [x + east, z + MILL_LOOK.z];
    const at: Point = [x - 0.35, z + 1.1];
    // C1: they work at this one; a step or two along its front is all it takes.
    if (WORK_POSTS_ON && Math.abs(home[0] - x) < 1) return { path: [home, stand], at };
    return {
      path: [home, [home[0], FRONT_LANE], [x + side, FRONT_LANE], [x + side, MILL_FRONT], stand],
      at,
    };
  }
  const way = ways.get(id)?.points.map(([x, z]): Point => [x, z]);
  if (!way) return null;
  const sifter = sifters.find((unit) => unit.id === id);
  if (sifter) {
    // Under the gallery, by the flour that has come down through its throat. In from the lane
    // between the hose reel and the spill kit; by sifter A, past the motor control cabinet.
    const [x, , z] = sifter.position;
    const down = x + (id === 'sifter-a' ? 2 : 1.15);
    const lane = way.slice(0, -1).map(([px, pz]): Point => [px, Math.max(pz, HOSE_LANE)]);
    return {
      path: [...lane, [down, HOSE_LANE], [down, z + 2.2], [x + 2, z + 1.5]],
      at: [x, z],
    };
  }
  const packer = packers.find((unit) => unit.id === id);
  if (packer) {
    const [x, , z] = packer.position;
    // B4: the drum stands west of packer-1 and its user works in front, so they look from the other side.
    const stand: Point =
      PACKING_VACUUM_ON && id === 'packer-1' ? [x + 0.9, z + 2.6] : [x - 2.35, z + 1.75];
    return { path: [...way.slice(0, -1), [stand[0], way.at(-1)![1]], stand], at: [x - 1.2, z] };
  }
  return null;
}

/** An operator's own step or two up to their mill, west of the spill; the engineer's lane stays clear. */
function operatorRoute(home: Point, person: CommunityPerson): { path: Point[]; at: Point } | null {
  const mill = rollerMills.find((unit) => unit.id === person.machineId);
  if (!mill || person.role !== 'Operator') return null;
  const [x, , z] = mill.position;
  // C1: they are at it. They let go of it, and stand clear of what comes out of its left door.
  const stand: Point = WORK_POSTS_ON
    ? [x + (home[0] > x ? 0.75 : -1.95), z + 1.62]
    : [x + 0.3, home[1] - 0.12];
  return { path: [home, stand], at: [x - 0.35, z + 1.1] };
}

function measured(plan: { path: Point[]; at: Point } | null): Route | undefined {
  if (!plan) return undefined;
  const { path, at } = plan;
  let length = 0;
  for (let i = 1; i < path.length; i++)
    length += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return { points: path.map((p) => [...p]), length, turn: facing(path[path.length - 1], at) };
}

/** The machine most in need of a visit: a failure before a warning, somebody's own before another's. */
export function troubledMachine(
  operations: CommunityOperationsSnapshot,
  own?: string
): string | undefined {
  let found: string | undefined;
  let worst = 0;
  for (const { id, status } of operations.machines) {
    if (status !== 'critical' && status !== 'warning') continue;
    if (id.startsWith('silo')) continue;
    const weight = (status === 'critical' ? 2 : 1) + (id === own ? 0.5 : 0);
    if (weight > worst) {
      worst = weight;
      found = id;
    }
  }
  return found;
}

export interface TroubleVisitor extends InspectionVisit {
  target: string | undefined;
}

/** One person's standing answer to trouble; `aim` it each frame. Null for somebody who never goes. */
export function troubleVisitor(person: CommunityPerson): TroubleVisitor | null {
  const engineer = person.id === 'mill-engineer';
  if (!engineer && !(person.role === 'Operator' && person.machineId?.startsWith('rm-')))
    return null;
  if (person.district !== 'mill') return null;
  const [hx, , hz] = person.stops[0].position;
  const home: Point = [hx, hz];
  const routes = new Map<string, Route>();
  if (engineer) {
    const ways = faultWays([hx, hz]);
    for (const { id } of [...rollerMills, ...sifters, ...packers]) {
      const route = measured(engineerRoute(home, id, ways));
      if (route) routes.set(id, route);
    }
  } else {
    const route = measured(operatorRoute(home, person));
    if (route) routes.set(person.machineId!, route);
  }
  return { target: undefined, route: (id) => routes.get(id), floor: hallFloorHeight };
}

/** Set who this visitor goes to now. `attended` is the machine the engineer is already going to. */
export function aimVisitor(
  visitor: TroubleVisitor,
  person: CommunityPerson,
  operations: CommunityOperationsSnapshot,
  attended: string | undefined
): void {
  if (person.id === 'mill-engineer') {
    visitor.target = troubledMachine(operations, person.machineId);
    return;
  }
  const own = operations.machines.find(({ id }) => id === person.machineId)?.status;
  visitor.target =
    (own === 'critical' || own === 'warning') && (WORK_POSTS_ON || attended !== person.machineId)
      ? person.machineId
      : undefined;
}
