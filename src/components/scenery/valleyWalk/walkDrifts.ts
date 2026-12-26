/**
 * Wild flowers by the walk (art entry E9): the new paths keep a mown verge, which
 * took the meadow away from two of the best seats and left bare earth at the two
 * corners over the meadow. `GroundCover` plants these with its own.
 */
import { MEADOW_GATES, MEADOW_YARD_X } from '../../../constants/meadowYards';
import { onRealmWalk } from '../../../constants/publicRealmLayout';
import { artOn } from '../../../runtime/artSwitches';
import { VALLEY_WALK_SOLIDS } from '../../../constants/valleyWalk';

const SOFT = artOn('finFields');

/** Middle, half size and clumps of each drift; an oval with a ragged edge. */
const DRIFTS = [
  { x: -145.8, z: 113, halfX: 7.4, halfZ: 2.7, clumps: 120 }, // behind the canal bench
  { x: -72.4, z: 164.6, halfX: 9.5, halfZ: 2.4, clumps: 130 }, // behind the meadow bench
  { x: -18.9, z: 159.6, halfX: 2.1, halfZ: 4.6, clumps: 60 }, // the meadow's two corners
  { x: -126.6, z: 162.8, halfX: 4.8, halfZ: 1.9, clumps: 60 },
] as const;

const chance = (n: number) => {
  const v = Math.sin(n * 91.17 + 3.1) * 43758.5453;
  return v - Math.floor(v);
};

/** The way in at a yard's back gate is trodden, not in flower. */
const atGate = (x: number, z: number) =>
  x > MEADOW_YARD_X - 6 && MEADOW_GATES.some(([a, b]) => z > a - 0.35 && z < b + 0.35);

export function walkDrifts(
  plant: (
    kind: 'wildflowers' | 'longGrass',
    x: number,
    z: number,
    seed: number,
    water?: boolean,
    heightScale?: number
  ) => void
) {
  let n = 0;
  for (const { x, z, halfX, halfZ, clumps } of DRIFTS)
    for (let i = 0; i < clumps; i++) {
      const turn = chance(++n) * Math.PI * 2;
      // finFields: it thins and sinks into the turf; a knife had cut it round at full height.
      const reach =
        chance(++n) ** (SOFT ? 0.72 : 0.5) *
        (SOFT ? 1.25 : 1) *
        (0.82 + 0.18 * Math.sin(turn * 3 + x));
      const [px, pz] = [x + Math.cos(turn) * reach * halfX, z + Math.sin(turn) * reach * halfZ];
      const kind = chance(++n) < 0.72 ? 'wildflowers' : 'longGrass';
      const verge = SOFT ? 0.45 + 0.7 * chance(n + 0.5) : 0.45;
      if (onRealmWalk(px, pz, verge) || atGate(px, pz)) continue;
      const taken = VALLEY_WALK_SOLIDS.some(
        (s) => px > s.minX - 0.35 && px < s.maxX + 0.35 && pz > s.minZ - 0.35 && pz < s.maxZ + 0.35
      );
      const height = SOFT ? 1.05 - 0.72 * Math.min(1, reach) : 1;
      if (!taken) plant(kind, px, pz, n * 0.17, false, height);
    }
}
