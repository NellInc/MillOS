import * as THREE from 'three';
import { SHADE_LIFT } from './moverShadeMaterial';

/** Patches one picture can hold; a full farmyard and hall in view needs about 300. */
export const SHADE_CAPACITY = 640;

/** The share of a patch that full sun takes away, unless its owner says otherwise. */
export const SUN_TAKES = 0.4;

/**
 * Every soft patch of shade in the picture, as one instanced quad.
 * Filled afresh each frame into the same arrays: `begin`, `add`..., `end`.
 */
export class ShadePatches {
  readonly geometry = new THREE.InstancedBufferGeometry();
  count = 0;
  readonly place = dynamic();
  readonly box = dynamic();
  readonly lie = dynamic();
  private readonly lift = dynamic(1);

  constructor() {
    const g = this.geometry;
    g.name = 'mover-shade';
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], 3)
    );
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)
    );
    g.setIndex([0, 2, 1, 1, 2, 3]);
    g.setAttribute('shadePlace', this.place);
    g.setAttribute('shadeBox', this.box);
    g.setAttribute('shadeLie', this.lie);
    g.setAttribute('shadeLift', this.lift);
    g.instanceCount = 0;
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * One patch: even over a rectangle of the given half sizes, then soft over
   * `feather` metres. `sin` and `cos` turn its length from +z towards +x.
   */
  add(
    x: number,
    y: number,
    z: number,
    sin: number,
    cos: number,
    halfX: number,
    halfZ: number,
    feather: number,
    strength: number,
    slopeX = 0,
    slopeZ = 0,
    sunTakes = SUN_TAKES,
    lift = SHADE_LIFT
  ): void {
    if (strength < 0.01 || this.count >= SHADE_CAPACITY) return;
    this.lift.array[this.count] = lift;
    const at = this.count++ * 4;
    const place = this.place.array;
    const box = this.box.array;
    const lie = this.lie.array;
    place[at] = x;
    place[at + 1] = y;
    place[at + 2] = z;
    place[at + 3] = sunTakes;
    box[at] = halfX;
    box[at + 1] = halfZ;
    box[at + 2] = feather;
    box[at + 3] = strength;
    lie[at] = sin;
    lie[at + 1] = cos;
    lie[at + 2] = slopeX;
    lie[at + 3] = slopeZ;
  }

  end(): number {
    this.geometry.instanceCount = this.count;
    if (this.count) {
      this.place.needsUpdate = true;
      this.box.needsUpdate = true;
      this.lie.needsUpdate = true;
      this.lift.needsUpdate = true;
    }
    return this.count;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

function dynamic(size = 4): THREE.InstancedBufferAttribute {
  const attribute = new THREE.InstancedBufferAttribute(
    new Float32Array(SHADE_CAPACITY * size),
    size
  );
  return attribute.setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
}
