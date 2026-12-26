import React, { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { MachineData } from '../../types';
import { createRingHousingGeometry } from '../conveyors/ringPackerCraft';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { LIVERY } from './machineLivery';
import { dressLivery } from './liveryFinish';

/** `MACHINE_SELECT_DRAG_PX` in `CompactMachines.tsx`. */
const PICK_DRAG_PX = 4;

/**
 * The still part of the turning packer (B1): what stands where PACK LINE 1's
 * cabinet stood. The ring inside it is drawn with the line it feeds
 * (`conveyors/PalletLine.tsx`). It is picked as the cabinet was.
 */
export const RingPackerHousing: React.FC<{
  machine: MachineData;
  /** The inspection cutaway draws its own inside; this gets out of its way. */
  hidden: boolean;
  onSelect: (machine: MachineData) => void;
}> = ({ machine, hidden, onSelect }) => {
  const geometry = useMemo(() => dressLivery(createRingHousingGeometry()), []);
  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (hidden) return;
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
    <mesh
      name="ring-packer-housing"
      position={machine.position}
      visible={!hidden}
      geometry={geometry}
      material={LIVERY}
      castShadow
      receiveShadow
      userData={{ noStaticBatch: true }}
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
