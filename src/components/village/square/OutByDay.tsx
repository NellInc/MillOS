import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VILLAGE_X } from '../../../constants/marketLayout';
import { MARKET_PEOPLE, sheetOver } from '../../../simulation/marketDay';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';

const SELLERS = MARKET_PEOPLE.filter((one) =>
  ['greengrocer', 'breadseller', 'harvest', 'cheesemonger'].some((of) => one.id === `market-${of}`)
);
/** Whether one of the market's sellers is behind their counter with the sheet off it. */
export const marketOpen = (hour: number) => SELLERS.some((one) => sheetOver(one, hour) < 0.5);

/** The stalls and all that stands round them: metres in the world. */
const ROUND = new THREE.Sphere(new THREE.Vector3(VILLAGE_X, 0.8, 5), 13);
/** Metres from the fountain past which a crate's shadow is too small to see. */
const SHADOWED = 45;
/** Metres past which nobody can tell that a basket has just gone. */
const NEAR = 60;
const frustum = new THREE.Frustum();
const view = new THREE.Matrix4();

/**
 * The crates, baskets, scales and boards that stand round the stalls while the market is open
 * (endSquare). They go when the sellers have gone and are back when the first is, out of sight.
 */
export function OutByDay({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const known = useRef(false);
  useFrame(({ camera }) => {
    if (!group.current) return;
    const game = useGameSimulationStore.getState();
    const out = marketOpen(game.gameTime);
    if (known.current && out === group.current.visible) return;
    const free = !known.current || game.gameSpeed <= 0 || game.timeOfDayHeld;
    if (!free && camera.position.distanceTo(ROUND.center) < NEAR) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      );
      if (frustum.intersectsSphere(ROUND)) return;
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

/** What is drawn of the goods from near by, or from across the square. */
export interface MarketShown {
  readonly goods: THREE.BufferGeometry;
  /** With the chalk boards, what is taken in out of the rain. */
  readonly boards?: THREE.BufferGeometry;
}
/** Metres from the fountain at which the fine goods give way to the plain ones, and back. */
const PLAIN = 30,
  FINE = 27;
/** Shows its first child from near by and its second from farther off, never both. */
export function NearAndFar({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const near = useRef<boolean | null>(null);
  useFrame(({ camera }) => {
    if (!group.current) return;
    const now = camera.position.distanceTo(ROUND.center) < (near.current ? PLAIN : FINE);
    if (now === near.current) return;
    near.current = now;
    const [fine, plain] = group.current.children;
    fine.visible = now;
    plain.visible = !now;
  });
  return <group ref={group}>{children}</group>;
}

/** What the sellers put down on the cobbles, in one draw. */
export function SellersGoods({
  geometry,
  material,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    if (mesh.current) mesh.current.castShadow = camera.position.distanceTo(ROUND.center) < SHADOWED;
  });
  return (
    <mesh
      ref={mesh}
      name="village-market-goods"
      geometry={geometry}
      material={material}
      castShadow
      receiveShadow
      dispose={null}
      userData={{ noStaticBatch: true }}
    />
  );
}
