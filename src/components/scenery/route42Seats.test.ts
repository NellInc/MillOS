// @vitest-environment node
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { COMMUNITY_TRANSIT_GEOMETRY } from './CommunityTransit';
import { coachSeat } from './coachSeats';
import { getWorkerAppearance } from '../workers/workerTypes';
import {
  createSeatedWorkerPose,
  createWorkerGesture,
  passengerGesture,
} from '../workers/workerPose';

it('seats both delivered bodies on the upholstery and deck, clear of the wheel box and next row', async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  const cabin = new THREE.Mesh(
    COMMUNITY_TRANSIT_GEOMETRY.bus,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  );
  const hit = (from: number[], direction: number[]) =>
    new THREE.Raycaster(
      new THREE.Vector3(...from),
      new THREE.Vector3(...direction)
    ).intersectObject(cabin)[0].point;
  try {
    for (const side of [-1, 1] as const) {
      const { row, origin, boot } = coachSeat(side);
      const [x, deck, z] = origin;
      const a = getWorkerAppearance('Passenger', '', side > 0 ? 'meadow-post' : 'meadow-traveller');
      const doc = await io.readBinary(
        new Uint8Array(readFileSync('public/models/worker/worker-' + a.bodyType + '.glb'))
      );
      for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
      const bytes = await io.writeBinary(doc);
      const { scene, animations } = await new GLTFLoader().parseAsync(
        bytes.buffer as ArrayBuffer,
        ''
      );
      const group = new THREE.Group();
      group.scale.set(a.bodyScale, a.heightScale, a.bodyScale);
      group.add(scene);
      const clip = animations.find((c) => c.name === 'worker-break')!;
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(clip).play();
      mixer.update(0);
      group.updateMatrixWorld(true);
      const seat = createSeatedWorkerPose(scene, a.heightScale, a.bodyScale, clip, 'none', true)!;
      const back = hit([x, 1.391, row], [0, 0, -1]).z;
      const front = hit([x, 1.03, row + 0.3], [0, 0, -1]).z;
      const next = hit([x, 1.41, row + 0.2], [0, 0, 1]).z;
      const floor = hit([x, 0.7, boot], [0, -1, 0]).y;
      const tyreBox = hit([0.807, 0.73, 0.25], [0, 0, 1]).z;
      const p = new THREE.Vector3();
      for (const t of [1, 5, 12, 17.5, 19.6]) {
        const g = createWorkerGesture();
        passengerGesture(g, { side, bend: 0, brake: 0, door: 0 }, t);
        seat.apply(0, g, 0.06, side);
        group.updateMatrixWorld(true);
        let low = Infinity,
          hip = Infinity,
          rear = Infinity,
          shin = Infinity,
          toe = -Infinity,
          reach = -Infinity;
        const contact = new THREE.Vector3();
        scene.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (!m.isSkinnedMesh) return;
          for (let i = 0; i < m.geometry.attributes.position.count; i++) {
            m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);
            low = Math.min(low, p.y);
            if (p.y > 0.25 && p.z < 0.22 && p.y < hip) {
              hip = p.y;
              contact.copy(p);
            }
            if (p.y > 0.5 && p.y < 1.19) rear = Math.min(rear, p.z);
            if (p.y > 0.1 && p.y < 0.5) shin = Math.min(shin, p.z);
            if (p.y < 0.32) toe = Math.max(toe, p.z);
            reach = Math.max(reach, p.z);
          }
        });
        const top = hit([x + contact.x, 1.3, z + contact.z], [0, -1, 0]).y;
        expect(Math.abs(hip + deck - top)).toBeLessThan(0.006);
        expect(Math.abs(low + deck - floor)).toBeLessThan(0.005);
        expect(rear + z - back).toBeGreaterThan(0.005);
        expect(rear + z - back).toBeLessThan(0.05);
        expect(shin + z - front).toBeGreaterThan(0.02);
        expect(toe + z).toBeLessThan(tyreBox - 0.015);
        expect(reach + z).toBeLessThan(next - 0.08);
        seat.restore();
      }
    }
  } finally {
    cabin.material.dispose();
  }
});
