import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import {
  createSiloApronWearGeometry,
  SILO_APRON_COVERS,
  SILO_APRON_PATCHES,
  SILO_PAD_TOP,
  siloApronStains,
} from './siloApronWearGeometry';
import { yardIntakeBounds } from './serviceYardDressingLayout';

describe('silo apron wear', () => {
  const { marks, covers } = createSiloApronWearGeometry();

  it('lies flat on the apron or the silo pad, face up, never above 0.2 m', () => {
    const p = marks.getAttribute('position');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      for (const v of [a, b, c]) {
        expect(v.y).toBeLessThan(0.2);
        expect(
          Math.abs(v.y - EXTERIOR_LAYERS.groundOverlay) < 1e-6 ||
            Math.abs(v.y - (SILO_PAD_TOP + 0.004)) < 1e-6
        ).toBe(true);
      }
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
    }
    covers.computeBoundingBox();
    expect(covers.boundingBox!.max.y).toBeLessThan(0.03);
  });

  it('keeps apron stains off the intake grate and varies every mark', () => {
    const grate = yardIntakeBounds();
    const stains = siloApronStains();
    for (const s of stains.filter((m) => m.y < 0.1))
      expect(s.x > grate.minX && s.x < grate.maxX && s.z > grate.minZ && s.z < grate.maxZ).toBe(
        false
      );
    expect(stains.length).toBeGreaterThanOrEqual(40);
    expect(SILO_APRON_PATCHES.length).toBeGreaterThanOrEqual(8);
    expect(SILO_APRON_COVERS.length).toBeGreaterThanOrEqual(5);
    // No stamp: sizes, alphas and turns all spread.
    const distinct = (values: number[]) => new Set(values.map((v) => v.toFixed(3))).size;
    expect(distinct(stains.map((s) => s.r))).toBeGreaterThan(stains.length * 0.7);
    expect(distinct(stains.map((s) => s.alpha))).toBeGreaterThan(stains.length * 0.6);
    expect(distinct(stains.map((s) => s.angle))).toBeGreaterThan(stains.length * 0.5);
  });
});
