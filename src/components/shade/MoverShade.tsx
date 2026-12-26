import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import { CANAL_BOAT_BUILT } from '../../constants/canalBoatShape';
import { floorOn } from '../../constants/floorFinish';
import { onWorkPad, WORK_POSTS_ON } from '../../constants/workPosts';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { isPostProcessingActive, useGraphicsStore } from '../../stores/graphicsStore';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { canalCargoDrawn, canalCargoNow } from '../exterior/canalVoyageNow';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { TIPPER_WHEEL_LAYOUT } from '../truckbay/tipperBody';
import { FLEET_FAR, inSight, RIDER_FAR } from '../yardLife/peopleOnFoot';
import { valleyTrafficNow, type SolidVehicle } from '../yardLife/valleyTrafficNow';
import { MoverFinder, refreshForklift, type Mover } from './moverBodies';
import { LOW_CAST, LowCast } from './lowCast';
import { createMoverShadeMaterial } from './moverShadeMaterial';
import { residentsNow } from './residentShade';
import { ShadePatches } from './shadePatches';
import {
  CREATURE_SHADE,
  stampBoot,
  stampCarrier,
  stampCreature,
  stampFlockBird,
  stampFlockSheep,
  stampForklift,
  stampMillLorry,
  stampPerchedBird,
  stampPerson,
  stampRailVehicle,
  stampRoadVehicle,
  stampSeated,
  stampTipper,
  stampTruck,
  stampWheelchair,
  stampYardTractor,
  type Floor,
} from './shadeStamps';
import {
  FOOD_TABLES,
  STANDING_SHADE,
  stampFoodTable,
  stampStanding,
  stampTanker,
  YARD_STANDING,
} from './standingShade';

/** One strength for all of it; `setVisualTerm('moverShade', 0.5)` halves every patch. */
const STRENGTH = visualTerm('moverShade');
/** What the screen's own ambient occlusion already darkens, on the tiers that have it. */
const WITH_AO = 0.86;

const PEOPLE_FAR = 48;
const VEHICLE_FAR = 150;
const FLOCK_FAR = 30;
const STANDING_FAR = 60;
const { smoothstep } = THREE.MathUtils;

const _frustum = new THREE.Frustum();
const _view = new THREE.Matrix4();
const _coach = new THREE.Matrix4();
const _ball = new THREE.Sphere();
const _eye = new THREE.Vector3();

const noHit = () => {};

type FloorNow = Floor & { segments: number; flat: boolean };

/** The ground a resident stands on: its height, its slope, and whether it is one plane at all. */
function readFloor(floor: FloorNow, x: number, z: number, segments: number): void {
  if (x === floor.x && z === floor.z && segments === floor.segments) return;
  const reach = 0.3;
  const here = sampleWalkingGroundHeight(x, z, segments);
  const west = sampleWalkingGroundHeight(x - reach, z, segments);
  const east = sampleWalkingGroundHeight(x + reach, z, segments);
  const north = sampleWalkingGroundHeight(x, z - reach, segments);
  const south = sampleWalkingGroundHeight(x, z + reach, segments);
  floor.x = x;
  floor.z = z;
  floor.y = here;
  floor.segments = segments;
  floor.slopeX = (east - west) / (2 * reach);
  floor.slopeZ = (south - north) / (2 * reach);
  floor.flat =
    Math.abs(west + east - 2 * here) < 0.05 &&
    Math.abs(north + south - 2 * here) < 0.05 &&
    Math.abs(floor.slopeX) + Math.abs(floor.slopeZ) < 0.3;
}

const newFloor = (): FloorNow => ({
  x: NaN,
  y: 0,
  z: NaN,
  slopeX: 0,
  slopeZ: 0,
  segments: 0,
  flat: false,
});

/** The feet of one of `CommunityLife`'s people, looked up again when the model changes. */
interface ResidentFeet {
  body?: THREE.Object3D;
  left?: THREE.Object3D;
  right?: THREE.Object3D;
  /** The tester's bottle carrier, which she sets down beside her foot. */
  carrier?: THREE.Object3D;
  floor: FloorNow;
}

/** How high each kind stands, metres, for the shade it throws on Low (B13). */
const HEIGHT: Partial<Record<Mover['kind'], number>> = {
  person: 1.72,
  player: 1.72,
  sheep: 0.75,
  forklift: 2,
  truck: 3.5,
  lorry: 2.8,
  tractor: 2.7,
  rail: 3.4,
  coaches: 3.4,
};
const CREATURE_HEIGHT: Readonly<Record<string, number>> = {
  chicken: 0.36,
  cat: 0.26,
  pig: 0.7,
  dog: 0.52,
  sheep: 0.75,
  cow: 1.35,
  horse: 1.55,
};

// ART finFloor: people who sit were left out; `!SEATED_SHADE` goes when finFloor is on for good
const SEATED_SHADE = floorOn(1);
/** ART endHall: the boots of who sits at a table, and wheelchairs. The test goes when it is on for good. */
const SITTERS = SEATED_SHADE && artOn('endHall');

export function createShade() {
  const patches = new ShadePatches();
  const material = createMoverShadeMaterial();
  const finder = new MoverFinder();
  const cast = LOW_CAST ? new LowCast() : null;
  const feet: ResidentFeet[] = [];
  const level = newFloor();
  /** The player's own. */
  const under = newFloor();

  const inView = (x: number, y: number, z: number, radius: number) => {
    _ball.center.set(x, y, z);
    _ball.radius = radius;
    return _frustum.intersectsSphere(_ball);
  };
  /** Full strength near by, nothing at `far`. */
  const fade = (x: number, y: number, z: number, far: number) => {
    const away = Math.hypot(x - _eye.x, y - _eye.y, z - _eye.z);
    return 1 - smoothstep(away, far * 0.62, far);
  };

  function stampResidents(gain: number, segments: number): void {
    const { roots, people } = residentsNow;
    for (let i = 0; i < people.length; i++) {
      const root = roots[i];
      const { motion } = people[i];
      if (
        !root?.visible ||
        root.userData.aboard ||
        (!SITTERS && motion.mobility === 'wheelchair') ||
        motion.drive ||
        motion.passenger ||
        (motion.cycling && motion.mobility !== 'wheelchair') ||
        (!SEATED_SHADE && (motion.seat || motion.seated))
      )
        continue;
      const { x, y, z } = root.position;
      const near = fade(x, y, z, PEOPLE_FAR) * gain;
      if (near < 0.02 || !inView(x, y + 0.2, z, 1)) continue;
      const rig = (feet[i] ??= { floor: newFloor() });
      const laid = patches.count;
      if (motion.mobility === 'wheelchair') {
        readFloor(rig.floor, x, z, segments);
        if (rig.floor.flat && Math.abs(y - rig.floor.y) < 0.08)
          stampWheelchair(patches, root, rig.floor, near);
        cast?.add(patches, laid, 1.3, near);
        continue;
      }
      if (motion.seat || motion.seated) {
        readFloor(rig.floor, x, z, segments);
        if (rig.floor.flat && Math.abs(y - rig.floor.y) < 0.4)
          stampSeated(patches, root, rig.floor, near * (motion.seat?.amount ?? 1));
        cast?.add(patches, laid, 1.2, near);
        // Their boots are back on the floor while they get up.
        if (!SITTERS && (!motion.seat || motion.seat.amount > 0.98)) continue;
      }
      const seated = SITTERS && (motion.seated || (motion.seat?.amount ?? 0) > 0.98);
      const body = root.getObjectByName('authored-worker')?.children[0];
      if (!body) continue;
      if (rig.body !== body) {
        rig.body = body;
        rig.left = body.getObjectByName('FootL');
        rig.right = body.getObjectByName('FootR');
        rig.carrier = root
          .getObjectByName('worker-tool-sample-kit')
          ?.getObjectByName('worker-held-tool');
      }
      if (!rig.left || !rig.right) continue;
      readFloor(rig.floor, x, z, segments);
      // Quite seated: the lap has its shade, and the boots theirs where they rest on the floor.
      if (seated) {
        if (rig.floor.flat && Math.abs(y - rig.floor.y) < 0.4) {
          stampBoot(patches, rig.left, rig.floor, near);
          stampBoot(patches, rig.right, rig.floor, near);
        }
        continue;
      }
      // The walking ground does not know the machines' pads, and whoever works on one hung over it.
      const pad = WORK_POSTS_ON ? onWorkPad(x, y, z) : 0;
      if (pad > 0) {
        level.x = x;
        level.y = y;
        level.z = z;
        stampPerson(patches, root, rig.left, rig.right, level, near * pad);
        if (rig.carrier) stampCarrier(patches, rig.carrier, level, near * pad);
        cast?.add(patches, laid, 1.72, near * pad, true);
        continue;
      }
      // A plane cannot follow a flight of steps or hang over an edge.
      if (!rig.floor.flat || Math.abs(y - rig.floor.y) > 0.08) continue;
      stampPerson(patches, root, rig.left, rig.right, rig.floor, near);
      if (rig.carrier) stampCarrier(patches, rig.carrier, rig.floor, near);
      cast?.add(patches, laid, 1.72, near, true);
    }
  }

  /** A mover's own patches, and on Low the shade it throws. */
  function stampAndCast(mover: Mover, gain: number, feetOn: boolean): void {
    const laid = patches.count;
    stampMover(mover, gain, feetOn);
    if (!cast) return;
    const height = mover.kind === 'creature' ? CREATURE_HEIGHT[mover.species] : HEIGHT[mover.kind];
    if (!height) return;
    // Faded with distance as its first patch was.
    const { root } = mover;
    const m = root.matrixWorld.elements;
    const person = mover.kind === 'person' || mover.kind === 'player';
    const near = fade(m[12], m[13], m[14], person ? PEOPLE_FAR : VEHICLE_FAR) * gain;
    cast.add(patches, laid, height, near, person);
  }

  function stampMover(mover: Mover, gain: number, feetOn: boolean): void {
    const { root } = mover;
    const m = root.matrixWorld.elements;
    const x = m[12];
    const y = m[13];
    const z = m[14];
    switch (mover.kind) {
      case 'person': {
        const near = fade(x, y, z, PEOPLE_FAR) * gain;
        if (near < 0.02 || !inView(x, y + 0.2, z, 1)) return;
        level.x = x;
        level.y = y;
        level.z = z;
        // Whoever works in a building's shade says how much of it is theirs (`FrontYardWork.tsx`).
        const share = root.userData.footShade ?? 1;
        stampPerson(patches, root, mover.left, mover.right, level, near * share);
        return;
      }
      case 'player': {
        const { segments, seated, palm } = root.userData;
        // ART H2: under a hand laid on a barrier; a finger's breadth of lift, or it would cover the hand.
        if (palm?.on > 0.02)
          patches.add(
            palm.x,
            palm.y,
            palm.z,
            palm.sin,
            palm.cos,
            0.03,
            0.062,
            0.034,
            0.85 * palm.on * gain,
            0,
            0,
            0.25,
            0.004
          );
        readFloor(under, x, z, segments);
        // On the gallery, a step or a slope too sharp for a plane: none.
        if (!under.flat || Math.abs(y - under.y) > 0.08) return;
        if (seated) stampSeated(patches, root, under, gain);
        else stampPerson(patches, root, mover.left, mover.right, under, gain * 0.6);
        return;
      }
      case 'creature': {
        if (!feetOn || y > 0.1) return;
        const shade = CREATURE_SHADE[mover.species];
        const near = fade(x, y, z, shade.far) * gain;
        if (near < 0.02 || !inView(x, y + 0.3, z, 1.6)) return;
        stampCreature(patches, root, mover.soles, shade, near);
        return;
      }
      case 'perched': {
        const near = fade(x, y, z, 22) * gain;
        if (feetOn && near > 0.02 && inView(x, y, z, 0.6)) stampPerchedBird(patches, root, near);
        return;
      }
      case 'flock': {
        const flock = root as THREE.InstancedMesh;
        if (!feetOn) return;
        const standing = flock.userData.standing as Float32Array;
        for (let i = 0; i < flock.count; i++) {
          if (standing[i] < 0.5) continue;
          flock.getMatrixAt(i, _coach);
          _coach.premultiply(flock.matrixWorld);
          const b = _coach.elements;
          // On the ground: a ledge or a rail is too narrow for a patch.
          if (b[13] > 0.1) continue;
          const near = fade(b[12], b[13], b[14], FLOCK_FAR) * gain;
          if (near > 0.02 && inView(b[12], b[13], b[14], 0.4))
            stampFlockBird(patches, b, standing[i], near);
        }
        return;
      }
      case 'sheep': {
        const sheep = root as THREE.InstancedMesh;
        if (!feetOn) return;
        const standing = sheep.userData.standing as Float32Array;
        for (let i = 0; i < sheep.count; i++) {
          sheep.getMatrixAt(i, _coach);
          const b = _coach.elements;
          const near = fade(b[12], b[13], b[14], CREATURE_SHADE.sheep.far) * gain;
          if (near > 0.02 && inView(b[12], b[13] + 0.3, b[14], 1.2))
            stampFlockSheep(patches, b, standing[i], near);
        }
        return;
      }
      case 'coaches': {
        const coaches = root as THREE.InstancedMesh;
        for (let i = 0; i < coaches.count; i++) {
          coaches.getMatrixAt(i, _coach);
          _coach.premultiply(coaches.matrixWorld);
          const c = _coach.elements;
          const near = fade(c[12], c[13], c[14], VEHICLE_FAR) * gain;
          if (near > 0.02 && inView(c[12], c[13], c[14], 8))
            stampRailVehicle(patches, c, 14.5, near);
        }
        return;
      }
    }
    const near = fade(x, y, z, VEHICLE_FAR) * gain;
    if (near < 0.02 || !inView(x, y, z, mover.kind === 'truck' ? 14 : 6)) return;
    switch (mover.kind) {
      case 'forklift':
        if (mover.near-- <= 0 || (mover.parts.wheels[0] && !mover.parts.wheels[0].parent)) {
          refreshForklift(root, mover.parts);
          mover.near = 45;
        }
        stampForklift(patches, root, mover.parts, near);
        return;
      case 'truck':
        (mover.wheels.count === TIPPER_WHEEL_LAYOUT.length ? stampTipper : stampTruck)(
          patches,
          root,
          mover.wheels,
          near
        );
        return;
      case 'lorry':
        stampMillLorry(patches, root, near);
        return;
      case 'tractor':
        stampYardTractor(patches, root, near);
        return;
      case 'rail':
        root.updateWorldMatrix(true, false);
        stampRailVehicle(patches, m, mover.length, near);
    }
  }

  function stampVehicle(vehicle: SolidVehicle | null, gain: number, far = VEHICLE_FAR) {
    if (!vehicle?.present) return;
    const near = fade(vehicle.x, 0, vehicle.z, far) * gain;
    const laid = patches.count;
    if (near > 0.02 && inView(vehicle.x, 0, vehicle.z, Math.max(4, vehicle.halfLength)))
      stampRoadVehicle(patches, vehicle, EXTERIOR_LAYERS.groundOverlay, near);
    // A rider, a car, a lorry.
    const height = vehicle.halfWidth < 0.5 ? 1.6 : vehicle.halfLength < 3 ? 1.45 : 3;
    cast?.add(patches, laid, height, near);
  }

  /** `endCars`: the tanker on its own wheels, and what is set down in the yard. */
  function stampYard(gain: number): void {
    const { tanker, yard } = valleyTrafficNow;
    if (tanker?.present) {
      const near = fade(tanker.x, 0, tanker.z, VEHICLE_FAR) * gain;
      const laid = patches.count;
      if (near > 0.02 && inView(tanker.x, 0, tanker.z, 6)) stampTanker(patches, tanker, near);
      cast?.add(patches, laid, 3, near);
    }
    for (let i = 0; i < YARD_STANDING.length + yard.length; i++) {
      const it = i < YARD_STANDING.length ? YARD_STANDING[i] : yard[i - YARD_STANDING.length];
      const near = fade(it.x, 0, it.z, STANDING_FAR) * gain;
      if (near > 0.02 && inView(it.x, 0, it.z, 1.2)) stampStanding(patches, it, near);
    }
  }

  /** ART E8boat: the trays of sacks that stand on the gravel by the canal. */
  function stampCanalTrays(gain: number): void {
    for (const { on, x, y, z, yaw } of canalCargoNow.trays) {
      if ((on !== 'wharf' && on !== 'landing') || y > 0.1) continue;
      const near = fade(x, y, z, PEOPLE_FAR) * gain;
      if (near > 0.02 && inView(x, y, z, 1.2))
        patches.add(x, 0, z, Math.sin(yaw), Math.cos(yaw), 0.56, 0.53, 0.24, 0.8 * near, 0, 0, 0.2);
    }
  }

  function update(
    scene: THREE.Object3D,
    camera: THREE.Camera,
    gain: number,
    segments: number,
    low = false
  ) {
    patches.begin();
    cast?.aim(scene, low);
    finder.search(scene);
    if (gain > 0.01) {
      _view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_view, camera.coordinateSystem, camera.reversedDepth);
      _eye.setFromMatrixPosition(camera.matrixWorld);
      const people = artOn('A25');
      const animals = artOn('G8');
      if (people) stampResidents(gain, segments);
      for (let i = finder.movers.length - 1; i >= 0; i--) {
        if (!finder.shows(i, scene)) continue;
        const mover = finder.movers[i];
        const animal =
          mover.kind === 'creature' ||
          mover.kind === 'perched' ||
          mover.kind === 'flock' ||
          mover.kind === 'sheep';
        if (animal ? animals : people) stampAndCast(mover, gain, animals);
      }
      if (people)
        for (const vehicle of valleyTrafficNow.vehicles) {
          // As far as `ValleyTraffic` draws them: no shade without its car, or without its bicycle.
          const far = vehicle.halfWidth < 0.5 ? RIDER_FAR : FLEET_FAR;
          if (inSight(_eye, vehicle.x, vehicle.z, far))
            stampVehicle(vehicle, gain, Math.min(far, VEHICLE_FAR));
        }
      if (people && CANAL_BOAT_BUILT && canalCargoDrawn.current) stampCanalTrays(gain);
      if (people)
        for (const [x, z] of FOOD_TABLES) {
          const near = fade(x, 0, z, STANDING_FAR) * gain;
          if (near > 0.02 && inView(x, 0, z, 1.5)) stampFoodTable(patches, x, z, near);
        }
      // The feed merchant's tanker (ART D19).
      // ART endCars: `stampVehicle` for it goes when endCars is on for good.
      if (people && STANDING_SHADE) stampYard(gain);
      else if (people) stampVehicle(valleyTrafficNow.tanker, gain);
      // The farm's tractor and trailer (ART B24).
      if (people) for (const body of valleyTrafficNow.farm) stampVehicle(body, gain);
    }
    return patches.end();
  }

  return {
    geometry: patches.geometry,
    material,
    update,
    dispose() {
      patches.dispose();
      material.dispose();
    },
  };
}

/**
 * The soft dark where feet and wheels meet the ground: people, forklifts,
 * lorries, cars and the train (art entry A25), and the farm's animals and the
 * fountain's bird (G8). One instanced quad set, one draw, no light.
 */
export function MoverShade() {
  const draw = useRef<THREE.Mesh>(null);
  const shade = useMemo(createShade, []);
  useEffect(() => () => shade.dispose(), [shade]);
  useFrame(({ scene, camera }) => {
    if (!draw.current) return;
    const { graphics } = useGraphicsStore.getState();
    const off = graphics.perfDebug.disableAmbientOcclusion || graphics.perfDebug.disableDepthPolish;
    const ao = isPostProcessingActive(graphics) && graphics.enableAmbientOcclusion;
    draw.current.visible =
      shade.update(
        scene,
        camera,
        off ? 0 : STRENGTH.value * (ao ? WITH_AO : 1),
        getTerrainGridSegments(graphics.quality),
        graphics.quality === 'low'
      ) > 0;
  });
  return (
    <mesh
      ref={draw}
      name="mover-shade"
      geometry={shade.geometry}
      material={shade.material}
      frustumCulled={false}
      receiveShadow
      raycast={noHit}
      renderOrder={RENDER_ORDER.floorDeposits}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    />
  );
}
