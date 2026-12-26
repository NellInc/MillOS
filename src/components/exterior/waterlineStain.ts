/**
 * The dark, wet, green strip that a river leaves on the stone standing in it, painted into the
 * vertex colours. The wall's own damp cannot say it: the static batch hands every wall of one
 * colour the same finish, measured from the lawn.
 */
import * as THREE from 'three';

type Corner = number[];

/** Heights over the water where the stone is cut, so that the strip has an edge to it. */
const ROWS = [0.12, 0.32, 0.58] as const;
/** How far one patch of the strip runs before its height may change, metres. */
const PATCH = 2;
/** What is left of the stone's colour (linear) where the water keeps it wet, and where it dries. */
const WET = [0.13, 0.19, 0.07] as const;
const DRYING = [0.42, 0.56, 0.3] as const;

const mix = (a: Corner, b: Corner, t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Splits a convex polygon where one of its coordinates passes `at`. */
function split(polygon: Corner[], axis: number, at: number): Corner[][] {
  const low: Corner[] = [];
  const high: Corner[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const da = a[axis] - at;
    const db = b[axis] - at;
    if (da <= 1e-6) low.push(a);
    if (da >= -1e-6) high.push(a);
    if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) {
      const cut = mix(a, b, da / (da - db));
      low.push(cut);
      high.push(cut);
    }
  });
  return [low, high].filter((part) => part.length > 2);
}

/** 0 dry, 1 wet. The strip is some 30 cm high and wanders by a hand. */
function wetness(x: number, over: number, z: number) {
  const top = 0.33 + 0.07 * Math.sin(x * 1.9 + z * 1.3) + 0.05 * Math.sin(x * 4.7 - z * 3.9 + 1.2);
  return 1 - THREE.MathUtils.smoothstep(over, top - 0.13, top + 0.12);
}

/**
 * The same stone with its foot stained. `water` is the river's level in the geometry's own frame,
 * `origin` where that frame stands, so that two walls that meet carry one strip.
 */
export function stainWaterline(
  source: THREE.BufferGeometry,
  water: number,
  origin: readonly [number, number, number] = [0, 0, 0]
): THREE.BufferGeometry {
  if (!source.getAttribute('color'))
    source.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array(source.getAttribute('position').count * 3).fill(1),
        3
      )
    );
  const names = Object.keys(source.attributes).filter((name) => name !== 'position');
  const layout = ['position', ...names].map((name) => source.getAttribute(name));
  const colourAt = layout
    .slice(0, 1 + names.indexOf('color'))
    .reduce((sum, a) => sum + a.itemSize, 0);
  const width = layout.reduce((sum, a) => sum + a.itemSize, 0);
  const corner = (i: number) =>
    layout.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)));

  const vertices: Corner[] = [];
  const faces: number[] = [];
  for (let i = 0; i < layout[0].count; i++) vertices.push(corner(i));
  const order = source.index ? Array.from(source.index.array) : vertices.map((_, i) => i);
  for (let f = 0; f < order.length; f += 3) {
    const at = order.slice(f, f + 3);
    const heights = at.map((i) => vertices[i][1] - water);
    if (Math.min(...heights) >= ROWS[2] || Math.max(...heights) <= 0) {
      faces.push(...at);
      continue;
    }
    let parts: Corner[][] = [at.map((i) => vertices[i])];
    for (const row of ROWS) parts = parts.flatMap((part) => split(part, 1, water + row));
    parts = parts.flatMap((part) => {
      const over = part.reduce((sum, v) => sum + v[1], 0) / part.length - water;
      if (over < -0.4 || over > ROWS[2]) return [part];
      let pieces = [part];
      for (const axis of [0, 2]) {
        const along = part.map((v) => v[axis]);
        const last = Math.max(...along) - 0.05;
        for (let c = Math.floor(Math.min(...along) / PATCH + 1) * PATCH; c < last; c += PATCH)
          pieces = pieces.flatMap((piece) => split(piece, axis, c));
      }
      return pieces;
    });
    for (const part of parts) {
      const first = vertices.length;
      vertices.push(...part.map((v) => [...v]));
      for (let k = 1; k + 1 < part.length; k++) faces.push(first, first + k, first + k + 1);
    }
  }

  // Corners that no face uses any more are left behind.
  const used = new Map<number, number>();
  const index = faces.map((i) => {
    if (!used.has(i)) used.set(i, used.size);
    return used.get(i)!;
  });
  const data = new Float32Array(used.size * width);
  for (const [from, to] of used) {
    const v = [...vertices[from]];
    const over = v[1] - water;
    const wet = wetness(v[0] + origin[0], over, v[2] + origin[2]);
    const soaked = 1 - THREE.MathUtils.smoothstep(over, 0.08, 0.36);
    for (let k = 0; k < 3; k++)
      v[colourAt + k] *= 1 - wet * (1 - (DRYING[k] + (WET[k] - DRYING[k]) * soaked));
    data.set(v, to * width);
  }
  const out = new THREE.BufferGeometry();
  let offset = 0;
  ['position', ...names].forEach((name, k) => {
    const { itemSize } = layout[k];
    const array = new Float32Array(used.size * itemSize);
    for (let i = 0; i < used.size; i++)
      array.set(data.subarray(i * width + offset, i * width + offset + itemSize), i * itemSize);
    out.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
    offset += itemSize;
  });
  out.setIndex(index);
  out.name = source.name;
  Object.assign(out.userData, source.userData);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  source.dispose();
  return out;
}
