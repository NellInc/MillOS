/**
 * The hedges along Meadow Way as a hedge is cut (finWater): a little wider at the foot
 * than at the shoulder so the light reaches it, straight along both sides, and flat on
 * top at breast height. They were a row of lumps with peaked hats. What tells it from a
 * wall is its leaf, the dark of its stems below, slow changes of green where one plant
 * meets the next, sides that swell where a plant is strong, ends that are cut round, and
 * shoots of this month's growth over the cut.
 */
import * as THREE from 'three';

/** One side of the cut, from the foot to the middle of the top: out, up, light. */
const CUT = [
  [0.36, 0.03, 0.13],
  [0.45, 0.2, 0.36],
  [0.44, 0.62, 0.72],
  [0.39, 1.12, 0.98],
  [0.34, 1.24, 1.16],
  [0.22, 1.3, 1.28],
  [0, 1.32, 1.32],
] as const;
/** The leaf map's own size on the ground, metres. */
const TILE = 0.4;
/** One section this often along the hedge, and shoots to the metre. */
const STEP = 0.72,
  SHOOTS = 6,
  SPRAYS = 3;
/** The sections of a rounded end: how far in, how much of the width, how far the top is down. */
const END = [
  [0, 0.4, 0.17],
  [0.07, 0.68, 0.08],
  [0.22, 0.9, 0.025],
  [0.46, 1, 0],
] as const;

const chance = (n: number, k: number) => {
  const v = Math.sin(n * 41.3 + k * 173.7) * 43758.5453;
  return v - Math.floor(v);
};

/** `rails` are [x, first z, last z, side toward the road]; the hedge stands behind each. */
export function clippedHedge(
  rails: readonly (readonly [number, number, number, number, number?])[]
): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const young = new THREE.Color('#e4f0a4');
  const deep = new THREE.Color('#a9bd84');
  const put = (
    p: readonly [number, number, number],
    n: readonly [number, number, number],
    s: number,
    t: number,
    tint: THREE.Color,
    light: number
  ) => {
    position.push(...p);
    const l = Math.hypot(...n) || 1;
    normal.push(n[0] / l, n[1] / l, n[2] / l);
    uv.push(s, t);
    colour.push(tint.r * light, tint.g * light, tint.b * light);
    return position.length / 3 - 1;
  };
  // The whole outline from one foot over the top to the other.
  const outline = [
    ...CUT.map(([x, y, light]) => [-x, y, light] as const),
    ...CUT.slice(0, -1)
      .reverse()
      .map(([x, y, light]) => [x, y, light] as const),
  ];
  const slopes = outline.map((_, j) => {
    const [a, b] = [outline[Math.max(0, j - 1)], outline[Math.min(outline.length - 1, j + 1)]];
    return [-(b[1] - a[1]), b[0] - a[0]] as const;
  });
  const along = outline.map(() => 0);
  for (let j = 1; j < outline.length; j++)
    along[j] =
      along[j - 1] +
      Math.hypot(outline[j][0] - outline[j - 1][0], outline[j][1] - outline[j - 1][1]);

  for (const [post, start, end, side] of rails) {
    const x = post - side * 0.53;
    const [inner, outer] = [start + 0.46, end - 0.46];
    const middle = Math.max(1, Math.round((outer - inner) / STEP));
    const cuts = [
      ...END.map(([d, wide, down]) => ({ z: start + d, wide, down, way: d / 0.46 - 1 })),
      ...Array.from({ length: middle - 1 }, (_, i) => ({
        z: inner + ((outer - inner) * (i + 1)) / middle,
        wide: 1,
        down: 0,
        way: 0,
      })),
      ...[...END].reverse().map(([d, wide, down]) => ({
        z: end - d,
        wide,
        down,
        way: 1 - d / 0.46,
      })),
    ];
    /** How far a side stands out here: some plants are stronger than others. */
    const swell = (z: number, u: number) =>
      0.045 * Math.sin(z * 1.25 + post + Math.sign(u) * 1.1) +
      0.022 * Math.sin(z * 2.9 + post * 2 + Math.sign(u) * 2.3);
    // Each plant along the row has a green of its own; they grew into one another.
    const green = (z: number, y: number) => {
      const run = z + post * 1.7;
      const plant = 0.5 + 0.5 * Math.sin(run * 0.83 + 1.3 * Math.sin(run * 0.31));
      return c
        .set('#d3e29a')
        .lerp(deep, 0.75 * plant)
        .lerp(young, 0.35 * Math.max(0, y - 1.05) * (1 - plant));
    };
    let last: number[] = [];
    let first: number[] = [];
    for (let i = 0; i < cuts.length; i++) {
      const { z, wide, down, way } = cuts[i];
      const row = outline.map(([u, y, light], j) => {
        // The shears wander a finger's breadth, no more.
        const n = i * 17 + j;
        const off =
          0.022 * (chance(n, post) - 0.5) * 2 + swell(z, u) * Math.min(1, Math.abs(u) / 0.3);
        const up =
          y > 1 ? 0.02 * (chance(n, post + 1) - 0.5) * 2 + 0.018 * Math.sin(z * 0.9 + post) : 0;
        const sun = light * (0.96 + 0.1 * chance(n, post + 2)) * 1.12;
        return put(
          [x + (u + Math.sign(u) * off) * wide, y + up - down * Math.min(1, y), z],
          [slopes[j][0] * (1 - way * way * 0.7), slopes[j][1] + 0.12, way * 0.42],
          (z + (1 - wide) * way * 0.3) / TILE,
          along[j] / TILE,
          green(z, y),
          sun
        );
      });
      for (let j = 1; i && j < row.length; j++)
        index.push(last[j - 1], row[j - 1], row[j], row[j], last[j], last[j - 1]);
      if (!i) first = row;
      last = row;
    }
    // What is left of both ends is nearly flat, with leaves of their own size on it.
    for (const [z, way, edge] of [
      [start, -1, first],
      [end, 1, last],
    ] as const) {
      const face = (u: number, y: number, light: number, bulge: number) =>
        put(
          [x + u, y, z + way * bulge],
          [u * 0.7, 0.25, way],
          (x + u) / TILE,
          y / TILE,
          green(z, y),
          light
        );
      const heart = face(0, 0.68, 0.8, 0.05);
      const ring = edge.map((corner, j) =>
        face(position[corner * 3] - x, position[corner * 3 + 1], outline[j][2] * 0.96, 0)
      );
      for (let j = 1; j < ring.length; j++)
        if (way > 0) index.push(heart, ring[j], ring[j - 1]);
        else index.push(heart, ring[j - 1], ring[j]);
      // And between its two feet.
      if (way > 0) index.push(heart, ring[0], ring[ring.length - 1]);
      else index.push(heart, ring[ring.length - 1], ring[0]);
    }
    // Shoots that have grown since the shears: thin, from the top and the shoulders.
    const shoots = Math.round((end - start) * SHOOTS);
    for (let k = 0; k < shoots; k++) {
      const z = start + 0.06 + ((k + chance(k, post)) / shoots) * (end - start - 0.12);
      const u = 0.66 * (chance(k, post + 1) - 0.5);
      const h = 0.03 + 0.07 * chance(k, post + 2) ** 2;
      const yaw = chance(k, post + 3) * Math.PI;
      const [dx, dz] = [Math.cos(yaw) * 0.022, Math.sin(yaw) * 0.022];
      const lean = 0.05 * (chance(k, post + 4) - 0.5);
      const [y, tint] = [1.3 - 0.35 * Math.abs(u) ** 1.5, green(z, 1.9)];
      const [s, t] = [z / TILE, 0.4 * chance(k, post + 5)];
      const n = [0, 1, 0] as const;
      const a = put([x + u - dx, y - 0.03, z - dz], n, s, t, tint, 1.05);
      const b = put([x + u + dx, y - 0.03, z + dz], n, s + 0.05, t, tint, 1.05);
      const tip = put([x + u + lean, y + h, z + lean], n, s + 0.025, t + 0.16, tint, 1.45);
      index.push(a, b, tip, a, tip, b);
    }
    // Sprays that stand out from the shoulders and the ends, so that no edge is a ruled line.
    const leafy = Math.round((end - start) * SPRAYS);
    for (let k = 0; k < leafy + 24; k++) {
      const capped = k >= leafy;
      const at = capped ? (k % 2 ? start : end) : start + 0.4 + (end - start - 0.8) * chance(k, 31);
      const out = capped ? (k % 2 ? -1 : 1) : 0;
      const u = capped ? 0.38 * (chance(k, 32) - 0.5) : k % 2 ? 1 : -1;
      const y = capped ? 0.35 + 0.72 * chance(k, 33) : 0.72 + 0.52 * chance(k, 33);
      const root = capped ? u : u * (0.415 - 0.1 * Math.max(0, (y - 1.1) / 0.14) + swell(at, u));
      const reach = 0.035 + 0.05 * chance(k, 34);
      const [ox, oz] = capped ? [u * 0.9, out] : [u, 0.8 * (chance(k, 35) - 0.5)];
      const foot = [x + root, y, at] as const;
      const tip = [foot[0] + ox * reach, y + reach * 0.75, at + oz * reach] as const;
      const [wx, wz] = [-oz * 0.024, ox * 0.024];
      const [s, t] = [chance(k, 36) * 3, chance(k, 37) * 3];
      const [tint, light] = [green(at, y + 0.5), 0.62 + 0.62 * Math.min(1, y / 1.2)];
      const n = [ox, 0.8, oz] as const;
      const a = put([foot[0] - wx, y, at - wz], n, s, t, tint, light);
      const b = put([foot[0] + wx, y, at + wz], n, s + 0.1, t, tint, light);
      const p = put(tip, n, s + 0.05, t + 0.16, tint, light * 1.2);
      index.push(a, b, p, a, p, b);
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return g;
}
