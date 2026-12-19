import * as THREE from 'three';

// The merged gallery/roller hardware has thousands of triangles strung
// across a hall. A sightline is only 2.2 m. Index short contiguous runs once,
// reusing three's own triangle test in the original (unscaled) coordinates.
function shortSegmentTest() {
  const cache = new WeakMap<
    THREE.BufferGeometry,
    {
      pos: THREE.BufferAttribute;
      index: THREE.BufferAttribute | null;
      version: number;
      indexVersion: number;
      bounds: Float64Array;
    }
  >();
  const step = 48 * 3;
  const box = new THREE.Box3(),
    span = new THREE.Box3();
  const inv = new THREE.Matrix4();
  const local = new THREE.Ray();
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  const hit = new THREE.Vector3();

  return (mesh: THREE.Mesh, ray: THREE.Raycaster) => {
    if (mesh.raycast !== THREE.Mesh.prototype.raycast || Array.isArray(mesh.material))
      return undefined;
    const geo = mesh.geometry,
      pos = geo.attributes.position,
      index = geo.index;
    if (
      !(pos instanceof THREE.BufferAttribute) ||
      geo.morphAttributes.position ||
      pos.usage !== THREE.StaticDrawUsage ||
      geo.drawRange.start !== 0 ||
      geo.drawRange.count !== Infinity
    )
      return undefined;
    const count = index?.count ?? pos.count;
    if (count < step * 2) return undefined;
    let entry = cache.get(geo);
    if (
      !entry ||
      entry.pos !== pos ||
      entry.index !== index ||
      entry.version !== pos.version ||
      entry.indexVersion !== (index?.version ?? 0)
    ) {
      const bounds = new Float64Array(Math.ceil(count / step) * 6);
      for (let i = 0, k = 0; i < count; i += step, k += 6) {
        box.makeEmpty();
        const end = Math.min(count, i + step);
        for (let j = i; j < end; j++)
          box.expandByPoint(a.fromBufferAttribute(pos, index ? index.getX(j) : j));
        box.min.toArray(bounds, k);
        box.max.toArray(bounds, k + 3);
      }
      entry = { pos, index, version: pos.version, indexVersion: index?.version ?? 0, bounds };
      cache.set(geo, entry);
    }
    inv.copy(mesh.matrixWorld).invert();
    local.origin.copy(ray.ray.origin).applyMatrix4(inv);
    ray.ray.at(ray.far, b).applyMatrix4(inv);
    span.set(local.origin, local.origin).expandByPoint(b);
    local.direction.subVectors(b, local.origin);
    const lengthSq = local.direction.lengthSq();
    local.direction.normalize();
    const side = mesh.material.side;
    for (let i = 0, k = 0; i < count; i += step, k += 6) {
      box.min.fromArray(entry.bounds, k);
      box.max.fromArray(entry.bounds, k + 3);
      if (!span.intersectsBox(box) || !local.intersectsBox(box)) continue;
      const end = Math.min(count, i + step);
      for (let j = i; j < end; j += 3) {
        a.fromBufferAttribute(pos, index ? index.getX(j) : j);
        b.fromBufferAttribute(pos, index ? index.getX(j + 1) : j + 1);
        c.fromBufferAttribute(pos, index ? index.getX(j + 2) : j + 2);
        const contact =
          side === THREE.BackSide
            ? local.intersectTriangle(c, b, a, true, hit)
            : local.intersectTriangle(a, b, c, side !== THREE.DoubleSide, hit);
        if (contact && hit.distanceToSquared(local.origin) <= lengthSq) return true;
      }
    }
    return false;
  };
}

// Only trace occlusion after the eye has hit the front of an actual glass
// face. No scene walks in orbit mode or looking anywhere else in the mill.
export function instrumentSight() {
  const narrow = shortSegmentTest();
  const ray = new THREE.Raycaster();
  const hits: THREE.Intersection[] = [];
  const world = new THREE.Sphere();
  let blocked = false;
  let glass: THREE.Mesh;
  function blocker(node: THREE.Object3D) {
    const mesh = node as THREE.Mesh;
    if (blocked || !mesh.isMesh || mesh === glass || !mesh.layers.test(ray.layers) || !mesh.raycast)
      return;
    const material = mesh.material;
    if (
      !Array.isArray(material) &&
      (!material.visible || !material.depthWrite || material.opacity === 0)
    )
      return;
    const sphere =
      (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh
        ? (mesh as THREE.InstancedMesh).boundingSphere
        : mesh.geometry.boundingSphere;
    if (
      sphere &&
      world.copy(sphere).applyMatrix4(mesh.matrixWorld).distanceToPoint(ray.ray.origin) > ray.far
    )
      return;
    const result = narrow(mesh, ray);
    if (result !== undefined) {
      blocked = result;
      return;
    }
    hits.length = 0;
    mesh.raycast(ray, hits);
    blocked = hits.length !== 0;
  }
  return (camera: THREE.Camera, scene: THREE.Scene, face: THREE.Mesh, reach = 2.2) => {
    if (!camera.layers.test(face.layers)) return false;
    let parent: THREE.Object3D | null = face;
    while (parent && parent.visible && parent !== scene) parent = parent.parent;
    if (parent !== scene || !scene.visible) return false;
    ray.layers.mask = camera.layers.mask;
    ray.camera = camera;
    camera.getWorldPosition(ray.ray.origin);
    camera.getWorldDirection(ray.ray.direction);
    ray.far = reach;
    hits.length = 0;
    face.raycast(ray, hits);
    if (!hits.length || hits[0].distance <= 0.002) return false;
    glass = face;
    ray.far = hits[0].distance - 0.002;
    blocked = false;
    scene.traverseVisible(blocker);
    return !blocked;
  };
}
