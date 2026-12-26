import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { SUN_TAKES, type ShadePatches } from './shadePatches';

/**
 * The shade that people, animals and vehicles throw, on Low (art entry B13).
 *
 * What stands still gets its shade from the plan of heights (`shaders/sunReach.ts`). What moves
 * is not in that plan, so each body lays one more patch in the set it already has: from its
 * middle away from the sun, as long as the sun is low. The paint asks the plan whether the
 * spot is in the sun at all, so nobody throws a shade indoors or in the shade of a wall.
 */
// ART B13: the test goes when B13 is on for good.
export const LOW_CAST = artOn('B13');

/** How `moverShadeMaterial.ts` knows these patches: in place of the share full sun takes. */
const BODY = -1;
const PERSON = -2;
/** How much light goes; the sky still lights the spot. */
const STRENGTH = 0.62;
/** A low sun throws a shade across the whole square; past this it would leave the ground it lies on. */
const LONGEST = 7;

const _sun = new THREE.Vector3();
const _aim = new THREE.Vector3();

export class LowCast {
  /** Away from the sun on the plan, and metres of shade for each metre of height. */
  private x = 0;
  private z = 0;
  private reach = 0;
  private light: THREE.Object3D | null = null;

  /** Once a frame. */
  aim(scene: THREE.Object3D, low: boolean): void {
    this.reach = 0;
    if (!low) return;
    if (!this.light?.parent) this.light = scene.getObjectByName('sun-key-light') ?? null;
    if (!this.light) return;
    _sun.setFromMatrixPosition(this.light.matrixWorld);
    const { target } = this.light as THREE.DirectionalLight;
    if (target) _sun.sub(_aim.setFromMatrixPosition(target.matrixWorld));
    const run = Math.hypot(_sun.x, _sun.z);
    if (_sun.y <= 0 || run < 1e-4) return;
    this.x = -_sun.x / run;
    this.z = -_sun.z / run;
    this.reach = run / _sun.y;
  }

  /**
   * One shade for each body patch laid since `from`, for a body this high. The small patches of
   * feet and tyres, which keep more of themselves in the sun, throw none.
   */
  add(patches: ShadePatches, from: number, height: number, gain: number, person = false): void {
    if (this.reach === 0) return;
    const long = Math.min(LONGEST, height * this.reach);
    const feather = 0.13 + 0.035 * long;
    const { place, box, lie } = patches;
    for (let i = from, end = patches.count; i < end; i++) {
      if (Math.abs(place.getW(i) - SUN_TAKES) > 1e-3) continue;
      const sin = lie.getX(i);
      const cos = lie.getY(i);
      const ahead = Math.abs(sin * this.x + cos * this.z);
      const across = Math.abs(cos * this.x - sin * this.z);
      const halfX = person ? 0.21 : box.getX(i) + box.getZ(i) * 0.35;
      const halfZ = person ? 0.13 : box.getY(i) + box.getZ(i) * 0.35;
      const wide = (halfZ * across + halfX * ahead) * (1 - 0.5 * ahead * across);
      const reach = halfZ * ahead + halfX * across + long / 2;
      patches.add(
        place.getX(i) + (this.x * long) / 2,
        place.getY(i) + (this.x * lie.getZ(i) + this.z * lie.getW(i)) * (long / 2),
        place.getZ(i) + (this.z * long) / 2,
        this.x,
        this.z,
        Math.max(0.02, wide - feather * 0.4),
        Math.max(0.02, reach - feather * 0.4),
        feather,
        STRENGTH * gain,
        lie.getZ(i),
        lie.getW(i),
        person ? PERSON : BODY
      );
    }
  }
}
