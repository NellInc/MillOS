import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { STANDARD_GAME_SPEED } from '../../../simulation/pace';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { advanceCommunityPresentationClock } from '../../../simulation/communityLife';
import { stoppedInTick } from '../../../simulation/presentedClock';
import { stillHour, type CatPlace } from '../../../simulation/millCatRound';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { playCritterSound } from '../../../utils/critterAudio';
import { DISTANCE_LOD } from '../../performance/DistanceLod';
import { HeartParticle } from '../../effects/HeartParticle';
import { CLOSE_CUT, FAR_CUT } from './catBody';
import { TABBY } from './catCoat';
import { livePose, lifeOf, type CatLife } from './catLife';
import { roundPose } from './catMotion';
import { catGeometry, faceGeometry, faceMaterial, furMaterial, makingCat } from './catParts';
import { BONE, CAT_BONES, JOINT, P, catBones, catPose, solveCat } from './catRig';

/** Metres from the eye: whiskers and eyes, the finely cut coat, and any cat at all. */
const FACE_NEAR = 9;
const COAT_NEAR = 11;
const SEEN = 90;
/** The fine coat is made while the player is still walking up. */
const MAKE_READY = 34;
const PACE_MS = 3;

const standing = CAT_BONES.map((name) => new THREE.Matrix4().makeTranslation(...JOINT[name]));
const noHit = () => undefined;

/** One skeleton with two coats on it, and a face that goes with the head. */
function makeCat() {
  const bones = standing.map((rest) => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = false;
    bone.matrix.copy(rest);
    return bone;
  });
  const skeleton = new THREE.Skeleton(
    bones,
    standing.map((rest) => rest.clone().invert())
  );
  const coat = (geometry: THREE.BufferGeometry, name: string) => {
    const mesh = new THREE.SkinnedMesh(geometry, furMaterial());
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = noHit;
    // Any pose of it, tail out and paws reaching, about the cat's own spot.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.62);
    mesh.bind(skeleton, new THREE.Matrix4());
    return mesh;
  };
  const far = coat(catGeometry(TABBY, FAR_CUT, standing), 'mill-cat-far');
  const near = coat(far.geometry, 'mill-cat-near');
  near.visible = false;
  const face = new THREE.Mesh(faceGeometry(TABBY), faceMaterial());
  face.name = 'mill-cat-face';
  face.raycast = noHit;
  face.visible = false;
  bones[BONE.head].add(face);
  return { bones, skeleton, far, near, face };
}

const setPointerCursor = () => {
  document.body.style.cursor = 'pointer';
};
const resetCursor = () => {
  document.body.style.cursor = 'auto';
};

/**
 * The tabby of the wishing well, up and about. Where it is and what it is doing
 * come from the hour (`millCatRound`); its breath, blinks, ears and tail run on
 * the seconds it has lived, so a held frame holds all of it.
 *
 * It is mounted where the sitting cat was, and stands wherever in the world its
 * day has taken it.
 */
export const MillCat = React.memo(() => {
  const root = useRef<THREE.Group>(null);
  const reducedMotion = useReducedMotion();
  const cat = useMemo(makeCat, []);
  const work = useRef<{
    place: CatPlace;
    pose: ReturnType<typeof catPose>;
    matrices: THREE.Matrix4[];
    life: CatLife;
    making: ReturnType<typeof makingCat> | null;
    ready: boolean;
    hour: number;
    world: number;
    moving: boolean;
    at: THREE.Vector3;
  }>(null!);
  work.current ??= {
    place: { x: 0, y: 0, z: 0, heading: 0 },
    pose: catPose(),
    matrices: catBones(),
    life: lifeOf(),
    making: null,
    ready: false,
    hour: Number.NaN,
    world: Number.NaN,
    moving: false,
    at: new THREE.Vector3(),
  };
  const heartCounter = useRef(0);
  const [hearts, setHearts] = useState<number[]>([]);

  useEffect(
    () => () => {
      resetCursor();
      // The coats and the skeleton are this cat's own; the materials are shared.
      cat.far.geometry.dispose();
      if (cat.near.geometry !== cat.far.geometry) cat.near.geometry.dispose();
      cat.face.geometry.dispose();
      cat.skeleton.dispose();
    },
    [cat]
  );

  const pet = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    playCritterSound('cat');
    work.current.life.petted = 0;
    const id = heartCounter.current++;
    setHearts((shown) => [...shown, id]);
  };

  useFrame(({ camera }, delta) => {
    const group = root.current;
    const parent = group?.parent;
    if (!group || !parent) return;
    const game = useGameSimulationStore.getState();
    if (!game.isTabVisible) return;
    const w = work.current;
    const worldHour = game.gameDay * 24 + game.gameTime;
    const observed = Number.isFinite(w.world) ? worldHour - w.world : 0;
    // It stays where it is when the game stops itself in the tick that moved the hour.
    if (!stoppedInTick(w.moving, game.gameSpeed, observed))
      w.hour = advanceCommunityPresentationClock(
        w.hour,
        worldHour,
        observed,
        delta,
        game.gameSpeed,
        true,
        false
      );
    w.world = worldHour;
    w.moving = game.gameSpeed > 0;
    roundPose(reducedMotion ? stillHour(w.hour) : w.hour, w.place, w.pose);
    w.at.set(w.place.x, w.place.y, w.place.z);
    const away = w.at.distanceTo(camera.position);
    // It is where its day says even while it is too far off to draw.
    parent.worldToLocal(w.at);
    group.position.copy(w.at);
    group.rotation.y = w.place.heading;
    group.visible = away < SEEN;
    if (!group.visible) return;

    // How near the eye is decides what is drawn, and what is got ready.
    const all = !DISTANCE_LOD.enabled;
    if (!w.ready && (all || away < MAKE_READY)) {
      const job = (w.making ??= makingCat(TABBY, CLOSE_CUT, standing));
      const until = performance.now() + PACE_MS;
      do {
        const step = job.next();
        if (!step.done) continue;
        cat.near.geometry = step.value;
        w.ready = true;
        w.making = null;
      } while (!w.ready && performance.now() < until);
    }
    cat.near.visible = w.ready && (all || away < COAT_NEAR);
    cat.far.visible = !cat.near.visible;
    cat.face.visible = all || away < FACE_NEAR;

    const speed = game.gameSpeed > 0 ? Math.min(2, game.gameSpeed / STANDARD_GAME_SPEED) : 0;
    livePose(w.life, w.pose, {
      hour: w.hour,
      delta,
      speed: reducedMotion ? 0 : speed,
      place: w.place,
      eye: camera.position,
      still: reducedMotion,
    });
    solveCat(w.pose, w.matrices);
    for (let i = 0; i < cat.bones.length; i += 1) {
      cat.bones[i].matrix.copy(w.matrices[i]);
      cat.bones[i].matrixWorldNeedsUpdate = true;
    }
    const look = cat.face.morphTargetInfluences;
    if (look) {
      look[0] = w.life.pupil;
      look[1] = w.pose[P.lid];
    }
  });

  return (
    <group
      ref={root}
      name="creature-cat"
      userData={{ dynamic: true, noStaticBatch: true }}
      onClick={pet}
      onPointerOver={setPointerCursor}
      onPointerOut={resetCursor}
    >
      {cat.bones.map((bone, i) => (
        <primitive key={CAT_BONES[i]} object={bone} />
      ))}
      <primitive object={cat.far} />
      <primitive object={cat.near} />
      {/* What a hand reaches for: a box, so a pointer never tests the coat. */}
      <mesh position={[0, 0.2, 0]} visible={false}>
        <boxGeometry args={[0.3, 0.42, 0.55]} />
      </mesh>
      {hearts.map((id) => (
        <HeartParticle
          key={id}
          position={[0, 1.1, 0]}
          onComplete={() => setHearts((shown) => shown.filter((h) => h !== id))}
        />
      ))}
    </group>
  );
});
MillCat.displayName = 'MillCat';
