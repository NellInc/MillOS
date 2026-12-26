import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import type { FarmAnimal, FarmKind } from '../../simulation/farmDay';

/**
 * The dark under a lying animal. A body flat on the grass lets no sky in under
 * its edge, by day or night; without that dark it seems to hover, because the
 * sun's own shadow starts a hand's breadth away from what throws it. One draw
 * for the whole farm, and none while everybody is on their feet.
 */

/** Half the width and length of the patch, and how far behind the animal's middle it lies. */
const PATCH: Partial<Record<FarmKind, readonly [number, number, number]>> = {
  cow: [0.6, 1.12, 0.17],
  sheep: [0.5, 0.74, 0.1],
  pig: [0.48, 0.72, 0.08],
};
const PLACES = 16;

/** A round patch, dark in the middle and gone at the rim, in the ground's own plane. */
function patch() {
  const rings = [
    [0, 0.7],
    [0.5, 0.66],
    [0.72, 0.36],
    [0.87, 0.1],
    [1, 0],
  ] as const;
  const around = 20;
  const position: number[] = [],
    normal: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  rings.forEach(([r, dark], ring) => {
    for (let n = 0; n < around; n += 1) {
      const turn = (n / around) * Math.PI * 2;
      position.push(Math.sin(turn) * r, 0, Math.cos(turn) * r);
      normal.push(0, 1, 0);
      colour.push(1, 1, 1, dark);
      if (ring === 0) continue;
      const [a, b] = [ring * around + n, ring * around + ((n + 1) % around)];
      index.push(a - around, a, b, a - around, b, b - around);
    }
  });
  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  return geometry;
}

export function createRestingShade() {
  const geometry = patch();
  const material = new THREE.MeshBasicMaterial({
    name: 'farm-resting-shade',
    color: '#070a05',
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, PLACES);
  mesh.name = 'farm-resting-shade';
  mesh.count = 0;
  mesh.visible = false;
  // Its places move all over the farm; it is cheaper to draw than to keep a bound for.
  mesh.frustumCulled = false;
  const at = new THREE.Vector3(),
    size = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    matrix = new THREE.Matrix4(),
    up = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    /** Start again; then `add` every animal; then `done`. */
    clear() {
      mesh.count = 0;
    },
    add(a: FarmAnimal) {
      const own = PATCH[a.kind];
      // It spreads as the body comes down on it, so it is never seen to arrive.
      const down = THREE.MathUtils.smoothstep(a.down, 0.25, 1);
      if (!own || a.hidden || down <= 0 || mesh.count >= PLACES) return;
      const [wide, long, back] = own;
      at.set(
        a.x - Math.sin(a.yaw) * back,
        EXTERIOR_LAYERS.groundOverlay,
        a.z - Math.cos(a.yaw) * back
      );
      size.set(wide * a.scale * down, 1, long * a.scale * down);
      mesh.setMatrixAt(mesh.count, matrix.compose(at, turn.setFromAxisAngle(up, a.yaw), size));
      mesh.count += 1;
    },
    done() {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
    },
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
