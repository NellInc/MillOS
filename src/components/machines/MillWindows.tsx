import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { MachineData } from '../../types';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { artOn } from '../../runtime/artSwitches';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  createStockMaterial,
  STOCK_METRES,
  STOCK_STRIP,
  stockPicture,
  stockRunAttribute,
} from '../flow/grainPicture';
import { readSpoutPort, type PortReading } from '../flow/spoutTraffic';
import { machineSway } from '../trouble/machineSway';
import { millOn } from '../../constants/millFinish';
import { dressLivery } from './liveryFinish';
import { createMillStandGeometry } from './millBankGeometry';
import {
  createMillDrive,
  fastRollAngle,
  slowRollAngle,
  TOTAL_DROP,
  WHEAT_DROP,
  type MillDrive,
} from './millDrive';
import {
  createMillFallGeometry,
  createMillPaneGeometry,
  createMillRollGeometry,
  createMillWindowRoomGeometry,
  MILL_FALLS,
  MILL_ROLLS,
} from './millWindowGeometry';

/** The banks' doors have windows (B3). They hang on the banks' own doors, so they need B11. */
export const MILL_WINDOWS_ON = MILL_BANKS_ON && artOn('B3');

/** The casing with its doors glazed, for a page that shows windows. */
export const GLAZED_STAND = MILL_WINDOWS_ON
  ? dressLivery(createMillStandGeometry(false, true))
  : null;
/** The same without what is a pixel or two from across the hall: screws, handles, hinges, bolts. */
// ART finMills: the second condition goes when finMills is on for good
export const GLAZED_STAND_MID =
  MILL_WINDOWS_ON && millOn(2) ? dressLivery(createMillStandGeometry(false, true, true)) : null;

const PANE_GLASS = {
  color: '#d5e6e4',
  metalness: 0.1,
  roughness: 0.08,
  envMapIntensity: 2.6,
  opacity: 0.15,
  transparent: true,
  depthWrite: false,
} as const;

/** Windows that glow less than the lamps over them, with a heap under each fall. */
const SOFT = millOn(2);

const _matrix = new THREE.Matrix4();
const _none = new THREE.Matrix4().makeScale(0, 0, 0);
const WHEAT = new THREE.Color('#ffffff');
/** Maize through the same picture: rounder in life, but at this size it is the colour that tells. */
const MAIZE = new THREE.Color('#ffd873');
const _colour = new THREE.Color();
const FALLS = [
  { ...MILL_FALLS.wheat, start: 0, strip: STOCK_STRIP.fallingWheat },
  { ...MILL_FALLS.meal, start: WHEAT_DROP, strip: STOCK_STRIP.meal },
] as const;

/** Every moving thing behind the glass, for `mills` in their order. */
export function createMillWindows(mills: readonly MachineData[]) {
  const stands = mills.length * MILL_BANK.machines;
  const map = stockPicture();
  const steel = createStockMaterial(map, {
    metalness: 0.5,
    roughness: 0.46,
    ...(SOFT ? { lamp: 0.2, gleam: 0.7 } : { lamp: 0.34, gleam: 1.1 }), // ART finMills: the second
  });
  const loose = createStockMaterial(map, { lamp: SOFT ? 0.24 : 0.36 }); // ART finMills: 0.36
  const glassFinish = new THREE.MeshStandardMaterial(PANE_GLASS);
  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    run: boolean
  ) => {
    if (run) geometry.setAttribute('stockRun', stockRunAttribute(count));
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.receiveShadow = true;
    return mesh;
  };
  const rolls = add('mill-window-rolls', createMillRollGeometry(), steel, stands * 2, true);
  const falls = add(
    'mill-window-falls',
    createMillFallGeometry(),
    loose,
    stands * FALLS.length,
    true
  );
  const rooms = add('mill-window-rooms', createMillWindowRoomGeometry(), loose, stands, true);
  const panes = add('mill-window-panes', createMillPaneGeometry(), glassFinish, stands, false);
  const meshes = [rolls, falls, rooms, panes];
  const box = new THREE.Box3();
  for (const { position } of mills)
    box.expandByPoint(new THREE.Vector3(position[0], position[1] + 1, position[2]));
  box.expandByScalar(MILL_BANK.plinth.length / 2);
  for (const mesh of meshes) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  }
  const bands = falls.geometry.getAttribute('stockRun');

  /** One bank, as its drive has it now. `open` is the machine a cutaway has taken off. */
  function write(bank: number, mill: MachineData, drive: MillDrive, shake: number, open: boolean) {
    const [x, y, z] = mill.position;
    for (let i = 0; i < MILL_BANK.machines; i++) {
      const stand = bank * MILL_BANK.machines + i;
      const atX = x + MILL_BANK.offsets[i];
      const gone = open && i === 0;
      // The three machines are on one shaft line but were never set to the same tooth.
      const set = stand * 0.7;
      for (let r = 0; r < 2; r++) {
        const [ry, rz] = r ? MILL_ROLLS.lower : MILL_ROLLS.upper;
        const angle = r ? slowRollAngle(drive.turned) : fastRollAngle(drive.turned);
        if (gone) rolls.setMatrixAt(stand * 2 + r, _none);
        else
          rolls.setMatrixAt(
            stand * 2 + r,
            _matrix.makeRotationX(angle + set + r).setPosition(atX, y + ry + shake, z + rz)
          );
      }
      for (let f = 0; f < FALLS.length; f++) {
        const { from, to, z: plane, start } = FALLS[f];
        const index = stand * FALLS.length + f;
        const tail = Math.max(0, drive.last * TOTAL_DROP - start);
        const long = Math.min(from - to, drive.front * TOTAL_DROP - start) - tail;
        if (gone || long <= 0.001) falls.setMatrixAt(index, _none);
        else
          falls.setMatrixAt(
            index,
            _matrix
              .makeScale(1, long, f && SOFT ? 2.2 : 1)
              .setPosition(atX, y + shake + from - tail, z + plane)
          );
        bands.setY(index, (drive.fallen / STOCK_METRES.down + stand * 0.381966 + f * 0.27) % 1);
      }
      if (gone) _matrix.copy(_none);
      else _matrix.makeTranslation(atX, y + shake, z);
      rooms.setMatrixAt(stand, _matrix);
      panes.setMatrixAt(stand, _matrix);
    }
  }
  function tint(bank: number, maize: number) {
    _colour.copy(WHEAT).lerp(MAIZE, maize);
    for (let i = 0; i < MILL_BANK.machines * FALLS.length; i++)
      falls.setColorAt(bank * MILL_BANK.machines * FALLS.length + i, _colour);
    if (falls.instanceColor) falls.instanceColor.needsUpdate = true;
  }
  function sent() {
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    bands.needsUpdate = true;
  }
  function dispose() {
    for (const mesh of meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    for (const material of [steel, loose, glassFinish]) material.dispose();
  }
  for (let i = 0; i < bands.count; i++) bands.setX(i, FALLS[i % FALLS.length].strip);
  // In their places from the start: an instance nobody has placed stands at the hall's middle.
  mills.forEach((mill, bank) => {
    tint(bank, 0);
    write(bank, mill, createMillDrive(), 0, false);
  });
  return { meshes, falls, write, tint, sent, dispose };
}

export function MillWindows({
  mills,
  drives,
  inspectionId,
  farRef,
}: {
  readonly mills: readonly MachineData[];
  readonly drives: ReadonlyMap<string, MillDrive>;
  readonly inspectionId: string | null;
  /** True while the banks are drawn as their plain far shapes, with the covers shut. */
  readonly farRef: RefObject<boolean>;
}) {
  const stock = useGraphicsStore((state) => state.graphics.enableGrainFlow);
  const layout = mills.map(({ id, position }) => `${id}@${position.join()}`).join('|');
  // Keyed by the layout, not by `mills`: a status tick makes a new array.
  const windows = useMemo(() => createMillWindows(mills), [layout]);
  useEffect(() => () => windows.dispose(), [windows]);
  const seen = useMemo(
    () => ({ marks: new Float64Array(mills.length * 4).fill(Number.NaN), open: '', plant: -1 }),
    [windows]
  );
  const reading = useMemo<PortReading>(() => ({ kgPerSecond: 0, maizeFraction: 0 }), []);

  useFrame(() => {
    const far = farRef.current;
    for (const mesh of windows.meshes) mesh.visible = !far;
    windows.falls.visible = !far && stock;
    if (far) return;
    const { network, simulationTime } = useMaterialFlowStore.getState();
    const asked = simulationTime !== seen.plant;
    seen.plant = simulationTime;
    const open = inspectionId ?? '';
    let dirty = open !== seen.open;
    seen.open = open;
    for (let bank = 0; bank < mills.length; bank++) {
      const mill = mills[bank];
      const drive = drives.get(mill.id);
      if (!drive) continue;
      if (asked) {
        readSpoutPort(
          { family: 'intake', fromMachineId: '', toMachineId: mill.id },
          network.segments,
          reading
        );
        if (reading.kgPerSecond > 0) windows.tint(bank, reading.maizeFraction);
      }
      const shake = machineSway(mill.id).y;
      const at = bank * 4;
      const { marks } = seen;
      if (
        marks[at] !== drive.turned ||
        marks[at + 1] !== drive.fallen ||
        marks[at + 2] !== drive.front - drive.last ||
        marks[at + 3] !== shake
      ) {
        marks[at] = drive.turned;
        marks[at + 1] = drive.fallen;
        marks[at + 2] = drive.front - drive.last;
        marks[at + 3] = shake;
        dirty = true;
      }
    }
    if (!dirty) return;
    for (let bank = 0; bank < mills.length; bank++) {
      const mill = mills[bank];
      const drive = drives.get(mill.id);
      if (drive) windows.write(bank, mill, drive, machineSway(mill.id).y, mill.id === inspectionId);
    }
    windows.sent();
  });
  return (
    <>
      {windows.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </>
  );
}
