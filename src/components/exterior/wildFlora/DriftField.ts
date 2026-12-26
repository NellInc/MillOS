/**
 * Draws one kind of wild plant, or the bank stones: a near mesh and a far one,
 * each holding only what stands in front of the camera and within reach. The
 * lists are written again when the camera has moved a step or turned. The last
 * metres of the reach shrink a plant into the turf, so none pops.
 */
import * as THREE from 'three';
import { inPlanView, type PlanView } from '../../scenery/valleyTrees/ValleyForest';
import type { WildPlacement } from './drifts';

export interface DriftReach {
  /** Metres to which the full plant is drawn, and the light one. */
  readonly near: number;
  readonly far: number;
}

const _turn = new THREE.Quaternion();
const _tip = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _at = new THREE.Vector3();
const _size = new THREE.Vector3();
const _matrix = new THREE.Matrix4();

export class DriftField {
  readonly near: THREE.InstancedMesh;
  readonly far: THREE.InstancedMesh;
  private readonly matrices: Float32Array;
  private readonly places: readonly WildPlacement[];

  constructor(
    name: string,
    near: THREE.BufferGeometry,
    far: THREE.BufferGeometry,
    material: THREE.Material,
    places: readonly WildPlacement[],
    casts: boolean
  ) {
    this.places = places;
    this.matrices = new Float32Array(places.length * 16);
    places.forEach(({ x, y, z, size, yaw, tilt }, i) => {
      _turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      _tip.setFromAxisAngle(_axis.set(Math.cos(yaw), 0, Math.sin(yaw)), tilt);
      _matrix
        .compose(_at.set(x, y, z), _tip.multiply(_turn), _size.setScalar(size))
        .toArray(this.matrices, i * 16);
    });
    const mesh = (geometry: THREE.BufferGeometry, label: string) => {
      const made = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length));
      made.name = label;
      made.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      made.count = 0;
      made.visible = false;
      // The list below is already cut to the view.
      made.frustumCulled = false;
      made.matrixAutoUpdate = false;
      made.raycast = () => undefined;
      made.castShadow = casts;
      made.receiveShadow = true;
      return made;
    };
    this.near = mesh(near, name);
    this.far = mesh(far, `${name}-far`);
  }

  select(x: number, y: number, z: number, view: PlanView, reach: DriftReach) {
    this.near.count = this.far.count = 0;
    for (let i = 0; i < this.places.length; i++) {
      const place = this.places[i];
      const dx = place.x - x,
        dz = place.z - z;
      const flat = dx * dx + dz * dz;
      if (flat > reach.far * reach.far || !inPlanView(view, dx, dz, 1.2)) continue;
      const distance = Math.sqrt(flat + (place.y - y) ** 2);
      if (distance >= reach.far) continue;
      // Neighbours do not change over all at once.
      const mesh =
        distance < reach.near * (0.85 + 0.3 * ((i * 0.618034) % 1)) ? this.near : this.far;
      const out = mesh.instanceMatrix.array;
      const to = mesh.count++ * 16,
        from = i * 16;
      const left = 1 - THREE.MathUtils.smoothstep(distance, reach.far * 0.72, reach.far);
      for (let k = 0; k < 16; k++) out[to + k] = this.matrices[from + k] * (k < 12 ? left : 1);
    }
    for (const mesh of [this.near, this.far]) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const mesh of [this.near, this.far]) {
      mesh.removeFromParent();
      mesh.dispose();
    }
  }
}
