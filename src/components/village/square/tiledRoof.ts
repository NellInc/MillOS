import { chance, type HouseMesh, type V3 } from './houseMesh';

export interface TiledSlope {
  /** The eaves' left end, seen from outside. */
  readonly foot: V3;
  /** Along the eaves, to the right, and up the slope. Both of length one, at right angles. */
  readonly along: V3;
  readonly up: V3;
  readonly length: number;
  readonly slope: number;
  /** Tile width, and how much of each course shows. */
  readonly tile: number;
  readonly course: number;
  readonly colours: readonly string[];
  /** Height of the butt edge that each course shows. */
  readonly lap?: number;
  /** Rolled pantiles instead of flat tiles. */
  readonly rolled?: boolean;
  readonly seed?: number;
}

const point = (o: V3, a: V3, i: number, b: V3, j: number, c: V3, k: number): V3 => [
  o[0] + a[0] * i + b[0] * j + c[0] * k,
  o[1] + a[1] * i + b[1] * j + c[1] * k,
  o[2] + a[2] * i + b[2] * j + c[2] * k,
];

/**
 * Real courses: every tile lies on the one below it and shows its lower edge,
 * the joints break from course to course, and each tile has its own firing.
 * Four triangles a flat tile, eight a rolled one, and nothing underneath.
 */
export function tiledSlope(m: HouseMesh, s: TiledSlope) {
  const { foot, along, up, length, slope, colours, lap = 0.035, rolled = false, seed = 0 } = s;
  const out: V3 = [
    along[1] * up[2] - along[2] * up[1],
    along[2] * up[0] - along[0] * up[2],
    along[0] * up[1] - along[1] * up[0],
  ];
  const at = (i: number, j: number, k: number) => point(foot, along, i, up, j, out, k);
  const courses = Math.max(1, Math.round(slope / s.course));
  const across = Math.max(1, Math.round(length / s.tile));
  const gauge = slope / courses,
    width = length / across;
  const down: V3 = [-up[0], -up[1], -up[2]];
  for (let row = 0; row < courses; row++) {
    const y0 = row * gauge,
      y1 = y0 + gauge;
    const broken = !rolled && row % 2 === 1;
    for (let k = 0; k < across + (broken ? 1 : 0); k++) {
      const x0 = Math.max(0, (k - (broken ? 0.5 : 0)) * width),
        x1 = Math.min(length, (k + (broken ? 0.5 : 1)) * width);
      const fired = chance(row * 131 + k, seed);
      const colour = colours[Math.floor(chance(row * 71 + k * 3, seed + 5) * colours.length)];
      const shade = 0.84 + 0.3 * fired;
      if (!rolled) {
        const h = lap * (0.82 + 0.36 * fired);
        m.quad(at(x0, y0, h), at(x1, y0, h), at(x1, y1, 0), at(x0, y1, 0), colour, [
          shade,
          shade * 0.88,
        ]);
        m.quad(at(x0, y0, 0), at(x1, y0, 0), at(x1, y0, h), at(x0, y0, h), colour, shade * 0.62);
        continue;
      }
      // A pantile: the water runs down the left, the roll covers the next tile's edge.
      const crest = x0 + (x1 - x0) * 0.62;
      const lean = (t: number): V3 => point([0, 0, 0], along, t, up, 0, out, 1);
      const h = lap;
      for (const [a, b, ha, hb, na, nb] of [
        [x0, crest, 0.012, 0.068, -0.15, -0.55],
        [crest, x1, 0.068, 0.012, 0.75, 0.95],
      ] as const) {
        m.quad(
          at(a, y0, ha + h),
          at(b, y0, hb + h),
          at(b, y1, hb),
          at(a, y1, ha),
          colour,
          [shade, shade * 0.88],
          undefined,
          [lean(na), lean(nb), lean(nb), lean(na)]
        );
        m.quad(
          at(a, y0, 0),
          at(b, y0, 0),
          at(b, y0, hb + h),
          at(a, y0, ha + h),
          colour,
          0.5,
          undefined,
          [down, down, down, down]
        );
      }
    }
  }
}

/**
 * The same courses for a roof nobody stands under: one butt edge along each
 * course and two triangles a tile, or four for a pantile, whose roll is in its
 * shading. A third of `tiledSlope`'s cost.
 */
export function coursedSlope(m: HouseMesh, s: TiledSlope) {
  const { foot, along, up, length, slope, colours, lap = 0.045, rolled = false, seed = 0 } = s;
  const out: V3 = [
    along[1] * up[2] - along[2] * up[1],
    along[2] * up[0] - along[0] * up[2],
    along[0] * up[1] - along[1] * up[0],
  ];
  const at = (i: number, j: number, k: number) => point(foot, along, i, up, j, out, k);
  const lean = (t: number): V3 => point([0, 0, 0], along, t, up, 0, out, 1);
  const courses = Math.max(1, Math.round(slope / s.course));
  const across = Math.max(1, Math.round(length / s.tile));
  const gauge = slope / courses,
    width = length / across;
  for (let row = 0; row < courses; row++) {
    const [y0, y1] = [row * gauge, (row + 1) * gauge];
    m.quad(at(0, y0, 0), at(length, y0, 0), at(length, y0, lap), at(0, y0, lap), colours[0], 0.42);
    const broken = !rolled && row % 2 === 1;
    for (let k = 0; k < across + (broken ? 1 : 0); k++) {
      const x0 = Math.max(0, (k - (broken ? 0.5 : 0)) * width),
        x1 = Math.min(length, (k + (broken ? 0.5 : 1)) * width);
      const colour = colours[Math.floor(chance(row * 71 + k * 3, seed + 5) * colours.length)];
      const shade = 0.8 + 0.36 * chance(row * 131 + k, seed);
      const laid = (a: number, b: number, normals?: V3[], tone = 1) =>
        m.quad(
          at(a, y0, lap),
          at(b, y0, lap),
          at(b, y1, 0),
          at(a, y1, 0),
          colour,
          [shade * tone, shade * tone * 0.86],
          undefined,
          normals
        );
      if (!rolled) {
        laid(x0, x1);
        continue;
      }
      const crest = x0 + (x1 - x0) * 0.62;
      laid(x0, crest, [lean(0.1), lean(-0.6), lean(-0.6), lean(0.1)]);
      laid(crest, x1, [lean(0.7), lean(0.3), lean(0.3), lean(0.7)], 0.82);
    }
  }
}

/** Half-round ridge tiles from one end to the other, each lapping the next. */
export function ridgeTiles(m: HouseMesh, a: V3, b: V3, radius: number, colour: string, seed = 0) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const along: V3 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
  const flat = Math.hypot(along[0], along[2]) || 1;
  const side: V3 = [-along[2] / flat, 0, along[0] / flat];
  const count = Math.max(1, Math.round(length / 0.42));
  const step = length / count;
  const steps = 4;
  for (let i = 0; i < count; i++) {
    const shade = 0.86 + 0.26 * chance(i, seed + 17);
    for (let k = 0; k < steps; k++) {
      const [p, q] = [k, k + 1].map((v) => -0.16 * Math.PI + (1.32 * Math.PI * v) / steps);
      const ring = (t: number, r: number, d: number): V3 => [
        a[0] + along[0] * d + side[0] * Math.cos(t) * r,
        a[1] + along[1] * d + Math.sin(t) * r,
        a[2] + along[2] * d + side[2] * Math.cos(t) * r,
      ];
      const [d0, d1] = [i * step, (i + 1) * step];
      const lean = (t: number): V3 => [side[0] * Math.cos(t), Math.sin(t), side[2] * Math.cos(t)];
      m.quad(
        ring(q, radius * 1.09, d0),
        ring(p, radius * 1.09, d0),
        ring(p, radius, d1),
        ring(q, radius, d1),
        colour,
        shade,
        undefined,
        [lean(q), lean(p), lean(p), lean(q)]
      );
    }
  }
}
