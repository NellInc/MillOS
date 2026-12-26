/**
 * THE YARD'S LONG CRACKS (finPaving): each lies once, on the poured concrete
 * round the hall, and wanders from a joint towards the next weak place. Most were
 * poured with tar; two patches of tarmac fill what broke up. The net of cracks
 * that was in the ground's own tile, in every bay, is gone (`terrainTextures.ts`).
 *
 * Plan data in world metres; no React, no materials.
 */
import { treeSeed } from '../scenery/treeForms';
import { artOn } from '../../runtime/artSwitches';
import type { GroundMend } from './groundFineLayout';
import type { PlanPoint } from './yardGroundLayout';

/** Where each crack starts and ends. The two at x 30 and -30 run on over the poured yard's edge. */
const CRACKS: readonly (readonly [from: PlanPoint, to: PlanPoint, open?: 'crack'])[] = [
  [[45.8, 60.6], [40.6, 68.4], 'crack'],
  [
    [27.4, 83.6],
    [33.4, 77.2],
  ],
  [
    [47.6, 71.2],
    [41.2, 77.6],
  ],
  [
    [63.2, 61],
    [70.4, 66.4],
  ],
  [[71.8, 39.6], [64.6, 33.2], 'crack'],
  [
    [60.4, 10.2],
    [67.8, 2.6],
  ],
  [
    [58.2, -29.8],
    [66, -35.6],
  ],
  [
    [33, -65.4],
    [40.6, -71.2],
  ],
  [
    [-40.2, -70.4],
    [-31.6, -66.8],
  ],
  [
    [-60.4, -20.2],
    [-66.2, -29.4],
  ],
  [[-75.2, 5.4], [-67, 11.8], 'crack'],
  [
    [-62.4, 41],
    [-55.4, 33.4],
  ],
  [
    [-50.6, 60.4],
    [-56.8, 52.2],
  ],
  [
    [-37.4, 88.2],
    [-27.8, 86.4],
  ],
  [[-28, 107.4], [-20.2, 101.4], 'crack'],
];

const STEP = 0.4;

/** A crack's middle line: it holds its way, and swings and starts aside as it goes. */
function wander([ax, az]: PlanPoint, [bx, bz]: PlanPoint, seed: number): PlanPoint[] {
  const length = Math.hypot(bx - ax, bz - az);
  const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
  const s = (stream: number) => treeSeed([seed * 2.31 + 0.7, 0, stream * 5.17], stream + 3);
  const steps = Math.round(length / STEP);
  const [swing, second] = [s(1) * 6.28, s(2) * 6.28];
  return Array.from({ length: steps + 1 }, (_, i): PlanPoint => {
    const t = (i / steps) * length;
    const aside =
      0.42 * Math.sin(t * 0.62 + swing) +
      0.17 * Math.sin(t * 1.9 + second) +
      (s(10 + i) - 0.5) * 0.12;
    return [ax + dx * t - dz * aside, az + dz * t + dx * aside];
  });
}

/** The cracks and the two patches, for the mesh that carries every other mend. */
export function yardConcreteMends(): GroundMend[] {
  const cracks = CRACKS.map(
    ([from, to, open], i): GroundMend => ({
      kind: open ?? 'seal',
      x: (from[0] + to[0]) / 2,
      z: (from[1] + to[1]) / 2,
      yaw: Math.atan2(to[0] - from[0], to[1] - from[1]),
      length: Math.hypot(to[0] - from[0], to[1] - from[1]),
      width: 0.5,
      tone: 1,
      opacity: open ? 0.8 : 0.62,
      along: wander(from, to, i),
    })
  );
  const patch = (x: number, z: number, length: number, width: number): GroundMend => ({
    kind: 'patch',
    x,
    z,
    yaw: 0,
    length,
    width,
    tone: 1.35,
    opacity: 0.84,
  });
  return [
    ...cracks,
    patch(41.6, 81.4, 2.3, 1.7),
    patch(-53.4, 45.6, 1.5, 2.6),
    // Where the west yard's loads have broken it up. ART endYard: the test goes when it is on.
    ...(artOn('endYard')
      ? [
          patch(-57.4, 20.6, 2.8, 1.9),
          patch(-50.1, 27.3, 1.5, 3.2),
          patch(-55.2, 13.6, 3.2, 1.7),
          patch(-52.6, -5.4, 2.2, 2.9),
          patch(-49.4, 41.8, 1.8, 1.4),
        ]
      : []),
  ];
}
