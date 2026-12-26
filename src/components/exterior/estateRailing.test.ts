import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PERIMETER_FENCE, PERIMETER_FENCE_RUNS } from '../../utils/walkingObstacles';
import {
  RAILING,
  RAILING_PICTURE,
  RAILING_PIERS,
  railingBars,
  railingFarPostGeometry,
  railingFrameGeometry,
  railingPanelGeometry,
  railingPicture,
  railingPierGeometry,
  railingPlan,
  railingPostGeometry,
} from './estateRailing';

const at = (m: THREE.Matrix4, x = 0) => new THREE.Vector3(x, 0, 0).applyMatrix4(m);

describe('the mill railings (D18)', () => {
  const { posts, panels } = railingPlan();

  it('fills every run from end to end, each panel joined to the next', () => {
    let from = 0;
    for (const [[x0, z0], [x1, z1]] of PERIMETER_FENCE_RUNS) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.max(1, Math.floor(length / RAILING.bay)) * RAILING.panels;
      const run = panels.slice(from, (from += count));
      let joint = new THREE.Vector3(x0, 0, z0);
      for (const panel of run) {
        expect(at(panel, -RAILING.panel / 2).distanceTo(joint)).toBeLessThan(1e-6);
        joint = at(panel, RAILING.panel / 2);
        // Stretched by a few hundredths, never so that it shows.
        const stretch = new THREE.Vector3().setFromMatrixScale(panel).x;
        expect(stretch).toBeGreaterThan(0.93);
        expect(stretch).toBeLessThan(1.1);
      }
      expect(joint.distanceTo(new THREE.Vector3(x1, 0, z1))).toBeLessThan(1e-6);
    }
    expect(from).toBe(panels.length);
  });

  it('has a post or a pier at every end of a run and none twice', () => {
    const standing = [
      ...posts.map((m) => at(m)),
      ...RAILING_PIERS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    ];
    for (const run of PERIMETER_FENCE_RUNS)
      for (const [x, z] of run)
        expect(standing.filter((p) => Math.hypot(p.x - x, p.z - z) < 0.01)).toHaveLength(1);
    const keys = new Set(standing.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`));
    expect(keys.size).toBe(standing.length);
  });

  it('stays as wide as what one walks into, and as tall as the fence was', () => {
    const size = (g: THREE.BufferGeometry) => {
      // The foot plate lies on the ground, where nobody bumps into it.
      const p = g.getAttribute('position');
      let wide = 0;
      let tall = 0;
      for (let i = 0; i < p.count; i += 1) {
        tall = Math.max(tall, p.getY(i));
        if (p.getY(i) > 0.05) wide = Math.max(wide, Math.abs(p.getZ(i)));
      }
      return { wide, tall };
    };
    for (const post of [size(railingPostGeometry()), size(railingFarPostGeometry())]) {
      expect(post.wide).toBeLessThanOrEqual(PERIMETER_FENCE.postHalfWidth + 1e-6);
      expect(post.tall).toBeCloseTo(RAILING.post, 2);
    }
    for (const part of [railingPanelGeometry(), railingFrameGeometry()])
      expect(size(part).wide).toBeLessThan(PERIMETER_FENCE.postHalfWidth);
    expect(size(railingPierGeometry()).wide).toBeLessThanOrEqual(
      PERIMETER_FENCE.gatePostHalfWidth + 1e-6
    );
  });

  it('hides as much from far away as the bars do near by', () => {
    const { width, height } = RAILING_PICTURE;
    const picture = railingPicture();
    const row = Math.floor(height * 0.45) * width * 4;
    let iron = 0;
    for (let i = 0; i < width; i += 1) iron += picture[row + i * 4] / 255 / width;
    const bars = railingBars().length * RAILING.bar * Math.SQRT2;
    expect(iron).toBeCloseTo(bars / RAILING.panel, 2);
  });
});
