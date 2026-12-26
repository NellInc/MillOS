import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import type { FlockDog } from '../../simulation/sheepFlock';
import { FAR_CUT, makingCollie, NEAR_CUT } from './collieBody';
import { dogPose } from './collieMotion';
import { COLLIE_BONES, collieBones, colliePose, JOINT, solveCollie } from './collieRig';

/** Metres within which the collie wears its full coat, and from which that coat is got ready. */
const COAT_NEAR = 14,
  MAKE_READY = 42,
  SEEN = 130;

/** One skeleton with two coats, a plain one at once and the shaggy one as you walk up. */
export function createFieldDog(pick: THREE.Object3D['raycast']) {
  const standing = COLLIE_BONES.map((name) =>
    new THREE.Matrix4().makeTranslation(...(JOINT[name] as [number, number, number]))
  );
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
  const material = new THREE.MeshStandardMaterial({
    name: 'collie-coat',
    vertexColors: true,
    roughness: 0.78,
    envMapIntensity: 0.8,
  });
  const making = makingCollie(FAR_CUT);
  let plain = making.next();
  while (!plain.done) plain = making.next();
  const mesh = new THREE.SkinnedMesh(plain.value, material);
  mesh.name = 'collie';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.raycast = pick;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 1.05);
  mesh.bind(skeleton, new THREE.Matrix4());
  const root = new THREE.Group();
  // `MoverShade` finds an animal by this name and its soles by its mesh.
  root.name = 'creature-dog';
  root.userData = { dynamic: true, noStaticBatch: true };
  root.add(...bones, mesh);

  const far = plain.value;
  let near: THREE.BufferGeometry | null = null;
  let coat: ReturnType<typeof makingCollie> | null = null;
  const pose = colliePose();
  const matrices = collieBones();

  return {
    root,
    draw(dog: FlockDog, time: number, eye: THREE.Vector3, all: boolean) {
      root.position.set(dog.x, EXTERIOR_LAYERS.ground, dog.z);
      // `stampCreature` darkens the ground under all of a dog that lies.
      root.userData.lying = dog.lie;
      root.rotation.y = dog.yaw;
      const away = Math.hypot(dog.x - eye.x, eye.y - 0.4, dog.z - eye.z);
      root.visible = all || away < SEEN;
      if (!root.visible) return;
      if (!near && (all || away < MAKE_READY)) {
        const step = (coat ??= makingCollie(NEAR_CUT)).next();
        if (step.done) {
          near = step.value;
          coat = null;
        }
      }
      const worn = near && (all || away < COAT_NEAR) ? near : far;
      if (mesh.geometry !== worn) mesh.geometry = worn;
      solveCollie(dogPose(dog, time, pose), matrices);
      for (let i = 0; i < bones.length; i += 1) {
        bones[i].matrix.copy(matrices[i]);
        // Lying down, it presses the grass flat under it; the ground stays where it is.
        bones[i].matrix.elements[13] -= 0.022 * dog.lie;
        bones[i].matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      far.dispose();
      near?.dispose();
      skeleton.dispose();
      material.dispose();
    },
  };
}
