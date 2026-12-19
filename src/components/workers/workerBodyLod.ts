import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const WORKER_BODY_LOD = {
  farDistance: 80,
  nearDistance: 70,
  sampleEveryFrames: 12,
} as const;

// Only generated, immutable distant geometry is shared. A person always
// owns their own rig, expression surfaces, materials and bind matrices.
const bodies = new Map<THREE.BufferGeometry, number>();

function sameStream(a: THREE.BufferAttribute | null, b: THREE.BufferAttribute | null) {
  if (!a || !b) return a === b;
  if (
    a.itemSize !== b.itemSize ||
    a.normalized !== b.normalized ||
    a.gpuType !== b.gpuType ||
    a.array.constructor !== b.array.constructor ||
    a.array.byteLength !== b.array.byteLength
  )
    return false;
  const left = new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength);
  const right = new Uint8Array(b.array.buffer, b.array.byteOffset, b.array.byteLength);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  return true;
}

// People in different uniforms can share every input except baked albedo.
// Keys are the actual shared position buffers, never a garment or role id.
const channels = ['position', 'normal', 'skinIndex', 'skinWeight'] as const;
const owners = new WeakMap<THREE.BufferAttribute, number>();
function retainBody(mesh: THREE.SkinnedMesh) {
  const source = mesh.geometry;
  let shape: THREE.BufferGeometry | undefined;
  for (const [geometry, count] of bodies) {
    if (shape && shape.attributes.position !== geometry.attributes.position) continue;
    if (!shape) {
      if (
        source.attributes.position.count !== geometry.attributes.position.count ||
        !sameStream(source.index, geometry.index) ||
        !channels.every((key) =>
          sameStream(
            source.attributes[key] as THREE.BufferAttribute,
            geometry.attributes[key] as THREE.BufferAttribute
          )
        )
      )
        continue;
      shape = geometry;
    }
    if (
      !sameStream(
        source.attributes.color as THREE.BufferAttribute,
        geometry.attributes.color as THREE.BufferAttribute
      )
    )
      continue;
    bodies.set(geometry, count + 1);
    mesh.geometry = geometry;
    source.dispose();
    return;
  }
  if (shape) {
    for (const key of channels) source.setAttribute(key, shape.attributes[key]);
    source.setIndex(shape.index);
  }
  const position = source.attributes.position as THREE.BufferAttribute;
  owners.set(position, (owners.get(position) ?? 0) + 1);
  bodies.set(source, 1);
}

function releaseBody(geometry: THREE.BufferGeometry) {
  const count = bodies.get(geometry) ?? 0;
  if (count > 1) {
    bodies.set(geometry, count - 1);
    return;
  }
  bodies.delete(geometry);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const users = owners.get(position) ?? 0;
  // Three deletes every bound attribute on geometry.dispose. Detach only
  // borrowed streams so another coat's VAO keeps its live buffers.
  if (users > 1) {
    owners.set(position, users - 1);
    for (const key of channels) geometry.deleteAttribute(key);
    geometry.setIndex(null);
  } else owners.delete(position);
  geometry.dispose();
}

/**
 * Preserve the authored skin and every vertex at distance, combining opaque
 * body regions into vertex-coloured draws. Close views keep their individual
 * physical finishes. Feet remain separate because they do not cast shadows.
 * Working if distant people retain poses/role colours with at most two body
 * draws, and returning close restores all original materials and fittings.
 */
export function createWorkerBodyLod(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const sources: THREE.SkinnedMesh[] = [];
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (
      mesh.isSkinnedMesh &&
      mesh.visible &&
      !Array.isArray(mesh.material) &&
      mesh.material.visible
    )
      sources.push(mesh);
  });
  const anchor = sources[0];
  if (!anchor || sources.length < 3) return null;
  const compatible = sources.every((mesh) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    return (
      material.isMeshStandardMaterial &&
      !material.transparent &&
      material.opacity === 1 &&
      !material.map &&
      !material.emissiveMap &&
      material.emissive.equals(new THREE.Color(0)) &&
      material.side === (anchor.material as THREE.Material).side &&
      mesh.skeleton === anchor.skeleton &&
      mesh.bindMode === anchor.bindMode &&
      mesh.bindMatrix.equals(anchor.bindMatrix) &&
      mesh.bindMatrixInverse.equals(anchor.bindMatrixInverse) &&
      mesh.matrixWorld.equals(anchor.matrixWorld) &&
      Object.keys(mesh.geometry.morphAttributes).length === 0 &&
      ['position', 'normal', 'skinIndex', 'skinWeight'].every((key) =>
        mesh.geometry.hasAttribute(key)
      )
    );
  });
  // An unfamiliar export keeps the complete near renderer instead of guessing
  // skin correspondence, baking world transforms or losing mapped colours.
  if (!compatible) return null;
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    side: (anchor.material as THREE.Material).side,
    roughness: 0.75,
    metalness: 0,
    envMapIntensity: 1,
  });
  material.name = 'worker-distant-workwear';
  const meshes: THREE.SkinnedMesh[] = [];
  for (const castShadow of [true, false]) {
    const parts = sources.filter((mesh) => mesh.castShadow === castShadow);
    if (!parts.length) continue;
    const geometries = parts.map((mesh) => {
      const geometry = new THREE.BufferGeometry();
      for (const key of ['position', 'normal', 'skinIndex', 'skinWeight']) {
        const attribute = mesh.geometry.getAttribute(key);
        // mergeGeometries reads synchronously and owns the resulting arrays.
        // Cloning each interleaved channel first copies the entire skin four
        // times. Borrow its data through a private view only when the source
        // omits gpuType. Never write upload metadata back to a shared GLB.
        if ((attribute as THREE.BufferAttribute).gpuType != null) {
          geometry.setAttribute(key, attribute);
        } else {
          const view =
            attribute instanceof THREE.InterleavedBufferAttribute
              ? new THREE.InterleavedBufferAttribute(
                  attribute.data,
                  attribute.itemSize,
                  attribute.offset,
                  attribute.normalized
                )
              : new THREE.BufferAttribute(
                  attribute.array,
                  attribute.itemSize,
                  attribute.normalized
                );
          geometry.setAttribute(key, Object.assign(view, { gpuType: THREE.FloatType }));
        }
      }
      if (mesh.geometry.index) geometry.setIndex(mesh.geometry.index);
      const colour = (mesh.material as THREE.MeshStandardMaterial).color;
      const sourceColours = (mesh.material as THREE.MeshStandardMaterial).vertexColors
        ? mesh.geometry.getAttribute('color')
        : undefined;
      const count = mesh.geometry.getAttribute('position').count;
      const colours = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colours[i * 3] = colour.r * (sourceColours?.getX(i) ?? 1);
        colours[i * 3 + 1] = colour.g * (sourceColours?.getY(i) ?? 1);
        colours[i * 3 + 2] = colour.b * (sourceColours?.getZ(i) ?? 1);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      return geometry;
    });
    const geometry = mergeGeometries(geometries, false);
    geometries.forEach((part) => part.dispose());
    if (!geometry) {
      meshes.forEach((mesh) => mesh.geometry.dispose());
      material.dispose();
      return null;
    }
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = castShadow ? 'worker-distant-body' : 'worker-distant-feet';
    mesh.position.copy(anchor.position);
    mesh.quaternion.copy(anchor.quaternion);
    mesh.scale.copy(anchor.scale);
    mesh.bindMode = anchor.bindMode;
    // An explicit bind matrix prevents bind() recalculating inverses on the
    // skeleton shared with the near meshes and this person's animation rig.
    mesh.bind(anchor.skeleton, anchor.bindMatrix);
    mesh.bindMatrixInverse.copy(anchor.bindMatrixInverse);
    mesh.boundingSphere = anchor.boundingSphere?.clone() ?? null;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = anchor.receiveShadow;
    mesh.visible = false;
    meshes.push(mesh);
  }
  for (const mesh of meshes) anchor.parent?.add(mesh);
  let retained = false;
  let disposed = false;
  let distant = false;
  let frame = 0;
  const position = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  return {
    sources,
    meshes,
    update(camera: THREE.Camera, measuredDistanceSq?: number) {
      // Reuse the face sample on this very frame. After a camera cut the
      // distant batch has no eye UVs and must never appear under a near face.
      let distanceSq = measuredDistanceSq;
      if (distanceSq === undefined) {
        if (frame++ % WORKER_BODY_LOD.sampleEveryFrames !== 0) return;
        model.getWorldPosition(position);
        camera.getWorldPosition(cameraPosition);
        distanceSq = position.distanceToSquared(cameraPosition);
      }
      const zoom = (camera as THREE.PerspectiveCamera).zoom;
      const reach =
        (distant ? WORKER_BODY_LOD.nearDistance : WORKER_BODY_LOD.farDistance) *
        (Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
      const next = distanceSq > reach * reach;
      if (disposed || next === distant) return;
      // Wait until first use: abandoned React preparations own no pool entries.
      if (next && !retained) {
        meshes.forEach(retainBody);
        retained = true;
      }
      distant = next;
      sources.forEach((mesh) => {
        mesh.visible = !distant;
      });
      meshes.forEach((mesh) => {
        mesh.visible = distant;
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      meshes.forEach((mesh) => {
        mesh.removeFromParent();
        releaseBody(mesh.geometry);
      });
      material.dispose();
    },
  };
}
