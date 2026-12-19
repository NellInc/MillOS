import { expect, it } from 'vitest';
import * as T from 'three';
import { holdPose, resumePose } from '../workers/poseHold';
import type { WorkerMotionState } from '../workers/workerTypes';
import { compactFacadeDraws, pageStaticMerge } from './passBatches';

it('rejects a paged motor only behind a solid wall and with its verified draw hooks', () => {
  const camera = new T.PerspectiveCamera(75, 1, 0.1, 300);
  camera.position.set(0, 3, 100);
  camera.updateMatrixWorld();
  const wall = new T.Mesh(new T.BoxGeometry(10, 10, 0.5), new T.MeshStandardMaterial());
  const motor = new T.Mesh(new T.BoxGeometry(1, 1, 1, 16, 16, 16), new T.MeshStandardMaterial());
  motor.geometry.clearGroups();
  for (const mesh of [wall, motor]) {
    mesh.position.set(0, 3, mesh === wall ? 80 : 60);
    mesh.userData.staticBatch = true;
    mesh.updateMatrixWorld();
  }
  const drawn = () => {
    const items = [wall, motor].map((object) => ({
      object,
      geometry: object.geometry,
      material: object.material,
      group: null,
    })) as Parameters<typeof compactFacadeDraws>[0];
    compactFacadeDraws(items, camera);
    return items.map((item) => item.object.id);
  };
  pageStaticMerge(motor);
  expect(drawn()).toEqual([wall.id]);
  wall.material.transparent = true;
  expect(drawn()).toEqual([wall.id, motor.id]);
  wall.material.transparent = false;
  motor.onBeforeRender = () => {};
  expect(drawn()).toEqual([wall.id, motor.id]);
});

it('holds one shared palette, refreshing immediately for motion, rebinding and texture replacement', () => {
  const root = new T.Group();
  const bone = new T.Bone();
  const skin = new T.Skeleton([bone]);
  root.add(bone);
  for (let i = 0; i < 2; i++) {
    const mesh = new T.SkinnedMesh();
    mesh.bind(skin, new T.Matrix4());
    root.add(mesh);
  }
  skin.computeBoneTexture();
  const motion: WorkerMotionState = {
    activity: 'working',
    groundSpeed: 0,
    seated: false,
    phase: 0,
    enabled: false,
  };
  const original = skin.update;
  const first = skin.boneTexture!;
  const version = first.version;
  holdPose(motion, root);
  try {
    for (let i = 0; i < 45; i++) skin.update();
    expect(first.version).toBe(version + 1);
    root.matrix.makeTranslation(2, 0, 0);
    root.updateMatrixWorld(true);
    skin.update();
    expect(skin.boneMatrices![12]).toBe(2);
    skin.boneInverses[0].makeTranslation(-1, 0, 0);
    skin.update();
    expect(skin.boneMatrices![12]).toBe(1);
    skin.computeBoneTexture();
    const replacement = skin.boneTexture!;
    const before = replacement.version;
    skin.update();
    expect(replacement.version).toBe(before + 1);
  } finally {
    resumePose(motion);
    first.dispose();
    skin.dispose();
  }
  expect(skin.update).toBe(original);
});
