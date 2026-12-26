import { EffectPass, type DepthOfFieldEffect, type Pass } from 'postprocessing';
import { PerspectiveCamera, type Camera, type ShaderMaterial } from 'three';

/**
 * HOW FAR AWAY THE SCREEN EFFECTS THINK THINGS ARE.
 *
 * The effects library notes where the view begins and ends when a pass is made,
 * and never again. On foot, in a cab and on a close ride the view begins nearer
 * than from the air (`useFootSight.ts`, `Ride.tsx`), so an effect that measures
 * distance took a machine 5 m off for one at 20 m: sunbeams were drawn over what
 * stood in front of them, and depth of field blurred the wrong things.
 *
 * Two numbers a pass, written on the frame. `pass.mainCamera = camera` would do
 * the same and compile the shader again.
 */
export function carrySight(
  passes: readonly Pass[] | undefined,
  focus: DepthOfFieldEffect | null,
  camera: Camera
): void {
  if (!(camera instanceof PerspectiveCamera)) return;
  if (passes)
    for (const pass of passes)
      if (pass instanceof EffectPass) carry(pass.fullscreenMaterial as ShaderMaterial, camera);
  // Depth of field works out its blur in a material of its own.
  if (focus) carry(focus.cocMaterial, camera);
}

function carry({ uniforms }: ShaderMaterial, { near, far }: PerspectiveCamera): void {
  if (uniforms.cameraNear) uniforms.cameraNear.value = near;
  if (uniforms.cameraFar) uniforms.cameraFar.value = far;
}
