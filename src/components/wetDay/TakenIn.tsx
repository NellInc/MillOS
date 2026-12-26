import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { isWet } from './wetDayPlan';

/** Metres: nearer than this a chalk board goes only while nobody is looking its way. */
const NEAR = 24;
/** Metres past which a board's shadow is too small to see, and is not drawn. */
const SHADOWED = 32;
const frustum = new THREE.Frustum();
const view = new THREE.Matrix4();
const sphere = new THREE.Sphere();

/**
 * Something carried indoors until the rain stops (art entry C11), chalk first of all.
 * Whoever it belongs to is not seen doing it, so it goes, and comes back, out of sight.
 */
export function TakenIn({
  at,
  reach = 0.8,
  children,
}: {
  /** World metres, and how far round it the things stand. */
  at: readonly [number, number, number];
  reach?: number;
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const known = useRef(false);
  const casters = useRef<{ near: boolean; all: THREE.Object3D[] } | null>(null);
  useFrame(({ camera }) => {
    if (!group.current) return;
    const game = useGameSimulationStore.getState();
    const out = !isWet(shownWeather(game.weather));
    sphere.center.set(at[0], at[1] + 0.6, at[2]);
    const far = camera.position.distanceTo(sphere.center);
    if (!casters.current) {
      const all: THREE.Object3D[] = [];
      group.current.traverse((one) => {
        if (one.castShadow) all.push(one);
      });
      casters.current = { near: true, all };
    }
    if (casters.current.near !== far < SHADOWED) {
      casters.current.near = far < SHADOWED;
      for (const one of casters.current.all) one.castShadow = casters.current.near;
    }
    if (known.current && out === group.current.visible) return;
    if (known.current && game.gameSpeed > 0 && !game.timeOfDayHeld) {
      sphere.radius = reach;
      if (far < NEAR) {
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(
          view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        );
        if (frustum.intersectsSphere(sphere)) return;
      }
    }
    known.current = true;
    group.current.visible = out;
  });
  return (
    <group ref={group} userData={{ noStaticBatch: true }}>
      {children}
    </group>
  );
}

/** One thing out of a mesh of several: village metres, and how far round it reaches. */
export interface LoosePlace {
  readonly at: readonly [x: number, z: number];
  readonly reach: number;
}

/**
 * Several such things in one mesh (one draw), each of them gone or back by itself while
 * nobody is looking its way: its triangles are drawn as nothing. The first in the list that
 * reaches a triangle has it.
 */
export function TakenInEach({
  geometry,
  places,
  offset,
  ...mesh
}: {
  geometry: THREE.BufferGeometry;
  places: readonly LoosePlace[];
  /** Where the mesh's own origin lies in the world. */
  offset: readonly [x: number, z: number];
  name: string;
  material: THREE.Material;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const state = useRef<{ out: boolean[] | null; shadow: boolean }>({ out: null, shadow: true });
  const { own, whole, owner } = useMemo(() => {
    const own = geometry.clone();
    const at = own.getAttribute('position');
    if (!own.index) own.setIndex(Array.from({ length: at.count }, (_, i) => i));
    const whole = Uint32Array.from(own.index!.array);
    const owner = Int8Array.from({ length: whole.length / 3 }, (_, t) => {
      const [x, z] = [at.getX(whole[t * 3]), at.getZ(whole[t * 3])];
      return places.findIndex((one) => Math.hypot(x - one.at[0], z - one.at[1]) < one.reach);
    });
    return { own, whole, owner };
  }, [geometry, places]);
  useEffect(() => () => own.dispose(), [own]);
  useFrame(({ camera }) => {
    if (!ref.current) return;
    const game = useGameSimulationStore.getState();
    const out = !isWet(shownWeather(game.weather));
    const now = state.current;
    const first = !now.out;
    const seen = (now.out ??= places.map(() => true));
    let near = Infinity;
    let changed = false;
    const free = first || game.gameSpeed <= 0 || game.timeOfDayHeld;
    places.forEach(({ at, reach }, i) => {
      sphere.center.set(offset[0] + at[0], 0.4, offset[1] + at[1]);
      const far = camera.position.distanceTo(sphere.center);
      near = Math.min(near, far);
      if (seen[i] === out) return;
      if (!free && far < NEAR) {
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(
          view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        );
        sphere.radius = reach;
        if (frustum.intersectsSphere(sphere)) return;
      }
      seen[i] = out;
      changed = true;
    });
    if (near < SHADOWED !== now.shadow) ref.current.castShadow = now.shadow = near < SHADOWED;
    if (!changed) return;
    const index = own.index!;
    owner.forEach((place, t) => {
      const drawn = place < 0 || seen[place];
      for (let k = 0; k < 3; k++) index.setX(t * 3 + k, drawn ? whole[t * 3 + k] : 0);
    });
    index.needsUpdate = true;
    ref.current.visible = seen.some(Boolean) || owner.includes(-1);
  });
  return (
    <mesh
      {...mesh}
      ref={ref}
      geometry={own}
      castShadow
      receiveShadow
      dispose={null}
      userData={{ noStaticBatch: true }}
    />
  );
}
