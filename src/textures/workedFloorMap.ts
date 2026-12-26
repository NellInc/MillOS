/**
 * WHAT EACH PART OF THE HALL'S FLOOR HAS BEEN THROUGH (B17).
 *
 * One sheet laid over the whole slab, with its UV (u from x -40 to 40, v from
 * z 50 to -50), read by the slab and by the paint on it:
 *
 * - R: how worn by feet (`hallFootPaths.ts`).
 * - G: signed distance to the nearest crack, 0.5 on the crack, `CRACK_REACH` m
 *   at the ends. A distance is smooth between texels, so a line 3 mm wide comes
 *   out crisp from a sheet with a texel every 16 cm.
 * - B: how open that crack is, 0 where there is none.
 * - A: the shade of the 5 m slab this is, the same all over it. No slab is close
 *   in shade to the one beside it. Read with `texelFetch` in the slab's middle.
 */
import * as THREE from 'three';
import { FOOT_PATHS } from '../constants/hallFootPaths';
import { SITE_LAYOUT } from '../constants/siteLayout';

const WIDTH = SITE_LAYOUT.factory.floor.width;
const DEPTH = SITE_LAYOUT.factory.floor.depth;

/** One sawn slab, metres, and its texels: whole numbers, so a slab's edge is a texel's edge. */
export const SLAB = 5;
export const SLAB_TEXELS = 32;
export const SLABS = [WIDTH / SLAB, DEPTH / SLAB] as const;
export const WORKED_FLOOR_SIZE = [SLABS[0] * SLAB_TEXELS, SLABS[1] * SLAB_TEXELS] as const;
export const CRACK_REACH = 0.6;

const TEXEL = SLAB / SLAB_TEXELS;

const chance = (n: number, salt: number): number => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far apart two neighbouring slabs are in shade, at least (0 to 1). Under a quarter, or two neighbours could leave no room. */
export const LEAST_STEP = 0.22;

/** Each slab's shade, 0 to 1, row by row from z 50 to -50. */
export function slabShades(): Float32Array {
  const [across, deep] = SLABS;
  const shades = new Float32Array(across * deep);
  for (let at = 0; at < shades.length; at += 1) {
    const beside = [
      ...(at % across ? [shades[at - 1]] : []),
      ...(at >= across ? [shades[at - across]] : []),
    ];
    const free: number[] = [];
    for (let k = 0; k <= 200; k += 1)
      if (beside.every((other) => Math.abs(other - k / 200) > LEAST_STEP)) free.push(k / 200);
    shades[at] = free[Math.floor(chance(at + 1, 7) * free.length)];
  }
  return shades;
}

type Point = readonly [number, number];

/**
 * Concrete cracks from its corners and from what is cast against it: from the
 * pads' corners, from a column's foot and from joint to joint. Each starts at
 * `from`, sets out at `turn` (radians, 0 along +x, a quarter turn along +z),
 * wanders, and closes to nothing at its end.
 */
const CRACKS: readonly { from: Point; turn: number; length: number; open: number }[] = [
  { from: [23.5, 33.5], turn: 0.62, length: 6.4, open: 0.9 },
  { from: [-29.5, 26.5], turn: -2.5, length: 4.2, open: 0.7 },
  { from: [13, -7.5], turn: 0.75, length: 8.6, open: 1 },
  { from: [-13, -7.5], turn: 2.3, length: 7.4, open: 0.9 },
  { from: [13, -16.5], turn: -0.5, length: 6.2, open: 0.8 },
  { from: [20, 4], turn: -0.35, length: 7.2, open: 0.8 },
  { from: [-20, 20.4], turn: -0.9, length: 6, open: 0.7 },
  { from: [2.4, 25], turn: -1.75, length: 7.8, open: 0.9 },
  { from: [35, 21.4], turn: 0.12, length: 4.8, open: 0.85 },
  { from: [35, -17.6], turn: -0.25, length: 4.9, open: 0.9 },
  { from: [-35, -14.2], turn: 3.3, length: 4.6, open: 0.8 },
  { from: [-23, 39], turn: 0.3, length: 7, open: 0.8 },
  { from: [16, 45], turn: -1.2, length: 5.4, open: 0.7 },
  { from: [25, -34], turn: 0.9, length: 6.6, open: 0.8 },
  { from: [-7, -26], turn: 0.5, length: 6.8, open: 0.75 },
];

/** A crack's corners, a step every 30 cm. The shader adds what is finer. */
export function crackLine(index: number): Point[] {
  const { from, turn, length } = CRACKS[index];
  const step = 0.3;
  const line: [number, number][] = [[from[0], from[1]]];
  let lean = 0;
  for (let i = 1; i * step <= length; i += 1) {
    // It wanders either side of its own course and now and then takes a kink.
    lean = lean * 0.72 + (chance(i, index + 3) - 0.5) * 0.85;
    if (chance(i, index + 41) > 0.88) lean += chance(i, index + 5) > 0.5 ? 0.55 : -0.55;
    const [x, z] = line[line.length - 1];
    line.push([x + Math.cos(turn + lean) * step, z + Math.sin(turn + lean) * step]);
  }
  return line;
}
export const CRACK_COUNT = CRACKS.length;

/** Calls `visit` for every texel within `reach` of the leg, with its distance and place along it. */
function nearLeg(
  a: Point,
  b: Point,
  reach: number,
  visit: (at: number, distance: number, side: number, along: number, x: number, z: number) => void
): void {
  const [width, height] = WORKED_FLOOR_SIZE;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.sqrt(dx * dx + dz * dz) || 1e-6;
  const column = (x: number) => (x + WIDTH / 2) / TEXEL;
  const row = (z: number) => (DEPTH / 2 - z) / TEXEL;
  const c0 = Math.max(0, Math.floor(column(Math.min(a[0], b[0]) - reach)));
  const c1 = Math.min(width - 1, Math.ceil(column(Math.max(a[0], b[0]) + reach)));
  const r0 = Math.max(0, Math.floor(row(Math.max(a[1], b[1]) + reach)));
  const r1 = Math.min(height - 1, Math.ceil(row(Math.min(a[1], b[1]) - reach)));
  for (let r = r0; r <= r1; r += 1) {
    const z = DEPTH / 2 - (r + 0.5) * TEXEL - a[1];
    for (let c = c0; c <= c1; c += 1) {
      const x = (c + 0.5) * TEXEL - WIDTH / 2 - a[0];
      const along = Math.min(length, Math.max(0, (x * dx + z * dz) / length));
      const ex = x - (dx / length) * along;
      const ez = z - (dz / length) * along;
      const distance = Math.sqrt(ex * ex + ez * ez);
      if (distance <= reach)
        visit(r * width + c, distance, x * dz - z * dx < 0 ? -1 : 1, along, x + a[0], z + a[1]);
    }
  }
}

/** The sheet's bytes. */
export function paintWorkedFloor(): Uint8Array {
  const [width, height] = WORKED_FLOOR_SIZE;
  const data = new Uint8Array(width * height * 4);
  const shades = slabShades();
  for (let r = 0; r < height; r += 1)
    for (let c = 0; c < width; c += 1) {
      const at = (r * width + c) * 4;
      data[at + 1] = 255;
      data[at + 3] = Math.round(
        shades[Math.floor(r / SLAB_TEXELS) * SLABS[0] + Math.floor(c / SLAB_TEXELS)] * 255
      );
    }

  FOOT_PATHS.forEach(({ points, half, wear }, index) => {
    let walked = 0;
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [points[i - 1], points[i]];
      const before = walked;
      walked += Math.hypot(b[0] - a[0], b[1] - a[1]);
      nearLeg(a, b, half * 2, (at, distance, side, along) => {
        // People drift: the strip narrows, widens and wears unevenly along its length.
        const s = (before + along) / 2.1;
        const k = Math.floor(s);
        const t = s - k;
        const drift =
          chance(k, index) * (1 - t * t * (3 - 2 * t)) + chance(k + 1, index) * t * t * (3 - 2 * t);
        const wide = half * (0.72 + 0.56 * (side > 0 ? drift : 1 - drift));
        const worn =
          wear * (0.74 + 0.36 * drift) * (1 - smooth(wide * 0.35, wide * 1.55, distance));
        data[at * 4] = Math.max(data[at * 4], Math.round(Math.min(1, worn) * 255));
      });
    }
  });

  const nearest = new Float32Array(width * height).fill(CRACK_REACH);
  CRACKS.forEach(({ length, open }, index) => {
    const line = crackLine(index);
    const last = line.length - 1;
    for (let i = 1; i <= last; i += 1)
      nearLeg(line[i - 1], line[i], CRACK_REACH, (at, distance, legSide, along, x, z) => {
        if (distance >= nearest[at]) return;
        nearest[at] = distance;
        // Nearest to a corner, both legs answer for this place: ask the way through the corner,
        // or the two would call it different sides and a false line would run out from there.
        const corner = along <= 0 ? i - 1 : along >= 0.3 - 1e-6 ? i : -1;
        let side = legSide;
        if (corner > 0 && corner < last) {
          const [before, on, after] = [line[corner - 1], line[corner], line[corner + 1]];
          const [dx, dz] = [after[0] - before[0], after[1] - before[1]];
          side = (x - on[0]) * dz - (z - on[1]) * dx < 0 ? -1 : 1;
        }
        const past = corner === 0 || corner === last;
        const share = ((i - 1) * 0.3 + along) / length;
        const width = open * (1 - smooth(0.55, 1, share)) * (0.7 + 0.3 * chance(i, index + 90));
        const near = past ? 1 - smooth(0.02, 0.2, distance) : 1 - smooth(0.26, 0.42, distance);
        data[at * 4 + 1] = Math.round((0.5 + (0.5 * side * distance) / CRACK_REACH) * 255);
        data[at * 4 + 2] = Math.round(width * near * 255);
      });
  });
  return data;
}

let sheet: THREE.DataTexture | undefined;

/** The one sheet, painted the first time something asks for it. */
export function workedFloorTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  sheet = new THREE.DataTexture(paintWorkedFloor(), ...WORKED_FLOOR_SIZE, THREE.RGBAFormat);
  sheet.name = 'worked-floor';
  sheet.colorSpace = THREE.NoColorSpace;
  sheet.wrapS = sheet.wrapT = THREE.ClampToEdgeWrapping;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 8;
  sheet.needsUpdate = true;
  return sheet;
}
