/**
 * The rooms built inside the hall, for a camera that rides along (art entry H3):
 * the staff rooms and the quiet room. Their walls and roofs hide what is behind
 * them. Their glass is apart, because a click goes through it and a camera does not.
 */
import { QUIET_ROOM } from '../../constants/accessibilityLayout';
import { QUIET_WINDOW, quietRoomSolids, ROOM_FINISH_ON } from '../../constants/quietRoomLayout';
import {
  FACILITY_BLOCKS,
  FACILITY_CEILING,
  FACILITY_DECK_BOTTOM,
  FACILITY_DECK_TOP,
  FACILITY_PARAPET_TOP,
  FACILITY_WALLS,
  wallPlan,
  type FacilityOpening,
  type PlanRect,
} from '../facilities/facilityLayout';
import type { CameraSolid } from './cameraSolids';

const walls: CameraSolid[] = [];
const panes: CameraSolid[] = [];

/** One wall, whole between its openings, with what stands over and under each of them. */
function raise(
  plan: (from: number, to: number) => PlanRect,
  from: number,
  to: number,
  maxY: number,
  openings: readonly FacilityOpening[]
): void {
  let at = from;
  for (const gap of [...openings].sort((a, b) => a.from - b.from)) {
    const across = plan(gap.from, gap.to);
    walls.push({ ...plan(at, gap.from), minY: 0, maxY });
    walls.push({ ...across, minY: gap.head, maxY });
    if (gap.sill > 0) walls.push({ ...across, minY: 0, maxY: gap.sill });
    if (gap.kind !== 'door')
      (gap.kind === 'window' ? panes : walls).push({ ...across, minY: gap.sill, maxY: gap.head });
    at = gap.to;
  }
  walls.push({ ...plan(at, to), minY: 0, maxY });
}

for (const wall of FACILITY_WALLS)
  raise(
    (from, to) => wallPlan(wall, from, to),
    wall.from,
    wall.to,
    wall.outer ? FACILITY_PARAPET_TOP : FACILITY_DECK_BOTTOM,
    wall.openings
  );
for (const { minX, maxX, minZ, maxZ } of FACILITY_BLOCKS)
  walls.push({ minX, maxX, minZ, maxZ, minY: FACILITY_CEILING, maxY: FACILITY_DECK_TOP });

const { centre, width, depth, height } = QUIET_ROOM;
const [x, , z] = centre;
const glazed: readonly FacilityOpening[] = [
  {
    id: 'quiet-room-window',
    kind: 'window',
    from: z + QUIET_WINDOW.minZ,
    to: z + QUIET_WINDOW.maxZ,
    sill: QUIET_WINDOW.sill,
    head: QUIET_WINDOW.head,
  },
];
for (const { id, height: maxY, minX, maxX, minZ, maxZ } of quietRoomSolids())
  // Its whole front is glass, and B19 gave its east wall a window.
  if (id.startsWith('quiet-room-south')) panes.push({ minX, maxX, minZ, maxZ, minY: 0, maxY });
  else
    raise(
      (from, to) => ({ minX, maxX, minZ: from, maxZ: to }),
      minZ,
      maxZ,
      maxY,
      ROOM_FINISH_ON && id === 'quiet-room-east' ? glazed : []
    );
walls.push({
  minX: x - width / 2,
  maxX: x + width / 2,
  minZ: z - depth / 2,
  maxZ: z + depth / 2,
  minY: height - 0.1,
  maxY: height,
});

export const ROOM_WALLS: readonly CameraSolid[] = walls;
export const ROOM_PANES: readonly CameraSolid[] = panes;
