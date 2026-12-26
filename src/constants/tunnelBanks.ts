/**
 * The earth beside the four tunnel mouths, as numbers: what a person on foot may
 * not walk into (E1). `earthFoot.ts` draws the same banks. No three.js, because
 * walking loads with the game's first file.
 */
import { artOn } from '../runtime/artSwitches';
import { RAILWAY_PORTALS } from './railwayLayout';
import { railRidgeAt } from './railRidge';
import { roadRidgeAt } from './roadRidge';
import { SITE_LAYOUT } from './siteLayout';

type Vec2 = readonly [number, number];

/** A wall that holds the fill back: from `start`, `length` along `dir`, top `high` to `low`. */
export interface WingWall {
  start: Vec2;
  dir: Vec2;
  length: number;
  high: number;
  low: number;
  /** endWater: half the way in, and how far out before the arch the pier beside it stands. */
  bore: number;
  pier: number;
}
/** The road portal's concrete wings, as `RoadTunnel` poses them (right-hand side). */
export const ROAD_WING: WingWall = {
  start: [8.8, -0.35],
  dir: [Math.cos(0.42), Math.sin(0.42)],
  length: 4.6,
  high: 6.2,
  low: 1.4,
  bore: 6,
  pier: 1.5,
};
/** The railway portal's brick wings, which come with this fill (`createRailWings`). */
export const RAIL_WING: WingWall = {
  start: [6.7, -0.1],
  dir: [Math.cos(0.5), Math.sin(0.5)],
  length: 4.9,
  high: 6.7,
  low: 1.15,
  bore: 4,
  pier: 0.6,
};

/** The hill's outer height across, as `roadTunnelHillOutline` has it. */
export const crownAt = (x: number) => -0.5 + 15.5 * Math.pow(Math.max(0, 1 - (x / 20.7) ** 2), 1.6);

const mouth = (
  { position, rotation }: { position: readonly [number, number, number]; rotation: number },
  wing: WingWall
) => ({ x: position[0], z: position[2], cos: Math.cos(rotation), sin: Math.sin(rotation), wing });
const MOUTHS = [
  ...Object.values(SITE_LAYOUT.roadTunnels).map((tunnel) => mouth(tunnel, ROAD_WING)),
  ...RAILWAY_PORTALS.map((portal) => mouth(portal, RAIL_WING)),
];

/** Half a wing wall and its cap's edge. */
const WALL = 0.5;
/** How far out from the middle the bank stops a walker, and how far past the end of the wing. */
const FLANK = 20.5,
  SPILL = 1.5;
/** endWater: the lining and the piers of the arch hold a walker as the bank beside them does. */
const LINED = artOn('endWater');
/** The hills run on past the edge of the walkable ground. */
const BACK = -95;

/**
 * Whether a body stands in a wing wall, the fill behind it or the hill over a
 * tunnel. The way in is open, and the toe of the bank, about a metre at most, may be
 * walked on to. `feet` is the height of the soles: a flight above passes over.
 */
export function tunnelBankBlocks(x: number, z: number, feet: number, radius = 0.4): boolean {
  let inBore = false;
  for (const { x: mx, z: mz, cos, sin, wing } of MOUTHS) {
    // The portal's own frame: the valley at +z, both sides alike.
    const across = Math.abs((x - mx) * cos - (z - mz) * sin),
      out = (x - mx) * sin + (z - mz) * cos;
    const { start, dir, length, high, bore, pier } = wing;
    if (
      LINED &&
      feet < high &&
      across > bore - radius &&
      across < start[0] &&
      out < pier + radius &&
      out > BACK
    )
      return true;
    if (across < start[0] - 0.2 - radius && out < 1 && out > BACK && feet < high) inBore = true;
    if (across < start[0] - 0.2 - radius || across > FLANK + radius || out < BACK) continue;
    if (feet >= Math.max(high, crownAt(across))) continue;
    const along = (across - start[0]) / dir[0];
    const front =
      along < length
        ? start[1] + along * dir[1] + (WALL + radius) / dir[0]
        : start[1] + length * dir[1] + SPILL + radius;
    if (out < front) return true;
  }
  // Under the arch the hillside is overhead.
  if (inBore) return false;
  // endHills: the banks of the railway's hillside, from knee height up.
  const ridge = railRidgeAt(x, z);
  if (ridge !== null && ridge > 0.8 && feet < ridge) return true;
  // endFarm: and those of the hillside the roads go into.
  const spur = roadRidgeAt(x, z);
  return spur !== null && spur > 0.8 && feet < spur;
}
