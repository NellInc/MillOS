import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { MachineData } from '../../types';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useProductionStore } from '../../stores/productionStore';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { machineFlowState } from '../../simulation/lineFlow';
import { plantTimeScale } from '../../simulation/pace';
import { DISTANCE_LOD } from '../performance/DistanceLod';
import { useMachinePlates } from './lowMachineParts';
import { LIVERY } from './machineLivery';
import {
  createMillBankControlsGeometry,
  createMillBankFrameGeometry,
  createMillBankWheelGeometry,
  createMillStandGeometry,
  MILL_BANK_WHEELS,
} from './millBankGeometry';
import { createMillBankNumbers } from './millBankLettering';
import { createMillDrive, slowRollAngle, stepMillDrive, type MillDrive } from './millDrive';
import { GLAZED_STAND, GLAZED_STAND_MID, MILL_WINDOWS_ON, MillWindows } from './MillWindows';
import { dressLivery } from './liveryFinish';

/** Built once with the module, and only for a page that shows banks. */
export const MILL_BANK_PARTS = MILL_BANKS_ON
  ? {
      stand: dressLivery(createMillStandGeometry()),
      standFar: dressLivery(createMillStandGeometry(true)),
      frame: dressLivery(createMillBankFrameGeometry()),
      wheel: dressLivery(createMillBankWheelGeometry()),
      controls: dressLivery(createMillBankControlsGeometry()),
    }
  : null;

/**
 * From here on a hand wheel is under two pixels: the yards and the dock ends
 * look into the hall from 75 m and more, and are shown the plain casings.
 */
export const MILL_BANK_FAR = 65;
/**
 * From here on, to the nearest bank's middle, a door's screws and hinges are a pixel or
 * two that would only glitter. A step back and forth does not change them each time.
 */
export const MILL_BANK_MID = { from: 18, until: 16.5 } as const;

/** Pointers test this plain casing, never the drawn one: it is asked on every move. */
const STAND_PROXY = new THREE.BoxGeometry(MILL_BANK.pitch, 2.2, 1.7).translate(0, 1.1, 0);
export function raycastMillStand(
  this: THREE.InstancedMesh,
  raycaster: THREE.Raycaster,
  hits: THREE.Intersection[]
) {
  const drawn = this.geometry;
  this.geometry = STAND_PROXY;
  try {
    THREE.InstancedMesh.prototype.raycast.call(this, raycaster, hits);
  } finally {
    this.geometry = drawn;
  }
}

/** Each machine answers for the numbered mill it belongs to, in instance order. */
export const millStandOwners = (mills: readonly MachineData[]): MachineData[] =>
  mills.flatMap((mill) => MILL_BANK.offsets.map(() => mill));

const _matrix = new THREE.Matrix4();
const _turn = new THREE.Matrix4();
const _wheels = [MILL_BANK_WHEELS.drive, MILL_BANK_WHEELS.motor].map((wheel) => ({
  side: MILL_BANK_WHEELS.side,
  ...wheel,
}));
export const MILL_BANK_WHEEL_COUNT = _wheels.length;
/** The wheel is drawn 0.2 deep for a radius of one: 6 cm of rim on the floor. */
const WHEEL_DEPTH = 0.3;

/**
 * One bank's moving parts for one frame: the three casings ride the mill's
 * own shake, and the belt wheels turn with its rolls (`spin`, the upper roll's
 * angle), the small one faster in the ratio of the two rims.
 */
export function writeMillBankPose(
  stands: THREE.InstancedMesh | null,
  wheels: THREE.InstancedMesh | null,
  bank: number,
  machine: MachineData,
  shake: number,
  spin: number
) {
  const [x, y, z] = machine.position;
  if (stands) {
    const hidden = stands.userData.inspectionHiddenIndices as Set<number> | undefined;
    for (let i = 0; i < MILL_BANK.machines; i += 1) {
      const index = bank * MILL_BANK.machines + i;
      if (hidden?.has(index)) _matrix.makeScale(0, 0, 0);
      else _matrix.identity();
      stands.setMatrixAt(index, _matrix.setPosition(x + MILL_BANK.offsets[i], y + shake, z));
    }
  }
  if (!wheels) return;
  for (let i = 0; i < _wheels.length; i += 1) {
    const { side, radius } = _wheels[i];
    _turn.makeRotationX((spin * MILL_BANK_WHEELS.drive.radius) / radius);
    _matrix.makeScale(WHEEL_DEPTH, radius, radius).multiply(_turn);
    _matrix.setPosition(x + side * MILL_BANK_WHEELS.x, y + _wheels[i].y, z + _wheels[i].z);
    wheels.setMatrixAt(bank * _wheels.length + i, _matrix);
  }
}

/** The bank's still parts: one plinth, trunk and belt guard, and one set of controls. */
export function MillBankFixtures({
  mills,
  standRef,
  wheelRef,
  inspectionId,
}: {
  readonly mills: readonly MachineData[];
  readonly standRef: RefObject<THREE.InstancedMesh | null>;
  readonly wheelRef: RefObject<THREE.InstancedMesh | null>;
  readonly inspectionId: string | null;
}) {
  const frameRef = useRef<THREE.InstancedMesh>(null);
  const controlsRef = useRef<THREE.InstancedMesh>(null);
  const turned = useRef<number[]>([]);
  useLayoutEffect(() => {
    turned.current.length = 0; // a new roster has laid the wheels out again, at rest
    mills.forEach((mill, index) => {
      _matrix.identity().setPosition(...mill.position);
      frameRef.current?.setMatrixAt(index, _matrix);
      // The controls stand on the machine a cutaway opens, so they go with it.
      if (mill.id === inspectionId) _matrix.scale(new THREE.Vector3(0, 0, 0));
      controlsRef.current?.setMatrixAt(index, _matrix);
    });
    for (const mesh of [frameRef.current, controlsRef.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [mills, inspectionId]);
  // The number is machine detail, as every other plate in the hall is.
  const detail = useMachinePlates();
  const layout = mills.map(({ id, position }) => `${id}@${position.join()}`).join('|');
  // Keyed by the layout, not by `mills`: a status tick makes a new array.
  const numbers = useMemo(
    () => (detail ? dressLivery(createMillBankNumbers(mills)) : null),
    [layout, detail]
  );
  useEffect(() => () => numbers?.dispose(), [numbers]);
  // Low keeps the shut doors.
  const glazed = useGraphicsStore((state) => state.graphics.quality !== 'low') && MILL_WINDOWS_ON;
  const reducedMotion = useReducedMotion();
  const drives = useMemo(
    () => new Map<string, MillDrive>(mills.map(({ id }) => [id, createMillDrive()])),
    [layout]
  );
  const farRef = useRef(false);
  const midRef = useRef(false);
  useFrame(({ camera }, delta) => {
    if (!MILL_BANK_PARTS) return;
    // Rolls, wheels and wheat run on the drawn clock, at the line's own rate (D-114):
    // the plant's clock moves twice a second, and what it turned moved in jumps.
    const game = useGameSimulationStore.getState();
    const production = useProductionStore.getState();
    const { machineBuffers } = useMaterialFlowStore.getState();
    const plantRate = reducedMotion ? 0 : plantTimeScale(game.gameSpeed);
    const line = selectSafetyHoldActive(game) ? 0 : production.productionSpeed;
    let moved = false;
    for (let i = 0; i < mills.length; i++) {
      const drive = drives.get(mills[i].id);
      if (!drive) continue;
      const working =
        line > 0 &&
        machineFlowState(mills[i].id, production.machines, machineBuffers) === 'operating';
      stepMillDrive(drive, delta, plantRate, working ? line : 0);
      if (reducedMotion) {
        drive.front = working ? 1 : 0;
        drive.last = 0;
      }
      if (turned.current[i] === drive.turned) continue;
      turned.current[i] = drive.turned;
      writeMillBankPose(null, wheelRef.current, i, mills[i], 0, slowRollAngle(drive.turned));
      moved = true;
    }
    if (moved && wheelRef.current) wheelRef.current.instanceMatrix.needsUpdate = true;
    let nearest = Infinity;
    for (const { position } of mills)
      nearest = Math.min(
        nearest,
        Math.hypot(
          camera.position.x - position[0],
          camera.position.y - position[1],
          camera.position.z - position[2]
        )
      );
    const far = DISTANCE_LOD.enabled && nearest > MILL_BANK_FAR;
    farRef.current = far;
    midRef.current = nearest > (midRef.current ? MILL_BANK_MID.until : MILL_BANK_MID.from);
    const mid = DISTANCE_LOD.enabled && midRef.current ? GLAZED_STAND_MID : null;
    const near = glazed && GLAZED_STAND ? (mid ?? GLAZED_STAND) : MILL_BANK_PARTS.stand;
    if (standRef.current) standRef.current.geometry = far ? MILL_BANK_PARTS.standFar : near;
    if (wheelRef.current) wheelRef.current.visible = !far;
    if (controlsRef.current) controlsRef.current.visible = !far;
  });
  if (!MILL_BANK_PARTS || mills.length === 0) return null;
  return (
    <>
      <instancedMesh
        name="mill-bank-frames"
        ref={frameRef}
        args={[MILL_BANK_PARTS.frame, LIVERY, mills.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        name="mill-bank-controls"
        ref={controlsRef}
        args={[MILL_BANK_PARTS.controls, LIVERY, mills.length]}
        receiveShadow
      />
      <instancedMesh
        name="mill-bank-belt-wheels"
        ref={wheelRef}
        args={[MILL_BANK_PARTS.wheel, LIVERY, mills.length * MILL_BANK_WHEEL_COUNT]}
        receiveShadow
      />
      {glazed && (
        <MillWindows mills={mills} drives={drives} inspectionId={inspectionId} farRef={farRef} />
      )}
      {numbers && (
        <mesh name="mill-bank-numbers" geometry={numbers} material={LIVERY} receiveShadow />
      )}
    </>
  );
}
