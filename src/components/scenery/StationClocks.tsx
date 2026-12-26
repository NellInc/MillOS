import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ClockHands } from '../clocks/ClockHands';
import type { ClockDial } from '../clocks/clockDials';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lampLitMaterial } from '../../utils/lampLitCopy';
import { dialGlass, frontClockGlow } from './stationClockCase';

/** Opal glass with a lamp behind it, on the exterior lamps' own hours (D-044). */
const GLASS = new THREE.MeshStandardMaterial({
  name: 'station-clock-glass',
  color: '#f4eedd',
  emissive: '#ffdf9f',
  emissiveIntensity: 0,
  roughness: 0.32,
});
const LIT = 0.86;
/** By day opal glass passes on the light that falls on its other side, so no dial under a roof goes grey. */
const DAYLIT = 0.13;
const HANDS = new THREE.MeshStandardMaterial({
  name: 'station-clock-hands',
  // Matt black: a shine turns the hands grey against the glass at noon.
  roughness: 0.9,
});

/** The dials' light on the street clock's bracket and on the wall beside it. */
const GLOW = lampLitMaterial('station-clock-glow');

/** The glass and the hands of the station's outdoor clocks; their cases stand with the station. */
export function StationClocks({ dials }: { dials: readonly ClockDial[] }) {
  const glass = useMemo(() => {
    const parts = dialGlass(dials);
    const merged = mergeGeometries(parts)!;
    parts.forEach((part) => part.dispose());
    return merged;
  }, [dials]);
  useEffect(() => () => glass.dispose(), [glass]);
  const glow = useMemo(frontClockGlow, []);
  useEffect(() => () => glow.dispose(), [glow]);
  const cast = useRef<THREE.Mesh>(null);
  useFrame(() => {
    GLOW.opacity = EXTERIOR_LAMP_LEVEL.value;
    if (cast.current) cast.current.visible = GLOW.opacity > 0.01;
    GLASS.emissiveIntensity = DAYLIT + EXTERIOR_LAMP_LEVEL.value * (LIT - DAYLIT);
  });
  return (
    <group name="station-clocks">
      <mesh
        name="station-clock-glass"
        geometry={glass}
        material={GLASS}
        userData={{ noStaticBatch: true }}
      />
      <mesh
        ref={cast}
        name="station-clock-glow"
        visible={false}
        geometry={glow}
        material={GLOW}
        userData={{ noStaticBatch: true }}
      />
      <ClockHands name="station-clock-hands" dials={dials} material={HANDS} />
    </group>
  );
}
