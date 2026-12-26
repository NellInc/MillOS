import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { LOAF_ON } from '../../constants/loafPlaces';
import { getMillSackGeometry, getMillSackMaterial } from '../../utils/millSack';
import { BAKER_SACKS, MARKET_SACKS, sackAtRest } from './sackPoses';
import { SHOPS_KEEP_HOURS } from './square/shopHours';

/** Unbleached paper that has stood in a yard, over the sack's own print. */
const WORN = new THREE.Color('#cfc3a6');
/** Metres. Past this a sack is four pixels high. */
const SEEN = 60;
const [HOME_X, , HOME_Z] = SITE_LAYOUT.landmarks.village.position;

/** The mill's own sacks at the market and by the baker's door (finShops), in one draw. */
export function RestingSacks() {
  return SHOPS_KEEP_HOURS ? <Sacks /> : null;
}

function Sacks() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const sacks = useMemo(() => {
    // With C13 flour lies at the baker's only after a delivery, and that is drawn elsewhere.
    const places = [...MARKET_SACKS, ...(LOAF_ON ? [] : BAKER_SACKS)];
    const mesh = new THREE.InstancedMesh(
      getMillSackGeometry('strong', false, true),
      getMillSackMaterial(),
      places.length
    );
    places.forEach((place, i) => {
      mesh.setMatrixAt(i, sackAtRest(place));
      mesh.setColorAt(i, WORN);
    });
    mesh.name = 'village-resting-sacks';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  }, []);
  useFrame(({ camera }) => {
    if (!ref.current) return;
    const { x, z } = camera.position;
    ref.current.visible = Math.hypot(x - HOME_X - 12, z - HOME_Z - 4) < SEEN;
  });
  return <primitive ref={ref} object={sacks} dispose={null} />;
}
