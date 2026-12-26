import { expect, it } from 'vitest';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  RIVER_MIRROR,
  riverMirrorCentre,
  selectWaterReflectionObjects,
  widenRiverView,
} from './WaterSceneReflection';
import { getRiverCenterZ, MILLOS_RIVER_CONFIG } from '../terrain/splatMapGenerator';
import { CANAL_OUTLET } from './canalOutletGeometry';

it('centres the river picture on the water the viewer looks at, anywhere along the river (ART E5)', () => {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9),
    at = new THREE.Vector3();
  const from = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    camera.position.set(x, y, z);
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld(true);
    return riverMirrorCentre(camera, at);
  };
  for (const x of [-110, -40, 30, 90]) {
    const z = getRiverCenterZ(x, MILLOS_RIVER_CONFIG);
    from(x, 1.7, z + 14, x, CANAL_OUTLET.lowerLevel, z);
    expect(at.x).toBeCloseTo(x, 3);
    expect(at.z).toBeCloseTo(z, 3);
    expect(at.y).toBe(CANAL_OUTLET.lowerLevel);
  }
  // Level gaze: a fixed way ahead, not the horizon, and never past the river's ends.
  from(0, 1.7, -130, 100, 1.7, -130);
  expect(at.x).toBeCloseTo(RIVER_MIRROR.ahead, 3);
  from(130, 1.7, -130, 400, 1.7, -130);
  expect(at.x).toBeLessThanOrEqual(
    MILLOS_RIVER_CONFIG.position[0] + MILLOS_RIVER_CONFIG.length / 2
  );
});

it('draws the river picture from under the water, wherever the viewer has gone since (ART E5)', () => {
  const level = CANAL_OUTLET.lowerLevel;
  const mirror = new Reflector(new THREE.PlaneGeometry(1, 1));
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = level;
  mirror.updateMatrixWorld(true);
  let drawnFrom = new THREE.Vector3();
  const renderer = {
    xr: {},
    shadowMap: {},
    autoClear: true,
    state: { buffers: { depth: { setMask: () => {} } } },
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    render: (_scene: THREE.Scene, camera: THREE.Camera) => {
      drawnFrom = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    },
  } as unknown as THREE.WebGLRenderer;
  const camera = new THREE.PerspectiveCamera(50, 16 / 9),
    wide = new THREE.PerspectiveCamera();
  for (const [x, y, z] of [
    [-97, 0.9, -128],
    [-40, 1.2, -131],
  ]) {
    camera.position.set(x, y, z);
    camera.lookAt(x - 20, level, z - 4);
    camera.updateMatrixWorld(true);
    widenRiverView(camera, wide);
    mirror.onBeforeRender(
      renderer,
      new THREE.Scene(),
      wide,
      mirror.geometry,
      mirror.material as THREE.ShaderMaterial,
      new THREE.Group()
    );
    expect(drawnFrom.x).toBeCloseTo(x, 3);
    expect(drawnFrom.y).toBeCloseTo(2 * level - y, 3);
    expect(drawnFrom.z).toBeCloseTo(z, 3);
  }
});

it('fills the river picture with ground, then trees, then buildings, then small planting (ART E5)', () => {
  const scene = new THREE.Scene(),
    ground = new THREE.Group(),
    material = new THREE.MeshStandardMaterial(),
    box = new THREE.BoxGeometry();
  box.computeBoundingSphere();
  ground.name = 'world-terrain';
  // As in the game: ground and trees are never culled, so they have no sphere to be found by.
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200, 128, 128), material);
  ground.add(terrain);
  const many = (name: string, count: number, geometry: THREE.BufferGeometry = box) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    return mesh;
  };
  const tufts = many('tufts', 4);
  tufts.computeBoundingSphere();
  const wall = new THREE.Mesh(box, material);
  wall.position.x = 30;
  const far = many('valley-tree-oak-far', 40),
    near = many('valley-tree-oak-near', 80),
    // 98,304 triangles: past the trees' share, so buildings keep their room.
    close = many('valley-tree-oak-close', 3, new THREE.PlaneGeometry(1, 1, 128, 128)),
    shade = many('valley-tree-oak-far-shadow', 0);
  scene.add(tufts, wall, close, near, far, shade, ground);
  scene.updateMatrixWorld(true);
  const about = new THREE.Vector3();
  const names = (ranked: boolean) =>
    selectWaterReflectionObjects(scene, undefined, about, ranked).selected;
  expect(names(true)).toEqual([terrain, far, near, wall, tufts]);
  // Switched off, nearness alone decides, as before.
  expect(names(false)).toEqual([tufts, wall]);
});
