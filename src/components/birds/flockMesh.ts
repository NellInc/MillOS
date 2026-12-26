/**
 * Draws a flock of one kind of bird in one instanced draw (art entry G2). Each
 * bird's pose is a matrix and a row of morph weights, so the shape, its light
 * and its shadow all come from the game's ordinary material.
 */
import * as THREE from 'three';
import { chance, type BirdPose } from './birdAir';
import {
  birdGeometry,
  BIRD_MORPHS,
  MORPH_COUNT,
  WING_DOWN,
  WING_UP,
  type BirdKind,
} from './birdShape';

/** One number for the base shape, then one for each morph target. */
const ROW = MORPH_COUNT + 1;
const AT = Object.fromEntries(BIRD_MORPHS.map((name, i) => [name, i + 1])) as Record<
  (typeof BIRD_MORPHS)[number],
  number
>;
/** Metres from the camera within which the flock has its full shape, and its shadow. */
const NEAR = { shape: 24, shadow: 46 };
/** How far a bird reaches from its own place, and how far out of the picture its shadow may still fall in. */
const REACH = 0.7,
  MARGIN = 3;
/** Metres from which a bird is a pixel or two, on its feet and with its wings open. */
const SEEN = { sitting: 110, flying: 170 };

const place = new THREE.Object3D();
place.rotation.order = 'YXZ';

const noHit = () => {};

export interface FlockMesh {
  readonly mesh: THREE.InstancedMesh;
  /** Starts a frame, seen by this camera. */
  begin(camera: THREE.Camera): void;
  /** One bird, if it shows; `who` is always the same number for the same bird. */
  add(pose: BirdPose, who: number): void;
  /** Ends the frame: nothing is drawn when no bird was added. */
  end(): void;
  dispose(): void;
}

/** Colours and sizes differ a little from bird to bird: a multiplier on the painted coat. */
export function birdCoat(kind: BirdKind, who: number, out: THREE.Color): THREE.Color {
  const shade = 0.82 + 0.34 * chance(who, 91);
  const odd = chance(who, 92);
  if (kind === 'pigeon') {
    // Town pigeons: most are blue-grey, some nearly black, a few white or rust red.
    if (odd > 0.93) return out.setRGB(2.1, 2, 1.9);
    if (odd > 0.86) return out.setRGB(1.5, 0.98, 0.74);
    if (odd < 0.16) return out.setRGB(0.5, 0.52, 0.55);
    return out.setRGB(shade, shade, shade * 1.02);
  }
  return out.setScalar(0.92 + 0.14 * chance(who, 91));
}
const sizeOf = (who: number) => 0.94 + 0.12 * chance(who, 93);

export function createFlockMesh(
  kind: BirdKind,
  capacity: number,
  material: THREE.Material,
  name: string
): FlockMesh {
  const near = birdGeometry(kind),
    far = birdGeometry(kind, true);
  const mesh = new THREE.InstancedMesh(far, material, capacity);
  mesh.name = name;
  mesh.userData.dynamic = true;
  mesh.userData.noStaticBatch = true;
  mesh.raycast = noHit;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(capacity * 3).fill(1),
    3
  );
  const weights = new Float32Array(ROW * capacity);
  mesh.morphTexture = new THREE.DataTexture(
    weights,
    ROW,
    capacity,
    THREE.RedFormat,
    THREE.FloatType
  );
  const ball = (mesh.boundingSphere = new THREE.Sphere());
  const worn = new Int32Array(capacity).fill(-1);
  /** 1 for a bird on its feet, by instance: the shade under it asks (`MoverShade`). */
  const standing: Float32Array = (mesh.userData.standing = new Float32Array(capacity));
  const coat = new THREE.Color();
  const box = new THREE.Box3();
  const eye = new THREE.Vector3();
  const view = new THREE.Frustum(),
    seen = new THREE.Matrix4(),
    bird = new THREE.Sphere();
  bird.radius = MARGIN;
  let count = 0,
    closest = Infinity;
  mesh.count = 0;
  mesh.visible = false;
  mesh.receiveShadow = true;

  return {
    mesh,
    begin(camera) {
      // Both in the mesh's own space.
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      seen.multiply(mesh.matrixWorld);
      view.setFromProjectionMatrix(seen, camera.coordinateSystem, camera.reversedDepth);
      eye.setFromMatrixPosition(camera.matrixWorld);
      eye.applyMatrix4(seen.copy(mesh.matrixWorld).invert());
      count = 0;
      closest = Infinity;
      box.makeEmpty();
    },
    add(pose, who) {
      if (count >= capacity) return;
      bird.center.set(pose.x, pose.y, pose.z);
      const away = eye.distanceToSquared(bird.center);
      if (away > (pose.stand > 0.5 ? SEEN.sitting : SEEN.flying) ** 2) return;
      if (!view.intersectsSphere(bird)) return;
      closest = Math.min(closest, away);
      place.position.copy(bird.center);
      place.rotation.set(-pose.pitch, pose.yaw, -pose.roll);
      place.scale.setScalar(sizeOf(who));
      place.updateMatrix();
      mesh.setMatrixAt(count, place.matrix);
      const row = count * ROW;
      weights[row] = 1;
      weights[row + AT.stand] = standing[count] = pose.stand;
      weights[row + AT.up] = Math.max(0, pose.wing) / WING_UP;
      weights[row + AT.down] = Math.max(0, -pose.wing) / WING_DOWN;
      weights[row + AT.tip] = pose.tip;
      weights[row + AT.flare] = pose.flare;
      weights[row + AT.peck] = pose.peck;
      weights[row + AT.stride] = pose.stride;
      weights[row + AT.thrust] = pose.thrust;
      weights[row + AT.turn] = pose.turn;
      if (worn[count] !== who) {
        worn[count] = who;
        mesh.setColorAt(count, birdCoat(kind, who, coat));
        mesh.instanceColor!.needsUpdate = true;
      }
      box.expandByPoint(place.position);
      count++;
    },
    end() {
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) return;
      box.getBoundingSphere(ball);
      ball.radius += REACH;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.morphTexture!.needsUpdate = true;
      const shape = closest < NEAR.shape ** 2 ? near : far;
      if (mesh.geometry !== shape) mesh.geometry = shape;
      mesh.castShadow = closest < NEAR.shadow ** 2;
    },
    dispose() {
      near.dispose();
      far.dispose();
      mesh.dispose();
    },
  };
}

/** The coat of every bird of the flocks. */
export const createBirdMaterial = () =>
  new THREE.MeshStandardMaterial({
    name: 'flock-plumage',
    vertexColors: true,
    roughness: 0.8,
    envMapIntensity: 0.9,
  });
