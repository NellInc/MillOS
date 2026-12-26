/** The tin of flour the tester takes to the laboratory (art entry C13), and what runs out of it. */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MARKET_MATERIAL } from '../market/marketThings';
import { flourStream, sampleTin, tinFlour } from './loafThings';
import { SAMPLE_TIN } from './loafTester';

const SEEN = 26;
const FLOUR_SEEN = 9;
const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();

export function SampleTin() {
  const { group, tin, flour, stream } = useMemo(() => {
    const thing = (geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(geometry, MARKET_MATERIAL);
      mesh.name = geometry.name;
      mesh.receiveShadow = true;
      return mesh;
    };
    const [tin, flour, stream] = [thing(sampleTin()), thing(tinFlour()), thing(flourStream())];
    const group = new THREE.Group();
    group.userData = { noStaticBatch: true, dynamic: true };
    group.visible = false;
    tin.add(flour);
    group.add(tin, stream);
    return { group, tin, flour, stream };
  }, []);
  useEffect(
    () => () => {
      for (const mesh of [tin, flour, stream]) mesh.geometry.dispose();
    },
    [tin, flour, stream]
  );
  useFrame(({ camera }) => {
    const { shown, foot, up, level, runs, lip, lands, second } = SAMPLE_TIN;
    const away = camera.position.distanceTo(foot);
    group.visible = shown && away < SEEN;
    if (!group.visible) return;
    tin.position.copy(foot);
    tin.quaternion.setFromUnitVectors(UP, axis.copy(up));
    flour.visible = away < FLOUR_SEEN && level > 0.02;
    flour.position.y = 0.012 + 0.06 * level;
    stream.visible = away < FLOUR_SEEN && runs > 0.02;
    if (!stream.visible) return;
    stream.position.copy(lip);
    stream.rotation.y = second * 9;
    const wide = 0.018 * runs;
    stream.scale.set(wide, Math.max(0.01, lip.y - lands), wide);
  });
  return <primitive object={group} />;
}
