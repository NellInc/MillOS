/**
 * Bees, butterflies and bumble bees by day, moths and fireflies by night (art entry G9).
 * Where each is follows from the seconds alone (`wingTime.ts`), so a pause holds them and a
 * picture of an hour repeats. By day it is one draw, by night two; nothing is drawn beyond
 * where it can be seen, and with nobody near there is nothing at all.
 */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { valleySeason } from '../../runtime/valleyYear';
import { LAMP_FIELD_UNIFORM, lampLevelAt } from '../../shaders/lampField';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { LEAF_SEASON } from '../scenery/valleyTrees/leafSeason';
import { litValleyLamps } from '../exterior/ValleyLamps';
import { allGardens, gardensVersion } from '../garden/gardens';
import { smooth } from '../riverLife/dayPlan';
import { BEE_HOMES, beeAt } from './beeHomes';
import {
  createFireflyMaterial,
  createSwarmMesh,
  FIREFLIES_SEEN,
  fireflyUniforms,
} from './fireflyLight';
import { FIREFLY_SWARMS } from './fireflySwarms';
import { bumbleAt, butterflyAt, findPatches, type Patch } from './flowerVisits';
import { insectSheet, KINDS, type WingKind } from './insectAtlas';
import { beeShape, butterflyShape, InsectMesh, insectPose, type InsectShape } from './insectMesh';
import { mothAt, mothsAt } from './lampMoths';
import { createWingClock, stepWingClock, wingsOn, wingsOut } from './wingTime';

/** Metres at which each kind begins to dwindle, and where it is under a pixel. */
const SEEN = { butterfly: [24, 32], bumble: [13, 18], honey: [13, 18], moth: [20, 28] } as const;
/** Flowers are bare below this much leaf (`leafSeason.ts`, as the garden's shader has it). */
const BARE = 0.36;

const eye = new THREE.Vector3(),
  seen = new THREE.Matrix4(),
  view = new THREE.Frustum(),
  ball = new THREE.Sphere();
const pose = insectPose();

function createWings() {
  const root = new THREE.Group();
  root.name = 'small-wings';
  root.userData.noStaticBatch = true;
  const sheet = insectSheet();
  const paint = { map: sheet, vertexColors: true, transparent: true, alphaTest: 0.08 };
  const dayCoat = new THREE.MeshStandardMaterial({
    ...paint,
    name: 'insects-by-day',
    roughness: 0.85,
  });
  // A moth is lit by one lamp only, and `mothAt` knows how far off that is.
  const nightCoat = new THREE.MeshBasicMaterial({
    ...paint,
    name: 'moths-by-lamp',
    color: '#ffe2b8',
  });
  const day = new InsectMesh('insects-by-day', dayCoat, 18000),
    night = new InsectMesh('moths-by-lamp', nightCoat, 6000);
  day.mesh.receiveShadow = true;
  const glow = createFireflyMaterial();
  const swarms = FIREFLY_SWARMS.map((swarm) => ({ swarm, mesh: createSwarmMesh(swarm, glow) }));
  root.add(day.mesh, night.mesh, ...swarms.map(({ mesh }) => mesh));
  const shapes = Object.fromEntries(KINDS.map((kind) => [kind, butterflyShape(kind)])) as Record<
    WingKind,
    InsectShape
  >;
  return {
    root,
    day,
    night,
    swarms,
    shapes,
    honey: beeShape('honey'),
    bumble: beeShape('bumble'),
    clock: createWingClock(),
    beds: { version: -1, patches: [] as Patch[] },
    dispose() {
      day.dispose();
      night.dispose();
      dayCoat.dispose();
      nightCoat.dispose();
      glow.dispose();
      swarms.forEach(({ mesh }) => mesh.geometry.dispose());
    },
  };
}
type Wings = ReturnType<typeof createWings>;

/** Whether a place with this much room round it is near enough and in the picture. */
function inSight(x: number, y: number, z: number, room: number, far: number): boolean {
  ball.center.set(x, y, z);
  if (eye.distanceTo(ball.center) > far + room) return false;
  ball.radius = room;
  return view.intersectsSphere(ball);
}
const add = (mesh: InsectMesh, shape: InsectShape, [near, far]: readonly [number, number]) => {
  const away = Math.hypot(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z);
  pose.size *= 1 - smooth(away, near, far);
  mesh.add(shape, pose);
};

function byDay(wings: Wings, hour: number, seconds: number, still: boolean): void {
  const { weather } = useGameSimulationStore.getState();
  const { position } = valleySeason();
  const { day, beds, shapes } = wings;
  day.begin();
  const honey = wingsOn('bees') ? wingsOut('bees', hour, position, weather) : 0;
  const inBloom = LEAF_SEASON.uLeafDensity.value > BARE;
  const wide =
    inBloom && wingsOn('butterflies') ? wingsOut('butterflies', hour, position, weather) : 0;
  if (honey > 0) {
    for (const home of BEE_HOMES) {
      const [x, y, z] = home.doors[0];
      if (!inSight(x, y, z, home.reach, SEEN.honey[1])) continue;
      for (let i = 0; i < home.bees * honey; i++)
        if (beeAt(home, i, still ? 0.4 : seconds, pose)) add(day, wings.honey, SEEN.honey);
    }
  }
  if (honey > 0 || wide > 0) {
    // Beds arrive with their gardens, long after this; and somebody may plant another.
    if (beds.version !== gardensVersion()) {
      beds.version = gardensVersion();
      beds.patches = findPatches(allGardens());
    }
    for (const patch of beds.patches) {
      if (!inSight(patch.x, patch.y, patch.z, 1.8, SEEN.butterfly[1])) continue;
      const n = Math.ceil(patch.butterflies * wide - 0.3);
      for (let i = 0; i < n; i++) {
        const kind = butterflyAt(patch, i, seconds, still, pose);
        add(day, shapes[kind], SEEN.butterfly);
      }
      if (!inBloom || !inSight(patch.x, patch.y, patch.z, 1.8, SEEN.bumble[1])) continue;
      for (let i = 0; i < patch.bees * honey; i++) {
        bumbleAt(patch, i, seconds, still, pose);
        add(day, wings.bumble, SEEN.bumble);
      }
    }
  }
  day.end();
}

function byNight(wings: Wings, hour: number, seconds: number, still: boolean): void {
  const { weather } = useGameSimulationStore.getState();
  const { position } = valleySeason();
  const { night, shapes, swarms } = wings;
  night.begin();
  const about = wingsOn('moths') ? wingsOut('moths', hour, position, weather) : 0;
  const level = LAMP_FIELD_UNIFORM.value.y;
  if (about > 0 && level > 0)
    // The lamps are counted late and again and again, so they are asked for every time.
    for (const lamp of litValleyLamps()) {
      if (!inSight(lamp.x, lamp.y, lamp.z, 0.8, SEEN.moth[1])) continue;
      const on = lampLevelAt(level, lamp.phase);
      if (on <= 0) continue;
      const n = mothsAt(lamp) * about;
      for (let i = 0; i < n; i++) {
        mothAt(lamp, i, seconds, still, pose);
        pose.light *= on;
        add(night, shapes.moth, SEEN.moth);
      }
    }
  night.end();

  const out = wingsOn('fireflies') ? wingsOut('fireflies', hour, position, weather) : 0;
  fireflyUniforms.uSeconds.value = seconds;
  fireflyUniforms.uOut.value = out;
  fireflyUniforms.uStill.value = still ? 1 : 0;
  for (const { swarm, mesh } of swarms)
    mesh.visible =
      out > 0 && Math.hypot(eye.x - swarm.x, eye.z - swarm.z) < swarm.reach + FIREFLIES_SEEN[1];
}

export function SmallWings() {
  const wings = useMemo(createWings, []);
  useEffect(() => () => wings.dispose(), [wings]);
  const still = useReducedMotion();
  useFrame(({ camera }, delta) => {
    const now = useGameSimulationStore.getState();
    stepWingClock(wings.clock, now, delta);
    eye.setFromMatrixPosition(camera.matrixWorld);
    seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    view.setFromProjectionMatrix(seen, camera.coordinateSystem, camera.reversedDepth);
    byDay(wings, now.gameTime, wings.clock.seconds, still);
    byNight(wings, now.gameTime, wings.clock.seconds, still);
  });
  return <primitive object={wings.root} dispose={null} />;
}
