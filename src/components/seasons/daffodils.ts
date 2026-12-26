/**
 * Daffodils in drifts at the feet of the trees (E17): out in the middle of
 * March, down again by May. One draw while they stand, none the rest of the
 * year. Only on grass: never on a path, a road or a bank.
 */
import * as THREE from 'three';
import { applyFoliageShading, FOLIAGE_SHADING_VERSION } from '../scenery/foliageShading';
import { lightBothSides } from '../scenery/bothSides';
import { treeSeed } from '../scenery/treeForms';
import { applyWindShader } from '../scenery/WindDriver';
import { composeWorldSurface } from '../../utils/worldSurface';
import { litterDry, type LitterPlace } from './litterPlaces';

/** Written by the driver: 0 in the ground, 1 at full height. */
export const DAFFODILS = { value: 0 };
/** Most clumps in the valley, at 60 triangles each. */
const MOST = 460;
/** Metres from the eye at which a clump is gone; from three quarters of it on it shrinks. */
const REACH = 80;

/** One clump: a sheaf of blades and five flowers that nod the same way. */
export function daffodilClump(): THREE.BufferGeometry {
  const position: number[] = [],
    normal: number[] = [],
    colour: number[] = [];
  const paint = new THREE.Color();
  const push = (points: number[][], hex: string, up = 0.75) => {
    paint.set(hex);
    for (const [x, y, z] of points) {
      position.push(x, y, z);
      const out = Math.hypot(x, z) || 1;
      const flat = Math.sqrt(1 - up * up);
      normal.push((x / out) * flat, up, (z / out) * flat);
      colour.push(paint.r, paint.g, paint.b);
    }
  };
  const at = (n: number, k: number) => treeSeed([n * 3.1, 0, k * 7.7], 71);
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4 + at(i, 0),
      r = 0.03 + 0.1 * at(i, 1),
      tall = 0.24 + 0.12 * at(i, 2),
      lean = 0.05 + 0.1 * at(i, 3);
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const wx = -Math.sin(a) * 0.011,
      wz = Math.cos(a) * 0.011;
    const tip = [x + Math.cos(a) * lean, tall, z + Math.sin(a) * lean];
    push([[x - wx, 0, z - wz], [x + wx, 0, z + wz], tip], i % 3 ? '#4f7a3f' : '#6a8f4c');
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 2.2 + 0.4,
      r = 0.05 + 0.07 * at(i, 4);
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      y = 0.33 + 0.09 * at(i, 5);
    // Faces out and a little down the light, tipped back to be seen from above.
    const face = new THREE.Vector3(
      Math.cos(a * 0.6 + 0.8),
      0.75,
      Math.sin(a * 0.6 + 0.8)
    ).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(face).normalize();
    const top = face.clone().cross(side);
    const on = (angle: number, reach: number, lift: number) =>
      [0, 1, 2].map(
        (k) =>
          [x, y, z][k] +
          (side.getComponent(k) * Math.cos(angle) + top.getComponent(k) * Math.sin(angle)) * reach +
          face.getComponent(k) * lift
      );
    for (let p = 0; p < 5; p++) {
      const q = p * 1.2566;
      push(
        [on(q - 0.8, 0.019, 0.002), on(q, 0.047, 0.005), on(q + 0.8, 0.019, 0.002)],
        p % 2 ? '#f0cf3a' : '#e6c02c',
        0.95
      );
    }
    // The trumpet, four sides open at the mouth.
    for (let k = 0; k < 4; k++)
      push(
        [on(0, 0, 0), on(k * 1.571, 0.019, 0.03), on((k + 1) * 1.571, 0.019, 0.03)],
        k % 2 ? '#e09a1c' : '#cf8414',
        0.9
      );
    push(
      [
        [x * 0.3 - 0.004, 0, z * 0.3],
        [x * 0.3 + 0.004, 0, z * 0.3 + 0.004],
        [x, y, z],
      ],
      '#5d8a45'
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return geometry;
}

let made: THREE.MeshStandardMaterial | undefined;
function material(): THREE.MeshStandardMaterial {
  if (made) return made;
  const own = new THREE.MeshStandardMaterial({
    name: 'daffodils',
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  applyWindShader(own, { heightRef: 0.5, strengthScale: 0.6, cacheKey: 'millos_daffodil_wind' });
  // 'tree': its season is its own height, below.
  applyFoliageShading(own, 'tree');
  lightBothSides(own);
  const host = own.onBeforeCompile;
  own.onBeforeCompile = (shader, renderer) => {
    host.call(own, shader, renderer);
    shader.uniforms.uDaffodils = DAFFODILS;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uDaffodils;')
      .replace(
        '#include <project_vertex>',
        `transformed *= uDaffodils * ( 1.0 - smoothstep( ${(REACH * 0.75).toFixed(1)}, ${REACH.toFixed(1)}, distance( instanceMatrix[ 3 ].xyz, cameraPosition ) ) );
#include <project_vertex>`
      );
  };
  composeWorldSurface(own, 'vegetation', {
    cacheKey: `millos_daffodils_v3_${FOLIAGE_SHADING_VERSION}`,
    worldRest: true,
  });
  made = own;
  return own;
}

export interface DaffodilPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
  readonly size: number;
}
/** Whether a point is on grass, this far from any path, road or yard. */
export type OnGrass = (x: number, z: number, margin: number) => boolean;

/** By a path most trees have a drift; out in the fields one in eight. */
export function daffodilPlaces(skirts: readonly LitterPlace[], onGrass: OnGrass): DaffodilPlace[] {
  const places: DaffodilPlace[] = [];
  for (const { x, y, z, reach, slope } of skirts) {
    const seed = (k: number) => treeSeed([x, 0, z], 80 + k);
    const byPath = !onGrass(x, z, 5);
    if (seed(0) > (byPath ? 0.85 : 0.12)) continue;
    const bearing = seed(1) * Math.PI * 2;
    const count = (byPath ? 9 : 5) + Math.floor(seed(2) * 9);
    for (let i = 0; i < count; i++) {
      // Packed at the middle of the drift, strays at its ends.
      const a = bearing + (seed(3 + i * 3) + seed(4 + i * 3) - 1) * 1.5;
      const r = 0.7 + (Math.max(reach, 1.6) - 0.5) * 0.7 * seed(5 + i * 3);
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (!litterDry(px, pz) || !onGrass(px, pz, 0.4)) continue;
      places.push({
        x: px,
        y: y + slope[0] * (px - x) + slope[1] * (pz - z),
        z: pz,
        turn: seed(50 + i) * 6.283,
        size: 0.85 + seed(70 + i) * 0.45,
      });
    }
  }
  // Too many: thin them evenly, not the last ones planted.
  return places.length <= MOST
    ? places
    : places.filter(
        (_, i) =>
          Math.floor((i * MOST) / places.length) !== Math.floor(((i - 1) * MOST) / places.length)
      );
}

export function daffodilMesh(places: readonly DaffodilPlace[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(daffodilClump(), material(), places.length);
  mesh.name = 'daffodils';
  const matrix = new THREE.Matrix4(),
    turn = new THREE.Quaternion(),
    at = new THREE.Vector3(),
    size = new THREE.Vector3();
  places.forEach((place, i) => {
    turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, place.turn);
    mesh.setMatrixAt(
      i,
      matrix.compose(at.set(place.x, place.y, place.z), turn, size.setScalar(place.size))
    );
  });
  mesh.receiveShadow = true;
  mesh.userData.dynamic = true;
  mesh.raycast = () => undefined;
  mesh.computeBoundingSphere();
  mesh.userData.places = places;
  mesh.userData.all = mesh.instanceMatrix.array.slice();
  return mesh;
}

/** The clumps drawn from here: those further off are too small to see. Again only after some steps. */
const _drawnFrom = new WeakMap<THREE.InstancedMesh, THREE.Vector3>();
const STEP = 4;
export function drawNearDaffodils(mesh: THREE.InstancedMesh, eye: THREE.Vector3) {
  let from = _drawnFrom.get(mesh);
  if (!from) _drawnFrom.set(mesh, (from = new THREE.Vector3(Infinity, 0, 0)));
  if (from.distanceToSquared(eye) < STEP * STEP) return;
  from.copy(eye);
  const places = mesh.userData.places as readonly DaffodilPlace[];
  const all = mesh.userData.all as Float32Array;
  const reach = (REACH + STEP) * (REACH + STEP);
  let count = 0;
  for (let i = 0; i < places.length; i++) {
    const dx = places[i].x - eye.x,
      dy = places[i].y - eye.y,
      dz = places[i].z - eye.z;
    if (dx * dx + dy * dy + dz * dz > reach) continue;
    for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[count * 16 + k] = all[i * 16 + k];
    count++;
  }
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
}
