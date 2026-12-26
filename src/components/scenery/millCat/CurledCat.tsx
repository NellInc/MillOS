import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { artOn } from '../../../runtime/artSwitches';
import { DISTANCE_LOD } from '../../performance/DistanceLod';
import type { SleepingCatHandle } from '../SleepingCatCraft';
import { FAR_CUT } from './catBody';
import { GINGER } from './catCoat';
import { catGeometry, faceGeometry, faceMaterial, furMaterial, makingCat } from './catParts';
import { CAT_POSES } from './catPoses';
import { BONE, CAT_BONES, catBones, solveCat, type CatBone } from './catRig';

/** The farm's ginger tom is a bigger animal than the mill's tabby. */
const TOM = 1.26;
/**
 * Where it sleeps, in the farm's own metres: up on the end of the nearest bale,
 * in the sun. On the ground between the bales nobody standing in the yard saw it.
 */
// ART endFarm: the first place goes when endFarm is on for good.
export const ON_THE_BALE: [number, number, number] = artOn('endFarm')
  ? [6.94, 1.29, -1.27]
  : [5.91, 1.275, -2.3];
/** Turned so that its face is towards the yard, where people stand. */
const TURN = 5.27;
/** Which way the bale lies as the cat sees it, and how round it is under a cat this big. */
const BALE = { along: 0.2 - 0.5 - TURN, radius: 0.66 / TOM };
const FACE_NEAR = 8;
const COAT_NEAR = 9.5;
const MAKE_READY = 30;
const PACE_MS = 3;
/** Asleep the skin is one surface, so it can be cut a little finer than the walking cat's. */
const CURLED_CUT = { body: 0.0095, fine: 0.0062 };

const CHEST: readonly CatBone[] = ['loin', 'ribs', 'chest', 'scapulaL', 'scapulaR'];
const TIP: readonly CatBone[] = ['tail5', 'tail6', 'tail7'];
const noHit = () => undefined;

/**
 * Three small movements for a skin that has no bones left in it: the flank
 * rising with a breath, one ear turning, and the tip of the tail.
 */
function stirring(geometry: THREE.BufferGeometry, bones: readonly THREE.Matrix4[]) {
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  const [breath, ear, tip] = [0, 1, 2].map(() => new Float32Array(position.count * 3));
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const joint = new THREE.Vector3().setFromMatrixPosition(bones[BONE.earR]);
  const lean = new THREE.Vector3(0, 1, 0).transformDirection(bones[BONE.head]);
  const turn = new THREE.Quaternion().setFromAxisAngle(lean, -0.5);
  for (let v = 0; v < position.count; v += 1) {
    let chest = 0;
    let tail = 0;
    for (let slot = 0; slot < 4; slot += 1) {
      const bone = CAT_BONES[skinIndex.getComponent(v, slot)];
      const w = skinWeight.getComponent(v, slot);
      if (CHEST.includes(bone)) chest += w;
      if (TIP.includes(bone)) tail += w * (TIP.indexOf(bone) + 1);
    }
    p.fromBufferAttribute(position, v);
    n.fromBufferAttribute(normal, v);
    // What lies on the ground stays there.
    const free = THREE.MathUtils.smoothstep(p.y, 0.01, 0.07);
    breath.set(
      [n.x * 0.0042 * chest * free, n.y * 0.0048 * chest * free, n.z * 0.0042 * chest * free],
      v * 3
    );
    tip.set([0, 0.0085 * tail, 0], v * 3);
    if (skinIndex.getX(v) === BONE.earR && skinWeight.getX(v) === 1) {
      n.copy(p).sub(joint).applyQuaternion(turn).add(joint).sub(p);
      ear.set([n.x, n.y, n.z], v * 3);
    }
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [breath, ear, tip].map(
    (list) => new THREE.BufferAttribute(list, 3)
  );
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  return drape(geometry);
}

/** Let down over the round of the bale, as a sleeping cat is by its own weight. */
function drape(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const [ax, az] = [Math.cos(BALE.along), -Math.sin(BALE.along)];
  const n = new THREE.Vector3();
  for (let v = 0; v < position.count; v += 1) {
    const across = position.getX(v) * ax + position.getZ(v) * az;
    position.setY(v, position.getY(v) - (across * across) / (2 * BALE.radius));
    n.fromBufferAttribute(normal, v);
    const slope = (n.y * across) / BALE.radius;
    n.set(n.x + slope * ax, n.y, n.z + slope * az).normalize();
    normal.setXYZ(v, n.x, n.y, n.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const swell = (into: number) => (into <= 0 || into >= 1 ? 0 : Math.sin(Math.PI * into));

/**
 * The farm cat asleep on the hay: one body wrapped after it was curled, so its
 * folds are folds, with its tail brought round to its nose.
 */
export const CurledCat = React.memo(
  forwardRef<SleepingCatHandle>((_props, ref) => {
    const root = useRef<THREE.Group>(null);
    const making = useRef<ReturnType<typeof makingCat> | null>(null);
    const cat = useMemo(() => {
      const bones = solveCat(CAT_POSES.curl, catBones());
      const coat = (geometry: THREE.BufferGeometry, name: string) => {
        const mesh = new THREE.Mesh(geometry, furMaterial());
        mesh.name = name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.raycast = noHit;
        return mesh;
      };
      const far = coat(
        stirring(catGeometry(GINGER, FAR_CUT, bones, true), bones),
        'curled-cat-far'
      );
      const face = new THREE.Mesh(
        drape(faceGeometry(GINGER, false).applyMatrix4(bones[BONE.head])),
        faceMaterial(true)
      );
      face.name = 'curled-cat-face';
      face.raycast = noHit;
      face.visible = false;
      return { bones, coat, far, face, near: null as THREE.Mesh | null };
    }, []);

    useEffect(
      () => () => {
        cat.far.geometry.dispose();
        cat.face.geometry.dispose();
        if (!cat.near) return;
        cat.near.removeFromParent();
        cat.near.geometry.dispose();
        cat.near = null;
        making.current = null;
      },
      [cat]
    );

    useImperativeHandle(
      ref,
      () => ({
        setResting: (seconds: number) => {
          for (const mesh of [cat.far, cat.near]) {
            const stir = mesh?.morphTargetInfluences;
            if (!stir) continue;
            stir[0] = seconds ? 0.5 + 0.5 * Math.sin((seconds * Math.PI * 2) / 3.6) : 0.5;
            stir[1] = swell((seconds % 11.3) / 0.5) + 0.7 * swell(((seconds + 4.1) % 11.3) / 0.35);
            stir[2] = swell((seconds % 8.7) / 1.8);
          }
        },
      }),
      [cat]
    );

    useFrame(({ camera }) => {
      const group = root.current;
      if (!group) return;
      const e = group.matrixWorld.elements;
      const away = Math.hypot(
        camera.position.x - e[12],
        camera.position.y - e[13],
        camera.position.z - e[14]
      );
      const all = !DISTANCE_LOD.enabled;
      if (!cat.near && (all || away < MAKE_READY)) {
        const job = (making.current ??= makingCat(GINGER, CURLED_CUT, cat.bones, true));
        const until = performance.now() + PACE_MS;
        do {
          const step = job.next();
          if (!step.done) continue;
          cat.near = cat.coat(stirring(step.value, cat.bones), 'curled-cat-near');
          group.add(cat.near);
          making.current = null;
        } while (!cat.near && performance.now() < until);
      }
      const near = cat.near !== null && (all || away < COAT_NEAR);
      if (cat.near) cat.near.visible = near;
      cat.far.visible = !near;
      cat.face.visible = all || away < FACE_NEAR;
    });

    return (
      <group
        ref={root}
        name="curled-cat"
        scale={TOM}
        rotation-y={TURN}
        userData={{ dynamic: true, noStaticBatch: true }}
      >
        <primitive object={cat.far} />
        <primitive object={cat.face} />
        {/* What a hand reaches for. */}
        <mesh position={[0, 0.07, 0]} visible={false}>
          <boxGeometry args={[0.38, 0.16, 0.36]} />
        </mesh>
      </group>
    );
  })
);
CurledCat.displayName = 'CurledCat';
