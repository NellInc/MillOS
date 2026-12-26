/**
 * The mugs on the staff room's round table (B18), one draw for all four. They
 * are apart from the baked room because a mug is something a hand picks up:
 * a mug's place is `TEA_MUGS`, and its instance is at the same index.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_MUGS, buildTeaMug } from './staffTea';

/** A mug is under two pixels tall past this. */
const SEEN_WITHIN = 24;
const SAMPLE_EVERY_FRAMES = 12;

export const StaffTeaMugs: React.FC<{ material: THREE.Material }> = React.memo(({ material }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const frame = useRef(0);
  const mesh = useMemo(() => {
    const geometry = buildTeaMug();
    // The room's own lamplight, in full (`FACILITY_ROOM_GLOW`).
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
    const mugs = new THREE.InstancedMesh(geometry, material, TEA_MUGS.length);
    const at = new THREE.Matrix4(),
      tint = new THREE.Color();
    TEA_MUGS.forEach((mug, i) => {
      mugs.setMatrixAt(i, at.makeRotationY(mug.yaw).setPosition(...mug.position));
      mugs.setColorAt(i, tint.set(mug.colour));
    });
    mugs.name = 'staff-tea-mugs';
    mugs.receiveShadow = true;
    mugs.computeBoundingSphere();
    return mugs;
  }, [material]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.dispose();
    },
    [mesh]
  );
  useFrame(({ camera }) => {
    frame.current = (frame.current + 1) % SAMPLE_EVERY_FRAMES;
    if (frame.current !== 0 || !ref.current) return;
    const [x, , z] = STAFF_TEA_TABLE.centre;
    ref.current.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN_WITHIN;
  });
  return <primitive ref={ref} object={mesh} />;
});
StaffTeaMugs.displayName = 'StaffTeaMugs';
