import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';

const enabled = visualTerm('staticIslands');
const islandTrees = new WeakMap<
  THREE.Mesh,
  (blocked: (bounds: THREE.Box3) => boolean) => boolean
>();
export function coveredBatch(mesh: THREE.Mesh, blocked: (bounds: THREE.Box3) => boolean) {
  return islandTrees.get(mesh)?.(blocked) ?? false;
}
const oriented = visualTerm('islandPlanes');
// Pull each world plane into batch space once per visited tree, rather than
// transforming eight corners per node. No inverse: nonuniform scales, shear
// and even collapsed axes are valid. Shadow and beauty supply separate planes.
const coefficients = new Float64Array(24);
function pullPlanes(frustum: THREE.Frustum, matrix: THREE.Matrix4) {
  const e = matrix.elements;
  for (let i = 0; i < 6; i++) {
    const plane = frustum.planes[i],
      { x, y, z } = plane.normal,
      j = i * 4;
    coefficients[j] = x * e[0] + y * e[1] + z * e[2];
    coefficients[j + 1] = x * e[4] + y * e[5] + z * e[6];
    coefficients[j + 2] = x * e[8] + y * e[9] + z * e[10];
    coefficients[j + 3] = x * e[12] + y * e[13] + z * e[14] + plane.constant;
  }
}
function overlaps(box: THREE.Box3) {
  const { min, max } = box;
  for (let j = 0; j < 24; j += 4) {
    const x = coefficients[j],
      y = coefficients[j + 1],
      z = coefficients[j + 2];
    if (
      x * (x < 0 ? min.x : max.x) +
        y * (y < 0 ? min.y : max.y) +
        z * (z < 0 ? min.z : max.z) +
        coefficients[j + 3] <
      -1e-6
    )
      return false;
  }
  return true;
}
const world = new THREE.Box3();
const extent = new THREE.Vector3();

// A station row or a ring of galleries can surround the eye without a single
// member in view. Partition the bounds only: retain index order, picking,
// shadow geometry and one GPU submission for all surviving members.
export function fitStaticIslands(mesh: THREE.Mesh, members: THREE.Box3[]) {
  const geometry = mesh.geometry;
  const instances = mesh as THREE.InstancedMesh;
  const version = instances.instanceMatrix?.version;
  const count = instances.count;
  const position = geometry.getAttribute('position');
  if (!members.length || !(position instanceof THREE.BufferAttribute)) return;
  const revision = position.version;
  const boxes: THREE.Box3[] = [];
  const skip: number[] = [];
  function partition(group: THREE.Box3[]) {
    const box = new THREE.Box3();
    for (const b of group) box.union(b);
    const index = boxes.push(box.expandByScalar(0.025)) - 1;
    box.getSize(extent);
    const axis =
      extent.x > extent.z ? (extent.x > extent.y ? 'x' : 'y') : extent.z > extent.y ? 'z' : 'y';
    if (group.length > 1 && extent[axis] > 2) {
      group.sort((a, b) => a.min[axis] + a.max[axis] - b.min[axis] - b.max[axis]);
      const middle = group.length >>> 1;
      partition(group.slice(0, middle));
      partition(group.slice(middle));
      skip[index] = boxes.length;
    } else skip[index] = 0;
  }
  partition(members);
  // Reuse the partition for colour-only occlusion. A visible leaf
  // cancels rejection even if every other branch lies behind masonry.
  islandTrees.set(mesh, (blocked) => {
    if (
      mesh.geometry !== geometry ||
      position !== geometry.getAttribute('position') ||
      position.version !== revision ||
      instances.instanceMatrix?.version !== version ||
      instances.count !== count ||
      instances.morphTexture
    )
      return false;
    for (let i = 0; i < boxes.length; ) {
      if (blocked(world.copy(boxes[i]).applyMatrix4(mesh.matrixWorld))) i = skip[i] || i + 1;
      else if (!skip[i]) return false;
      else i++;
    }
    return true;
  });
  let lastLeaf = -1;
  const original = mesh.intersectsFrustum;
  mesh.intersectsFrustum = function (frustum) {
    if (!original.call(this, frustum)) return false;
    const m = this.material;
    if (
      enabled.value <= 0 ||
      !(frustum instanceof THREE.Frustum) ||
      this.geometry !== geometry ||
      position !== geometry.getAttribute('position') ||
      position.version !== revision ||
      instances.instanceMatrix?.version !== version ||
      instances.count !== count ||
      Array.isArray(m) ||
      ('displacementMap' in m && m.displacementMap) ||
      this.customDepthMaterial ||
      this.customDistanceMaterial
    )
      return true;
    if (oriented.value > 0) {
      pullPlanes(frustum, this.matrixWorld);
      // The last visible leaf is a hint, never a cached visibility verdict.
      if (lastLeaf >= 0 && overlaps(boxes[lastLeaf])) return true;
      for (let i = 0; i < boxes.length; ) {
        if (!overlaps(boxes[i])) i = skip[i] || i + 1;
        else if (skip[i]) i++;
        else {
          lastLeaf = i;
          return true;
        }
      }
      return false;
    }
    for (let i = 0; i < boxes.length; ) {
      if (frustum.intersectsBox(world.copy(boxes[i]).applyMatrix4(this.matrixWorld))) {
        if (!skip[i]) return true;
        i++;
      } else i = skip[i] || i + 1;
    }
    return false;
  };
}

const holdMatrices = visualTerm('staticBatchMatrices');

// Three propagates force from the scene even when a batch's world transform
// hasn't changed. Only hold the batcher's own baked, childless outputs.
// Every original animation, attachment and custom updater keeps its traversal.
export function holdBatchMatrices(root: THREE.Group) {
  const stock = THREE.Object3D.prototype.updateMatrixWorld;
  if (root.updateMatrixWorld !== stock || Object.hasOwn(root, 'updateMatrixWorld')) return;
  const parentWorld = new THREE.Matrix4();
  let settled = false;
  const update = function (this: THREE.Group, force = false) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (force || this.matrixWorldNeedsUpdate) {
      if (this.matrixWorldAutoUpdate) {
        if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
        else this.matrixWorld.copy(this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    const moved = !settled || !parentWorld.equals(this.matrixWorld);
    if (moved) parentWorld.copy(this.matrixWorld);
    settled = true;
    const hold = !moved && holdMatrices.value > 0;
    for (const child of this.children) {
      if (
        hold &&
        !child.matrixAutoUpdate &&
        !child.matrixWorldNeedsUpdate &&
        child.userData.staticBatch === true &&
        child.children.length === 0 &&
        child.updateMatrixWorld === stock
      )
        continue;
      child.updateMatrixWorld(force || moved);
    }
  };
  root.updateMatrixWorld = update;
  return () => {
    if (root.updateMatrixWorld === update) Reflect.deleteProperty(root, 'updateMatrixWorld');
  };
}
