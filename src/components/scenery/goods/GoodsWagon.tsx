import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { getMillSackMaps, MILL_SACK_FINISH } from '../../../utils/millSack';
import { EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import {
  COACH_INSIDE_MATERIAL,
  COACH_LIGHT_MAP,
  COACH_LIGHT_STRENGTH,
  lightCoachAt,
} from '../coach/coachLight';
import type { EngineCue } from '../engine/RailwayEngine';
import { buildVan, buildVanDoor, buildVanInside, buildVanSacks, VAN } from './vanShapes';

/** The sacks' own print, by the light of the van. Made with the van: painting it costs time. */
const sackMaterial = () =>
  new THREE.MeshStandardMaterial({
    name: 'goods-van-sacks',
    ...MILL_SACK_FINISH,
    ...getMillSackMaps(),
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    lightMap: COACH_LIGHT_MAP,
    lightMapIntensity: COACH_LIGHT_STRENGTH,
  });
/** Metres within which the inside and the small things are worth drawing. */
const NEAR = 60;
const TAIL_LENS = new THREE.CircleGeometry(0.055, 14).rotateY(Math.PI);
const RED = new THREE.MeshStandardMaterial({
  name: 'goods-van-tail-lens',
  color: '#8c1712',
  emissive: '#ff2a18',
  emissiveIntensity: 0,
  roughness: 0.2,
});

const { smoothstep } = THREE.MathUtils;
/** Seconds after she stops and before she starts between which the door runs. */
export const DOOR = { opens: 2.2, takes: 3.4, shuts: 6.4 } as const;

/** How far back the door is, 0 to 1. `at` counts from the middle of the stand. */
export function doorAt(at: number, starts: number): number {
  const opened = smoothstep(at, -starts + DOOR.opens, -starts + DOOR.opens + DOOR.takes);
  const shut = smoothstep(at, starts - DOOR.shuts, starts - DOOR.shuts + DOOR.takes);
  return opened * (1 - shut);
}

/** Kept out of the world's still batches, which would leave her standing where she was. */
const MOVES = { dynamic: true };

const _eye = new THREE.Vector3();

/** The mill's goods wagon (E8). The train places the group; the door minds the clock. */
export function GoodsWagon({
  cue,
  groupRef,
  paint,
}: {
  readonly cue: EngineCue;
  readonly groupRef: RefObject<THREE.Group | null>;
  readonly paint: THREE.Material;
}) {
  const parts = useMemo(
    () => ({
      van: buildVan(),
      door: buildVanDoor(),
      inside: buildVanInside(),
      sacks: buildVanSacks(),
    }),
    []
  );
  const cloth = useMemo(sackMaterial, []);
  useEffect(
    () => () => {
      Object.values(parts).forEach((g) => g.dispose());
      cloth.dispose();
    },
    [parts, cloth]
  );
  const door = useRef<THREE.Mesh>(null);
  const inside = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group || !door.current || !inside.current || !tail.current) return;
    const open = doorAt(cue.at, cue.starts);
    door.current.position.z = -VAN.slide * open;
    const lamps = EXTERIOR_LAMP_LEVEL.value;
    RED.emissiveIntensity = 0.5 + 2.2 * lamps;
    const near = camera.getWorldPosition(_eye).distanceTo(group.position) < NEAR;
    inside.current.visible = open > 0 && near;
    // Far off by day neither the door's own shadow nor a dead lamp can be seen.
    door.current.castShadow = near;
    tail.current.visible = near || lamps > 0.02;
    if (inside.current.visible) lightCoachAt(useGameSimulationStore.getState().gameTime, lamps);
  });
  return (
    <group ref={groupRef} name="railway-goods-van" visible={false} userData={MOVES}>
      <mesh geometry={parts.van} material={paint} castShadow receiveShadow />
      <mesh ref={door} geometry={parts.door} material={paint} castShadow receiveShadow />
      <mesh ref={tail} geometry={TAIL_LENS} material={RED} position={[0, 1.78, -VAN.end - 0.217]} />
      <group ref={inside}>
        <mesh geometry={parts.inside} material={COACH_INSIDE_MATERIAL} receiveShadow />
        <mesh geometry={parts.sacks} material={cloth} receiveShadow />
      </group>
    </group>
  );
}
