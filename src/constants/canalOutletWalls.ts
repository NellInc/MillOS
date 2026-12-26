/**
 * The four stone walls of the canal's outlet, as a walker meets them (endWater): a metre of
 * masonry round the overflow, which used to let people through into the water and out again.
 * `CANAL_OUTLET_STONES` draws the same walls. No three.js: walking loads with the first file.
 */
import { SITE_LAYOUT } from './siteLayout';

const { canal, canalBranch } = SITE_LAYOUT.exteriorFeatures;
/** The outlet's width of water, and the thickness of its walls. */
const WIDTH = 8,
  THICK = 0.8;
const west = canalBranch.position[0] - canalBranch.width / 2,
  east = canalBranch.position[0] + canalBranch.width / 2,
  north = canalBranch.position[2] - canalBranch.length / 2,
  south = canalBranch.position[2] + canalBranch.length / 2,
  canalOuterWest = canal.position[0] - canal.width / 2 - 0.5;

const wall = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => ({
  id: `canal-outlet-${id}`,
  minX,
  maxX,
  minZ,
  maxZ,
});
export const CANAL_OUTLET_WALLS = [
  wall('south', west, east + THICK, south, south + THICK),
  wall('north', canalOuterWest, east - WIDTH, south - WIDTH - THICK, south - WIDTH),
  wall('east', east, east + THICK, north, south),
  wall('inner', east - WIDTH - THICK, east - WIDTH, north, south - WIDTH),
] as const;
