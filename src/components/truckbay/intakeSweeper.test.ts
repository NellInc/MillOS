import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GOODS_STORE, GRATE, RECEIVING_STAND } from './grainIntakeParts';
import { alongEar, EAR } from './grainBadge';
import { TIPPER } from './grainTipMotion';
import { placeIsClear } from './IntakeSweeper';
import {
  BROOM,
  broomGeometry,
  createBroomCue,
  poseBroom,
  sampleBroom,
  spiltAt,
  SPILL,
  SWEEPER,
} from './sweeperWork';

describe('the hand who sweeps up at the grate (D6)', () => {
  it('keeps both hands on the stick, the bristles by the ground, and never jumps', () => {
    const cue = createBroomCue();
    const last = { x: 0, z: 0 };
    for (let i = 0; i < 1500; i += 1) {
      // Taken up in the first second, laid down again in the last.
      sampleBroom(cue, i / 60, Math.min(1, i / 78, (1499 - i) / 78));
      const { foot, up, state } = cue;
      expect(foot.y).toBeGreaterThanOrEqual(0);
      expect(foot.y).toBeLessThan(0.05);
      expect(Math.hypot(up.x, up.y, up.z)).toBeCloseTo(1, 5);
      for (const hand of [state.right, state.left]) {
        // By the knuckles: within a fist's width of the stick.
        const at = [hand.x - foot.x, hand.y - foot.y, hand.z - foot.z];
        const along = at[0] * up.x + at[1] * up.y + at[2] * up.z;
        expect(along).toBeGreaterThan(0.8);
        expect(along).toBeLessThan(BROOM.length);
        expect(Math.hypot(...at) ** 2 - along ** 2).toBeLessThan(0.08 ** 2);
      }
      if (i) expect(Math.hypot(foot.x - last.x, foot.z - last.z)).toBeLessThan(0.05);
      Object.assign(last, { x: foot.x, z: foot.z });
    }
  });

  it('sets the head flat on the ground when it sweeps, short of the kerb', () => {
    const cue = createBroomCue();
    const broom = new THREE.Mesh(broomGeometry());
    const root = new THREE.Group();
    root.position.set(SWEEPER.x, 0, SWEEPER.z);
    root.rotation.y = SWEEPER.yaw;
    root.add(broom);
    for (let t = 0; t < 16; t += 0.095) {
      sampleBroom(cue, t, 1);
      poseBroom(broom, cue);
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(broom, true);
      expect(box.min.y).toBeGreaterThan(-0.03);
      expect(box.min.y).toBeLessThan(0.07);
      expect(box.min.x).toBeGreaterThan(GRATE.halfWidth + 0.1);
    }
  });

  it('stands clear of the lorry, the kerb and the store, and sweeps only when nothing moves', () => {
    expect(SWEEPER.x - TIPPER.halfWidth).toBeGreaterThan(1.8);
    expect(SWEEPER.x).toBeGreaterThan(GRATE.halfWidth + GRATE.kerb + 0.6);
    const { x, z } = RECEIVING_STAND;
    expect(placeIsClear({ active: true, x, z, speed: 0 }, 0, 0)).toBe(true);
    expect(placeIsClear({ active: true, x, z, speed: 0 }, 0.3, 0)).toBe(false);
    expect(placeIsClear({ active: true, x, z: z - 6, speed: -0.45 }, 0, 0)).toBe(false);
    expect(placeIsClear({ active: true, x: 70, z: z - 60, speed: 6 }, 0, 0)).toBe(true);
    expect(placeIsClear({ active: false, x, z, speed: 0 }, 0, 0)).toBe(true);
  });

  it('leaves the spilt wheat round the grate: none on the bars, none under the store', () => {
    const at = new THREE.Vector3();
    for (let i = 0; i < SPILL.count; i += 1) {
      spiltAt(i, at);
      const inside =
        Math.abs(at.x) < GRATE.halfWidth && Math.abs(at.z - GRATE.z) < GRATE.halfLength;
      expect(inside).toBe(false);
      expect(at.z > GOODS_STORE.front || Math.abs(at.x) > GOODS_STORE.halfWidth).toBe(true);
      expect(Math.hypot(at.x, at.z - GRATE.z)).toBeLessThan(4);
    }
  });

  it('grows the ear of wheat upward from the field', () => {
    expect(alongEar(0)).toMatchObject({ x: EAR.foot[0], y: EAR.foot[1] });
    for (let t = 0.1; t <= 1; t += 0.1) expect(alongEar(t).y).toBeLessThan(alongEar(t - 0.1).y);
  });
});
