import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { lineSackProduct } from '../../hooks/useSackProduct';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { getMillSackMaterial, MILL_SACK_PRODUCTS, millSackCuts } from '../../utils/millSack';
import type { MillSackProduct } from '../../utils/millSack';
import { ConveyorStockTooltip } from '../ConveyorStockTooltip';
import { useOutlineLod } from '../performance/outlineLod';
import {
  BELT_TOP,
  entryDistance,
  LINE_SACK,
  LINE_SACK_SCALE,
  LINE_SLOTS,
  packerOfSlot,
  sackLie,
  sackPlace,
  slotDistance,
  slotTrip,
  type SackLie,
  type SackPlace,
} from './sackPath';
import {
  createPackerSpurGeometry,
  createSackLiftGeometry,
  CURTAIN_MATERIAL,
  CURTAIN_STRIP,
  CURTAIN_STRIPS,
  CURTAIN_TOP,
  CURTAINS,
  SACK_CELL_MATERIAL,
} from './sackLift';
import { curtainSwing, NO_SACK, stripSwing } from './sackCurtain';
import { DispatchArm } from './DispatchArm';

/** What the line's drive tells the sacks, and what they tell it back. */
export interface SackLineDrive {
  readonly travel: number;
  readonly packerDischarging: readonly boolean[];
  sacksAboard: number;
}

/** Flours the mill packs on this line. Bran leaves in bulk. */
const PACKED: readonly MillSackProduct[] = MILL_SACK_PRODUCTS.filter(
  (product) => product !== 'bran'
);
const UP = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3(LINE_SACK_SCALE, LINE_SACK_SCALE, LINE_SACK_SCALE);
const ACROSS = new THREE.Vector3(1, 0, 0);
const stripTilt = new THREE.Quaternion();
const stripSize = new THREE.Vector3();
const counts = new Int16Array(PACKED.length);
const place: SackPlace = { x: 0, z: 0, heading: 0 };
const lie: SackLie = { along: 0, across: 0, yaw: 0 };
/** Round the whole line: spurs, both turns and the lift. */
const LINE_SPHERE = new THREE.Sphere(new THREE.Vector3(8, 1, 11), 38);
/** The last two curtains: into the lift, and out of it to the arm's table. */
const LIFT_CURTAIN = CURTAINS.length - 2;
const TABLE_CURTAIN = CURTAINS.length - 1;
/** Half the width that parts the strips: one sack on the belts, a pair of them at the table. */
const SACK_HALF = LINE_SACK.width / 2;
const PAIR_HALF = LINE_SACK.width;

/** A full sack gives a little under its own weight. */
const SACK_Y = BELT_TOP + LINE_SACK.height / 2 - 0.012;

interface Slot {
  distance: number;
  occupied: boolean;
  product: MillSackProduct;
}

/**
 * The sacks on the belts, from the packers to the lift. They move by exactly
 * the belt's own travel. A packer that stops sends none, so its share of the
 * line runs out, and the line stops once the last sack is off it.
 */
const LineSacks: React.FC<{
  drive: SackLineDrive;
  /** How far past the last curtain the pair coming out to the arm is. */
  tablePast: React.RefObject<number>;
}> = ({ drive, tablePast }) => {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const cuts = useMemo(() => PACKED.map((product) => millSackCuts(product, true, true)), []);
  const strips = useRef<THREE.InstancedMesh>(null);
  const tooltip = useRef<THREE.Group>(null);
  const travelled = useRef(0);
  const slots = useMemo<Slot[]>(() => {
    const product = lineSackProduct(useOperationsCampaignStore.getState());
    return Array.from({ length: LINE_SLOTS }, (_, slot) => ({
      distance: slotDistance(slot, 0),
      occupied: true,
      product,
    }));
  }, []);
  /** Which slot each drawn sack is, by product, for the pointer. */
  const drawn = useMemo(() => PACKED.map(() => new Int16Array(LINE_SLOTS)), []);
  /** How far past each curtain the sack is that moves it, and what it was hung by last. */
  const pasts = useMemo(() => new Float32Array(CURTAINS.length).fill(NO_SACK), []);
  const hung = useMemo(() => new Float32Array(CURTAINS.length).fill(NaN), []);
  const [hovered, setHovered] = useState<number | null>(null);
  const hoveredRef = useRef<number | null>(null);
  hoveredRef.current = hovered;

  /** Where a sack's label opens; `write` moves it on while the belt runs. */
  const labelAt = (index: number): [number, number, number] => {
    sackLie(index, slotTrip(index, travelled.current), lie);
    sackPlace(packerOfSlot(index), slots[index].distance + lie.along, lie.across, place);
    return [place.x, BELT_TOP + 0.9, place.z];
  };

  /** The sack that moves a curtain most has it. */
  const lean = (curtain: number, past: number) => {
    if (Math.abs(curtainSwing(past)) > Math.abs(curtainSwing(pasts[curtain])))
      pasts[curtain] = past;
  };
  const write = () => {
    pasts.fill(NO_SACK);
    counts.fill(0);
    let aboard = 0;
    for (let index = 0; index < LINE_SLOTS; index += 1) {
      const slot = slots[index];
      if (!slot.occupied) continue;
      const packer = packerOfSlot(index);
      sackLie(index, slotTrip(index, travelled.current), lie);
      if (!sackPlace(packer, slot.distance + lie.along, lie.across, place)) continue;
      aboard += 1;
      const group = PACKED.indexOf(slot.product);
      const mesh = meshes.current[group];
      if (!mesh) continue;
      position.set(place.x, SACK_Y, place.z);
      turn.setFromAxisAngle(UP, place.heading + lie.yaw);
      mesh.setMatrixAt(counts[group], matrix.compose(position, turn, size));
      drawn[group][counts[group]] = index;
      counts[group] += 1;
      if (index === hoveredRef.current)
        tooltip.current?.position.set(place.x, BELT_TOP + 0.9, place.z);
      // How far past a curtain it is, for the strips it pushes aside.
      const curtain = CURTAINS[packer];
      if (Math.abs(place.x - curtain.x) < 0.4 && place.heading > 3)
        lean(packer, curtain.z - place.z);
      else if (place.z > 37 && place.x < CURTAINS[LIFT_CURTAIN].x + 1.5)
        lean(LIFT_CURTAIN, CURTAINS[LIFT_CURTAIN].x - place.x);
    }
    for (let group = 0; group < counts.length; group += 1) {
      const mesh = meshes.current[group];
      if (!mesh) continue;
      mesh.count = counts[group];
      mesh.visible = counts[group] > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    drive.sacksAboard = aboard;
  };

  /** Hang each curtain, the strips over a sack lifted by it one by one. */
  const hangStrips = () => {
    const mesh = strips.current;
    if (!mesh) return;
    pasts[TABLE_CURTAIN] = tablePast.current;
    let changed = false;
    for (let c = 0; c < CURTAINS.length; c += 1) {
      if (hung[c] === pasts[c]) continue;
      const curtain = CURTAINS[c];
      hung[c] = pasts[c];
      changed = true;
      const wide = (curtain.half * 2) / CURTAIN_STRIPS;
      const load = c === TABLE_CURTAIN ? PAIR_HALF : SACK_HALF;
      for (let i = 0; i < CURTAIN_STRIPS; i += 1) {
        const across = (i - (CURTAIN_STRIPS - 1) / 2) * wide;
        const angle = stripSwing(pasts[c], across, load);
        turn.setFromAxisAngle(UP, curtain.heading);
        stripTilt.setFromAxisAngle(ACROSS, -angle);
        turn.multiply(stripTilt);
        position.set(
          curtain.x + across * Math.cos(curtain.heading),
          CURTAIN_TOP,
          curtain.z - across * Math.sin(curtain.heading)
        );
        stripSize.set(wide * 0.97, CURTAIN_TOP - BELT_TOP - 0.02, 1);
        mesh.setMatrixAt(c * CURTAIN_STRIPS + i, matrix.compose(position, turn, stripSize));
      }
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    for (const mesh of meshes.current) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.boundingSphere = LINE_SPHERE.clone();
    }
    hung.fill(NaN);
    write();
    hangStrips();
    strips.current?.computeBoundingSphere();
  }, []);

  useFrame(() => {
    if (!useGameSimulationStore.getState().isTabVisible) return;
    if (drive.travel > 0) advance();
    hangStrips();
  });
  useOutlineLod((group) => meshes.current[group], cuts);

  const advance = () => {
    const { travel, packerDischarging } = drive;
    travelled.current += travel;
    let product: MillSackProduct | null = null;
    for (let index = 0; index < LINE_SLOTS; index += 1) {
      const slot = slots[index];
      const before = slot.distance;
      slot.distance = slotDistance(index, travelled.current);
      const wrapped = slot.distance < before;
      // The lift has it.
      if (wrapped) {
        slot.occupied = false;
        if (index === hoveredRef.current) setHovered(null);
      }
      const packer = packerOfSlot(index);
      const entry = entryDistance(packer) - 0.2;
      if (slot.distance >= entry && (wrapped || before < entry)) {
        slot.occupied = packerDischarging[packer] ?? true;
        slot.product = product ??= lineSackProduct(useOperationsCampaignStore.getState());
      }
    }
    write();
  };

  return (
    <group name="line-sacks" userData={{ noStaticBatch: true }} dispose={null}>
      {PACKED.map((product, group) => (
        <instancedMesh
          key={product}
          name={`line-sacks-${product}`}
          ref={(mesh) => {
            meshes.current[group] = mesh;
          }}
          args={[cuts[group][0].geometry, getMillSackMaterial(), LINE_SLOTS]}
          castShadow
          receiveShadow
          onPointerOver={(event) => {
            event.stopPropagation();
            if (event.instanceId !== undefined) setHovered(drawn[group][event.instanceId]);
          }}
          onPointerOut={() => setHovered(null)}
        />
      ))}
      <instancedMesh
        name="sack-curtains"
        ref={strips}
        args={[CURTAIN_STRIP, CURTAIN_MATERIAL, CURTAINS.length * CURTAIN_STRIPS]}
        receiveShadow
      />
      {hovered !== null && (
        <group ref={tooltip} position={labelAt(hovered)}>
          <Html center distanceFactor={10}>
            <ConveyorStockTooltip />
          </Html>
        </group>
      )}
    </group>
  );
};

/** The line's own metalwork. */
const LineWork: React.FC = () => {
  const [spurs, lift] = useMemo(() => [createPackerSpurGeometry(), createSackLiftGeometry()], []);
  return (
    <>
      <mesh
        name="packer-spurs"
        geometry={spurs}
        material={SACK_CELL_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh
        name="sack-lift"
        geometry={lift}
        material={SACK_CELL_MATERIAL}
        castShadow
        receiveShadow
      />
    </>
  );
};

/** The mill's sacks from the packers to the pallet at the end of the belt (B2). */
export const SackLine: React.FC<{ drive: SackLineDrive }> = React.memo(({ drive }) => {
  const tablePast = useRef(NO_SACK);
  return (
    <group name="sack-line">
      <LineWork />
      <DispatchArm tablePast={tablePast} />
      <LineSacks drive={drive} tablePast={tablePast} />
    </group>
  );
});
