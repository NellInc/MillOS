import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createHarvestSample,
  HARVEST_CIRCUIT,
  FIELD_CENTRE_Z,
  HALF_CROP,
  KNIFE_Z,
  sampleFarmHarvest,
} from '../../simulation/farmHarvest';
import { LIVE_SKY, shownWeather } from '../../simulation/liveSky';
import { combineHours } from '../../simulation/weatherCalendar';
import { HarvestInRain } from '../wetDay/harvestInRain';
import { isWet, WET_DAY } from '../wetDay/wetDayPlan';
import { shownCropHour, shownPace } from '../../runtime/openingHour';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { advanceCommunityPresentationClock } from '../../simulation/communityLife';
import { stoppedInTick } from '../../simulation/presentedClock';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  choppedStraw,
  cutStool,
  GRAIN_FEED,
  presentFeed,
  populateResidue,
  updateWindrow,
  strawCrest,
  SWATH_COUNT,
} from './harvestStraw';
import { applyWorldSurface } from '../../utils/worldSurface';
import { makeThreshedWheat } from '../../textures/grain';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { aimHarvestLights, receiveHarvestLight } from './harvestLights';
import { dustVeil, harvestAir, makeSwallows } from './harvestAir';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { makeFieldBirds } from '../birds/fieldBirds';
import { vehicleOptics } from './vehicleOptics';
import { footprint, tyreShade } from './vehicleFootprint';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { useGraphicsStore } from '../../stores/graphicsStore';

import {
  DRIVE,
  STEER,
  REEL_HEIGHT,
  REEL_Z,
  INTAKE,
  intakeDrum,
  COMBINE_STATION,
  combineLampMap,
  makeCombine,
  makeGrainHeap,
  pickup,
  runningGear,
} from './combineGeometry';
import { DrivingSeat } from './DrivingSeat';
import { createPlotMemory, restingPlot } from '../wheat/harvestRest';
import { VALLEY_YEAR, valleySeason, valleyYears } from '../../runtime/valleyYear';

// Two nested falloffs per tyre: dark rubber contact over a wider penumbra.
// One draw even at Low, under the header, axles and straw chopper.
const contact = footprint(
  [0, -0.47, 2.11, 3.66, 0.91],
  [-0.38, -0.86, 2.41, 3.56, 0.51],
  [0, 1.52, 2.54, 1.16, 0.74],
  [0, KNIFE_Z, 2.25, 0.75, 0.71],
  ...[-1, 1].flatMap((s) =>
    [DRIVE, STEER].flatMap((w) => [
      [s * w.x, w.z, w.width * 1.68, w.radius * 1.55, 0.96] as const,
      [s * w.x, w.z, w.width * 0.92, w.radius * 0.68, 0.99] as const,
    ])
  )
);
const noHit = () => {};

// Close each rotation at the circuit seam, within half a turn per 215 m.
function spin(radius: number) {
  const step = (2 * Math.PI) / HARVEST_CIRCUIT;
  return Math.round(1 / (radius * step)) * step;
}
const reelSpin = spin(0.36),
  intakeSpin = spin(0.172),
  frontSpin = spin(DRIVE.radius),
  rearSpin = spin(STEER.radius);
const combine = makeCombine();
export const COMBINE_BODY = combine.body;
// A visual of the same cut as the disappearing rows. The return empties
// it as the next sowing grows; only truck receipts carry inventory mass.
export function setHopperLevel(load: THREE.Mesh, fraction: number, growth: number) {
  const fill = fraction * (1 - growth);
  load.visible = fill > 0;
  const base = 2.545 + 0.371 * Math.pow(fill, 0.65);
  const wall = Math.SQRT1_2 * (1.19 + (0.28 * (base - 2.5115)) / 0.415);
  load.position.set(0, base, -0.864);
  load.scale.set(
    (wall + 0.004) / 1.03,
    Math.max(0.001, Math.cbrt(fill)),
    (wall * 0.863 + 0.004) / 0.885
  );
}
const binLoad = makeGrainHeap();
const wheat = makeThreshedWheat();
export const COMBINE_GRAIN = new THREE.MeshStandardMaterial({
  vertexColors: true,
  map: wheat.map,
  normalMap: wheat.normal,
  roughnessMap: wheat.roughness,
  roughness: 0.99,
  envMapIntensity: 0.54,
});

const windscreen = new THREE.MeshStandardMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.37,
  metalness: 0.18,
  roughness: 0.115,
  envMapIntensity: 1.6,
  depthWrite: false,
});
vehicleOptics(windscreen, 'panes');
const reel = pickup(),
  auger = intakeDrum(),
  front = runningGear(DRIVE),
  rear = runningGear(STEER),
  strawTuft = cutStool(),
  swath = strawCrest();
export const COMBINE_PAINT = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    emissive: 0xffffff,
    emissiveIntensity: 0,
    emissiveMap: combineLampMap(),
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.09,
    envMapIntensity: 1.12,
  }),
  'vehicle'
);
const rubber = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.83,
  envMapIntensity: 0.62,
});
const strawMaterial = receiveHarvestLight(
  new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  })
);
const swathMaterial = receiveHarvestLight(
  new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    map: choppedStraw(),
    alphaTest: 0.34,
  })
);

// A chopper spreads straw behind the back axle. Both layers are sampled from
// distance, so holds, rewinds and the field offset need no particle history.
function chaffCloud() {
  const plane = new THREE.CircleGeometry(1, 12);
  const p = plane.getAttribute('position');
  const colours = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const radius = Math.hypot(p.getX(i), p.getY(i));
    colours.set([1, 0.79, 0.44, (1 - radius) * 0.122], i * 4);
  }
  plane.setAttribute('color', new THREE.BufferAttribute(colours, 4));
  return plane;
}
const cloud = chaffCloud(),
  husk = new THREE.OctahedronGeometry(0.5);
const cloudMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  forceSinglePass: true,
});
const sunlitCloud = cloudMaterial.clone();
sunlitCloud.map = dustVeil();
sunlitCloud.opacity = 2.24;
const huskMaterial = new THREE.MeshLambertMaterial({ color: '#ffdb87' });
const plumeBounds = new THREE.Sphere(new THREE.Vector3(0, 1.58, -3.45), 4.77);
const STRAW_COUNT = 113;
const ELEVATOR_COUNT = 64;
/** E7: dry wheat makes more dust than the old grain did. */
const MORE_DUST = 12;

function spreadChaff(
  mesh: THREE.InstancedMesh,
  part: THREE.Object3D,
  distance: number,
  dust: boolean,
  first = 0,
  plume = false
) {
  for (let index = 0; index < mesh.count; index++) {
    const i = index + first;
    const phase = i * 2.39996,
      age = (i * 0.75487766 + distance * (dust ? 0.462 : 1.346)) % 1;
    const drift = Math.sin(phase),
      tumble = age * 17 + phase;
    const amount = Math.sin(age * Math.PI);
    if (dust) {
      const r = (plume ? 0.91 + 1.02 * age : 0.87 + 0.4 * age) * amount;
      part.position.set(
        drift * (0.53 + age * 0.99) + (plume ? 0.93 * age * age : 0),
        0.52 + age * ((plume ? 1.03 : 0.57) + 0.49 * Math.sin(phase * 5)),
        -2.25 - (plume ? 4.4 : 2.65) * age
      );
      part.rotation.set(-0.84 + drift * 0.41, phase + age, 0.2 * tumble);
      part.scale.set(r, r * 0.79, r);
    } else if (i >= STRAW_COUNT) {
      // Wheat from the elevator shares the chaff draw and clip clock.
      // It falls back inside the load so the pile occludes the lower arc.
      const t = (age * 3) % 1;
      part.position.set(
        -0.155 - t * 0.101 + drift * (0.035 + 0.089 * t),
        3.35 - 0.83 * t * t,
        -1.02 + 0.085 * t + Math.cos(phase) * (0.051 + 0.103 * t)
      );
      part.rotation.set(tumble, phase, phase + age);
      part.scale.set(0.025, 0.043, 0.021);
    } else {
      part.position.set(
        drift * (0.52 + age * 0.43) + 0.21 * Math.cos(phase * 17) * age,
        0.63 +
          0.485 * amount * (1 + 0.66 * Math.cos(phase * 4)) -
          (0.56 + 0.055 * Math.abs(drift)) * age,
        -2.32 - age * (1.43 + 0.679 * Math.cos(phase))
      );
      part.rotation.set(tumble, phase, tumble * 0.57);
      part.scale.set(0.017 * amount, 0.115 * amount, 0.032 * amount);
    }
    part.updateMatrix();
    mesh.setMatrixAt(index, part.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

type Root = { x: number; z: number; cut: number; seed: number };

/** E7: stubble of the plot's own, and a plot that follows the valley's year. */
export interface SeasonalPlot {
  stubble: THREE.BufferGeometry;
  /** One length of the straw left in rows. */
  row: THREE.BufferGeometry;
  place: (node: THREE.Object3D, root: Root) => void;
  bale: THREE.BufferGeometry;
  baleMaterial: THREE.Material;
  bales: number;
  placeBale: (node: THREE.Object3D, index: number) => void;
}

export function FarmHarvester({
  roots,
  parts,
  leadHours = 0,
  seasonal,
}: {
  leadHours?: number;
  seasonal?: SeasonalPlot;
  roots: readonly Root[];
  parts: React.RefObject<THREE.InstancedMesh | null>[];
}) {
  const rig = useRef<THREE.Group>(null),
    drum = useRef<THREE.Mesh>(null),
    intake = useRef<THREE.Mesh>(null),
    hopper = useRef<THREE.Mesh>(null),
    drive = useRef<THREE.Mesh>(null),
    steer = useRef<THREE.Mesh>(null),
    stubble = useRef<THREE.InstancedMesh>(null),
    residue = useRef<THREE.InstancedMesh>(null);
  const pose = useMemo(createHarvestSample, []);
  const memory = useMemo(createPlotMemory, []);
  const bales = useRef<THREE.InstancedMesh>(null);
  const [left, setLeft] = useState(false); // the driver has gone in
  const clouds = useRef<THREE.InstancedMesh>(null),
    chaff = useRef<THREE.InstancedMesh>(null);
  const particle = useMemo(() => new THREE.Object3D(), []);
  const dust = useGraphicsStore((s) => s.graphics.enableDustParticles);
  const birds = useMemo(() => (leadHours === 0 ? makeSwallows() : null), [leadHours]);
  useLayoutEffect(() => () => birds?.dispose(), [birds]);
  // ART G2: rooks and gulls follow the first field's combine.
  const followers = useArtSwitch('G2') && leadHours === 0;
  const flock = useMemo(() => (followers ? makeFieldBirds() : null), [followers]);
  useLayoutEffect(() => () => flock?.dispose(), [flock]);
  const lastDistance = useRef(NaN);
  const clock = useRef({ world: NaN, shown: NaN, moving: false });
  const reduced = useReducedMotion();
  const feed = (leadHours ? GRAIN_FEED.south : GRAIN_FEED.north).value;
  const showContact = useGraphicsStore(
    ({ graphics: { perfDebug: p } }) => !p.disableAmbientOcclusion && !p.disableDepthPolish
  );
  useLayoutEffect(() => {
    if (stubble.current && residue.current)
      populateResidue(
        stubble.current,
        residue.current,
        roots,
        leadHours !== 0 && !seasonal,
        seasonal?.place
      );
    if (bales.current && seasonal) {
      for (let i = 0; i < seasonal.bales; i++) {
        seasonal.placeBale(particle, i);
        particle.updateMatrix();
        bales.current.setMatrixAt(i, particle.matrix);
      }
      bales.current.instanceMatrix.needsUpdate = true;
      bales.current.position.y = EXTERIOR_LAYERS.ground;
      bales.current.computeBoundingSphere();
    }
    return () => {
      feed.z = 0;
      aimHarvestLights(leadHours !== 0, null);
    };
  }, [roots, leadHours, feed, seasonal, particle]);
  const stood = useMemo(() => (WET_DAY ? new HarvestInRain() : null), []);
  useFrame(({ camera }, delta) => {
    if (!rig.current?.parent || !stubble.current || !residue.current) return;
    // Travel between the plant's discrete ticks without cutting ahead. The
    // wheels, knife and disappearing rows all sample this same instant.
    const game = useGameSimulationStore.getState();
    const world = game.gameDay * 24 + shownCropHour(game.gameTime);
    const cursor = clock.current;
    const pace = shownPace(game.gameSpeed);
    if (!Number.isFinite(cursor.world) || game.timeOfDayHeld) cursor.shown = world;
    // It stands where it is when the game stops itself in the tick that moved the hour.
    else if (!stoppedInTick(cursor.moving, pace, world - cursor.world))
      cursor.shown = advanceCommunityPresentationClock(
        cursor.shown,
        world,
        world - cursor.world,
        delta,
        pace,
        game.isTabVisible,
        false
      );
    cursor.world = world;
    cursor.moving = pace > 0;
    // E10: the combines stand while it rains.
    const rained = LIVE_SKY.on ? combineHours(cursor.shown) : null;
    // C11: any other rain stops them as well; without it `worked` is E10's own hour.
    const worked = stood
      ? stood.step(rained?.hours ?? cursor.shown, isWet(shownWeather(game.weather)), delta)
      : (rained?.hours ?? cursor.shown);
    const standing = (rained?.still ?? false) || (stood ? stood.pace < 0.02 : false);
    sampleFarmHarvest(worked + leadHours, pose);
    // Null while the combine works, and always without a year to follow.
    const rest = seasonal
      ? restingPlot(memory, valleyYears(), valleySeason(), pose, VALLEY_YEAR.value >= 0)
      : null;
    const parked = rest !== null && !pose.returning;
    if (parked !== left) setLeft(parked);
    if (rest) pose.growth = rest.cleared;
    rig.current.position.set(pose.x, EXTERIOR_LAYERS.ground, pose.z);
    rig.current.rotation.y = pose.yaw;
    const dusk = EXTERIOR_LAMP_LEVEL.value;
    COMBINE_PAINT.emissiveIntensity = parked ? 0 : dusk * 2.25;
    aimHarvestLights(leadHours !== 0, parked ? null : rig.current);
    if (hopper.current) setHopperLevel(hopper.current, pose.fraction, pose.growth);
    // At rest the straw lies as a finished circuit leaves it, until it is cleared.
    if (parked) pose.returning = true;
    const chopping = updateWindrow(residue.current, pose);
    const sky = shownWeather(game.weather);
    const dry = sky !== 'rain' && sky !== 'storm' && !standing;
    const distanceSq = camera.position.distanceToSquared(
      rig.current.getWorldPosition(particle.position)
    );
    if (birds) {
      // Ease the dive over the swath, staying high on the headland turns.
      const dive = 1 - THREE.MathUtils.smoothstep(Math.abs(pose.z - FIELD_CENTRE_Z), 2, HALF_CROP);
      birds.sample(cursor.shown, dry && !reduced && !parked && distanceSq < 105 * 105, dive);
    }
    flock?.sample(
      worked,
      cursor.shown,
      game.isTabVisible && shownPace(game.gameSpeed) > 0 ? delta : 0,
      dry && !parked,
      reduced,
      camera
    );
    if (clouds.current && chaff.current) {
      const near = (pose.cutting || chopping) && distanceSq < 42 * 42;
      const plume = harvestAir.value > 0;
      const mist = plume ? sunlitCloud : cloudMaterial;
      const changed = clouds.current.material !== mist;
      if (changed) {
        clouds.current.material = mist;
        clouds.current.count = (plume ? 22 : 28) + (seasonal ? MORE_DUST : 0);
      }
      clouds.current.visible = near && dry && chopping;
      chaff.current.visible = near && !standing;
      if (near && (changed || pose.distance !== lastDistance.current)) {
        if (chopping) spreadChaff(clouds.current, particle, pose.distance, true, 0, plume);
        // The elevator fills at the knife, but the tail is still shedding
        // straw after the last standing ears have gone through the head.
        chaff.current.count = (chopping ? STRAW_COUNT : 0) + (pose.cutting ? ELEVATOR_COUNT : 0);
        spreadChaff(chaff.current, particle, pose.distance, false, chopping ? 0 : STRAW_COUNT);
        lastDistance.current = pose.distance;
      } else if (!near) lastDistance.current = NaN;
    } else lastDistance.current = NaN;
    if (!reduced) {
      drum.current!.rotation.x = pose.distance * reelSpin;
      intake.current!.rotation.x = pose.distance * intakeSpin;
      drive.current!.rotation.x = pose.distance * frontSpin;
      steer.current!.rotation.x = pose.distance * rearSpin;
    }
    let lo = 0,
      hi = roots.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (roots[mid].cut > pose.fraction) lo = mid + 1;
      else hi = mid;
    }
    // aimHarvestLights updated these matrices for the presented pose.
    presentFeed(feed, roots, lo, pose, rig.current.parent.matrixWorld.elements[14], reduced);
    // New shoots emerge through the straw; the standing and cut draws meet
    // exactly at each root, even on a seek or large plant-clock jump.
    const growing = pose.fraction === 1;
    for (const ref of parts)
      if (ref.current) {
        ref.current.count = rest
          ? Math.round(rest.crop * roots.length)
          : growing && pose.growth > 0
            ? roots.length
            : lo;
        ref.current.scale.y = rest ? rest.height : growing ? Math.max(0.001, pose.growth) : 1;
      }
    if (bales.current) {
      bales.current.count = Math.round((rest?.bales ?? 0) * bales.current.instanceMatrix.count);
      bales.current.visible = bales.current.count > 0;
    }
    if (rest) {
      stubble.current.count = Math.round(rest.stubble * roots.length);
      stubble.current.scale.y = 1;
      return;
    }
    stubble.current.count = growing && pose.growth === 1 ? 0 : roots.length - lo;
    stubble.current.scale.y = growing ? Math.max(0.001, 1 - pose.growth) : 1;
  });
  return (
    <group name="farm-harvest" userData={{ noStaticBatch: true }}>
      {birds && <primitive object={birds.mesh} />}
      {flock && <primitive object={flock.group} dispose={null} />}
      <instancedMesh
        ref={stubble}
        name="cut-straw"
        args={[seasonal?.stubble ?? strawTuft, strawMaterial, roots.length]}
        receiveShadow
      />
      <instancedMesh
        name="chopper-windrow"
        ref={residue}
        args={[seasonal?.row ?? swath, swathMaterial, SWATH_COUNT]}
        receiveShadow
        raycast={noHit}
      />
      {seasonal && (
        <instancedMesh
          name="straw-bales"
          ref={bales}
          args={[seasonal.bale, seasonal.baleMaterial, seasonal.bales]}
          castShadow
          receiveShadow
          raycast={noHit}
        />
      )}
      <group ref={rig} name="field-combine" dispose={null}>
        {!left && (
          <DrivingSeat
            id={leadHours ? 'south-grain' : 'millbrook-grain'}
            station={COMBINE_STATION}
            shirt={leadHours ? '#50979a' : '#df8844'}
          />
        )}
        {dust && !reduced && (
          <>
            <instancedMesh
              name="thresher-dust"
              ref={clouds}
              args={[cloud, cloudMaterial, 28 + (seasonal ? MORE_DUST : 0)]}
              boundingSphere={plumeBounds}
              raycast={noHit}
            />
            <instancedMesh
              name="thresher-chaff"
              ref={chaff}
              args={[husk, huskMaterial, STRAW_COUNT + ELEVATOR_COUNT]}
              boundingSphere={plumeBounds}
              raycast={noHit}
            />
          </>
        )}
        <mesh
          visible={showContact}
          geometry={contact}
          position-y={EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground}
          material={tyreShade}
          raycast={noHit}
        />
        <mesh
          ref={hopper}
          name="combine-grain"
          geometry={binLoad}
          material={COMBINE_GRAIN}
          receiveShadow
          raycast={noHit}
        />
        <mesh geometry={COMBINE_BODY} material={COMBINE_PAINT} castShadow receiveShadow />
        <mesh geometry={combine.glass} material={windscreen} raycast={noHit} />
        <mesh
          ref={drum}
          position={[0, REEL_HEIGHT, REEL_Z]}
          geometry={reel}
          material={COMBINE_PAINT}
          castShadow
          receiveShadow
        />
        <mesh
          ref={intake}
          position={[0, INTAKE.y, INTAKE.z]}
          geometry={auger}
          material={COMBINE_PAINT}
          castShadow
          receiveShadow
        />
        <mesh
          ref={drive}
          position={[0, DRIVE.radius, DRIVE.z]}
          geometry={front}
          material={rubber}
          castShadow
          receiveShadow
        />
        <mesh
          ref={steer}
          position={[0, STEER.radius, STEER.z]}
          geometry={rear}
          material={rubber}
          castShadow
          receiveShadow
        />
      </group>
    </group>
  );
}
