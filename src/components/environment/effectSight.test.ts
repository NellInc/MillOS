import { DepthOfFieldEffect, EffectPass } from 'postprocessing';
import { PerspectiveCamera, Vector3, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_DEPTH, FOOT_SIGHT_NEAR } from '../../constants/renderLayers';
import { SEAT_SIGHT_NEAR } from '../../constants/forkliftSeatView';
import { carrySight } from './effectSight';
import { SunShaftEffect } from './SunShafts';

/** How far off a surface is by an effect's own sums, from the depth the card holds for it. */
const readAs = (material: ShaderMaterial, camera: PerspectiveCamera, metres: number) => {
  const depth = new Vector3(0, 0, -metres).applyMatrix4(camera.projectionMatrix).z * 0.5 + 0.5;
  const near = material.uniforms.cameraNear.value as number;
  const far = material.uniforms.cameraFar.value as number;
  return (near * far) / (far - (far - near) * depth);
};

describe('the screen effects and where the view begins', () => {
  it.each([
    ['on foot', FOOT_SIGHT_NEAR],
    ['in a cab', SEAT_SIGHT_NEAR],
  ])('measures distance rightly %s, and again from the air', (_, near) => {
    const camera = new PerspectiveCamera(65, 16 / 9, CAMERA_DEPTH.near, CAMERA_DEPTH.far);
    const beams = new EffectPass(camera, new SunShaftEffect());
    const focus = new DepthOfFieldEffect(camera);
    const materials = [beams.fullscreenMaterial as ShaderMaterial, focus.cocMaterial];
    const compiled = materials.map((material) => material.version);
    const look = (from: number) => {
      camera.near = from;
      camera.updateProjectionMatrix();
    };
    look(near);
    // What the library does by itself: 5 m is taken for a good deal more.
    for (const material of materials) expect(readAs(material, camera, 5)).toBeGreaterThan(15);
    for (const from of [near, CAMERA_DEPTH.near]) {
      look(from);
      carrySight([beams], focus, camera);
      for (const material of materials)
        for (const metres of [2, 5, 20])
          expect(readAs(material, camera, metres)).toBeCloseTo(metres, 2);
    }
    // And without asking the card for another shader.
    expect(materials.map((material) => material.version)).toEqual(compiled);
  });
});
