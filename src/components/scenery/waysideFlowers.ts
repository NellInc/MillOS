import * as THREE from 'three';
import { SEASONS } from '../../shaders/seasonShade';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { keepWaysideBed, MEADOW_FLOWERS } from './waysideSeason';

// One vertex-coloured bed in the existing streetscape batch. A leaf folds
// around a lighter midrib; flowers face the sky at different angles, rather
// than the camera. Every size and phase is stable in world space.
export function waysideFlowers() {
  const positions: number[] = [],
    colours: number[] = [],
    index: number[] = [],
    roots: number[] = [];
  // Where the plant now being set comes out of its soil (E17).
  let root: readonly [number, number, number] = [0, 0, 0];
  const colour = new THREE.Color();
  function vertex(x: number, y: number, z: number, tint: string, gain = 1) {
    colour.set(tint).multiplyScalar(gain);
    colours.push(colour.r, colour.g, colour.b);
    if (SEASONS) roots.push(...root);
    return positions.push(x, y, z) / 3 - 1;
  }
  function leaf(
    x: number,
    y: number,
    z: number,
    a: number,
    length: number,
    rise: number,
    tint: string
  ) {
    const c = Math.cos(a),
      s = Math.sin(a),
      dx = length * c,
      dz = length * s;
    const start = vertex(x, y, z, tint, 0.4);
    const left = vertex(
      x + dx * 0.54 - dz * 0.28,
      y + rise * 0.8,
      z + dz * 0.54 + dx * 0.28,
      tint,
      0.9
    );
    const ridge = vertex(x + dx * 0.52, y + rise * 0.8 + length * 0.17, z + dz * 0.52, tint, 1.32);
    const right = vertex(
      x + dx * 0.54 + dz * 0.28,
      y + rise * 0.8,
      z + dz * 0.54 - dx * 0.28,
      tint,
      0.75
    );
    const tip = vertex(x + dx, y + rise, z + dz, tint, 1.12);
    index.push(start, left, ridge, ridge, left, tip, start, ridge, right, ridge, tip, right);
  }
  function flower(x: number, y: number, z: number, a: number, r: number, tint: string) {
    // Bow the corolla into a cup. The raised golden eye sits in its throat.
    const c = Math.cos(a),
      s = Math.sin(a);
    const eye = vertex(x + c * r * 0.125, y + r * 0.15, z + s * r * 0.125, '#edab39', 1.36);
    const base = vertex(x - c * r * 0.3, y - r * 0.58, z - s * r * 0.3, tint, 0.32);
    for (let i = 0; i < 12; i++) {
      const theta = (i * Math.PI) / 6;
      const len = r * (i % 2 === 0 ? 1 : 0.49);
      const u = Math.sin(theta) * len;
      const v = Math.cos(theta) * len;
      const pitch = i % 2 === 0 ? 0.35 : 0.084;
      const along = 0.72 * v + r * pitch;
      const p = vertex(
        x + c * along - u * s,
        y - 0.69 * v + r * pitch,
        z + s * along + u * c,
        tint,
        i % 2 === 0 ? 1.43 : 0.7
      );
      const prev = i ? p - 1 : p + 11;
      index.push(eye, p, prev, base, prev, p);
    }
    const centre = vertex(x + c * 0.22 * r, y + 0.25 * r, z + s * 0.22 * r, '#ffd256', 1.5);
    for (let i = 0; i < 6; i++) {
      const v = Math.cos((i * Math.PI) / 3) * r * 0.32,
        u = Math.sin((i * Math.PI) / 3) * r * 0.32;
      const p = vertex(
        x + c * (0.72 * v + 0.145 * r) - u * s,
        y - 0.69 * v + 0.17 * r,
        z + s * (0.72 * v + 0.145 * r) + u * c,
        '#f5af31'
      );
      index.push(centre, p, i ? p - 1 : p + 5);
    }
  }
  function stem(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: number) {
    for (let i = 0; i < 3; i++) {
      const u = w * Math.cos((i * 2 * Math.PI) / 3),
        v = w * Math.sin((i * 2 * Math.PI) / 3);
      const k = vertex(x + u, y, z + v, '#3d692f', 0.55);
      vertex(x + u + dx, y + dy, z + v + dz, '#92ab53');
      const prev = i ? k - 2 : k + 4;
      index.push(prev, prev + 1, k, k, prev + 1, k + 1);
    }
  }
  function plant(
    x: number,
    y: number,
    z: number,
    scale: number,
    seed: number,
    colour: string,
    spire = false
  ) {
    root = [x, y, z];
    for (let i = 0; i < 10; i++) {
      const a = i * 2.39996 + seed * 1.722;
      leaf(
        x,
        y,
        z,
        a,
        scale * (0.137 + 0.074 * Math.cos(i * 2.46)),
        scale * (0.106 + 0.082 * Math.sin(i * 2.72 + seed)),
        ['#3a732d', '#6c913a', '#58803a', '#94ae4e'][i % 4]
      );
    }
    for (let i = 0; i < 3; i++) {
      const a = seed * 2.16 + i * 2.31;
      const dx = Math.cos(a) * scale * 0.112,
        dz = Math.sin(a) * scale * 0.109;
      const h = scale * (0.222 + 0.048 * Math.sin(seed * 1.77 + i * 2.47) + (spire ? 0.098 : 0));
      stem(x, y, z, dx, h + (spire ? 0.067 : 0), dz, scale * 0.009);
      if (spire) {
        for (let k = 0; k < 3; k++)
          flower(
            x + dx,
            y + h + k * 0.038 * scale,
            z + dz,
            a + k * 1.6,
            scale * (0.055 - 0.01 * k),
            colour
          );
      } else flower(x + dx, y + h, z + dz, a, scale * (0.071 - i * 0.0075), colour);
    }
  }
  // Descend outside a hanging box. Model the bend over the rim explicitly
  // so that the flowers hang from continuous stems rather than the timber.
  function trail(x: number, y: number, z: number, side: number, seed: number, tint: string) {
    root = [x, y, z];
    stem(x, y, z + side * 0.078, 0, 0.058, side * 0.133, 0.008);
    let a = x,
      b = y + 0.058,
      c = z + side * 0.211;
    for (let i = 0; i < 5; i++) {
      const dx = 0.043 * Math.sin(i * 1.29 + seed),
        dy = -0.072 - 0.018 * Math.cos(i + seed),
        dz = side * 0.012;
      stem(a + dx, b + dy, c + dz, -dx, -dy, -dz, 0.006);
      a += dx;
      b += dy;
      c += dz;
      leaf(a, b, c, side * (i % 2 ? 0.34 : 2.82), 0.078 + 0.012 * i, -0.046, '#639133');
      if (i === 1 || i === 4) flower(a, b, c, side * 1.57 + dx * 8, 0.048, tint);
    }
  }
  /** `at`: where the plot's own frame stands in the scene, for the beds that keep the year (E17). */
  /** `at` is where the plot stands in the scene. */
  function finish(plot: PlotGeometry, at: readonly [number, number] | 'meadow') {
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array((2 * positions.length) / 3), 2)
    );
    g.computeVertexNormals();
    if (SEASONS) {
      g.setAttribute('seasonRoot', new THREE.Float32BufferAttribute(roots, 3));
      if (at === 'meadow') MEADOW_FLOWERS.push(g);
      else keepWaysideBed(g, at);
      return;
    }
    // ART E17: goes when E17 is on for good, and `plot` with it.
    plot.parts.push(g);
  }
  return { plant, trail, finish };
}
