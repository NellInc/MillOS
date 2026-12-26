/** Wild geese going south (art E18): four skeins in the day, one draw for whichever is over. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import {
  birdsIn,
  createGoosePose,
  gooseAt,
  MOST_GEESE,
  SKEINS,
  skeinSecond,
} from '../../simulation/rareFlights';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { farGooseCalls } from './farGeese';
import { GOOSE_MORPHS, GOOSE_WING, gooseInFlight } from './gooseInFlight';
import type { RareDayProps } from './RareDays';

const ROW = GOOSE_MORPHS.length + 1;
/** A greylag's wings are 1.6 m across; these are drawn a fifth larger, to be seen from below. */
const SIZE = 1.18;
const pose = createGoosePose();
const place = new THREE.Object3D();
place.rotation.order = 'YXZ';
const eye = new THREE.Vector3();
const right = new THREE.Vector3();

export function Geese({ on, standing }: RareDayProps) {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const called = useRef(NaN);
  const skein = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      name: 'rare-goose-plumage',
      vertexColors: true,
      roughness: 0.85,
    });
    const mesh = new THREE.InstancedMesh(gooseInFlight(), material, MOST_GEESE);
    mesh.name = 'rare-geese';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.morphTexture = new THREE.DataTexture(
      new Float32Array(ROW * MOST_GEESE),
      ROW,
      MOST_GEESE,
      THREE.RedFormat,
      THREE.FloatType
    );
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 34);
    mesh.visible = false;
    mesh.raycast = () => {};
    return mesh;
  }, []);
  useEffect(
    () => () => {
      skein.geometry.dispose();
      (skein.material as THREE.Material).dispose();
      skein.dispose();
      standing(false);
    },
    [skein, standing]
  );

  useFrame(({ camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    const hour = ((clock.hour % 24) + 24) % 24;
    let over: (typeof SKEINS)[number] | null = null;
    let t = 0;
    for (const one of on ? SKEINS : []) {
      const second = skeinSecond(one, hour);
      if (second === null) continue;
      over = one;
      t = second;
    }
    skein.visible = over !== null;
    standing(over !== null);
    if (!over) return;
    const weights = skein.morphTexture!.image.data as Float32Array;
    skein.count = birdsIn(over);
    for (let i = 0; i < skein.count; i++) {
      gooseAt(over, i, t, pose);
      place.position.set(pose.x, pose.y, pose.z);
      place.rotation.set(0, pose.yaw, pose.roll);
      place.scale.setScalar(SIZE * (0.94 + 0.012 * ((i * 7) % 11)));
      place.updateMatrix();
      skein.setMatrixAt(i, place.matrix);
      weights[i * ROW] = 1;
      weights[i * ROW + 1] = Math.max(0, pose.wing) / GOOSE_WING.up;
      weights[i * ROW + 2] = Math.max(0, -pose.wing) / GOOSE_WING.down;
      weights[i * ROW + 3] = pose.tip;
      if (i === 0) skein.boundingSphere!.center.copy(place.position);
    }
    skein.instanceMatrix.needsUpdate = true;
    skein.morphTexture!.needsUpdate = true;

    // Now one of them calls, now another: about five calls in three seconds.
    const call = Math.floor(t / 0.62);
    if (call === called.current) return;
    called.current = call;
    if (!clock.moving) return;
    const voice = Math.sin(call * 12.9898) * 43758.5453;
    const whose = voice - Math.floor(voice);
    if (whose < 0.14) return;
    camera.getWorldPosition(eye);
    eye.subVectors(skein.boundingSphere!.center, eye);
    const away = eye.length();
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    farGooseCalls(away, whose, right.dot(eye) / Math.max(1, away));
  });

  return <primitive object={skein} dispose={null} />;
}
