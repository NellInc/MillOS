/**
 * Where the wind has laid the leaves (E17): long drifts against the foot of a
 * kerb, a hedge or a wall. Every line here is measured off the thing it lies
 * against; the drift is centred on that face, so half of it is inside.
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { buildPerimeterKerbRuns, PERIMETER_KERB_SECTION } from '../exterior/perimeterKerbLayout';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import type { TreeKind } from '../scenery/valleyTrees/treeKinds';
import { treeSeed } from '../scenery/treeForms';
import { SQUARE_WALL_SOLIDS } from '../village/square/squareWallsPlan';
import { litterDry, type LitterPlace } from './litterPlaces';

export interface LitterLine {
  readonly from: readonly [x: number, z: number];
  readonly to: readonly [x: number, z: number];
  /** What fell there. */
  readonly kinds: readonly TreeKind[];
  /** Metres of drift out from the face. */
  readonly out: number;
  /** Share of the line that has any. */
  readonly share: number;
}

const [VX, , VZ] = SITE_LAYOUT.landmarks.village.position;
const HALL: readonly TreeKind[] = ['lime', 'beech', 'oak'];

/** The town hall's privet, street side and front (`TOWN_HALL_PRIVET_RUNS`, turned half about at village z 20). */
const PRIVET: readonly LitterLine[] = [
  { from: [VX + 8.78, VZ + 14], to: [VX + 8.78, VZ + 26], kinds: HALL, out: 0.7, share: 0.85 },
  { from: [VX - 8.48, VZ + 14], to: [VX - 8.48, VZ + 26], kinds: HALL, out: 0.7, share: 0.7 },
  { from: [VX + 4.2, VZ + 11.33], to: [VX + 7.6, VZ + 11.33], kinds: HALL, out: 0.6, share: 0.9 },
  { from: [VX - 7.6, VZ + 11.33], to: [VX - 4.2, VZ + 11.33], kinds: HALL, out: 0.6, share: 0.9 },
];

/** The canal's east parapet, along the lime walk. */
const PARAPET: LitterLine = {
  from: [-138.45, -44],
  to: [-138.45, 38],
  kinds: ['lime'],
  out: 0.6,
  share: 0.8,
};

/** The square's garden walls, both sides of each. Not a pier, a rail or a gate. */
const walls = (): LitterLine[] =>
  SQUARE_WALL_SOLIDS.flatMap(({ minX, maxX, minZ, maxZ }) => {
    const wide = maxX - minX,
      deep = maxZ - minZ;
    if (Math.max(wide, deep) < 2 || Math.min(wide, deep) > 0.8) return [];
    const long = { kinds: HALL, out: 0.55, share: 0.6 } as const;
    return deep > wide
      ? [minX, maxX].map((x) => ({
          ...long,
          from: [VX + x, VZ + minZ] as const,
          to: [VX + x, VZ + maxZ] as const,
        }))
      : [minZ, maxZ].map((z) => ({
          ...long,
          from: [VX + minX, VZ + z] as const,
          to: [VX + maxX, VZ + z] as const,
        }));
  });

/** The yard's kerb, on the paving side: the wind crosses the yard and drops them there. */
const kerbs = (): LitterLine[] =>
  buildPerimeterKerbRuns().map(({ side, line, outward, from, to }) => {
    const face = line + outward * PERIMETER_KERB_SECTION.kerbInner;
    const long = { kinds: ['oak', 'birch', 'beech'], out: 0.75, share: 0.38 } as const;
    return side === 'east' || side === 'west'
      ? { ...long, from: [face, from], to: [face, to] }
      : { ...long, from: [from, face], to: [to, face] };
  });

export const litterLines = (): LitterLine[] => [
  ...PRIVET,
  PARAPET,
  ...(artOn('F2') ? walls() : []),
  ...kerbs(),
];

/** The drifts along one line: uneven lengths, uneven gaps. */
export function driftsAlong(line: LitterLine, segments: number): LitterPlace[] {
  const [x0, z0] = line.from;
  const dx = line.to[0] - x0,
    dz = line.to[1] - z0;
  const length = Math.hypot(dx, dz);
  const places: LitterPlace[] = [];
  const step = 3.4;
  for (let at = step / 2, n = 0; at < length - 0.5; at += step, n++) {
    const seed = (k: number) => treeSeed([x0 + n * 1.7, 0, z0 - n * 2.3], 90 + k);
    if (seed(0) > line.share) continue;
    const middle = Math.min(length - 0.7, Math.max(0.7, at + (seed(1) - 0.5) * 1.6));
    // Never past the end of what it lies against.
    const reach = Math.min(1.5 + seed(2) * 1.8, middle, length - middle);
    const x = x0 + (dx / length) * middle,
      z = z0 + (dz / length) * middle;
    // The parapet itself keeps the water off.
    if (line !== PARAPET && !litterDry(x, z)) continue;
    places.push({
      x,
      y: Math.max(0, sampleTerrainGroundHeight(x, z, segments)),
      z,
      reach,
      slope: [0, 0],
      kind: line.kinds[Math.floor(seed(3) * line.kinds.length)],
      heap: 0,
      drift: { angle: Math.atan2(dz, dx), out: line.out * (0.7 + 0.6 * seed(4)) },
    });
  }
  return places;
}
