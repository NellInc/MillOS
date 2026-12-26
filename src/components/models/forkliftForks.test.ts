import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createForkliftTurnPose,
  planForkliftTurn,
  sampleForkliftTurn,
} from '../../simulation/vehicles/forkliftTurn';
import {
  createForkliftForkCarriage,
  createForkliftForks,
  FORKLIFT_FORKS as F,
  FORKLIFT_LOAD_REST as R,
} from './forkliftForks';

/** The pallet on the forks (forkliftGuardGeometry.ts, FORKLIFT_TINE): its pockets and its length. */
const POCKET = { inner: 0.06, outer: 0.28, bottom: 0.025, top: 0.085, near: 0.74, far: 1.54 };
const corners = (geometry: THREE.BufferGeometry) => {
  const at = geometry.getAttribute('position');
  return Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i));
};

describe('the forks and their carriage (endCars)', () => {
  it('goes into the pallet’s pockets, under most of its length and not out behind it', () => {
    const blades = corners(createForkliftForks()).filter(({ z }) => z > POCKET.near + 0.005);
    expect(blades.length).toBeGreaterThan(60);
    for (const { x, y } of blades) {
      expect(Math.abs(x)).toBeGreaterThan(POCKET.inner);
      expect(Math.abs(x)).toBeLessThan(POCKET.outer);
      expect(y).toBeGreaterThan(POCKET.bottom);
    }
    const reach = Math.max(...blades.map(({ z }) => z));
    expect((reach - POCKET.near) / (POCKET.far - POCKET.near)).toBeGreaterThan(0.85);
    expect(reach).toBeLessThan(POCKET.far);
    const flat = blades.filter(({ z }) => z > F.faceZ + 0.03);
    expect(Math.max(...flat.map(({ y }) => y))).toBeLessThan(POCKET.top);
  });

  it('stands the rest and the carriage clear of the mast behind and the tyres beside', () => {
    for (const { x, y, z } of [
      ...corners(createForkliftForks()),
      ...corners(createForkliftForkCarriage()),
    ])
      // Front tyres: x 0.32 to 0.464, up to z 0.865 and y 0.633.
      if (Math.abs(x) > 0.31) {
        expect(y).toBeGreaterThan(0.633);
        expect(z).toBeGreaterThan(0.71);
      }
    expect(R.halfWidth).toBeLessThan(0.469);
  });

  it('backs out of a pallet it has set down before it swings', () => {
    const pose = createForkliftTurnPose();
    for (const turn of [Math.PI, -Math.PI, Math.PI / 2, -Math.PI / 2, 1]) {
      const plan = planForkliftTurn({ action: 'dropoff', duration: 6, turn })!;
      for (let t = plan.reverseStart; t < plan.turnEnd; t += 1 / 60) {
        sampleForkliftTurn(plan, t, pose);
        for (const side of [-1, 1])
          for (const edge of [-1, 1]) {
            const x = side * F.x + edge * F.width * 0.32;
            const along = pose.along + F.tipZ * Math.cos(pose.yaw) - x * Math.sin(pose.yaw);
            const across = pose.side + F.tipZ * Math.sin(pose.yaw) + x * Math.cos(pose.yaw);
            // Still inside the pallet: between its blocks.
            if (along < POCKET.near) continue;
            const where = `${turn.toFixed(2)} at ${t.toFixed(2)} s`;
            expect(Math.abs(across), where).toBeGreaterThan(POCKET.inner);
            expect(Math.abs(across), where).toBeLessThan(POCKET.outer);
          }
      }
    }
  });
});
