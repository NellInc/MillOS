import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { shownHour } from '../../runtime/openingHour';
import { onVisualTerm } from '../../runtime/visualTerms';
import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { createBirdPose } from './birdAir';
import { createBirdMaterial, createFlockMesh } from './flockMesh';
import {
  castFlock,
  createFlock,
  pigeonPose,
  settleFlock,
  stepFlock,
  type FlockCast,
  type FlockState,
} from './pigeonFlock';
import { FEEDING_GROUND, FLOCKS } from './pigeonPlan';
import { createYard, readYard, type MutableYard } from './pigeonYard';
import { spiltGrainGeometry } from './spiltGrain';

/** Inside the hall a flock shows only through the dock's own glass, from this near. */
const SEEN_FROM_INSIDE = 42;
/** Nobody is worked out for a camera this far from the whole flock. */
const FAR = 240;
const HALL = { halfX: 42, halfZ: 50, top: 27 };
const GRAIN_SEEN = 32;
const DAY = { from: 6.3, to: 19.6 };
/** The clock has been set, not run, past this many hours. */
const LEAP = 0.25;
/** `setVisualTerm('yardPigeons', 2)` puts the flocks down to feed at once; 3 sends them home. */
const TERM = 'yardPigeons';

interface OwnFlock {
  cast: FlockCast;
  state: FlockState;
  yard: MutableYard;
  /** The number of its first bird, the same in every frame. */
  first: number;
}

const noHit = () => {};

export function createPigeons() {
  const material = createBirdMaterial();
  const flocks: OwnFlock[] = [];
  let birds = 0;
  for (const plan of FLOCKS) {
    const cast = castFlock(plan);
    flocks.push({ cast, state: createFlock(), yard: createYard(), first: birds });
    birds += plan.seats.length;
  }
  const flock = createFlockMesh('pigeon', birds, material, 'mill-pigeons');
  const { feed } = FLOCKS[0];
  const grain = new THREE.Mesh(spiltGrainGeometry(feed.rx, feed.rz), material);
  grain.name = 'spilt-grain';
  grain.raycast = noHit;
  grain.receiveShadow = true;
  grain.visible = false;

  const pose = createBirdPose();
  let hour = Number.NaN,
    strength = 1,
    asked = 0;
  const unsubscribe = onVisualTerm(TERM, (value) => {
    strength = value;
    if (value > 1.5) asked = value;
  });

  function step(delta: number, reduced: boolean) {
    const game = useGameSimulationStore.getState();
    const world = game.gameDay * 24 + game.gameTime;
    const leapt = !(Math.abs(world - hour) < LEAP);
    hour = world;
    const running = game.isTabVisible && game.gameSpeed > 0;
    const seconds = running ? Math.min(Math.max(0, delta), 0.1) : 0;
    const shown = shownHour(game.gameTime);
    const day = shown > DAY.from && shown < DAY.to;
    // The store says storm some minutes before its rain is here.
    const sky = shownWeather(game.weather);
    const fair = day && sky !== 'rain' && sky !== 'storm';
    for (const { cast, state, yard } of flocks) {
      if (reduced) {
        settleFlock(state, false);
        continue;
      }
      readYard(cast.plan, yard);
      yard.fair = fair;
      if (asked) settleFlock(state, asked < 2.5);
      // Set to another hour, they are down in the even hours if the yard is quiet.
      else if (leapt) settleFlock(state, fair && yard.quiet && Math.floor(world) % 2 === 0);
      else stepFlock(state, seconds, yard);
    }
    asked = 0;
    return !day;
  }

  function draw(camera: THREE.Camera, asleep: boolean) {
    const eye = camera.position;
    const inside = Math.abs(eye.x) < HALL.halfX && Math.abs(eye.z) < HALL.halfZ && eye.y < HALL.top;
    // A look inside takes the silo's rail and ledge away, and whoever sits there with them.
    const opened = useProcessInspectionStore.getState().active?.id;
    flock.begin(camera);
    let nearest = Infinity;
    for (const { cast, state, first } of flocks) {
      const { feed: spot, seats } = cast.plan;
      const away = Math.hypot(eye.x - spot.x, eye.y, eye.z - spot.z);
      if (away < nearest) {
        nearest = away;
        grain.position.set(spot.x, FEEDING_GROUND, spot.z);
      }
      if (strength <= 0 || away > (inside ? SEEN_FROM_INSIDE : FAR)) continue;
      for (let i = 0; i < seats.length; i++) {
        const bird = pigeonPose(cast, i, state, asleep, pose);
        const perched = bird.stand > 0.5 && bird.y > 1;
        if (!(perched && opened && seats[i].silo === opened)) flock.add(bird, first + i);
      }
    }
    flock.end();
    grain.visible = strength > 0 && nearest < GRAIN_SEEN;
  }

  return {
    flock,
    grain,
    step,
    draw,
    dispose() {
      unsubscribe();
      flock.dispose();
      grain.geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * The pigeons that live on the silos and over the dock doors (art entry G2).
 * They come down to what is swept out beside the docks, and go up together when
 * a lorry, a forklift or a walker comes at them.
 */
export function YardPigeons() {
  const reduced = useReducedMotion();
  const pigeons = useMemo(createPigeons, []);
  useEffect(() => () => pigeons.dispose(), [pigeons]);
  useFrame(({ camera }, delta) => {
    const asleep = pigeons.step(delta, reduced);
    pigeons.draw(camera, asleep);
  });
  return (
    <group name="yard-pigeons" userData={{ noStaticBatch: true, dynamic: true }} dispose={null}>
      <primitive object={pigeons.flock.mesh} />
      <primitive object={pigeons.grain} />
    </group>
  );
}
