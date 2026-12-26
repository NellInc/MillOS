import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { shownHour } from '../../runtime/openingHour';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { handGeometry, handMatrix, handTurns, type ClockDial } from './clockDials';

const matrix = new THREE.Matrix4();
const turns: [number, number] = [0, 0];

function turnHands(mesh: THREE.InstancedMesh, dials: readonly ClockDial[], hour: number) {
  handTurns(hour, turns);
  for (let i = 0; i < dials.length; i++)
    for (const hand of [0, 1] as const)
      mesh.setMatrixAt(i * 2 + hand, handMatrix(dials[i], hand, turns[hand], matrix));
  mesh.instanceMatrix.needsUpdate = true;
}

/** The hands of any number of clocks, in one draw, on the plant's own time (A18). */
export function ClockHands({
  dials,
  material,
  glow,
  name,
}: {
  dials: readonly ClockDial[];
  material: THREE.Material;
  /** For the staff rooms' materials, which take the rooms' lamplight per vertex. */
  glow?: boolean;
  name: string;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const shown = useRef(NaN);
  const geometry = useMemo(() => {
    const made = handGeometry();
    if (glow) {
      const { count } = made.getAttribute('position');
      made.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
      made.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
    }
    return made;
  }, [glow]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const colour = new THREE.Color();
    dials.forEach((dial, i) => {
      colour.set(dial.hands);
      for (const hand of [0, 1]) mesh.setColorAt(i * 2 + hand, colour);
    });
    // Placed at once: a copy that waits for its first frame lies at the middle of the hall.
    shown.current = shownHour(useGameSimulationStore.getState().gameTime);
    turnHands(mesh, dials, shown.current);
    mesh.computeBoundingSphere();
  }, [dials, geometry, material]); // a new material makes a new mesh
  useFrame(() => {
    const mesh = ref.current;
    const hour = shownHour(useGameSimulationStore.getState().gameTime);
    if (!mesh || hour === shown.current) return;
    shown.current = hour;
    turnHands(mesh, dials, hour);
  });
  return (
    <instancedMesh
      ref={ref}
      name={name}
      args={[geometry, material, dials.length * 2]}
      userData={{ dynamic: true }}
    />
  );
}
