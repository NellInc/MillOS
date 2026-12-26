import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DISTANCE_LOD } from './DistanceLod';

// Bound the entire crown, including variation in scale and wind. The proxy
// uses the dome cage centred at y=5.7, with radii 2.75, 2.25, 2.75.
export function clusterGroves(matrices: readonly THREE.Matrix4[]) {
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of matrices) {
    const key = Math.floor(m.elements[12] / 10) + '/' + Math.floor(m.elements[14] / 10);
    const group = cells.get(key);
    if (group) group.push(m);
    else cells.set(key, [m]);
  }
  const scale = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const crown = new THREE.Box3();
  return Array.from(cells.values(), (trees) => {
    const bounds = new THREE.Box3();
    for (const m of trees) {
      scale.setFromMatrixScale(m);
      centre.setFromMatrixPosition(m);
      centre.y += scale.y * 5.6;
      scale.multiply(new THREE.Vector3(5.3, 4.6, 5.3));
      bounds.union(crown.setFromCenterAndSize(centre, scale));
    }
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    bounds.getSize(scale);
    scale.divide(new THREE.Vector3(5.5, 4.5, 5.5));
    const proxy = new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z);
    proxy.setPosition(sphere.center.x, sphere.center.y - 5.7 * scale.y, sphere.center.z);
    return { trees, sphere, proxy, collapsed: false };
  });
}

export function simplifyGrove(wasCollapsed: boolean, nearest: number, pixels: number) {
  return wasCollapsed ? nearest > 125 && pixels < 78 : nearest > 145 && pixels < 64;
}

// One traversal per grove, one shared exclusion list for all species and
// trunk batches. Retain independent shadow casters for off-camera foliage.
export function useGroveLod(matrices: readonly THREE.Matrix4[], enabled: boolean) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const groups = useMemo(() => (enabled ? clusterGroves(matrices) : []), [matrices, enabled]);
  const mask = useMemo(
    () => ({
      hidden: new Set<THREE.Matrix4>(),
      revision: 0,
      groups,
      eye: new THREE.Vector3(),
      initialized: false,
    }),
    [groups]
  );
  useFrame(({ camera, size, gl }) => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.updateWorldMatrix(true, false);
    mesh.worldToLocal(camera.getWorldPosition(mask.eye));
    const focal = size.height * gl.getPixelRatio() * camera.projectionMatrix.elements[5];
    let changed = !mask.initialized;
    for (const cell of mask.groups) {
      const nearest = mask.eye.distanceTo(cell.sphere.center) - cell.sphere.radius;
      const next =
        DISTANCE_LOD.enabled &&
        camera.type === 'PerspectiveCamera' &&
        simplifyGrove(cell.collapsed, nearest, (focal * cell.sphere.radius) / Math.max(1, nearest));
      if (next === cell.collapsed) continue;
      cell.collapsed = next;
      changed = true;
      for (const m of cell.trees) {
        if (next) mask.hidden.add(m);
        else mask.hidden.delete(m);
      }
    }
    if (!changed) return;
    mask.initialized = true;
    mask.revision++;
    let count = 0;
    for (const cell of mask.groups) if (cell.collapsed) mesh.setMatrixAt(count++, cell.proxy);
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
  return { ref, mask: enabled ? mask : undefined, capacity: groups.length };
}
