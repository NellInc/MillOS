/**
 * THE FEED TANKER AND THE BIN IT LOADS FROM (art entry D19), mounted once in
 * world metres. What it does, and whose load it is, is `feedTankerRound.ts`;
 * this moves the shapes, reads the plant's count of bran and shorts, and tells
 * the walking body and the valley's cars where the tanker is.
 *
 * `setVisualTerm('feedTankerAt', 0.6)` sets the round at that place for a
 * picture (see `PLACES`), and lets it run on from there; 1 is the round as the
 * plant has it. An instrument, not a second behaviour.
 */
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { merchantBran } from '../../constants/branLayout';
import { FEED_BIN, FEED_TANKER } from '../../constants/feedTankerLayout';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { visualTerm } from '../../runtime/visualTerms';
import {
  bayOpen,
  createFeedDriver,
  createFeedPose,
  FEED_BIN_KG,
  FEED_LOAD_KG,
  feedPose,
  feedRoad,
  feedRoundAt,
  inBin,
  sampleFeedDriver,
  sleeveDown,
  stepFeedRound,
  type FeedRound,
  type FeedStage,
} from '../../simulation/feedTankerRound';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import type { TrafficBody } from '../../simulation/vehicles/valleyTraffic';
import { createCrewPose } from '../../simulation/yardCrew';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { positionRegistry } from '../../utils/positionRegistry';
import ErrorBoundary from '../ErrorBoundary';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { WorkerModel } from '../models/WorkerModel';
import { DrivingSeat } from '../scenery/DrivingSeat';
import { footprint, roadLight, tyreShade } from '../scenery/vehicleFootprint';
import { millLorryNow } from '../truckbay/truckWashNow';
import { getWorkerAppearance } from '../workers/workerTypes';
import {
  BAY_LAMPS,
  BIN_GAUGE,
  BRAN,
  dialNeedle,
  driverFar,
  feedBayPaint,
  feedBin,
  feedBinFar,
  fillingSleeve,
  LOAD_DIAL,
  NIGHT_LAMPS,
  SIGHT_GLASS,
  sightGlass,
  SLEEVE,
  sleeveFoot,
} from './feedBinShape';
import { BAY_COACH, BAY_STEEL, POLISHED } from './feedTankerMetal';
import { feedTankerNow } from './feedTankerNow';
import {
  feedTankerShapes,
  TANKER_DOOR,
  TANKER_LAMPS,
  TANKER_STATION,
  TANKER_WHEEL,
  TANKER_WHEELS,
} from './feedTankerShape';
import { createMotion, placeExtra, stepSettling, type Extra } from './peopleOnFoot';
import { lampFace, lampLight } from './valleyLamps';
import { GLASS } from './valleyMaterials';
import { useTrafficWorld, writeWheel } from './ValleyTraffic';
import { valleyTrafficNow } from './valleyTrafficNow';

const GROUND = EXTERIOR_LAYERS.ground;
/**
 * The lamps' light on the ground goes down before the shade of what stands in it
 * (`endCars`). Laid over it, the light washed the dark from under the tanker's tyres.
 */
const POOL_ORDER = artOn('endCars') ? RENDER_ORDER.floorDeposits - 1 : RENDER_ORDER.floorEffects;
/** A loaded tyre is a little flat where it stands (`endCars`). */
const STANDS_AT = TANKER_WHEEL.radius - (artOn('endCars') ? 0.012 : 0);
const OVERLAY = EXTERIOR_LAYERS.groundOverlay;
/** Metres to where the tanker and the bin become plain shapes, and back again. */
const NEAR = 58;
const NEAR_AGAIN = 52;
/** The same from inside the hall, through its glass. */
const NEAR_INDOORS = 19;
/** Metres to where the driver is one plain figure. */
const BODY_FAR = 62;
/** Close enough to see bran fall behind a glass. */
const GRAINS_FAR = 30;
const FLAKES = 26;
const LAMPS = 14;

const CANVAS = new THREE.MeshStandardMaterial({
  name: 'feed-sleeve',
  color: '#d3c8ac',
  roughness: 0.86,
  side: THREE.DoubleSide,
});
const LOOSE = new THREE.MeshStandardMaterial({
  name: 'feed-bran',
  color: BRAN,
  roughness: 0.95,
});
const NEEDLE = new THREE.MeshStandardMaterial({
  name: 'feed-needle',
  color: '#a3201b',
  roughness: 0.6,
  side: THREE.DoubleSide,
});
const BAY_PAINT = new THREE.MeshStandardMaterial({
  name: 'feed-bay-paint',
  vertexColors: true,
  transparent: true,
  roughness: 0.8,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});

const HEAD = new THREE.Color(2.6, 2.25, 1.6);
const TAIL = new THREE.Color(0.75, 0.035, 0.02);
const BRAKE = new THREE.Color(2.4, 0.1, 0.05);
const AMBER = new THREE.Color(2.3, 0.85, 0.05);
const WHITE = new THREE.Color(1.6, 1.6, 1.5);
const COME = new THREE.Color(0.12, 1.9, 0.6);
const STAY = new THREE.Color(2.2, 0.12, 0.08);
const WARM = new THREE.Color(2.3, 1.9, 1.25);

// ---- Places in the round for a picture ----
const PINNED = visualTerm('feedTankerAt');
type Place = readonly [
  upTo: number,
  stage: FeedStage,
  t: number,
  s: number,
  v: number,
  board: number,
  bin: number,
];
const PLACES: readonly Place[] = [
  [0.05, 'in', 9, 118, 7, 0, 2300],
  [0.15, 'in', 24, 196, 4, 0, 2300],
  [0.25, 'back', 0, 0, 0, 0, 2300],
  [0.35, 'arrive', 0, 0, 0, 0, 2300],
  [0.45, 'arrive', 14, 0, 0, 0, 2300],
  [0.55, 'fill', 0, 0, 0, 1700, 1600],
  [0.65, 'leave', 0, 0, 0, FEED_LOAD_KG, 120],
  [0.75, 'ready', 0, 0, 0, FEED_LOAD_KG, 160],
  [0.85, 'out', 8, 13, 3, FEED_LOAD_KG, 240],
  [1, 'away', 0, 0, 0, 0, 1900],
];
/** Kilos a pinned round is ahead of the plant's own count. */
let ahead = 0;
function placed(at: number, made: number): FeedRound {
  const [, stage, t, s, v, board, bin] = PLACES.find(([upTo]) => at < upTo)!;
  ahead = board + bin;
  const round = feedRoundAt(0);
  return Object.assign(
    round,
    { stage, t, v, board, taken: made + board, made: made + ahead },
    legStart(stage, s)
  );
}
const legStart = (stage: FeedStage, s: number) =>
  stage === 'in' || stage === 'back' || stage === 'out' ? { s } : {};

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4();
const body = new THREE.Matrix4();
const smooth = THREE.MathUtils.smoothstep;

export function FeedTankerYard() {
  const reducedMotion = useReducedMotion();
  const people = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  // ART A25: the shade under it is drawn with everything else that moves.
  const allMovers = useArtSwitch('A25');
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const now = useMemo(
    () => ({
      round: feedRoundAt(merchantBran(useMaterialFlowStore.getState().byproductKg)),
      pose: createFeedPose(),
      driver: createFeedDriver(),
      road: { in: false, out: false },
      phase: '' as string | undefined,
      age: 0,
      seen: false,
      pin: 1,
      pool: Array.from(
        { length: 10 },
        (): TrafficBody => ({ x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, speed: 0 })
      ),
      flash: 0,
      grains: 0,
      near: false,
      plain: false,
      binNear: false,
      pitch: 0,
      speed: 0,
    }),
    []
  );
  const readWorld = useTrafficWorld();
  const standing = useMemo(() => [now.pose], [now]);
  const nobody = useMemo(() => [], []);

  // ---- The round. Before everything that reads it, whichever mounted first. ----
  useFrame(({ scene, camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    // With D7 on its own clock has done this for everybody already.
    if (!artOn('D7')) stepSettling(clock, delta);
    // Art entry B24: the farm's trailer has its share, and the merchant the rest.
    const ledger = merchantBran(useMaterialFlowStore.getState().byproductKg);
    if (PINNED.value !== now.pin) {
      now.pin = PINNED.value;
      ahead = 0;
      now.round = now.pin < 1 ? placed(now.pin, ledger) : feedRoundAt(ledger);
    } else if (clock.cut && now.pin === 1) now.round = feedRoundAt(ledger);
    const { round, pose, road } = now;
    const rolling = round.stage === 'in' || round.stage === 'back' || round.stage === 'out';
    const world = readWorld(scene, camera, clock, rolling ? standing : nobody);

    const { lorryPhase } = world.road;
    if (lorryPhase !== now.phase) {
      now.seen = now.phase !== '';
      now.phase = lorryPhase;
      now.age = 0;
    } else now.age += clock.elapsed;
    feedRoad(
      {
        lorryPhase,
        lorryAge: now.age,
        lorrySeen: now.seen,
        lorryZ: world.road.lorryZ,
        lorryIn: world.road.lorryIn,
        coach: world.road.coach,
        hour: world.road.hour,
        washBusy: millLorryNow.present && !millLorryNow.atRest,
      },
      road
    );
    if (rolling && clock.elapsed > 0) {
      let used = 0;
      const put = (x: number, z: number, yaw: number, halfLength: number, halfWidth: number) => {
        if (used === now.pool.length) return;
        const other = now.pool[used++];
        other.x = x;
        other.z = z;
        other.yaw = yaw;
        other.halfLength = halfLength;
        other.halfWidth = halfWidth;
        other.speed = 0;
        world.bodies.push(other);
      };
      for (const entity of positionRegistry.getAllEntities())
        if (entity.kind === 'forklift') put(entity.x, entity.z, 0, 1.6, 1.6);
      if (millLorryNow.present) {
        const { minX, maxX, minZ, maxZ } = millLorryNow;
        put((minX + maxX) / 2, (minZ + maxZ) / 2, 0, (maxZ - minZ) / 2, (maxX - minX) / 2);
      }
      for (const car of valleyTrafficNow.vehicles) if (car.present) world.bodies.push(car);
    }
    if (clock.elapsed > 0)
      stepFeedRound(round, clock.elapsed, {
        made: ledger + ahead,
        road,
        bodies: world.bodies,
        walkers: world.walkers,
      });

    feedPose(round, pose);
    const solid = feedTankerNow.body;
    const middle = (FEED_TANKER.front - FEED_TANKER.back) / 2;
    solid.x = pose.x + Math.sin(pose.yaw) * middle;
    solid.z = pose.z + Math.cos(pose.yaw) * middle;
    solid.yaw = pose.yaw;
    solid.speed = pose.speed;
    solid.present = pose.visible;
    feedTankerNow.round = round;
  }, -2);
  useEffect(() => {
    const solid = feedTankerNow.body;
    solid.halfLength = (FEED_TANKER.front + FEED_TANKER.back) / 2;
    solid.halfWidth = FEED_TANKER.half;
    valleyTrafficNow.tanker = solid;
    return () => {
      solid.present = false;
      valleyTrafficNow.tanker = null;
      feedTankerNow.round = null;
      ahead = 0;
    };
  }, []);

  const shapes = useMemo(
    () => ({
      ...feedTankerShapes(),
      bin: feedBin(),
      binFar: feedBinFar(),
      paint: feedBayPaint(),
      sleeve: fillingSleeve(),
      foot: sleeveFoot(),
      needle: dialNeedle(),
      figure: driverFar(),
      sight: sightGlass(),
      column: new THREE.BoxGeometry(BIN_GAUGE.wide, 1, 0.03).translate(0, 0.5, 0),
      flake: new THREE.TetrahedronGeometry(0.03),
      lamp: lampFace(),
      shade: footprint(
        [0, 2.5, 1.5, 5.3, 0.6],
        [0, 2.5, 1.15, 4.6, 0.4],
        ...TANKER_WHEELS.slice(0, 4).flatMap(([x, z]) =>
          [-x, x].map((at) => [at, z, 0.34, 0.6, 0.75] as const)
        )
      ),
      beam: footprint(
        ...[-1, 1].map((s) => [s * 0.8, 5.2, 1.6, 4.6, 0.44, '#ffe1a5', 0.55] as const)
      ),
      pool: footprint([0, 0.2, 5.4, 5.2, 0.42, '#ffdf9e'], [0, 0.4, 2.8, 2.9, 0.34, '#ffe7b8']),
    }),
    []
  );
  useEffect(() => () => Object.values(shapes).forEach((g) => g.dispose()), [shapes]);
  const lights = useMemo(() => ({ lamp: lampLight(), beam: roadLight(), pool: roadLight() }), []);
  useEffect(() => () => Object.values(lights).forEach((m) => m.dispose()), [lights]);
  const extra = useMemo<Extra>(
    () => ({
      appearance: {
        ...getWorkerAppearance('Passenger', '#46566a', 'feed-tanker-driver'),
        tool: 'none',
        // At the buttons, as an operator stands at a panel.
        workAction: 'operate',
      },
      motion: createMotion(3.1),
      pose: createCrewPose(),
    }),
    []
  );
  const cue = useRef({ rimTurn: 0, lookYaw: 0 }).current;

  const truck = useRef<THREE.Group>(null);
  const near = useRef<THREE.Group>(null);
  const far = useRef<THREE.Group>(null);
  const sprung = useRef<THREE.Group>(null);
  const door = useRef<THREE.Group>(null);
  const seat = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const shade = useRef<THREE.Mesh>(null);
  const beam = useRef<THREE.Mesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const person = useRef<THREE.Group>(null);
  const figure = useRef<THREE.Mesh>(null);
  const binNear = useRef<THREE.Group>(null);
  const binFar = useRef<THREE.Mesh>(null);
  const sleeve = useRef<THREE.Mesh>(null);
  const foot = useRef<THREE.Mesh>(null);
  const column = useRef<THREE.Mesh>(null);
  const needle = useRef<THREE.Mesh>(null);
  const flakes = useRef<THREE.InstancedMesh>(null);

  useFrame(({ camera }) => {
    const { round, pose, driver } = now;
    const eye = camera.position;
    const dusk = EXTERIOR_LAMP_LEVEL.value;
    const dt = clock.elapsed;
    const awayTo = (x: number, z: number) => Math.hypot(eye.x - x, eye.y * 0.7, eye.z - z);
    const indoors = Math.abs(eye.x) < 40 && Math.abs(eye.z) < 50 && eye.y < 16;
    const reach = (was: boolean) => (indoors ? NEAR_INDOORS : was ? NEAR : NEAR_AGAIN);
    sampleFeedDriver(round, driver);

    // ---- The tanker ----
    const root = truck.current;
    if (!root) return;
    root.visible = pose.visible;
    root.position.set(pose.x, GROUND, pose.z);
    root.rotation.y = pose.yaw;
    now.near = pose.visible && awayTo(pose.x, pose.z) < reach(now.near);
    if (near.current) near.current.visible = now.near;
    if (far.current) far.current.visible = !now.near;
    if (now.near) {
      if (dt > 0) {
        const pull = THREE.MathUtils.clamp((pose.speed - now.speed) / dt, -3, 2);
        now.pitch = THREE.MathUtils.damp(now.pitch, -pull * 0.0035, 4, dt);
        now.speed = pose.speed;
      }
      if (sprung.current) {
        sprung.current.rotation.x = now.pitch;
        // Down on its springs as it fills: a hand's breadth between empty and full.
        sprung.current.position.y = 0.05 - 0.07 * (round.board / FEED_LOAD_KG);
      }
      if (door.current) door.current.rotation.y = -driver.door * TANKER_DOOR.open;
      if (seat.current) seat.current.visible = driver.driving;
      cue.rimTurn = pose.steer * 2.6;
      cue.lookYaw = pose.reversing ? 0.5 : pose.steer * 0.9;
      const mesh = wheels.current;
      if (mesh) {
        body.identity();
        const angle = (pose.rolled / TANKER_WHEEL.radius) % (Math.PI * 2);
        let slot = 0;
        for (const [x, z, lock] of TANKER_WHEELS)
          for (const s of [x, -x])
            writeWheel(mesh, slot++, body, [s, STANDS_AT, z], pose.steer * lock, angle, 1);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (shade.current) shade.current.visible = !allMovers && awayTo(pose.x, pose.z) < 120;
    if (beam.current) beam.current.visible = dusk > 0.02 && !pose.parked;
    lights.beam.opacity = dusk * 0.46;

    // ---- The driver on the ground ----
    const walker = person.current;
    if (walker) {
      const onFoot = pose.visible && !driver.driving;
      const plain = awayTo(driver.x, driver.z) > (indoors ? 26 : BODY_FAR) - (now.plain ? 5 : 0);
      now.plain = plain;
      const stood = figure.current;
      if (stood) {
        stood.visible = onFoot && plain;
        stood.position.set(driver.x, GROUND + driver.y, driver.z);
        stood.rotation.y = driver.yaw;
      }
      walker.visible = onFoot && !plain;
      if (walker.visible) {
        const { motion } = extra;
        extra.pose.x = driver.x;
        extra.pose.z = driver.z;
        extra.pose.yaw = driver.yaw;
        extra.pose.speed = driver.speed;
        extra.pose.task = driver.press > 0.3 ? 'work' : 'stand';
        placeExtra(walker, extra, GROUND + driver.y, clock, eye, reducedMotion);
        // On the steps the feet are never on the ground to walk with.
        if (driver.y > 0.02) motion.activity = 'idle';
        // Waiting is a stance with both feet under it, not the stride a passer-by pauses in.
        else if (motion.activity === 'idle') motion.activity = 'break';
      }
    }

    // ---- The bin ----
    const close = awayTo(FEED_BIN.x, FEED_BIN.z);
    now.binNear = close < reach(now.binNear);
    if (binNear.current) binNear.current.visible = now.binNear;
    if (binFar.current) binFar.current.visible = !now.binNear;
    if (now.binNear) {
      const down = sleeveDown(round);
      const hangs = SLEEVE.up + (SLEEVE.down - SLEEVE.up) * down;
      if (sleeve.current) sleeve.current.scale.y = SLEEVE.top - hangs;
      if (foot.current) foot.current.position.y = hangs;
      if (column.current) {
        const level = smooth(inBin(round), 0, 1) * Math.min(1, inBin(round) / FEED_BIN_KG);
        column.current.scale.y = Math.max(0.001, level * (BIN_GAUGE.high - BIN_GAUGE.low));
      }
      if (needle.current)
        needle.current.rotation.z =
          LOAD_DIAL.sweep - (2 * LOAD_DIAL.sweep * (pose.visible ? round.board : 0)) / FEED_LOAD_KG;
      const mesh = flakes.current;
      if (mesh) {
        mesh.visible = round.pouring && close < GRAINS_FAR;
        if (mesh.visible) {
          now.grains = (now.grains + dt / Math.max(1, clock.pace)) % 100;
          const { top, bottom, radius } = SIGHT_GLASS;
          for (let i = 0; i < FLAKES; i += 1) {
            const drop = (now.grains * (1.5 + 0.5 * ((i * 0.37) % 1)) + i * 0.171) % (top - bottom);
            const a = i * 2.4;
            const r = radius * 0.8 * Math.sqrt(((i * 0.618) % 1) as number);
            matrix
              .makeRotationAxis(X, i + now.grains * 9)
              .setPosition(Math.cos(a) * r, top - drop, Math.sin(a) * r);
            mesh.setMatrixAt(i, matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }

    // ---- Lamps ----
    now.flash = (now.flash + dt / Math.max(1, clock.pace)) % 0.76;
    const mesh = lamps.current;
    // By day, from across the yard, none of them is a pixel wide.
    if (mesh) mesh.visible = dusk > 0.02 || now.near || now.binNear;
    if (mesh?.visible) {
      let slot = 0;
      const put = (x: number, y: number, z: number, w: number, h: number, colour: THREE.Color) => {
        matrix.makeScale(w, h, 0.02).setPosition(x, y, z).premultiply(body);
        mesh.setMatrixAt(slot, matrix);
        mesh.setColorAt(slot++, colour);
      };
      if (pose.visible && !pose.parked) {
        body.makeRotationAxis(Y, pose.yaw).setPosition(pose.x, GROUND, pose.z);
        const { head, tail, flash, back } = TANKER_LAMPS;
        const both = ([x, y, z, w, h]: typeof head, colour: THREE.Color) => {
          put(x, y, z, w, h, colour);
          put(-x, y, z, w, h, colour);
        };
        if (dusk > 0.02) both([head[0], head[1], head[2] + 0.02, 0.07, 0.07], HEAD);
        if (dusk > 0.02 || pose.braking) both(tail, pose.braking ? BRAKE : TAIL);
        if (pose.signal && now.flash < 0.4) {
          put(pose.signal * flash[0], flash[1], flash[2], flash[3], flash[4], AMBER);
          put(pose.signal * 1.0, 1.13, 7.22, 0.04, 0.04, AMBER);
        }
        if (pose.reversing) both(back, WHITE);
      }
      body.makeTranslation(FEED_BIN.x, GROUND, FEED_BIN.z);
      const open = bayOpen(round);
      const { x, y, z, apart, radius } = BAY_LAMPS;
      put(
        x,
        y + (open ? -apart : apart) / 2,
        z + 0.08,
        radius * 0.72,
        radius * 0.72,
        open ? COME : STAY
      );
      if (dusk > 0.02)
        for (const side of [-1, 1]) {
          matrix
            .makeScale(0.06, 0.01, NIGHT_LAMPS.length - 0.14)
            .setPosition(side * NIGHT_LAMPS.x, NIGHT_LAMPS.y - 0.066, 0)
            .premultiply(body);
          mesh.setMatrixAt(slot, matrix);
          mesh.setColorAt(slot++, WARM);
        }
      mesh.count = slot;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (pool.current) pool.current.visible = dusk > 0.02;
    lights.pool.opacity = dusk * 0.62;
  }, -1);

  const still = { noStaticBatch: true };
  return (
    <group name="feed-tanker-yard">
      <group position={[FEED_BIN.x, GROUND, FEED_BIN.z]} userData={still}>
        <group ref={binNear}>
          <mesh geometry={shapes.bin} material={BAY_STEEL} castShadow receiveShadow />
          <mesh
            ref={sleeve}
            geometry={shapes.sleeve}
            material={CANVAS}
            position={[0, SLEEVE.top, 0]}
            castShadow
            receiveShadow
          />
          <mesh ref={foot} geometry={shapes.foot} material={CANVAS} receiveShadow />
          <mesh
            ref={column}
            geometry={shapes.column}
            material={LOOSE}
            position={[BIN_GAUGE.x, BIN_GAUGE.low, BIN_GAUGE.z + 0.02]}
          />
          <mesh
            ref={needle}
            geometry={shapes.needle}
            material={NEEDLE}
            position={[LOAD_DIAL.x, LOAD_DIAL.y, LOAD_DIAL.z + 0.055]}
          />
          <mesh geometry={shapes.sight} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
          <instancedMesh
            ref={flakes}
            name="feed-bran-falling"
            args={[shapes.flake, LOOSE, FLAKES]}
            frustumCulled={false}
            visible={false}
          />
        </group>
        <mesh ref={binFar} geometry={shapes.binFar} material={BAY_STEEL} castShadow receiveShadow />
        <mesh
          ref={pool}
          geometry={shapes.pool}
          material={lights.pool}
          position={[0, OVERLAY - GROUND, 0]}
          renderOrder={POOL_ORDER}
          visible={false}
        />
      </group>
      <mesh
        name="feed-bay-paint"
        geometry={shapes.paint}
        material={BAY_PAINT}
        position={[0, OVERLAY, 0]}
        renderOrder={RENDER_ORDER.floorEffects}
        receiveShadow
        userData={still}
      />
      <group
        ref={truck}
        name="feed-tanker"
        visible={false}
        userData={{ noStaticBatch: true, dynamic: true }}
      >
        <group ref={near}>
          <group ref={sprung}>
            <mesh geometry={shapes.body} material={BAY_COACH} castShadow receiveShadow />
            <mesh geometry={shapes.bright} material={POLISHED} castShadow receiveShadow />
            <mesh
              geometry={shapes.glass}
              material={GLASS}
              renderOrder={RENDER_ORDER.vehicleGlass}
            />
            <group ref={door} position={[TANKER_DOOR.x, 0, TANKER_DOOR.z]}>
              <mesh geometry={shapes.door} material={BAY_COACH} castShadow receiveShadow />
              <mesh
                geometry={shapes.pane}
                material={GLASS}
                renderOrder={RENDER_ORDER.vehicleGlass}
              />
            </group>
            <group ref={seat}>
              <DrivingSeat
                station={TANKER_STATION}
                id="feed-tanker-driver"
                shirt="#46566a"
                cue={cue}
              />
            </group>
          </group>
          <instancedMesh
            ref={wheels}
            args={[shapes.wheel, BAY_COACH, TANKER_WHEELS.length * 2]}
            frustumCulled={false}
            castShadow
            receiveShadow
          />
        </group>
        <group ref={far}>
          <mesh geometry={shapes.bodyFar} material={BAY_COACH} castShadow receiveShadow />
          <mesh geometry={shapes.brightFar} material={POLISHED} castShadow receiveShadow />
        </group>
        <mesh
          ref={shade}
          geometry={shapes.shade}
          material={tyreShade}
          position={[0, OVERLAY - GROUND, 0]}
          renderOrder={RENDER_ORDER.floorEffects}
          dispose={null}
        />
        <mesh
          ref={beam}
          geometry={shapes.beam}
          material={lights.beam}
          position={[0, OVERLAY - GROUND, FEED_TANKER.front]}
          renderOrder={RENDER_ORDER.floorEffects}
          visible={false}
        />
      </group>
      <instancedMesh
        ref={lamps}
        name="feed-lamps"
        args={[shapes.lamp, lights.lamp, LAMPS]}
        frustumCulled={false}
        userData={still}
      />
      {people && (
        <mesh
          ref={figure}
          name="feed-driver-far"
          geometry={shapes.figure}
          material={BAY_COACH}
          visible={false}
          userData={still}
        />
      )}
      {people && (
        <group name="feed-tanker-crew">
          <group ref={person} name="yard-person" visible={false} userData={still}>
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <WorkerModel appearance={extra.appearance} motion={extra.motion} />
              </Suspense>
            </ErrorBoundary>
          </group>
        </group>
      )}
    </group>
  );
}
