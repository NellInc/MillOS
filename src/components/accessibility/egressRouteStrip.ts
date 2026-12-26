/**
 * A WAY OUT, AS A STRIP ON THE FLOOR (art entry A16): a green band with a pale
 * line down each side, arrowheads that point to the exit, a bar where it ends,
 * and the waiting place as a ringed round. One piece per zone and colour, flat,
 * in world metres, with its colours in the corners.
 */
import * as THREE from 'three';
import { FLOOR_LAYERS } from '../../constants/renderLayers';
import type { StepFreeEgress } from '../../systems/accessibleEgress';

export const ROUTE_STRIP = {
  width: 0.6,
  line: 0.05,
  /** Between arrowheads, and each one's half width, length and stroke. */
  every: 1.7,
  arrow: { half: 0.16, long: 0.17, stroke: 0.11 },
  bar: 0.12,
  round: { inner: 0.78, outer: 0.86 },
} as const;

/** Band and marks: clear, and with a stopped forklift on the way. */
export const ROUTE_PAINT = {
  clear: { band: '#1f8a4c', mark: '#cfe9d6' },
  blocked: { band: '#b3261e', mark: '#f6d9d4' },
} as const;

type XZ = readonly [number, number];

export function createRouteStrip(
  { route, refuge }: Pick<StepFreeEgress, 'route' | 'refuge'>,
  paint: { readonly band: string; readonly mark: string }
): THREE.BufferGeometry {
  const { width, line, every, arrow, bar, round } = ROUTE_STRIP;
  const y = FLOOR_LAYERS.dynamicOverlay;
  const half = width / 2;
  const position: number[] = [];
  const color: number[] = [];
  const band = new THREE.Color(paint.band);
  const mark = new THREE.Color(paint.mark);
  /** A flat convex piece, its corners in either order: the face looks up. */
  const face = (corners: readonly XZ[], tone: THREE.Color) => {
    const [a, b, c] = corners;
    const down = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0;
    const list = down ? [...corners].reverse() : corners;
    for (let i = 1; i + 1 < list.length; i++)
      for (const [x, z] of [list[0], list[i], list[i + 1]]) {
        position.push(x, y, z);
        color.push(tone.r, tone.g, tone.b);
      }
  };
  route.slice(1).forEach((end, i) => {
    const start = route[i];
    const last = i === route.length - 2;
    const long = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const [ux, uz] = [(end[0] - start[0]) / long, (end[1] - start[1]) / long];
    const at = (along: number, across: number): XZ => [
      start[0] + ux * along - uz * across,
      start[1] + uz * along + ux * across,
    ];
    const piece = (from: number, to: number, near: number, far: number, tone: THREE.Color) =>
      face([at(from, near), at(to, near), at(to, far), at(from, far)], tone);
    // Does the way go straight on here, or turn? A turn is one square of band, laid by the leg before it.
    const turns = (a: XZ | undefined, b: XZ, c: XZ | undefined) =>
      !!a && !!c && Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-3;
    const from = turns(route[i - 1], start, end) ? half : 0;
    const to = turns(start, end, route[i + 2]) ? long + half : long;
    piece(from, to, -half, half, band);
    const inner = Math.min(to, long === to ? long : long - half);
    for (const side of [-1, 1]) piece(from, inner, side * (half - line), side * half, mark);
    if (last) piece(long - bar, long, -half + line, half - line, mark);
    const { half: w, long: l, stroke } = arrow;
    for (let s = from + every / 2; s < inner - (last ? 0.4 : 0.1); s += every)
      for (const side of [-1, 1])
        face(
          [at(s, side * w), at(s + l, 0), at(s + l + stroke, 0), at(s + stroke, side * w)],
          mark
        );
  });
  const steps = 32;
  const rim = (r: number, k: number): XZ => {
    const a = (k / steps) * Math.PI * 2;
    return [refuge[0] + Math.cos(a) * r, refuge[1] + Math.sin(a) * r];
  };
  for (let k = 0; k < steps; k++) {
    face([refuge, rim(round.inner, k), rim(round.inner, k + 1)], band);
    face(
      [rim(round.inner, k), rim(round.outer, k), rim(round.outer, k + 1), rim(round.inner, k + 1)],
      mark
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3
    )
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}
