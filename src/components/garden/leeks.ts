/**
 * A leek (finShops): a white shank, and strap leaves folded into one another in a fan,
 * the outer ones broken over. A row of them is what tells one bed from the next.
 */
import * as THREE from 'three';
import { finishAllotmentSurface } from '../scenery/allotmentSurface';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const BLUE = new THREE.Color('#567f78'),
  FRESH = new THREE.Color('#83a183'),
  SHANK = new THREE.Color('#dfe3c6');
const STEPS = 4,
  LEAVES = 6;

/** One leek with its root at `at`, `turn` the way its fan lies, about 0.55 m high. */
export function addLeek(b: PlotGeometry, at: readonly [number, number, number], turn: number) {
  const size = 0.86 + 0.24 * Math.abs(Math.sin(turn * 7.3 + at[0] * 3.1));
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  const shade = new THREE.Color();
  for (let leaf = 0; leaf < LEAVES; leaf++) {
    const side = leaf % 2 ? 1 : -1;
    // The youngest stands in the middle; each pair outside it leans further and breaks over.
    const out = 0.1 + 0.27 * Math.floor(leaf / 2) + 0.06 * Math.sin(turn + leaf * 2.4);
    const long = (0.5 - 0.035 * leaf) * size;
    for (const face of [1, -1]) {
      const from = position.length / 3;
      for (let j = 0; j <= STEPS; j++) {
        const t = j / STEPS;
        const bend = out * (0.55 + 1.5 * t * t);
        const r = side * long * t * Math.sin(Math.min(1.9, bend)),
          y = 0.11 * size + long * t * (0.35 + 0.65 * Math.cos(Math.min(1.9, bend)));
        const wide = 0.026 * size * (1 - 0.75 * t * t * t) * (0.75 + 0.5 * Math.sin(Math.PI * t));
        for (const u of [-1, 1]) {
          position.push(r, y, u * wide + 0.02 * t * Math.sin(leaf * 3.7 + turn));
          shade
            .copy(BLUE)
            .lerp(FRESH, 0.35 * (1 - t) + (leaf < 2 ? 0.3 : 0))
            .multiplyScalar((0.72 + 0.4 * t) * (face * side > 0 ? 0.8 : 1));
          colour.push(shade.r, shade.g, shade.b);
          uv.push(u * 0.5 + 0.5, t);
        }
        if (j === STEPS) continue;
        const k = from + j * 2;
        if (face * side > 0) index.push(k, k + 1, k + 3, k, k + 3, k + 2);
        else index.push(k, k + 3, k + 1, k, k + 2, k + 3);
      }
    }
  }
  const fan = new THREE.BufferGeometry();
  fan.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  fan.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fan.setIndex(index);
  fan.computeVertexNormals();
  const shank = new THREE.CylinderGeometry(0.023 * size, 0.027 * size, 0.17 * size, 6, 1, true);
  shank.translate(0, 0.07 * size, 0);
  for (const [part, paint] of [
    [fan, BLUE],
    [shank, SHANK],
  ] as const) {
    part.rotateY(turn).translate(...at);
    b.add(part, `#${paint.getHexString()}`);
    finishAllotmentSurface(part, 'leaf');
  }
  const colours = fan.getAttribute('color');
  for (let i = 0; i < colours.count; i++)
    colours.setXYZ(i, colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2]);
}
