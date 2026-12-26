import * as THREE from 'three';
import { FILM_TOP } from '../props/clingFilm';
import { applyWorldSurface } from '../../utils/worldSurface';

/**
 * WHAT A STACK OF FLOUR WEARS IN THE RAIN (endYard): a dark green sheet thrown over the
 * load, roped round twice and once across, hanging in folds that open towards the hem and
 * stand off at the corners, with a pool lying in the slack on top. It is the second look of
 * the film hood (`StagedHoods.tsx`): the same instances, so no draw more.
 *
 * In the unit pallet's frame, like the hood. About 560 triangles.
 */
const AROUND = 32;
/** Half width and depth over the sacks, and how far the hem stands out from there. */
const HALF = [0.487, 0.44] as const;
const HEM = 0.075;
const FOOT = 0.03;
const DYE = '#42584a';
const POOL = '#2d4238';
const ROPE = '#a3946c';
/** Where the two ropes run round, as shares of the way down. */
const ROPES = [0.3, 0.68] as const;

/** `rope`: how light the ropes are, for a material that lifts the cloth's own dye. */
export function stackTarpaulin(rope = 1): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const paint = new THREE.Color();
  const put = (x: number, y: number, z: number, dye: string, shade: number) => {
    paint.set(dye).multiplyScalar(shade);
    position.push(x, y, z);
    color.push(paint.r, paint.g, paint.b);
    return position.length / 3 - 1;
  };
  /** Folds: 0 in the hollow, 1 on the ridge; no two alike. */
  const fold = (i: number) => {
    const a = (i / AROUND) * Math.PI * 2;
    return 0.5 + 0.34 * Math.sin(9 * a + 0.8 * Math.sin(2 * a)) + 0.16 * Math.sin(5 * a + 1.7);
  };
  /** A point of the sheet `down` its side, or in towards the middle of the top. */
  const at = (i: number, down: number, inside: number, off = 0) => {
    const a = (i / AROUND) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const square = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.9;
    const corner = Math.max(0, square - 1.12) / 0.27;
    // Drawn in where a rope goes round it.
    const held = Math.min(1, Math.min(...ROPES.map((r) => Math.abs(down - r))) / 0.16);
    const loose = down * (0.35 + 0.65 * held);
    const out =
      1 - inside + loose * (HEM * (0.3 + 1.05 * fold(i)) + 0.055 * corner * down) + off * 2.1;
    return [c * square * HALF[0] * out, s * square * HALF[1] * out] as const;
  };
  const ring = (down: number, inside: number, y: number, dye: string, off = 0, tone = 1) => {
    const start = position.length / 3;
    for (let i = 0; i <= AROUND; i++) {
      const k = i % AROUND;
      const [x, z] = at(k, down, inside, off);
      // Darker in a hollow; the hem never hangs level.
      const shade = tone * (0.6 + 0.72 * (down > 0 ? fold(k) * down + 0.5 * (1 - down) : 0.55));
      put(x, y + (down === 1 ? 0.05 * (1 - fold(k)) : 0), z, dye, shade);
    }
    return start;
  };
  const join = (upper: number, lower: number) => {
    for (let i = 0; i < AROUND; i++)
      index.push(upper + i, upper + i + 1, lower + i, upper + i + 1, lower + i + 1, lower + i);
  };
  const top = FILM_TOP + 0.022;
  const height = (down: number) => top - 0.03 - (top - 0.03 - FOOT) * down;
  // The top: a rim that the sacks hold up, and slack between them where the rain stands.
  const rim = ring(0, 0.07, top, DYE);
  const slack = ring(0, 0.4, top - 0.02, DYE, 0, 0.92);
  join(slack, rim);
  // The pool lies off the middle, its shore where the cloth happens to be low.
  const shore = position.length / 3;
  for (let i = 0; i <= AROUND; i++) {
    const a = ((i % AROUND) / AROUND) * Math.PI * 2;
    const reach = 0.19 + 0.05 * Math.sin(2 * a + 0.6) + 0.035 * Math.sin(3 * a + 2.1);
    put(0.06 + Math.cos(a) * reach, top - 0.03, -0.05 + Math.sin(a) * reach * 0.8, POOL, 1.15);
  }
  const middle = put(0.06, top - 0.032, -0.05, POOL, 0.95);
  join(shore, slack);
  for (let i = 0; i < AROUND; i++) index.push(middle, shore + i + 1, shore + i);
  let last = rim;
  for (const down of [0, ROPES[0], 0.49, ROPES[1], 0.86, 1]) {
    const next = ring(down, 0, height(down), DYE);
    join(last, next);
    last = next;
  }
  // Two ropes round it, each a finger thick: an upper face and a lower one.
  for (const down of ROPES) {
    const rings = [
      ring(down, 0, height(down) + 0.013, ROPE, 0.002, 0.8 * rope),
      ring(down, 0, height(down), ROPE, 0.011, rope),
      ring(down, 0, height(down) - 0.013, ROPE, 0.002, 0.55 * rope),
    ];
    join(rings[0], rings[1]);
    join(rings[1], rings[2]);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  g.name = 'stack-tarpaulin';
  return g;
}

let cloth: THREE.MeshStandardMaterial | null = null;
/** Waxed canvas in the wet. The same finish as the pallets under it, so the same shader. */
export const tarpaulinMaterial = (): THREE.MeshStandardMaterial =>
  (cloth ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'stack-tarpaulin',
      roughness: 0.36,
      vertexColors: true,
    }),
    'masonry',
    { grime: 0.12, edge: 0, lichen: 0, weatherWet: true }
  ));

let sheet: THREE.MeshStandardMaterial | null = null;
/** The same canvas on the dispatch stacks: under a rain sky its plain dye reads as black. */
export function stackSheetMaterial(): THREE.MeshStandardMaterial {
  if (sheet) return sheet;
  sheet = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'stack-sheet',
      color: new THREE.Color(1.85, 2.3, 1.95),
      roughness: 0.36,
      envMapIntensity: 1.5,
      vertexColors: true,
    }),
    'masonry',
    { grime: 0.12, edge: 0, lichen: 0, weatherWet: true }
  );
  return sheet;
}
