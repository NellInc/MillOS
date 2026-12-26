/**
 * The grain lorry's own parts on the tractor cab (art entry D6; shapes in
 * `tipperBody.ts`, times in `grainTipMotion.ts`):
 *
 *   GrainLorryBody   chassis, tipping body with its wheat, sheet, tailgate and ram
 *   GrainLorryFar    the same body for the lorry seen from across the valley
 *
 * Both read `GRAIN_INTAKE_NOW` and `LORRY_NOW`, which TruckBay writes as it steps the truck.
 */
import { useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DECAL_OFFSET } from '../../constants/renderLayers';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lampsLightGround } from '../exterior/ValleyLamps';
import { BUSINESS_BRANDS, heritagePrintSize } from '../scenery/HeritageSignage';
import { useDrawnFromTheStart } from './drawnFromTheStart';
import { paintEarOfWheat } from './grainBadge';
import { GRAIN_INTAKE_NOW, TIPPER } from './grainTipMotion';
import { joinParts, type HollowLamp } from './hollowTrailerParts';
import {
  poseSheet,
  SHEET_COLOUR,
  SHEET_PIVOT,
  sheetArms,
  sheetCloth,
  sheetOver,
} from './loadSheet';
import { LORRY_NOW } from './lorryNow';
import {
  createLoadGeometry,
  gateAngle,
  poseRam,
  ramTube,
  TIPPER_BOARD,
  TIPPER_GATE,
  TIPPER_RAM,
  tipperBox,
  tipperChassis,
  tipperGate,
  tipperLamps,
  writeLoad,
} from './tipperBody';
import { createHeapMaterial, lampLightWheat } from './wheatFinish';

const BODY_MATERIAL = applyVehicleSurface(
  new THREE.MeshPhysicalMaterial({
    name: 'grain-lorry-body',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.3,
  }),
  { grime: 0.5, grimeCeiling: 2.3, weatherWet: true }
);
const CHASSIS_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'grain-lorry-chassis',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.62,
    metalness: 0,
  }),
  'vehicle',
  { weatherWet: true }
);
const RAM_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'grain-lorry-ram',
  color: '#c3cace',
  roughness: 0.24,
  metalness: 0.9,
});
const LAMPS: readonly HollowLamp[] = ['brake', 'reverse', 'left-signal', 'right-signal'];

/** The haulier's name on both sides, and the number plate under the tail: one sheet of print. */
function usePrint(plateNumber: string) {
  const artwork = useTexture(BUSINESS_BRANDS.grainCo.primary);
  const print = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 384;
    const boardRows = 270;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = BUSINESS_BRANDS.grainCo.field;
      context.fillRect(0, 0, 1024, boardRows);
      const image = artwork.image as { width: number; height: number };
      const [w, h] = heritagePrintSize(930, 190, image.width, image.height);
      context.drawImage(artwork.image as CanvasImageSource, 512 - w / 2, 122 - h / 2, w, h);
      paintEarOfWheat(context, 512 - w / 2, 122 - h / 2, w);
      context.fillStyle = '#d5a429';
      context.fillRect(46, 240, 932, 6);
      context.fillStyle = '#e3bb2e';
      context.fillRect(0, boardRows, 1024, 384 - boardRows);
      context.fillStyle = '#16191a';
      context.font = '700 92px Inter, Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(plateNumber, 256, boardRows + 60, 470);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const { y, z, width, height, x } = TIPPER_BOARD;
    const cut = 1 - boardRows / 384;
    const region = (g: THREE.BufferGeometry, u: [number, number], v: [number, number]) => {
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i += 1)
        uv.setXY(i, u[0] + (u[1] - u[0]) * uv.getX(i), v[0] + (v[1] - v[0]) * uv.getY(i));
      return g;
    };
    const boards = joinParts(
      [-1, 1].map((side) =>
        region(new THREE.PlaneGeometry(width, height), [0, 1], [cut + 0.004, 1])
          .rotateY((side * Math.PI) / 2)
          .translate(side * (x + 0.004), y, z)
      ),
      'grain-lorry-boards'
    );
    const plate = region(new THREE.PlaneGeometry(0.58, 0.13), [0, 0.5], [0.004, cut - 0.004])
      .rotateY(Math.PI)
      .translate(0, 0.72, -3.444);
    const material = applyWorldSurface(
      new THREE.MeshStandardMaterial({
        name: 'grain-lorry-print',
        map: texture,
        roughness: 0.86,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: DECAL_OFFSET.wall.factor,
        polygonOffsetUnits: DECAL_OFFSET.wall.units,
      }),
      'signage',
      { weatherWet: true }
    );
    return { boards, plate, material, texture };
  }, [artwork, plateNumber]);
  useLayoutEffect(
    () => () => {
      print.boards.dispose();
      print.plate.dispose();
      print.material.dispose();
      print.texture.dispose();
    },
    [print]
  );
  return print;
}

export interface GrainLorryBodyProps {
  readonly plateNumber: string;
  readonly lamps: Readonly<Record<HollowLamp, THREE.Material>>;
}

export function GrainLorryBody({ plateNumber, lamps }: GrainLorryBodyProps) {
  const root = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(root);
  const body = useRef<THREE.Group>(null);
  const gate = useRef<THREE.Mesh>(null);
  const ram = useRef<THREE.InstancedMesh>(null);
  const load = useRef<THREE.Mesh>(null);
  const arms = useRef<THREE.Mesh>(null);
  const cloth = useRef<THREE.Mesh>(null);
  const print = usePrint(plateNumber);
  const lampShapes = useMemo(() => LAMPS.map((lamp) => tipperLamps(lamp)), []);
  const wheat = useMemo(
    () => ({
      geometry: createLoadGeometry(),
      material: createHeapMaterial('grain-lorry-load'),
      tilt: Number.NaN,
      fill: Number.NaN,
      gate: Number.NaN,
    }),
    []
  );
  useLayoutEffect(
    () => () => {
      lampShapes.forEach((shape) => shape.dispose());
      wheat.geometry.dispose();
      wheat.material.map?.dispose();
      wheat.material.normalMap?.dispose();
      wheat.material.dispose();
    },
    [lampShapes, wheat]
  );
  useFrame(() => {
    const now = GRAIN_INTAKE_NOW;
    if (load.current) load.current.visible = now.fill > 0.001 || waiting.current;
    // Under the dock's lamps its load is lit as the wheat in the grate is.
    const night = EXTERIOR_LAMP_LEVEL.value;
    // Raised, the end of it that shows at the gate is turned away from them.
    const raised = now.tilt / TIPPER.tilt;
    const theirOwn = lampsLightGround();
    lampLightWheat(
      wheat.material,
      night,
      night * (theirOwn ? 1 - 0.35 * raised : raised),
      theirOwn
    );
    if (now.tilt === wheat.tilt && now.fill === wheat.fill && now.gate === wheat.gate) return;
    const moved = now.tilt !== wheat.tilt;
    if (body.current && moved) body.current.rotation.x = -now.tilt;
    if (ram.current && moved) poseRam(ram.current, now.tilt);
    if (now.fill > 0.001) {
      writeLoad(wheat.geometry, now.fill, now.tilt, now.gate);
      // The top of the load slides to the tail as it goes.
      if (wheat.material.map) wheat.material.map.offset.y = (1 - now.fill) * 11;
      if (wheat.material.normalMap) wheat.material.normalMap.offset.y = (1 - now.fill) * 11;
    }
    wheat.tilt = now.tilt;
    wheat.fill = now.fill;
    wheat.gate = now.gate;
  });
  // The gate and the sheet turn on their own clocks, so they are set every frame they could be moving.
  useFrame(() => {
    if (gate.current) gate.current.rotation.x = gateAngle(GRAIN_INTAKE_NOW);
    if (!arms.current || !cloth.current) return;
    const over = sheetOver(LORRY_NOW.receiving);
    cloth.current.visible = over > 0.004 || waiting.current;
    poseSheet(arms.current, cloth.current, over);
  });
  return (
    <group ref={root} name="grain-lorry" dispose={null}>
      <mesh
        name="grain-lorry-chassis"
        geometry={tipperChassis()}
        material={CHASSIS_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh name="grain-lorry-plate" geometry={print.plate} material={print.material} />
      {LAMPS.map((lamp, index) => (
        <mesh
          key={lamp}
          name={`grain-lorry-lamp-${lamp}`}
          geometry={lampShapes[index]}
          material={lamps[lamp]}
        />
      ))}
      <instancedMesh
        ref={(mesh) => {
          ram.current = mesh;
          if (!mesh) return;
          mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 4);
          poseRam(mesh, GRAIN_INTAKE_NOW.tilt);
        }}
        name="grain-lorry-ram"
        args={[ramTube(), RAM_MATERIAL, TIPPER_RAM.tubes]}
        castShadow
        receiveShadow
      />
      <group ref={body} position={[0, TIPPER.pivotY, TIPPER.pivotZ]}>
        <mesh
          name="grain-lorry-box"
          geometry={tipperBox()}
          material={BODY_MATERIAL}
          castShadow
          receiveShadow
        />
        <mesh
          name="grain-lorry-boards"
          geometry={print.boards}
          material={print.material}
          receiveShadow
        />
        <mesh
          ref={gate}
          name="grain-lorry-gate"
          geometry={tipperGate()}
          material={BODY_MATERIAL}
          position={[0, TIPPER_GATE.y, TIPPER_GATE.z]}
          castShadow
          receiveShadow
        />
        <mesh
          ref={load}
          name="grain-lorry-load"
          geometry={wheat.geometry}
          material={wheat.material}
          castShadow
          receiveShadow
        />
        <mesh
          ref={arms}
          name="grain-lorry-sheet-arms"
          geometry={sheetArms()}
          material={CHASSIS_MATERIAL}
          position={SHEET_PIVOT}
          castShadow
          receiveShadow
        />
        <mesh
          ref={cloth}
          name="grain-lorry-sheet"
          geometry={sheetCloth()}
          material={CHASSIS_MATERIAL}
          matrixAutoUpdate={false}
          castShadow
          receiveShadow
        />
      </group>
    </group>
  );
}

const FAR_LOAD_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'grain-lorry-far-load',
  color: '#d9a94e',
  roughness: 0.9,
  metalness: 0,
});
const FAR_LOAD = new THREE.BoxGeometry(2.36, 0.02, 4.7);
const FAR_WHEAT = FAR_LOAD_MATERIAL.color.clone();
const FAR_SHEET = new THREE.Color(SHEET_COLOUR);
let farShape: THREE.BufferGeometry | undefined;
/** Body and shut gate in one: from there a gate that swings is a pixel. */
const farBody = () =>
  (farShape ??= joinParts(
    [tipperBox().clone(), tipperGate().clone().translate(0, TIPPER_GATE.y, TIPPER_GATE.z)],
    'grain-lorry-far'
  ));
/** For the plain lorry past 120 m: chassis, body, and the top of the wheat or of its sheet. */
export function GrainLorryFar() {
  const body = useRef<THREE.Group>(null);
  const load = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const { tilt, fill } = GRAIN_INTAKE_NOW;
    if (body.current) body.current.rotation.x = -tilt;
    if (load.current) load.current.visible = fill > 0.35;
    FAR_LOAD_MATERIAL.color.copy(sheetOver(LORRY_NOW.receiving) > 0.5 ? FAR_SHEET : FAR_WHEAT);
  });
  return (
    <>
      <mesh geometry={tipperChassis()} material={CHASSIS_MATERIAL} />
      <group ref={body} position={[0, TIPPER.pivotY, TIPPER.pivotZ]}>
        <mesh geometry={farBody()} material={BODY_MATERIAL} castShadow receiveShadow />
        <mesh
          ref={load}
          geometry={FAR_LOAD}
          material={FAR_LOAD_MATERIAL}
          position={[0, TIPPER.floorY + 1.62, 2.2]}
        />
      </group>
    </>
  );
}
