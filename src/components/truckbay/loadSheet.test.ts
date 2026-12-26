import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TIPPER } from './grainTipMotion';
import { poseSheet, SHEET_PIVOT, sheetArms, sheetCloth, sheetOver } from './loadSheet';
import { planBeat, planPose, beatStart, lorryPlan, type LorryPose } from './lorryVisitPlan';
import { createLoadGeometry } from './tipperBody';

const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const laid = (over: number) => {
  const arms = new THREE.Mesh(sheetArms(), material);
  arms.position.set(...SHEET_PIVOT);
  const cloth = new THREE.Mesh(sheetCloth(), material);
  cloth.matrixAutoUpdate = false;
  poseSheet(arms, cloth, over);
  arms.updateMatrixWorld(true);
  cloth.updateMatrixWorld(true);
  return { arms, cloth };
};
const down = new THREE.Vector3(0, -1, 0);
/** The cloth's height over a point of the body, or null where there is none. */
const heightAt = (cloth: THREE.Mesh, x: number, z: number) =>
  new THREE.Raycaster(new THREE.Vector3(x, 9, z), down).intersectObject(cloth, false)[0]?.point.y ??
  null;
const heap = createLoadGeometry().getAttribute('position');
const rail = TIPPER.floorY + TIPPER.sideHeight + 0.08;

describe('the sheet over the grain lorry (D6)', () => {
  it('covers the whole heap, lies on it, and hangs over both rails and the tail', () => {
    const { cloth } = laid(1);
    let least = Infinity;
    for (let i = 0; i < heap.count; i += 3) {
      const [x, y, z] = [heap.getX(i), heap.getY(i), heap.getZ(i)];
      const cover = heightAt(cloth, x, z);
      expect(cover, `${x} ${z}`).not.toBeNull();
      expect(cover!, `${x} ${z}`).toBeGreaterThan(y);
      if (Math.abs(x) < 0.1) least = Math.min(least, cover! - y);
    }
    expect(least).toBeLessThan(0.06);
    for (const z of [0.2, 1.4, 2.6, 3.8])
      for (const x of [-1.29, 1.29]) {
        const at = heightAt(cloth, x, z)!;
        expect(at).toBeGreaterThan(rail);
        expect(at).toBeLessThan(rail + 0.06);
      }
    const box = new THREE.Box3().setFromObject(cloth, true);
    expect(box.min.y).toBeLessThan(rail - 0.05);
    expect(box.min.z).toBeLessThan(TIPPER.tailZ - 0.2);
    // Inside the arms, which stand clear of the body.
    expect(box.max.x).toBeLessThan(TIPPER.halfWidth + 0.08);
  });

  it('is carried over the heap and never through it, and stays under any arch', () => {
    for (let over = 1; over >= 0; over -= 0.05) {
      const { arms, cloth } = laid(over);
      for (let i = 1; i < heap.count; i += 7) {
        const cover = heightAt(cloth, heap.getX(i), heap.getZ(i));
        if (cover !== null) expect(cover, `${over}`).toBeGreaterThan(heap.getY(i) - 0.005);
      }
      const reach = new THREE.Box3().setFromObject(arms, true);
      expect(TIPPER.pivotY + reach.max.y).toBeLessThan(5.6);
      // The bar holds the cloth's end.
      const bar = new THREE.Box3().setFromObject(cloth, true);
      expect(Math.abs(bar.max.y - Math.max(bar.max.y, reach.max.y))).toBeLessThan(0.1);
    }
    // Off, it is a hand's breadth of cloth on the roll.
    const { cloth } = laid(0);
    const size = new THREE.Box3().setFromObject(cloth, true).getSize(new THREE.Vector3());
    expect(size.z).toBeLessThan(0.05);
    expect(size.y).toBeLessThan(0.2);
  });

  it('is on all the way in, comes off as the lorry backs, and is off long before the dock', () => {
    for (const stops of [true, false]) {
      const plan = lorryPlan('receiving', stops);
      const pose = {} as LorryPose;
      let last = 1;
      for (let t = 0; t < plan.lost; t += 1 / 30) {
        const beat = planBeat(plan, t);
        const over = sheetOver({ beat, since: t - beatStart(plan, t) });
        expect(over).toBeLessThanOrEqual(last + 1e-9);
        expect(last - over).toBeLessThan(0.02);
        const { z } = planPose(plan, t, pose);
        if (t < plan.docked - 30) expect(over).toBe(1);
        // The canopy's front edge hangs over z 60.6.
        if (t > plan.docked - 15 || (t > plan.docked - 30 && z < 74)) expect(over).toBe(0);
        last = over;
      }
      expect(last).toBe(0);
    }
    expect(sheetOver({ beat: null, since: 0 })).toBe(0);
  });
});
