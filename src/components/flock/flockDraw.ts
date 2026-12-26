import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import type { FlockSheep } from '../../simulation/sheepFlock';
import { sampleAmbientSequence } from '../../simulation/ambientWorld';
import { SHEEP_ROW, sheepWeights, type SheepShapes } from './sheepShape';

/**
 * Draws the flock: the nearest few in their full shape and the rest in the thinned
 * one, each kind in one instanced draw (art entry G4). A sheep is a matrix and a
 * row of morph weights; the material is the delivered coat.
 */
const NEAR = { most: 5, metres: 13, shadow: 95, seen: 190 } as const;
/** A sheep's reach from its own middle, and how far outside the picture its shadow may still fall in. */
const REACH = 1,
  MARGIN = 3;

/** Fleeces differ: cream, grey, and one black sheep, as there always is. */
function fleece(index: number, out: THREE.Color) {
  if (index === 6) return out.setRGB(0.2, 0.175, 0.16);
  const shade = 0.8 + 0.2 * sampleAmbientSequence(960 + index, 1);
  const warm = sampleAmbientSequence(960 + index, 2);
  return out.setRGB(shade, shade * (0.985 - 0.035 * warm), shade * (0.95 - 0.1 * warm));
}

export function createFlockDraw(
  shapes: SheepShapes,
  material: THREE.Material,
  sheep: readonly FlockSheep[],
  pick: (raycaster: THREE.Raycaster, hits: THREE.Intersection[], mesh: THREE.Object3D) => void
) {
  const place = new THREE.Object3D();
  const coat = new THREE.Color();
  const ball = new THREE.Sphere(new THREE.Vector3(), MARGIN);
  const view = new THREE.Frustum(),
    seen = new THREE.Matrix4(),
    eye = new THREE.Vector3();
  const make = (geometry: THREE.BufferGeometry, capacity: number, name: string) => {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const weights = new Float32Array(SHEEP_ROW * capacity);
    mesh.morphTexture = new THREE.DataTexture(
      weights,
      SHEEP_ROW,
      capacity,
      THREE.RedFormat,
      THREE.FloatType
    );
    mesh.boundingSphere = new THREE.Sphere();
    // 1 for a sheep on its feet, down to 0 lying: the shade under it asks (`MoverShade`).
    const standing = new Float32Array(capacity);
    Object.assign(mesh.userData, { dynamic: true, noStaticBatch: true, standing });
    mesh.raycast = (raycaster, hits) => pick(raycaster, hits, mesh);
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.visible = false;
    return { mesh, weights, standing, box: new THREE.Box3(), nearest: Infinity };
  };
  type Part = ReturnType<typeof make>;
  const near = make(shapes.near, NEAR.most, 'field-sheep-near');
  // Only one of the two answers a pointer: either knows where every sheep is.
  near.mesh.raycast = () => {};
  const far = make(shapes.far, sheep.length, 'field-sheep');
  const order = sheep.map((s) => ({ s, away: 0 }));

  function add(part: Part, s: FlockSheep, away: number) {
    const { mesh } = part;
    const n = mesh.count;
    // Feet on the turf; a sheep lying down settles into it.
    place.position.set(s.x, EXTERIOR_LAYERS.ground - 0.03 * s.down, s.z);
    place.rotation.y = s.yaw;
    place.scale.setScalar(s.scale);
    place.updateMatrix();
    mesh.setMatrixAt(n, place.matrix);
    mesh.setColorAt(n, fleece(s.index, coat));
    sheepWeights(s, part.weights, n * SHEEP_ROW);
    part.standing[n] = 1 - s.down;
    part.box.expandByPoint(place.position);
    part.nearest = Math.min(part.nearest, away);
    mesh.count = n + 1;
  }

  return {
    meshes: [near.mesh, far.mesh],
    draw(camera: THREE.Camera, all: boolean) {
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      view.setFromProjectionMatrix(seen, camera.coordinateSystem, camera.reversedDepth);
      eye.setFromMatrixPosition(camera.matrixWorld);
      for (const part of [near, far]) {
        part.mesh.count = 0;
        part.nearest = Infinity;
        part.box.makeEmpty();
      }
      for (const o of order) o.away = Math.hypot(o.s.x - eye.x, eye.y - 0.5, o.s.z - eye.z);
      order.sort((a, b) => a.away - b.away);
      for (const { s, away } of order) {
        if (!all && away > NEAR.seen) break;
        ball.center.set(s.x, 0.5, s.z);
        if (!view.intersectsSphere(ball)) continue;
        const close = away < NEAR.metres && near.mesh.count < NEAR.most;
        add(close ? near : far, s, away);
      }
      for (const { mesh, box, nearest } of [near, far]) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        box.getBoundingSphere(mesh.boundingSphere!);
        mesh.boundingSphere!.radius += REACH;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        mesh.morphTexture!.needsUpdate = true;
        mesh.castShadow = nearest < NEAR.shadow;
      }
    },
    dispose() {
      near.mesh.dispose();
      far.mesh.dispose();
      shapes.near.dispose();
      shapes.far.dispose();
    },
  };
}
export type FlockDraw = ReturnType<typeof createFlockDraw>;
