/**
 * TAKES THE LITTLE LAMPS OUT OF THE VILLAGE'S MERGED CRAFT (finStreets).
 *
 * Seventy bollards and small lanterns are drawn inside thirty merged meshes, each with
 * its glass in a second mesh and a painted disc on the ground. Their places are listed
 * in `LEFT_OUT_LAMPS`. Once the village is mounted, and before its first frame, each
 * piece of a mesh that stands wholly within a hand's reach of a listed place is left
 * out of a copy of that mesh, and the disc under it is emptied. A piece that also
 * reaches elsewhere (a planter, a wall) stays whole. The sources are never changed.
 */
import * as THREE from 'three';
import { LEFT_OUT_LAMPS } from '../../constants/villageStreets';
import { LAMP_POOL_MATERIAL } from '../exterior/ExteriorLighting';
import { LAMP_POSITIONS } from './InstancedVillageComponents';

/** The widest foot is a 0.52 m square stone: its corners lie 0.368 m out. */
const REACH = 0.38;
/** A disc lies under its lamp, or up to this far to one side of it. */
const DISC = 1.25;
const EMPTY = new THREE.BufferGeometry();
EMPTY.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
/** What each source became, by where it stands: one source can be drawn in two places. */
const cleared = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();

/** Which listed lamp, if any, a village point stands at. */
export function leftOutLampAt(x: number, z: number, reach?: number): number {
  for (let i = 0; i < LEFT_OUT_LAMPS.length; i++) {
    const [lx, lz, own = REACH] = LEFT_OUT_LAMPS[i];
    const r = reach ?? own;
    if (Math.abs(x - lx) < r && Math.abs(z - lz) < r && Math.hypot(x - lx, z - lz) < r) return i;
  }
  return -1;
}

/** A tall post keeps its light on the ground, however near a little lamp stood. */
export const keepsItsPool = (x: number, z: number) =>
  LAMP_POSITIONS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.05);

/** The same mesh without the pieces that stand at a listed lamp, or itself if it has none. */
export function withoutLamps(
  source: THREE.BufferGeometry,
  toVillage: THREE.Matrix4
): THREE.BufferGeometry {
  const where = toVillage.elements.map((e) => e.toFixed(3)).join();
  const copies = cleared.get(source) ?? new Map<string, THREE.BufferGeometry>();
  cleared.set(source, copies);
  const known = copies.get(where);
  if (known) return known;
  const position = source.getAttribute('position');
  const count = position.count;
  const p = new THREE.Vector3();
  // Vertices that stand at a lamp; vertices at one place are one vertex.
  const at = new Int16Array(count).fill(-1);
  let any = false;
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(toVillage);
    at[i] = leftOutLampAt(p.x, p.z);
    if (at[i] >= 0) any = true;
  }
  const keep = (result: THREE.BufferGeometry) => {
    copies.set(where, result);
    return result;
  };
  if (!any) return keep(source);
  const index = source.index;
  const corners = index?.count ?? count;
  const corner = (i: number) => (index ? index.getX(i) : i);
  const places = new Map<string, number>();
  const parent: number[] = [];
  const tied: boolean[] = [];
  const root = (i: number) => {
    let r = i;
    while (parent[r] !== r) r = parent[r] = parent[parent[r]];
    return r;
  };
  const place = (v: number) => {
    const key = `${Math.round(position.getX(v) * 2000)},${Math.round(position.getY(v) * 2000)},${Math.round(position.getZ(v) * 2000)}`;
    let id = places.get(key);
    if (id === undefined) {
      id = parent.length;
      places.set(key, id);
      parent.push(id);
      tied.push(false);
    }
    return id;
  };
  for (let i = 0; i < corners; i += 3) {
    const inside = [corner(i), corner(i + 1), corner(i + 2)].filter((v) => at[v] >= 0);
    if (!inside.length) continue;
    const first = root(place(inside[0]));
    for (const v of inside.slice(1)) {
      const other = root(place(v));
      if (other === first) continue;
      parent[other] = first;
      tied[first] ||= tied[other];
    }
    // One corner stands elsewhere: this piece is more than a lamp.
    if (inside.length < 3) tied[first] = true;
  }
  const kept: number[] = [];
  for (let i = 0; i < corners; i += 3) {
    const v = [corner(i), corner(i + 1), corner(i + 2)];
    if (v.every((c) => at[c] >= 0) && !tied[root(place(v[0]))]) continue;
    kept.push(...v);
  }
  if (kept.length === corners) return keep(source);
  if (!kept.length) return keep(EMPTY);
  // The copy shares every attribute; only its list of triangles is new.
  const result = new THREE.BufferGeometry();
  result.name = source.name;
  for (const name of Object.keys(source.attributes))
    result.setAttribute(name, source.getAttribute(name));
  result.setIndex(kept);
  Object.assign(result.userData, source.userData);
  result.boundingBox = source.boundingBox?.clone() ?? null;
  result.boundingSphere = source.boundingSphere?.clone() ?? null;
  return keep(result);
}

/** Leaves the listed lamps out of everything drawn under the village's group. */
export function clearStreetLamps(village: THREE.Object3D) {
  village.updateWorldMatrix(true, true);
  const home = village.matrixWorld.clone().invert();
  const toVillage = new THREE.Matrix4();
  const box = new THREE.Box3();
  village.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || !mesh.geometry.getAttribute('position'))
      return;
    toVillage.multiplyMatrices(home, mesh.matrixWorld);
    if (mesh.material === LAMP_POOL_MATERIAL) {
      const [x, z] = [toVillage.elements[12], toVillage.elements[14]];
      if (keepsItsPool(x, z) || leftOutLampAt(x, z, DISC) < 0) return;
      mesh.geometry = EMPTY;
      mesh.visible = false;
      return;
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox!).applyMatrix4(toVillage);
    const near = LEFT_OUT_LAMPS.some(
      ([x, z, reach = REACH]) =>
        x > box.min.x - reach &&
        x < box.max.x + reach &&
        z > box.min.z - reach &&
        z < box.max.z + reach
    );
    if (near) mesh.geometry = withoutLamps(mesh.geometry, toVillage);
  });
}
