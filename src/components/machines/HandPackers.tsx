import React, { useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { MachineData } from '../../types';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { castBigPieces, drawAll } from './castBig';
import { createHandPackerGeometry } from './handPacker';
import { dressLivery } from './liveryFinish';
import { LIVERY } from './machineLivery';

/** `MACHINE_SELECT_DRAG_PX` in `CompactMachines.tsx`. */
const PICK_DRAG_PX = 4;
/** Pointers test this plain box, not the drawn shape: they ask on every move. */
const PROXY = new THREE.BoxGeometry(2.3, 2.9, 2.2).translate(0, 1.6, 0);
let shape: THREE.BufferGeometry | null = null;

function raycastPacker(
  this: THREE.InstancedMesh,
  raycaster: THREE.Raycaster,
  hits: THREE.Intersection[]
) {
  const drawn = this.geometry;
  this.geometry = PROXY;
  try {
    THREE.InstancedMesh.prototype.raycast.call(this, raycaster, hits);
  } finally {
    this.geometry = drawn;
  }
}

/**
 * PACK LINES 2 AND 3 as one draw (`endHall`, `handPacker.ts`), in place of the
 * cabinet, its covers, fittings and hoses. Picked as the cabinets were.
 */
export const HandPackers: React.FC<{
  packers: readonly MachineData[];
  /** The cutaway draws its own inside: that one is left out. */
  inspectionId: string | null;
  onSelect: (machine: MachineData) => void;
}> = ({ packers, inspectionId, onSelect }) => {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => (shape ??= dressLivery(createHandPackerGeometry())), []);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const matrix = new THREE.Matrix4();
    packers.forEach(({ position }, i) =>
      mesh.current?.setMatrixAt(i, matrix.makeTranslation(...position))
    );
    mesh.current.computeBoundingSphere();
    packers.forEach(({ id }, i) => {
      if (id === inspectionId) mesh.current?.setMatrixAt(i, matrix.makeScale(0, 0, 0));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [packers, inspectionId]);
  const pick = (event: ThreeEvent<MouseEvent>) => {
    const machine = event.instanceId === undefined ? undefined : packers[event.instanceId];
    if (!machine || machine.id === inspectionId) return;
    event.stopPropagation();
    // As the other machines: not at the end of a drag, and not on a walk.
    if (
      event.delta > PICK_DRAG_PX ||
      document.pointerLockElement ||
      useProcessInspectionStore.getState().fromWalk
    )
      return;
    onSelect(machine);
  };
  return (
    <instancedMesh
      name="hand-packers"
      ref={mesh}
      args={[geometry, LIVERY, packers.length]}
      castShadow
      receiveShadow
      onBeforeShadow={castBigPieces}
      onAfterShadow={drawAll}
      raycast={raycastPacker}
      onClick={pick}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    />
  );
};
