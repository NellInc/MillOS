import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SAIL_HUB_Y, SAIL_HUB_Z, SAIL_R_IN, SAIL_X_OUT } from './GeneratedWindmill';
import {
  createFantailGeometry,
  createSailClothGeometry,
  WINDMILL_FANTAIL,
  WINDMILL_RENDER_FRAGMENT,
  WINDMILL_RENDER_PARS,
  WINDMILL_SAIL_CLOTH,
} from './windmillDressing';

describe('windmill dressing', () => {
  it('spreads the cloth inside the rotor and within each lattice depth', () => {
    const g = createSailClothGeometry();
    const p = g.getAttribute('position');
    expect(p.count).toBe(4 * 16 * 4 * 6);
    const per = p.count / WINDMILL_SAIL_CLOTH.sails.length;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getY(i), p.getZ(i));
      expect(r).toBeGreaterThan(0.14);
      expect(r).toBeLessThan(SAIL_R_IN);
      // In front of the rotor flange, inside its lattice (0.017 deep).
      const { backX } = WINDMILL_SAIL_CLOTH.sails[Math.floor(i / per)];
      expect(p.getX(i)).toBeGreaterThan(Math.max(SAIL_X_OUT, backX - 0.001));
      expect(p.getX(i)).toBeLessThan(backX + 0.017);
    }
    expect(SAIL_HUB_Y).toBeGreaterThan(0);
    expect(SAIL_HUB_Z).toBeGreaterThan(0);
  });

  it('builds the fantail behind the cap, outside the sail sweep', () => {
    const g = createFantailGeometry();
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    expect(box.max.x).toBeLessThan(-0.19);
    expect(box.min.x).toBeGreaterThan(WINDMILL_FANTAIL.x - WINDMILL_FANTAIL.radius - 0.01);
  });

  it('prefixes every GLSL identifier it adds', () => {
    const declared = [
      ...`${WINDMILL_RENDER_PARS}${WINDMILL_RENDER_FRAGMENT}`.matchAll(
        /\b(?:float|vec2|vec3|uniform float|varying vec3|varying float)\s+([A-Za-z_]\w*)/g
      ),
    ].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(5);
    for (const name of declared) expect(name).toMatch(/^v?[Ff]rm/);
  });

  it('lays each cloth along its own measured lattice', () => {
    // Measured in the lattice's own frame: the reefed cloth (`tipShare`) is
    // off-centre by design, so its centroid no longer points down the lattice;
    // every point must still lie on it, between its end bars and side rails.
    const g = createSailClothGeometry();
    const p = g.getAttribute('position');
    const per = p.count / WINDMILL_SAIL_CLOTH.sails.length;
    const C = WINDMILL_SAIL_CLOTH;
    C.sails.forEach(({ heading, centre, halfWidth }, k) => {
      const a = THREE.MathUtils.degToRad(heading);
      let trailing = 0;
      for (let i = k * per; i < (k + 1) * per; i++) {
        const y = p.getY(i) - centre[0];
        const z = p.getZ(i) - centre[1];
        const along = y * Math.cos(a) + z * Math.sin(a);
        const across = -y * Math.sin(a) + z * Math.cos(a);
        expect(along).toBeGreaterThan(C.inner - 1e-6);
        expect(along).toBeLessThan(C.outer + 1e-6);
        expect(Math.abs(across)).toBeLessThan(halfWidth + 1e-6);
        trailing = Math.max(trailing, across);
      }
      // The trailing side stays spread to the rail.
      expect(trailing).toBeCloseTo(halfWidth, 5);
    });
  });
});
