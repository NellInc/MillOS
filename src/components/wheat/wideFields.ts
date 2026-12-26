/**
 * The wide wheat (E7): open fields on the valley's empty grass, beside the two
 * plots the farm's combine works. Only their lie is here; `WideWheat` draws them.
 *
 * A field is a few corners, rounded as a plough turns and walked round with a
 * slow sway, because no headland keeps a ruler's edge. Nothing in the plant or the
 * farm reads these: they are scenery, and make no grain.
 */
import { smoothNoise } from '../../utils/textureGenerator';

export interface WideField {
  readonly id: string;
  /** Corners, world x and z, in order. */
  readonly outline: readonly (readonly [number, number])[];
  /** The way the drill went, radians from +x toward +z. */
  readonly bearing: number;
  /** Rows of sheaves round its edge, doubled where a walk passes beside it. */
  readonly rim: 3 | 6;
}

/**
 * Clear of the yard's kerb and the pond, the taco truck's stand, the station,
 * the railway's bank and every tree; `wideFields.test.ts` holds them to it.
 */
export const WIDE_FIELDS: readonly WideField[] = [
  {
    // Between the silo yard and the railway: the whole foreground from the east.
    // Its south side goes round the birch and the hawthorn by the line.
    id: 'silo',
    outline: [
      [105.8, -24],
      [128, -25],
      [131.5, -37.5],
      [146, -39],
      [150.5, -62],
      [157, -80],
      [166.5, -96],
      [139, -97.5],
      [131.5, -76],
      [121, -64.5],
      [115, -54.5],
      [105.5, -52.5],
    ],
    bearing: 1.5,
    rim: 6,
  },
  {
    id: 'lane',
    outline: [
      [105.8, -15.5],
      [124.4, -16],
      [124.4, 32],
      [105.8, 32.4],
    ],
    bearing: 1.57,
    rim: 6,
  },
  {
    // Over the line, up to the foot of the hills: the opening view's right edge.
    id: 'railway',
    outline: [
      [178.5, -12],
      [178.5, 66],
      [194.5, 66],
      [196, 7],
      [221, 5],
      [228, 15],
      [244, 15],
      [243, -34],
      [231, -72],
      [219, -96],
      [208, -96],
      [191, -52],
    ],
    bearing: 1.52,
    rim: 3,
  },
];
/** The plough turns no sharper than this, metres. */
const CORNER = 4.5;

/** The walked edge of a field, a point every `STEP` metres, closed. */
export interface FieldEdge {
  readonly field: WideField;
  /** x, z pairs. */
  readonly points: Float64Array;
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
/** Metres between the points of a walked edge. */
export const STEP = 0.8;
/** How far the edge strays either side of its line, metres. */
export const STRAY = 0.9;

/** The outline with its corners rounded, in short straight steps. */
function rounded(outline: WideField['outline']): [number, number][] {
  const out: [number, number][] = [];
  const n = outline.length;
  outline.forEach(([x, z], i) => {
    const toward = ([px, pz]: readonly [number, number]) => {
      const long = Math.hypot(px - x, pz - z);
      const reach = Math.min(CORNER, long * 0.45);
      return [x + ((px - x) * reach) / long, z + ((pz - z) * reach) / long] as const;
    };
    const a = toward(outline[(i + n - 1) % n]),
      b = toward(outline[(i + 1) % n]);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10,
        u = 1 - t;
      out.push([
        u * u * a[0] + 2 * u * t * x + t * t * b[0],
        u * u * a[1] + 2 * u * t * z + t * t * b[1],
      ]);
    }
  });
  return out;
}

export function walkEdge(field: WideField): FieldEdge {
  const fine = rounded(field.outline);
  // Every edge is walked the same way round, whichever way it was written down.
  const area = fine.reduce((sum, [x, z], i) => {
    const [nx, nz] = fine[(i + 1) % fine.length];
    return sum + x * nz - nx * z;
  }, 0);
  if (area < 0) fine.reverse();
  const along = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1],
      b = fine[i % fine.length];
    along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const count = Math.round(along[fine.length] / STEP);
  const points = new Float64Array(count * 2);
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  let k = 1;
  for (let i = 0; i < count; i++) {
    const s = (along[fine.length] * i) / count;
    while (along[k] < s) k++;
    const a = fine[k - 1],
      b = fine[k % fine.length];
    const t = (s - along[k - 1]) / Math.max(1e-9, along[k] - along[k - 1]);
    const x = a[0] + (b[0] - a[0]) * t,
      z = a[1] + (b[1] - a[1]) * t;
    // Noise of the place, so the closing point meets the first: a long sway and a short one.
    points[i * 2] =
      x +
      STRAY * (1.3 * smoothNoise(x / 19 + 11, z / 19) + 0.7 * smoothNoise(x / 5.3, z / 5.3) - 1);
    points[i * 2 + 1] =
      z +
      STRAY *
        (1.3 * smoothNoise(x / 19, z / 19 + 29) + 0.7 * smoothNoise(x / 5.3 + 41, z / 5.3) - 1);
    bounds.minX = Math.min(bounds.minX, points[i * 2]);
    bounds.maxX = Math.max(bounds.maxX, points[i * 2]);
    bounds.minZ = Math.min(bounds.minZ, points[i * 2 + 1]);
    bounds.maxZ = Math.max(bounds.maxZ, points[i * 2 + 1]);
  }
  return { field, points, bounds };
}

/** Metres outside a field's box, on the side it is furthest out; below 0 inside. */
const outsideBox = ({ bounds }: FieldEdge, x: number, z: number): number =>
  Math.max(bounds.minX - x, x - bounds.maxX, bounds.minZ - z, z - bounds.maxZ);

/** Metres in from the edge at a place; below 0 outside. */
export function insideField(edge: FieldEdge, x: number, z: number): number {
  const off = outsideBox(edge, x, z);
  if (off > 12) return -off;
  const { points } = edge;
  let inside = false,
    nearest = Infinity;
  const n = points.length;
  let ax = points[n - 2],
    az = points[n - 1];
  for (let i = 0; i < n; i += 2) {
    const bx = points[i],
      bz = points[i + 1];
    if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax,
      ez = bz - az;
    const t = Math.min(
      1,
      Math.max(0, ((x - ax) * ex + (z - az) * ez) / Math.max(1e-9, ex * ex + ez * ez))
    );
    const d = (x - ax - t * ex) ** 2 + (z - az - t * ez) ** 2;
    if (d < nearest) nearest = d;
    ax = bx;
    az = bz;
  }
  return Math.sqrt(nearest) * (inside ? 1 : -1);
}

let walked: readonly FieldEdge[] | undefined;
/** Every field's edge, walked once. */
export const wideFieldEdges = (): readonly FieldEdge[] => (walked ??= WIDE_FIELDS.map(walkEdge));

/** The middles of the farm's two plots, world x and z. */
export const FARM_PLOTS = [
  [74.9, 162.4],
  [74.9, 214.4],
] as const;
/** Whether a place is in one of the farm's plots, where nothing grows but the crop. */
export const inFarmPlot = (x: number, z: number): boolean =>
  FARM_PLOTS.some(([px, pz]) => Math.abs(x - px) < 14.2 && Math.abs(z - pz) < 11.5);

/** Points along a field's edge with the way out of the crop there: x, z, out x, out z. */
export function edgeWays({
  points,
}: FieldEdge): readonly (readonly [number, number, number, number])[] {
  const n = points.length / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = (i + n - 1) % n,
      b = (i + 1) % n;
    const dx = points[b * 2] - points[a * 2],
      dz = points[b * 2 + 1] - points[a * 2 + 1];
    const long = Math.hypot(dx, dz) || 1;
    return [points[i * 2], points[i * 2 + 1], dz / long, -dx / long] as const;
  });
}

/** Whether wheat, or its margin, stands within `margin` metres of a place. */
export const inWideWheat = (x: number, z: number, margin = 1): boolean =>
  wideFieldEdges().some(
    (edge) => outsideBox(edge, x, z) < margin + 1e-9 && insideField(edge, x, z) > -margin
  );

/** A field as metres in from its edge and height of its ground, a sample a metre. */
export interface FieldRaster {
  readonly x0: number;
  readonly z0: number;
  readonly cols: number;
  readonly rows: number;
  /** Pairs: metres in from the edge, ground height. */
  readonly data: Float32Array;
}
export function rasterField(
  edge: FieldEdge,
  ground: (x: number, z: number) => number
): FieldRaster {
  const x0 = Math.floor(edge.bounds.minX),
    z0 = Math.floor(edge.bounds.minZ);
  const cols = Math.ceil(edge.bounds.maxX) - x0 + 1,
    rows = Math.ceil(edge.bounds.maxZ) - z0 + 1;
  const data = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      data[(j * cols + i) * 2] = insideField(edge, x0 + i, z0 + j);
      data[(j * cols + i) * 2 + 1] = ground(x0 + i, z0 + j);
    }
  return { x0, z0, cols, rows, data };
}
/** One of the two layers of a raster at a place, -99 off its sides. */
export function sampleRaster(raster: FieldRaster, x: number, z: number, layer: 0 | 1): number {
  const { x0, z0, cols, rows, data } = raster;
  const u = x - x0,
    v = z - z0;
  const i = Math.floor(u),
    j = Math.floor(v);
  if (i < 0 || j < 0 || i > cols - 2 || j > rows - 2) return -99;
  const at = (j * cols + i) * 2 + layer,
    down = at + cols * 2;
  const fu = u - i,
    fv = v - j;
  const top = data[at] + (data[at + 2] - data[at]) * fu,
    low = data[down] + (data[down + 2] - data[down]) * fu;
  return top + (low - top) * fv;
}
