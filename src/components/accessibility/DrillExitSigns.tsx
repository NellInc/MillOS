/**
 * The lit faces of the hall's four exit signs, one draw for all of them, and in a
 * drill the status lamp under each (art entry A16). `exitSignLayout.ts` says where
 * they hang and what they do; `StepFreeExits` owns the face's picture and the boxes.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SERVICE_EGRESS_POINTS, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { EXIT_SIGNS, signLevel, signState } from './exitSignLayout';

const FACE = new THREE.PlaneGeometry(1, 0.5);
/** A bar of light along the sign's foot, a little proud of the box. */
const LAMP = new THREE.BoxGeometry(1, 0.095, 0.05).translate(0, -0.25 - 0.085, -0.01);
const AMBER = new THREE.Color().setRGB(1.05, 0.36, 0.002);
const GREEN = new THREE.Color().setRGB(0.02, 0.95, 0.14);

export function DrillExitSigns({ face }: { face: THREE.MeshBasicMaterial }) {
  const reducedMotion = useReducedMotion();
  const drill = useGameSimulationStore((state) => state.emergencyDrillMode);
  const metrics = useGameSimulationStore((state) => state.drillMetrics);
  const states = useMemo(() => {
    const zones =
      drill && metrics.active
        ? SERVICE_EGRESS_POINTS.slice(0, metrics.totalZones).map((point) => point.id)
        : null;
    return EXIT_SIGNS.map((sign) => signState(sign.zone, zones, metrics.verifiedZoneIds));
  }, [drill, metrics]);
  const faces = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const lampMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ name: 'exit-sign-status-lamp' }),
    []
  );
  const colour = useMemo(() => new THREE.Color(), []);
  const settled = useRef<typeof states | null>(null);

  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const mesh of [faces.current, lamps.current]) {
      if (!mesh) continue;
      EXIT_SIGNS.forEach(({ at, yaw, width }, i) => {
        mesh.setMatrixAt(
          i,
          matrix.compose(
            new THREE.Vector3(...at),
            turn.setFromAxisAngle(up, yaw),
            new THREE.Vector3(width, width, mesh === lamps.current ? 1 : width)
          )
        );
        mesh.setColorAt(i, colour.setScalar(1));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [colour]);
  useEffect(() => () => lampMaterial.dispose(), [lampMaterial]);

  useFrame(({ clock }) => {
    const signs = faces.current;
    if (!signs || !lamps.current) return;
    const moving = !reducedMotion && states.includes('waiting');
    if (!moving && settled.current === states) return;
    settled.current = states;
    let drilling = false;
    for (let i = 0; i < states.length; i++) {
      const state = states[i];
      const level = signLevel(state, clock.elapsedTime, reducedMotion);
      signs.setColorAt(i, colour.setScalar(level));
      drilling ||= state !== 'everyday';
      colour.copy(state === 'checked' ? GREEN : AMBER);
      lamps.current.setColorAt(i, state === 'everyday' ? colour.setScalar(0) : colour);
    }
    lamps.current.visible = drilling;
    if (signs.instanceColor) signs.instanceColor.needsUpdate = true;
    if (lamps.current.instanceColor) lamps.current.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={faces}
        name="exit-signs"
        args={[FACE, face, EXIT_SIGNS.length]}
        dispose={null}
      />
      <instancedMesh
        ref={lamps}
        name="exit-sign-status-lamps"
        args={[LAMP, lampMaterial, EXIT_SIGNS.length]}
        visible={false}
        dispose={null}
      />
    </>
  );
}
