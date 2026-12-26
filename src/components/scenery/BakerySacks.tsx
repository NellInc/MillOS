import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BAKERY_ROOM, BAKERY_SACKS } from '../../constants/meadowBakery';
import { getMillSackGeometry, getMillSackMaterial } from '../../utils/millSack';
import { twinOf } from './lampLitPerson';
import { sackAtRest, type RestingSack } from '../village/sackPoses';

/** Metres. */
const SEEN = 34;
const wall = BAKERY_ROOM.doorWall;
/** Two lie on each other and one has been stood up beside them, against the wall by the door. */
const LAID: readonly RestingSack[] = [
  { x: BAKERY_SACKS.minX + 0.38, z: wall + 0.26, yaw: Math.PI / 2 + 0.04, on: 0.058 },
  { x: BAKERY_SACKS.minX + 0.42, z: wall + 0.25, yaw: -Math.PI / 2 + 0.09, on: 0.236 },
  { x: BAKERY_SACKS.minX + 1.06, z: wall + 0.17, yaw: 0.06, lean: 0.12, on: 0.058 },
  { x: BAKERY_SACKS.minX + 1.52, z: wall + 0.18, yaw: -0.13, lean: 0.15, on: 0.058 },
];

/** The mill's own flour in the Meadow bakery (F7), in one draw and only from near. */
export function BakerySacks() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const sacks = useMemo(() => {
    // The shared paper, but under a lamp that the scene does not know of.
    const paper = twinOf(getMillSackMaterial());
    paper.emissive.set('#ffd9a4');
    paper.emissiveMap = paper.map;
    paper.emissiveIntensity = 0.3;
    const mesh = new THREE.InstancedMesh(
      getMillSackGeometry('strong', false, true),
      paper,
      LAID.length
    );
    const tone = new THREE.Color('#fff2dc');
    LAID.forEach((place, i) => {
      mesh.setMatrixAt(i, sackAtRest(place));
      mesh.setColorAt(i, tone);
    });
    mesh.name = 'bakery-sacks';
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  }, []);
  useFrame(({ camera }) => {
    if (!ref.current) return;
    const { x, z } = camera.position;
    ref.current.visible = Math.hypot(x - BAKERY_SACKS.minX, z - wall) < SEEN;
  });
  return <primitive ref={ref} object={sacks} dispose={null} />;
}
