import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALPINE_HORIZON_DIRECTIONS, buildAlpineRange, periodicNoise } from './alpineRange';
import {
  CELESTIAL_RADIUS,
  FAR_RANGE_SPEC,
  alpineHorizonWeights,
  createAlpineRangeMaterial,
  mountainRidges,
} from './OptimizedSkySystem';
import { CAMERA_DEPTH } from '../../constants/renderLayers';
import { SITE_LAYOUT } from '../../constants/siteLayout';

const data = buildAlpineRange(FAR_RANGE_SPEC);
const { columns, rows, baseY, peakMetres } = FAR_RANGE_SPEC;
const stride = rows + 1;
const vertex = (column: number, row: number) => column * stride + row + 1;

/** Highest elevation angle (as a tangent) of each column seen from (0, eye, 0). */
function skyline(eye: number): number[] {
  return Array.from({ length: columns }, (_, column) => {
    let best = -Infinity;
    for (let row = 0; row < rows; row++)
      best = Math.max(best, (data.heights[column * rows + row] - eye) / data.radii[row]);
    return best;
  });
}

describe('alpine range heightfield', () => {
  it('tiles its noise round the ring, so the ring has no seam', () => {
    for (const [x, y] of [
      [0.3, 1.7],
      [5.9, 0.2],
      [19.99, 3.3],
    ]) {
      expect(periodicNoise(x, y, 20, 7)).toBeCloseTo(periodicNoise(x + 20, y, 20, 7), 9);
    }
    for (let row = 0; row < rows; row++) {
      const a = vertex(0, row);
      const b = vertex(columns, row);
      for (let k = 0; k < 3; k++) {
        expect(data.positions[a * 3 + k]).toBeCloseTo(data.positions[b * 3 + k], 3);
        // Wrapped differences: a normal computed from one side only drew a seam line.
        expect(data.normals[a * 3 + k]).toBe(data.normals[b * 3 + k]);
        expect(data.colors[a * 3 + k]).toBe(data.colors[b * 3 + k]);
      }
    }
  });

  it('is finite, with unit normals and bounded baked terms', () => {
    for (const value of data.positions) expect(Number.isFinite(value)).toBe(true);
    for (let column = 0; column <= columns; column += 7) {
      for (let row = 0; row < rows; row++) {
        const v = vertex(column, row);
        expect(
          Math.hypot(data.normals[v * 3], data.normals[v * 3 + 1], data.normals[v * 3 + 2])
        ).toBeCloseTo(1, 5);
        expect(data.ridgeSnow[v]).toBeGreaterThanOrEqual(0);
        expect(data.ridgeSnow[v]).toBeLessThanOrEqual(1);
        expect(data.occlusion[v]).toBeGreaterThan(0);
        expect(data.occlusion[v]).toBeLessThanOrEqual(1);
        for (let k = 0; k < 4; k++) {
          expect(Math.abs(data.horizonA[v * 4 + k])).toBeLessThanOrEqual(1);
          expect(Math.abs(data.horizonB[v * 4 + k])).toBeLessThanOrEqual(1);
        }
        for (let k = 0; k < 3; k++) {
          // Linear albedo inside the handbook's 0x0a-0xe6 sRGB bounds.
          expect(data.colors[v * 3 + k]).toBeGreaterThan(0.003);
          expect(data.colors[v * 3 + k]).toBeLessThan(0.8);
        }
      }
    }
  });

  it('stands behind the whole site and in front of the sun and moon', () => {
    let nearest = Infinity;
    let farthest = 0;
    let tallest = -Infinity;
    for (let i = 0; i < data.positions.length; i += 3) {
      const x = data.positions[i];
      const y = data.positions[i + 1];
      const z = data.positions[i + 2];
      nearest = Math.min(nearest, Math.hypot(x, z));
      farthest = Math.max(farthest, Math.hypot(x, y, z));
      tallest = Math.max(tallest, y);
    }
    expect(nearest).toBeGreaterThan(SITE_LAYOUT.world.radius * 2 + 5);
    expect(farthest).toBeLessThan(CELESTIAL_RADIUS - 3);
    // The moor's highest back is rounded over, so it ends a little under the figure.
    expect(tallest).toBeLessThanOrEqual(baseY + peakMetres);
    expect(tallest).toBeGreaterThan(baseY + peakMetres * 0.95);
  });

  it('keeps every bearing above the world seam the old wall hid', () => {
    // The angular target (2026-12-09) replaces the old wall's
    // 20 m at 573 m (2.0 degrees): cols down to 1.5 degrees, no lower.
    const lowest = Math.min(...skyline(0));
    expect(Math.atan(lowest) * (180 / Math.PI)).toBeGreaterThan(1.5);
    // And the ceiling: farm and lake frames end 6.3 degrees up, so the
    // highest summit stays under 5.5 and the typical ridge at 2 to 3.5.
    const degrees = skyline(0)
      .map((t) => Math.atan(t) * (180 / Math.PI))
      .sort((a, b) => a - b);
    expect(degrees[degrees.length - 1]).toBeLessThan(5.5);
    const median = degrees[degrees.length >> 1];
    expect(median).toBeGreaterThan(2);
    expect(median).toBeLessThan(3.5);
  });

  it('draws a skyline of a few broad backs over low saddles, not a saw', () => {
    const line = skyline(30);
    const top = Math.max(...line);
    const maxima = line.filter(
      (value, i) =>
        value > top * 0.35 &&
        value > line[(i + columns - 1) % columns] &&
        value >= line[(i + 1) % columns]
    ).length;
    // Whalebacks: the pointed range before the moor had 34 summits.
    expect(maxima).toBeGreaterThanOrEqual(4);
    expect(maxima).toBeLessThanOrEqual(14);
    expect(top / Math.max(Math.min(...line), 1e-3)).toBeGreaterThan(3);
    // No clamped tabletop: no run of identical skyline values.
    const flat = line.filter((value, i) => Math.abs(value - line[(i + 1) % columns]) < 1e-7);
    expect(flat.length).toBeLessThan(4);
  });

  it('closes the sky below the foot for a downward view, inside the budget', () => {
    const geometry = mountainRidges()[0];
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.updateMatrixWorld();
    const origin = new THREE.Vector3(0, 52, 0);
    for (const angle of [0, 1.3, 2.9, 4.4]) {
      const ray = new THREE.Raycaster(
        origin,
        new THREE.Vector3(
          Math.cos(angle) * FAR_RANGE_SPEC.radius * 0.9,
          -112,
          Math.sin(angle) * FAR_RANGE_SPEC.radius * 0.9
        ).normalize()
      );
      const hits = ray.intersectObject(mesh);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].distance).toBeLessThan(CAMERA_DEPTH.far);
    }
    // Drawn in every scene, interiors included: the budget is about half
    // of the first build's 113k triangles.
    expect(geometry.index!.count / 3).toBeLessThan(62_000);
    (mesh.material as THREE.Material).dispose();
  });
});

describe('upland land cover', () => {
  /** The vertices between two shares of the range's height. */
  const band = (from: number, to: number) => {
    const picked: number[] = [];
    for (let column = 0; column < columns; column++)
      for (let row = 0; row < rows; row++) {
        const v = vertex(column, row);
        const share = (data.positions[v * 3 + 1] - baseY) / peakMetres;
        if (share > from && share <= to) picked.push(v);
      }
    return picked;
  };
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1);

  it('is pasture low, and paler bent grass and heather on the tops, with no snow', () => {
    const low = band(0.1, 0.25);
    const high = band(0.7, 1);
    expect(low.length).toBeGreaterThan(200);
    expect(high.length).toBeGreaterThan(50);
    const green = (v: number) => data.colors[v * 3 + 1] / Math.max(data.colors[v * 3], 1e-4);
    expect(mean(low.map(green))).toBeGreaterThan(1.15);
    expect(mean(high.map(green))).toBeLessThan(1);
    const luma = (v: number) =>
      0.2126 * data.colors[v * 3] +
      0.7152 * data.colors[v * 3 + 1] +
      0.0722 * data.colors[v * 3 + 2];
    expect(mean(high.map(luma))).toBeGreaterThan(mean(low.map(luma)) * 1.2);
    expect(Math.max(...data.ridgeSnow)).toBe(0);
  });
});

describe('alpine cast shadows', () => {
  it('weights the two baked directions nearest the sun, summing to one', () => {
    const a = new THREE.Vector4();
    const b = new THREE.Vector4();
    for (let azimuth = 0; azimuth < Math.PI * 2; azimuth += 0.37) {
      alpineHorizonWeights(Math.cos(azimuth), Math.sin(azimuth), a, b);
      const weights = [a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w];
      expect(weights.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 9);
      expect(weights.filter((w) => w > 0).length).toBeLessThanOrEqual(2);
      const nearest = Math.round((azimuth / (Math.PI * 2)) * ALPINE_HORIZON_DIRECTIONS) % 8;
      expect(weights[nearest]).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('shadows valleys under a low sun and almost nothing under a high one', () => {
    const shadowedShare = (sinElevation: number, k: number) => {
      let shadowed = 0;
      let total = 0;
      for (let column = 0; column < columns; column += 3)
        for (let row = 0; row < rows; row++) {
          const v = vertex(column, row);
          const horizon = k < 4 ? data.horizonA[v * 4 + k] : data.horizonB[v * 4 + k - 4];
          total++;
          if (horizon > sinElevation) shadowed++;
        }
      return shadowed / total;
    };
    for (let k = 0; k < ALPINE_HORIZON_DIRECTIONS; k++) {
      // A 58-degree sun still leaves the feet of the steepest cliffs dark
      // (measured 9.5% at the worst bearing with the crest set back).
      expect(shadowedShare(0.85, k)).toBeLessThan(0.12);
      const golden = shadowedShare(0.12, k);
      expect(golden).toBeGreaterThan(0.04);
      expect(golden).toBeLessThan(0.75);
    }
  });

  it('gives the frame loop every uniform it writes, and the shadow its own term', () => {
    const material = createAlpineRangeMaterial(0.32);
    for (const name of [
      'uSunDirection',
      'uSunColor',
      'uShadowTint',
      'uInscatter',
      'uAerial',
      'uFieldDaylight',
      'uFieldTone',
      'uClearAir',
      'uAtmHorizonWeightA',
      'uAtmHorizonWeightB',
      'uAtmRangeShadow',
    ])
      expect(material.uniforms[name]).toBeDefined();
    expect(material.userData.clearAerial).toBe(0.32);
    // The derivative bump needs every fragment of the quad alive.
    expect(material.fragmentShader).not.toMatch(/\bdiscard\s*;/);
    expect(material.customProgramCacheKey()).toBe(material.customProgramCacheKey());
    expect(material.uniforms.uAtmRangeShadow).toBe(
      createAlpineRangeMaterial(0.32).uniforms.uAtmRangeShadow
    );
    material.dispose();
  });
});
