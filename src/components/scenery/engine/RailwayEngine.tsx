import { useEffect, useMemo, useRef, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { EXTERIOR_LAMP_LENS_MATERIAL, EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { CREW_REACH, EngineCrew, type CrewClock } from './EngineCrew';
import { ENGINE, fireBreath, wheelTurn } from './engineLayout';
import {
  buildDrivingWheelset,
  buildFireGeometry,
  buildFirelight,
  buildHeadLamps,
  buildOpenEngine,
  buildRods,
} from './engineShapes';
import { placeRods } from './placeRods';

/** What the train tells its engine each frame. The engine never asks the clock itself. */
export interface EngineCue extends CrewClock {
  headS: number;
  direction: 1 | -1;
}
export const createEngineCue = (): EngineCue => ({
  at: 0,
  starts: 15,
  visible: false,
  headS: 0,
  direction: 1,
});

const DRIVERS = ENGINE.drivers.length;
/** Beyond these the rods, and the fittings and the fire, are finer than a pixel, m. */
const RODS_REACH = 130;
const FITTINGS_REACH = 75;
const _wheel = new THREE.Matrix4();
const _turn = new THREE.Quaternion();
const _across = new THREE.Vector3(1, 0, 0);
const _at = new THREE.Vector3();
const _unit = new THREE.Vector3(1, 1, 1);
const FIRE_LOW = new THREE.Color('#6d1f06');
const FIRE_HIGH = new THREE.Color('#ffb14a').multiplyScalar(2.2);

/**
 * WHEATEAR, the branch engine (D10): one body and its fittings, three coupled axles in one
 * instanced draw, the rods in another, the lamps, the fire, and near by her crew.
 * Rods and wheels take the same angle from the distance run, so they cannot part.
 */
export function RailwayEngine({
  cue,
  groupRef,
  paint,
}: {
  readonly cue: EngineCue;
  readonly groupRef: Ref<THREE.Group>;
  readonly paint: THREE.Material;
}) {
  const parts = useMemo(
    () => ({
      ...buildOpenEngine(),
      wheels: buildDrivingWheelset(),
      rods: buildRods(),
      lamps: buildHeadLamps(),
      fire: buildFireGeometry(),
      firelight: buildFirelight(),
      glow: new THREE.MeshBasicMaterial({ color: FIRE_LOW, vertexColors: true }),
      warmth: new THREE.MeshBasicMaterial({
        color: '#000000',
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      open: 0,
      placed: Number.NaN,
    }),
    []
  );
  useEffect(
    () => () => {
      for (const g of [
        parts.body,
        parts.fittings,
        parts.wheels,
        parts.rods.geometry,
        parts.lamps,
        parts.firelight,
        parts.fire,
      ])
        g.dispose();
      parts.glow.dispose();
      parts.warmth.dispose();
    },
    [parts]
  );
  const wheels = useRef<THREE.InstancedMesh>(null);
  const rods = useRef<THREE.Mesh>(null);
  const fire = useRef<THREE.Mesh>(null);
  const firelight = useRef<THREE.Mesh>(null);
  const fittings = useRef<THREE.Mesh>(null);
  const still = useReducedMotion();
  const crewFire = useMemo(() => (open: number) => void (parts.open = open), [parts]);

  useFrame(({ camera }) => {
    const mesh = wheels.current;
    if (!mesh || !cue.visible) return;
    mesh.getWorldPosition(_at);
    const away = camera.position.distanceTo(_at);
    if (rods.current) rods.current.visible = away < RODS_REACH;
    if (fittings.current) fittings.current.visible = away < FITTINGS_REACH;
    if (fire.current) fire.current.visible = away < FITTINGS_REACH;
    const turn = wheelTurn(cue.headS, cue.direction);
    if (turn !== parts.placed) {
      // The renderer may have measured them already, before they had their places.
      if (Number.isNaN(parts.placed)) mesh.boundingSphere = null;
      parts.placed = turn;
      _turn.setFromAxisAngle(_across, turn);
      for (let i = 0; i < DRIVERS; i++)
        mesh.setMatrixAt(
          i,
          _wheel.compose(_at.set(0, ENGINE.wheelRadius, ENGINE.drivers[i]), _turn, _unit)
        );
      mesh.instanceMatrix.needsUpdate = true;
      placeRods(parts.rods, turn);
    }
    // Coals breathe slowly; the door open shows the white of the fire.
    const breath = fireBreath(cue.at, useGameSimulationStore.getState().gameSpeed, still);
    const heat = 0.22 + 0.68 * parts.open + breath;
    parts.glow.color.lerpColors(FIRE_LOW, FIRE_HIGH, heat);
    const dark = EXTERIOR_LAMP_LEVEL.value;
    if (firelight.current) firelight.current.visible = dark > 0.01 && away < CREW_REACH;
    parts.warmth.color.setScalar(dark * (0.35 + 1.1 * heat));
  });

  return (
    <group name="railway-engine" ref={groupRef}>
      <mesh geometry={parts.body} material={paint} castShadow receiveShadow />
      <mesh ref={fittings} geometry={parts.fittings} material={paint} receiveShadow />
      <instancedMesh
        name="railway-engine-drivers"
        ref={wheels}
        args={[parts.wheels, paint, DRIVERS]}
        receiveShadow
      />
      <mesh ref={rods} geometry={parts.rods.geometry} material={paint} receiveShadow />
      <mesh geometry={parts.lamps} material={EXTERIOR_LAMP_LENS_MATERIAL} />
      <mesh ref={fire} geometry={parts.fire} material={parts.glow} />
      <mesh ref={firelight} geometry={parts.firelight} material={parts.warmth} visible={false} />
      <EngineCrew clock={cue} material={paint} onFire={crewFire} />
    </group>
  );
}
