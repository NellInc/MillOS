/**
 * THE WHEAT CLEANER AT WORK (art entry B24), mounted once in world metres. It is
 * a picture of a step the plant's figures already hold: nothing here counts,
 * holds or changes a kilo. It shakes and runs on the drawn clock at the line's own
 * rate, runs down when the line stops, and holds still while the clock is held.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WHEAT_CLEANER } from '../../constants/branLayout';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { clampFrameDelta, easeToward } from '../../simulation/lineFlow';
import { plantTimeScale } from '../../simulation/pace';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { createStockMaterial, stockPicture } from '../flow/grainPicture';
import { DISTANCE_LOD } from '../performance/DistanceLod';
import { dressLivery } from './liveryFinish';
import { LIVERY } from './machineLivery';
import {
  RIDER_TONES,
  RIDERS,
  SHAKER,
  SIEVE,
  wheatCleanerBins,
  wheatCleanerGlass,
  wheatCleanerSieve,
  wheatCleanerStand,
  wheatCleanerWheat,
  wheatCleanerWheel,
  writeRider,
} from './wheatCleanerShape';

/** Metres to where it is one plain shape, and back again. */
const FAR = 27;
const NEAR_AGAIN = 24;
/** Metres to where straw and stones can be told on the wire, the wheel turning, and a pane. */
const CLOSE = 15;
/** Shakes a second at the line's usual pace, and seconds to run down. */
const SHAKES = 3.1;
const RUN_DOWN = 1.1;
/** Metres a second that wheat falls in the glass. */
const FALL = 1.05;
/** Seconds for a straw to ride over the wire and off its end. */
const RIDE_SECONDS = 5.5;

const matrix = new THREE.Matrix4();
const PANE = {
  name: 'wheat-cleaner-glass',
  color: '#d5e6e4',
  metalness: 0.1,
  roughness: 0.08,
  envMapIntensity: 2.2,
  opacity: 0.13,
  transparent: true,
  depthWrite: false,
} as const;

function createParts() {
  const plain = [
    wheatCleanerStand(false),
    wheatCleanerSieve(false).rotateX(SIEVE.fall).translate(0, SIEVE.y, SIEVE.z),
  ];
  const far = mergeGeometries(plain);
  plain.forEach((g) => g.dispose());
  const grain = createStockMaterial(stockPicture(), { lamp: 0.12 });
  const loose = new THREE.MeshStandardMaterial({ name: 'wheat-cleaner-riders', roughness: 0.9 });
  const riders = new THREE.InstancedMesh(
    // Flat facets, as the stones in the tub have; drawn out thin it is a straw.
    new THREE.IcosahedronGeometry(0.5, 0),
    loose,
    RIDERS.straws + RIDERS.stones
  );
  riders.name = 'wheat-cleaner-riders';
  const rough = new THREE.MeshStandardMaterial({
    name: 'wheat-cleaner-bins',
    vertexColors: true,
    roughness: 0.93,
  });
  const tint = new THREE.Color();
  for (let i = 0; i < riders.count; i += 1)
    riders.setColorAt(
      i,
      tint.set(RIDER_TONES[i < RIDERS.straws ? i % 4 : 4 + (i % (RIDER_TONES.length - 4))])
    );
  riders.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0.8), 2.4);
  const parts = {
    stand: dressLivery(wheatCleanerStand(true)),
    sieve: dressLivery(wheatCleanerSieve(true)),
    wheel: dressLivery(wheatCleanerWheel()),
    far: dressLivery(far),
    pane: wheatCleanerGlass(),
    wheat: wheatCleanerWheat(),
    grain,
    glass: new THREE.MeshStandardMaterial(PANE),
    bins: wheatCleanerBins(),
    rough,
    riders,
    dispose() {
      const { stand, sieve, wheel, far: plainFar, pane, bins } = parts;
      for (const g of [stand, sieve, wheel, plainFar, pane, bins]) g.dispose();
      rough.dispose();
      parts.wheat.geometry.dispose();
      riders.geometry.dispose();
      riders.dispose();
      loose.dispose();
      grain.dispose();
      parts.glass.dispose();
    },
  };
  return parts;
}

export function WheatCleaner() {
  const reducedMotion = useReducedMotion();
  const parts = useMemo(createParts, []);
  useEffect(() => () => parts.dispose(), [parts]);
  const near = useRef<THREE.Group>(null);
  const far = useRef<THREE.Mesh>(null);
  const sieve = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Mesh>(null);
  const pane = useRef<THREE.Mesh>(null);
  const bins = useRef<THREE.Mesh>(null);
  const screen = useRef<THREE.Mesh>(null);
  const run = useRef({ rate: Number.NaN, turned: 0, isFar: false, drawn: -1 }).current;

  useFrame(({ camera }, delta) => {
    const { x, y, z } = camera.position;
    const away = Math.hypot(x - WHEAT_CLEANER.x, y - 2, z - WHEAT_CLEANER.z);
    run.isFar = DISTANCE_LOD.enabled && away > (run.isFar ? NEAR_AGAIN : FAR);
    if (near.current) near.current.visible = !run.isFar;
    if (far.current) far.current.visible = run.isFar;
    if (run.isFar) return;

    const game = useGameSimulationStore.getState();
    const line = selectSafetyHoldActive(game)
      ? 0
      : Math.max(0, useProductionStore.getState().productionSpeed);
    // First seen, it has long been running: nothing starts up because somebody looked.
    if (Number.isNaN(run.rate)) run.rate = line;
    const seconds = clampFrameDelta(delta) * plantTimeScale(game.gameSpeed);
    if (seconds > 0) {
      run.rate = easeToward(run.rate, line, seconds, RUN_DOWN);
      if (run.rate < 0.02 && line === 0) run.rate = 0;
      // Never half a shake in a frame, however fast the plant's clock runs.
      if (!reducedMotion) run.turned += Math.min(run.rate * seconds, 0.4 / SHAKES);
    }
    const close = away < CLOSE;
    parts.riders.visible = close;
    if (wheel.current) wheel.current.visible = close;
    if (pane.current) pane.current.visible = close;
    // From further off the stand's shadow covers these two.
    if (bins.current) bins.current.castShadow = close;
    if (screen.current) screen.current.castShadow = close;
    if (run.turned === run.drawn) return;
    run.drawn = run.turned;
    const turn = run.turned * SHAKES * Math.PI * 2;
    if (sieve.current) {
      const throwBy = SHAKER.throw * Math.sin(turn);
      sieve.current.position.set(0, SIEVE.y + 0.12 * Math.abs(throwBy), SIEVE.z + throwBy);
    }
    if (wheel.current) wheel.current.rotation.x = turn;
    parts.wheat.run(run.turned * FALL);
    if (parts.riders.visible) {
      for (let i = 0; i < parts.riders.count; i += 1)
        parts.riders.setMatrixAt(i, writeRider(i, run.turned / RIDE_SECONDS, matrix));
      parts.riders.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group
      name="wheat-cleaner"
      position={[WHEAT_CLEANER.x, 0, WHEAT_CLEANER.z]}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <group ref={near}>
        <mesh geometry={parts.stand} material={LIVERY} castShadow receiveShadow />
        <mesh ref={bins} geometry={parts.bins} material={parts.rough} castShadow receiveShadow />
        <group ref={sieve} position={[0, SIEVE.y, SIEVE.z]} rotation={[SIEVE.fall, 0, 0]}>
          <mesh ref={screen} geometry={parts.sieve} material={LIVERY} castShadow receiveShadow />
          <mesh geometry={parts.wheat.geometry} material={parts.grain} receiveShadow />
        </group>
        <mesh
          ref={wheel}
          geometry={parts.wheel}
          material={LIVERY}
          position={[SHAKER.x, SHAKER.y, SHAKER.z]}
        />
        <mesh
          ref={pane}
          geometry={parts.pane}
          material={parts.glass}
          renderOrder={RENDER_ORDER.vehicleGlass}
        />
        <primitive object={parts.riders} />
      </group>
      <mesh ref={far} geometry={parts.far} material={LIVERY} visible={false} receiveShadow />
    </group>
  );
}
