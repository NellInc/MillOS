import { describe, expect, it } from 'vitest';
import { curvedPathSegments } from '../FactoryExterior';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { FRONT_POND_APPROACH, FRONT_POND_RING } from '../../constants/publicRealmLayout';
import {
  canalClosedEndSpec,
  canalEastBankSections,
  canalFootingRects,
  canalHeads,
} from './canalOutletGeometry';

// 2026-12-12, Nell's screenshot of the canal's south-east corner: the front
// pond's gravel ring (a 14 m circle, 1.8 m wide) ran 1.4 m into the canal's
// east wall for z 98.7-105 and under its corner. These measure the footprint
// CurvedPath draws (its chord rectangles), not the ideal curve.

/** Metres of lawn between the walk and the canal's stone or footing. */
const CLEARANCE = 1;

type Arc = (typeof FRONT_POND_RING)[number];
type Point = readonly [number, number];
type Rect = readonly [number, number, number, number]; // minX, maxX, minZ, maxZ

const quadsOf = (arc: Arc): Point[][] =>
  curvedPathSegments(arc.radius, arc.radiusZ, arc.startAngle, arc.endAngle).map(
    ({ midX, midZ, length, angle }) => {
      const [cx, cz] = [arc.position[0] + midX, arc.position[2] + midZ];
      const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
      const [a, b] = [(length + 0.25) / 2, arc.width / 2];
      return (
        [
          [-a, -b],
          [a, -b],
          [a, b],
          [-a, b],
        ] as const
      ).map(([s, t]): Point => [cx + ux * s - uz * t, cz + uz * s + ux * t]);
    }
  );
const ring = FRONT_POND_RING.flatMap(quadsOf);
/** The single arc the ring was before, as the control. */
const oldRing = quadsOf({ ...FRONT_POND_RING[0], radius: 14, endAngle: Math.PI * 1.5 });

/** Points every centimetre round each quad's edge. */
const perimeter = (quads: Point[][]) =>
  quads.flatMap((q) =>
    q.flatMap(([x0, z0], i) => {
      const [x1, z1] = q[(i + 1) % 4];
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.01);
      return Array.from(
        { length: n },
        (_, k): Point => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]
      );
    })
  );
const toRect = ([x0, x1, z0, z1]: Rect, [x, z]: Point) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const insideQuad = (q: readonly Point[], [x, z]: Point) =>
  q.every(([x0, z0], i) => {
    const [x1, z1] = q[(i + 1) % 4];
    return (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0) >= -1e-9;
  }) ||
  q.every(([x0, z0], i) => {
    const [x1, z1] = q[(i + 1) % 4];
    return (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0) <= 1e-9;
  });

// The canal's stone in world x/z (its coping keeps the wall footprint), and
// its footing.
const canal = SITE_LAYOUT.exteriorFeatures.canal;
const [cx, , cz] = canal.position;
const heads = canalHeads(canal.length, cz);
const closed = canalClosedEndSpec(canal.width, canal.length);
const canalStone: Rect[] = [
  [cx - canal.width / 2 - 0.5, cx - canal.width / 2 + 0.5, cz + heads.north, cz + heads.south],
  ...canalEastBankSections(canal.length, cz).map(
    ([start, end]): Rect => [
      cx + canal.width / 2 - 0.5,
      cx + canal.width / 2 + 0.5,
      cz + start,
      cz + end,
    ]
  ),
  [
    cx - closed.size[0] / 2,
    cx + closed.size[0] / 2,
    cz + closed.position[2] - closed.size[2] / 2,
    cz + closed.position[2] + closed.size[2] / 2,
  ],
  ...canalFootingRects(
    canal.width,
    canal.length,
    canalEastBankSections(canal.length, cz)[0][0]
  ).map(([x0, x1, z0, z1]): Rect => [cx + x0, cx + x1, cz + z0, cz + z1]),
];
const clearance = (quads: Point[][]) => {
  const cornersInside = canalStone.some(([x0, x1, z0, z1]) =>
    (
      [
        [x0, z0],
        [x1, z0],
        [x0, z1],
        [x1, z1],
      ] as const
    ).some((p) => quads.some((q) => insideQuad(q, p)))
  );
  if (cornersInside) return 0;
  return Math.min(...perimeter(quads).map((p) => Math.min(...canalStone.map((r) => toRect(r, p)))));
};

describe('front pond ring and the canal', () => {
  it('runs one walk: the arcs share a centre, a width and their joining angles', () => {
    for (let i = 1; i < FRONT_POND_RING.length; i++) {
      const [a, b] = [FRONT_POND_RING[i - 1], FRONT_POND_RING[i]];
      expect(b.position).toEqual(a.position);
      expect(b.width).toBe(a.width);
      expect(b.startAngle).toBe(a.endAngle);
      // Tangent where they meet: the shared point and its direction agree.
      const at = (arc: Arc, t: number) => [
        Math.cos(t) * arc.radius,
        Math.sin(t) * arc.radiusZ,
        -Math.sin(t) * arc.radius,
        Math.cos(t) * arc.radiusZ,
      ];
      const [pa, pb] = [at(a, a.endAngle), at(b, b.startAngle)];
      for (let k = 0; k < 2; k++) expect(pb[k]).toBeCloseTo(pa[k], 9);
      expect(Math.atan2(pb[3], pb[2])).toBeCloseTo(Math.atan2(pa[3], pa[2]), 9);
    }
    expect(FRONT_POND_RING.at(-1)!.endAngle).toBeCloseTo(Math.PI * 1.5, 12);
  });

  it('keeps every chord rectangle inside the walk it draws, within 5 cm', () => {
    // Dense samples of each arc's centre line; a corner further than half the
    // width (plus 5 cm) from all of them pokes out of the curve.
    const centre = FRONT_POND_RING.flatMap((arc) =>
      Array.from({ length: 4001 }, (_, k): Point => {
        const t = arc.startAngle + ((arc.endAngle - arc.startAngle) * k) / 4000;
        return [
          arc.position[0] + Math.cos(t) * arc.radius,
          arc.position[2] + Math.sin(t) * arc.radiusZ,
        ];
      })
    );
    const half = FRONT_POND_RING[0].width / 2;
    const worst = Math.max(
      ...ring
        .flat()
        .map(([x, z]) => Math.min(...centre.map(([cx, cz]) => Math.hypot(x - cx, z - cz))))
    );
    expect(worst).toBeLessThan(half + 0.05);
  });

  it('starts on the court link, so the ring and the approach make one loop', () => {
    // It ended at the pond's east point, 3.6 m of grass short of this leg.
    const link = FRONT_POND_APPROACH[1];
    const [x0, x1] = [link.end[0], link.start[0]];
    const [z0, z1] = [link.start[2] - link.width / 2, link.start[2] + link.width / 2];
    const [a, , , d] = ring[0]; // the first quad's trailing corners, -a and -b/+b
    for (const [x, z] of [a, d]) {
      expect(x, 'x').toBeGreaterThan(x0);
      expect(x, 'x').toBeLessThan(x1);
      expect(z, 'z').toBeGreaterThan(z0);
      expect(z, 'z').toBeLessThan(z1);
    }
  });

  it(`keeps every drawn segment ${CLEARANCE} m of lawn from the canal stone and footing`, () => {
    // Control: the old 14 m circle ran under the canal's south-east corner.
    expect(clearance(oldRing)).toBe(0);
    expect(clearance(ring)).toBeGreaterThanOrEqual(CLEARANCE);
  });

  it('tucks under the pond kerb at the pinch without reaching the water', () => {
    const pond = SITE_LAYOUT.exteriorFeatures.ponds[0];
    const [px, , pz] = pond.position;
    const reach = perimeter(ring).map(([x, z]) => Math.hypot(x - px, z - pz));
    // The kerb ring spans radius - 0.3 .. radius + 0.5; the water stops at
    // radius - 0.5. The walk meets the kerb (no grass sliver) and stops on it.
    expect(Math.min(...reach)).toBeGreaterThanOrEqual(pond.radius - 0.3);
    expect(Math.min(...reach)).toBeLessThan(pond.radius + 0.5);
  });

  it('meets the north spur with no grass between', () => {
    const spur = FRONT_POND_APPROACH[2];
    const [x0, x1] = [spur.start[0] - spur.width / 2, spur.start[0] + spur.width / 2];
    for (const x of [x0 + 0.01, (x0 + x1) / 2, x1 - 0.01])
      expect(
        ring.some((q) => insideQuad(q, [x, spur.end[2] + 0.01])),
        `x ${x}`
      ).toBe(true);
  });
});
