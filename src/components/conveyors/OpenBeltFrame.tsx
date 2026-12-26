import React from 'react';
import type * as THREE from 'three';
import {
  beltRunOf,
  createBeltFrame,
  createBeltLoop,
  createBeltRollers,
  join,
  SLIM_BELT,
} from './beltFrameCraft';
import { beltCovers, beltGuides } from './beltGuides';
import { CONVEYOR_MATERIALS } from './conveyorSurfaces';

interface OpenBelt {
  readonly frame: THREE.BufferGeometry;
  readonly rollers: THREE.BufferGeometry;
  readonly loop: THREE.BufferGeometry;
}

const built = new Map<number, OpenBelt>();

/** The parts of a belt of this length, made once and kept. */
function openBelt(length: number): OpenBelt {
  let parts = built.get(length);
  if (!parts) {
    const run = beltRunOf(length);
    parts = {
      frame: createBeltFrame(run),
      rollers: createBeltRollers(run),
      loop: createBeltLoop(run),
    };
    if (SLIM_BELT) {
      parts = {
        ...parts,
        frame: join([parts.frame, ...beltCovers(run)], parts.frame.name),
        rollers: join([parts.rollers, ...beltGuides(run)], parts.rollers.name),
      };
    }
    built.set(length, parts);
  }
  return parts;
}

/** The rubber of one belt as a closed loop, attached to the mesh that scrolls it (B10). */
export const BeltLoop: React.FC<{ length: number }> = ({ length }) => (
  <primitive object={openBelt(length).loop} attach="geometry" dispose={null} />
);

/** The lattice and idlers of one belt, in place of its solid box (B10). */
export const OpenBeltFrame: React.FC<{ length: number }> = React.memo(({ length }) => {
  const { frame, rollers } = openBelt(length);
  return (
    <>
      <mesh
        name="belt-frame"
        geometry={frame}
        material={CONVEYOR_MATERIALS.paintedMediumGray}
        dispose={null}
      />
      <mesh
        name="belt-idlers"
        geometry={rollers}
        material={CONVEYOR_MATERIALS.steel}
        dispose={null}
      />
    </>
  );
});
OpenBeltFrame.displayName = 'OpenBeltFrame';
