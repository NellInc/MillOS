/**
 * THE TRUCK WASH AND THE MILL'S LORRY (art entry D8), in world metres.
 *
 * One clock drives everything (`truckWashMotion.ts`). It is plant time: it stops
 * for a pause and a safety hold, eases off for anybody in the lorry's way, and
 * stands still in a benchmark, so a set view always shows the same picture.
 * `setVisualTerm('truckWashAt', 0.8)` pins the round there for a picture; 1 lets
 * it run.
 *
 * Near, the frame, lorry and brushes are whole. From across the yard each is
 * one plain shape, and nothing is worked out for the water, brushes or driver.
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { MILL_LIVERY } from '../../constants/millLivery';
import { TRUCK_WASH } from '../../constants/truckWashLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getRuntimeMode } from '../../runtime/runtimeMode';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { plantTimeScale } from '../../simulation/pace';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { positionRegistry } from '../../utils/positionRegistry';
import { lampLitMaterial } from '../../utils/lampLitCopy';
import { applyWorldSurface, type WorldSurfaceMaterial } from '../../utils/worldSurface';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorLampPool,
} from '../exterior/ExteriorLighting';
import { lampsLightGround } from '../exterior/ValleyLamps';
import { DistanceLod } from '../performance/DistanceLod';
import { DrivingSeat } from '../scenery/DrivingSeat';
import { feedTankerHoldsWash } from '../yardLife/feedTankerNow';
import {
  LORRY,
  LORRY_DRIVER,
  LORRY_WHEELS,
  millLorryBody,
  millLorryFar,
  millLorryLamps,
  millLorryWheel,
} from './millLorryBody';
import { WASH_SIGNAL, WASH_TUBES, truckWashShapes, washLampGlass } from './truckWashBody';
import {
  BRISTLE_REST,
  SIDE_BRUSH,
  TOP_BRUSH,
  WASH_FIRST_SECONDS,
  WASH_TIMES,
  createWashRound,
  inLorryWay,
  lorryAtRest,
  washRound,
  type WashRound,
} from './truckWashMotion';
import { millLorryNow } from './truckWashNow';
import { WASH_DROPS, WASH_MIST, poseDrops, poseMist } from './truckWashWater';
import { APRON_CONCRETE_SURFACE } from './yardSurfaces';

const W = TRUCK_WASH;
/** Metres at which the whole things give way to the plain ones. */
const NEAR = 46;
const DRIVER_NEAR = 40;
/** The green and cream of the repaint, on its own switch beside the wash's. */
const PAINT = 'artD8paint';
/** Below 1, the part of the round to stand at. */
const PINNED = visualTerm('truckWashAt');
const GALVANISED = new THREE.Color('#ffffff');

const enamel = () =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0 });

const spray = () =>
  new THREE.MeshStandardMaterial({
    color: '#f2f8f8',
    vertexColors: true,
    transparent: true,
    opacity: 0,
    roughness: 1,
    metalness: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
/** What the tubes give the water in the air, which no lamp copy can hold. */
const LAMPLIT_WATER = new THREE.Color('#ffc890');

/** One set for the page: the yard has one wash. */
const MATERIALS = {
  frame: applyWorldSurface(enamel(), 'painted', {
    weatherWet: true,
    grime: 0.22,
    grimeHeight: 1.1,
  }),
  matt: applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }),
    'masonry',
    { weatherWet: true, damp: 0, lichen: 0 }
  ),
  pad: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: APRON_CONCRETE_SURFACE.map,
      roughnessMap: APRON_CONCRETE_SURFACE.roughnessMap,
      roughness: 0.92,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.carriagewayMarking.factor,
      polygonOffsetUnits: POLYGON_OFFSET.carriagewayMarking.units,
    }),
    'paving',
    { weatherWet: true, slabPitch: 0, slabJoint: 0 }
  ),
  brush: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0,
    side: THREE.DoubleSide,
  }),
  lorry: applyWorldSurface(enamel(), 'vehicle', { weatherWet: true, grimeHeight: 2.1 }),
  lorryMatt: applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 }),
    'vehicle',
    { weatherWet: true }
  ),
  glass: new THREE.MeshStandardMaterial({
    color: '#8ea6a8',
    transparent: true,
    opacity: 0.24,
    roughness: 0.06,
    metalness: 0,
    depthWrite: false,
  }),
  film: new THREE.MeshStandardMaterial({
    color: '#161b1c',
    vertexColors: true,
    transparent: true,
    opacity: 0,
    roughness: 0.04,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  }),
  drops: new THREE.MeshStandardMaterial({
    color: '#dcebee',
    transparent: true,
    opacity: 0.62,
    roughness: 0.12,
    metalness: 0,
    depthWrite: false,
  }),
  mist: new THREE.MeshStandardMaterial({
    color: '#eef4f3',
    vertexColors: true,
    transparent: true,
    opacity: 0,
    roughness: 1,
    metalness: 0,
    depthWrite: false,
  }),
  sprayIn: spray(),
  sprayOut: spray(),
  lit: lampLitMaterial('truck-wash-lamplight'),
  litLorry: lampLitMaterial('mill-lorry-lamplight'),
  red: new THREE.MeshStandardMaterial({ color: '#7d1512', emissive: '#ff2a18', roughness: 0.3 }),
  green: new THREE.MeshStandardMaterial({ color: '#0c5a32', emissive: '#25e07a', roughness: 0.3 }),
  headlamp: new THREE.MeshStandardMaterial({
    color: '#fff6df',
    emissive: '#ffe9bd',
    roughness: 0.2,
  }),
  reversing: new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#f4f8ff',
    roughness: 0.2,
  }),
} as const;

const WATER = [MATERIALS.sprayIn, MATERIALS.sprayOut, MATERIALS.mist, MATERIALS.drops];
for (const water of WATER) {
  water.emissive.copy(LAMPLIT_WATER);
  water.emissiveIntensity = 0;
}

/** The lorry's road dirt, on the finish it already wears. */
const lorryDirt = (() => {
  const uniforms = (MATERIALS.lorry as unknown as WorldSurfaceMaterial).userData.millosWorldSurface;
  return (dirt: number) => {
    if (!uniforms) return;
    uniforms.uSurfMask.value.x = 0.05 + 0.75 * dirt;
    uniforms.uSurfMask.value.y = 0.04 + 0.26 * dirt;
    MATERIALS.lorry.roughness = 0.2 + 0.24 * dirt;
  };
})();

/**
 * How far each set of moving copies ever reaches, so that they are culled as a
 * whole. (three would work it out once, from wherever they first stood.)
 */
const REACH = {
  wheels: new THREE.Sphere(new THREE.Vector3(0, 0.5, 0.4), 3.2),
  brushes: new THREE.Sphere(new THREE.Vector3(0, 2, 0), 5),
  water: new THREE.Sphere(new THREE.Vector3(0, 2, 2), 14),
} as const;

const MOVES = { dynamic: true, noStaticBatch: true } as const;
const NO_WATER: Pick<WashRound, 'preRinse' | 'rinse'> = { preRinse: 0, rinse: 0 };
const SIGNAL_LENS = new THREE.CircleGeometry(WASH_SIGNAL.radius, 20).rotateY(Math.PI);
const TUBE_LAMP = washLampGlass();

const quaternion = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3();
const place = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ACROSS = new THREE.Vector3(1, 0, 0);
const OVER = new THREE.Quaternion().setFromAxisAngle(ACROSS, Math.PI);
/** The same wheel for both sides: its outer face to the west, half a turn round. */
const WEST = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
const LYING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

export function MillTruckWash() {
  const root = useRef<THREE.Group>(null);
  const lorry = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const brushes = useRef<THREE.InstancedMesh>(null);
  const west = useRef<THREE.Mesh>(null);
  const east = useRef<THREE.Mesh>(null);
  const top = useRef<THREE.Mesh>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const mist = useRef<THREE.InstancedMesh>(null);
  const film = useRef<THREE.Mesh>(null);
  const sprayIn = useRef<THREE.Mesh>(null);
  const sprayOut = useRef<THREE.Mesh>(null);
  const lit = useRef<THREE.Mesh>(null);
  const litLorry = useRef<THREE.Mesh>(null);
  const ahead = useRef<THREE.Mesh>(null);
  const behind = useRef<THREE.Mesh>(null);
  const [driver, setDriver] = useState(false);
  const reduced = useReducedMotion();
  const plain = useGraphicsStore((s) => s.graphics.quality === 'low');
  const now = useMemo(
    () => ({
      seconds: WASH_FIRST_SECONDS,
      rate: 1,
      round: createWashRound(),
      drawn: NaN,
      /** The moment the near parts were last put in place for. */
      posed: NaN,
      dirt: NaN,
    }),
    []
  );
  const held = useMemo(() => {
    const mode = getRuntimeMode();
    return mode.benchmark && !mode.motionCapture;
  }, []);
  const shapes = useMemo(
    () => ({
      frame: truckWashShapes.frame(),
      body: millLorryBody(),
      wheel: millLorryWheel(),
    }),
    []
  );

  useEffect(() => {
    millLorryNow.minX = W.x - LORRY.halfWidth;
    millLorryNow.maxX = W.x + LORRY.halfWidth;
    millLorryNow.minZ = W.z + W.restZ - LORRY.halfLength;
    millLorryNow.maxZ = W.z + W.restZ + LORRY.halfLength;
    millLorryNow.present = true;
    return () => {
      millLorryNow.present = false;
      millLorryNow.moving = false;
    };
  }, []);

  useFrame(({ camera }, delta) => {
    const group = root.current;
    const cab = lorry.current;
    if (!group || !cab) return;
    const game = useGameSimulationStore.getState();
    const { round } = now;

    // ---- The clock ----
    if (PINNED.value < 1) now.seconds = Math.max(0, PINNED.value) * WASH_TIMES.round;
    else if (held || reduced) now.seconds = WASH_FIRST_SECONDS;
    else if (game.gameSpeed > 0) {
      let clear = !selectSafetyHoldActive(game);
      if (clear && firstPersonPose.active)
        clear = !inLorryWay(round, firstPersonPose.x, firstPersonPose.z);
      if (clear && round.driving > 0)
        for (const other of positionRegistry.getAllEntities())
          if (inLorryWay(round, other.x, other.z)) {
            clear = false;
            break;
          }
      // Art entry D19: the feed tanker crosses before the wash, on its way in and out.
      if (clear && round.driving > 0) clear = !feedTankerHoldsWash();
      const step = Math.min(delta, 0.1);
      now.rate = THREE.MathUtils.damp(now.rate, clear ? 1 : 0, 5, step);
      if (!clear && now.rate < 0.02) now.rate = 0;
      // At a faster pace the wash comes round sooner; it is never seen to race.
      const pace = Math.min(2, plantTimeScale(game.gameSpeed));
      now.seconds = (now.seconds + step * now.rate * pace) % WASH_TIMES.round;
    }
    if (now.seconds !== now.drawn) washRound(now.seconds, round);
    now.drawn = now.seconds;

    millLorryNow.moving = round.speed !== 0;
    millLorryNow.atRest = lorryAtRest(round);
    millLorryNow.minZ = W.z + round.lorryZ - LORRY.halfLength;
    millLorryNow.maxZ = W.z + round.lorryZ + LORRY.halfLength;

    // ---- What a distant camera sees too ----
    cab.position.z = round.lorryZ;
    const beyondPad = THREE.MathUtils.clamp(Math.abs(round.lorryZ) - 5.4, 0, 1);
    cab.position.y = W.pad.top + (EXTERIOR_LAYERS.ground - W.pad.top) * beyondPad;
    if (Math.abs(round.dirt - now.dirt) > 0.004 || Number.isNaN(now.dirt)) {
      now.dirt = round.dirt;
      lorryDirt(round.dirt);
    }

    const distance = Math.hypot(camera.position.x - W.x, camera.position.z - W.z);
    const close = distance < DRIVER_NEAR + (driver ? 4 : 0) && !plain;
    if (close !== driver) setDriver(close);
    if (distance > NEAR + 14) return;
    // Its own mark, so that a held clock still sets out the parts of whoever comes near.
    const changed = now.seconds !== now.posed;
    now.posed = now.seconds;

    // ---- Near only ----
    const wheel = wheels.current;
    if (wheel && changed) {
      LORRY_WHEELS.forEach(([x, z, side], i) => {
        quaternion.setFromAxisAngle(ACROSS, round.roll);
        if (side < 0) quaternion.multiply(WEST);
        matrix.compose(place.set(x, LORRY.wheelRadius, z), quaternion, scale.set(1, 1, 1));
        wheel.setMatrixAt(i, matrix);
      });
      wheel.instanceMatrix.needsUpdate = true;
    }
    const brush = brushes.current;
    if (brush && changed) {
      const spread = BRISTLE_REST + (1 - BRISTLE_REST) * round.spin;
      const side = SIDE_BRUSH.radius * spread;
      const middle = SIDE_BRUSH.baseY + SIDE_BRUSH.length / 2;
      for (const s of [-1, 1]) {
        // The west brush is the east one turned over, so both sweep the lorry backwards.
        quaternion.setFromAxisAngle(UP, round.brushAngle);
        if (s < 0) quaternion.premultiply(OVER);
        matrix.compose(
          place.set(s * round.sideX, middle, W.sideBrushZ),
          quaternion,
          scale.set(side, SIDE_BRUSH.length, side)
        );
        brush.setMatrixAt(s < 0 ? 0 : 1, matrix);
      }
      const roof = TOP_BRUSH.radius * spread;
      quaternion.setFromAxisAngle(UP, round.brushAngle).premultiply(LYING);
      matrix.compose(
        place.set(0, round.topY, W.topBrushZ),
        quaternion,
        scale.set(roof, TOP_BRUSH.length, roof)
      );
      brush.setMatrixAt(2, matrix);
      brush.instanceMatrix.needsUpdate = true;
      if (west.current) west.current.position.x = -round.sideX;
      if (east.current) east.current.position.x = round.sideX;
      if (top.current) top.current.position.y = round.topY;
    }
    if (changed) {
      MATERIALS.film.opacity = 0.74 * round.floor;
      if (film.current) film.current.visible = round.floor > 0.01;
    }
    // ---- The lamps, whose level goes on changing while the wash stands still ----
    {
      const level = EXTERIOR_LAMP_LEVEL.value;
      const lamps = 0.35 + 0.65 * level;
      MATERIALS.green.emissiveIntensity = 1.6 * lamps * round.green;
      MATERIALS.red.emissiveIntensity = 1.4 * lamps * (1 - round.green);
      MATERIALS.headlamp.emissiveIntensity = (0.5 + 1.6 * level) * round.driving;
      MATERIALS.reversing.emissiveIntensity = (0.6 + 1.2 * level) * round.reversing;
      if (ahead.current) ahead.current.visible = round.driving > 0.01;
      if (behind.current) behind.current.visible = round.reversing > 0.01;
      // With E11 the tubes light the frame, the pad and the lorry themselves.
      const own = lampsLightGround() ? 0 : level;
      const inside = THREE.MathUtils.clamp((8 - Math.abs(round.lorryZ - WASH_TUBES.z)) / 4, 0, 1);
      MATERIALS.lit.opacity = own;
      MATERIALS.litLorry.opacity = own * inside;
      if (lit.current) lit.current.visible = own > 0.002;
      if (litLorry.current) litLorry.current.visible = own * inside > 0.002;
      for (const water of WATER) water.emissiveIntensity = 0.3 * level;
    }
    if (drops.current) {
      const wet = !plain && round.preRinse + round.wash + round.rinse + round.drip > 0.01;
      if (wet) poseDrops(drops.current, now.seconds, round);
      drops.current.visible = wet;
    }
    if (mist.current) {
      const thick = plain ? 0 : Math.max(round.wash, round.preRinse, round.rinse);
      if (thick > 0.01) poseMist(mist.current, now.seconds, round, camera);
      mist.current.visible = thick > 0.01;
      MATERIALS.mist.opacity = 0.27 * thick;
    }
    const flows = plain ? NO_WATER : round;
    // The pumps are never quite even.
    const beat = 0.86 + 0.14 * Math.sin(now.seconds * 17) * Math.sin(now.seconds * 7.3);
    MATERIALS.sprayIn.opacity = 0.95 * flows.preRinse * beat;
    MATERIALS.sprayOut.opacity = 0.95 * flows.rinse * beat;
    if (sprayIn.current) sprayIn.current.visible = flows.preRinse > 0.01;
    if (sprayOut.current) sprayOut.current.visible = flows.rinse > 0.01;
  });

  useLayoutEffect(() => {
    if (wheels.current) wheels.current.boundingSphere = REACH.wheels.clone();
    if (brushes.current) brushes.current.boundingSphere = REACH.brushes.clone();
    if (drops.current) drops.current.boundingSphere = REACH.water.clone();
    if (mist.current) mist.current.boundingSphere = REACH.water.clone();
  }, [plain]);

  useEffect(() => {
    // The repaint alone can be taken off: the same shapes in galvanised grey.
    return onVisualTerm(PAINT, (value) => {
      const painted = value > 0;
      for (const material of [MATERIALS.frame, MATERIALS.lorry]) {
        if (material.vertexColors === painted) continue;
        material.vertexColors = painted;
        material.color.copy(GALVANISED).multiplyScalar(painted ? 1 : 0.55);
        material.needsUpdate = true;
      }
    });
  }, []);

  return (
    <group ref={root} name="mill-truck-wash" position={[W.x, 0, W.z]} userData={MOVES}>
      <mesh
        name="truck-wash-pad"
        geometry={truckWashShapes.pad()}
        material={MATERIALS.pad}
        receiveShadow
      />
      <DistanceLod distances={[0, NEAR]} hysteresis={0.08}>
        <group name="wash-near">
          <mesh geometry={shapes.frame.paint} material={MATERIALS.frame} castShadow receiveShadow />
          <mesh geometry={shapes.frame.matt} material={MATERIALS.matt} castShadow receiveShadow />
          <mesh
            ref={west}
            geometry={truckWashShapes.sideCarriage()}
            material={MATERIALS.frame}
            position={[-SIDE_BRUSH.idleX, 0, W.sideBrushZ]}
            castShadow
          />
          <mesh
            ref={east}
            geometry={truckWashShapes.sideCarriage()}
            material={MATERIALS.frame}
            position={[SIDE_BRUSH.idleX, 0, W.sideBrushZ]}
            castShadow
          />
          <mesh
            ref={top}
            geometry={truckWashShapes.topCarriage()}
            material={MATERIALS.frame}
            position={[0, TOP_BRUSH.idleY, W.topBrushZ]}
            castShadow
          />
          <instancedMesh
            ref={brushes}
            name="truck-wash-brushes"
            args={[truckWashShapes.brush(), MATERIALS.brush, 3]}
            castShadow
            receiveShadow
          />
          <mesh
            ref={film}
            geometry={truckWashShapes.film()}
            material={MATERIALS.film}
            receiveShadow
          />
          <mesh
            geometry={SIGNAL_LENS}
            material={MATERIALS.red}
            position={[WASH_SIGNAL.x, WASH_SIGNAL.redY, WASH_SIGNAL.z - 0.085]}
          />
          <mesh
            geometry={SIGNAL_LENS}
            material={MATERIALS.green}
            position={[WASH_SIGNAL.x, WASH_SIGNAL.greenY, WASH_SIGNAL.z - 0.085]}
          />
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              geometry={TUBE_LAMP}
              material={EXTERIOR_LAMP_LENS_MATERIAL}
              position={[side * WASH_TUBES.x, WASH_TUBES.y, WASH_TUBES.z]}
            />
          ))}
          <ExteriorLampPool radius={3.4} />
          <mesh
            ref={lit}
            geometry={truckWashShapes.lit()}
            material={MATERIALS.lit}
            visible={false}
          />
          {!plain && (
            <>
              <mesh
                ref={sprayIn}
                geometry={truckWashShapes.sprayIn()}
                material={MATERIALS.sprayIn}
                visible={false}
                renderOrder={RENDER_ORDER.steamPlume}
              />
              <mesh
                ref={sprayOut}
                geometry={truckWashShapes.sprayOut()}
                material={MATERIALS.sprayOut}
                visible={false}
                renderOrder={RENDER_ORDER.steamPlume}
              />
              <instancedMesh
                ref={drops}
                args={[WASH_DROPS.shape, MATERIALS.drops, WASH_DROPS.count]}
                visible={false}
                renderOrder={RENDER_ORDER.steamPlume}
              />
              <instancedMesh
                ref={mist}
                args={[WASH_MIST.shape, MATERIALS.mist, WASH_MIST.count]}
                visible={false}
                renderOrder={RENDER_ORDER.steamPlume}
              />
            </>
          )}
        </group>
        <mesh
          name="wash-far"
          geometry={truckWashShapes.far()}
          material={MATERIALS.frame}
          castShadow
          receiveShadow
        />
      </DistanceLod>
      <group ref={lorry} name="mill-lorry" position={[0, 0, W.restZ]}>
        <DistanceLod distances={[0, NEAR]} hysteresis={0.08}>
          <group name="mill-lorry-near">
            <mesh
              geometry={shapes.body.paint}
              material={MATERIALS.lorry}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={shapes.body.matt}
              material={MATERIALS.lorryMatt}
              castShadow
              receiveShadow
            />
            <instancedMesh
              ref={wheels}
              args={[shapes.wheel, MATERIALS.lorryMatt, LORRY_WHEELS.length]}
              castShadow
            />
            <mesh
              ref={litLorry}
              geometry={truckWashShapes.litOn([shapes.body.paint, shapes.body.matt])}
              material={MATERIALS.litLorry}
              visible={false}
            />
            <mesh
              ref={ahead}
              geometry={millLorryLamps('ahead')}
              material={MATERIALS.headlamp}
              visible={false}
            />
            <mesh
              ref={behind}
              geometry={millLorryLamps('behind')}
              material={MATERIALS.reversing}
              visible={false}
            />
            <mesh
              geometry={shapes.body.glass}
              material={MATERIALS.glass}
              renderOrder={RENDER_ORDER.vehicleGlass}
            />
            {driver && (
              <Suspense fallback={null}>
                <DrivingSeat
                  station={LORRY_DRIVER}
                  id="mill-lorry-driver"
                  shirt={MILL_LIVERY.green}
                />
              </Suspense>
            )}
          </group>
          <mesh
            name="mill-lorry-far"
            geometry={millLorryFar()}
            material={MATERIALS.lorry}
            castShadow
            receiveShadow
          />
        </DistanceLod>
      </group>
    </group>
  );
}
