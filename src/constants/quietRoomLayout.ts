/**
 * The furnished quiet room (B19) in plain numbers: its window, and its walls for
 * anybody walking or driving into them. Where it stands is `QUIET_ROOM`.
 */
import { artOn } from '../runtime/artSwitches';
import { QUIET_ROOM } from './accessibilityLayout';

export const ROOM_FINISH_ON = artOn('B19');

/** The window in the east wall, over the little table: a seated person looks straight out. */
export const QUIET_WINDOW = Object.freeze({ minZ: -0.39, maxZ: 0.39, sill: 1.07, head: 2.02 });

/** The bench outside, on the lane side (`finRooms`): along the west wall, in the room's
 * frame, `depth` from the wall's own line to the bench's front edge. */
export const QUIET_BENCH = Object.freeze({ from: -0.72, to: 0.88, depth: 0.42, seat: 0.455 });

const WALL = 0.07;

/** The five pieces of wall round the room. Its doorway stays open. */
export function quietRoomSolids() {
  const { centre, width, depth, height, doorWidth } = QUIET_ROOM;
  const [cx, , cz] = centre;
  const hw = width / 2,
    hd = depth / 2;
  const wall = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => ({
    id: `quiet-room-${id}`,
    minX: cx + minX,
    maxX: cx + maxX,
    minZ: cz + minZ,
    maxZ: cz + maxZ,
    height,
  });
  const jamb = doorWidth / 2 + 0.06;
  return [
    wall('west', -hw, -hw + WALL, -hd, hd),
    wall('east', hw - WALL, hw, -hd, hd),
    wall('north', -hw, hw, hd - WALL, hd),
    wall('south-west', -hw, -jamb, -hd, -hd + 0.06),
    wall('south-east', jamb, hw, -hd, -hd + 0.06),
    // Nobody walks through the bench. Low, so a camera looks over it.
    ...(artOn('finRooms')
      ? [
          {
            ...wall('bench', -hw - QUIET_BENCH.depth, -hw, QUIET_BENCH.from, QUIET_BENCH.to),
            height: QUIET_BENCH.seat,
          },
        ]
      : []),
  ];
}
