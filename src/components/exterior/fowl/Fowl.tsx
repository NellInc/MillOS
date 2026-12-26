import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { artOn } from '../../../runtime/artSwitches';
import { createPresentedClock, stepPresentedClock } from '../../../simulation/presentedClock';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { playCritterSound } from '../../../utils/critterAudio';
import { HeartParticle } from '../../effects/HeartParticle';
import { createFowlPlace, FOWL_SECONDS_AN_HOUR, fowlStill, type FowlPlace } from './fowlCourse';
import { Bread, type BreadHandle } from './Bread';
import { FOWL_CLOCK } from './fowlClock';
import { feastAt, type Feast } from './fowlFeast';
import { flockOf, LOAFING_RAFT, type FowlFlockPlan, type FowlWater } from './fowlFlocks';
import { poseFowl } from './fowlPose';
import { rippleVillagePond } from './fowlPond';
import { createFowlSkin, type FowlKind } from './fowlShape';

/** Farther than this a swan is three pixels tall. */
const SEEN_FROM = 190;
/** From inside the hall only the birds just beyond its glass are drawn. */
const SEEN_INDOORS = 110;
const indoors = ({ x, y, z }: THREE.Vector3) => Math.abs(x) < 40 && Math.abs(z) < 48 && y < 16;
/** Nearer than this a flock is posed in every frame, beyond in every second one. */
const CLOSE = 55;

/** A sphere round everything one flock can reach, so that it is never culled in sight. */
function reachOf({ birds }: FowlFlockPlan): THREE.Sphere {
  const box = new THREE.Box3(),
    at = new THREE.Vector3();
  for (const { course } of birds)
    for (let i = 0; i < course.x.length; i += 4)
      box.expandByPoint(at.set(course.x[i], course.height?.[i] ?? course.level, course.z[i]));
  return box.expandByScalar(1.6).getBoundingSphere(new THREE.Sphere());
}

export function createFlock(water: FowlWater) {
  const flock = flockOf(water);
  const { mesh, rigs, dispose } = createFowlSkin(
    flock.birds.map(({ kind }) => kind),
    water === 'village' ? LOAFING_RAFT : undefined
  );
  mesh.name = `fowl-${water}`;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData.noStaticBatch = true;
  mesh.boundingSphere = reachOf(flock);
  const places = flock.birds.map(createFowlPlace);
  const pose = (seconds: number, still: boolean, feast: Feast | null = null) => {
    for (let i = 0; i < rigs.length; i++) {
      const bird = flock.birds[i];
      const place = still
        ? fowlStill(bird, seconds, places[i])
        : feastAt(feast, i, bird, seconds, places[i]);
      const { root } = rigs[i];
      root.position.set(place.x, place.y, place.z);
      root.rotation.set(place.slope, place.heading, 0, 'YXZ');
      poseFowl(rigs[i], place, still ? 0 : seconds);
    }
  };
  return { ...flock, mesh, rigs, places, pose, dispose };
}

/** Round each kind of bird, in its own frame: width, height, length and middle. */
const HIT: Record<'swan' | 'goose' | 'duck', readonly [number, number, number, number]> = {
  swan: [0.62, 1.05, 1.25, 0.42],
  goose: [0.55, 1.0, 1.05, 0.26],
  duck: [0.42, 0.5, 0.72, 0.12],
};
const hitOf = (kind: FowlKind) => HIT[kind === 'swan' || kind === 'goose' ? kind : 'duck'];
const BOX = new THREE.BoxGeometry(1, 1, 1);
const UNSEEN = new THREE.MeshBasicMaterial();

/**
 * One water's birds: one skin, one draw, and a click box that goes with each bird.
 * A box draws nothing (`visible={false}`); neither three's raycaster nor R3F minds.
 */
const Flock = memo(function Flock({ water }: { water: FowlWater }) {
  const flock = useMemo(() => createFlock(water), [water]);
  const boxes = useRef<(THREE.Mesh | null)[]>([]);
  const over = useRef(false);
  const count = useRef(0);
  const skip = useRef(false);
  const bread = useRef<BreadHandle>(null);
  const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);
  useEffect(() => flock.dispose, [flock]);
  const point = (on: boolean) => {
    if (over.current === on) return;
    over.current = on;
    document.body.style.cursor = on ? 'pointer' : 'auto';
  };
  // Only a bird that set the cursor puts it back.
  useEffect(() => () => point(false), []);
  useFrame(({ camera }, delta) => {
    const { mesh, places, birds } = flock;
    const { center, radius } = mesh.boundingSphere!;
    const far = camera.position.distanceTo(center) - radius;
    mesh.visible = far < (indoors(camera.position) ? SEEN_INDOORS : SEEN_FROM);
    if (!mesh.visible) return;
    skip.current = far > CLOSE && !skip.current;
    if (skip.current) return;
    flock.pose(FOWL_CLOCK.seconds, FOWL_CLOCK.still, bread.current?.feast ?? null);
    if (water === 'village') rippleVillagePond(flock.places);
    for (let i = 0; i < birds.length; i++) {
      const place: FowlPlace = places[i];
      if (place.pet) place.pet = Math.max(0, place.pet - delta);
      const box = boxes.current[i];
      if (!box) continue;
      box.position.set(place.x, place.y + hitOf(birds[i].kind)[3], place.z);
      box.rotation.y = place.heading;
    }
  });
  const greet = (event: ThreeEvent<MouseEvent>, i: number) => {
    event.stopPropagation();
    const { kind } = flock.birds[i],
      { x, y, z } = flock.places[i];
    playCritterSound(kind === 'swan' || kind === 'goose' ? 'goose' : 'duck');
    if (!FOWL_CLOCK.still) flock.places[i].pet = 1;
    const id = ++count.current;
    setHearts((now) => [...now, { id, pos: [x, y + hitOf(kind)[1], z] }]);
  };
  return (
    <group
      name={`${water}-fowl`}
      userData={{ noStaticBatch: true }}
      onPointerOver={(event) => {
        event.stopPropagation();
        point(true);
      }}
      onPointerOut={() => point(false)}
    >
      <primitive object={flock.mesh} dispose={null} raycast={noRaycast} />
      {flock.birds.map(({ kind, who }, i) => (
        <mesh
          key={who}
          ref={(mesh) => {
            boxes.current[i] = mesh;
          }}
          visible={false}
          scale={[hitOf(kind)[0], hitOf(kind)[1], hitOf(kind)[2]]}
          geometry={BOX}
          material={UNSEEN}
          onClick={(event) => greet(event, i)}
          dispose={null}
        />
      ))}
      {water === 'village' && <Bread ref={bread} birds={flock.birds} />}
      {hearts.map((heart) => (
        <HeartParticle
          key={heart.id}
          position={heart.pos}
          onComplete={() => setHearts((now) => now.filter(({ id }) => id !== heart.id))}
        />
      ))}
    </group>
  );
});
/** A skinned mesh asks every triangle of every bird; the boxes answer for them. */
const noRaycast = () => null;

/** Keeps the birds' clock on the hour the picture shows, with the holds the people have. */
const FowlClock = () => {
  const reducedMotion = useReducedMotion();
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  useFrame((_, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    FOWL_CLOCK.seconds = clock.hour * FOWL_SECONDS_AN_HOUR;
    FOWL_CLOCK.still = reducedMotion;
  });
  return null;
};

const WATERS: readonly FowlWater[] = ['canal', 'lake', 'west', 'east', 'village'];

/** The valley's water birds (art entry G5), in place of `Waterfowl` and the village's `Duck`s. */
export const Fowl = memo(function Fowl() {
  if (!artOn('G5')) return null;
  return (
    <>
      <FowlClock />
      {WATERS.map((water) => (
        <Flock key={water} water={water} />
      ))}
    </>
  );
});
