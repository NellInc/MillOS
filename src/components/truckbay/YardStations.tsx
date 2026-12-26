import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LENS_MATERIAL, ExteriorLampPool } from '../exterior/ExteriorLighting';
import { MillSign, Painted } from './MillSign';
import { DIESEL_SIGN, TYRE_SIGN } from './millSignList';
import {
  CHEQUER_SIZE,
  chequerPicture,
  dieselShelterGeometry,
  KEYPAD_LAMP,
  keypadGeometry,
  SHELTER_LAMP_SIZE,
  SHELTER_LAMPS,
  TYRE_SIGN_AT,
  tyreDeckGeometry,
  tyreStationGeometry,
} from './yardStationShapes';

type Station = { position: [number, number, number]; rotation?: number };
const LENS = { noStaticBatch: true } as const;
const keypadBody = () => {
  const { body, lit } = keypadGeometry();
  lit.dispose();
  return body;
};
const keypadScreen = () => {
  const { body, lit } = keypadGeometry();
  body.dispose();
  return lit;
};

/** The drivers' keypad on its post (D18). */
export const KeypadPost: React.FC<Station> = ({ position, rotation = 0 }) => {
  const screen = useMemo(
    () => ({
      letters: keypadScreen(),
      glow: new THREE.MeshStandardMaterial({
        name: 'yard-keypad-screen',
        vertexColors: true,
        emissive: '#4f9f68',
        emissiveIntensity: 0.55,
        roughness: 0.4,
      }),
    }),
    []
  );
  useEffect(
    () => () => {
      screen.letters.dispose();
      screen.glow.dispose();
    },
    [screen]
  );
  return (
    <group name="yard-keypad-post" position={position} rotation={[0, rotation, 0]}>
      <Painted make={keypadBody} />
      <mesh geometry={screen.letters} material={screen.glow} dispose={null} />
      <mesh
        position={[...KEYPAD_LAMP.at]}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={LENS}
        dispose={null}
      >
        <boxGeometry args={[...KEYPAD_LAMP.size]} />
      </mesh>
      <group position={[0, 0, 0.5]}>
        <ExteriorLampPool radius={1.7} />
      </group>
    </group>
  );
};

/** Steel plate with raised lozenges: the picture's alpha is their height. */
function chequerPlate() {
  const map = new THREE.DataTexture(chequerPicture(), CHEQUER_SIZE, CHEQUER_SIZE, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'yard-chequer-plate',
      color: '#8b9597',
      map,
      bumpMap: map,
      bumpScale: 1.6,
      roughness: 0.52,
      metalness: 0.45,
    }),
    'metal'
  );
}

/** The tyre check on its steel deck (D18). */
export const TyreCheck: React.FC<Station> = ({ position, rotation = 0 }) => {
  const deck = useMemo(() => ({ plate: tyreDeckGeometry(), steel: chequerPlate() }), []);
  useEffect(
    () => () => {
      deck.plate.dispose();
      deck.steel.map?.dispose();
      deck.steel.dispose();
    },
    [deck]
  );
  return (
    <group name="yard-tyre-check" position={position} rotation={[0, rotation, 0]}>
      <mesh geometry={deck.plate} material={deck.steel} castShadow receiveShadow dispose={null} />
      <Painted make={tyreStationGeometry} />
      <MillSign sign={TYRE_SIGN} position={[...TYRE_SIGN_AT]} />
    </group>
  );
};

/** What the diesel shelter's old model lacks: a deep roof edge, lamps, and its board repainted (D18). */
export const DieselShelterRoof: React.FC = () => (
  <group name="yard-diesel-shelter">
    <Painted make={dieselShelterGeometry} />
    <MillSign sign={DIESEL_SIGN} position={[0, 5.62, 0]} />
    {SHELTER_LAMPS.map((at) => (
      <mesh
        key={at.join()}
        position={[...at]}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={LENS}
        dispose={null}
      >
        <boxGeometry args={[...SHELTER_LAMP_SIZE]} />
      </mesh>
    ))}
    {[-2.4, 2.4].map((z) => (
      <group key={z} position={[0, 0.02, z]}>
        <ExteriorLampPool radius={5} />
      </group>
    ))}
  </group>
);
