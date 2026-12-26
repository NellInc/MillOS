import type { PlaneGeometry } from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  LAKE_BANK_RISE,
  LAKE_BED_RIM,
  LAKE_SHALLOW_DEPTH,
  lakeBankHeight,
  lakeBankPoint,
  lakeBankRadii,
} from '../exterior/organicLakeGeometry';

/**
 * The ground between the sunk lake and the lawn (art E4). It is terrain: its
 * triangles join the terrain's own mesh, so the grass runs over the lip and
 * down to the water in one material, with no bank laid on top.
 * Heights are over the terrain's datum, x and y in the lake's plane (y is
 * minus world z). The lawn is level for 5 m round this lake.
 */
const { water: WATER, shore: SHORE } = lakeBankRadii;
const SEGMENTS = 144;
/** Fractions of the bank, water line to lawn. Close together where it rolls over. */
const RATIOS = [0, 0.06, 0.14, 0.24, 0.36, 0.5, 0.65, 0.82, 1] as const;
const ROWS = RATIOS.length + 2;
/** Metres the lawn's cut edge laps over the ring, so no crack can open between them. */
const LAP = 0.3;

export interface LakeShoreRing {
  /** ROWS points a segment: tucked under the water's edge, then RATIOS, then under the lawn. */
  points: Float64Array;
  /** The lawn's cut edge. */
  outline: [number, number][];
}

let cached: LakeShoreRing | undefined;

export function createLakeShoreRing(): LakeShoreRing {
  if (cached) return cached;
  const points = new Float64Array(SEGMENTS * ROWS * 3);
  const outline: [number, number][] = [];
  for (let segment = 0; segment < SEGMENTS; segment += 1) {
    const angle = (segment / SEGMENTS) * Math.PI * 2;
    const put = (row: number, [x, y]: readonly [number, number], height: number) =>
      points.set([x, y, height], (segment * ROWS + row) * 3);
    const [wx, wy] = lakeBankPoint(angle, 0, WATER, SHORE);
    put(0, [wx * 0.98, wy * 0.98], -LAKE_BANK_RISE - 0.09);
    RATIOS.forEach((ratio, i) =>
      put(
        i + 1,
        lakeBankPoint(angle, ratio, WATER, SHORE),
        lakeBankHeight(angle, ratio) - LAKE_BANK_RISE
      )
    );
    const edge = lakeBankPoint(angle, 1, WATER, SHORE);
    outline.push(edge);
    const reach = 1 + LAP / Math.hypot(...edge);
    put(ROWS - 1, [edge[0] * reach, edge[1] * reach], -0.03);
  }
  cached = { points, outline };
  return cached;
}

/** World height of the bank at a point of the lake's plane; undefined off it. */
export function sampleLakeShoreRing(x: number, y: number): number | undefined {
  const { points } = createLakeShoreRing();
  const datum = SITE_LAYOUT.datum.terrain;
  const near = Math.round((Math.atan2(y / WATER[1], x / WATER[0]) / (Math.PI * 2)) * SEGMENTS);
  const at = (segment: number, row: number): readonly [number, number, number] => {
    const s = ((segment % SEGMENTS) + SEGMENTS) % SEGMENTS;
    if (row === 0) {
      // The submerged strip, from the bed's rim to the water line.
      const i = (s * ROWS + 1) * 3;
      return [
        points[i] * LAKE_BED_RIM,
        points[i + 1] * LAKE_BED_RIM,
        -LAKE_BANK_RISE - LAKE_SHALLOW_DEPTH,
      ];
    }
    const i = (s * ROWS + row) * 3;
    return [points[i], points[i + 1], points[i + 2]];
  };
  for (let offset = -4; offset < 4; offset += 1) {
    for (let row = 0; row < ROWS - 2; row += 1) {
      const a = at(near + offset, row);
      const b = at(near + offset, row + 1);
      const c = at(near + offset + 1, row);
      const d = at(near + offset + 1, row + 1);
      const height = heightIn(a, b, c, x, y) ?? heightIn(c, b, d, x, y);
      if (height !== undefined) return datum + height;
    }
  }
  return undefined;
}

type Point = readonly [number, number, number];

function heightIn(a: Point, b: Point, c: Point, x: number, y: number): number | undefined {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ex = c[0] - a[0];
  const ey = c[1] - a[1];
  const det = dx * ey - dy * ex;
  if (Math.abs(det) < 1e-9) return undefined;
  const u = ((x - a[0]) * ey - (y - a[1]) * ex) / det;
  const v = (dx * (y - a[1]) - dy * (x - a[0])) / det;
  if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) return undefined;
  return a[2] * (1 - u - v) + b[2] * u + c[2] * v;
}

/** Adds the ring to the arrays of the terrain it was cut from. */
export function appendLakeShoreRing(
  { points }: LakeShoreRing,
  terrain: PlaneGeometry,
  into: { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }
): void {
  const { width, height } = terrain.parameters;
  const [lakeX, , lakeZ] = SITE_LAYOUT.exteriorFeatures.lake.position;
  const first = into.positions.length / 3;
  const count = SEGMENTS * ROWS;
  const normals = new Float64Array(count * 3);
  const triangle = (a: number, b: number, c: number) => {
    into.indices.push(first + a, first + b, first + c);
    const e = [0, 1, 2].map((k) => points[b * 3 + k] - points[a * 3 + k]);
    const f = [0, 1, 2].map((k) => points[c * 3 + k] - points[a * 3 + k]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const vertex of [a, b, c]) for (let k = 0; k < 3; k += 1) normals[vertex * 3 + k] += n[k];
  };
  for (let segment = 0; segment < SEGMENTS; segment += 1) {
    const next = (segment + 1) % SEGMENTS;
    for (let row = 0; row < ROWS - 1; row += 1) {
      const a = segment * ROWS + row;
      const c = next * ROWS + row;
      triangle(a, a + 1, c);
      triangle(c, a + 1, c + 1);
    }
  }
  for (let i = 0; i < count; i += 1) {
    const x = points[i * 3] + lakeX;
    const y = points[i * 3 + 1] - lakeZ;
    into.positions.push(x, y, points[i * 3 + 2]);
    // At the lawn's edge the ring is the lawn, whose normal is straight up.
    const lawn = i % ROWS >= ROWS - 2;
    const length = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
    into.normals.push(
      lawn ? 0 : normals[i * 3] / length,
      lawn ? 0 : normals[i * 3 + 1] / length,
      lawn ? 1 : normals[i * 3 + 2] / length
    );
    into.uvs.push(x / width + 0.5, y / height + 0.5);
  }
}
