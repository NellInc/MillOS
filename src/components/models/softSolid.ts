import * as THREE from 'three';

/**
 * A rounded solid from a distance field: the shapes that boxes and lathes do
 * badly, such as a closed hand in a glove. `field` is negative inside, in
 * metres. Naive surface nets on a grid of `cell`, then one step onto the
 * surface, so a soft join between two capsules stays soft.
 */
export type Field = (x: number, y: number, z: number) => number;
type P3 = readonly [number, number, number];

export function softSolid(
  field: Field,
  min: P3,
  max: P3,
  cell: number,
  colour: (x: number, y: number, z: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / cell) + 1);
  const [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const values = new Float32Array(nx * ny * nz);
  // Four corners a side at a time: a block well clear of the surface is asked once.
  const block = 4;
  const clear = Math.sqrt(3) * (block / 2) * cell + cell;
  for (let k0 = 0; k0 < nz; k0 += block)
    for (let j0 = 0; j0 < ny; j0 += block)
      for (let i0 = 0; i0 < nx; i0 += block) {
        const [mi, mj, mk] = [i0 + 1.5, j0 + 1.5, k0 + 1.5];
        const middle = field(min[0] + mi * cell, min[1] + mj * cell, min[2] + mk * cell);
        const far = Math.abs(middle) > clear;
        for (let k = k0; k < Math.min(nz, k0 + block); k += 1)
          for (let j = j0; j < Math.min(ny, j0 + block); j += 1)
            for (let i = i0; i < Math.min(nx, i0 + block); i += 1)
              values[at(i, j, k)] = far
                ? middle
                : field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
      }

  const corner = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k += 1)
    for (let j = 0; j < ny - 1; j += 1)
      for (let i = 0; i < nx - 1; i += 1) {
        let inside = 0;
        for (let c = 0; c < 8; c += 1) {
          v[c] = values[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          if (v[c] < 0) inside += 1;
        }
        if (inside === 0 || inside === 8) continue;
        let x = 0;
        let y = 0;
        let z = 0;
        let crossings = 0;
        for (let c = 0; c < 8; c += 1)
          for (const step of [1, 2, 4]) {
            const d = c | step;
            if (d === c || v[c] < 0 === v[d] < 0) continue;
            const t = v[c] / (v[c] - v[d]);
            x += (c & 1) + (step === 1 ? t : 0);
            y += ((c >> 1) & 1) + (step === 2 ? t : 0);
            z += (c >> 2) + (step === 4 ? t : 0);
            crossings += 1;
          }
        corner[at(i, j, k)] = positions.length / 3;
        positions.push(
          min[0] + (i + x / crossings) * cell,
          min[1] + (j + y / crossings) * cell,
          min[2] + (k + z / crossings) * cell
        );
      }

  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k += 1)
    for (let j = 1; j < ny - 1; j += 1)
      for (let i = 1; i < nx - 1; i += 1) {
        const here = values[at(i, j, k)] < 0;
        if (here !== values[at(i + 1, j, k)] < 0)
          quad(
            corner[at(i, j - 1, k - 1)],
            corner[at(i, j, k - 1)],
            corner[at(i, j, k)],
            corner[at(i, j - 1, k)],
            !here
          );
        if (here !== values[at(i, j + 1, k)] < 0)
          quad(
            corner[at(i - 1, j, k - 1)],
            corner[at(i - 1, j, k)],
            corner[at(i, j, k)],
            corner[at(i, j, k - 1)],
            !here
          );
        if (here !== values[at(i, j, k + 1)] < 0)
          quad(
            corner[at(i - 1, j - 1, k)],
            corner[at(i, j - 1, k)],
            corner[at(i, j, k)],
            corner[at(i - 1, j, k)],
            !here
          );
      }

  const e = cell * 0.5;
  const normals = new Float32Array(positions.length);
  const colours = new Float32Array(positions.length);
  const slope = new THREE.Vector3();
  const paint = new THREE.Color();
  for (let p = 0; p < positions.length; p += 3) {
    let [x, y, z] = [positions[p], positions[p + 1], positions[p + 2]];
    slope
      .set(
        field(x + e, y, z) - field(x - e, y, z),
        field(x, y + e, z) - field(x, y - e, z),
        field(x, y, z + e) - field(x, y, z - e)
      )
      .normalize();
    const off = Math.max(-e, Math.min(e, field(x, y, z)));
    positions[p] = x -= slope.x * off;
    positions[p + 1] = y -= slope.y * off;
    positions[p + 2] = z -= slope.z * off;
    slope.toArray(normals, p);
    colour(x, y, z, paint);
    paint.toArray(colours, p);
  }
  const solid = new THREE.BufferGeometry();
  solid.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  solid.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  solid.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  solid.setIndex(index);
  solid.computeBoundingSphere();
  return solid;
}

/** Distance to a round bar from `a` to `b`, its radius going from `ra` to `rb`. */
export function capsule(a: P3, b: P3, ra: number, rb = ra): Field {
  // Asked some hundred thousand times a solid: plain numbers, no arrays and no hypot.
  const [ax, ay, az] = a;
  const dx = b[0] - ax;
  const dy = b[1] - ay;
  const dz = b[2] - az;
  const over = 1 / (dx * dx + dy * dy + dz * dz || 1e-9);
  const grow = rb - ra;
  return (x, y, z) => {
    let px = x - ax;
    let py = y - ay;
    let pz = z - az;
    let t = (px * dx + py * dy + pz * dz) * over;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    px -= dx * t;
    py -= dy * t;
    pz -= dz * t;
    return Math.sqrt(px * px + py * py + pz * pz) - ra - grow * t;
  };
}

/** One solid from several, the joins filled by about `k`. */
export function blend(k: number, ...fields: readonly Field[]): Field {
  const count = fields.length;
  return (x, y, z) => {
    let d = fields[0](x, y, z);
    for (let i = 1; i < count; i += 1) {
      const e = fields[i](x, y, z);
      const near = k - Math.abs(d - e);
      if (e < d) d = e;
      if (near > 0) d -= (near * near * 0.25) / k;
    }
    return d;
  };
}

/** The same shape across the middle, wound the right way round: a right hand from a left. */
export function mirrored(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const other = source.clone();
  for (const key of ['position', 'normal']) {
    const values = other.getAttribute(key);
    for (let i = 0; i < values.count; i += 1) values.setX(i, -values.getX(i));
  }
  const index = other.getIndex();
  if (index)
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
  other.computeBoundingSphere();
  return other;
}
