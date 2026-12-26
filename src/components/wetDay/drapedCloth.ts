/**
 * A CANVAS SHEET LET FALL OVER THINGS (art entry C11). Cloth hung from a formula came out
 * as a mound; this is a small cloth, dropped on the boxes and tubs it is to keep dry, and
 * left to hang. Metres. No chance in it: the same things give the same folds.
 */
export interface Box {
  readonly at: readonly [x: number, z: number];
  /** Half its width and depth. */
  readonly half: readonly [number, number];
  readonly top: number;
  readonly yaw?: number;
}
export interface Tub {
  readonly at: readonly [x: number, z: number];
  readonly radius: number;
  readonly top: number;
}
export interface Sheet {
  readonly at: readonly [x: number, z: number];
  readonly yaw: number;
  /** Its own width and length, laid flat. */
  readonly size: readonly [number, number];
  readonly over: readonly (Box | Tub)[];
  /** Laid square over the first box and tucked at its corners, its hem on the stones; its front
   * lies this much lower than its back. Without it the sheet is let fall. */
  readonly square?: number;
}
export const SHEET_COLUMNS = 17;
export const SHEET_ROWS = 24;
/** How far its corners keep off what it covers: the cloth between two of them cuts the edge. */
const OFF = 0.026;
const GROUND = 0.012;
const STEP = 1 / 50;
const STEPS = 84;
const PASSES = 9;
/** How hard the cord round it draws in what hangs, a step. */
const DRAWN_IN = 0.005;

/** Points over a sheet of length `long` with one at each edge of what it lies on, `half` from its middle. */
const spread = (count: number, half: number, long: number) => {
  const side = Math.floor(count / 3);
  const top = count - 1 - 2 * side;
  return Array.from({ length: count }, (_, i) => {
    const from = Math.min(i, count - 1 - i);
    const at = from < side ? long / 2 - ((long / 2 - half) * from) / side : 0;
    const out = from < side ? at : half * (1 - (2 * (from - side)) / top);
    return i < count / 2 ? -out : out;
  });
};

/**
 * A sheet that somebody has laid over a crate, not dropped: flat on top, its edges along the
 * crate's own, straight down the sides with a little fulness, one fold standing at each corner.
 */
function laid({ at, yaw, size: [wide, long], over, square = 0 }: Sheet): Float32Array {
  const box = over[0] as Box;
  const highest = Math.max(...over.map(({ top }) => top)) + OFF;
  // Its width runs across the box, its length along it.
  const [w, d] = [box.half[1] + OFF, box.half[0] + OFF];
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const p = new Float32Array(SHEET_COLUMNS * SHEET_ROWS * 3);
  let i = 0;
  for (const b of spread(SHEET_ROWS, d, long))
    for (const a of spread(SHEET_COLUMNS, w, wide)) {
      const [da, db] = [Math.max(0, Math.abs(a) - w), Math.max(0, Math.abs(b) - d)];
      const [ea, eb] = [
        Math.sign(a) * Math.min(Math.abs(a), w),
        Math.sign(b) * Math.min(Math.abs(b), d),
      ];
      // The front is where `a` is negative.
      const top = highest - square * (0.5 - ea / (2 * w));
      const reach = Math.hypot(da, db);
      const corner = reach ? (2 * da * db) / (reach * reach) : 0;
      // The points of the sheet are turned under, so its hem goes round without a tongue.
      const hangs = Math.max(da, db) * (1 + 0.1 * corner);
      let [out, y] = [0, top];
      if (hangs) {
        const full = 0.05 * Math.sin(ea * 21 + eb * 17 + at[0]) * (1 - corner);
        // A tall thing's sides fall as wide at the foot as a low one's.
        const lean = (0.12 + 0.27 * corner + full) * Math.min(1, 0.55 / top);
        const steep = Math.sqrt(1 - lean * lean);
        const down = Math.min(hangs, (top - GROUND) / steep);
        y = top - down * steep;
        // What is over lies on the stones.
        out = Math.min(down * lean + (hangs - down), 0.62);
      } else y += 0.006 * Math.sin(a * 13 + b * 7) - 0.01 * (1 - (a / w) ** 2) * (1 - (b / d) ** 2);
      const u = ea + (hangs ? (Math.sign(a) * da * out) / reach : 0);
      const v = eb + (hangs ? (Math.sign(b) * db * out) / reach : 0);
      p[i++] = at[0] + u * cos + v * sin;
      p[i++] = y;
      p[i++] = at[1] - u * sin + v * cos;
    }
  return p;
}

/**
 * Where each corner of it comes to rest, row by row: x, y, z. Hands back a few times on the
 * way, so that a frame of the game need not wait for the whole of it.
 */
export function* drape(sheet: Sheet): Generator<undefined, Float32Array> {
  const {
    at,
    yaw,
    size: [wide, long],
    over,
  } = sheet;
  if (sheet.square !== undefined) return laid(sheet);
  const count = SHEET_COLUMNS * SHEET_ROWS;
  const p = new Float64Array(count * 3);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const highest = Math.max(...over.map(({ top }) => top));
  for (let r = 0; r < SHEET_ROWS; r++)
    for (let c = 0; c < SHEET_COLUMNS; c++) {
      const a = (c / (SHEET_COLUMNS - 1) - 0.5) * wide;
      const b = (r / (SHEET_ROWS - 1) - 0.5) * long;
      const i = (r * SHEET_COLUMNS + c) * 3;
      p[i] = at[0] + a * cos + b * sin;
      // Never quite flat, or it would not know which way to fold.
      p[i + 1] = highest + 0.03 + 0.004 * Math.sin(a * 23 + b * 9) + 0.004 * Math.sin(b * 31);
      p[i + 2] = at[1] - a * sin + b * cos;
    }
  const was = p.slice();

  // --- Threads: along, across, on the slant, and every second one for stiffness -----
  const ties: number[] = [];
  const give: number[] = [];
  const across = wide / (SHEET_COLUMNS - 1);
  const along = long / (SHEET_ROWS - 1);
  const tie = (r: number, c: number, dr: number, dc: number, part: number) => {
    if (r + dr >= SHEET_ROWS || c + dc >= SHEET_COLUMNS || c + dc < 0) return;
    ties.push((r * SHEET_COLUMNS + c) * 3, ((r + dr) * SHEET_COLUMNS + c + dc) * 3);
    give.push(Math.hypot(dr * along, dc * across), part);
  };
  for (let r = 0; r < SHEET_ROWS; r++)
    for (let c = 0; c < SHEET_COLUMNS; c++) {
      tie(r, c, 0, 1, 0.5);
      tie(r, c, 1, 0, 0.5);
      tie(r, c, 1, 1, 0.1);
      tie(r, c, 1, -1, 0.1);
      tie(r, c, 0, 2, 0.05);
      tie(r, c, 2, 0, 0.05);
    }

  const ends = Uint16Array.from(ties);
  const rest = Float32Array.from(give);

  const solids = over.map((one) => ({
    x: one.at[0],
    z: one.at[1],
    top: one.top + OFF,
    round: 'radius' in one ? one.radius + OFF : 0,
    w: 'half' in one ? one.half[0] + OFF : 0,
    d: 'half' in one ? one.half[1] + OFF : 0,
    cos: Math.cos(('yaw' in one && one.yaw) || 0),
    sin: Math.sin(('yaw' in one && one.yaw) || 0),
  }));
  /** Out of anything it has sunk into, by the shortest way; what lies on something grips. */
  const clear = (i: number) => {
    let touched = false;
    if (p[i + 1] < GROUND) {
      p[i + 1] = GROUND;
      touched = true;
    }
    for (const one of solids) {
      const up = one.top - p[i + 1];
      if (up <= 0) continue;
      const x = p[i] - one.x;
      const z = p[i + 2] - one.z;
      if (one.round) {
        const out = Math.hypot(x, z);
        if (out >= one.round) continue;
        const side = one.round - out;
        if (up < side || out < 1e-4) p[i + 1] = one.top;
        else {
          p[i] += (x / out) * side;
          p[i + 2] += (z / out) * side;
        }
      } else {
        // The box's own axes, turned as `rotation.y` turns them.
        const a = x * one.cos - z * one.sin;
        const b = x * one.sin + z * one.cos;
        const sideA = one.w - Math.abs(a);
        const sideB = one.d - Math.abs(b);
        if (sideA <= 0 || sideB <= 0) continue;
        if (up < sideA && up < sideB) p[i + 1] = one.top;
        else if (sideA < sideB) {
          p[i] += Math.sign(a) * sideA * one.cos;
          p[i + 2] -= Math.sign(a) * sideA * one.sin;
        } else {
          p[i] += Math.sign(b) * sideB * one.sin;
          p[i + 2] += Math.sign(b) * sideB * one.cos;
        }
      }
      touched = true;
    }
    return touched;
  };

  for (let s = 0; s < STEPS; s++) {
    if (s % 8 === 7) yield;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const now = p[i + k];
        p[i + k] += (now - was[i + k]) * 0.95;
        was[i + k] = now;
      }
      p[i + 1] -= 9.8 * STEP * STEP;
      // Corded round: what hangs is drawn in to the things under it.
      if (p[i + 1] < highest - 0.05) {
        p[i] += (at[0] - p[i]) * DRAWN_IN;
        p[i + 2] += (at[1] - p[i + 2]) * DRAWN_IN;
      }
    }
    for (let pass = 0; pass < PASSES; pass++) {
      for (let t = 0; t < ends.length; t += 2) {
        const a = ends[t];
        const b = ends[t + 1];
        const x = p[b] - p[a];
        const y = p[b + 1] - p[a + 1];
        const z = p[b + 2] - p[a + 2];
        const far = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        const by = ((far - rest[t]) / far) * rest[t + 1];
        p[a] += x * by;
        p[a + 1] += y * by;
        p[a + 2] += z * by;
        p[b] -= x * by;
        p[b + 1] -= y * by;
        p[b + 2] -= z * by;
      }
      if (pass % 3 === 2)
        for (let i = 0; i < p.length; i += 3)
          if (clear(i)) {
            was[i] += (p[i] - was[i]) * 0.55;
            was[i + 1] = p[i + 1];
            was[i + 2] += (p[i + 2] - was[i + 2]) * 0.55;
          }
    }
  }
  return Float32Array.from(p);
}
