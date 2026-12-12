import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  cascadeBoxTexels,
  cascadeViewport,
  createSunCascadeState,
  INNER_CASCADE,
  innerCascadeHalfExtent,
  innerCascadeLead,
  installSunCascades,
} from './sunCascades';
import { SHADOW_STASH, STOCK_FILTER_MODE } from '../../shaders/sunShadowChunks';

function rig(innerHalf = 20) {
  const light = new THREE.DirectionalLight();
  const sun = new THREE.Vector3(0.4, 0.62, -0.3).normalize();
  const centre = new THREE.Vector3(10, 5, -4);
  const distance = 200;
  light.position.copy(centre).addScaledVector(sun, distance);
  light.target.position.copy(centre);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.mapSize.set(2048, 2048);
  const camera = light.shadow.camera;
  camera.left = -80;
  camera.right = 80;
  camera.top = 80;
  camera.bottom = -80;
  camera.near = 25;
  camera.far = 420;
  camera.updateProjectionMatrix();
  const state = createSunCascadeState();
  state.innerCentre.set(18, 5, 2);
  // Same light-space depth as the outer centre.
  const offset = state.innerCentre.clone().sub(centre);
  state.innerCentre.addScaledVector(sun, -offset.dot(sun));
  state.innerHalf = innerHalf;
  state.distance = distance;
  state.sunDirection.copy(sun);
  const uninstall = installSunCascades(light.shadow, state);
  return { light, state, uninstall };
}

/** What the vertex chunk computes: outer coords from the stripped matrix, inner from the stash. */
function shaderCoords(matrix: THREE.Matrix4, point: THREE.Vector3) {
  const e = matrix.elements;
  const stash = [e[SHADOW_STASH.scale], e[SHADOW_STASH.offsetU], e[SHADOW_STASH.offsetV]];
  const stripped = matrix.clone();
  stripped.elements[3] = 0;
  stripped.elements[7] = 0;
  stripped.elements[11] = 0;
  stripped.elements[15] = 1;
  const outer = point.clone().applyMatrix4(stripped);
  return {
    outer,
    inner: new THREE.Vector2(outer.x * stash[0] + stash[1], outer.y * stash[0] + stash[2]),
  };
}

describe('inner cascade fit', () => {
  it('tightens on close shots and stays inside its band', () => {
    expect(innerCascadeHalfExtent(10)).toBe(INNER_CASCADE.min + 1.5);
    expect(innerCascadeHalfExtent(500)).toBe(INNER_CASCADE.max);
    expect(innerCascadeHalfExtent(0)).toBe(INNER_CASCADE.min);
    expect(innerCascadeHalfExtent(-1)).toBe(INNER_CASCADE.levelGaze);
  });

  it('always keeps the camera inside the inner box', () => {
    for (const distance of [-1, 0, 5, 20, 60, 200]) {
      const half = innerCascadeHalfExtent(distance);
      expect(innerCascadeLead(distance, half)).toBeLessThanOrEqual(
        half - INNER_CASCADE.cameraMargin
      );
    }
  });
});

describe('two-tile sun atlas', () => {
  it('is a 2 x 1 atlas with inset viewports when enabled, a plain map when not', () => {
    const { light, state } = rig();
    expect(light.shadow.getViewportCount()).toBe(2);
    expect(light.shadow.getFrameExtents().toArray()).toEqual([2, 1]);
    state.enabled = false;
    expect(light.shadow.getViewportCount()).toBe(1);
    expect(light.shadow.getFrameExtents().toArray()).toEqual([1, 1]);
    const v = cascadeViewport(1, 2048, new THREE.Vector4());
    expect(v.x).toBeGreaterThan(1);
    expect(v.x + v.z).toBeLessThan(2);
  });

  it('stashes an exact affine map from outer to inner atlas coordinates', () => {
    const { light, state } = rig();
    light.shadow.updateMatrices(light);
    const inner = light.shadow.getCamera(1) as THREE.OrthographicCamera;
    expect(inner).not.toBe(light.shadow.camera);
    expect(inner.right).toBe(state.innerHalf);
    const viewport = cascadeViewport(1, 2048, new THREE.Vector4());
    const reference = new THREE.Matrix4();
    (
      light.shadow as unknown as {
        _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
      }
    )._updateMatrix(inner, reference, new THREE.Frustum(), viewport);

    for (const point of [
      new THREE.Vector3(18, 0, 2),
      new THREE.Vector3(25, 3, -6),
      new THREE.Vector3(4, 1, 12),
    ]) {
      const { outer, inner: fromStash } = shaderCoords(light.shadow.matrix, point);
      const direct = point.clone().applyMatrix4(reference);
      expect(fromStash.x).toBeCloseTo(direct.x, 6);
      expect(fromStash.y).toBeCloseTo(direct.y, 6);
      // Shared depth range: the inner tile's depth is the outer's.
      expect(direct.z).toBeCloseTo(outer.z, 6);
      // Outer in tile 0, inner in tile 1.
      expect(outer.x).toBeLessThan(0.5);
      expect(direct.x).toBeGreaterThan(0.5);
    }
    expect(light.shadow.matrix.elements[SHADOW_STASH.scale]).toBeCloseTo(80 / state.innerHalf, 9);
  });

  it('leaves the xyz rows a plain outer shadow matrix (what the sun shafts read)', () => {
    const { light } = rig();
    light.shadow.updateMatrices(light);
    const point = new THREE.Vector3(10, 0, -4);
    const e = light.shadow.matrix.elements;
    const x = e[0] * point.x + e[4] * point.y + e[8] * point.z + e[12];
    // The fitted centre maps to the middle of tile 0 in x.
    expect(x).toBeGreaterThan(0.2);
    expect(x).toBeLessThan(0.3);
  });

  it('carries the filter flag and clears the stash with one cascade', () => {
    const { light, state, uninstall } = rig();
    state.smoothFilter = false;
    state.enabled = false;
    light.shadow.updateMatrices(light);
    const e = light.shadow.matrix.elements;
    expect(e[SHADOW_STASH.mode]).toBe(STOCK_FILTER_MODE);
    expect(e[SHADOW_STASH.scale]).toBe(0);
    uninstall();
    expect(light.shadow.getViewportCount()).toBe(1);
    expect(light.shadow.matrix.elements[SHADOW_STASH.mode]).toBe(1);
  });

  it('snaps on the inset viewport the box is actually drawn into', () => {
    const viewport = cascadeViewport(1, 2048, new THREE.Vector4());
    // WebGLShadowMap draws tile i into mapSize * viewport, in whole pixels.
    expect(cascadeBoxTexels(2048, true)).toBeCloseTo(2048 * viewport.z, 9);
    expect(cascadeBoxTexels(2048, true)).toBe(2036);
    expect(cascadeBoxTexels(2048, false)).toBe(2048);
  });
});
