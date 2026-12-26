/**
 * BRAN FOR THE FARM (art entry B24): the hopper and its chute on the hall's east
 * side, the farm's tractor and trailer that fetch from it, and the trough they
 * bring it to. Mounted once, in world metres. What it does, and whose bran it is,
 * is `branTractorRound.ts`; this moves the shapes, reads the plant's count and
 * tells the walking body and the valley's cars where both vehicles are.
 *
 * `setVisualTerm('branTractorAt', 0.6)` sets the round at that place for a picture
 * (see `PLACES`), and lets it run on from there; 1 is the round as the plant has
 * it. An instrument, not a second behaviour.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BRAN_HOPPER,
  BRAN_TRAILER,
  BRAN_TROUGH,
  FARM_BRAN_SHARE,
  FARM_TRACTOR,
} from '../../constants/branLayout';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { visualTerm } from '../../runtime/visualTerms';
import {
  BRAN_LOAD_KG,
  branLeg,
  branPose,
  branRoundAt,
  createBranPose,
  settleTrailer,
  stepBranRound,
  tipped,
  tippedOut,
  type BranRound,
  type BranStage,
} from '../../simulation/branTractorRound';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { createStockMaterial, stockPicture } from '../flow/grainPicture';
import { DrivingSeat } from '../scenery/DrivingSeat';
import { footprint, roadLight } from '../scenery/vehicleFootprint';
import {
  BRAN_LAMP,
  branGround,
  branHopper,
  branLoad,
  branRope,
  branSlide,
  branSock,
  openBranSock,
  branTrough,
  fieldGate,
  LOAD,
  loadPeak,
  RAM_FOOT,
  shapeLoad,
  shapeRam,
  SIDE_HINGE,
  SOCK,
  TRAILER,
  trailerBody,
  trailerChassis,
  trailerFar,
  trailerRam,
  trailerSide,
  troughLoad,
} from './branYardShape';
import {
  farmTractorBody,
  farmTractorWheel,
  TRACTOR_LAMPS,
  TRACTOR_STATION,
  TRACTOR_WHEELS,
} from './farmTractor';
import { farShape, figureAtWheel } from './valleyCars';
import { lampFace, lampLight } from './valleyLamps';
import { COACHWORK, YARD_GOODS } from './valleyMaterials';
import { useTrafficWorld, writeWheel } from './ValleyTraffic';
import { valleyTrafficNow, type SolidVehicle } from './valleyTrafficNow';
import { artOn } from '../../runtime/artSwitches';

const GROUND = EXTERIOR_LAYERS.ground;
const OVERLAY = EXTERIOR_LAYERS.groundOverlay;
/** Metres to where each becomes a plain shape, and back again. */
const NEAR = 56;
const NEAR_AGAIN = 50;
/** The same from inside the hall, through its glass. */
const NEAR_INDOORS = 20;
/** Metres to where the trough's bran lies flat, and dust and wheel tracks are lost on the ground. */
const HEAP_FAR = 48;
const GROUND_FAR = 64;
/** Metres to where neither is drawn at all, as the valley's cars are. */
const GONE = 330;
const LAMPS = 7;
/** Metres a second bran comes down. */
const FALL = 1.6;

const CANVAS = new THREE.MeshStandardMaterial({
  name: 'farm-bran-sock',
  color: artOn('endYard') ? '#ffffff' : '#c9bd9f',
  vertexColors: artOn('endYard'),
  roughness: 0.88,
  side: THREE.DoubleSide,
});
const GROUND_PAINT = new THREE.MeshStandardMaterial({
  name: 'farm-bran-ground',
  vertexColors: true,
  transparent: true,
  roughness: 0.92,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});
const HEAD = new THREE.Color(2.6, 2.25, 1.6);
const TAIL = new THREE.Color(0.75, 0.035, 0.02);
const BRAKE = new THREE.Color(2.2, 0.1, 0.05);
const WARM = new THREE.Color(2.3, 1.9, 1.25);

// ---- Places in the round for a picture ----
const PINNED = visualTerm('branTractorAt');
type Place = readonly [
  upTo: number,
  stage: BranStage,
  t: number,
  /** How far along its leg, 0 to 1, and how fast. */
  along: number,
  v: number,
  board: number,
  hopper: number,
];
const PLACES: readonly Place[] = [
  [0.05, 'stand', 0, 0, 0, 0, 120],
  [0.15, 'toMill', 20, 0.26, 4.5, 0, 260],
  [0.25, 'toMill', 40, 0.58, 3, 0, 300],
  [0.35, 'toMill', 50, 0.93, 1.5, 0, 330],
  [0.45, 'fill', 2, 0, 0, 90, 340],
  [0.55, 'fill', 3, 0, 0, 500, 330],
  [0.65, 'toTrough', 2, 0.06, 1.6, BRAN_LOAD_KG, 40],
  [0.75, 'toTrough', 40, 0.42, 4.5, BRAN_LOAD_KG, 90],
  [0.78, 'tip', 1, 0, 0, BRAN_LOAD_KG, 160],
  [0.85, 'tip', 6.6, 0, 0, BRAN_LOAD_KG, 160],
  [1, 'toStand', 3, 0.2, 1.8, 0, 180],
];
/** Kilos a pinned round is ahead of the plant's own count. */
let ahead = 0;
function placed(at: number, made: number): BranRound {
  const [, stage, t, along, v, board, hopper] = PLACES.find(([upTo]) => at < upTo)!;
  ahead = board + hopper;
  const round = Object.assign(branRoundAt(0), {
    stage,
    t,
    v,
    board,
    taken: made + board,
    made: made + ahead,
    pouring: stage === 'fill',
    s: (branLeg(stage)?.length ?? 0) * along,
  });
  settleTrailer(round);
  return round;
}

const matrix = new THREE.Matrix4();
const body = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0);
const solidAt = (): SolidVehicle => ({
  x: 0,
  z: 0,
  yaw: 0,
  halfLength: 0,
  halfWidth: 0,
  present: false,
  speed: 0,
});

function mergeInto(...parts: THREE.BufferGeometry[]) {
  const whole = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  whole.name = 'bran-yard-goods';
  return whole;
}
function createShapes() {
  const tractor = farmTractorBody(true);
  const rear = farmTractorWheel(true);
  const front = farmTractorWheel(false);
  const { rear: r, front: f } = TRACTOR_WHEELS;
  const farmer = figureAtWheel(
    TRACTOR_STATION.seat as [number, number, number],
    TRACTOR_STATION.wheel,
    { hair: '#4a4038', skin: '#b98a6c', coat: '#6a6f58' },
    'bran-farmer'
  );
  const plain = farShape(
    [
      [tractor, 0, 0, 0],
      ...([1, -1] as const).flatMap((s) => [
        [rear, s * r.x, r.radius, r.z] as const,
        [front, s * f.x, f.radius, f.z] as const,
      ]),
    ],
    0.11,
    'bran-tractor-far'
  );
  const tractorFar = mergeGeometries([plain, farmer])!;
  plain.dispose();
  farmer.dispose();
  return {
    tractor,
    rear,
    front,
    tractorFar,
    chassis: trailerChassis(),
    body: trailerBody(),
    side: trailerSide(),
    ram: trailerRam(),
    load: branLoad(),
    trailerFar: trailerFar(),
    hopper: branHopper(true),
    // ART endYard: `branSock` goes when endYard is on for good.
    sock: artOn('endYard') ? openBranSock() : branSock(),
    goods: mergeInto(fieldGate(), branTrough()),
    /** The same with the plain hopper among it: from afar all that stands still is one draw. */
    goodsFar: mergeInto(
      fieldGate(),
      branTrough(),
      branHopper(false).translate(BRAN_HOPPER.x, GROUND, BRAN_HOPPER.z)
    ),
    heap: troughLoad(),
    ground: branGround(),
    lamp: lampFace(),
    pool: footprint([0.6, 0, 4.4, 4.2, 0.4, '#ffdf9e'], [0.4, 0, 2.2, 2.2, 0.32, '#ffe7b8']),
    beam: footprint(...[-1, 1].map((s) => [s * 0.4, 4.4, 1.3, 3.9, 0.4, '#ffe1a5', 0.55] as const)),
  };
}

export function BranTractorYard() {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const share = () => useMaterialFlowStore.getState().byproductKg * FARM_BRAN_SHARE;
  const now = useMemo(
    () => ({
      round: branRoundAt(share()),
      pose: createBranPose(),
      pin: 1,
      solids: [solidAt(), solidAt()],
      nearTractor: false,
      nearHopper: false,
      drawnLoad: -1,
      drawnSlid: -1,
      drawnTrips: -1,
      drawnOver: -1,
      fallen: 0,
    }),
    []
  );
  const readWorld = useTrafficWorld();
  const standing = useMemo(() => [now.pose], [now]);
  const nobody = useMemo(() => [], []);

  // ---- The round. Before everything that reads it, whichever mounted first. ----
  useFrame(({ scene, camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    const ledger = share();
    if (PINNED.value !== now.pin) {
      now.pin = PINNED.value;
      ahead = 0;
      now.round = now.pin < 1 ? placed(now.pin, ledger) : branRoundAt(ledger);
    } else if (clock.cut && now.pin === 1) now.round = branRoundAt(ledger);
    const { round, pose, solids } = now;
    const rolling = branLeg(round.stage) !== null;
    const world = readWorld(scene, camera, clock, rolling ? standing : nobody);
    if (rolling)
      for (const car of valleyTrafficNow.vehicles) if (car.present) world.bodies.push(car);
    if (clock.elapsed > 0)
      stepBranRound(round, clock.elapsed, {
        made: ledger + ahead,
        bodies: world.bodies,
        walkers: world.walkers,
      });
    branPose(round, pose);
    const put = (
      solid: SolidVehicle,
      x: number,
      z: number,
      yaw: number,
      front: number,
      back: number,
      half: number
    ) => {
      const middle = (front - back) / 2;
      solid.x = x + Math.sin(yaw) * middle;
      solid.z = z + Math.cos(yaw) * middle;
      solid.yaw = yaw;
      solid.halfLength = (front + back) / 2;
      solid.halfWidth = half;
      solid.speed = pose.speed;
      solid.present = true;
    };
    const { front, back, half } = FARM_TRACTOR;
    put(solids[0], pose.x, pose.z, pose.yaw, front, back, half);
    const T = BRAN_TRAILER;
    put(solids[1], pose.trailerX, pose.trailerZ, pose.trailerYaw, T.front, T.back, T.half);
  }, -2);
  useEffect(() => {
    valleyTrafficNow.farm = now.solids;
    return () => {
      valleyTrafficNow.farm = [];
      ahead = 0;
    };
  }, [now]);

  const shapes = useMemo(createShapes, []);
  useEffect(() => () => Object.values(shapes).forEach((g) => g.dispose()), [shapes]);
  const flows = useMemo(
    () => ({
      rope: branRope(0.17),
      slide: branSlide(),
      material: createStockMaterial(stockPicture(), { lamp: 0 }),
      lamp: lampLight(),
      pool: roadLight(),
      beam: roadLight(),
    }),
    []
  );
  useEffect(
    () => () => {
      flows.rope.geometry.dispose();
      flows.slide.geometry.dispose();
      for (const m of [flows.material, flows.lamp, flows.pool, flows.beam]) m.dispose();
    },
    [flows]
  );
  const cue = useRef({ rimTurn: 0, lookYaw: 0 }).current;

  const tractor = useRef<THREE.Group>(null);
  const tractorNear = useRef<THREE.Group>(null);
  const tractorFar = useRef<THREE.Mesh>(null);
  const trailer = useRef<THREE.Group>(null);
  const trailerNear = useRef<THREE.Group>(null);
  const trailerPlain = useRef<THREE.Mesh>(null);
  const tip = useRef<THREE.Group>(null);
  const side = useRef<THREE.Mesh>(null);
  const ram = useRef<THREE.Mesh>(null);
  const slide = useRef<THREE.Mesh>(null);
  const rears = useRef<THREE.InstancedMesh>(null);
  const fronts = useRef<THREE.InstancedMesh>(null);
  const beam = useRef<THREE.Mesh>(null);
  const hopperNear = useRef<THREE.Group>(null);
  const goods = useRef<THREE.Mesh>(null);
  const goodsFar = useRef<THREE.Mesh>(null);
  const rope = useRef<THREE.Mesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const heap = useRef<THREE.Mesh>(null);
  const ground = useRef<THREE.Mesh>(null);

  useFrame(({ camera }) => {
    const { round, pose } = now;
    const eye = camera.position;
    const dusk = EXTERIOR_LAMP_LEVEL.value;
    const awayTo = (x: number, z: number) => Math.hypot(eye.x - x, eye.y * 0.7, eye.z - z);
    const indoors = Math.abs(eye.x) < 40 && Math.abs(eye.z) < 50 && eye.y < 16;
    const reach = (was: boolean) => (indoors ? NEAR_INDOORS : was ? NEAR : NEAR_AGAIN);
    now.fallen += clock.elapsed * FALL;

    // ---- Tractor and trailer ----
    const root = tractor.current;
    const cart = trailer.current;
    if (!root || !cart) return;
    const away = awayTo(pose.x, pose.z);
    root.visible = cart.visible = away < GONE;
    root.position.set(pose.x, GROUND, pose.z);
    root.rotation.y = pose.yaw;
    cart.position.set(pose.trailerX, GROUND, pose.trailerZ);
    cart.rotation.y = pose.trailerYaw;
    now.nearTractor = away < reach(now.nearTractor);
    const near = now.nearTractor;
    if (tractorNear.current) tractorNear.current.visible = near;
    if (tractorFar.current) tractorFar.current.visible = !near;
    if (trailerNear.current) trailerNear.current.visible = near;
    if (trailerPlain.current) trailerPlain.current.visible = !near;
    const full = round.board / BRAN_LOAD_KG;
    const slid = tippedOut(round);
    if (near) {
      cue.rimTurn = pose.steer * 2.2;
      cue.lookYaw = round.stage === 'tip' ? 0.9 : pose.steer * 0.9;
      const { rear, front } = TRACTOR_WHEELS;
      const back = rears.current;
      const fore = fronts.current;
      if (back && fore) {
        body.identity();
        const turn = (radius: number) => (pose.rolled / radius) % (Math.PI * 2);
        for (const s of [1, -1] as const) {
          const slot = s > 0 ? 0 : 1;
          const { radius } = rear;
          writeWheel(back, slot, body, [s * rear.x, radius, rear.z], 0, turn(radius), 1);
          const f = front.radius;
          writeWheel(fore, slot, body, [s * front.x, f, front.z], pose.steer, turn(f), 1);
        }
        // The trailer's two are the front ones' pattern, a size larger, in its own frame.
        body
          .copy(matrix.makeRotationY(pose.trailerYaw).setPosition(pose.trailerX, 0, pose.trailerZ))
          .premultiply(matrix.makeRotationY(pose.yaw).setPosition(pose.x, 0, pose.z).invert());
        const { radius, x } = TRAILER.wheel;
        for (const s of [1, -1] as const)
          writeWheel(
            fore,
            s > 0 ? 2 : 3,
            body,
            [s * x, radius, 0],
            0,
            turn(radius),
            radius / front.radius
          );
        back.instanceMatrix.needsUpdate = fore.instanceMatrix.needsUpdate = true;
      }
      const over = TRAILER.over * tipped(round);
      if (tip.current) tip.current.rotation.z = -over;
      if (ram.current) {
        ram.current.visible = over > 0.001;
        if (ram.current.visible && over !== now.drawnOver)
          ram.current.rotation.z = shapeRam(shapes.ram, (now.drawnOver = over));
      }
      // The bran pushes it out while it runs.
      if (side.current) side.current.rotation.z = over + 1.5 * slid * (1 - slid);
      if (Math.abs(full - now.drawnLoad) > 0.004 || Math.abs(slid - now.drawnSlid) > 0.01) {
        now.drawnLoad = full;
        now.drawnSlid = slid;
        shapeLoad(shapes.load, full, slid);
      }
    }
    if (slide.current) {
      slide.current.visible = near && slid > 0.01 && slid < 0.985;
      if (slide.current.visible) {
        // It starts and ends narrow, as the last of a load runs out.
        slide.current.scale.z = Math.min(1, 0.25 + 5 * slid, 0.2 + 4 * (1 - slid));
        flows.slide.run(now.fallen);
      }
    }
    if (beam.current) beam.current.visible = near && dusk > 0.02 && pose.speed > 0.05;
    flows.beam.opacity = dusk * 0.42;

    // ---- The trough: lower as the cattle eat it, high again with each load ----
    const toTrough = awayTo(BRAN_TROUGH.minX, BRAN_TROUGH.minZ);
    if (heap.current) heap.current.visible = toTrough < HEAP_FAR;
    if (heap.current?.visible)
      heap.current.scale.y = round.stage === 'tip' ? 0.35 + 0.65 * slid : 1 - 0.65 * full;

    // ---- The hopper ----
    const close = awayTo(BRAN_HOPPER.x, BRAN_HOPPER.z);
    if (ground.current) ground.current.visible = Math.min(close, toTrough) < GROUND_FAR;
    now.nearHopper = close < reach(now.nearHopper);
    if (hopperNear.current) hopperNear.current.visible = now.nearHopper;
    if (goods.current) goods.current.visible = now.nearHopper;
    if (goodsFar.current) goodsFar.current.visible = !now.nearHopper;
    if (rope.current) {
      rope.current.visible = now.nearHopper && round.pouring;
      if (rope.current.visible) {
        const top = SOCK.bottom + 0.12;
        // Its foot is lost in the top of the heap.
        const lies = LOAD.floor - 0.12 + loadPeak(full);
        // It breathes a little as it runs, and never hangs like a rod.
        const sway = 0.09 * Math.sin(now.fallen * 2.3) + 0.05 * Math.sin(now.fallen * 5.9);
        rope.current.scale.set(1 + sway, top - lies, 1 - sway);
        flows.rope.run(now.fallen);
      }
    }

    // ---- Lamps ----
    if (pool.current) pool.current.visible = dusk > 0.02;
    flows.pool.opacity = dusk * 0.6;
    const mesh = lamps.current;
    if (!mesh) return;
    mesh.visible = dusk > 0.02 || (near && pose.braking && pose.speed > 0);
    if (!mesh.visible) return;
    let slot = 0;
    const put = (x: number, y: number, z: number, w: number, h: number, colour: THREE.Color) => {
      matrix.makeScale(w, h, 0.02).setPosition(x, y, z).premultiply(body);
      mesh.setMatrixAt(slot, matrix);
      mesh.setColorAt(slot++, colour);
    };
    body.makeRotationAxis(Y, pose.yaw).setPosition(pose.x, GROUND, pose.z);
    const [hx, hy, hz, hw, hh] = TRACTOR_LAMPS.head;
    if (dusk > 0.02 && round.stage !== 'stand')
      for (const s of [1, -1]) put(s * hx, hy, hz, hw, hh, HEAD);
    body.makeRotationAxis(Y, pose.trailerYaw).setPosition(pose.trailerX, GROUND, pose.trailerZ);
    if (round.stage !== 'stand')
      for (const s of [1, -1])
        put(s * 0.8, 0.7, -BRAN_TRAILER.back - 0.03, 0.05, 0.035, pose.braking ? BRAKE : TAIL);
    if (dusk > 0.02) {
      body.makeTranslation(BRAN_HOPPER.x, GROUND, BRAN_HOPPER.z);
      matrix
        .makeScale(0.05, 0.012, BRAN_LAMP.long / 2)
        .setPosition(BRAN_LAMP.x + 0.1, BRAN_LAMP.y, 0)
        .premultiply(body);
      mesh.setMatrixAt(slot, matrix);
      mesh.setColorAt(slot++, WARM);
    }
    mesh.count = slot;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, -1);

  const still = { noStaticBatch: true };
  const moving = { noStaticBatch: true, dynamic: true };
  const reachX = BRAN_HOPPER.spoutX;
  return (
    <group name="bran-tractor-yard">
      <group position={[BRAN_HOPPER.x, GROUND, BRAN_HOPPER.z]} userData={still}>
        <group ref={hopperNear}>
          <mesh geometry={shapes.hopper} material={COACHWORK} castShadow receiveShadow />
          <mesh geometry={shapes.sock} material={CANVAS} castShadow receiveShadow />
          <mesh
            ref={rope}
            name="bran-falling"
            geometry={flows.rope.geometry}
            material={flows.material}
            position={[reachX - BRAN_HOPPER.x, SOCK.bottom + 0.12, 0]}
            visible={false}
          />
        </group>
        <mesh
          ref={pool}
          geometry={shapes.pool}
          material={flows.pool}
          position={[1.6, OVERLAY - GROUND, 0]}
          renderOrder={RENDER_ORDER.floorEffects}
          visible={false}
        />
      </group>
      <group userData={still}>
        <mesh
          ref={goods}
          geometry={shapes.goods}
          material={YARD_GOODS}
          castShadow
          receiveShadow
          visible={false}
        />
        <mesh
          ref={goodsFar}
          geometry={shapes.goodsFar}
          material={YARD_GOODS}
          castShadow
          receiveShadow
        />
      </group>
      <mesh
        ref={heap}
        name="bran-in-trough"
        geometry={shapes.heap}
        material={flows.material}
        receiveShadow
        userData={moving}
      />
      <mesh
        ref={ground}
        name="bran-ground"
        geometry={shapes.ground}
        material={GROUND_PAINT}
        position={[0, OVERLAY, 0]}
        renderOrder={RENDER_ORDER.floorEffects}
        receiveShadow
        userData={still}
      />
      <group ref={tractor} name="bran-tractor" userData={moving}>
        <mesh ref={tractorFar} geometry={shapes.tractorFar} material={COACHWORK} receiveShadow />
        <group ref={tractorNear} visible={false}>
          <mesh geometry={shapes.tractor} material={COACHWORK} castShadow receiveShadow />
          <instancedMesh
            ref={rears}
            args={[shapes.rear, COACHWORK, 2]}
            frustumCulled={false}
            castShadow
            receiveShadow
          />
          <instancedMesh
            ref={fronts}
            args={[shapes.front, COACHWORK, 4]}
            frustumCulled={false}
            castShadow
            receiveShadow
          />
          <DrivingSeat station={TRACTOR_STATION} id="valley-farmer" shirt="#6a6f58" cue={cue} />
          <mesh
            ref={beam}
            geometry={shapes.beam}
            material={flows.beam}
            position={[0, OVERLAY - GROUND, 2.4]}
            renderOrder={RENDER_ORDER.floorEffects}
            visible={false}
          />
        </group>
      </group>
      <group ref={trailer} name="bran-trailer" userData={moving}>
        <mesh ref={trailerPlain} geometry={shapes.trailerFar} material={COACHWORK} receiveShadow />
        <group ref={trailerNear} visible={false}>
          <mesh geometry={shapes.chassis} material={YARD_GOODS} castShadow receiveShadow />
          <mesh
            ref={ram}
            geometry={shapes.ram}
            material={YARD_GOODS}
            position={RAM_FOOT}
            castShadow
            receiveShadow
            visible={false}
          />
          <group ref={tip} position={[TRAILER.hinge.x, TRAILER.hinge.y, 0]}>
            <mesh geometry={shapes.body} material={YARD_GOODS} castShadow receiveShadow />
            <mesh
              ref={side}
              geometry={shapes.side}
              material={YARD_GOODS}
              position={[SIDE_HINGE.x, SIDE_HINGE.y, 0]}
              castShadow
              receiveShadow
            />
            <mesh
              name="bran-load"
              geometry={shapes.load}
              material={flows.material}
              position={[-TRAILER.hinge.x, -TRAILER.hinge.y, 0]}
              receiveShadow
            />
          </group>
          <mesh
            ref={slide}
            name="bran-sliding"
            geometry={flows.slide.geometry}
            material={flows.material}
            visible={false}
          />
        </group>
      </group>
      <instancedMesh
        ref={lamps}
        name="bran-lamps"
        args={[shapes.lamp, flows.lamp, LAMPS]}
        frustumCulled={false}
        visible={false}
        userData={still}
      />
    </group>
  );
}
