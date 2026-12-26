import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { DRAINAGE_MILL } from '../../../constants/drainageMill';
import { getWindmillAngularSpeed } from '../../../simulation/ambientWorld';
import { createAtmosphereState, sampleAtmosphere } from '../../../simulation/atmosphere';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { applyWorldSurface } from '../../../utils/worldSurface';
import {
  buildMillBanks,
  buildMillBody,
  buildMillSails,
  buildMillWater,
  buildScoopWheel,
} from './drainageMillShape';

const { hub, capYaw, wheel, position } = DRAINAGE_MILL;
const HUB: [number, number, number] = [
  Math.cos(capYaw) * hub.out,
  hub.y,
  Math.sin(capYaw) * hub.out,
];

/**
 * The drainage mill by the canal (art entry E2). Its sails take the same wind
 * as the farm's windmill, on the game's clock, and drive the scoop wheel.
 */
export const DrainageMill: React.FC = () => {
  const sails = useRef<THREE.Group>(null);
  const scoop = useRef<THREE.Mesh>(null);
  const angle = useRef(0.42);
  const air = useRef(createAtmosphereState());
  const still = useReducedMotion();
  const made = useMemo(() => {
    const paint = new THREE.MeshStandardMaterial({
      name: 'drainage-mill-paint',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
    });
    const water = new THREE.MeshStandardMaterial({
      name: 'drainage-mill-water',
      vertexColors: true,
      roughness: 0.14,
      metalness: 0,
    });
    const turf = new THREE.MeshStandardMaterial({
      name: 'drainage-mill-turf',
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
    });
    return {
      turf: applyWorldSurface(turf, 'vegetation'),
      banks: buildMillBanks(),
      paint: applyWorldSurface(paint, 'painted', { weatherWet: true }),
      water,
      body: buildMillBody(),
      sails: buildMillSails(),
      wheel: buildScoopWheel(),
      pond: buildMillWater(),
    };
  }, []);
  useEffect(() => () => Object.values(made).forEach((part) => part.dispose()), [made]);

  useFrame((_state, delta) => {
    const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
      useGameSimulationStore.getState();
    if (!sails.current || !scoop.current) return;
    if (!still && isTabVisible && gameSpeed > 0) {
      const { wind } = sampleAtmosphere(gameDay, gameTime, weather, air.current);
      // Whole turns of the sails that are also whole turns of the wheel: 50 to 21.
      angle.current =
        (angle.current + Math.min(delta, 0.1) * getWindmillAngularSpeed(wind)) % (Math.PI * 100);
    }
    sails.current.rotation.x = -angle.current;
    scoop.current.rotation.z = angle.current * DRAINAGE_MILL.gearing;
  });

  return (
    <group name="drainage-mill" position={position as [number, number, number]}>
      <mesh geometry={made.body} material={made.paint} castShadow receiveShadow />
      <mesh geometry={made.banks} material={made.turf} receiveShadow />
      <mesh geometry={made.pond} material={made.water} receiveShadow />
      <group position={HUB} rotation={[0, -capYaw, hub.rise, 'YZX']}>
        <group ref={sails} userData={{ dynamic: true }}>
          <mesh
            name="drainage-mill-sails"
            geometry={made.sails}
            material={made.paint}
            castShadow
            receiveShadow
          />
        </group>
      </group>
      <mesh
        ref={scoop}
        name="drainage-mill-wheel"
        userData={{ dynamic: true }}
        position={[0, wheel.y, wheel.z]}
        geometry={made.wheel}
        material={made.paint}
        castShadow
        receiveShadow
      />
    </group>
  );
};
DrainageMill.displayName = 'DrainageMill';
