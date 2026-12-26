import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';
import { holdPose, isPoseHeld, shieldHeldChildren } from '../workers/poseHold';
import type { WorkerMotionState } from '../workers/workerTypes';
import { createTeaBreak } from './teaBreakHands';

const still = (): WorkerMotionState => ({
  activity: 'break',
  groundSpeed: 0,
  seated: true,
  phase: 0,
  enabled: false,
});
const body = () => {
  const group = new THREE.Group();
  const head = new THREE.Bone();
  head.position.y = 1.2;
  group.add(head);
  return { group, head };
};

describe('the two bodies of somebody at the tea table', () => {
  /**
   * With the game paused, or with reduced motion, a person is held as they were last drawn
   * (`poseHold.ts`). The bareheaded body is made under that held root, so without a release
   * it was drawn where it was made, at the world's origin: nobody sat at the table but
   * their tablets and radios.
   */
  it('puts the one that comes into view in its place, though the person is held', () => {
    const tea = createTeaBreak(COMMUNITY_ROSTER);
    expect(tea.stays.size).toBe(4);
    for (const [id, guest] of tea.stays) {
      const people = new THREE.Group();
      const root = new THREE.Group();
      root.position.set(-14.6, 0, -31.7);
      people.add(root);
      const [dressed, bare] = [body(), body()];
      root.add(dressed.group);
      shieldHeldChildren(people);
      people.updateMatrixWorld();
      const motion = still();
      holdPose(motion, root);

      bare.group.visible = false;
      root.add(bare.group);
      people.updateMatrixWorld();
      guest.outfit = {
        dressed: dressed.group,
        bare: bare.group,
        bareMotion: still(),
        hat: new THREE.Group(),
        gloves: null,
        dispose() {},
        foot: new THREE.Vector3(),
        brim: new THREE.Vector3(),
      };
      const place = (head: THREE.Object3D) =>
        new THREE.Vector3().setFromMatrixPosition(head.matrixWorld).toArray();
      // The hat is off.
      guest.settled = 10;
      tea.express(id, motion);
      people.updateMatrixWorld();
      expect([dressed.group.visible, bare.group.visible], id).toEqual([false, true]);
      expect(place(bare.head), id).toEqual([-14.6, 1.2, -31.7]);

      // They move while the other body shows; then the hat goes back on.
      holdPose(motion, root);
      dressed.head.position.y = 1.3;
      guest.settled = 1;
      tea.express(id, motion);
      people.updateMatrixWorld();
      expect([dressed.group.visible, bare.group.visible], id).toEqual([true, false]);
      expect(place(dressed.head), id).toEqual([-14.6, 1.3, -31.7]);
      // Nothing changes hands: whoever sits still may be held again.
      holdPose(motion, root);
      tea.express(id, motion);
      expect(isPoseHeld(motion), id).toBe(true);
    }
  });
});
