import * as THREE from 'three';

/** A box in metres: the least and the greatest corner. */
export type CutBox = readonly [min: readonly number[], max: readonly number[]];
/** A corner as shares of the triangle's three. */
type Corner = readonly [a: number, b: number, c: number];

/**
 * Take everything inside some boxes out of a model, so that a real opening is left
 * where a door was painted on. Triangles that cross a box's side are cut there, and
 * their colour, picture and normal run on as before. `place` carries the model into
 * the boxes' frame. A model that no box touches is given back as it is.
 */
export function cutOpening(
  source: THREE.BufferGeometry,
  boxes: readonly CutBox[],
  place?: THREE.Matrix4
): THREE.BufferGeometry {
  let model = source;
  for (const box of boxes) {
    const cut = cutBox(model, box, place);
    if (model !== source && cut !== model) model.dispose();
    model = cut;
  }
  return model;
}

function cutBox(source: THREE.BufferGeometry, [min, max]: CutBox, place?: THREE.Matrix4) {
  const { position } = source.attributes;
  const index = source.index;
  const corners = index?.count ?? position.count;
  const at = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const kept: number[] = [];
  /** New corners: the triangle's three, and the shares of each. */
  const fresh: { from: readonly number[]; share: Corner }[] = [];
  let cut = false;
  for (let i = 0; i < corners; i += 3) {
    const from = [0, 1, 2].map((k) => index?.getX(i + k) ?? i + k);
    from.forEach((vertex, k) => {
      at[k].fromBufferAttribute(position, vertex);
      if (place) at[k].applyMatrix4(place);
    });
    const value = (corner: Corner, axis: number) =>
      corner[0] * at[0].getComponent(axis) +
      corner[1] * at[1].getComponent(axis) +
      corner[2] * at[2].getComponent(axis);
    let inside: Corner[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const outside: Corner[][] = [];
    for (let side = 0; side < 6 && inside.length; side += 1) {
      const axis = side >> 1;
      const beyond = (corner: Corner) =>
        side % 2 ? value(corner, axis) - max[axis] : min[axis] - value(corner, axis);
      const [stays, goes] = [[] as Corner[], [] as Corner[]];
      inside.forEach((corner, k) => {
        const next = inside[(k + 1) % inside.length];
        const [d, e] = [beyond(corner), beyond(next)];
        if (d >= 0) stays.push(corner);
        if (d <= 0) goes.push(corner);
        if (d * e < 0) {
          const t = d / (d - e);
          const mid = corner.map((c, n) => c + (next[n] - c) * t) as unknown as Corner;
          stays.push(mid);
          goes.push(mid);
        }
      });
      if (stays.length > 2) outside.push(stays);
      inside = goes.length > 2 ? goes : [];
    }
    if (!inside.length) {
      kept.push(...from);
      continue;
    }
    cut = true;
    for (const piece of outside) {
      const vertex = piece.map((share) => {
        const whole = share.indexOf(1);
        if (whole >= 0) return from[whole];
        fresh.push({ from, share });
        return position.count + fresh.length - 1;
      });
      for (let k = 2; k < vertex.length; k += 1) kept.push(vertex[0], vertex[k - 1], vertex[k]);
    }
  }
  if (!cut) return source;

  const result = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const old = attribute as THREE.BufferAttribute;
    const { itemSize, count } = old;
    // Interleaved or packed channels come out as plain floats; the values are the same.
    const values = new Float32Array((count + fresh.length) * itemSize);
    for (let v = 0; v < count; v += 1)
      for (let k = 0; k < itemSize; k += 1) values[v * itemSize + k] = old.getComponent(v, k);
    fresh.forEach(({ from, share }, n) => {
      for (let k = 0; k < itemSize; k += 1)
        values[(count + n) * itemSize + k] = share.reduce(
          (sum, part, c) => sum + part * values[from[c] * itemSize + k],
          0
        );
    });
    result.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  }
  result.setIndex(kept);
  result.name = source.name;
  result.userData = source.userData;
  const shaped = index ? result : result.toNonIndexed();
  if (shaped !== result) {
    result.dispose();
    shaped.name = source.name;
    shaped.userData = source.userData;
  }
  shaped.computeBoundingBox();
  shaped.computeBoundingSphere();
  return shaped;
}
