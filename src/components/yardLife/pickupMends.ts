/**
 * Two shapes of the pickup's model put right (art entry endCars), before
 * `openCar` takes it apart. Its wheel arches' lips ran on below the body and
 * ended in the air as loose flaps: they stop at the sill now. The door mirrors
 * stood on a block as big as themselves, which read as a second mirror: it is a
 * small foot. The wheels, which stood out past the lips, are moved in by the
 * pickup's plan (`CAR_PLANS`).
 */
interface Piece {
  readonly part: number;
  /** The model's colour square: 3 is dark trim, 6 is paint. */
  readonly swatch: number;
  readonly corners: readonly number[][];
}
const TRIM = 3;
const PAINT = 6;
/** Top of the sill, metres. */
const SILL = 0.272;
/** A mirror's foot: where the model has the block, and how much of it stays. */
const FOOT = { y: [0.9, 1.02], z: [2.34, 2.49], keep: [0.8, 0.42, 0.5], up: 0.024 } as const;

export function mendPickup(pieces: readonly Piece[], main: number): void {
  const parts = new Map<number, Piece[]>();
  for (const piece of pieces) {
    if (piece.part === main) continue;
    const found = parts.get(piece.part);
    if (found) found.push(piece);
    else parts.set(piece.part, [piece]);
  }
  for (const part of parts.values()) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const { corners } of part)
      for (const corner of corners)
        for (let k = 0; k < 3; k += 1) {
          min[k] = Math.min(min[k], corner[k]);
          max[k] = Math.max(max[k], corner[k]);
        }
    const { swatch } = part[0];
    const lip = swatch === PAINT && min[1] < SILL && max[1] < 0.75;
    const foot =
      swatch === TRIM &&
      min[1] > FOOT.y[0] &&
      max[1] < FOOT.y[1] &&
      min[2] > FOOT.z[0] &&
      max[2] < FOOT.z[1];
    if (!lip && !foot) continue;
    // Two triangles may share a corner: each is moved once.
    const moved = new Set<number[]>();
    for (const { corners } of part)
      for (const corner of corners) {
        if (moved.has(corner)) continue;
        moved.add(corner);
        if (lip) corner[1] = Math.max(corner[1], SILL);
        else
          for (let k = 0; k < 3; k += 1) {
            const middle = (min[k] + max[k]) / 2;
            corner[k] = middle + (corner[k] - middle) * FOOT.keep[k] + (k === 1 ? FOOT.up : 0);
          }
      }
  }
}
