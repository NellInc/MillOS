/**
 * The valley's cars, its tractor and somebody on a bicycle, drawn (art entry
 * D7). Who goes where is `valleyTraffic.ts`; this moves the shapes, tells the
 * traffic who is in its way, and tells the walking body where the cars are.
 *
 * A car close by is an open shell behind real glass with somebody driving it;
 * past `NEAR` it is one plain shape. All wheels are one draw, all lamps one, and
 * nothing is drawn for whoever is out of the valley.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import type { PresentedClock } from '../../simulation/presentedClock';
import { currentBusHour, currentBusRoadUse } from '../../simulation/vehicles/southRoadTraffic';
import { readBigRoad, type BigRoadNow } from '../../simulation/vehicles/bigRoadOutlook';
import {
  createVehiclePose,
  stepValleyTraffic,
  valleyTrafficAt,
  vehiclePose,
  VALLEY_FLEET,
  type TrafficBody,
  type ValleyTraffic as Traffic,
  type VehiclePose,
  type Walker,
} from '../../simulation/vehicles/valleyTraffic';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { shippingRoadRate } from '../../systems/unsettledRuntime';
import { positionRegistry } from '../../utils/positionRegistry';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { WorkerModel } from '../models/WorkerModel';
import { CommunityBicycle, type CommunityBicyclePose } from '../scenery/CommunityTransit';
import { DrivingSeat } from '../scenery/DrivingSeat';
import { footprint, roadLight, tyreShade } from '../scenery/vehicleFootprint';
import type { TruckPhase } from '../truckbay/useTruckPhysics';
import { getWorkerAppearance } from '../workers/workerTypes';
import { dressKey, useWinterDress, winterDress } from '../workers/winterDress';
import { tellOutlook } from '../../simulation/feedTankerRound';
import { farmTractorBody, farmTractorWheel, TRACTOR_STATION, TRACTOR_WHEELS } from './farmTractor';
import { feedTankerNow } from './feedTankerNow';
import { createMotion, FLEET_FAR, inSight, RIDER_FAR } from './peopleOnFoot';
import {
  CAR_PLANS,
  carPlates,
  DRIVER_LOOKS,
  farShape,
  figureAtWheel,
  paintShape,
  seatedDriver,
  type CarKind,
} from './valleyCars';
import { useCarShapes } from './valleyCarShapes';
import { LAMPS_EACH, lampFace, lampLight, writeLamps } from './valleyLamps';
import { COACHWORK, GLASS } from './valleyMaterials';
import { valleyTrafficNow } from './valleyTrafficNow';

const GROUND = EXTERIOR_LAYERS.ground;
const OVERLAY = EXTERIOR_LAYERS.groundOverlay;
/** Metres to where a car becomes one plain shape, and back again. */
const NEAR = 52;
const NEAR_AGAIN = 47;
/** The soft dark under a car goes at this distance, and its lamps by day at the next. */
const SHADE_FAR = 110;
const LAMPS_FAR_BY_DAY = 60;
/** Metres round a vehicle's rear axle that hold all of it, and its lamps' light. */
const REACH = 6;
const CARS = VALLEY_FLEET.filter(({ kind }) => kind !== 'tractor' && kind !== 'bicycle');
/** -1 while the farm's tractor hauls bran instead (ART B24). */
const TRACTOR = VALLEY_FLEET.findIndex(({ kind }) => kind === 'tractor');
const BICYCLE = VALLEY_FLEET.findIndex(({ kind }) => kind === 'bicycle');
/** Quiet, faded paint: these belong to people who live here. */
const PAINTS = ['#8f3b33', '#66776a', '#3a5472', '#c5bda8', '#b9a25e', '#93a6a3'];

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const spin = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const spot = new THREE.Vector3();
const size = new THREE.Vector3();
const wheelAt = new THREE.Matrix4();
const bodyAt = new THREE.Matrix4();
const view = new THREE.Frustum();
const seen = new THREE.Matrix4();
const ball = new THREE.Sphere(new THREE.Vector3(), REACH);

/** One wheel: where it is on the vehicle, its lock and how far it has rolled. */
export function writeWheel(
  mesh: THREE.InstancedMesh,
  slot: number,
  body: THREE.Matrix4,
  [x, y, z]: readonly [number, number, number],
  lock: number,
  angle: number,
  scale: number
) {
  // The hub faces +x, so the far side's wheel is turned round, and so is its roll.
  turn.setFromAxisAngle(Y, lock + (x > 0 ? 0 : Math.PI));
  spin.setFromAxisAngle(X, x > 0 ? angle : -angle);
  wheelAt.compose(spot.set(x, y, z), turn.multiply(spin), size.setScalar(scale)).premultiply(body);
  mesh.setMatrixAt(slot, wheelAt);
}

/** What a car does over its springs: noses down to a stop, leans out of a bend. */
interface Springs {
  pitch: number;
  lean: number;
  speed: number;
}

function useFleetShapes() {
  const { cars, wheel } = useCarShapes();
  const shapes = useMemo(() => {
    const fleet = CARS.map(({ kind }, i) => {
      const car = cars[kind as CarKind];
      const paint = PAINTS[i];
      const driver = seatedDriver(kind as CarKind, DRIVER_LOOKS[i]);
      const plates = carPlates(kind as CarKind, i * 3 + 1);
      const shut = paintShape(car.closed, paint);
      const driven = mergeGeometries([shut, driver, plates]);
      driven.name = `valley-${kind}-driven`;
      const open = mergeGeometries([paintShape(car.shell, paint), plates]);
      open.name = `valley-${kind}-open`;
      const made = {
        driven,
        windows: car.windows,
        far: paintShape(car.far, paint),
        // Only while its driver is at the pumps.
        open,
        door: paintShape(car.door, paint),
        pane: car.pane,
        glass: car.glass,
        driver,
      };
      plates.dispose();
      return made;
    });
    const tractor = farmTractorBody();
    const rear = farmTractorWheel(true);
    const front = farmTractorWheel(false);
    const sides = [1, -1] as const;
    const { rear: r, front: f } = TRACTOR_WHEELS;
    const [sx, sy, sz] = TRACTOR_STATION.seat;
    const farmer = figureAtWheel(
      [sx, sy, sz],
      TRACTOR_STATION.wheel,
      { hair: '#4a4038', skin: '#b98a6c', coat: '#6a6f58' },
      'farm-tractor-driver'
    );
    const far = mergeGeometries([
      farShape(
        [
          [tractor, 0, 0, 0],
          ...sides.flatMap((s) => [
            [rear, s * r.x, r.radius, r.z] as const,
            [front, s * f.x, f.radius, f.z] as const,
          ]),
        ],
        0.11,
        'farm-tractor-far'
      ),
      farmer,
    ]);
    farmer.dispose();
    return {
      fleet,
      wheel,
      tractor,
      rear,
      front,
      far,
      lamp: lampFace(),
      // Under a car 3.4 m long on a 2.2 m wheelbase, about its own middle; stretched to fit.
      shade: footprint(
        [0, 0, 1.12, 2.15, 0.62],
        [0, 0, 0.86, 1.7, 0.42],
        ...[-1.1, 1.1].flatMap((z) => [-0.76, 0.76].map((x) => [x, z, 0.24, 0.4, 0.75] as const))
      ),
      // From the front bumper on.
      beam: footprint(
        ...[-1, 1].map((s) => [s * 0.62, 4.6, 1.5, 4.1, 0.44, '#ffe1a5', 0.55] as const)
      ),
    };
  }, [cars, wheel]);
  useEffect(
    () => () => {
      for (const car of shapes.fleet)
        for (const part of [car.driven, car.far, car.open, car.door, car.driver]) part.dispose();
      for (const key of ['tractor', 'rear', 'front', 'far', 'lamp', 'shade', 'beam'] as const)
        shapes[key].dispose();
    },
    [shapes]
  );
  return shapes;
}

/** Looks for a named thing now and then until it is found. */
function useNamed(name: string) {
  const found = useRef<THREE.Object3D | null>(null);
  const again = useRef(0);
  return (scene: THREE.Object3D) => {
    if (found.current?.parent) return found.current;
    found.current = null;
    if (again.current-- <= 0) {
      again.current = 120;
      found.current = scene.getObjectByName(name) ?? null;
    }
    return found.current;
  };
}

const LORRY_CAB = { halfLength: 3, halfWidth: 1.35 };
const LORRY_TRAILER = { halfLength: 5.8, halfWidth: 1.32 };
const COACH = { halfLength: 4.6, halfWidth: 1.28 };
const PEOPLE_MOST = 24;

/** Who and what the traffic has to give way to, read from what is drawn. */
export function useTrafficWorld() {
  const findLorry = useNamed('shipping-truck');
  const findCoach = useNamed('community-autonomous-village-bus');
  const findPeople = useNamed('world-personnel');
  const state = useMemo(() => {
    const body = (): TrafficBody => ({ x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, speed: 0 });
    return {
      pool: [body(), body(), body()],
      walkerPool: Array.from({ length: PEOPLE_MOST }, (): Walker => ({ x: 0, z: 0, vx: 0, vz: 0 })),
      bodies: [] as TrafficBody[],
      walkers: [] as Walker[],
      outlook: { down: Infinity, upJunction: Infinity, upTunnel: Infinity },
      seen: new WeakMap<THREE.Object3D, { x: number; z: number }>(),
      road: {
        lorryPhase: undefined,
        lorryZ: 0,
        lorryIn: Infinity,
        coach: 'none',
        coachZ: 0,
        hour: 0,
      } as BigRoadNow,
      nextLook: 0,
    };
  }, []);

  /** `seconds` is how much of the standard pace went by since the last frame. */
  return (
    scene: THREE.Object3D,
    camera: THREE.Camera,
    clock: PresentedClock,
    poses: readonly Pick<VehiclePose, 'x' | 'z' | 'visible'>[]
  ) => {
    const { bodies, walkers, pool, walkerPool, road, seen } = state;
    bodies.length = walkers.length = 0;
    const put = (x: number, z: number, yaw: number, speed: number, shape: typeof COACH) => {
      const body = pool[bodies.length];
      body.x = x;
      body.z = z;
      body.yaw = yaw;
      body.speed = speed;
      body.halfLength = shape.halfLength;
      body.halfWidth = shape.halfWidth;
      bodies.push(body);
    };
    const lorry = findLorry(scene);
    const out = lorry?.visible ? lorry : null;
    if (out) {
      const { x, z } = out.position;
      const yaw = out.rotation.y;
      const trailer = yaw + ((out.userData.articulation as number) || 0);
      const speed = (out.userData.speed as number) || 0;
      put(x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2, yaw, speed, LORRY_CAB);
      put(
        x - Math.sin(trailer) * 5.98,
        z - Math.cos(trailer) * 5.98,
        trailer,
        speed,
        LORRY_TRAILER
      );
    }
    const coach = findCoach(scene);
    if (coach?.visible) put(coach.position.x, coach.position.z, coach.rotation.y, 0, COACH);

    road.hour = Number.isFinite(currentBusHour()) ? currentBusHour() : clock.hour;
    if (clock.hour >= state.nextLook || clock.cut) {
      // A look up the road four times a second.
      state.nextLook = clock.hour + 0.25 / 120;
      const { shipping } = useTruckScheduleStore.getState().truckSchedule;
      road.lorryPhase = out ? (out.userData.phase as TruckPhase | undefined) : undefined;
      road.lorryZ = out ? out.position.z : 0;
      road.lorryWaits =
        useOperationsCampaignStore.getState().execution.dispatchLoad.status !== 'ready';
      // Plant minutes: half a minute goes by in a second of the standard pace.
      road.lorryIn = shipping.arrivalReady
        ? 0
        : (shipping.nextArrivalMinutes * 2) / Math.max(1, shippingRoadRate());
      road.coach = currentBusRoadUse();
      road.coachZ = coach?.visible ? coach.position.z : 0;
      readBigRoad(road, state.outlook);
    }

    const near = (x: number, z: number) =>
      poses.some((pose) => pose.visible && Math.abs(pose.x - x) < 16 && Math.abs(pose.z - z) < 16);
    const add = (x: number, z: number, vx: number, vz: number) => {
      if (walkers.length === PEOPLE_MOST) return;
      const walker = walkerPool[walkers.length];
      walker.x = x;
      walker.z = z;
      walker.vx = vx;
      walker.vz = vz;
      walkers.push(walker);
    };
    const eye = camera.position;
    if (eye.y < 3.4 && near(eye.x, eye.z)) add(eye.x, eye.z, 0, 0);
    for (const person of findPeople(scene)?.children ?? []) {
      const { x, z } = person.position;
      let last = seen.get(person);
      if (!last) seen.set(person, (last = { x, z }));
      if (person.visible && !person.userData.aboard && near(x, z)) {
        const by = clock.elapsed > 1e-4 ? 1 / clock.elapsed : 0;
        const [vx, vz] = [(x - last.x) * by, (z - last.z) * by];
        // A step, or a jump of the clock.
        const real = Math.hypot(vx, vz) < 4;
        add(x, z, real ? vx : 0, real ? vz : 0);
      }
      last.x = x;
      last.z = z;
    }
    return state;
  };
}

export interface ValleyNow {
  readonly traffic: Traffic;
  readonly poses: readonly VehiclePose[];
  /** How far the door of whoever is at the pumps stands open, and whether they are in the car. */
  pumpDoor: number;
  pumpDriver: boolean;
}
export function createValleyNow(clock: PresentedClock): ValleyNow {
  return {
    traffic: valleyTrafficAt(clock.hour),
    poses: VALLEY_FLEET.map(createVehiclePose),
    pumpDoor: 0,
    pumpDriver: true,
  };
}

const bodyMiddle = VALLEY_FLEET.map(() => ({
  x: 0,
  z: 0,
  yaw: 0,
  halfLength: 0,
  halfWidth: 0,
  present: false,
  speed: 0,
}));

/** Forklifts off their lanes: driven out of the gate by the player, or left there. */
const forklifts = [0, 1, 2, 3].map(
  (): TrafficBody => ({ x: 0, z: 0, yaw: 0, halfLength: 1.6, halfWidth: 0.65, speed: 0 })
);

/** The drive: who is where this frame. Runs before anybody who reads it. */
export function useValleyDrive(clock: PresentedClock, now: { current: ValleyNow }) {
  const readWorld = useTrafficWorld();
  useFrame(({ scene, camera }) => {
    if (clock.cut) now.current = createValleyNow(clock);
    const { traffic, poses } = now.current;
    const world = readWorld(scene, camera, clock, poses);
    // Art entry D19: the feed merchant's tanker has the road, as the lorry has.
    if (feedTankerNow.round) {
      tellOutlook(feedTankerNow.round, world.outlook);
      if (feedTankerNow.body.present) world.bodies.push(feedTankerNow.body);
    }
    // Art entry B24: so has the farm's tractor with its trailer.
    for (const body of valleyTrafficNow.farm) world.bodies.push(body);
    let used = 0;
    for (const entity of positionRegistry.getAllEntities()) {
      if (entity.kind !== 'forklift' || !entity.manual || used === forklifts.length) continue;
      const body = forklifts[used++];
      body.x = entity.x;
      body.z = entity.z;
      body.yaw = Math.atan2(entity.dirX ?? 0, entity.dirZ ?? 1);
      world.bodies.push(body);
    }
    if (clock.elapsed > 0) stepValleyTraffic(traffic, clock.elapsed, world);
    traffic.vehicles.forEach((vehicle, i) => {
      const pose = vehiclePose(traffic, vehicle, poses[i]);
      const solid = bodyMiddle[i];
      const { front, back, half } = vehicle.size;
      const middle = (front - back) / 2;
      solid.x = pose.x + Math.sin(pose.yaw) * middle;
      solid.z = pose.z + Math.cos(pose.yaw) * middle;
      solid.yaw = pose.yaw;
      solid.halfLength = (front + back) / 2;
      solid.halfWidth = half;
      solid.present = pose.visible;
      solid.speed = pose.speed;
    });
  }, -2);
  useEffect(() => {
    valleyTrafficNow.vehicles = bodyMiddle;
    return () => {
      valleyTrafficNow.vehicles = [];
    };
  }, []);
}

export function ValleyTraffic({
  clock,
  now,
  people,
  reducedMotion,
}: {
  clock: PresentedClock;
  now: { current: ValleyNow };
  people: boolean;
  reducedMotion: boolean;
}) {
  const shapes = useFleetShapes();
  const lights = useMemo(() => ({ lamp: lampLight(), beam: roadLight() }), []);
  useEffect(() => () => Object.values(lights).forEach((m) => m.dispose()), [lights]);

  // ART A25: the shade under the cars is drawn with everything else that moves.
  const allMovers = useArtSwitch('A25');
  const cars = useRef<(THREE.Group | null)[]>([]);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const shade = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const tractor = useRef<THREE.Group>(null);
  const rears = useRef<THREE.InstancedMesh>(null);
  const fronts = useRef<THREE.InstancedMesh>(null);
  const rider = useRef<THREE.Group>(null);
  const close = useRef<boolean[]>([]);
  const springs = useRef<Springs[]>(CARS.map(() => ({ pitch: 0, lean: 0, speed: 0 })));
  const flash = useRef(0);
  const cue = useRef({ rimTurn: 0, lookYaw: 0 }).current;
  const bicycle = useRef<CommunityBicyclePose>({
    x: 0,
    z: 0,
    rotation: 0,
    visible: false,
    pedalPhase: 0,
  }).current;
  const cyclist = useMemo(
    () => ({
      appearance: getWorkerAppearance('Cyclist', '#6d4b57', 'valley-tourer'),
      motion: Object.assign(createMotion(2.6), { cycling: true, activity: 'walking' as const }),
    }),
    []
  );
  /** E17: a coat and a hat in winter. */
  const cold = useWinterDress();
  const worn = cold ? winterDress('valley-tourer', cyclist.appearance, true) : cyclist.appearance;

  useFrame(({ camera }) => {
    const { poses, pumpDoor, pumpDriver } = now.current;
    const dusk = EXTERIOR_LAMP_LEVEL.value;
    // The flashers keep real time however fast the day goes by.
    flash.current = (flash.current + clock.elapsed / Math.max(1, clock.pace)) % 0.76;
    const flashing = flash.current < 0.4;
    let wheelCount = 0;
    let shadeCount = 0;
    let beamCount = 0;
    let lampCount = 0;
    const isClose = (i: number, pose: VehiclePose) => {
      const away = Math.hypot(camera.position.x - pose.x, camera.position.z - pose.z);
      const far = Math.max(away, camera.position.y);
      return (close.current[i] = pose.visible && far < (close.current[i] ? NEAR : NEAR_AGAIN));
    };

    const eye = camera.position;
    view.setFromProjectionMatrix(
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth
    );
    const inView = (pose: VehiclePose) => {
      ball.center.set(pose.x, 1, pose.z);
      return view.intersectsSphere(ball);
    };

    VALLEY_FLEET.forEach(({ kind }, i) => {
      const pose = poses[i];
      if (!pose.visible || !inSight(eye, pose.x, pose.z, FLEET_FAR) || !inView(pose)) return;
      const away = Math.hypot(eye.x - pose.x, eye.y, eye.z - pose.z);
      const { front, back, half } = now.current.traffic.vehicles[i].size;
      turn.setFromAxisAngle(Y, pose.yaw);
      bodyAt.compose(spot.set(pose.x, GROUND, pose.z), turn, ONE);
      if (shade.current && away < SHADE_FAR && !allMovers) {
        wheelAt
          .makeScale(half / 0.9, 1, (front + back) / 3.5)
          .setPosition(0, OVERLAY - GROUND, (front - back) / 2)
          .premultiply(bodyAt);
        shade.current.setMatrixAt(shadeCount++, wheelAt);
      }
      if (beams.current && dusk > 0.02 && !pose.parked && kind !== 'bicycle') {
        wheelAt.makeTranslation(0, OVERLAY - GROUND, front).premultiply(bodyAt);
        beams.current.setMatrixAt(beamCount++, wheelAt);
      }
      if (lamps.current && (dusk > 0.02 || away < LAMPS_FAR_BY_DAY))
        lampCount = writeLamps(lamps.current, lampCount, kind, pose, bodyAt, dusk, flashing);
    });

    CARS.forEach(({ kind }, i) => {
      const group = cars.current[i];
      if (!group) return;
      const pose = poses[i];
      group.visible = pose.visible && inSight(eye, pose.x, pose.z, FLEET_FAR);
      if (!group.visible) return;
      const near = isClose(i, pose);
      group.position.set(pose.x, GROUND, pose.z);
      group.rotation.y = pose.yaw;
      const out = near && pose.atPump >= 0 && (pumpDoor > 0 || !pumpDriver);
      const [far, driven, open] = group.children;
      far.visible = !near;
      driven.visible = near && !out;
      open.visible = out;
      if (!near) return;
      const spring = springs.current[i];
      if (clock.elapsed > 0) {
        const dt = clock.elapsed;
        const pull = THREE.MathUtils.clamp((pose.speed - spring.speed) / dt, -4, 3);
        const bend = Math.tan(pose.steer) / CAR_PLANS[kind as CarKind].wheel.front;
        spring.pitch = THREE.MathUtils.damp(spring.pitch, -pull * 0.0062, 5, dt);
        spring.lean = THREE.MathUtils.damp(
          spring.lean,
          pose.speed * pose.speed * bend * 0.011,
          4,
          dt
        );
        spring.speed = pose.speed;
      }
      for (const body of [driven, open]) {
        body.rotation.set(spring.pitch, 0, spring.lean);
      }
      if (out) {
        const [, hinged, driver] = open.children;
        hinged.rotation.y = -pumpDoor * 1.12;
        driver.visible = pumpDriver;
      }
      if (wheels.current) {
        const { radius, x, front } = CAR_PLANS[kind as CarKind].wheel;
        const angle = (pose.rolled / radius) % (Math.PI * 2);
        const scale = radius / CAR_PLANS.hatchback.wheel.radius;
        turn.setFromAxisAngle(Y, pose.yaw);
        bodyAt.compose(spot.set(pose.x, GROUND, pose.z), turn, ONE);
        for (const s of [x, -x]) {
          writeWheel(wheels.current, wheelCount++, bodyAt, [s, radius, 0], 0, angle, scale);
          writeWheel(
            wheels.current,
            wheelCount++,
            bodyAt,
            [s, radius, front],
            pose.steer,
            angle,
            scale
          );
        }
      }
    });

    const farm = tractor.current;
    if (farm) {
      const pose = poses[TRACTOR];
      farm.visible = pose.visible && inSight(eye, pose.x, pose.z, FLEET_FAR);
      if (farm.visible) {
        const near = isClose(TRACTOR, pose);
        farm.position.set(pose.x, GROUND, pose.z);
        farm.rotation.y = pose.yaw;
        farm.children[0].visible = !near;
        farm.children[1].visible = near;
        cue.rimTurn = pose.steer * 2.2;
        cue.lookYaw = pose.reversing ? 0.75 : pose.steer * 0.9;
        if (near) {
          bodyAt.identity();
          for (const [mesh, { radius, x, z }, lock] of [
            [rears.current, TRACTOR_WHEELS.rear, 0],
            [fronts.current, TRACTOR_WHEELS.front, pose.steer],
          ] as const) {
            if (!mesh) continue;
            const angle = (pose.rolled / radius) % (Math.PI * 2);
            writeWheel(mesh, 0, bodyAt, [x, radius, z], lock, angle, 1);
            writeWheel(mesh, 1, bodyAt, [-x, radius, z], lock, angle, 1);
            mesh.instanceMatrix.needsUpdate = true;
          }
        }
      }
    }

    // The bicycle's own middle is 0.58 m ahead of its rear axle.
    const ride = poses[BICYCLE];
    bicycle.x = ride.x + Math.sin(ride.yaw) * 0.58;
    bicycle.z = ride.z + Math.cos(ride.yaw) * 0.58;
    bicycle.rotation = ride.yaw;
    const off = Math.hypot(eye.x - ride.x, eye.y, eye.z - ride.z);
    bicycle.visible = ride.visible && people && inSight(eye, ride.x, ride.z, RIDER_FAR);
    bicycle.pedalPhase = (ride.rolled / 2.6) * Math.PI * 2;
    const root = rider.current;
    if (root) {
      root.visible = bicycle.visible;
      root.position.set(bicycle.x, 0, bicycle.z);
      root.rotation.y = bicycle.rotation;
      const { motion } = cyclist;
      motion.cyclePhase = bicycle.pedalPhase;
      motion.groundSpeed = clock.moving ? ride.speed * clock.pace : 0;
      motion.animationInterval = off < 24 ? 1 / 60 : off < 60 ? 1 / 30 : 1 / 15;
      motion.enabled = bicycle.visible && clock.elapsed > 0 && !reducedMotion;
    }

    for (const [mesh, count] of [
      [wheels.current, wheelCount],
      [shade.current, shadeCount],
      [beams.current, beamCount],
      [lamps.current, lampCount],
    ] as const) {
      if (!mesh) continue;
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
    if (lampCount && lamps.current?.instanceColor) lamps.current.instanceColor.needsUpdate = true;
    lights.beam.opacity = dusk * 0.46;
  }, -1);

  return (
    <group name="valley-traffic" userData={{ noStaticBatch: true, dynamic: true }}>
      {shapes.fleet.map((car, i) => (
        <group
          key={i}
          name={`valley-${VALLEY_FLEET[i].id}`}
          visible={false}
          ref={(group) => {
            cars.current[i] = group;
          }}
        >
          <mesh geometry={car.far} material={COACHWORK} receiveShadow />
          <group>
            <mesh geometry={car.driven} material={COACHWORK} castShadow receiveShadow />
            <mesh geometry={car.windows} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
          </group>
          <group>
            <mesh geometry={car.open} material={COACHWORK} castShadow receiveShadow />
            <group
              position={[
                CAR_PLANS[CARS[i].kind as CarKind].door.hinge[0],
                0,
                CAR_PLANS[CARS[i].kind as CarKind].door.hinge[1],
              ]}
            >
              <mesh geometry={car.door} material={COACHWORK} castShadow receiveShadow />
              <mesh geometry={car.pane} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
            </group>
            <mesh geometry={car.driver} material={COACHWORK} />
            <mesh geometry={car.glass} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
          </group>
        </group>
      ))}
      <instancedMesh
        ref={wheels}
        name="valley-wheels"
        args={[shapes.wheel, COACHWORK, CARS.length * 4]}
        frustumCulled={false}
        castShadow
        receiveShadow
        dispose={null}
      />
      <instancedMesh
        ref={shade}
        name="valley-shade"
        args={[shapes.shade, tyreShade, VALLEY_FLEET.length]}
        frustumCulled={false}
        renderOrder={RENDER_ORDER.floorEffects}
        dispose={null}
      />
      <instancedMesh
        ref={beams}
        name="valley-beams"
        args={[shapes.beam, lights.beam, VALLEY_FLEET.length]}
        frustumCulled={false}
        renderOrder={RENDER_ORDER.floorEffects}
      />
      <instancedMesh
        ref={lamps}
        name="valley-lamps"
        args={[shapes.lamp, lights.lamp, VALLEY_FLEET.length * LAMPS_EACH]}
        frustumCulled={false}
      />
      {TRACTOR >= 0 && (
        <group ref={tractor} name="valley-tractor" visible={false}>
          <mesh geometry={shapes.far} material={COACHWORK} receiveShadow />
          <group>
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
              args={[shapes.front, COACHWORK, 2]}
              frustumCulled={false}
              castShadow
              receiveShadow
            />
            <DrivingSeat station={TRACTOR_STATION} id="valley-farmer" shirt="#6a6f58" cue={cue} />
          </group>
        </group>
      )}
      <CommunityBicycle pose={bicycle} />
      {people && (
        <group ref={rider} name="valley-cyclist" visible={false}>
          <WorkerModel key={dressKey(worn)} appearance={worn} motion={cyclist.motion} />
        </group>
      )}
    </group>
  );
}
