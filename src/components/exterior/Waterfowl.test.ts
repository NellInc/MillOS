import { it, expect } from 'vitest';
import * as THREE from 'three';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { createWaterfowl } from './Waterfowl';

it.each(['bridge', 'lock', 'lake', 'pond'] as const)(
  'floats, faces its travel and leaves the wake on the water: %s',
  (reach) => {
    const { mesh, pose, dispose } = createWaterfowl(reach);
    try {
      const position = mesh.geometry.attributes.position;
      const joint = mesh.geometry.attributes.skinIndex;
      const point = new THREE.Vector3(),
        frame = new THREE.Matrix4(),
        size = new THREE.Vector3();
      const poses = mesh.children.map((root) => ({
        root,
        previous: root.position.clone(),
        body: new THREE.Box3(),
        frame: frame.clone(),
      }));
      let draft = Infinity,
        wakeLow = Infinity,
        wakeHigh = -Infinity,
        aspect = Infinity,
        travel = Infinity,
        clearance = Infinity,
        bound = Infinity;
      for (let n = 0; n <= 100; n++) {
        pose(n * 0.52);
        mesh.updateMatrixWorld(true);
        for (const p of poses) {
          p.body.makeEmpty();
          p.frame.copy(p.root.matrixWorld).invert();
          if (n) {
            point.subVectors(p.root.position, p.previous);
            travel = Math.min(
              travel,
              point.x * Math.sin(p.root.rotation.y) + point.z * Math.cos(p.root.rotation.y)
            );
            p.previous.copy(p.root.position);
          }
          for (const o of poses)
            if (p !== o)
              clearance = Math.min(clearance, p.root.position.distanceTo(o.root.position));
        }
        for (let i = 0; i < position.count; i++) {
          const bone = joint.getX(i);
          mesh.getVertexPosition(i, point);
          bound = Math.min(
            bound,
            mesh.boundingSphere.radius - point.distanceTo(mesh.boundingSphere.center)
          );
          if (bone % 3 === 2) {
            wakeLow = Math.min(wakeLow, point.y);
            wakeHigh = Math.max(wakeHigh, point.y);
          } else if (bone % 3 === 0) {
            const p = poses[Math.floor(bone / 3)];
            p.body.expandByPoint(point.applyMatrix4(p.frame));
          }
        }
        for (const p of poses) {
          p.body.getSize(size);
          draft = Math.min(draft, -p.body.min.y, p.body.max.y);
          // The East Pond had two unrotated ellipsoids swimming broadside.
          aspect = Math.min(aspect, size.z / size.x);
        }
      }
      expect(aspect).toBeGreaterThan(1.5);
      expect(travel).toBeGreaterThan(0);
      expect(draft).toBeGreaterThan(0.03);
      // The lake lies in the ground, lower than the canal and the pond (art entry E4).
      const water = reach === 'lake' ? LAKE_BASIN.waterLevel : 0.15;
      expect(wakeLow).toBeGreaterThan(water);
      expect(wakeHigh).toBeLessThan(water + 0.007);
      expect(clearance).toBeGreaterThan(1.6);
      expect(bound).toBeGreaterThan(0);
      expect(mesh.geometry.index!.count / 3).toBeLessThan(6000);
    } finally {
      dispose();
    }
  }
);

it('samples a held or rewound frame exactly and releases the palette texture', () => {
  const { mesh, pose, dispose } = createWaterfowl('pond');
  const snapshot = (time: number) => {
    pose(time);
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    const matrices = mesh.skeleton.boneMatrices;
    if (!matrices) throw new Error('Missing waterfowl palette');
    return Array.from(matrices);
  };
  mesh.skeleton.computeBoneTexture();
  const first = snapshot(7);
  expect(snapshot(7)).toEqual(first);
  expect(snapshot(12)).not.toEqual(first);
  expect(snapshot(7)).toEqual(first);
  expect(mesh.skeleton.boneTexture).not.toBeNull();
  dispose();
  expect(mesh.skeleton.boneTexture).toBeNull();
});
