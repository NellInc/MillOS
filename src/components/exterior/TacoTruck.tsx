/**
 * The taco truck's coachwork, kitchen and glass (art entry D17), in the truck's
 * own frame: four draws near by, two from across the street. The kitchen carries
 * the light of its own lamps in its colours, so it needs no light in the scene and is lit at every hour: a little
 * under a sunlit wall by day, and the brightest thing on the truck after dark.
 */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { lampLitMaterial } from '../../utils/lampLitCopy';
import { applyWorldSurface } from '../../utils/worldSurface';
import { DistanceLod } from '../performance/DistanceLod';
import { EXTERIOR_LAMP_LEVEL } from './ExteriorLighting';
import { tacoTruckBody, tacoTruckFar, tacoTruckKitchen, tacoTruckSpill } from './tacoTruckBody';

const PAINT = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'taco-truck-enamel',
    vertexColors: true,
    roughness: 0.28,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true, grime: 0.12, grimeHeight: 0.9, streak: 0.12, bleach: 0.1, dust: 0.06 }
);
const MATT = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'taco-truck-matt',
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'vehicle',
  { weatherWet: true, objectSpace: 0, grime: 0.18, grimeHeight: 0.8 }
);
const GLASS = new THREE.MeshStandardMaterial({
  name: 'taco-truck-glass',
  color: '#9db4b6',
  transparent: true,
  opacity: 0.15,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
});
/** Unlit on purpose: its light is in its colours (`lampLit`), as a room's lamps leave it. */
const KITCHEN = new THREE.MeshBasicMaterial({ name: 'taco-truck-kitchen', vertexColors: true });

const SPILL = lampLitMaterial('taco-truck-spill');

/** What the kitchen throws out of its hatch after dark; by day nobody could see it. */
function KitchenSpill() {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!mesh.current) return;
    SPILL.opacity = EXTERIOR_LAMP_LEVEL.value;
    mesh.current.visible = SPILL.opacity > 0.002;
  });
  return (
    <mesh
      ref={mesh}
      name="taco-truck-spill"
      geometry={tacoTruckSpill()}
      material={SPILL}
      visible={false}
      dispose={null}
    />
  );
}

/** Metres at which the whole truck gives way to its two plain shapes. */
const NEAR = 30;

const STILL = { noStaticBatch: true } as const;

/** `only` keeps one level, for a picture of it. */
export function TacoTruck({ only }: { only?: 'near' | 'far' }) {
  const body = tacoTruckBody();
  const plain = tacoTruckFar();
  const near = (
    <group name="taco-truck-near">
      <mesh geometry={body.paint} material={PAINT} castShadow receiveShadow dispose={null} />
      <mesh geometry={body.matt} material={MATT} castShadow receiveShadow dispose={null} />
      <mesh
        name="taco-truck-kitchen"
        geometry={tacoTruckKitchen()}
        material={KITCHEN}
        dispose={null}
      />
      <mesh
        geometry={body.glass}
        material={GLASS}
        renderOrder={RENDER_ORDER.vehicleGlass}
        dispose={null}
      />
      <KitchenSpill />
    </group>
  );
  const far = (
    <group name="taco-truck-far">
      <mesh geometry={plain.paint} material={PAINT} castShadow receiveShadow dispose={null} />
      <mesh geometry={plain.glow} material={KITCHEN} dispose={null} />
    </group>
  );
  if (only) return only === 'near' ? near : far;
  return (
    // Kept out of the still batches, which would draw both levels at once.
    <DistanceLod distances={[0, NEAR]} hysteresis={0.08} userData={STILL}>
      {near}
      {far}
    </DistanceLod>
  );
}
