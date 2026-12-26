// @vitest-environment node
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  FORKLIFT_CAB_FEET,
  FORKLIFT_CAB_FLOOR,
  FORKLIFT_CAB_ROOF,
  FORKLIFT_CAB_SCALE,
  FORKLIFT_CAB_SEAT,
  FORKLIFT_CAB_WHEEL,
} from '../../constants/forkliftCab';
import { setVisualTerm } from '../../runtime/visualTerms';
import { createForkliftDriveCue, forkliftDriveCue } from '../../simulation/forkliftCrew';
import { createSeatedWorkerPose, WRAPPED_BAR } from './workerPose';
import { getWorkerAppearance } from './workerTypes';

const bodies = new Map<string, GLTF>();
beforeAll(async () => {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  for (const body of ['masculine', 'feminine']) {
    const document = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const extension of document.getRoot().listExtensionsUsed()) extension.dispose();
    const bytes = await io.writeBinary(document);
    bodies.set(body, await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, ''));
  }
  setVisualTerm('artD1', 1);
}, 120_000);
afterAll(() => setVisualTerm('artD1', 0));

const CREW = ['mill-forklift-shipping', 'mill-forklift-receiving'];

/** The driver in the cab as WorkerModel seats them, in the vehicle's own frame. */
function seat(id: string, tier: 'authored' | 'compact', steer: number) {
  const look = getWorkerAppearance('Forklift operator', '#3b6ea5', id);
  const { scene, animations } = bodies.get(look.bodyType ?? 'masculine')!;
  const root = new THREE.Group();
  root.position.fromArray(FORKLIFT_CAB_SEAT[tier]);
  root.scale.setScalar(FORKLIFT_CAB_SCALE[tier]);
  const holder = new THREE.Group();
  holder.scale.set(look.bodyScale, look.heightScale, look.bodyScale);
  holder.add(clone(scene));
  root.add(holder);
  root.updateMatrixWorld(true);
  const pose = createSeatedWorkerPose(
    holder,
    look.heightScale,
    look.bodyScale,
    animations.find((clip) => clip.name === 'worker-break'),
    look.tool,
    false
  );
  const cue = forkliftDriveCue(tier, { steer, reversing: false }, createForkliftDriveCue());
  pose.applySeat(
    { amount: 1, support: 1, x: 0, z: 0, yaw: 0 },
    FORKLIFT_CAB_FEET[tier].floor,
    undefined,
    cue
  );
  root.updateMatrixWorld(true);
  const at = (name: string) => root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  return { root, at, cue };
}

describe('a forklift driver in the roomier cab (art D1)', () => {
  for (const tier of ['authored', 'compact'] as const)
    for (const id of CREW)
      it(`${id} holds the ${tier} rim in both hands from lock to lock`, () => {
        const wheel = FORKLIFT_CAB_WHEEL[tier];
        const centre = new THREE.Vector3(0, wheel.y, wheel.z);
        const normal = new THREE.Vector3(0, -Math.sin(wheel.tilt), -Math.cos(wheel.tilt));
        const lines: string[] = [];
        for (const steer of [-1.25, -0.5, -0.2, 0, 0.2, 0.5, 1.25]) {
          const { at } = seat(id, tier, steer);
          for (const side of ['L', 'R']) {
            // Where a closed hand has a bar: at the roots of the fingers, not under the wrist.
            const [root, knuckle] = [at(`Middle1${side}`), at(`Middle2${side}`)];
            const palm = root.clone().lerp(knuckle, 0.5);
            palm.add(knuckle.sub(root).setLength(WRAPPED_BAR.along));
            const offset = palm.clone().sub(centre);
            const height = offset.dot(normal);
            const round = Math.hypot(
              offset.addScaledVector(normal, -height).length() - wheel.radius,
              height
            );
            const said = palm.toArray().map((n) => n.toFixed(3));
            lines.push(`${steer} ${side} palm ${said} off ${round.toFixed(3)}`);
          }
        }
        // The rim's own half, and the flesh between it and the bones.
        const most = wheel.tube + WRAPPED_BAR.out + 0.003;
        const loose = lines.filter((line) => Number(/off ([\d.]+)/.exec(line)![1]) > most);
        expect(loose, lines.join('\n')).toEqual([]);
      });

  for (const tier of ['authored', 'compact'] as const)
    it(`keeps every hat a hand's width under the ${tier} roof`, () => {
      const crowns = CREW.map((id) => {
        const { root } = seat(id, tier, 0);
        let top = -Infinity;
        const vertex = new THREE.Vector3();
        root.traverse((part) => {
          const mesh = part as THREE.SkinnedMesh;
          if (!mesh.isMesh) return;
          const { count } = mesh.geometry.getAttribute('position');
          for (let i = 0; i < count; i += 1) {
            mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
            top = Math.max(top, vertex.y);
          }
        });
        return FORKLIFT_CAB_ROOF[tier].bottom - top;
      });
      for (const clear of crowns) {
        expect(clear, crowns.join(' ')).toBeGreaterThan(0.1);
        expect(clear, crowns.join(' ')).toBeLessThan(0.2);
      }
    });

  it('stands both boots on the floor plate, in front of the seat', () => {
    for (const id of CREW) {
      const { at } = seat(id, 'authored', 0);
      for (const side of ['L', 'R']) {
        const foot = at(`Foot${side}`);
        const said = foot.toArray().join(' ');
        expect(foot.y - FORKLIFT_CAB_FLOOR.top, said).toBeGreaterThan(0);
        expect(foot.y - FORKLIFT_CAB_FLOOR.top, said).toBeLessThan(0.16);
        expect(foot.z, said).toBeGreaterThan(FORKLIFT_CAB_FLOOR.minZ);
        expect(foot.z, said).toBeLessThan(FORKLIFT_CAB_FLOOR.maxZ);
      }
    }
  });
});
