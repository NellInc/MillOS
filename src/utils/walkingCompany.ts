/**
 * The player among other people, for both first-person controllers (A20):
 * `PersonalSpace` fed from the scene and moved by the walker's own mover.
 */
import type { Object3D, Vector3 } from 'three';
import { artOn } from '../runtime/artSwitches';
import { walkingCollides } from './firstPersonSpawn';
import { PersonalSpace, wantsStillness, type Step } from './personalSpace';
import { moveWalkingPosition } from './stepFreeNavigation';

export class WalkingCompany {
  private readonly space = new PersonalSpace();
  private at: Vector3 | null = null;
  private segments = 64;
  private eye = 1.65;
  private chair = false;
  /** Made once: the drift is the walker's own step, so walls and water hold. */
  private readonly move = (dx: number, dz: number) => {
    if (this.at)
      moveWalkingPosition(
        this.at,
        dx,
        dz,
        this.segments,
        true,
        this.eye,
        walkingCollides,
        this.chair ? 1.48 : 1.8,
        this.chair
      );
  };

  /**
   * Once a frame while the player is on their feet or wheels. `free` is false
   * in the air and on a ladder, where nobody can step aside. Returns whether
   * the player was moved.
   */
  stand(
    scene: Object3D | undefined,
    at: Vector3,
    eye: number,
    chair: boolean,
    segments: number,
    dt: number,
    free: boolean
  ): boolean {
    if (!artOn('A20')) return false;
    this.at = at;
    this.eye = eye;
    this.chair = chair;
    this.segments = segments;
    this.space.gather(scene, at.x, at.z, at.y - eye, chair, dt);
    return free && this.space.makeWay(at, dt, wantsStillness(), this.move);
  }

  /** The step the player asked for, less what would walk into somebody. */
  bend(at: Vector3, step: Step, dt: number): void {
    if (artOn('A20')) this.space.bend(at.x, at.z, step, dt);
  }
}
