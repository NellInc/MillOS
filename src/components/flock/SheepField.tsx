import { useEffect, useMemo, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { shownHour } from '../../runtime/openingHour';
import { onVisualTerm } from '../../runtime/visualTerms';
import type { FarmVisitor } from '../../simulation/farmDay';
import { farmVisitors } from '../../simulation/farmVisitors';
import {
  callDog,
  createFlock,
  DOG_HOURS,
  settleFlock,
  stepFlock,
  type FlockCaller,
} from '../../simulation/sheepFlock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { generateSleeperWoodNormal } from '../../textures/railwayBallast';
import { playCritterSound } from '../../utils/critterAudio';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { lampLitMaterial } from '../../utils/lampLitCopy';
import { CREATURE_ASSET_PATHS } from '../../utils/modelLoader';
import { registerWorldInteractable, type WorldInteractable } from '../../utils/worldInteractables';
import { applyWorldSurface } from '../../utils/worldSurface';
import { HeartParticle } from '../effects/HeartParticle';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { DISTANCE_LOD } from '../performance/DistanceLod';
import { createFieldDog } from './fieldDog';
import { createFlockDraw, type FlockDraw } from './flockDraw';
import { createFoldFloor, createFoldGeometry, createFoldLamplight } from './foldCraft';
import { bakeSheep } from './sheepShape';

const FIELD = { x: 84, z: 139 };
/** Past this nobody can make out a sheep; the field waits, and is put right on the way back. */
const OUT_OF_SIGHT = 200;
/** A leap of the clock longer than this puts everybody straight where they would be. */
const LEAP = 0.08;
/** `setVisualTerm('sheepField', 2)` sends the dog out to bring them in now; 3 settles the hour. */
const TERM = 'sheepField';
/** How far a call carries. */
const EARSHOT = 34;

const craftMaterial = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'sheep-field-craft',
      vertexColors: true,
      // The farm's own oak grain, as on its gates and coops (`FarmArea`).
      normalMap: generateSleeperWoodNormal(256),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.92,
      metalness: 0,
    }),
    'masonry',
    {
      lichen: 0,
      damp: 0.08,
      dust: 0.03,
      grime: 0.1,
      macro: 0.1,
      meso: 0.14,
      edge: 0,
      enamel: 0,
      roughBreakup: 0,
      weatherWet: true,
    }
  );

/** Laid on the turf, not cut into it: bare earth thins out between the blades. */
const floorMaterial = () =>
  new THREE.MeshStandardMaterial({
    name: 'sheep-fold-floor',
    vertexColors: true,
    transparent: true,
    roughness: 0.96,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorTop.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorTop.units,
  });

function createField(source: THREE.Object3D) {
  const flock = createFlock();
  const craft = new THREE.Mesh(createFoldGeometry(), craftMaterial());
  craft.name = 'sheep-field-craft';
  craft.castShadow = true;
  craft.receiveShadow = true;
  const floor = new THREE.Mesh(createFoldFloor(), floorMaterial());
  floor.name = 'sheep-fold-floor';
  floor.receiveShadow = true;
  // Under the shade everybody casts, which is drawn on whatever ground there is.
  floor.renderOrder = RENDER_ORDER.floorDeposits - 1;
  const lamplight = new THREE.Mesh(
    createFoldLamplight(craft.geometry, floor.geometry),
    lampLitMaterial('sheep-field-lamplight')
  );
  lamplight.name = 'sheep-field-lamplight';
  lamplight.visible = false;
  for (const mesh of [craft, floor, lamplight]) mesh.raycast = () => {};

  // One ball for each animal is all a pointer asks for.
  const ball = new THREE.Sphere(),
    hit = new THREE.Vector3();
  const touch = (
    raycaster: THREE.Raycaster,
    hits: THREE.Intersection[],
    object: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    radius: number,
    instanceId: number
  ) => {
    ball.center.set(x, y, z);
    ball.radius = radius;
    if (!raycaster.ray.intersectSphere(ball, hit)) return;
    const distance = raycaster.ray.origin.distanceTo(hit);
    if (distance < raycaster.near || distance > raycaster.far) return;
    hits.push({ distance, point: hit.clone(), object, instanceId });
  };
  const { dog, sheep } = flock;
  const collie = createFieldDog(function (this: THREE.Object3D, raycaster, hits) {
    touch(raycaster, hits, this, dog.x, 0.35, dog.z, 0.42, 0);
  });

  const root = new THREE.Group();
  root.name = 'sheep-field';
  root.userData = { dynamic: true, noStaticBatch: true };
  root.add(craft, floor, lamplight, collie.root);

  // The delivered coat, with room for the farm's mark and each sheep's own shade of wool.
  let coat: THREE.MeshStandardMaterial | null = null;
  source.traverse((o) => {
    const { material } = o as THREE.Mesh;
    if (!coat && material instanceof THREE.MeshStandardMaterial) coat = material.clone();
  });
  const wool = coat as THREE.MeshStandardMaterial | null;
  if (wool) {
    wool.name = 'flock-fleece';
    wool.vertexColors = true;
    wool.metalnessMap = null;
    wool.metalness = 0;
    // As on the farm's own sheep (`strains/dressCreature.ts`): the picture has the lumps in it too.
    wool.normalScale.multiplyScalar(0.55);
  }
  let baking: ReturnType<typeof bakeSheep> | null = wool
    ? bakeSheep(cloneSkeleton(source) as THREE.Group)
    : null;
  let drawn: FlockDraw | null = null;
  /** The skins are worked out over the first half second, one attitude a frame. */
  function bake() {
    const step = baking!.next();
    if (!step.done) return;
    baking = null;
    if (!step.value) return;
    drawn = createFlockDraw(step.value, wool!, sheep, (raycaster, hits, mesh) => {
      for (const s of sheep)
        touch(raycaster, hits, mesh, s.x, 0.48 * s.scale, s.z, 0.56 * s.scale, s.index);
    });
    root.add(...drawn.meshes);
  }

  const visitor: FarmVisitor = { x: 0, z: 0, speed: 0, size: 0.5 };
  const player: FlockCaller & { seen: boolean } = { x: 0, z: 0, speed: 0, seen: false };
  const callers: FlockCaller[] = [];
  let hour = Number.NaN,
    still = false,
    asked = 0,
    quiet = 0,
    time = 0;
  const unsubscribe = onVisualTerm(TERM, (value) => {
    if (value > 1.5) asked = value;
  });

  const target: WorldInteractable = {
    id: 'field-dog',
    prompt: 'callDog',
    centre: new THREE.Vector3(0, -1000, 0),
    radius: 1.15,
    reach: EARSHOT,
    activate: () => {
      const comes = callDog(flock);
      if (comes) playCritterSound('dog');
      return comes;
    },
  };

  /** Who is on foot here, in world metres. */
  function whoIsAbout(seconds: number) {
    callers.length = 0;
    const { active, x, z } = firstPersonPose;
    if (active) {
      const speed =
        player.seen && seconds > 0 ? Math.hypot(x - player.x, z - player.z) / seconds : 0;
      // A player who is set down somewhere else has not run there.
      player.speed += ((speed > 12 ? 0 : speed) - player.speed) * Math.min(1, seconds * 10);
      player.x = x;
      player.z = z;
      callers.push(player);
    }
    player.seen = active;
  }

  return {
    root,
    target,
    sheep,
    startle(index: number) {
      const s = sheep[index];
      if (s) s.heed = 3;
    },
    wag() {
      dog.wag = 1;
    },
    call: () => target.activate(),
    enter: () => farmVisitors.add(visitor),
    frame(camera: THREE.Camera, delta: number, calm: boolean) {
      const game = useGameSimulationStore.getState();
      if (!game.isTabVisible) return;
      const eye = camera.position;
      const away = Math.hypot(eye.x - FIELD.x, eye.z - FIELD.z);
      root.visible = away < OUT_OF_SIGHT;
      if (baking) bake();
      if (!root.visible) {
        hour = Number.NaN;
        return;
      }
      const now = shownHour(game.gameTime);
      const world = game.gameDay * 24 + now;
      const seconds =
        game.gameSpeed > 0 && Number.isFinite(delta) ? Math.min(Math.max(0, delta), 0.1) : 0;
      if (asked) settleFlock(flock, asked < 2.5 ? DOG_HOURS.in + 0.01 : now);
      const on = world - hour;
      if (!(on > -1e-6 && on < LEAP) || calm !== still) settleFlock(flock, now);
      else if (calm) {
        // Nobody is seen to move for a player who asks for stillness: once an hour they are elsewhere.
        if (Math.floor(world) !== Math.floor(hour)) settleFlock(flock, now);
      } else if (seconds) {
        whoIsAbout(seconds);
        stepFlock(flock, seconds, now, callers);
        time += seconds;
        quiet -= seconds;
        if (flock.voice === 'dog') playCritterSound('dog');
        else if (quiet <= 0 && away < 45 && flock.mode === 'drive') {
          quiet = 9;
          playCritterSound('sheep');
        }
      }
      asked = 0;
      still = calm;
      hour = world;

      visitor.x = dog.x;
      visitor.z = dog.z;
      visitor.speed = dog.speed;
      const busy = dog.job === 'outrun' || dog.job === 'drive';
      target.centre.set(dog.x, busy ? -1000 : 0.4, dog.z);
      const all = !DISTANCE_LOD.enabled;
      drawn?.draw(camera, all);
      collie.draw(dog, time, eye, all);
      lamplight.material.opacity = EXTERIOR_LAMP_LEVEL.value;
      lamplight.visible = lamplight.material.opacity > 0.002 && away < 90;
    },
    dispose() {
      unsubscribe();
      farmVisitors.delete(visitor);
      drawn?.dispose();
      wool?.dispose();
      collie.dispose();
      for (const mesh of [craft, floor, lamplight]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

const setPointerCursor = () => {
  document.body.style.cursor = 'pointer';
};
const resetCursor = () => {
  document.body.style.cursor = 'auto';
};

/**
 * The flock on the green behind the barn, its fold, and the collie that works it
 * (art entry G4). What they do is in `simulation/sheepFlock.ts`.
 */
export function SheepField() {
  const { scene } = useDracoGLTF(CREATURE_ASSET_PATHS.sheep);
  const reduced = useReducedMotion();
  const field = useMemo(() => createField(scene), [scene]);
  const [hearts, setHearts] = useState<{ id: number; at: [number, number, number] }[]>([]);
  useEffect(() => {
    const leave = registerWorldInteractable(field.target);
    field.enter();
    return () => {
      leave();
      resetCursor();
      field.dispose();
    };
  }, [field]);
  useFrame(({ camera }, delta) => field.frame(camera, delta, reduced));

  const pet = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const { x, z } = event.point;
    if (event.object.name === 'collie') {
      if (!firstPersonPose.active || !field.call()) playCritterSound('dog');
      field.wag();
    } else {
      playCritterSound('sheep');
      field.startle(event.instanceId ?? -1);
    }
    setHearts((shown) => [
      ...shown,
      { id: (shown[shown.length - 1]?.id ?? 0) + 1, at: [x, 1.5, z] },
    ]);
  };
  return (
    <>
      <primitive
        object={field.root}
        dispose={null}
        onClick={pet}
        onPointerOver={setPointerCursor}
        onPointerOut={resetCursor}
      />
      {hearts.map(({ id, at }) => (
        <HeartParticle
          key={id}
          position={at}
          onComplete={() => setHearts((shown) => shown.filter((h) => h.id !== id))}
        />
      ))}
    </>
  );
}
