import * as THREE from 'three';
import { restPoints } from '../livelyQuadruped';

/**
 * Reads an animal's surface in its own metres and writes it back changed: horns
 * taken off, a coat smoothed (art entry G7). The points keep their number and
 * their order, so everything that knows the delivered surface still fits it.
 */
export interface Skin {
  points: THREE.Vector3[];
  normals: THREE.Vector3[];
  /** The first point at the same place: a coat's seam is one place, not two. */
  at: number[];
  /** Places next to each place. */
  near: Map<number, Set<number>>;
}

export function readSkin(model: THREE.Object3D, mesh: THREE.SkinnedMesh): Skin {
  const points = restPoints(model, mesh);
  const turn = new THREE.Matrix3().getNormalMatrix(fileToModel(model, mesh));
  const normals = points.map((_, v) =>
    new THREE.Vector3()
      .fromBufferAttribute(mesh.geometry.attributes.normal, v)
      .applyMatrix3(turn)
      .normalize()
  );
  const seen = new Map<string, number>();
  const at = points.map((p, v) => {
    const key = `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, v);
    return first ?? v;
  });
  const near = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    if (a === b) return;
    let own = near.get(a);
    if (!own) near.set(a, (own = new Set()));
    own.add(b);
  };
  const index = mesh.geometry.index!;
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => at[index.getX(t + n)]);
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      link(from, to);
      link(to, from);
    }
  }
  return { points, normals, at, near };
}

/** From the file's own measure to the standing animal's metres. */
export function fileToModel(model: THREE.Object3D, mesh: THREE.SkinnedMesh) {
  model.updateMatrixWorld(true);
  const { bones, boneInverses } = mesh.skeleton;
  return new THREE.Matrix4()
    .copy(model.matrixWorld)
    .invert()
    .multiply(mesh.matrixWorld)
    .multiply(mesh.bindMatrixInverse)
    .multiply(bones[0].matrixWorld)
    .multiply(boneInverses[0])
    .multiply(mesh.bindMatrix);
}

/** The skin's points and normals as they now stand, in a copy of the geometry. */
export function writeSkin(model: THREE.Object3D, mesh: THREE.SkinnedMesh, skin: Skin) {
  const back = fileToModel(model, mesh).invert();
  const turn = new THREE.Matrix3().getNormalMatrix(back);
  const geometry = mesh.geometry.clone();
  const count = skin.points.length;
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let v = 0; v < count; v += 1) {
    p.copy(skin.points[v])
      .applyMatrix4(back)
      .toArray(position, v * 3);
    p.copy(skin.normals[v])
      .applyMatrix3(turn)
      .normalize()
      .toArray(normal, v * 3);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return geometry;
}

/** Fresh normals where the surface has moved; everywhere else the delivered ones stay. */
export function mendNormals(skin: Skin, index: THREE.BufferAttribute, moved: ReadonlySet<number>) {
  const touched = new Set<number>();
  for (const v of moved) {
    touched.add(skin.at[v]);
    skin.near.get(skin.at[v])?.forEach((w) => touched.add(w));
  }
  const sum = new Map<number, THREE.Vector3>();
  const ab = new THREE.Vector3(),
    ac = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const own = [0, 1, 2].map((n) => skin.at[index.getX(t + n)]);
    if (!own.some((v) => touched.has(v))) continue;
    const [a, b, c] = own.map((v) => skin.points[v]);
    ab.subVectors(b, a).cross(ac.subVectors(c, a));
    for (const v of own) {
      const has = sum.get(v);
      if (has) has.add(ab);
      else sum.set(v, ab.clone());
    }
  }
  skin.normals.forEach((n, v) => {
    const own = touched.has(skin.at[v]) && sum.get(skin.at[v]);
    if (own && own.lengthSq() > 0) n.copy(own).normalize();
  });
}

/** Softer light over the chosen places: each takes some of its neighbours' slope. */
export function softenNormals(skin: Skin, on: (v: number) => number, rounds: number) {
  const heads = [...skin.near.keys()];
  for (let r = 0; r < rounds; r += 1) {
    const next = heads.map((v) => {
      const share = on(v);
      const own = skin.normals[v].clone();
      if (share <= 0) return own;
      const mean = new THREE.Vector3();
      for (const w of skin.near.get(v)!) mean.add(skin.normals[w]);
      return own.lerp(mean.normalize(), share).normalize();
    });
    heads.forEach((v, i) => skin.normals[v].copy(next[i]));
  }
  skin.at.forEach((first, v) => skin.normals[v].copy(skin.normals[first]));
}

/** What stands above a height is pressed down towards it: the crown of a polled head. */
export function lowerCrown(skin: Skin, from: number, left: number) {
  const moved = new Set<number>();
  skin.points.forEach((p, v) => {
    if (p.y <= from) return;
    p.y = from + (p.y - from) * left;
    moved.add(v);
  });
  return moved;
}

/** Each named patch of skin drawn down into the ring it grows from. */
export function sinkInto(skin: Skin, patch: ReadonlySet<number>, left: number) {
  const rest = new Set(patch);
  while (rest.size) {
    const [first] = rest;
    const part = new Set([first]);
    const ring: THREE.Vector3[] = [];
    for (const v of part)
      for (const w of skin.near.get(v) ?? [])
        if (patch.has(w)) part.add(w);
        else ring.push(skin.points[w]);
    for (const v of part) rest.delete(v);
    if (!ring.length) continue;
    const base = new THREE.Vector3();
    for (const p of ring) base.addScaledVector(p, 1 / ring.length);
    const goal = new Map([...part].map((v) => [v, base.clone().lerp(skin.points[v], left)]));
    skin.at.forEach((first, v) => {
      const to = goal.get(first);
      if (to) skin.points[v].copy(to);
    });
  }
}
