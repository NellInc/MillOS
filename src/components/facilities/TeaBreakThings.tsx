/**
 * The mugs, the pot and the tea of the staff room's round table (C4), three draws and only
 * near by. They are put in place by `teaBreakHands.ts`, which knows who holds what.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_SEATS } from '../../constants/teaBreak';
import { buildTea, buildTeaMug, buildTeapot, TEA_MUGS } from './staffTea';
import { teaThings } from './teaBreakHands';

/** A mug is under two pixels tall past this. */
const SEEN_WITHIN = 24;
const SAMPLE_EVERY_FRAMES = 12;

function lamplit(geometry: THREE.BufferGeometry, material: THREE.Material, count: number) {
  // The room's own lamplight, in full (`FACILITY_ROOM_GLOW`).
  const vertices = geometry.getAttribute('position').count;
  geometry.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(vertices).fill(1), 1));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const white = new THREE.Color('#ffffff');
  const under = new THREE.Matrix4().makeTranslation(0, -9, 0);
  for (let i = 0; i < count; i++) {
    mesh.setColorAt(i, white);
    mesh.setMatrixAt(i, under);
  }
  mesh.receiveShadow = true;
  // Everything stays within reach of the table.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(...STAFF_TEA_TABLE.centre), 2.2);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

export const TeaBreakThings: React.FC<{ material: THREE.Material }> = React.memo(({ material }) => {
  const group = useRef<THREE.Group>(null);
  const frame = useRef(0);
  const meshes = useMemo(() => {
    const mugs = lamplit(buildTeaMug(true), material, TEA_SEATS.length);
    const tint = new THREE.Color();
    TEA_SEATS.forEach((seat, i) =>
      mugs.setColorAt(i, tint.set(TEA_MUGS.find((mug) => mug.seat === seat)!.colour))
    );
    const pot = lamplit(buildTeapot(), material, 1);
    const tea = lamplit(buildTea(), material, TEA_SEATS.length + 1);
    mugs.name = 'staff-tea-mugs';
    pot.name = 'staff-teapot';
    tea.name = 'staff-tea';
    return { mugs, pot, tea };
  }, [material]);
  useEffect(() => {
    Object.assign(teaThings, meshes);
    return () => {
      for (const mesh of Object.values(meshes)) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      if (teaThings.mugs === meshes.mugs)
        Object.assign(teaThings, { mugs: null, pot: null, tea: null });
    };
  }, [meshes]);
  useFrame(({ camera }) => {
    frame.current = (frame.current + 1) % SAMPLE_EVERY_FRAMES;
    if (frame.current !== 0 || !group.current) return;
    const [x, , z] = STAFF_TEA_TABLE.centre;
    group.current.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN_WITHIN;
  });
  return (
    <group ref={group} userData={{ noStaticBatch: true }}>
      <primitive object={meshes.mugs} />
      <primitive object={meshes.pot} />
      <primitive object={meshes.tea} />
    </group>
  );
});
TeaBreakThings.displayName = 'TeaBreakThings';
