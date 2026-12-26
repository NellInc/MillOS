/**
 * Several stiff things that move, in one draw (ART E8boat), as the lock's own gates are:
 * each keeps its corners at rest, and only one that has moved is written again.
 */
import * as THREE from 'three';

export interface RigidSet {
  geometry: THREE.BufferGeometry;
  /** Put thing `i` at `matrix`. It may stretch along one axis, as a rope does. */
  place(i: number, matrix: THREE.Matrix4): void;
  /** Tell the card, once all have been placed. */
  done(): void;
}

/** Takes over `pieces`: position, normal and colour of each, joined and then thrown away. */
export function createRigidSet(pieces: readonly THREE.BufferGeometry[], box: THREE.Box3): RigidSet {
  const flat = pieces.map((piece) => {
    const g = piece.index ? piece.toNonIndexed() : piece;
    if (g !== piece) piece.dispose();
    return g;
  });
  const total = flat.reduce((sum, g) => sum + g.getAttribute('position').count, 0);
  const position = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
  const color = new Float32Array(total * 3);
  let first = 0;
  const things = flat.map((g) => {
    const thing = {
      first,
      p: new Float32Array(g.getAttribute('position').array),
      n: new Float32Array(g.getAttribute('normal').array),
      last: new Float32Array(16).fill(NaN),
    };
    color.set(g.getAttribute('color').array as Float32Array, first * 3);
    first += thing.p.length / 3;
    g.dispose();
    return thing;
  });
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(total * 2), 2));
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  let moved = false;
  return {
    geometry,
    place(i, matrix) {
      const { first: start, p, n, last } = things[i];
      const m = matrix.elements;
      let same = true;
      for (let k = 0; k < 16; k++)
        if (Math.abs(last[k] - m[k]) > 1e-6 || last[k] !== last[k]) same = false;
      if (same) return;
      last.set(m);
      moved = true;
      const to = position.array as Float32Array;
      const nor = normal.array as Float32Array;
      for (let k = 0, a = start * 3; k < p.length; k += 3, a += 3) {
        const [x, y, z] = [p[k], p[k + 1], p[k + 2]];
        to[a] = m[0] * x + m[4] * y + m[8] * z + m[12];
        to[a + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        to[a + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        const [u, v, w] = [n[k], n[k + 1], n[k + 2]];
        const nx = m[0] * u + m[4] * v + m[8] * w;
        const ny = m[1] * u + m[5] * v + m[9] * w;
        const nz = m[2] * u + m[6] * v + m[10] * w;
        const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nor[a] = nx / long;
        nor[a + 1] = ny / long;
        nor[a + 2] = nz / long;
      }
    },
    done() {
      if (!moved) return;
      moved = false;
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}
