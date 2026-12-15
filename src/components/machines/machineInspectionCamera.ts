import * as THREE from 'three';
import type { Vec3Tuple } from '../../constants/siteLayout';

export type MachineInspectionCameraKind = 'mill' | 'sifter' | 'packer' | 'silo';

export interface MachineInspectionCameraPose {
  readonly eye: [number, number, number];
  readonly target: [number, number, number];
  /** Vertical lens that frames the stage's subject at the eye's distance. */
  readonly fov: number;
}

/**
 * Turn of the cutaway about its own vertical axis; its open face is local +z.
 * The silos stand in a row along z, 13 m apart with a 1 m gap, so a lesson
 * framed along the row looked through the next silo up it. A silo's cut turns
 * a quarter to face +x, the open yard side away from the mill hall (x <= 40),
 * and its eye stands on that side. Working if no silo lesson's eye is inside,
 * or looks through, a neighbouring silo.
 */
export function machineInspectionYaw(kind: MachineInspectionCameraKind): number {
  return kind === 'silo' ? Math.PI / 2 : 0;
}

/**
 * A cutaway temporarily borrows the eye. Frame the subject in the clear
 * space next to WalkInspectionCard, keeping its proportions after resize.
 * No orbit target, preset, lift position or player heading is rewritten.
 */
export function borrowInspectionLens(
  camera: THREE.PerspectiveCamera,
  pose: MachineInspectionCameraPose,
  width: number,
  height: number
) {
  const position = camera.position.clone();
  const rotation = camera.quaternion.clone();
  const { fov, zoom, aspect } = camera;
  const view = camera.view && { ...camera.view };
  const right = width >= 680 ? Math.min(352, width * 0.42) : 0;
  const bottom = right ? 0 : height / 2;
  const clearSpan = Math.max(1, Math.min(width - right, height - bottom));
  camera.position.fromArray(pose.eye);
  camera.lookAt(...pose.target);
  camera.zoom = 1;
  camera.fov = THREE.MathUtils.radToDeg(
    2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)) * height) / clearSpan)
  );
  camera.setViewOffset(width, height, right / 2, bottom / 2, width, height);
  camera.updateMatrixWorld();
  return () => {
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
    camera.fov = fov;
    camera.zoom = zoom;
    // R3F may already have applied the next viewport before the cleanup.
    if (camera.aspect === width / height) camera.aspect = aspect;
    camera.view = view;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
}

/**
 * Where a cutaway lesson puts the camera for one stage, in world metres.
 * Pure, so the framing can be checked against the site without a Canvas.
 */
export function machineInspectionCamera(
  kind: MachineInspectionCameraKind,
  stage: number,
  position: Vec3Tuple,
  scale: Vec3Tuple
): MachineInspectionCameraPose {
  const targets: Vec3Tuple[] =
    kind === 'silo'
      ? [
          [0, 8.1, 0],
          [0, 8.5, 0],
          [0, 4, 0],
          [0, 1.4, 0],
        ]
      : kind === 'mill'
        ? [
            [0, 5.3, 0],
            [0, 2.6, 0],
            [0, 2.1, 0],
            [0, 0.9, 0],
          ]
        : kind === 'sifter'
          ? [
              [0, 5.7, 0],
              [0, 3.2, 0],
              [0, 2.5, 0],
              [0, 0.7, 0],
            ]
          : [
              [0, 5.5, 0],
              [0, 3.8, 0],
              [0, 3.07, 0],
              [0, 1.6 / scale[1], 1.9 / scale[2]],
            ];
  const target = new THREE.Vector3(...targets[stage])
    .multiply(new THREE.Vector3(...scale))
    .add(new THREE.Vector3(...position));
  const size =
    kind === 'silo'
      ? // The level can be anywhere on the graduated wall. Frame its full
        // range without taking the camera back as grain enters or leaves.
        Math.max(5.4 * scale[0], (stage === 0 ? 18.6 : stage === 1 ? 14.8 : 5.5) * scale[1])
      : kind === 'sifter'
        ? 3.9
        : (kind === 'mill' || kind === 'packer') && stage === 2
          ? 2.45
          : 3;
  const distance = Math.max(15.5, size * 1.5);
  const eye = target.clone().add(
    new THREE.Vector3(
      ...(kind === 'mill' && stage === 2
        ? // Higher for the second question: both flutes and the gap between
          // the rolls have to be visible at the same time.
          ([0.74, 1.9, 0.63] as const)
        : kind === 'mill' && stage === 1
          ? ([0.6, 1.7, 1] as const)
          : kind === 'packer' && stage === 2
            ? // Look over the filling hose onto the slide and the throat.
              ([0.36, 0.38, 1] as const)
            : kind === 'silo'
              ? // Square to the turned cut, edged towards +z so the nearest
                // silo's eye clears the maintenance garage at z <= 6.15.
                ([1, 0.14, 0.19] as const)
              : ([0.19, 0.14, 1] as const))
    )
      .normalize()
      .multiplyScalar(distance)
  );
  return {
    eye: eye.toArray(),
    target: target.toArray(),
    fov: THREE.MathUtils.radToDeg(2 * Math.atan(size / (2 * distance))),
  };
}
