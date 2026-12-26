/**
 * The far alpine range: a deep polar heightfield, baked once at load.
 *
 * WHY A HEIGHTFIELD AND NOT A SKYLINE. The former far ring was a 55 m deep
 * wall: one crest profile per column (a sum of sine harmonics) swept down 17
 * terraces. Everything the eye reads in a mountain range - ridgelines, spurs
 * running at the viewer, gullies between them, a nearer lower range standing
 * in front of the high one, peaks that hide each other - needs depth, and a
 * wall has none. Its silhouette repeated as regular witch-hat spikes because
 * harmonics are regular, and every face was one smooth sweep because 17 rows
 * cannot hold a spur. The fragment shader then tried to paint crags onto those
 * sweeps with bump noise, which the 0.3 aerial mix erased at 550 m.
 *
 * This is a terrain instead: about 330 m of real depth behind the old foot,
 * a periodic ridged multifractal (Musgrave) laid over two radial bands (a
 * lower front range and the main crest), so the skyline is the envelope of
 * many ridges and the faces carry fall-line spurs and gullies in geometry.
 * The noise is gradient noise made periodic around the ring, so the ring
 * closes with no seam, and anisotropic (longer radially) so spurs point at
 * the valley as real fall lines do.
 *
 * EVERYTHING THE FRAGMENT SHADER WOULD HAVE LOOPED OVER IS BAKED HERE, per
 * vertex: true albedo (forest, alpine meadow, rock strata, scree, snow) from
 * altitude, slope and curvature; snow cover; sky visibility; and the horizon
 * elevation in eight directions, from which the vertex stage casts the range's
 * own shadows for any sun position at the cost of two dot products. None of
 * it depends on the time of day, so none of it is recomputed.
 *
 * Pure numeric code with no three import, so the generator can be previewed
 * and tested without a renderer. The ring is camera-locked horizontally and
 * never rotated, so its local azimuth is the world's.
 */

export interface AlpineRangeSpec {
  /** Radius of the foot row, metres from the camera. */
  radius: number;
  /** Radial depth of the heightfield behind the foot. */
  depth: number;
  columns: number;
  rows: number;
  /** World altitude of the foot. */
  baseY: number;
  /** Altitude of the closing skirt under the foot (hides the sky below it). */
  closureY: number;
  /** Height of the tallest summit above `baseY`. */
  peakMetres: number;
  seed: number;
  /** Another country on the same mesh (`moorRange.ts`): its own ground and cover, no snow. */
  land?: AlpineRangeLand;
}

export interface AlpineRangeLand {
  /** Metres over `baseY` at ring fraction `a01`, `from` metres behind the foot. */
  height(a01: number, from: number): number;
  /** True albedo there, into `out`; `hollow` is 1 in a gully, -1 on a rib. */
  cover(
    a01: number,
    from: number,
    height: number,
    hollow: number,
    out: [number, number, number]
  ): void;
}

/**
 * Shape of the range. Cells are noise lattice cells at the base octave:
 * `arcCells` around the full ring (must be even: the warp runs at half that
 * period) and `radialCellMetres` deep.
 */
export const ALPINE_RANGE_SHAPE = {
  // 28, not 20: at the baseline's angular scale (summits under 5.5 degrees)
  // narrower massifs keep the faces steep instead of flattening into swells.
  arcCells: 28,
  radialCellMetres: 230,
  /**
   * Four. Each octave below the mesh's own resolution aliases: on a steep
   * face a cell is one column wide and a slope-stretched row tall, so detail
   * finer than about three columns shaded as straight vertical pleats, a
   * rain-curtain over the flanks from the high cameras (farm, village).
   */
  octaves: 4,
  /** Musgrave ridged multifractal gain: how strongly a ridge feeds its detail. */
  ridgeGain: 1.8,
  /** Domain warp, in base cells: bends ridgelines so no two spurs run parallel. */
  warp: 0.55,
  /**
   * Radial row spacing exponent. Even (1.0): with the crest set back the foot
   * is low and behind the near hills, so the rows that 1.22 crowded there
   * were spent where nothing shows.
   */
  rowExponent: 1.0,
  /**
   * Main crest band: centre (fraction of depth), its wander, and half-width.
   * Set back (it was 0.5 / 0.3): from the village and lake cameras, which sit
   * near the world's edge and look level, the old front slopes rose straight
   * from the foot and filled the top of the frame with no sky.
   */
  crest: [0.64, 0.1, 0.23],
  /** Lower front range: centre, half-width, and height relative to the main band. */
  front: [0.17, 0.08, 0.21],
  /**
   * A second foothill ridge between the front range and the main wall: from
   * the high cameras (farm, village) the lower two thirds of the range had
   * nothing in it. Centre, half-width, height.
   */
  shoulder: [0.38, 0.075, 0.4],
  /** Foothill floor in METRES above baseY: centre (fraction of depth), half-width, height. */
  foothillFloor: [0.22, 0.1, 35],
  /** Slab to peak: bearing (deg), window (deg), shoulder drop, peak width (deg), peak lift. */
  slabPeak: [218, 8, 0.22, 3, 0.25],
  /** Broad massif share under the ridges: long shoulders, not isolated spikes. */
  broad: 0.55,
} as const;

/**
 * Altitudes (world metres) of the vegetation and snow transitions, each broken
 * by `*Break` metres of noise so no line is ruled across the range.
 */
export const ALPINE_RANGE_ZONES = {
  // Scaled with the summit (255 m to 215 m, then to 80 m, the baseline's
  // angular scale); the snowline sits higher in proportion: snow
  // on the highest summits only.
  treeline: 30,
  treelineBreak: 8,
  snowline: 45,
  snowlineBreak: 10,
  /** Metres the snowline rises on a sun-facing slope (and falls on a shaded one). */
  snowAspect: 8,
  /** Massifs whose top (fraction of the summit) passes this ramp carry snow. */
  snowMassif: [0.78, 0.9],
  /** On them, the snowline lies this many metres under the massif's top. */
  snowDepth: 26,
  /** Columns either side that make one massif's top (14 is about 7 degrees). */
  snowWindow: 14,
  /** Altitude under which no snow lies (it fades in over the next 8 m). */
  snowFloor: 24,
  /** Snow cover ramp width, metres of altitude. */
  snowRamp: 13,
  /**
   * normal.y over which snow holds: bare at 60 degrees, full by 37. The 80 m
   * range is gentler in metres than it reads in angle, so the hold starts
   * on less steep ground than the 215 m one did (0.36 to 0.68).
   */
  snowSlope: [0.5, 0.8],
  /** normal.y below which forest gives way to rock (cliffs below the treeline). */
  cliffSlope: [0.34, 0.52],
} as const;

/** Linear albedo per land cover. */
export const ALPINE_RANGE_ALBEDO = {
  conifer: [0.03, 0.046, 0.032],
  clearing: [0.085, 0.102, 0.058],
  meadow: [0.11, 0.115, 0.07],
  rock: [0.17, 0.162, 0.15],
  rockDark: [0.095, 0.094, 0.098],
  scree: [0.25, 0.24, 0.222],
  // Under the energy contract's white cap (#d6d6d1, D-124); 0.8 displayed at 224.
  snow: [0.66, 0.68, 0.71],
} as const;

/** Horizon directions baked per vertex, evenly spaced from +x toward +z. */
export const ALPINE_HORIZON_DIRECTIONS = 8;

export interface AlpineRangeData {
  /** (columns + 1) x (rows + 1) vertices, column-major; row 0 is the closing skirt. */
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  ridgeHeight: Float32Array;
  ridgeSnow: Float32Array;
  /** Fraction of the sky dome each vertex sees, 0-1. */
  occlusion: Float32Array;
  /** Sine of the horizon elevation in directions 0-3 and 4-7. */
  horizonA: Float32Array;
  horizonB: Float32Array;
  indices: Uint32Array;
  /** The heightfield itself, columns x rows (no skirt, no seam column). */
  heights: Float32Array;
  radii: Float32Array;
  /** Vertices per column, including the skirt. */
  rowStride: number;
}

const TAU = Math.PI * 2;
const GRADIENT_X = new Float32Array(16);
const GRADIENT_Y = new Float32Array(16);
for (let k = 0; k < 16; k++) {
  GRADIENT_X[k] = Math.cos((k / 16) * TAU);
  GRADIENT_Y[k] = Math.sin((k / 16) * TAU);
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function latticeHash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 15;
}

/**
 * 2D gradient noise, periodic in x with an integer `period`. Range about
 * +/-0.7. Periodicity is what closes the ring: column 0 and column N see the
 * same lattice cell.
 */
export function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ix0 = ((x0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  let h = latticeHash(ix0, y0, seed);
  const n00 = GRADIENT_X[h] * fx + GRADIENT_Y[h] * fy;
  h = latticeHash(ix1, y0, seed);
  const n10 = GRADIENT_X[h] * (fx - 1) + GRADIENT_Y[h] * fy;
  h = latticeHash(ix0, y0 + 1, seed);
  const n01 = GRADIENT_X[h] * fx + GRADIENT_Y[h] * (fy - 1);
  h = latticeHash(ix1, y0 + 1, seed);
  const n11 = GRADIENT_X[h] * (fx - 1) + GRADIENT_Y[h] * (fy - 1);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const top = n00 + (n10 - n00) * u;
  const bottom = n01 + (n11 - n01) * u;
  return top + (bottom - top) * v;
}

/**
 * Musgrave's ridged multifractal, periodic in x. Each octave's ridge weights
 * the next, so detail gathers on the crests and the valleys stay smooth: the
 * look of eroded rock without simulating erosion.
 */
function ridgedMultifractal(x: number, y: number, period: number, seed: number): number {
  const { octaves, ridgeGain } = ALPINE_RANGE_SHAPE;
  let frequency = 1;
  let amplitude = 1;
  let weight = 1;
  let sum = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave++) {
    let signal =
      1 -
      Math.abs(
        periodicNoise(x * frequency, y * frequency, period * frequency, seed + octave * 31) * 1.42
      );
    signal = Math.max(0, signal);
    signal *= signal * weight;
    weight = clamp01(signal * ridgeGain);
    sum += signal * amplitude;
    norm += amplitude;
    frequency *= 2;
    amplitude *= 0.5;
  }
  return sum / norm;
}

/** Radius of heightfield row `row` (0 = foot). */
function rowRadius(spec: AlpineRangeSpec, row: number): number {
  const t = row / (spec.rows - 1);
  return spec.radius + spec.depth * Math.pow(t, ALPINE_RANGE_SHAPE.rowExponent);
}

/** Unnormalised height above `baseY` at ring fraction `a01` and depth fraction `u`. */
function rawHeight(spec: AlpineRangeSpec, a01: number, radius: number): number {
  const shape = ALPINE_RANGE_SHAPE;
  const seed = Math.round(spec.seed * 1000);
  const u = (radius - spec.radius) / spec.depth;
  const period = shape.arcCells;
  const a = a01 * period;
  const b = radius / shape.radialCellMetres;
  const half = period / 2;
  const warpA = periodicNoise(a * 0.5, b * 0.5, half, seed + 101) * shape.warp * 2;
  const warpB = periodicNoise(a * 0.5 + 3.7, b * 0.5 + 8.1, half, seed + 103) * shape.warp * 2;
  const ridges = ridgedMultifractal(a + warpA, b + warpB, period, seed);
  const broad = 0.5 + 0.7 * periodicNoise(a * 0.5 + 1.3, b * 0.5 + 4.4, half, seed + 107);

  // Massifs: a few high groups around the ring with long low saddles between.
  const massifNoise =
    periodicNoise(a01 * 6, 0.37, 6, seed + 109) * 1.1 +
    periodicNoise(a01 * 14, 1.71, 14, seed + 113) * 0.45;
  // Deep enough that level cameras (village, lake) see sky over the saddles;
  // at 0.4 + 0.6 the range stood as one wall across their frame tops.
  // The floor keeps every bearing's skyline over the world seam (20 m at the
  // old crest; 0.29 gave 16 m once the summit came down to 215 m).
  // Deep saddles: isolated massifs with sky between them, not a wall
  // (a blind read, farm and village). The foothill floor in
  // buildAlpineRange keeps the saddles above the world seam.
  const massif = 0.25 + 0.75 * clamp01(0.5 + massifNoise * 1.1);

  const [crestCentre, crestWander, crestWidth] = shape.crest;
  const centre = crestCentre + crestWander * periodicNoise(a01 * 5, 2.2, 5, seed + 127) * 1.42;
  const main = Math.exp(-(((u - centre) / crestWidth) ** 2));
  const [frontCentre, frontWidth, frontHeight] = shape.front;
  const frontLift =
    (frontHeight * (0.75 + 0.5 * periodicNoise(a01 * 9, 5.5, 9, seed + 131))) /
    Math.max(massif, 0.4);
  const front = frontLift * Math.exp(-(((u - frontCentre) / frontWidth) ** 2));
  const [shoulderCentre, shoulderWidth, shoulderHeight] = shape.shoulder;
  const shoulderCentreAt = shoulderCentre + 0.05 * periodicNoise(a01 * 7, 7.3, 7, seed + 137);
  const shoulder =
    shoulderHeight *
    (0.6 + 0.6 * periodicNoise(a01 * 13, 3.1, 13, seed + 139)) *
    Math.exp(-(((u - shoulderCentreAt) / shoulderWidth) ** 2));
  const foot = smoothstep(0, 0.07, u);
  const envelope = foot * Math.max(main, front, shoulder);
  // One massif, at bearing ~218 degrees, came out as a flat-topped slab
  // (a blind read of village: x 580-1010; the same table in farm). Its
  // shoulders are lowered and its middle raised a little, so it reads as a
  // ridge with a peak like its neighbours. Measured: over 22 columns its
  // skyline varied 0.88 degrees, the flattest high stretch on the ring.
  const [slabBearing, slabWindow, slabDrop, slabWidth, slabLift] = shape.slabPeak;
  const off = ((((a01 * 360 - slabBearing) % 360) + 540) % 360) - 180;
  const slab =
    1 -
    slabDrop * Math.exp(-((off / slabWindow) ** 2)) +
    slabLift * Math.exp(-((off / slabWidth) ** 2));
  return envelope * massif * (shape.broad * broad + ridges) * slab;
}

/** Bilinear sample of the baked heightfield at local (x, z); -Infinity past its back edge. */
function makeSampler(spec: AlpineRangeSpec, heights: Float32Array) {
  const { columns, rows, radius, depth, baseY } = spec;
  // Radius to fractional row through a table: Math.pow per sample was most
  // of the horizon bake's time.
  const tableSize = 4096;
  const rowOf = new Float32Array(tableSize + 1);
  for (let i = 0; i <= tableSize; i++)
    rowOf[i] = Math.pow(i / tableSize, 1 / ALPINE_RANGE_SHAPE.rowExponent) * (rows - 1);
  return (x: number, z: number): number => {
    const r = Math.sqrt(x * x + z * z);
    if (r <= radius) return baseY;
    const depthFraction = (r - radius) / depth;
    if (depthFraction >= 1) return -Infinity;
    let angle = Math.atan2(z, x);
    if (angle < 0) angle += TAU;
    const fc = (angle / TAU) * columns;
    const fr = rowOf[Math.round(depthFraction * tableSize)];
    const c0 = Math.floor(fc) % columns;
    const c1 = (c0 + 1) % columns;
    const r0 = Math.floor(fr);
    const r1 = Math.min(rows - 1, r0 + 1);
    const wc = fc - Math.floor(fc);
    const wr = fr - r0;
    const h00 = heights[c0 * rows + r0];
    const h10 = heights[c1 * rows + r0];
    const h01 = heights[c0 * rows + r1];
    const h11 = heights[c1 * rows + r1];
    return (h00 + (h10 - h00) * wc) * (1 - wr) + (h01 + (h11 - h01) * wc) * wr;
  };
}

export function buildAlpineRange(spec: AlpineRangeSpec): AlpineRangeData {
  const { columns, rows, baseY, peakMetres, land } = spec;
  const zones = ALPINE_RANGE_ZONES;
  const albedo = ALPINE_RANGE_ALBEDO;
  const seed = Math.round(spec.seed * 1000);

  const radii = new Float32Array(rows);
  for (let row = 0; row < rows; row++) radii[row] = rowRadius(spec, row);

  // Heightfield, normalised so the tallest summit stands exactly peakMetres up.
  const raw = new Float32Array(columns * rows);
  let tallest = 0;
  for (let column = 0; column < columns && !land; column++) {
    const a01 = column / columns;
    for (let row = 0; row < rows; row++) {
      const h = rawHeight(spec, a01, radii[row]);
      raw[column * rows + row] = h;
      if (h > tallest) tallest = h;
    }
  }
  const heights = new Float32Array(columns * rows);
  const scale = peakMetres / Math.max(tallest, 1e-6);
  // A rolling foothill ridge in metres, under the scaled range: with the
  // summits brought down to about 11 degrees the deepest
  // saddles would otherwise drop below the world seam the old wall hid.
  const [floorCentre, floorWidth, floorMetres] = ALPINE_RANGE_SHAPE.foothillFloor;
  for (let column = 0; column < columns; column++) {
    const a01 = column / columns;
    for (let row = 0; row < rows; row++) {
      if (land) {
        heights[column * rows + row] = baseY + land.height(a01, radii[row] - spec.radius);
        continue;
      }
      const u = (radii[row] - spec.radius) / spec.depth;
      // The floor ridge is what a level camera sees in every saddle (the
      // green slab with a flat top through the mill's door, x 2350-2420).
      // It carries knolls and notches along its crest, about 6 degrees apart,
      // so a saddle reads as a lower ridge, not a ruled bank.
      const knoll = 1 - Math.abs(periodicNoise(a01 * 57, u * 4, 57, seed + 157) * 1.42);
      const floor =
        floorMetres *
        (0.85 + 0.25 * periodicNoise(a01 * 23, u * 3, 23, seed + 151)) *
        (1 + 0.35 * knoll * knoll) *
        Math.exp(-(((u - floorCentre) / floorWidth) ** 2)) *
        smoothstep(0, 0.07, u);
      const i = column * rows + row;
      heights[i] = baseY + Math.max(raw[i] * scale, floor);
    }
  }

  // Per-vertex normals from wrapped central differences: the seam column
  // shares column 0's neighbours, so the closing edge shades continuously
  // (computeVertexNormals would see one side only and draw a seam line).
  const stride = rows + 1;
  const vertexCount = (columns + 1) * stride;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const ridgeHeight = new Float32Array(vertexCount);
  const ridgeSnow = new Float32Array(vertexCount);
  const occlusion = new Float32Array(vertexCount);
  const horizonA = new Float32Array(vertexCount * 4);
  const horizonB = new Float32Array(vertexCount * 4);
  const sample = makeSampler(spec, heights);
  const heightAt = (column: number, row: number) =>
    heights[
      (((column % columns) + columns) % columns) * rows + Math.min(rows - 1, Math.max(0, row))
    ];

  const cosines = new Float64Array(ALPINE_HORIZON_DIRECTIONS);
  const sines = new Float64Array(ALPINE_HORIZON_DIRECTIONS);
  for (let k = 0; k < ALPINE_HORIZON_DIRECTIONS; k++) {
    cosines[k] = Math.cos((k / ALPINE_HORIZON_DIRECTIONS) * TAU);
    sines[k] = Math.sin((k / ALPINE_HORIZON_DIRECTIONS) * TAU);
  }
  // Horizon in eight directions: the steepest rise seen from just above each
  // point. Steps grow geometrically, so a valley floor finds the far crest
  // without marching every metre. Marched on even columns only and averaged
  // between them: at 600 m one column is 4 m, far below what a cast shadow's
  // edge needs, and the bake is the costliest part of the build.
  const directions = ALPINE_HORIZON_DIRECTIONS;
  const horizonGrid = new Float32Array(columns * rows * directions);
  for (let column = 0; column < columns; column += 2) {
    const angle = (column / columns) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let row = 0; row < rows; row++) {
      const x = cos * radii[row];
      const z = sin * radii[row];
      const y = heights[column * rows + row] + 0.6;
      for (let k = 0; k < directions; k++) {
        let best = -0.25;
        let distance = 3;
        let step = 3;
        for (let s = 0; s < 17 && distance < 640; s++) {
          const h = sample(x + cosines[k] * distance, z + sines[k] * distance);
          if (h === -Infinity) break;
          const rise = h - y;
          const sinElevation = rise / Math.sqrt(rise * rise + distance * distance);
          if (sinElevation > best) best = sinElevation;
          step *= 1.27;
          distance += step;
        }
        horizonGrid[(column * rows + row) * directions + k] = best;
      }
    }
  }
  for (let column = 1; column < columns; column += 2) {
    const before = (column - 1) * rows * directions;
    const after = ((column + 1) % columns) * rows * directions;
    const own = column * rows * directions;
    for (let i = 0; i < rows * directions; i++)
      horizonGrid[own + i] = (horizonGrid[before + i] + horizonGrid[after + i]) * 0.5;
  }
  const horizon = new Float64Array(directions);
  const landColour: [number, number, number] = [0, 0, 0];

  // Each bearing's massif top: the highest ground within the snow window
  // either side (ALPINE_RANGE_ZONES.snowWindow columns).
  const columnTop = new Float32Array(columns);
  for (let column = 0; column < columns; column++) {
    let top = -Infinity;
    for (let row = 0; row < rows; row++) top = Math.max(top, heights[column * rows + row]);
    columnTop[column] = top;
  }
  const localTop = new Float32Array(columns);
  for (let column = 0; column < columns; column++) {
    let top = -Infinity;
    for (let k = -zones.snowWindow; k <= zones.snowWindow; k++)
      top = Math.max(top, columnTop[(column + k + columns) % columns]);
    localTop[column] = top;
  }

  for (let column = 0; column < columns; column++) {
    const angle = (column / columns) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const a01 = column / columns;
    for (let row = 0; row < rows; row++) {
      const r = radii[row];
      const y = heightAt(column, row);
      const x = cos * r;
      const z = sin * r;
      // Slopes in metres per metre: radial and along the arc.
      const rPrev = radii[Math.max(0, row - 1)];
      const rNext = radii[Math.min(rows - 1, row + 1)];
      const dhdr =
        (heightAt(column, row + 1) - heightAt(column, row - 1)) / Math.max(rNext - rPrev, 1e-3);
      const arc = (TAU / columns) * r;
      const dhds = (heightAt(column + 1, row) - heightAt(column - 1, row)) / (2 * arc);
      // Inward-facing frame: radial (cos, sin), tangential (-sin, cos).
      let nx = -dhdr * cos + dhds * sin;
      let nz = -dhdr * sin - dhds * cos;
      let ny = 1;
      const length = Math.hypot(nx, ny, nz);
      nx /= length;
      ny /= length;
      nz /= length;
      // Curvature (Laplacian, 1/m): negative on ridges, positive in gullies.
      const dr = Math.max((rNext - rPrev) * 0.5, 1e-3);
      const d2r = (heightAt(column, row + 1) - 2 * y + heightAt(column, row - 1)) / (dr * dr);
      const d2s = (heightAt(column + 1, row) - 2 * y + heightAt(column - 1, row)) / (arc * arc);
      const curvature = Math.max(-1, Math.min(1, (d2r + d2s) * 7));

      let visible = 0;
      for (let k = 0; k < directions; k++) {
        horizon[k] = horizonGrid[(column * rows + row) * directions + k];
        visible += 1 - Math.max(0, horizon[k]);
      }
      const skyView = visible / directions;

      // Land cover from altitude, slope and curvature, each zone edge broken
      // by noise in metres so nothing reads as a ruled line.
      const nA = periodicNoise(a01 * 180, r / 38, 180, seed + 401);
      const nB = periodicNoise(a01 * 520, r / 13, 520, seed + 409);
      const treeline = zones.treeline + (nA * 1.2 + nB * 0.4) * zones.treelineBreak;
      // Aspect: the noon sun stands due site south turned 20 degrees (+Z,
      // atmosphere.ts), so faces turned toward it melt higher and shaded
      // faces hold snow lower.
      const sunAspect = nx * 0.342 + nz * 0.94;
      // FEWER, LARGER SNOWFIELDS. A fixed snowline left a grey cone on every
      // tip that crossed it (a blind read, farm and overview). Only the big massifs
      // carry snow now, and on them the snowline sits a fixed depth under the
      // massif's own top, so the field follows the relief down its gullies.
      const massifTop = localTop[column];
      const bigMassif = smoothstep(
        zones.snowMassif[0] * peakMetres,
        zones.snowMassif[1] * peakMetres,
        massifTop - baseY
      );
      const snowline =
        Math.max(zones.snowFloor + 8, massifTop - zones.snowDepth) +
        (periodicNoise(a01 * 90, r / 70, 90, seed + 419) * 1.3 + nB * 0.35) * zones.snowlineBreak +
        sunAspect * zones.snowAspect;
      const steep = 1 - smoothstep(zones.cliffSlope[0], zones.cliffSlope[1], ny);
      const forest =
        (1 - smoothstep(treeline - 6, treeline + 4, y)) *
        (1 - steep) *
        (1 - smoothstep(0.1, 0.55, -curvature) * 0.35);
      const meadowBand =
        smoothstep(treeline - 7, treeline + 2, y) *
        (1 - smoothstep(treeline + 4, treeline + 18, y));
      const meadow = meadowBand * smoothstep(0.62, 0.84, ny) * (1 - forest);
      // Strata: dark and pale bands that follow altitude, bent by the noise.
      const strata = 0.5 + 0.5 * Math.sin(y * 0.3 + nA * 3.4 + nB * 1.4);
      const rockTone = 0.9 + strata * 0.1 + nB * 0.2;
      const darkRock = smoothstep(0.2, 0.75, steep) * (0.5 + 0.5 * (1 - strata));
      // Scree gathers in the concave ground under steep faces, above the trees.
      const scree =
        smoothstep(0.08, 0.5, curvature) *
        smoothstep(0.55, 0.8, ny) *
        smoothstep(treeline - 6, treeline + 20, y) *
        0.85;

      let cr = 0;
      let cg = 0;
      let cb = 0;
      const rockShare = clamp01(1 - forest - meadow);
      const clearing = smoothstep(0.15, 0.45, nA) * 0.4;
      // Massif-scale geology: warm pale limestone on some groups, cool grey
      // gneiss on others, so neighbouring peaks differ in more than shape.
      const geology = clamp01(0.5 + periodicNoise(a01 * 11, r / 260, 11, seed + 431) * 1.3);
      const warm = [1.08, 1.02, 0.9];
      const cool = [0.94, 0.98, 1.06];
      for (let channel = 0; channel < 3; channel++) {
        const tree = albedo.conifer[channel] * (1 - clearing) + albedo.clearing[channel] * clearing;
        let rock =
          (albedo.rock[channel] * (1 - darkRock) + albedo.rockDark[channel] * darkRock) *
          rockTone *
          (cool[channel] + (warm[channel] - cool[channel]) * geology);
        rock = rock * (1 - scree) + albedo.scree[channel] * scree;
        const value =
          tree * forest * (0.88 + nB * 0.25) + albedo.meadow[channel] * meadow + rock * rockShare;
        if (channel === 0) cr = value;
        else if (channel === 1) cg = value;
        else cb = value;
      }

      // Snow: altitude, held on gentle ground and in hollows, blown off
      // ridges and sheer faces; the fragment stage breaks the edge further.
      const snowAltitude = smoothstep(
        snowline - zones.snowRamp * 0.5,
        snowline + zones.snowRamp * 0.5,
        y
      );
      const holds = smoothstep(zones.snowSlope[0], zones.snowSlope[1], ny);
      // Gullies (positive Laplacian) hold drift; ribs (negative) are blown bare,
      // so rock ribs show through the snowfields instead of cut-paper sheets.
      const sheltered = 1 + 0.5 * Math.max(0, curvature) - 0.75 * Math.max(0, -curvature);
      // No snow at all in the forest belt, whatever the aspect and the noise.
      const floor = smoothstep(zones.snowFloor, zones.snowFloor + 8, y);
      let snow = clamp01(
        snowAltitude *
          holds *
          sheltered *
          floor *
          bigMassif *
          (y > snowline - zones.snowRamp - 16 ? 1 : 0)
      );

      if (land) {
        snow = 0;
        land.cover(a01, r - spec.radius, y - baseY, curvature, landColour);
        [cr, cg, cb] = landColour;
      }

      const writeVertex = (vertexColumn: number) => {
        const v = vertexColumn * stride + row + 1;
        positions[v * 3] = x;
        positions[v * 3 + 1] = y;
        positions[v * 3 + 2] = z;
        normals[v * 3] = nx;
        normals[v * 3 + 1] = ny;
        normals[v * 3 + 2] = nz;
        colors[v * 3] = cr;
        colors[v * 3 + 1] = cg;
        colors[v * 3 + 2] = cb;
        // Haze pools low and in hollows.
        ridgeHeight[v] = clamp01(
          ((y - baseY) / peakMetres) * 0.85 + 0.15 - Math.max(0, curvature) * 0.25
        );
        ridgeSnow[v] = snow;
        occlusion[v] = skyView;
        for (let k = 0; k < 4; k++) {
          horizonA[v * 4 + k] = horizon[k];
          horizonB[v * 4 + k] = horizon[k + 4];
        }
      };
      writeVertex(column);
      if (column === 0) writeVertex(columns);
    }
    // The closing skirt: straight down from the foot, below every real surface.
    for (const vertexColumn of column === 0 ? [0, columns] : [column]) {
      const v = vertexColumn * stride;
      const footRadius = radii[0];
      positions[v * 3] = cos * footRadius;
      positions[v * 3 + 1] = spec.closureY;
      positions[v * 3 + 2] = sin * footRadius;
      normals[v * 3] = -cos;
      normals[v * 3 + 2] = -sin;
      colors[v * 3] = albedo.conifer[0];
      colors[v * 3 + 1] = albedo.conifer[1];
      colors[v * 3 + 2] = albedo.conifer[2];
      occlusion[v] = 0.5;
      for (let k = 0; k < 4; k++) {
        horizonA[v * 4 + k] = 1;
        horizonB[v * 4 + k] = 1;
      }
    }
  }

  // Column-major quads, foot to back: within a column the nearer triangles
  // draw first, which is the order early depth rejection wants.
  const quadCount = columns * rows;
  const fanCount = columns - 2;
  const indices = new Uint32Array((quadCount * 2 + fanCount) * 3);
  let cursor = 0;
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const lowerLeft = column * stride + row;
      const lowerRight = (column + 1) * stride + row;
      indices[cursor++] = lowerLeft;
      indices[cursor++] = lowerRight;
      indices[cursor++] = lowerLeft + 1;
      indices[cursor++] = lowerRight;
      indices[cursor++] = lowerRight + 1;
      indices[cursor++] = lowerLeft + 1;
    }
  }
  // Close the bottom with a fan over the skirt ring (as the former ring did).
  for (let column = 1; column < columns - 1; column++) {
    indices[cursor++] = 0;
    indices[cursor++] = (column + 1) * stride;
    indices[cursor++] = column * stride;
  }

  return {
    positions,
    normals,
    colors,
    ridgeHeight,
    ridgeSnow,
    occlusion,
    horizonA,
    horizonB,
    indices,
    heights,
    radii,
    rowStride: stride,
  };
}
